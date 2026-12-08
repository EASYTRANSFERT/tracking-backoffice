import { http, HttpResponse } from 'msw'

import type { AuditLogResponse } from '@/types/audit'
import type { MissionResponse } from '@/types/mission'
import type { SiteResponse } from '@/types/site'
import type { TeamResponse } from '@/types/team'
import type { UserResponse } from '@/types/user'
import type { CreateZoneRequest, SetZoneGeneralSupervisorsRequest, UpdateZoneRequest, ZoneResponse } from '@/types/zone'

type Problem = (status: number, code: string, detail: string) => Response
type Page = <T>(request: Request, items: T[]) => { items: T[]; nextCursor: string | null }

interface ZoneMockData {
  users: () => UserResponse[]
  missions: () => MissionResponse[]
  sites: () => SiteResponse[]
  teams: () => TeamResponse[]
}

/** Comptes superviseur général fictifs (voir auth-users) : l'un suit Cocody (et le Plateau, archivé), l'autre Yopougon. */
export const MOCK_GENERAL_SUPERVISOR_ID = 'user-gs-1'
export const MOCK_OTHER_GENERAL_SUPERVISOR_ID = 'user-gs-2'

/** Zone de chaque mission fictive. */
export const mockMissionZoneIds: Record<string, string> = {
  'mission-1': 'zone-cocody',
  'mission-2': 'zone-yopougon',
  'mission-3': 'zone-cocody',
  'mission-4': 'zone-plateau',
}

const zones: ZoneResponse[] = [
  { id: 'zone-cocody', name: 'Commune de Cocody', description: 'Missions de salubrité de la commune de Cocody.', status: 'ACTIVE', generalSupervisorUserIds: [MOCK_GENERAL_SUPERVISOR_ID], createdAt: '2026-09-01T08:00:00.000Z', updatedAt: '2026-09-01T08:00:00.000Z' },
  { id: 'zone-yopougon', name: 'Commune de Yopougon', description: 'Dépôts et marchés de Yopougon.', status: 'ACTIVE', generalSupervisorUserIds: [MOCK_OTHER_GENERAL_SUPERVISOR_ID], createdAt: '2026-09-01T08:00:00.000Z', updatedAt: '2026-09-01T08:00:00.000Z' },
  // Zone archivée : ses missions ne sont plus visibles de son superviseur général.
  { id: 'zone-plateau', name: 'Commune du Plateau', description: null, status: 'ARCHIVED', generalSupervisorUserIds: [MOCK_GENERAL_SUPERVISOR_ID], archivedAt: '2026-10-20T08:00:00.000Z', createdAt: '2026-09-01T08:00:00.000Z', updatedAt: '2026-10-20T08:00:00.000Z' },
]

const now = () => new Date().toISOString()
/** Le jeton d'accès fictif porte l'identifiant du compte connecté (mock-access-token-<userId>). */
export const mockCallerId = (request: Request) => request.headers.get('Authorization')?.replace('Bearer mock-access-token-', '')

/**
 * Zones de missions, et périmètre du superviseur général : missions de ses zones actives,
 * sites de ces missions, actions de leurs superviseurs, chefs d'équipe et agents dans le journal.
 */
export function createZoneMock(data: ZoneMockData) {
  const hasRole = (userId: string | undefined, role: UserResponse['roles'][number]) =>
    data.users().some((user) => user.id === userId && user.roles.includes(role))
  // Un superviseur général en attente d'activation peut déjà être désigné ; un compte désactivé, non.
  const isDesignableGeneralSupervisor = (userId: string) =>
    data.users().some((user) => user.id === userId && user.status !== 'DISABLED' && user.roles.includes('GENERAL_SUPERVISOR'))
  const activeZoneIdsOf = (userId: string) =>
    new Set(zones.filter((zone) => zone.status === 'ACTIVE' && zone.generalSupervisorUserIds.includes(userId)).map((zone) => zone.id))

  /** Filtre du périmètre de l'appelant ; null : aucune restriction (administrateur, opérateur…). */
  function missionScope(request: Request): ((mission: MissionResponse) => boolean) | null {
    const callerId = mockCallerId(request)
    if (!callerId || !hasRole(callerId, 'GENERAL_SUPERVISOR')) return null
    const zoneIds = activeZoneIdsOf(callerId)
    return (mission) => Boolean(mission.zoneId && zoneIds.has(mission.zoneId))
  }

  function siteScope(request: Request): ((site: SiteResponse) => boolean) | null {
    const inScope = missionScope(request)
    if (!inScope) return null
    const missionIds = new Set(data.missions().filter(inScope).map((mission) => mission.id))
    const zoneIds = activeZoneIdsOf(mockCallerId(request)!)
    // Sites des missions de ses zones, et sites rattachés eux-mêmes à l'une de ses zones actives.
    return (site) => Boolean((site.missionId && missionIds.has(site.missionId)) || (site.zoneId && zoneIds.has(site.zoneId)))
  }

  /** Journal : les actions des superviseurs, chefs d'équipe et agents des missions de ses zones, et les siennes. */
  function auditScope(request: Request): ((log: AuditLogResponse) => boolean) | null {
    const callerId = mockCallerId(request)
    const inScope = siteScope(request)
    if (!callerId || !inScope) return null
    const scopeMissions = data.missions().filter(missionScope(request)!)
    const teamIds = new Set(data.sites().filter(inScope).map((site) => site.teamId).filter(Boolean))
    const actorIds = new Set<string>([
      callerId,
      ...scopeMissions.map((mission) => mission.supervisorUserId).filter((id): id is string => Boolean(id)),
      ...data.teams().filter((team) => teamIds.has(team.id)).map((team) => team.leadUserId).filter((id): id is string => Boolean(id)),
      ...data.users().filter((user) => user.teamId && teamIds.has(user.teamId)).map((user) => user.id),
    ])
    return (log) => Boolean(log.actorId && actorIds.has(log.actorId))
  }

  /** Contrôle du zoneId d'une mission : zone connue et active. */
  function zoneProblem(zoneId: string | null | undefined, problem: Problem): Response | undefined {
    if (!zoneId) return undefined
    const zone = zones.find((item) => item.id === zoneId)
    if (!zone) return problem(404, 'NOT_FOUND', 'Zone introuvable.')
    if (zone.status === 'ARCHIVED') return problem(409, 'ZONE_ARCHIVED', 'Cette zone est archivée.')
    return undefined
  }

  /**
   * Contrôle du zoneId d'un site (POST /sites, PATCH /sites/:id) : zone connue et active, et, pour un superviseur
   * général (droit délégué Sites › Créer / Modifier), l'une de ses zones (403 DELEGATION_OUT_OF_SCOPE sur `zoneId`).
   */
  function siteZoneProblem(zoneId: string | null | undefined, request: Request, problem: Problem): Response | undefined {
    if (zoneId === null) return problem(400, 'VALIDATION_FAILED', 'La zone d’un site ne peut pas encore être retirée.')
    const zoneError = zoneProblem(zoneId, problem)
    if (zoneError || !zoneId) return zoneError
    const callerId = mockCallerId(request)
    if (callerId && hasRole(callerId, 'GENERAL_SUPERVISOR') && !zones.find((zone) => zone.id === zoneId)?.generalSupervisorUserIds.includes(callerId)) {
      const body = { title: 'DELEGATION_OUT_OF_SCOPE', status: 403, detail: 'Cette zone n’est pas dans votre périmètre.', code: 'DELEGATION_OUT_OF_SCOPE', extensions: { field: 'zoneId' } }
      return HttpResponse.json(body, { status: 403, headers: { 'Content-Type': 'application/problem+json' } })
    }
    return undefined
  }

  function handlers(api: (path: string) => string, problem: Problem, page: Page) {
    const nameTaken = (name: string, exceptId?: string) =>
      zones.some((zone) => zone.id !== exceptId && zone.name.trim().toLocaleLowerCase('fr') === name.trim().toLocaleLowerCase('fr'))
    const invalidSupervisors = (ids: string[] = []) => ids.some((id) => !isDesignableGeneralSupervisor(id))
    const adminOnly = (request: Request) => hasRole(mockCallerId(request), 'ADMIN') ? undefined : problem(403, 'FORBIDDEN', 'Réservé à l’administrateur.')
    const visibleZones = (request: Request) => {
      const callerId = mockCallerId(request)
      return callerId && hasRole(callerId, 'GENERAL_SUPERVISOR') ? zones.filter((zone) => zone.generalSupervisorUserIds.includes(callerId)) : zones
    }
    const editableZone = (id: string) => {
      const zone = zones.find((item) => item.id === id)
      if (!zone) return problem(404, 'NOT_FOUND', 'Zone introuvable.')
      if (zone.status === 'ARCHIVED') return problem(409, 'ZONE_ARCHIVED', 'Cette zone est archivée.')
      return zone
    }

    return [
      http.get(api('/zones'), ({ request }) => {
        const status = new URL(request.url).searchParams.get('status')
        return HttpResponse.json(page(request, visibleZones(request).filter((zone) => !status || zone.status === status)))
      }),
      http.get(api('/zones/:id'), ({ params, request }) => {
        const zone = visibleZones(request).find((item) => item.id === String(params.id))
        return zone ? HttpResponse.json(zone) : problem(404, 'NOT_FOUND', 'Zone introuvable ou hors périmètre.')
      }),
      // Sites qui portent eux-mêmes ce zoneId, bornés au périmètre de l'appelant ; une zone archivée reste consultable.
      http.get(api('/zones/:id/sites'), ({ params, request }) => {
        const zone = visibleZones(request).find((item) => item.id === String(params.id))
        if (!zone) return problem(404, 'NOT_FOUND', 'Zone introuvable ou hors périmètre.')
        const query = new URL(request.url).searchParams
        const inScope = siteScope(request)
        const items = data.sites().filter((site) => site.zoneId === zone.id && (!inScope || inScope(site))
          && (['status', 'missionId', 'teamId', 'managerId'] as const).every((key) => !query.get(key) || site[key] === query.get(key)))
        return HttpResponse.json(page(request, items))
      }),
      http.post(api('/zones'), async ({ request }) => {
        const forbidden = adminOnly(request)
        if (forbidden) return forbidden
        const payload = (await request.json()) as CreateZoneRequest
        if (!payload.name?.trim()) return problem(400, 'VALIDATION_FAILED', 'Le nom de la zone est obligatoire.')
        if (nameTaken(payload.name)) return problem(409, 'ZONE_NAME_TAKEN', 'Une zone porte déjà ce nom.')
        if (invalidSupervisors(payload.generalSupervisorUserIds)) return problem(409, 'ZONE_SUPERVISOR_INVALID', 'Superviseur général invalide.')
        const timestamp = now()
        const zone: ZoneResponse = { id: `zone-${Date.now()}`, name: payload.name.trim(), description: payload.description ?? null, status: 'ACTIVE', generalSupervisorUserIds: [...new Set(payload.generalSupervisorUserIds ?? [])], createdAt: timestamp, updatedAt: timestamp }
        zones.push(zone)
        return HttpResponse.json(zone, { status: 201 })
      }),
      http.patch(api('/zones/:id'), async ({ params, request }) => {
        const forbidden = adminOnly(request)
        if (forbidden) return forbidden
        const zone = editableZone(String(params.id))
        if (zone instanceof Response) return zone
        const payload = (await request.json()) as UpdateZoneRequest
        if (payload.name !== undefined && !payload.name.trim()) return problem(400, 'VALIDATION_FAILED', 'Le nom de la zone est obligatoire.')
        if (payload.name && nameTaken(payload.name, zone.id)) return problem(409, 'ZONE_NAME_TAKEN', 'Une zone porte déjà ce nom.')
        Object.assign(zone, payload, { updatedAt: now() })
        return HttpResponse.json(zone)
      }),
      http.put(api('/zones/:id/general-supervisors'), async ({ params, request }) => {
        const forbidden = adminOnly(request)
        if (forbidden) return forbidden
        const zone = editableZone(String(params.id))
        if (zone instanceof Response) return zone
        const payload = (await request.json()) as SetZoneGeneralSupervisorsRequest
        if (invalidSupervisors(payload.userIds)) return problem(409, 'ZONE_SUPERVISOR_INVALID', 'Superviseur général invalide.')
        Object.assign(zone, { generalSupervisorUserIds: [...new Set(payload.userIds)], updatedAt: now() })
        return HttpResponse.json(zone)
      }),
      http.post(api('/zones/:id/archive'), ({ params, request }) => {
        const forbidden = adminOnly(request)
        if (forbidden) return forbidden
        const zone = editableZone(String(params.id))
        if (zone instanceof Response) return zone
        Object.assign(zone, { status: 'ARCHIVED', archivedAt: now(), updatedAt: now() })
        return HttpResponse.json(zone)
      }),
    ]
  }

  return { missionScope, siteScope, auditScope, zoneProblem, siteZoneProblem, handlers }
}
