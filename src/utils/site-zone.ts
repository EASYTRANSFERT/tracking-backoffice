import { isAxiosError } from 'axios'

import { apiErrorCode } from '@/utils/api-error'
import { delegationErrorMessage } from '@/utils/permission-error'
import type { ApiProblemDetails } from '@/types/api'
import type { SiteKind } from '@/types/site'
import type { ZoneResponse } from '@/types/zone'

/** Valeur de l'option « Aucune zone » de la liste déroulante (v-select ne sélectionne pas une option `null`). */
export const NO_ZONE = ''

/** Valeur « Toutes les zones » du filtre de la liste des sites. */
export const ALL_ZONES = 'all'

/** Options du filtre « Zone » : toutes les zones connues (une zone archivée garde ses sites), triées par nom. */
export function zoneFilterItems(zones: ZoneResponse[]): SiteZoneOption[] {
  return [...zones]
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    .map((zone) => ({ title: `${zone.name}${zone.status === 'ARCHIVED' ? ' (archivée)' : ''}`, value: zone.id }))
}

/** Sites retenus par le filtre « Zone » (ceux qui portent eux-mêmes ce zoneId). */
export function filterSitesByZone<T extends { zoneId?: string | null }>(sites: T[], zoneId: string): T[] {
  return zoneId === ALL_ZONES ? sites : sites.filter((site) => site.zoneId === zoneId)
}

export interface SiteZoneOption {
  title: string
  value: string
}

/** Type d'un site tel qu'affiché dans la liste des sites d'une zone (« Zone » désigne ici la commune). */
export const SITE_KIND_IN_ZONE_LABELS: Record<SiteKind, string> = { AREA: 'Surface', SECTION: 'Tronçon' }

/**
 * Options de la liste « Zone » du formulaire de site.
 * - Sans zone posée (création, ou site encore sans zone) : « Aucune zone » en tête, puis les zones actives.
 * - Zone déjà posée : pas d'option « Aucune » (l'API ne permet pas encore de la retirer) ; la zone actuelle
 *   reste proposée même si elle n'est plus active, pour ne pas la perdre à l'enregistrement.
 * `activeZones` : celles de GET /zones?status=ACTIVE, déjà bornées aux siennes pour un superviseur général.
 */
export function siteZoneOptions(activeZones: ZoneResponse[], currentZoneId?: string, knownZones: ZoneResponse[] = []): SiteZoneOption[] {
  const options = activeZones.map((zone) => ({ title: zone.name, value: zone.id }))
  if (!currentZoneId) return [{ title: 'Aucune zone', value: NO_ZONE }, ...options]
  if (options.some((option) => option.value === currentZoneId)) return options
  const current = [...knownZones, ...activeZones].find((zone) => zone.id === currentZoneId)
  const title = current ? `${current.name}${current.status === 'ARCHIVED' ? ' (archivée)' : ''}` : 'Zone actuelle'
  return [{ title, value: currentZoneId }, ...options]
}

/**
 * Champ `zoneId` à envoyer : seulement si une zone est choisie et qu'elle diffère de celle du site.
 * Création : `currentZoneId` absent.
 */
export function siteZonePayload(selected: string | null | undefined, currentZoneId?: string): { zoneId?: string } {
  if (!selected || selected === NO_ZONE || selected === currentZoneId) return {}
  return { zoneId: selected }
}

/** Nom de la zone d'un site, d'après la liste des zones déjà chargée ; « — » sans zone ou si elle est inconnue. */
export function siteZoneName(zoneId: string | null | undefined, zones: ZoneResponse[]): string {
  return (zoneId ? zones.find((zone) => zone.id === zoneId)?.name : undefined) ?? '—'
}

export const SITE_ZONE_ARCHIVED_MESSAGE = 'Cette zone est archivée et ne peut plus recevoir de site.'
export const SITE_ZONE_OUT_OF_SCOPE_MESSAGE = 'Vous ne pouvez rattacher un site qu’à l’une de vos zones.'
export const SITE_ZONE_NOT_FOUND_MESSAGE = 'Cette zone est introuvable : choisissez-en une autre.'

/** Le refus porte-t-il sur la zone ? Champ `zoneId` dans le problème (racine ou `extensions`), à défaut un `detail` qui parle de zone. */
function concernsZone(error: unknown): boolean {
  if (!isAxiosError<ApiProblemDetails>(error)) return false
  const body = error.response?.data as (ApiProblemDetails & { field?: unknown; extensions?: { field?: unknown } }) | undefined
  const field = body?.extensions?.field ?? body?.field
  if (field !== undefined) return field === 'zoneId'
  return /\bzone\b/i.test(body?.detail ?? '')
}

/**
 * Message d'une création ou modification de site refusée : refus liés à la zone (archivée, hors périmètre, inconnue),
 * sinon le message des refus de délégation ou le message habituel « <action> : <explication> ».
 */
export function siteZoneErrorMessage(error: unknown, action: string): string {
  const code = apiErrorCode(error)
  if (code === 'ZONE_ARCHIVED') return SITE_ZONE_ARCHIVED_MESSAGE
  if (code === 'DELEGATION_OUT_OF_SCOPE' && concernsZone(error)) return SITE_ZONE_OUT_OF_SCOPE_MESSAGE
  const status = isAxiosError(error) ? error.response?.status : undefined
  if (code === 'ZONE_NOT_FOUND' || (status === 404 && concernsZone(error))) return SITE_ZONE_NOT_FOUND_MESSAGE
  return delegationErrorMessage(error, action)
}

/** Filtre par statut de la liste des sites d'une zone. */
export type ZoneSiteStatusFilter = 'ACTIVE' | 'ARCHIVED' | 'all'

/** Paramètres de GET /zones/{id}/sites : `status` seulement s'il filtre. */
export function zoneSitesQuery(status: ZoneSiteStatusFilter, cursor: string | undefined, limit: number) {
  return { cursor, limit, ...(status === 'all' ? {} : { status }) }
}
