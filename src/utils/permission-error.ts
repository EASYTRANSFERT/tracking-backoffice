import { isAxiosError } from 'axios'

import { apiErrorCode, getApiErrorMessage } from '@/utils/api-error'

import type { ApiProblemDetails } from '@/types/api'

/**
 * Refus liés aux droits délégués. Le `detail` de l'API précise le cas (« Cette équipe n'est pas dans votre périmètre. ») :
 * il est gardé, précédé d'un intitulé qui dit la nature du refus.
 */
const delegationRefusals: Record<string, { label: string; fallback: string }> = {
  DELEGATION_OUT_OF_SCOPE: { label: 'hors de votre périmètre', fallback: 'Cette action porte sur un élément qui n’est pas dans votre périmètre.' },
  ROLE_NOT_ASSIGNABLE: { label: 'rôle non attribuable', fallback: 'Vous ne pouvez pas attribuer ce rôle.' },
  PERMISSION_HOLDER_INVALID: { label: 'comptes refusés', fallback: 'Les droits ne se délèguent qu’à un superviseur ou un superviseur général actif.' },
}

/**
 * Message d'une action refusée par la délégation (DELEGATION_OUT_OF_SCOPE, ROLE_NOT_ASSIGNABLE, PERMISSION_HOLDER_INVALID) :
 * « <action> : hors de votre périmètre. <Explication de l'API> » ; pour les autres erreurs, le message habituel.
 */
export function delegationErrorMessage(error: unknown, action: string): string {
  const refusal = delegationRefusals[apiErrorCode(error) ?? '']
  if (!refusal) return getApiErrorMessage(error, action)
  const detail = isAxiosError<ApiProblemDetails>(error) ? error.response?.data?.detail?.trim() : undefined
  const reason = detail || refusal.fallback
  return `${action.trim().replace(/[.!…]+$/, '')} : ${refusal.label}. ${reason.charAt(0).toLocaleUpperCase('fr')}${reason.slice(1)}${/[.!?…]$/.test(reason) ? '' : '.'}`
}

/**
 * Comptes refusés par PUT /permissions/grants (PERMISSION_HOLDER_INVALID). L'API range ses extensions
 * à la racine du problem details ; `extensions.userIds` est aussi lu, par prudence.
 */
export function readInvalidHolderIds(error: unknown): string[] {
  if (!isAxiosError(error) || apiErrorCode(error) !== 'PERMISSION_HOLDER_INVALID') return []
  const body = error.response?.data as Record<string, unknown> | undefined
  const extensions = body?.extensions as Record<string, unknown> | undefined
  const ids = [body?.userIds, extensions?.userIds].find(Array.isArray) as unknown[] | undefined
  return (ids ?? []).filter((id): id is string => typeof id === 'string')
}
