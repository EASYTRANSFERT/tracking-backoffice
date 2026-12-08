import { AxiosError, type AxiosResponse } from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { dashboardNavigation } from '@/config/dashboard-navigation'
import { mockAccessToken } from '@/mocks/mock-tokens'
import { createZoneMock, MOCK_GENERAL_SUPERVISOR_ID } from '@/mocks/zone-handlers'
import { authService } from '@/Services/auth.service'
import { missionService } from '@/Services/mission.service'
import { siteService } from '@/Services/site.service'
import { userService } from '@/Services/user.service'
import { zoneService } from '@/Services/zone.service'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useAuthStore } from '@/stores/auth.store'
import { useSupervisorStore } from '@/stores/supervisor.store'
import { useZoneStore } from '@/stores/zone.store'
import { dashboardRouteByRole, getDashboardRoles, roleLabelByRole } from '@/types/roles'
import { zoneErrorMessage } from '@/utils/zone-error'
import type { AuditLogResponse } from '@/types/audit'
import type { MissionResponse } from '@/types/mission'
import type { SiteResponse } from '@/types/site'
import type { UserResponse } from '@/types/user'
import type { ZoneResponse } from '@/types/zone'

const apiError = (status: number, data: unknown) => new AxiosError('error', 'ERR_BAD_REQUEST', undefined, undefined, { status, data } as AxiosResponse)
const zone = (extra: Partial<ZoneResponse> = {}): ZoneResponse => ({ id: 'zon_1', name: 'Cocody', description: null, status: 'ACTIVE', generalSupervisorUserIds: ['usr_gs'], createdAt: '', updatedAt: '', ...extra })
const mission = (id: string, zoneId?: string): MissionResponse => ({ id, code: id, name: id, status: 'OPEN', zoneId, createdAt: '', updatedAt: '' })
const site = (id: string, missionId: string, teamId?: string): SiteResponse => ({ id, missionId, name: id, area: [], radiusM: 100, teamId, status: 'ACTIVE', createdAt: '', updatedAt: '' } as SiteResponse)
const user = (id: string, roles: UserResponse['roles'], teamId?: string): UserResponse => ({ id, matricule: id, names: `Prénom ${id}`, phone: '+2250700000000', roles, teamId, status: 'ACTIVE', createdAt: '', updatedAt: '' })
const page = <T>(items: T[]) => ({ items, nextCursor: null })

describe('general supervisor role', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  it('is a dashboard role with its own label and landing page', () => {
    expect(getDashboardRoles(['GENERAL_SUPERVISOR'])).toEqual(['generalSupervisor'])
    expect(roleLabelByRole.generalSupervisor).toBe('Superviseur général')
    expect(dashboardRouteByRole.generalSupervisor).toBe('general-supervisor-missions')
  })

  it('activates the session of a general supervisor account', async () => {
    vi.spyOn(authService, 'confirmTotp').mockResolvedValue({ accessToken: 'token', refreshToken: 'refresh', tokenType: 'Bearer', expiresIn: 900 })
    vi.spyOn(userService, 'findOne').mockResolvedValue(user('usr_gs', ['GENERAL_SUPERVISOR']))
    const auth = useAuthStore()
    auth.userId = 'usr_gs'
    expect(await auth.confirmTotp('123456')).toBe(true)
    expect(auth.activeRole).toBe('generalSupervisor')
  })

  it('offers a read-only menu, without devices nor check programmes', () => {
    const items = dashboardNavigation.filter((item) => item.allowedRoles.includes('generalSupervisor'))
    expect(items.map((item) => item.title)).toEqual(['Missions', 'Zones', 'Sites', 'Équipes', 'Planning', 'Sessions', 'Périodes', 'Contrôles', 'Exports', 'Journal d’activité'])
    expect(items.every((item) => item.routeName.startsWith('general-supervisor-') && item.allowedRoles.length === 1)).toBe(true)
    expect(items.some((item) => /devices|schedules|adjustments|create|edit|import/.test(item.routeName))).toBe(false)
  })
})

describe('zone store', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  it('loads the zones and offers only the active ones', async () => {
    vi.spyOn(zoneService, 'list').mockResolvedValue(page([zone({ id: 'b', name: 'Yopougon' }), zone({ id: 'a', name: 'Abobo', status: 'ARCHIVED' })]))
    const store = useZoneStore()
    await store.loadZones()
    expect(store.zones.map((item) => item.name)).toEqual(['Abobo', 'Yopougon'])
    expect(store.activeZones.map((item) => item.id)).toEqual(['b'])
  })

  it('creates a zone with a trimmed payload', async () => {
    const create = vi.spyOn(zoneService, 'create').mockResolvedValue(zone())
    await useZoneStore().createZone({ name: '  Cocody ', description: ' ', generalSupervisorUserIds: ['usr_gs'], commune: { osmType: 'relation', osmId: 1 } })
    expect(create).toHaveBeenCalledWith({ name: 'Cocody', commune: { osmType: 'relation', osmId: 1 }, description: undefined, generalSupervisorUserIds: ['usr_gs'] })
  })

  it('patches only the changed fields and replaces the supervisors only when they changed', async () => {
    vi.spyOn(zoneService, 'list').mockResolvedValue(page([zone()]))
    const patch = vi.spyOn(zoneService, 'update').mockResolvedValue(zone({ name: 'Cocody Nord' }))
    const put = vi.spyOn(zoneService, 'setGeneralSupervisors').mockResolvedValue(zone({ name: 'Cocody Nord', generalSupervisorUserIds: ['usr_gs', 'usr_gs2'] }))
    const store = useZoneStore()
    await store.loadZones()

    await store.updateZone('zon_1', { name: 'Cocody', description: '', generalSupervisorUserIds: ['usr_gs'] })
    expect(patch).not.toHaveBeenCalled()
    expect(put).not.toHaveBeenCalled()

    await store.updateZone('zon_1', { name: 'Cocody Nord', description: '', generalSupervisorUserIds: ['usr_gs2', 'usr_gs'] })
    expect(patch).toHaveBeenCalledWith('zon_1', { name: 'Cocody Nord' })
    expect(put).toHaveBeenCalledWith('zon_1', { userIds: ['usr_gs2', 'usr_gs'] })
    expect(store.findZone('zon_1')?.generalSupervisorUserIds).toHaveLength(2)
  })

  it('archives a zone', async () => {
    vi.spyOn(zoneService, 'list').mockResolvedValue(page([zone()]))
    vi.spyOn(zoneService, 'archive').mockResolvedValue(zone({ status: 'ARCHIVED' }))
    const store = useZoneStore()
    await store.loadZones()
    await store.archiveZone('zon_1')
    expect(store.activeZones).toHaveLength(0)
  })

  it('translates the zone refusals', () => {
    expect(zoneErrorMessage(apiError(409, { code: 'ZONE_NAME_TAKEN' }), 'Impossible')).toMatch(/porte déjà ce nom/)
    expect(zoneErrorMessage(apiError(409, { code: 'ZONE_SUPERVISOR_INVALID' }), 'Impossible')).toMatch(/Superviseur général/)
    expect(zoneErrorMessage(apiError(409, { code: 'ZONE_ARCHIVED' }), 'Impossible')).toMatch(/archivée/)
    expect(zoneErrorMessage(apiError(500, { code: 'OTHER', detail: 'Panne.' }), 'Impossible d’enregistrer la zone.')).toBe('Impossible d’enregistrer la zone : panne.')
  })
})

describe('mission zone', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  it('sends the zone at creation and clears it on update', async () => {
    const create = vi.spyOn(missionService, 'create').mockResolvedValue({ ...mission('mis_1', 'zon_1'), supervisorUserId: 'usr_sup' })
    const update = vi.spyOn(missionService, 'update').mockResolvedValue(mission('mis_1'))
    const store = useAdministratorStore()
    await store.createMission({ title: 'Nettoyage', notes: '', startAt: '', endAt: '', supervisorUserId: 'usr_sup', zoneId: 'zon_1' })
    expect(create.mock.calls[0]![0]).toMatchObject({ zoneId: 'zon_1' })
    expect(store.getMissionById('mis_1')?.zoneId).toBe('zon_1')

    await store.updateMission('mis_1', { title: 'mis_1', notes: '', startAt: '', endAt: '', supervisorUserId: '', zoneId: null })
    expect(update).toHaveBeenCalledWith('mis_1', { zoneId: null })
  })
})

describe('general supervisor scope', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  it('shows the missions the API returns, minus those of an archived zone, and only their sites', async () => {
    const auth = useAuthStore()
    auth.activeRole = 'generalSupervisor'
    auth.currentUser = user('usr_gs', ['GENERAL_SUPERVISOR'])
    vi.spyOn(missionService, 'list').mockResolvedValue(page([mission('mis_a', 'zon_1'), mission('mis_b', 'zon_old')]))
    vi.spyOn(siteService, 'list').mockResolvedValue(page([site('sit_a', 'mis_a'), site('sit_b', 'mis_b'), site('sit_c', 'mis_other')]))
    vi.spyOn(zoneService, 'list').mockResolvedValue(page([zone(), zone({ id: 'zon_old', status: 'ARCHIVED' })]))
    const store = useSupervisorStore()
    await store.loadScope(true)
    expect(store.missions.map((item) => item.id)).toEqual(['mis_a'])
    expect(store.sites.map((item) => item.id)).toEqual(['sit_a'])
  })
})

describe('zone mock scope', () => {
  const users = [
    user(MOCK_GENERAL_SUPERVISOR_ID, ['GENERAL_SUPERVISOR']),
    user('usr_admin', ['ADMIN']),
    user('usr_david', ['SUPERVISOR']),
    user('usr_chef_eboueurs', ['TEAM_LEAD', 'AGENT'], 'team_eboueurs'),
    user('usr_other_chef', ['TEAM_LEAD', 'AGENT'], 'team_other'),
  ]
  const missions = [
    { ...mission('mission-1', 'zone-cocody'), supervisorUserId: 'usr_david' },
    { ...mission('mission-2', 'zone-yopougon'), supervisorUserId: 'usr_other_sup' },
    { ...mission('mission-4', 'zone-plateau'), supervisorUserId: 'usr_plateau_sup' },
  ]
  const sites = [site('site-1', 'mission-1', 'team_eboueurs'), site('site-2', 'mission-2', 'team_other')]
  const teams = [{ id: 'team_eboueurs', name: 'Eboueurs', leadUserId: 'usr_chef_eboueurs', createdAt: '', updatedAt: '' }, { id: 'team_other', name: 'Autre', leadUserId: 'usr_other_chef', createdAt: '', updatedAt: '' }]
  const mock = createZoneMock({ users: () => users, missions: () => missions, sites: () => sites, teams: () => teams })
  const as = (userId: string) => new Request('https://api.test/missions', { headers: { Authorization: `Bearer ${mockAccessToken({ sub: userId, roles: [] })}` } })
  const log = (actorId: string) => ({ id: actorId, actorId } as AuditLogResponse)

  it('limits a general supervisor to the missions of his active zones', () => {
    const inScope = mock.missionScope(as(MOCK_GENERAL_SUPERVISOR_ID))!
    // mission-4 appartient au Plateau, zone archivée : elle ne lui montre plus rien.
    expect(missions.filter(inScope).map((item) => item.id)).toEqual(['mission-1'])
    expect(mock.missionScope(as('usr_admin'))).toBeNull()
  })

  it('shows him the actions of David and of the Eboueurs lead, not those of another commune', () => {
    const inScope = mock.auditScope(as(MOCK_GENERAL_SUPERVISOR_ID))!
    expect(inScope(log('usr_david'))).toBe(true)
    expect(inScope(log('usr_chef_eboueurs'))).toBe(true)
    expect(inScope(log('usr_other_chef'))).toBe(false)
    expect(inScope(log('usr_plateau_sup'))).toBe(false)
  })
})
