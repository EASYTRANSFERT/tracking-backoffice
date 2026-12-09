import { setupServer } from 'msw/node'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { trackingHandlers } from '@/mocks/tracking-handlers'
import { loadAllTracks } from '@/utils/zone-tracking'
import type { UserResponse } from '@/types/user'
import type { ZoneLiveResponse, ZoneResponse, ZoneTracksQuery, ZoneTracksResponse } from '@/types/zone'

const base = 'http://mock.test'
const user = (id: string, names: string, roles: UserResponse['roles']): UserResponse => ({ id, matricule: id, names, phone: '', roles, status: 'ACTIVE', createdAt: '', updatedAt: '' })
const users = [user('admin', 'Ada Admin', ['ADMIN']), user('user-3', 'Fatou Bamba', ['TEAM_LEAD']), user('user-7', 'Mariame Touré', ['TEAM_LEAD']), user('user-gs-1', 'Awa Diallo', ['GENERAL_SUPERVISOR'])]
const zone: ZoneResponse = { id: 'zone-cocody', name: 'Cocody', status: 'ACTIVE', generalSupervisorUserIds: ['user-gs-1'], createdAt: '', updatedAt: '' }
const problem = (status: number, code: string, detail: string) => Response.json({ status, code, detail }, { status })
const server = setupServer(...trackingHandlers((path) => `${base}${path}`, problem, { users: () => users, findZone: (id) => (id === zone.id ? zone : undefined) }))
const headers = { Authorization: 'Bearer mock-access-token-admin' }
const get = async <T>(path: string) => (await fetch(`${base}${path}`, { headers })).json() as Promise<T>

describe('tracking mock', () => {
  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
  afterAll(() => server.close())

  it('serves today’s tracks in truncated pages, one segment per window, and live people', async () => {
    const pages: ZoneTracksQuery[] = []
    const { tracks } = await loadAllTracks(async (query) => {
      pages.push(query)
      const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value) as [string, string][])
      return get<ZoneTracksResponse>(`/zones/zone-cocody/tracks?${params}`)
    }, {})
    expect(pages.length).toBeGreaterThan(1)
    const lead = tracks.find((track) => track.userId === 'user-3')!
    expect(lead.segments).toHaveLength(2)
    const total = lead.segments.reduce((sum, segment) => sum + segment.points.length, 0)
    const full = await get<ZoneTracksResponse>('/zones/zone-cocody/tracks?userId=user-3')
    expect(full.items[0]!.segments.reduce((sum, segment) => sum + segment.points.length, 0)).toBe(total)

    const live = await get<ZoneLiveResponse>('/zones/zone-cocody/live')
    expect(live.items.map((item) => item.userId)).toEqual(expect.arrayContaining(['user-3', 'user-7']))
    expect(live.items.find((item) => item.userId === 'user-3')).toMatchObject({ firstName: 'Fatou', lastName: 'Bamba', siteId: 'site-cocody-market' })
  })

  it('rejects an invalid work schedule on the faulty slot and a non-supervisor account', async () => {
    const put = (id: string, slots: unknown) => fetch(`${base}/users/${id}/work-schedule`, { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ slots }) })
    const overlap = await put('user-gs-1', [{ weekday: 1, startTime: '08:00', endTime: '12:00' }, { weekday: 1, startTime: '11:00', endTime: '15:00' }])
    expect(overlap.status).toBe(400)
    expect((await overlap.json()).extensions.slot).toBe(1)
    expect((await put('user-3', [])).status).toBe(409)
    const saved = await put('user-gs-1', [{ weekday: 2, startTime: '08:00', endTime: '17:00' }])
    expect((await saved.json()).slots).toHaveLength(1)
    expect((await fetch(`${base}/zones/unknown/live`, { headers })).status).toBe(404)
  })
})
