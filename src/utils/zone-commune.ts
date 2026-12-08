import { apiErrorCode, getApiErrorMessage } from '@/utils/api-error'
import type { SiteCoordinate, SiteResponse } from '@/types/site'
import type { CommuneBoundary, CommuneRef, GeoJsonPosition } from '@/types/zone'

/** Longueur acceptée par GET /zones/communes?query=. */
export const COMMUNE_QUERY_MIN = 2
export const COMMUNE_QUERY_MAX = 100
/** Recherche après cette pause dans la frappe. */
export const COMMUNE_SEARCH_DEBOUNCE_MS = 600
/** L'annuaire accepte une requête par seconde au plus. */
export const COMMUNE_SEARCH_MIN_INTERVAL_MS = 1000

export const GEOCODER_UNAVAILABLE_MESSAGE = 'Le service de cartographie ne répond pas, réessayez dans un instant.'
export const noCommuneFoundMessage = (query: string) => `Aucune commune trouvée pour « ${query.trim()} ». Vérifiez l’orthographe.`

export const isCommuneQueryValid = (query: string) => {
  const length = query.trim().length
  return length >= COMMUNE_QUERY_MIN && length <= COMMUNE_QUERY_MAX
}

/** Message d'une recherche de commune refusée. */
export function communeSearchErrorMessage(error: unknown): string {
  if (apiErrorCode(error) === 'GEOCODER_UNAVAILABLE') return GEOCODER_UNAVAILABLE_MESSAGE
  return getApiErrorMessage(error, 'Impossible de rechercher la commune.')
}

/** Même commune de l'annuaire ? */
export const sameCommune = (a?: CommuneRef | null, b?: CommuneRef | null) =>
  Boolean(a && b && a.osmType === b.osmType && a.osmId === b.osmId)

/** `commune` à envoyer : seulement l'osmType et l'osmId, jamais les limites (le serveur les relit). */
export const communeRef = ({ osmType, osmId }: CommuneRef): CommuneRef => ({ osmType, osmId })

interface SearchSchedulerOptions {
  debounceMs?: number
  minIntervalMs?: number
  now?: () => number
}

/**
 * Déclenchement de la recherche de commune : après une pause dans la frappe (`type`) ou tout de suite
 * (`submit` : touche Entrée, bouton « Rechercher »), jamais plus d'une requête par seconde, jamais à chaque touche.
 * Une saisie trop courte ou trop longue annule la recherche prévue.
 */
export function createCommuneSearchScheduler(run: (query: string) => void, options: SearchSchedulerOptions = {}) {
  const debounceMs = options.debounceMs ?? COMMUNE_SEARCH_DEBOUNCE_MS
  const minIntervalMs = options.minIntervalMs ?? COMMUNE_SEARCH_MIN_INTERVAL_MS
  const now = options.now ?? (() => Date.now())
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastStartedAt = Number.NEGATIVE_INFINITY
  let lastQuery: string | undefined

  function cancel() {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }

  function fire(query: string) {
    timer = undefined
    const wait = lastStartedAt + minIntervalMs - now()
    if (wait > 0) {
      timer = setTimeout(() => fire(query), wait)
      return
    }
    lastStartedAt = now()
    lastQuery = query
    run(query)
  }

  return {
    /** Frappe : recherche après `debounceMs` sans nouvelle touche, sauf si cette saisie vient d'être cherchée. */
    type(query: string) {
      cancel()
      const trimmed = query.trim()
      if (!isCommuneQueryValid(trimmed) || trimmed === lastQuery) return
      timer = setTimeout(() => fire(trimmed), debounceMs)
    },
    /** Entrée ou « Rechercher » : tout de suite (ou dès que la seconde est écoulée), même pour relancer après une erreur. */
    submit(query: string) {
      cancel()
      const trimmed = query.trim()
      if (isCommuneQueryValid(trimmed)) fire(trimmed)
    },
    cancel,
  }
}

/** [latitude, longitude], l'ordre de Leaflet. */
export type LatLngTuple = [number, number]
export type BoundsTuple = [LatLngTuple, LatLngTuple]

/** Points d'un site, dans l'ordre de Leaflet : contour (surface) ou tracé du départ à l'arrivée (tronçon). */
export function siteLatLngs(site: Pick<SiteResponse, 'kind' | 'area' | 'path'>): LatLngTuple[] {
  const points: SiteCoordinate[] = (site.kind === 'SECTION' ? site.path : site.area) ?? []
  return points
    .filter((point) => Number.isFinite(point?.latitude) && Number.isFinite(point?.longitude))
    .map((point) => [point.latitude, point.longitude])
}

/** Toutes les positions GeoJSON (longitude, latitude) des limites d'une commune. */
function boundaryPositions(boundary: CommuneBoundary): GeoJsonPosition[] {
  return boundary.type === 'Polygon' ? boundary.coordinates.flat() : boundary.coordinates.flat(2)
}

function boundsOf(points: LatLngTuple[]): BoundsTuple | null {
  if (!points.length) return null
  const latitudes = points.map(([latitude]) => latitude)
  const longitudes = points.map(([, longitude]) => longitude)
  return [[Math.min(...latitudes), Math.min(...longitudes)], [Math.max(...latitudes), Math.max(...longitudes)]]
}

/** Emprise des limites d'une commune, en [latitude, longitude]. */
export function boundaryBounds(boundary?: CommuneBoundary | null): BoundsTuple | null {
  if (!boundary) return null
  return boundsOf(boundaryPositions(boundary)
    .filter(([longitude, latitude]) => Number.isFinite(latitude) && Number.isFinite(longitude))
    .map(([longitude, latitude]) => [latitude, longitude]))
}

/** Cadrage de la carte d'une zone : la commune, ou à défaut l'ensemble de ses sites. null : rien à cadrer. */
export function zoneMapBounds(boundary: CommuneBoundary | null | undefined, sites: Pick<SiteResponse, 'kind' | 'area' | 'path'>[]): BoundsTuple | null {
  return boundaryBounds(boundary) ?? boundsOf(sites.flatMap(siteLatLngs))
}

/** Couleur d'un site sur la carte selon son statut. */
export const SITE_STATUS_COLORS: Record<SiteResponse['status'], string> = { ACTIVE: '#2e7d4f', ARCHIVED: '#848484' }
/** Style des limites d'une commune : pointillé, remplissage très léger. */
export const COMMUNE_STYLE = { color: '#d80f16', dashArray: '6 6', weight: 2, fillOpacity: 0.05 } as const
