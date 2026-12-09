import { http, HttpResponse } from 'msw'

import { tenantModuleDisabledResponse } from '@/mocks/tenant-module-mock'

import type { AuditLogResponse } from '@/types/audit'
import type { MissionResponse } from '@/types/mission'
import type { SiteResponse } from '@/types/site'
import type { TeamResponse } from '@/types/team'
import type { UserResponse } from '@/types/user'
import type { CommuneBoundary, CommuneRef, CommuneSearchResult, CreateZoneRequest, GeoJsonPosition, SetZoneGeneralSupervisorsRequest, UpdateZoneRequest, ZoneCommune, ZoneResponse } from '@/types/zone'

type Problem = (status: number, code: string, detail: string) => Response
type Page = <T>(request: Request, items: T[]) => { items: T[]; nextCursor: string | null }

interface ZoneMockData {
  users: () => UserResponse[]
  missions: () => MissionResponse[]
  sites: () => SiteResponse[]
  teams: () => TeamResponse[]
  /** Module « Zones et suivi en direct » activé pour l'entreprise ; absent : activé. */
  trackingEnabled?: () => boolean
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

/** Contour rectangulaire fermé (GeoJSON : longitude, latitude). */
const box = (west: number, south: number, east: number, north: number): GeoJsonPosition[] =>
  [[west, south], [east, south], [east, north], [west, north], [west, south]]

/** Annuaire fictif des communes (limites simplifiées) ; « Koumassi » a un homonyme près de Bondoukou. */
export const mockCommunes: CommuneSearchResult[] = [
  { name: 'Koumassi', displayName: 'Koumassi, Abidjan, Côte d’Ivoire', osmType: 'relation', osmId: 3377741, boundary: { type: 'Polygon', coordinates: [box(-3.975, 5.278, -3.93, 5.312)] } },
  { name: 'Koumassi', displayName: 'Koumassi, Bondoukou, Gontougo, Côte d’Ivoire', osmType: 'node', osmId: 2589043311, boundary: { type: 'Polygon', coordinates: [box(-2.81, 8.03, -2.79, 8.05)] } },
  { name: 'Cocody', displayName: 'Cocody, Abidjan, Côte d’Ivoire', osmType: 'relation', osmId: 3377738, boundary: { type: 'MultiPolygon', coordinates: [[box(-4.02, 5.33, -3.93, 5.40)], [box(-3.99, 5.315, -3.97, 5.325)]] } },
  { name: 'Yopougon', displayName: 'Yopougon, Abidjan, Côte d’Ivoire', osmType: 'relation', osmId: 3377745, boundary: { type: 'Polygon', coordinates: [box(-4.12, 5.31, -4.04, 5.38)] } },
  { name: 'Plateau', displayName: 'Le Plateau, Abidjan, Côte d’Ivoire', osmType: 'relation', osmId: 3377743, boundary: { type: 'Polygon', coordinates: [box(-4.03, 5.315, -4.01, 5.33)] } },
  { name: 'Port-Bouët', displayName: 'Port-Bouët, Abidjan, Côte d’Ivoire', osmType: 'relation', osmId: 3377744, boundary: { type: 'Polygon', coordinates: [box(-4.03, 5.24, -3.9, 5.28)] } },
]
const findCommune = (ref?: CommuneRef | null) => mockCommunes.find((item) => ref && item.osmType === ref.osmType && item.osmId === ref.osmId)
const toZoneCommune = ({ name, displayName, osmType, osmId, boundary }: CommuneSearchResult): ZoneCommune => ({ name, displayName, osmType, osmId, boundary: boundary as CommuneBoundary })
/** La liste ne porte pas les limites des communes ; le détail, oui. */
const listed = (zone: ZoneResponse): ZoneResponse => zone.commune ? { ...zone, commune: { ...zone.commune, boundary: undefined } } : zone
const normalized = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr')

const zones: ZoneResponse[] = [
  { id: 'zone-cocody', name: 'Commune de Cocody', description: 'Missions de salubrité de la commune de Cocody.', status: 'ACTIVE', commune: toZoneCommune(mockCommunes[2]!), generalSupervisorUserIds: [MOCK_GENERAL_SUPERVISOR_ID], createdAt: '2026-09-01T08:00:00.000Z', updatedAt: '2026-09-01T08:00:00.000Z' },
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
  const trackingOn = () => data.trackingEnabled?.() ?? true
  // Module coupé : un superviseur général ne supervise plus rien (listes vides, comme trc-server).
  const activeZoneIdsOf = (userId: string) => !trackingOn() ? new Set<string>() :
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
    if (!trackingOn()) return tenantModuleDisabledResponse('TRACKING')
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
        const result = page(request, visibleZones(request).filter((zone) => !status || zone.status === status))
        return HttpResponse.json({ ...result, items: result.items.map(listed) })
      }),
      // Avant /zones/:id. Réservé à l'administrateur ; « panne » simule l'annuaire indisponible.
      http.get(api('/zones/communes'), ({ request }) => {
        const forbidden = adminOnly(request)
        if (forbidden) return forbidden
        const query = (new URL(request.url).searchParams.get('query') ?? '').trim()
        if (query.length < 2 || query.length > 100) return problem(400, 'VALIDATION_FAILED', 'La recherche doit compter de 2 à 100 caractères.')
        if (normalized(query) === 'panne') return problem(503, 'GEOCODER_UNAVAILABLE', 'L’annuaire des communes ne répond pas.')
        return HttpResponse.json({ items: mockCommunes.filter((item) => normalized(item.displayName).includes(normalized(query))).slice(0, 5) })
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
        if (!payload.commune) return problem(400, 'VALIDATION_FAILED', 'La commune de la zone est obligatoire.')
        const commune = findCommune(payload.commune)
        if (!commune) return problem(422, 'COMMUNE_NOT_FOUND', 'Commune introuvable dans l’annuaire.')
        const timestamp = now()
        const zone: ZoneResponse = { id: `zone-${Date.now()}`, name: payload.name.trim(), description: payload.description ?? null, status: 'ACTIVE', commune: toZoneCommune(commune), generalSupervisorUserIds: [...new Set(payload.generalSupervisorUserIds ?? [])], createdAt: timestamp, updatedAt: timestamp }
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
        const { commune: communeRef, ...fields } = payload
        if (communeRef) {
          const commune = findCommune(communeRef)
          if (!commune) return problem(422, 'COMMUNE_NOT_FOUND', 'Commune introuvable dans l’annuaire.')
          zone.commune = toZoneCommune(commune)
        }
        Object.assign(zone, fields, { updatedAt: now() })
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

  /** Zone fictive par identifiant (suivi en direct : ses superviseurs généraux). */
  const findZone = (id: string) => zones.find((zone) => zone.id === id)

  return { missionScope, siteScope, auditScope, zoneProblem, siteZoneProblem, findZone, handlers }
}
