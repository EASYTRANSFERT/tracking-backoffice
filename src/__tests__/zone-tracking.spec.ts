import { AxiosError, type AxiosResponse } from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'

import { useZoneTracking } from '@/composables/useZoneTracking'
import { zoneService } from '@/Services/zone.service'
import {
  applyToWeekdays, emptyGrid, gridFromSlots, rangeKey, scheduleEntries, slotsFromGrid, validateWorkSchedule,
  workScheduleErrorKey, workScheduleErrorMessage, WORK_SCHEDULE_SUBJECT_INVALID_MESSAGE,
} from '@/utils/work-schedule'
import {
  clampTrackDate, companyDate, companyTime, formatAgo, isStalePosition, loadAllTracks, mergeTracks, minutesSince,
  trackDateBounds, tracksSince, TRACKS_MAX_PAGES,
} from '@/utils/zone-tracking'
import type { PersonTrack, TrackSegment, ZoneTracksResponse } from '@/types/zone'

const point = (capturedAt: string, latitude = 5.3, longitude = -3.9) => ({ latitude, longitude, accuracyM: 10, capturedAt })
const segment = (windowStartAt: string, ...times: string[]): TrackSegment => ({ windowStartAt, windowEndAt: '2026-12-08T17:00:00Z', points: times.map((time) => point(time)) })
const track = (userId: string, ...segments: TrackSegment[]): PersonTrack => ({ userId, matricule: userId, firstName: 'Awa', lastName: 'Koné', role: 'TEAM_LEAD', segments })
const tracksPage = (items: PersonTrack[], truncated = false): ZoneTracksResponse => ({ date: '2026-12-08', serverTime: '2026-12-08T10:00:00Z', truncated, items })
const apiError = (status: number, data: unknown) => new AxiosError('error', 'ERR_BAD_REQUEST', undefined, undefined, { status, data } as AxiosResponse)

describe('zone tracks merge', () => {
  it('appends new points at the end of the segment with the same windowStartAt', () => {
    const current = [track('usr_1', segment('2026-12-08T08:00:00Z', '2026-12-08T08:01:00Z', '2026-12-08T08:02:00Z'))]
    const merged = mergeTracks(current, [track('usr_1', segment('2026-12-08T08:00:00Z', '2026-12-08T08:03:00Z'))])
    expect(merged[0]!.segments).toHaveLength(1)
    expect(merged[0]!.segments[0]!.points.map((item) => item.capturedAt)).toEqual(['2026-12-08T08:01:00Z', '2026-12-08T08:02:00Z', '2026-12-08T08:03:00Z'])
    // Rien n'est modifié sur place.
    expect(current[0]!.segments[0]!.points).toHaveLength(2)
  })

  it('creates a new segment for a new window and never joins two windows', () => {
    const current = [track('usr_1', segment('2026-12-08T08:00:00Z', '2026-12-08T11:59:00Z'))]
    const merged = mergeTracks(current, [track('usr_1', segment('2026-12-08T13:00:00Z', '2026-12-08T13:01:00Z'))])
    expect(merged[0]!.segments.map((item) => [item.windowStartAt, item.points.length])).toEqual([['2026-12-08T08:00:00Z', 1], ['2026-12-08T13:00:00Z', 1]])
  })

  it('ignores duplicated or older points, adds unknown people and keeps the others', () => {
    const current = [track('usr_1', segment('2026-12-08T08:00:00Z', '2026-12-08T08:05:00Z')), track('usr_2', segment('2026-12-08T08:00:00Z', '2026-12-08T08:01:00Z'))]
    const merged = mergeTracks(current, [
      track('usr_1', segment('2026-12-08T08:00:00Z', '2026-12-08T08:04:00Z', '2026-12-08T08:05:00Z', '2026-12-08T08:06:00Z')),
      track('usr_3', segment('2026-12-08T09:00:00Z', '2026-12-08T09:01:00Z')),
    ])
    expect(merged.map((item) => item.userId)).toEqual(['usr_1', 'usr_2', 'usr_3'])
    expect(merged[0]!.segments[0]!.points.map((item) => item.capturedAt)).toEqual(['2026-12-08T08:05:00Z', '2026-12-08T08:06:00Z'])
    expect(merged[1]).toBe(current[1])
  })

  it('computes since as the latest capturedAt across all people', () => {
    expect(tracksSince([])).toBeUndefined()
    expect(tracksSince([
      track('usr_1', segment('2026-12-08T08:00:00Z', '2026-12-08T08:05:00Z'), segment('2026-12-08T13:00:00Z')),
      track('usr_2', segment('2026-12-08T08:00:00Z', '2026-12-08T09:30:00Z')),
    ])).toBe('2026-12-08T09:30:00Z')
  })
})

describe('truncated tracks loop', () => {
  it('reloads with since = last capturedAt until truncated is false', async () => {
    const fetchPage = vi.fn()
      .mockResolvedValueOnce(tracksPage([track('usr_1', segment('2026-12-08T08:00:00Z', '2026-12-08T08:01:00Z', '2026-12-08T08:02:00Z'))], true))
      .mockResolvedValueOnce(tracksPage([track('usr_1', segment('2026-12-08T08:00:00Z', '2026-12-08T08:03:00Z')), track('usr_2', segment('2026-12-08T08:00:00Z', '2026-12-08T08:03:30Z'))], true))
      .mockResolvedValueOnce(tracksPage([track('usr_1', segment('2026-12-08T13:00:00Z', '2026-12-08T13:00:00Z'))], false))
    const { tracks } = await loadAllTracks(fetchPage, { date: '2026-12-08' })
    expect(fetchPage.mock.calls.map(([query]) => query)).toEqual([
      { date: '2026-12-08' },
      { date: '2026-12-08', since: '2026-12-08T08:02:00Z' },
      { date: '2026-12-08', since: '2026-12-08T08:03:30Z' },
    ])
    expect(tracks[0]!.segments.map((item) => item.points.length)).toEqual([3, 1])
    expect(tracks[1]!.userId).toBe('usr_2')
  })

  it('stops when a truncated page brings nothing newer, and after the page limit', async () => {
    const stuck = vi.fn().mockResolvedValue(tracksPage([track('usr_1', segment('2026-12-08T08:00:00Z', '2026-12-08T08:01:00Z'))], true))
    await loadAllTracks(stuck, { date: '2026-12-08' })
    expect(stuck).toHaveBeenCalledTimes(2)

    let minute = 0
    const endless = vi.fn().mockImplementation(async () => {
      minute += 1
      return tracksPage([track('usr_1', segment('2026-12-08T08:00:00Z', new Date(Date.UTC(2026, 11, 8, 8, minute)).toISOString()))], true)
    })
    await loadAllTracks(endless, {})
    expect(endless).toHaveBeenCalledTimes(TRACKS_MAX_PAGES)
  })

  it('merges an incremental refresh into the known tracks', async () => {
    const current = [track('usr_1', segment('2026-12-08T08:00:00Z', '2026-12-08T08:01:00Z'))]
    const fetchPage = vi.fn().mockResolvedValue(tracksPage([track('usr_1', segment('2026-12-08T08:00:00Z', '2026-12-08T08:02:00Z'))]))
    const { tracks } = await loadAllTracks(fetchPage, { date: '2026-12-08', since: '2026-12-08T08:01:00Z' }, current)
    expect(fetchPage).toHaveBeenCalledWith({ date: '2026-12-08', since: '2026-12-08T08:01:00Z' })
    expect(tracks[0]!.segments[0]!.points).toHaveLength(2)
  })
})

describe('stale positions and dates', () => {
  it('flags a position older than 5 minutes compared with serverTime', () => {
    expect(isStalePosition('2026-12-08T09:55:00Z', '2026-12-08T10:00:00Z')).toBe(false)
    expect(isStalePosition('2026-12-08T09:54:59Z', '2026-12-08T10:00:00Z')).toBe(true)
    expect(minutesSince('2026-12-08T09:50:00Z', '2026-12-08T10:00:05Z')).toBe(10)
    expect(formatAgo('2026-12-08T09:59:40Z', '2026-12-08T10:00:00Z')).toBe('à l’instant')
    expect(formatAgo('2026-12-08T09:50:00Z', '2026-12-08T10:00:00Z')).toBe('il y a 10 min')
    expect(formatAgo('2026-12-08T08:55:00Z', '2026-12-08T10:00:00Z')).toBe('il y a 1 h 05')
  })

  it('uses the company timezone for today, times and the 30-day window', () => {
    const instant = new Date('2026-12-08T23:30:00Z')
    expect(companyDate(instant, 'Africa/Abidjan')).toBe('2026-12-08')
    expect(companyDate(instant, 'Asia/Tokyo')).toBe('2026-12-09')
    expect(companyTime('2026-12-08T17:00:00Z', 'Africa/Abidjan')).toBe('17:00')
    const bounds = trackDateBounds(instant, 'Africa/Abidjan')
    expect(bounds).toEqual({ min: '2026-11-08', max: '2026-12-08' })
    expect(clampTrackDate('2026-10-01', bounds)).toBe('2026-11-08')
    expect(clampTrackDate('2027-01-01', bounds)).toBe('2026-12-08')
    expect(clampTrackDate('', bounds)).toBe('2026-12-08')
    expect(clampTrackDate('2026-12-01', bounds)).toBe('2026-12-01')
  })
})

describe('work schedule', () => {
  it('builds the grid from the API slots and sends them back Monday to Sunday', () => {
    const grid = gridFromSlots([{ weekday: 3, startTime: '13:00', endTime: '17:00' }, { weekday: 3, startTime: '08:00', endTime: '12:00' }, { weekday: 1, startTime: '08:00', endTime: '17:00' }])
    expect(grid[3]).toEqual([{ startTime: '08:00', endTime: '12:00' }, { startTime: '13:00', endTime: '17:00' }])
    expect(slotsFromGrid(grid).map((slot) => `${slot.weekday} ${slot.startTime}`)).toEqual(['1 08:00', '3 08:00', '3 13:00'])
    expect(slotsFromGrid(emptyGrid())).toEqual([])
  })

  it('applies Monday from Monday to Friday, weekend untouched', () => {
    const grid = gridFromSlots([{ weekday: 1, startTime: '08:00', endTime: '12:00' }, { weekday: 1, startTime: '13:00', endTime: '17:00' }, { weekday: 6, startTime: '09:00', endTime: '11:00' }])
    const applied = applyToWeekdays(grid)
    expect([1, 2, 3, 4, 5].every((weekday) => applied[weekday]!.length === 2)).toBe(true)
    expect(applied[6]).toEqual([{ startTime: '09:00', endTime: '11:00' }])
    expect(slotsFromGrid(applied)).toHaveLength(11)
    applied[2]![0]!.startTime = '07:00'
    expect(applied[1]![0]!.startTime).toBe('08:00')
  })

  it('rejects an end before the start, an overlap and a malformed time', () => {
    const grid = emptyGrid()
    grid[1] = [{ startTime: '17:00', endTime: '08:00' }]
    grid[2] = [{ startTime: '08:00', endTime: '12:00' }, { startTime: '11:00', endTime: '15:00' }]
    grid[3] = [{ startTime: '08:00', endTime: '12:00' }, { startTime: '12:00', endTime: '17:00' }]
    grid[4] = [{ startTime: '8h', endTime: '12:00' }]
    grid[5] = [{ startTime: '08:00', endTime: '09:00' }, { startTime: '10:00', endTime: '11:00' }, { startTime: '12:00', endTime: '13:00' }]
    const errors = validateWorkSchedule(grid)
    expect(errors[rangeKey(1, 0)]).toMatch(/fin doit être après le début/)
    expect(errors[rangeKey(2, 0)]).toMatch(/chevauche/)
    expect(errors[rangeKey(2, 1)]).toMatch(/chevauche/)
    expect(errors[rangeKey(3, 0)]).toBeUndefined()
    expect(errors[rangeKey(3, 1)]).toBeUndefined()
    expect(errors[rangeKey(4, 0)]).toMatch(/HH:mm/)
    expect(errors[rangeKey(5, 2)]).toMatch(/Deux plages/)
    expect(validateWorkSchedule(applyToWeekdays(gridFromSlots([{ weekday: 1, startTime: '08:00', endTime: '17:00' }])))).toEqual({})
  })

  it('maps the server error to the faulty range and explains a non-supervisor account', () => {
    const grid = gridFromSlots([{ weekday: 1, startTime: '08:00', endTime: '12:00' }, { weekday: 2, startTime: '08:00', endTime: '12:00' }, { weekday: 2, startTime: '13:00', endTime: '17:00' }])
    const sent = scheduleEntries(grid)
    expect(workScheduleErrorKey(apiError(400, { code: 'VALIDATION_FAILED', extensions: { slot: 2 } }), sent)).toBe(rangeKey(2, 1))
    expect(workScheduleErrorKey(apiError(400, { code: 'VALIDATION_FAILED', extensions: { slot: 'slots[0]' } }), sent)).toBe(rangeKey(1, 0))
    expect(workScheduleErrorKey(apiError(400, { code: 'VALIDATION_FAILED', extensions: { slot: { weekday: 2, startTime: '13:00' } } }), sent)).toBe(rangeKey(2, 1))
    expect(workScheduleErrorKey(apiError(400, { code: 'VALIDATION_FAILED' }), sent)).toBeNull()
    expect(workScheduleErrorKey(apiError(409, { code: 'WORK_SCHEDULE_SUBJECT_INVALID' }), sent)).toBeNull()
    expect(workScheduleErrorMessage(apiError(409, { code: 'WORK_SCHEDULE_SUBJECT_INVALID' }))).toBe(WORK_SCHEDULE_SUBJECT_INVALID_MESSAGE)
  })
})

describe('zone tracking timers', () => {
  let visibility: DocumentVisibilityState = 'visible'
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-08T10:00:00Z'))
    visibility = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  function mount(date = '2026-12-08') {
    const live = vi.spyOn(zoneService, 'live').mockResolvedValue({ serverTime: '2026-12-08T10:00:00Z', items: [] })
    const tracks = vi.spyOn(zoneService, 'tracks').mockResolvedValue(tracksPage([track('usr_1', segment('2026-12-08T08:00:00Z', '2026-12-08T09:59:00Z'))]))
    const scope = effectScope()
    const dateRef = ref(date)
    const tracking = scope.run(() => useZoneTracking({ zoneId: ref('zon_1'), date: dateRef, enabled: ref(true), timeZone: ref('Africa/Abidjan') }))!
    return { live, tracks, scope, tracking, dateRef }
  }

  it('polls /live every 15 s and /tracks every 30 s with since, today', async () => {
    const { live, tracks, scope } = mount()
    await vi.advanceTimersByTimeAsync(0)
    expect(live).toHaveBeenCalledTimes(1)
    expect(tracks).toHaveBeenLastCalledWith('zon_1', { date: '2026-12-08' })
    await vi.advanceTimersByTimeAsync(30_000)
    expect(live).toHaveBeenCalledTimes(3)
    expect(tracks).toHaveBeenCalledTimes(2)
    expect(tracks).toHaveBeenLastCalledWith('zon_1', { date: '2026-12-08', since: '2026-12-08T09:59:00Z' })
    scope.stop()
  })

  it('stops when the tab is hidden and resumes when it is visible again', async () => {
    const { live, scope } = mount()
    await vi.advanceTimersByTimeAsync(0)
    visibility = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(live).toHaveBeenCalledTimes(1)
    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(live).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(15_000)
    expect(live).toHaveBeenCalledTimes(3)
    scope.stop()
  })

  it('stops when leaving the page', async () => {
    const { live, tracks, scope } = mount()
    await vi.advanceTimersByTimeAsync(0)
    scope.stop()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(live).toHaveBeenCalledTimes(1)
    expect(tracks).toHaveBeenCalledTimes(1)
  })

  it('loads a past day once, tracks only, without /live nor refresh', async () => {
    const { live, tracks, scope, tracking, dateRef } = mount()
    await vi.advanceTimersByTimeAsync(0)
    dateRef.value = '2026-12-01'
    await nextTick()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(tracking.isToday.value).toBe(false)
    expect(live).toHaveBeenCalledTimes(1)
    expect(tracks).toHaveBeenCalledTimes(2)
    expect(tracks).toHaveBeenLastCalledWith('zon_1', { date: '2026-12-01' })
    expect(tracking.live.value).toEqual([])
    expect(tracking.isPolling()).toBe(false)
    scope.stop()
  })
})
