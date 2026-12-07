import * as L from 'leaflet'

import { sectionCorridor } from '@/utils/site-geometry'
import type { SitePoint } from '@/types/administrator'
import type { SiteKind } from '@/types/site'

/** Minimum pour délimiter une surface, et maximum accepté par l'API. */
export const SITE_POINT_COUNT = 3
export const SITE_POINT_MAX = 50
export const DEFAULT_CENTER: L.LatLngExpression = [5.3484, -4.0305]
export const DEFAULT_ZOOM = 12
export const POINT_ZOOM = 17

const PRIMARY = '#d80f16'

export function addTileLayer(map: L.Map) {
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map)
}

export function pointIcon(label: number, active = false) {
  const colors = active
    ? 'bg-[#d80f16] text-white ring-4 ring-[#d80f16]/25'
    : 'bg-white text-[#d80f16] border-2 border-[#d80f16]'
  return L.divIcon({
    className: '!border-0 !bg-transparent',
    html: `<span class="grid h-7 w-7 place-items-center rounded-full text-xs font-bold shadow-md ${colors}">${label}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  })
}

export function toLatLng(point: SitePoint) {
  return L.latLng(point.latitude, point.longitude)
}

// Deux points forment un segment, trois points le périmètre fermé.
export function perimeterLayer(positions: L.LatLng[]) {
  const style = { color: PRIMARY, weight: 2, fillColor: PRIMARY, fillOpacity: 0.12 }
  if (positions.length >= 3) return L.polygon(positions, style)
  if (positions.length === 2) return L.polyline(positions, { ...style, dashArray: '6 6' })
  return null
}

/** Repère d'un point de tronçon : drapeau au départ, damier à l'arrivée, numéro entre les deux. */
export function sectionPointIcon(index: number, count: number, active = false) {
  const role = sectionPointRole(index, count)
  if (role === 'middle') return pointIcon(index + 1, active)
  const colors = role === 'start' ? 'bg-[#2e7d4f] text-white' : 'bg-[#292d38] text-white'
  const icon = role === 'start' ? 'mdi-flag-variant' : 'mdi-flag-checkered'
  return L.divIcon({
    className: '!border-0 !bg-transparent',
    html: `<span class="grid h-8 w-8 place-items-center rounded-full text-base shadow-md ring-2 ring-white ${colors} ${active ? 'ring-4' : ''}"><span class="mdi ${icon}"></span></span>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    tooltipAnchor: [0, -16],
  })
}

export type SectionPointRole = 'start' | 'end' | 'middle'
export const sectionPointRole = (index: number, count: number): SectionPointRole =>
  index === 0 ? 'start' : index === count - 1 ? 'end' : 'middle'
export const SECTION_ROLE_LABELS: Record<SectionPointRole, string> = { start: 'Départ', end: 'Arrivée', middle: 'Point' }

/** Marqueur d'un point de tronçon ; départ et arrivée portent une étiquette permanente. */
export function sectionPointMarker(position: L.LatLng, index: number, count: number, options: L.MarkerOptions = {}) {
  const role = sectionPointRole(index, count)
  const marker = L.marker(position, { icon: sectionPointIcon(index, count), title: role === 'middle' ? `Point ${index + 1}` : SECTION_ROLE_LABELS[role], ...options })
  if (role !== 'middle') marker.bindTooltip(SECTION_ROLE_LABELS[role], { permanent: true, direction: 'top', className: 'font-semibold' })
  return marker
}

/** Tracé d'un tronçon et, si le rayon est connu, couloir semi-transparent de `radiusM` mètres autour. */
export function sectionLayers(positions: L.LatLng[], radiusM?: number, color = PRIMARY): L.Layer[] {
  const layers: L.Layer[] = []
  if (radiusM && positions.length) {
    const rings = sectionCorridor(positions.map((position) => ({ latitude: position.lat, longitude: position.lng })), radiusM)
    layers.push(L.polygon(rings.map((ring) => ring.map((point) => L.latLng(point.latitude, point.longitude))), {
      stroke: false, fillColor: color, fillOpacity: 0.15, fillRule: 'nonzero', interactive: false,
    }))
  }
  if (positions.length >= 2) layers.push(L.polyline(positions, { color, weight: 4 }))
  return layers
}

/** Géométrie d'un site selon son type : contour fermé, ou tracé ouvert avec son couloir. */
export function geometryLayers(kind: SiteKind, positions: L.LatLng[], radiusM?: number): L.Layer[] {
  if (kind === 'SECTION') return sectionLayers(positions, radiusM)
  const perimeter = perimeterLayer(positions)
  return perimeter ? [perimeter] : []
}

export function formatCoordinates(point: SitePoint) {
  return `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`
}

// L'API refuse des points alignés : ils doivent délimiter une surface (aire approchée en m², projection locale).
const MIN_SURFACE_M2 = 1

export function delimitsSurface(points: SitePoint[]) {
  if (points.length < 3) return false
  const reference = points[0]!
  const metersPerLongitude = 111_320 * Math.cos((reference.latitude * Math.PI) / 180)
  const projected = points.map((point) => ({
    x: (point.longitude - reference.longitude) * metersPerLongitude,
    y: (point.latitude - reference.latitude) * 110_540,
  }))
  const doubledArea = projected.reduce((sum, point, index) => {
    const next = projected[(index + 1) % projected.length]!
    return sum + point.x * next.y - next.x * point.y
  }, 0)
  return Math.abs(doubledArea) / 2 >= MIN_SURFACE_M2
}
