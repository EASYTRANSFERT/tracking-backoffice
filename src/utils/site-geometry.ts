/*
 * Géométrie d'un site : surface (AREA, contour fermé) ou tronçon (SECTION, tracé du départ à l'arrivée).
 * Logique pure, partagée par le formulaire, le store, les cartes et les handlers MSW.
 */
import type { SiteCoordinate, SiteKind } from '@/types/site'

export const SITE_KIND_LABELS: Record<SiteKind, string> = { AREA: 'Zone', SECTION: 'Tronçon' }

/** Nombre de points accepté par l'API selon le type. */
export const SITE_POINT_LIMITS: Record<SiteKind, { min: number; max: number }> = {
  AREA: { min: 3, max: 50 },
  SECTION: { min: 2, max: 200 },
}

/** Champ de l'API qui porte la géométrie selon le type. */
export const geometryField = (kind: SiteKind): 'area' | 'path' => kind === 'SECTION' ? 'path' : 'area'

/** Libellé du rayon de tolérance selon le type. */
export const toleranceLabel = (kind: SiteKind) => kind === 'SECTION'
  ? 'Largeur admise de chaque côté du tracé (m)'
  : 'Tolérance autour de la zone (m)'

/**
 * Type d'un site renvoyé par l'API. Rétrocompatibilité : sans `kind`, c'est une surface,
 * et un site sans `path` est aussi une surface.
 */
export function siteKindOf(site: { kind?: SiteKind | null; path?: SiteCoordinate[] | null }): SiteKind {
  return (site.kind ?? 'AREA') === 'SECTION' && site.path ? 'SECTION' : 'AREA'
}

export const hasEnoughPoints = (kind: SiteKind, count: number) => count >= SITE_POINT_LIMITS[kind].min

/** Longueur du tronçon en mètres (projection locale, suffisante à l'échelle d'une rue). */
export function pathLengthM(points: SiteCoordinate[]) {
  const projected = project(points)
  return projected.slice(1).reduce((sum, point, index) => {
    const previous = projected[index]!
    return sum + Math.hypot(point.x - previous.x, point.y - previous.y)
  }, 0)
}

/** Un tronçon doit faire au moins un mètre : en dessous, ses points sont confondus. */
export const MIN_SECTION_LENGTH_M = 1

/** Raison pour laquelle un tracé ne peut pas être enregistré, ou null s'il est valable. */
export function sectionProblem(points: SiteCoordinate[]): string | null {
  const { min, max } = SITE_POINT_LIMITS.SECTION
  if (points.length < min) return `Un tronçon compte au moins ${min} points : un départ et une arrivée.`
  if (points.length > max) return `Un tronçon compte au plus ${max} points.`
  if (pathLengthM(points) < MIN_SECTION_LENGTH_M) return 'Les points du tronçon sont confondus : le tracé doit mesurer au moins un mètre.'
  return null
}

const toCoordinates = (points: SiteCoordinate[]): SiteCoordinate[] =>
  points.map(({ latitude, longitude }) => ({ latitude, longitude }))

/** Géométrie du corps de POST /sites : `area` pour une surface, `path` pour un tronçon, jamais les deux. */
export function createGeometry(kind: SiteKind, points: SiteCoordinate[]) {
  return kind === 'SECTION'
    ? { kind, path: toCoordinates(points) }
    : { kind, area: toCoordinates(points) }
}

/**
 * Géométrie du corps de PATCH /sites/:id : seulement le champ du type (`area` ou `path`),
 * seulement s'il a changé et compte assez de points. `kind` n'est jamais envoyé.
 */
export function updateGeometry(kind: SiteKind, points: SiteCoordinate[] | undefined, previous: SiteCoordinate[] = []): { area?: SiteCoordinate[]; path?: SiteCoordinate[] } {
  if (!points || !hasEnoughPoints(kind, points.length)) return {}
  const next = toCoordinates(points)
  if (JSON.stringify(next) === JSON.stringify(toCoordinates(previous))) return {}
  return { [geometryField(kind)]: next }
}

/** Contrôles de l'API sur la géométrie (repris par les handlers MSW) : champ en faute et explication, ou null. */
export function geometryProblem(
  kind: SiteKind,
  body: { area?: SiteCoordinate[]; path?: SiteCoordinate[] },
  mode: 'create' | 'update' = 'create',
): { field: 'area' | 'path'; detail: string } | null {
  if (kind === 'SECTION') {
    if (body.area !== undefined) return { field: 'area', detail: 'Un tronçon se dessine avec `path`, pas avec `area`.' }
    if (body.path === undefined) return mode === 'create' ? { field: 'path', detail: 'Le tracé du tronçon est obligatoire.' } : null
    const problem = sectionProblem(body.path)
    return problem ? { field: 'path', detail: problem } : null
  }
  if (body.path !== undefined) return { field: 'path', detail: 'Une surface se dessine avec `area`, pas avec `path`.' }
  if (body.area === undefined) return mode === 'create' ? { field: 'area', detail: 'Le contour du site est obligatoire.' } : null
  const { min, max } = SITE_POINT_LIMITS.AREA
  if (body.area.length < min || body.area.length > max) return { field: 'area', detail: `Le contour du site doit compter entre ${min} et ${max} points.` }
  return null
}

/* --- Couloir de tolérance d'un tronçon --- */

interface Projected { x: number; y: number }

const METERS_PER_LATITUDE = 110_540
const metersPerLongitude = (latitude: number) => 111_320 * Math.cos((latitude * Math.PI) / 180)

/** Projection locale en mètres autour du premier point (x vers l'est, y vers le nord). */
function project(points: SiteCoordinate[], origin = points[0]): Projected[] {
  if (!origin) return []
  const perLongitude = metersPerLongitude(origin.latitude)
  return points.map((point) => ({
    x: (point.longitude - origin.longitude) * perLongitude,
    y: (point.latitude - origin.latitude) * METERS_PER_LATITUDE,
  }))
}

function unproject(point: Projected, origin: SiteCoordinate): SiteCoordinate {
  return {
    latitude: origin.latitude + point.y / METERS_PER_LATITUDE,
    longitude: origin.longitude + point.x / metersPerLongitude(origin.latitude),
  }
}

const signedArea = (ring: Projected[]) => ring.reduce((sum, point, index) => {
  const next = ring[(index + 1) % ring.length]!
  return sum + point.x * next.y - next.x * point.y
}, 0) / 2

/** Distance d'un point au tracé, en mètres. Un pointage est accepté à moins de `radiusM` mètres. */
export function distanceToPathM(point: SiteCoordinate, path: SiteCoordinate[]) {
  if (!path.length) return Infinity
  const [target, ...projected] = project([point, ...path], path[0])
  if (projected.length === 1) return Math.hypot(target!.x - projected[0]!.x, target!.y - projected[0]!.y)
  return projected.slice(1).reduce((closest, end, index) => {
    const start = projected[index]!
    const dx = end.x - start.x
    const dy = end.y - start.y
    const lengthSquared = dx * dx + dy * dy
    const ratio = lengthSquared ? Math.min(1, Math.max(0, ((target!.x - start.x) * dx + (target!.y - start.y) * dy) / lengthSquared)) : 0
    return Math.min(closest, Math.hypot(target!.x - (start.x + ratio * dx), target!.y - (start.y + ratio * dy)))
  }, Infinity)
}

/**
 * Couloir de `radiusM` mètres autour du tracé, de chaque côté et aux deux extrémités :
 * un rectangle par segment et un disque (polygone de `segments` côtés) par point.
 * Tous les anneaux tournent dans le même sens : remplis ensemble (règle « nonzero »), ils forment l'union.
 */
export function sectionCorridor(path: SiteCoordinate[], radiusM: number, segments = 24): SiteCoordinate[][] {
  const origin = path[0]
  if (!origin || !(radiusM > 0)) return []
  const projected = project(path, origin)
  const rings: Projected[][] = []

  projected.slice(1).forEach((end, index) => {
    const start = projected[index]!
    const length = Math.hypot(end.x - start.x, end.y - start.y)
    if (!length) return
    const normal = { x: (-(end.y - start.y) / length) * radiusM, y: ((end.x - start.x) / length) * radiusM }
    rings.push([
      { x: start.x - normal.x, y: start.y - normal.y },
      { x: end.x - normal.x, y: end.y - normal.y },
      { x: end.x + normal.x, y: end.y + normal.y },
      { x: start.x + normal.x, y: start.y + normal.y },
    ])
  })
  projected.forEach((center) => {
    rings.push(Array.from({ length: segments }, (_, step) => {
      const angle = (2 * Math.PI * step) / segments
      return { x: center.x + radiusM * Math.cos(angle), y: center.y + radiusM * Math.sin(angle) }
    }))
  })

  // Sens trigonométrique pour tous les anneaux.
  return rings.map((ring) => (signedArea(ring) < 0 ? [...ring].reverse() : ring).map((point) => unproject(point, origin)))
}
