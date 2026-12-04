import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { assignmentService } from '@/Services/assignment.service'
import { useAssignmentStore } from '@/stores/assignment.store'
import { buildReassignPayload, hasStarted, reasonError, toDateTimeInput } from '@/utils/assignment-reassign'
import type { AssignmentResponse } from '@/types/assignment'

const assignment = (extra: Partial<AssignmentResponse> = {}): AssignmentResponse => ({
  id: 'asg_1', userId: 'usr_1', siteId: 'sit_A', startAt: '2026-12-07T07:00:00.000Z', endAt: '2026-12-07T15:00:00.000Z',
  day: '2026-12-07', durationMin: 480, status: 'PLANNED', createdAt: '2026-12-01T08:00:00.000Z', updatedAt: '2026-12-01T08:00:00.000Z', ...extra,
})

describe('buildReassignPayload', () => {
  const beforeStart = new Date('2026-12-06T12:00:00.000Z')
  const during = new Date('2026-12-07T11:00:00.000Z')

  it('reassigns a future slot whole, without effectiveAt', () => {
    expect(hasStarted(assignment(), beforeStart)).toBe(false)
    expect(buildReassignPayload(assignment(), { siteId: 'sit_B', reason: '  Renfort sur le site B ', effectiveAt: '' }, beforeStart))
      .toEqual({ payload: { siteId: 'sit_B', reason: 'Renfort sur le site B' } })
  })

  it('sends the effective time of a started slot', () => {
    const effectiveAt = toDateTimeInput(during)
    expect(hasStarted(assignment(), during)).toBe(true)
    expect(buildReassignPayload(assignment(), { siteId: 'sit_B', reason: 'Renfort', effectiveAt }, during))
      .toEqual({ payload: { siteId: 'sit_B', reason: 'Renfort', effectiveAt: '2026-12-07T11:00:00.000Z' } })
  })

  it('sends detach: true only when the box is checked', () => {
    expect(buildReassignPayload(assignment(), { siteId: 'sit_C', reason: 'Renfort', effectiveAt: '', detach: true }, beforeStart))
      .toEqual({ payload: { siteId: 'sit_C', reason: 'Renfort', detach: true } })
    expect(buildReassignPayload(assignment(), { siteId: 'sit_C', reason: 'Renfort', effectiveAt: '', detach: false }, beforeStart))
      .not.toHaveProperty('payload.detach')
  })

  it('refuses a missing or invalid reason', () => {
    expect(reasonError('')).toMatch(/motif/)
    expect(reasonError('ab')).toMatch(/au moins 3/)
    expect(reasonError('x'.repeat(301))).toMatch(/300/)
    expect(buildReassignPayload(assignment(), { siteId: 'sit_B', reason: '   ', effectiveAt: '' }, beforeStart)).toHaveProperty('error')
  })

  it('refuses the current site, no site, or an effective time outside the slot', () => {
    expect(buildReassignPayload(assignment(), { siteId: null, reason: 'Renfort', effectiveAt: '' }, beforeStart)).toHaveProperty('error')
    expect(buildReassignPayload(assignment(), { siteId: 'sit_A', reason: 'Renfort', effectiveAt: '' }, beforeStart)).toHaveProperty('error')
    const afterEnd = toDateTimeInput(new Date('2026-12-07T16:00:00.000Z'))
    expect(buildReassignPayload(assignment(), { siteId: 'sit_B', reason: 'Renfort', effectiveAt: afterEnd }, during)).toHaveProperty('error')
  })
})

describe('assignment store reassign', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  it('replaces the old slot with previous and adds next', async () => {
    const previous = assignment({ endAt: '2026-12-07T11:00:00.000Z', durationMin: 240, reassignedToId: 'asg_2', reassignmentReason: 'Renfort', reassignedAt: '2026-12-07T11:00:00.000Z' })
    const next = assignment({ id: 'asg_2', siteId: 'sit_B', startAt: '2026-12-07T11:00:00.000Z', durationMin: 240, reassignedFromId: 'asg_1', reassignmentReason: 'Renfort', reassignedAt: '2026-12-07T11:00:00.000Z' })
    const reassign = vi.spyOn(assignmentService, 'reassign').mockResolvedValue({ previous, next })

    const store = useAssignmentStore()
    store.siteId = 'sit_A'
    store.assignments = [assignment(), assignment({ id: 'asg_3', day: '2026-12-08' })]
    await store.reassign('asg_1', { siteId: 'sit_B', reason: 'Renfort', effectiveAt: '2026-12-07T11:00:00.000Z' })

    expect(reassign).toHaveBeenCalledWith('asg_1', { siteId: 'sit_B', reason: 'Renfort', effectiveAt: '2026-12-07T11:00:00.000Z' })
    expect(store.assignments.map((item) => item.id).sort()).toEqual(['asg_1', 'asg_2', 'asg_3'])
    expect(store.assignments.find((item) => item.id === 'asg_1')?.endAt).toBe('2026-12-07T11:00:00.000Z')
    // La grille du site A garde l'ancien créneau ; le nouveau appartient au planning du site B.
    expect(store.byMemberAndDay.usr_1?.['2026-12-07']?.map((item) => item.id)).toEqual(['asg_1'])
    expect(store.isSaving).toBe(false)
  })

  it('keeps a slot cancelled by a reassignment visible, but not a plain cancellation', () => {
    const store = useAssignmentStore()
    store.siteId = 'sit_A'
    store.assignments = [
      assignment({ status: 'CANCELLED', reassignedToId: 'asg_2' }),
      assignment({ id: 'asg_4', status: 'CANCELLED', day: '2026-12-08' }),
    ]
    expect(store.byMemberAndDay.usr_1).toEqual({ '2026-12-07': [store.assignments[0]] })
  })
})
