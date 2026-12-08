import { isAxiosError } from 'axios'

import { apiErrorCode, getApiErrorMessage, getErrorReason } from '@/utils/api-error'
import type { WorkScheduleSlot } from '@/types/user'

/** Jours de la grille : 1 = lundi … 7 = dimanche. */
export const WEEKDAYS = [
  { weekday: 1, label: 'Lundi' },
  { weekday: 2, label: 'Mardi' },
  { weekday: 3, label: 'Mercredi' },
  { weekday: 4, label: 'Jeudi' },
  { weekday: 5, label: 'Vendredi' },
  { weekday: 6, label: 'Samedi' },
  { weekday: 7, label: 'Dimanche' },
] as const
export const MAX_RANGES_PER_DAY = 2
export const MAX_SLOTS = 14
export const DEFAULT_RANGE: ScheduleRange = { startTime: '08:00', endTime: '17:00' }
export const EMPTY_SCHEDULE_WARNING = 'Sans horaires, ce superviseur général n’est jamais suivi.'
export const WORK_SCHEDULE_SUBJECT_INVALID_MESSAGE = 'Ce compte n’est pas un superviseur général : il n’a pas d’horaires de suivi.'

export interface ScheduleRange {
  startTime: string
  endTime: string
}

/** Plages de chaque jour (1 à 7), dans l'ordre de saisie. */
export type ScheduleGrid = Record<number, ScheduleRange[]>

/** Clé d'une plage dans la grille, pour y accrocher son erreur. */
export const rangeKey = (weekday: number, index: number) => `${weekday}:${index}`

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5))

export function emptyGrid(): ScheduleGrid {
  return Object.fromEntries(WEEKDAYS.map(({ weekday }) => [weekday, []]))
}

/** Grille à partir des plages de l'API, triées par heure de début dans chaque jour. */
export function gridFromSlots(slots: WorkScheduleSlot[]): ScheduleGrid {
  const grid = emptyGrid()
  for (const slot of slots) grid[slot.weekday]?.push({ startTime: slot.startTime, endTime: slot.endTime })
  for (const ranges of Object.values(grid)) ranges.sort((a, b) => a.startTime.localeCompare(b.startTime))
  return grid
}

/** Plages à envoyer, du lundi au dimanche, avec la clé de la grille dont chacune vient. */
export function scheduleEntries(grid: ScheduleGrid): { key: string; slot: WorkScheduleSlot }[] {
  return WEEKDAYS.flatMap(({ weekday }) => (grid[weekday] ?? []).map((range, index) => ({
    key: rangeKey(weekday, index),
    slot: { weekday, startTime: range.startTime, endTime: range.endTime },
  })))
}

export const slotsFromGrid = (grid: ScheduleGrid) => scheduleEntries(grid).map((entry) => entry.slot)

/** « Appliquer du lundi au vendredi » : les plages du lundi recopiées du mardi au vendredi (week-end inchangé). */
export function applyToWeekdays(grid: ScheduleGrid, from = 1): ScheduleGrid {
  const source = grid[from] ?? []
  const copy = { ...grid }
  for (let weekday = 1; weekday <= 5; weekday += 1) copy[weekday] = source.map((range) => ({ ...range }))
  return copy
}

/**
 * Contrôles de l'API, faits avant l'envoi : heures HH:mm, fin après début le même jour, pas de chevauchement dans une
 * journée, deux plages par jour et 14 au total au plus. Renvoie les erreurs par plage (clé `rangeKey`) ; vide si valide.
 */
export function validateWorkSchedule(grid: ScheduleGrid): Record<string, string> {
  const errors: Record<string, string> = {}
  let total = 0
  for (const { weekday } of WEEKDAYS) {
    const ranges = grid[weekday] ?? []
    total += ranges.length
    ranges.forEach((range, index) => {
      const key = rangeKey(weekday, index)
      if (index >= MAX_RANGES_PER_DAY) errors[key] = 'Deux plages par jour au maximum.'
      else if (!TIME_PATTERN.test(range.startTime) || !TIME_PATTERN.test(range.endTime)) errors[key] = 'Heures au format HH:mm.'
      else if (minutes(range.endTime) <= minutes(range.startTime)) errors[key] = 'La fin doit être après le début, le même jour.'
    })
    // Chevauchement, entre plages par ailleurs valides : les deux plages concernées sont signalées.
    const valid = ranges.map((_, index) => !errors[rangeKey(weekday, index)])
    const overlapping = ranges.map((range, index) => valid[index] && ranges.some((other, otherIndex) => otherIndex !== index && valid[otherIndex]
      && minutes(range.startTime) < minutes(other.endTime) && minutes(other.startTime) < minutes(range.endTime)))
    overlapping.forEach((overlaps, index) => {
      if (overlaps) errors[rangeKey(weekday, index)] = 'Cette plage chevauche l’autre plage de la journée.'
    })
  }
  if (total > MAX_SLOTS) errors.total = `${MAX_SLOTS} plages au maximum sur la semaine.`
  return errors
}

/**
 * Plage visée par une erreur 400 VALIDATION_FAILED (`extensions.slot`) : rang dans la liste envoyée (nombre, « 3 »,
 * « slots[3] ») ou plage elle-même ({ weekday, startTime }). Renvoie sa clé dans la grille, ou null.
 */
export function workScheduleErrorKey(error: unknown, sent: { key: string; slot: WorkScheduleSlot }[]): string | null {
  if (!isAxiosError(error) || error.response?.status !== 400) return null
  const body = error.response.data as { extensions?: { slot?: unknown }; slot?: unknown } | undefined
  const slot = body?.extensions?.slot ?? body?.slot
  if (typeof slot === 'number' || typeof slot === 'string') {
    const index = Number(String(slot).match(/\d+/)?.[0])
    return Number.isInteger(index) ? sent[index]?.key ?? null : null
  }
  if (slot && typeof slot === 'object') {
    const target = slot as Partial<WorkScheduleSlot> & { index?: number }
    if (typeof target.index === 'number') return sent[target.index]?.key ?? null
    return sent.find(({ slot: item }) => item.weekday === target.weekday && (!target.startTime || item.startTime === target.startTime))?.key ?? null
  }
  return null
}

/** Message d'un enregistrement refusé. */
export function workScheduleErrorMessage(error: unknown) {
  if (apiErrorCode(error) === 'WORK_SCHEDULE_SUBJECT_INVALID') return WORK_SCHEDULE_SUBJECT_INVALID_MESSAGE
  return getApiErrorMessage(error, 'Impossible d’enregistrer les horaires de suivi.')
}

/** Explication à afficher sous la plage fautive (sans l'action). */
export const workScheduleSlotReason = (error: unknown) => getErrorReason(error) ?? 'Plage refusée.'
