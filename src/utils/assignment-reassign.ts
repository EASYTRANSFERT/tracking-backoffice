import type { AssignmentResponse, ReassignAssignmentRequest } from '@/types/assignment'

export const REASSIGN_REASON_MIN = 3
export const REASSIGN_REASON_MAX = 300

/** Le créneau a commencé : la réaffectation ne vaut que pour la suite, à partir de l'heure de prise d'effet. */
export const hasStarted = (assignment: Pick<AssignmentResponse, 'startAt'>, now = new Date()) =>
  new Date(assignment.startAt).getTime() <= now.getTime()

const pad = (value: number) => String(value).padStart(2, '0')

/** Valeur d'un champ datetime-local (« 2026-12-07T11:00 »), dans le fuseau du navigateur. */
export function toDateTimeInput(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Message d'erreur du motif, ou null s'il est valide. */
export function reasonError(reason: string): string | null {
  const length = reason.trim().length
  if (!length) return 'Indiquez le motif de la réaffectation.'
  if (length < REASSIGN_REASON_MIN) return `Le motif doit compter au moins ${REASSIGN_REASON_MIN} caractères.`
  if (length > REASSIGN_REASON_MAX) return `Le motif ne doit pas dépasser ${REASSIGN_REASON_MAX} caractères.`
  return null
}

export interface ReassignForm {
  siteId: string | null
  reason: string
  /** Champ datetime-local ; pris en compte seulement si le créneau a commencé. */
  effectiveAt: string
  /** « Détacher vers une autre équipe » : le site peut appartenir à n'importe quelle équipe. */
  detach?: boolean
}

/**
 * Corps de POST /assignments/:id/reassign, ou le message expliquant pourquoi le formulaire n'est pas valide.
 * Un créneau pas encore commencé est réaffecté en entier : l'API prend alors son début par défaut.
 */
export function buildReassignPayload(
  assignment: Pick<AssignmentResponse, 'startAt' | 'endAt' | 'siteId'>,
  form: ReassignForm,
  now = new Date(),
): { payload: ReassignAssignmentRequest } | { error: string } {
  if (!form.siteId) return { error: 'Choisissez le site qui reçoit le créneau.' }
  if (form.siteId === assignment.siteId) return { error: 'Choisissez un autre site que celui du créneau.' }
  const invalidReason = reasonError(form.reason)
  if (invalidReason) return { error: invalidReason }
  const payload: ReassignAssignmentRequest = { siteId: form.siteId, reason: form.reason.trim(), ...(form.detach ? { detach: true } : {}) }
  if (!hasStarted(assignment, now)) return { payload }

  const effective = new Date(form.effectiveAt)
  if (!form.effectiveAt || Number.isNaN(effective.getTime())) return { error: 'Indiquez l’heure de prise d’effet.' }
  if (effective < new Date(assignment.startAt) || effective >= new Date(assignment.endAt)) {
    return { error: 'L’heure de prise d’effet doit être comprise dans le créneau.' }
  }
  return { payload: { ...payload, effectiveAt: effective.toISOString() } }
}
