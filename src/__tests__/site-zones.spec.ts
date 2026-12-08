import { AxiosError, type AxiosResponse } from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockAccessToken } from '@/mocks/mock-tokens'
import { createZoneMock, MOCK_GENERAL_SUPERVISOR_ID, MOCK_OTHER_GENERAL_SUPERVISOR_ID } from '@/mocks/zone-handlers'
import { apiClient } from '@/Services/api-client'
import { missionService } from '@/Services/mission.service'
import { siteService } from '@/Services/site.service'
import { zoneService } from '@/Services/zone.service'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useAuthStore } from '@/stores/auth.store'
import { mapSite } from '@/stores/mappers'
import { useSupervisorStore } from '@/stores/supervisor.store'
import { useZoneStore } from '@/stores/zone.store'
import {
  ALL_ZONES, filterSitesByZone, NO_ZONE, SITE_KIND_IN_ZONE_LABELS, SITE_ZONE_ARCHIVED_MESSAGE, SITE_ZONE_NOT_FOUND_MESSAGE,
  SITE_ZONE_OUT_OF_SCOPE_MESSAGE, siteZoneErrorMessage, siteZoneName, siteZoneOptions, siteZonePayload, zoneFilterItems, zoneSitesQuery,
} from '@/utils/site-zone'
import type { SiteInput } from '@/types/administrator'
import type { MissionResponse } from '@/types/mission'
import type { SiteResponse } from '@/types/site'
import type { UserResponse } from '@/types/user'
import type { ZoneResponse } from '@/types/zone'

const apiError = (status: number, data: unknown) => new AxiosError('error', 'ERR_BAD_REQUEST', undefined, undefined, { status, data } as AxiosResponse)
const zone = (id: string, name: string, status: ZoneResponse['status'] = 'ACTIVE'): ZoneResponse =>
  ({ id, name, description: null, status, generalSupervisorUserIds: [], createdAt: '', updatedAt: '' })
const site = (id: string, extra: Partial<SiteResponse> = {}): SiteResponse =>
  ({ id, name: id, area: [], radiusM: 100, status: 'ACTIVE', createdAt: '', updatedAt: '', ...extra })
const mission = (id: string, zoneId?: string): MissionResponse => ({ id, code: id, name: id, status: 'OPEN', zoneId, createdAt: '', updatedAt: '' })
const user = (id: string, roles: UserResponse['roles']): UserResponse => ({ id, matricule: id, names: `Prénom ${id}`, phone: '+2250700000000', roles, status: 'ACTIVE', createdAt: '', updatedAt: '' })
const page = <T>(items: T[], nextCursor: string | null = null) => ({ items, nextCursor })

const cocody = zone('zon_cocody', 'Cocody')
const yopougon = zone('zon_yop', 'Yopougon')
const plateau = zone('zon_plateau', 'Plateau', 'ARCHIVED')

describe('zone field of the site form', () => {
  it('offers « Aucune zone » first, selected by default, when creating', () => {
    expect(siteZoneOptions([cocody, yopougon])).toEqual([
      { title: 'Aucune zone', value: NO_ZONE },
      { title: 'Cocody', value: 'zon_cocody' },
      { title: 'Yopougon', value: 'zon_yop' },
    ])
  })

  it('does not offer « Aucune » once the site has a zone', () => {
    expect(siteZoneOptions([cocody, yopougon], 'zon_cocody').map((item) => item.value)).toEqual(['zon_cocody', 'zon_yop'])
  })

  it('keeps the current zone of the site when it is no longer active', () => {
    expect(siteZoneOptions([cocody], 'zon_plateau', [cocody, plateau])[0]).toEqual({ title: 'Plateau (archivée)', value: 'zon_plateau' })
    expect(siteZoneOptions([cocody], 'zon_unknown')[0]).toEqual({ title: 'Zone actuelle', value: 'zon_unknown' })
  })

  it('sends zoneId only when a zone is chosen, and on update only when it changed', () => {
    expect(siteZonePayload(NO_ZONE)).toEqual({})
    expect(siteZonePayload(undefined)).toEqual({})
    expect(siteZonePayload('zon_cocody')).toEqual({ zoneId: 'zon_cocody' })
    expect(siteZonePayload('zon_cocody', 'zon_cocody')).toEqual({})
    expect(siteZonePayload('zon_yop', 'zon_cocody')).toEqual({ zoneId: 'zon_yop' })
  })
})

describe('zone of a site in lists and details', () => {
  it('shows the zone name from the loaded zones, or « — »', () => {
    expect(siteZoneName('zon_cocody', [cocody])).toBe('Cocody')
    expect(siteZoneName(undefined, [cocody])).toBe('—')
    expect(siteZoneName('zon_unknown', [cocody])).toBe('—')
  })

  it('maps zoneId from the API response', () => {
    expect(mapSite(site('sit_1', { zoneId: 'zon_cocody' })).zoneId).toBe('zon_cocody')
    expect(mapSite(site('sit_2', { zoneId: null })).zoneId).toBeUndefined()
  })

  it('filters the site list by zone, archived zones included in the choices', () => {
    const sites = [{ id: 'a', zoneId: 'zon_cocody' }, { id: 'b' }, { id: 'c', zoneId: 'zon_yop' }]
    expect(filterSitesByZone(sites, ALL_ZONES)).toBe(sites)
    expect(filterSitesByZone(sites, 'zon_cocody').map((item) => item.id)).toEqual(['a'])
    expect(zoneFilterItems([yopougon, plateau, cocody])).toEqual([
      { title: 'Cocody', value: 'zon_cocody' },
      { title: 'Plateau (archivée)', value: 'zon_plateau' },
      { title: 'Yopougon', value: 'zon_yop' },
    ])
  })

  it('labels site kinds in a zone as Surface and Tronçon', () => {
    expect(SITE_KIND_IN_ZONE_LABELS).toEqual({ AREA: 'Surface', SECTION: 'Tronçon' })
  })
})

describe('site refusals about the zone', () => {
  const action = 'Impossible d’enregistrer le site.'

  it('explains an archived zone', () => {
    expect(siteZoneErrorMessage(apiError(409, { code: 'ZONE_ARCHIVED', detail: 'Zone archivée.' }), action)).toBe(SITE_ZONE_ARCHIVED_MESSAGE)
  })

  it('explains a zone outside the general supervisor scope', () => {
    const error = apiError(403, { code: 'DELEGATION_OUT_OF_SCOPE', detail: 'Hors périmètre.', extensions: { field: 'zoneId' } })
    expect(siteZoneErrorMessage(error, action)).toBe(SITE_ZONE_OUT_OF_SCOPE_MESSAGE)
    expect(siteZoneErrorMessage(apiError(403, { code: 'DELEGATION_OUT_OF_SCOPE', detail: 'Cette zone n’est pas la vôtre.' }), action)).toBe(SITE_ZONE_OUT_OF_SCOPE_MESSAGE)
  })

  it('keeps the delegation message when the refusal is about something else', () => {
    const error = apiError(403, { code: 'DELEGATION_OUT_OF_SCOPE', detail: 'Cette équipe n’est pas dans votre périmètre.', extensions: { field: 'teamId' } })
    expect(siteZoneErrorMessage(error, action)).toBe('Impossible d’enregistrer le site : hors de votre périmètre. Cette équipe n’est pas dans votre périmètre.')
  })

  it('explains an unknown zone, but not an unknown site', () => {
    expect(siteZoneErrorMessage(apiError(404, { code: 'NOT_FOUND', detail: 'Zone introuvable.' }), action)).toBe(SITE_ZONE_NOT_FOUND_MESSAGE)
    expect(siteZoneErrorMessage(apiError(404, { code: 'NOT_FOUND', detail: 'Site introuvable.' }), action)).toBe('Impossible d’enregistrer le site : site introuvable.')
  })
})

describe('site store with zones', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  const points = [{ latitude: 5.1, longitude: -4.1 }, { latitude: 5.2, longitude: -4.2 }, { latitude: 5.3, longitude: -4.3 }]
  const input = (extra: Partial<SiteInput> = {}): SiteInput => ({ name: 'Marché', address: 'Cocody', managerId: 'usr_sup', kind: 'AREA', points, ...extra })

  it('creates a site without zone as before, and with a zone when one is chosen', async () => {
    const create = vi.spyOn(siteService, 'create').mockImplementation(async (payload) => site('sit_new', { name: payload.name, zoneId: payload.zoneId }))
    const store = useAdministratorStore()

    await store.createSite(input({ zoneId: NO_ZONE }))
    expect(create.mock.calls[0]![0]).not.toHaveProperty('zoneId')

    await store.createSite(input({ zoneId: 'zon_cocody' }))
    expect(create.mock.calls[1]![0]).toMatchObject({ zoneId: 'zon_cocody' })
    expect(store.getSiteById('sit_new')?.zoneId).toBe('zon_cocody')
  })

  it('changes the zone of a site, and sends nothing when it did not change', async () => {
    const update = vi.spyOn(siteService, 'update').mockImplementation(async (id, payload) => site(id, { name: 'Marché', address: 'Cocody', managerId: 'usr_sup', zoneId: payload.zoneId }))
    const store = useAdministratorStore()
    store.sites = [{ ...mapSite(site('sit_1', { name: 'Marché', address: 'Cocody', managerId: 'usr_sup', zoneId: 'zon_cocody', area: points })) }]

    await store.updateSite('sit_1', input({ zoneId: 'zon_cocody' }))
    expect(update).not.toHaveBeenCalled()

    await store.updateSite('sit_1', input({ zoneId: 'zon_yop' }))
    expect(update).toHaveBeenCalledWith('sit_1', { zoneId: 'zon_yop' })
    expect(store.getSiteById('sit_1')?.zoneId).toBe('zon_yop')
  })

  it('loads every site of a zone for the « Zone » filter, with GET /sites?zoneId=', async () => {
    const list = vi.spyOn(siteService, 'list')
      .mockResolvedValueOnce(page([site('sit_1', { zoneId: 'zon_cocody' })], 'next'))
      .mockResolvedValueOnce(page([site('sit_2', { zoneId: 'zon_cocody' })]))
    const store = useAdministratorStore()
    await store.loadZoneSites('zon_cocody')
    expect(list).toHaveBeenNthCalledWith(1, { cursor: undefined, limit: 200, zoneId: 'zon_cocody' })
    expect(list).toHaveBeenNthCalledWith(2, { cursor: 'next', limit: 200, zoneId: 'zon_cocody' })
    expect(filterSitesByZone(store.sites, 'zon_cocody').map((item) => item.id).sort()).toEqual(['sit_1', 'sit_2'])
  })

  it('offers the active zones of GET /zones?status=ACTIVE, every page', async () => {
    const list = vi.spyOn(zoneService, 'list')
      .mockResolvedValueOnce(page([yopougon], 'next'))
      .mockResolvedValueOnce(page([cocody]))
    const store = useZoneStore()
    await store.loadZoneOptions()
    expect(list).toHaveBeenNthCalledWith(1, { cursor: undefined, limit: 200, status: 'ACTIVE' })
    expect(list).toHaveBeenNthCalledWith(2, { cursor: 'next', limit: 200, status: 'ACTIVE' })
    expect(store.zoneOptions.map((item) => item.name)).toEqual(['Cocody', 'Yopougon'])
  })
})

describe('sites of a zone', () => {
  afterEach(() => vi.restoreAllMocks())

  it('calls GET /zones/:id/sites with the cursor and the status filter', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: page([site('sit_1')], 'c2') })
    const result = await zoneService.listSites('zon_cocody', zoneSitesQuery('ARCHIVED', 'c1', 20))
    expect(get).toHaveBeenCalledWith('/zones/zon_cocody/sites', { params: { cursor: 'c1', limit: 20, status: 'ARCHIVED' } })
    expect(result.nextCursor).toBe('c2')
    expect(zoneSitesQuery('all', undefined, 20)).toEqual({ cursor: undefined, limit: 20 })
  })
})

describe('general supervisor and site zones', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  it('sees the sites attached to his active zones, even without a mission of his', async () => {
    const auth = useAuthStore()
    auth.activeRole = 'generalSupervisor'
    auth.currentUser = user('usr_gs', ['GENERAL_SUPERVISOR'])
    vi.spyOn(missionService, 'list').mockResolvedValue(page([mission('mis_a', 'zon_cocody')]))
    vi.spyOn(siteService, 'list').mockResolvedValue(page([
      site('sit_mission', { missionId: 'mis_a' }),
      site('sit_zone', { zoneId: 'zon_cocody' }),
      site('sit_archived_zone', { zoneId: 'zon_plateau' }),
    ]))
    vi.spyOn(zoneService, 'list').mockResolvedValue(page([cocody, plateau]))
    const store = useSupervisorStore()
    await store.loadScope(true)
    expect(store.sites.map((item) => item.id)).toEqual(['sit_mission', 'sit_zone'])
  })

  describe('mock API', () => {
    const users = [user(MOCK_GENERAL_SUPERVISOR_ID, ['GENERAL_SUPERVISOR']), user(MOCK_OTHER_GENERAL_SUPERVISOR_ID, ['GENERAL_SUPERVISOR']), user('usr_admin', ['ADMIN'])]
    const sites = [site('site-zone', { zoneId: 'zone-cocody' }), site('site-other', { zoneId: 'zone-yopougon' })]
    const mock = createZoneMock({ users: () => users, missions: () => [], sites: () => sites, teams: () => [] })
    const as = (userId: string) => new Request('https://api.test/sites', { headers: { Authorization: `Bearer ${mockAccessToken({ sub: userId, roles: [] })}` } })
    const problem = (status: number, code: string, detail: string) => Response.json({ code, detail }, { status })

    it('refuses an archived, unknown or foreign zone, and a removal', async () => {
      expect(mock.siteZoneProblem(undefined, as('usr_admin'), problem)).toBeUndefined()
      expect(mock.siteZoneProblem('zone-yopougon', as('usr_admin'), problem)).toBeUndefined()
      expect(mock.siteZoneProblem('zone-plateau', as('usr_admin'), problem)?.status).toBe(409)
      expect(mock.siteZoneProblem('zone-nowhere', as('usr_admin'), problem)?.status).toBe(404)
      expect(mock.siteZoneProblem(null, as('usr_admin'), problem)?.status).toBe(400)
      const foreign = mock.siteZoneProblem('zone-yopougon', as(MOCK_GENERAL_SUPERVISOR_ID), problem)!
      expect(foreign.status).toBe(403)
      expect(await foreign.json()).toMatchObject({ code: 'DELEGATION_OUT_OF_SCOPE', extensions: { field: 'zoneId' } })
    })

    it('limits a general supervisor to the sites of his zones', () => {
      expect(sites.filter(mock.siteScope(as(MOCK_GENERAL_SUPERVISOR_ID))!).map((item) => item.id)).toEqual(['site-zone'])
    })
  })
})
