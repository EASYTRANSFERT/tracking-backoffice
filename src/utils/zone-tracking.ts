import type { PersonTrack, TrackedPosition, TrackedRole, TrackSegment, ZoneTracksQuery, ZoneTracksResponse } from '@/types/zone'

/** Rappel de GET /zones/{id}/live tant que la carte est affichée. */
export const LIVE_REFRESH_MS = 15_000
/** Rappel de GET /zones/{id}/tracks (avec `since`). */
export const TRACKS_REFRESH_MS = 30_000
/** Au-delà, la dernière position est « ancienne » : marqueur grisé. */
export const STALE_POSITION_MS = 5 * 60_000
/** Durée de conservation des positions, et donc recul maximal du sélecteur de date. */
export const TRACK_RETENTION_DAYS = 30
/** Garde-fou de la boucle `truncated` (une page qui n'avance plus, ou une réponse sans fin). */
export const TRACKS_MAX_PAGES = 50
export const DEFAULT_COMPANY_TIMEZONE = 'Africa/Abidjan'

export const TRACKED_ROLE_LABELS: Record<TrackedRole, string> = { TEAM_LEAD: 'Chef d’équipe', GENERAL_SUPERVISOR: 'Superviseur général' }
export const TRACKED_ROLE_ICONS: Record<TrackedRole, string> = { TEAM_LEAD: 'mdi-account-hard-hat', GENERAL_SUPERVISOR: 'mdi-account-tie' }

const time = (value: string) => new Date(value).getTime()

/** Dernier instant reçu parmi des points (ISO), ou undefined. */
function latestCapturedAt(points: Iterable<TrackedPosition>): string | undefined {
  let latest: string | undefined
  for (const point of points) if (!latest || time(point.capturedAt) > time(latest)) latest = point.capturedAt
  return latest
}

/** `since` du prochain rafraîchissement : `capturedAt` du dernier point reçu, toutes personnes confondues. */
export function tracksSince(tracks: PersonTrack[]): string | undefined {
  return latestCapturedAt(tracks.flatMap((track) => track.segments.flatMap((segment) => segment.points)))
}

/** Ajoute à la fin d'un segment les points plus récents que son dernier point (doublons et retards ignorés). */
function appendPoints(segment: TrackSegment, incoming: TrackSegment): TrackSegment {
  const last = segment.points[segment.points.length - 1]
  const after = last ? time(last.capturedAt) : Number.NEGATIVE_INFINITY
  const fresh = [...incoming.points].sort((a, b) => time(a.capturedAt) - time(b.capturedAt)).filter((point) => time(point.capturedAt) > after)
  return { ...segment, windowEndAt: incoming.windowEndAt || segment.windowEndAt, points: fresh.length ? [...segment.points, ...fresh] : segment.points }
}

/**
 * Fusion d'une réponse de GET /tracks dans les traces connues, par `userId` puis par `windowStartAt` :
 * les nouveaux points vont à la fin du segment de la même plage, ou forment un nouveau segment. Deux plages ne sont
 * jamais fusionnées. Les traces non concernées sont conservées telles quelles.
 */
export function mergeTracks(current: PersonTrack[], incoming: PersonTrack[]): PersonTrack[] {
  const result = [...current]
  for (const person of incoming) {
    const index = result.findIndex((track) => track.userId === person.userId)
    const existing = index >= 0 ? result[index]! : { ...person, segments: [] }
    const segments = [...existing.segments]
    for (const segment of person.segments) {
      const at = segments.findIndex((item) => item.windowStartAt === segment.windowStartAt)
      if (at >= 0) segments[at] = appendPoints(segments[at]!, segment)
      else segments.push(appendPoints({ ...segment, points: [] }, segment))
    }
    segments.sort((a, b) => time(a.windowStartAt) - time(b.windowStartAt))
    const merged = { ...existing, ...person, segments }
    if (index >= 0) result[index] = merged
    else result.push(merged)
  }
  return result
}

/**
 * Charge les traces d'une journée en suivant `truncated` : tant que la réponse est tronquée, relance avec
 * `since` = dernier `capturedAt` reçu. Part de `current` (rafraîchissement) ou de rien (premier chargement).
 */
export async function loadAllTracks(
  fetchPage: (query: ZoneTracksQuery) => Promise<ZoneTracksResponse>,
  query: ZoneTracksQuery,
  current: PersonTrack[] = [],
): Promise<{ tracks: PersonTrack[]; serverTime?: string }> {
  let tracks = current
  let since = query.since
  let serverTime: string | undefined
  for (let pageIndex = 0; pageIndex < TRACKS_MAX_PAGES; pageIndex += 1) {
    const response = await fetchPage(since ? { ...query, since } : query)
    tracks = mergeTracks(tracks, response.items)
    serverTime = response.serverTime
    if (!response.truncated) break
    const next = tracksSince(tracks)
    // Une page tronquée qui n'apporte rien de plus récent ferait boucler sans fin.
    if (!next || (since && time(next) <= time(since))) break
    since = next
  }
  return { tracks, serverTime }
}

/** Minutes écoulées entre la position et l'heure du serveur (0 au plus tôt). */
export function minutesSince(capturedAt: string, serverTime: string) {
  return Math.max(0, Math.floor((time(serverTime) - time(capturedAt)) / 60_000))
}

/** Position ancienne : plus de 5 minutes entre `capturedAt` et l'heure du serveur. */
export function isStalePosition(capturedAt: string, serverTime: string, thresholdMs = STALE_POSITION_MS) {
  return time(serverTime) - time(capturedAt) > thresholdMs
}

/** « à l'instant », « il y a 3 min », « il y a 1 h 05 ». */
export function formatAgo(capturedAt: string, serverTime: string) {
  const minutes = minutesSince(capturedAt, serverTime)
  if (minutes < 1) return 'à l’instant'
  if (minutes < 60) return `il y a ${minutes} min`
  return `il y a ${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`
}

/** Jour (YYYY-MM-DD) d'un instant à l'heure de l'entreprise. */
export function companyDate(instant: Date, timeZone = DEFAULT_COMPANY_TIMEZONE) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant)
}

/** Heure HH:mm d'un instant (ISO) à l'heure de l'entreprise. */
export function companyTime(value: string, timeZone = DEFAULT_COMPANY_TIMEZONE) {
  return new Intl.DateTimeFormat('fr-FR', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value))
}

/** Jour décalé de `days` (calendrier pur, sans fuseau). */
export function shiftDate(date: string, days: number) {
  const [year, month, day] = date.split('-').map(Number)
  const shifted = new Date(Date.UTC(year!, month! - 1, day! + days))
  return shifted.toISOString().slice(0, 10)
}

/** Bornes du sélecteur de date : aujourd'hui (heure de l'entreprise) et 30 jours en arrière. */
export function trackDateBounds(now: Date, timeZone = DEFAULT_COMPANY_TIMEZONE) {
  const today = companyDate(now, timeZone)
  return { min: shiftDate(today, -TRACK_RETENTION_DAYS), max: today }
}

/** Date ramenée dans les bornes du sélecteur. */
export function clampTrackDate(date: string | null | undefined, bounds: { min: string; max: string }) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > bounds.max) return bounds.max
  return date < bounds.min ? bounds.min : date
}

/** Couleurs des personnes suivies : contrastées sur le fond de carte, distinctes du rouge (commune) et du vert (sites). */
export const TRACK_COLORS = ['#1e62d0', '#8e44ad', '#e67e22', '#0097a7', '#c2185b', '#5d4037', '#3949ab', '#00897b'] as const

/** Couleur stable d'une personne, d'après son identifiant. */
export function trackColor(userId: string) {
  let hash = 0
  for (const char of userId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return TRACK_COLORS[hash % TRACK_COLORS.length]!
}

/** Initiales (« AK ») d'une personne suivie. */
export const trackedInitials = (person: { firstName: string; lastName: string }) =>
  `${person.firstName.trim()[0] ?? ''}${person.lastName.trim()[0] ?? ''}`.toLocaleUpperCase('fr')

/** Cap (degrés, 0 = nord, sens horaire) de `from` vers `to`. */
export function bearingDeg(from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }) {
  const rad = Math.PI / 180
  const y = Math.sin((to.longitude - from.longitude) * rad) * Math.cos(to.latitude * rad)
  const x = Math.cos(from.latitude * rad) * Math.sin(to.latitude * rad)
    - Math.sin(from.latitude * rad) * Math.cos(to.latitude * rad) * Math.cos((to.longitude - from.longitude) * rad)
  return (Math.atan2(y, x) / rad + 360) % 360
}

/** Flèches de sens d'une polyligne : une tous les `every` points, orientée vers le point suivant. */
export function directionArrows(points: TrackedPosition[], every = 8) {
  const arrows: { latitude: number; longitude: number; bearing: number }[] = []
  for (let index = every; index < points.length; index += every) {
    const from = points[index - 1]!
    const to = points[index]!
    if (from.latitude === to.latitude && from.longitude === to.longitude) continue
    arrows.push({ latitude: to.latitude, longitude: to.longitude, bearing: bearingDeg(from, to) })
  }
  return arrows
}
