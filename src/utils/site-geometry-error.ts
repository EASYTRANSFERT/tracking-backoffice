import { isAxiosError } from 'axios'

import { getErrorReason } from '@/utils/api-error'

/**
 * Erreur 400 VALIDATION_FAILED portant sur la géométrie (`extensions.field` = `area` ou `path`) :
 * son explication, à afficher sous l'éditeur de carte. null pour toute autre erreur.
 */
export function siteGeometryError(error: unknown): string | null {
  if (!isAxiosError(error) || error.response?.status !== 400) return null
  const body = error.response.data as { code?: string; field?: unknown; extensions?: { field?: unknown } } | undefined
  const field = body?.extensions?.field ?? body?.field
  if (field !== 'area' && field !== 'path') return null
  return getErrorReason(error)
}
