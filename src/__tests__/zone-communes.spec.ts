import { AxiosError, type AxiosResponse } from 'axios'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import CommuneSearchField from '@/Components/zones/CommuneSearchField.vue'
import { mockCommunes } from '@/mocks/zone-handlers'
import vuetify from '@/plugins/vuetify'
import { apiClient } from '@/Services/api-client'
import { zoneService } from '@/Services/zone.service'
import { useZoneStore } from '@/stores/zone.store'
import {
  boundaryBounds, communeRef, communeSearchErrorMessage, createCommuneSearchScheduler, GEOCODER_UNAVAILABLE_MESSAGE, isCommuneQueryValid,
  noCommuneFoundMessage, sameCommune, siteLatLngs, zoneMapBounds,
} from '@/utils/zone-commune'
import { zoneErrorMessage } from '@/utils/zone-error'
import type { SiteResponse } from '@/types/site'
import type { CommuneSearchResult, ZoneResponse } from '@/types/zone'

const apiError = (status: number, data: unknown) => new AxiosError('error', 'ERR_BAD_REQUEST', undefined, undefined, { status, data } as AxiosResponse)
const koumassi: CommuneSearchResult = {
  name: 'Koumassi', displayName: 'Koumassi, Abidjan, Côte d’Ivoire', osmType: 'relation', osmId: 3377741,
  boundary: { type: 'Polygon', coordinates: [[[-3.97, 5.28], [-3.93, 5.28], [-3.93, 5.31], [-3.97, 5.28]]] },
}
const zone = (extra: Partial<ZoneResponse> = {}): ZoneResponse =>
  ({ id: 'zon_1', name: 'Koumassi', description: null, status: 'ACTIVE', generalSupervisorUserIds: [], createdAt: '', updatedAt: '', ...extra })
const site = (extra: Partial<SiteResponse>): SiteResponse => ({ id: 's', name: 's', radiusM: 50, status: 'ACTIVE', createdAt: '', updatedAt: '', ...extra })

describe('commune search scheduling', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('searches once, 600 ms after the last key, never on every key', () => {
    const run = vi.fn()
    const scheduler = createCommuneSearchScheduler(run)
    for (const text of ['K', 'Ko', 'Kou', 'Koum', 'Kouma', 'Koumassi']) {
      scheduler.type(text)
      vi.advanceTimersByTime(150)
    }
    expect(run).not.toHaveBeenCalled()
    vi.advanceTimersByTime(600)
    expect(run).toHaveBeenCalledExactlyOnceWith('Koumassi')
  })

  it('searches at once on Enter or « Rechercher », but never twice in the same second', () => {
    const run = vi.fn()
    const scheduler = createCommuneSearchScheduler(run)
    scheduler.submit(' Koumassi ')
    expect(run).toHaveBeenCalledWith('Koumassi')
    scheduler.submit('Cocody')
    expect(run).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(999)
    expect(run).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(1)
    expect(run).toHaveBeenLastCalledWith('Cocody')
  })

  it('does not search a too short query, nor again the query just searched while typing', () => {
    const run = vi.fn()
    const scheduler = createCommuneSearchScheduler(run)
    scheduler.type('K')
    vi.advanceTimersByTime(2000)
    expect(run).not.toHaveBeenCalled()
    scheduler.submit('Koumassi')
    vi.advanceTimersByTime(2000)
    scheduler.type('Koumassi ')
    vi.advanceTimersByTime(2000)
    expect(run).toHaveBeenCalledOnce()
    expect(isCommuneQueryValid('x'.repeat(101))).toBe(false)
  })
})

describe('commune search field', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('lists homonyms by full name and emits the chosen commune', async () => {
    const search = vi.spyOn(zoneService, 'searchCommunes').mockResolvedValue({ items: mockCommunes.filter((item) => item.name === 'Koumassi') })
    const wrapper = mount(CommuneSearchField, { global: { plugins: [vuetify] }, attachTo: document.body })
    const input = wrapper.find('input')
    for (const text of ['Ko', 'Kou', 'Koumassi']) await input.setValue(text)
    vi.advanceTimersByTime(600)
    await flushPromises()
    expect(search).toHaveBeenCalledOnce()
    const items = wrapper.findAll('.v-list-item')
    expect(items.map((item) => item.text())).toEqual(['Koumassi, Abidjan, Côte d’Ivoire', 'Koumassi, Bondoukou, Gontougo, Côte d’Ivoire'])
    await items[0]!.trigger('click')
    expect(wrapper.emitted('select')?.[0]?.[0]).toMatchObject({ osmType: 'relation', osmId: 3377741 })
    wrapper.unmount()
  })

  it('says when nothing is found, and when the directory is down', async () => {
    const search = vi.spyOn(zoneService, 'searchCommunes').mockResolvedValueOnce({ items: [] })
    const wrapper = mount(CommuneSearchField, { global: { plugins: [vuetify] }, attachTo: document.body })
    await wrapper.find('input').setValue('Koumasi')
    await wrapper.find('input').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.text()).toContain(noCommuneFoundMessage('Koumasi'))

    search.mockRejectedValueOnce(apiError(503, { code: 'GEOCODER_UNAVAILABLE' }))
    vi.advanceTimersByTime(1000)
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain(GEOCODER_UNAVAILABLE_MESSAGE)
    wrapper.unmount()
  })
})

describe('commune messages and references', () => {
  afterEach(() => vi.restoreAllMocks())

  it('explains the refusals', () => {
    expect(noCommuneFoundMessage(' Koumasi ')).toBe('Aucune commune trouvée pour « Koumasi ». Vérifiez l’orthographe.')
    expect(communeSearchErrorMessage(apiError(503, { code: 'GEOCODER_UNAVAILABLE' }))).toBe('Le service de cartographie ne répond pas, réessayez dans un instant.')
    expect(zoneErrorMessage(apiError(503, { code: 'GEOCODER_UNAVAILABLE' }), 'Impossible')).toBe(GEOCODER_UNAVAILABLE_MESSAGE)
    expect(zoneErrorMessage(apiError(422, { code: 'COMMUNE_NOT_FOUND' }), 'Impossible')).toContain('introuvable dans l’annuaire')
  })

  it('compares communes by OSM reference and sends only that reference', () => {
    expect(sameCommune(koumassi, { osmType: 'relation', osmId: 3377741 })).toBe(true)
    expect(sameCommune(koumassi, { osmType: 'node', osmId: 3377741 })).toBe(false)
    expect(sameCommune(koumassi, null)).toBe(false)
    expect(communeRef(koumassi)).toEqual({ osmType: 'relation', osmId: 3377741 })
  })

  it('calls GET /zones/communes with the query', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { items: [koumassi] } })
    expect((await zoneService.searchCommunes('Koumassi')).items).toHaveLength(1)
    expect(get).toHaveBeenCalledWith('/zones/communes', { params: { query: 'Koumassi' } })
  })
})

describe('zone map geometry', () => {
  it('turns site coordinates into Leaflet [latitude, longitude]', () => {
    expect(siteLatLngs(site({ kind: 'AREA', area: [{ latitude: 5.3, longitude: -4.1 }] }))).toEqual([[5.3, -4.1]])
    expect(siteLatLngs(site({ kind: 'SECTION', path: [{ latitude: 5.1, longitude: -4.0 }, { latitude: 5.2, longitude: -3.9 }], area: [{ latitude: 9, longitude: 9 }] })))
      .toEqual([[5.1, -4.0], [5.2, -3.9]])
    expect(siteLatLngs(site({ area: [{ latitude: Number.NaN, longitude: 1 }] }))).toEqual([])
  })

  it('reads GeoJSON (longitude, latitude) boundaries, polygons and multipolygons', () => {
    expect(boundaryBounds(koumassi.boundary)).toEqual([[5.28, -3.97], [5.31, -3.93]])
    expect(boundaryBounds({ type: 'MultiPolygon', coordinates: [[[[-4.02, 5.33], [-3.93, 5.40]]], [[[-3.99, 5.31], [-3.97, 5.32]]]] }))
      .toEqual([[5.31, -4.02], [5.40, -3.93]])
    expect(boundaryBounds(null)).toBeNull()
  })

  it('frames the commune, or failing that the sites', () => {
    const sites = [site({ kind: 'AREA', area: [{ latitude: 5.35, longitude: -3.99 }] }), site({ kind: 'SECTION', path: [{ latitude: 5.36, longitude: -3.96 }] })]
    expect(zoneMapBounds(koumassi.boundary, sites)).toEqual([[5.28, -3.97], [5.31, -3.93]])
    expect(zoneMapBounds(undefined, sites)).toEqual([[5.35, -3.99], [5.36, -3.96]])
    expect(zoneMapBounds(undefined, [])).toBeNull()
  })
})

describe('zone store and communes', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  it('requires a commune to create a zone and sends only its reference', async () => {
    const create = vi.spyOn(zoneService, 'create').mockResolvedValue(zone({ commune: { ...koumassi, boundary: undefined } }))
    const store = useZoneStore()
    await expect(store.createZone({ name: 'Koumassi', description: '', generalSupervisorUserIds: [] })).rejects.toThrow('Choisissez la commune')
    await store.createZone({ name: 'Koumassi', description: '', generalSupervisorUserIds: [], commune: koumassi })
    expect(create).toHaveBeenCalledWith({ name: 'Koumassi', commune: { osmType: 'relation', osmId: 3377741 }, description: undefined, generalSupervisorUserIds: [] })
  })

  it('sends the commune on update only when another one is chosen, which maps an older zone', async () => {
    const update = vi.spyOn(zoneService, 'update').mockImplementation(async (id) => zone({ id, commune: { ...koumassi, boundary: undefined } }))
    const store = useZoneStore()
    store.zones = [zone({ commune: { ...koumassi, boundary: undefined } }), zone({ id: 'zon_old', name: 'Ancienne' })]

    await store.updateZone('zon_1', { name: 'Koumassi', description: '', generalSupervisorUserIds: [], commune: { osmType: 'relation', osmId: 3377741 } })
    expect(update).not.toHaveBeenCalled()

    await store.updateZone('zon_old', { name: 'Ancienne', description: '', generalSupervisorUserIds: [], commune: koumassi })
    expect(update).toHaveBeenCalledWith('zon_old', { commune: { osmType: 'relation', osmId: 3377741 } })
  })

  it('reads a zone with the boundary of its commune', async () => {
    vi.spyOn(zoneService, 'findOne').mockResolvedValue(zone({ commune: koumassi }))
    expect((await useZoneStore().fetchZone('zon_1')).commune?.boundary?.type).toBe('Polygon')
  })
})
