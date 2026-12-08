import * as L from 'leaflet'

import { companyTime, directionArrows, formatAgo, isStalePosition, TRACKED_ROLE_ICONS, TRACKED_ROLE_LABELS, trackedInitials } from '@/utils/zone-tracking'
import type { LivePersonResponse, PersonTrack } from '@/types/zone'

const STALE_COLOR = '#9aa0a6'

export interface LiveMarkerContext {
  serverTime: string
  timeZone: string
  color: string
  photoUrl?: string
  siteName?: string
}

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/**
 * Marqueur d'une personne : pastille à ses initiales (ou sa photo), bordée de sa couleur, badge de rôle, flèche orientée
 * selon `headingDeg` s'il est connu ; grisé quand la position est ancienne. Construit en DOM (pas de HTML injecté).
 */
export function liveMarkerIcon(person: LivePersonResponse, context: LiveMarkerContext) {
  const stale = isStalePosition(person.position.capturedAt, context.serverTime)
  const color = stale ? STALE_COLOR : context.color
  const root = element('div', `relative h-10 w-10 ${stale ? 'opacity-70 grayscale' : ''}`)
  if (typeof person.headingDeg === 'number' && !stale) {
    const arrow = element('div', 'absolute inset-0')
    arrow.style.transform = `rotate(${person.headingDeg}deg)`
    const tip = element('span', 'absolute left-1/2 -top-2 h-0 w-0 -translate-x-1/2 border-x-[6px] border-b-[9px] border-x-transparent')
    tip.style.borderBottomColor = color
    arrow.append(tip)
    root.append(arrow)
  }
  const badge = element('div', 'grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-white text-xs font-bold shadow-md')
  badge.style.border = `3px solid ${color}`
  badge.style.color = color
  if (context.photoUrl) {
    const photo = element('img', 'h-full w-full object-cover')
    photo.src = context.photoUrl
    photo.alt = ''
    badge.append(photo)
  } else {
    badge.textContent = trackedInitials(person)
  }
  root.append(badge)
  const role = element('span', `mdi ${TRACKED_ROLE_ICONS[person.role]} absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full text-[12px] text-white shadow ring-2 ring-white`)
  role.style.background = color
  root.append(role)
  return L.divIcon({ className: '!border-0 !bg-transparent', html: root, iconSize: [40, 40], iconAnchor: [20, 20], popupAnchor: [0, -20], tooltipAnchor: [0, -22] })
}

/** Infobulle au clic : nom, matricule, rôle, heure de la dernière position, fin du suivi, site du créneau. */
export function livePopup(person: LivePersonResponse, context: LiveMarkerContext) {
  const content = element('div', 'min-w-[210px] font-sans')
  content.append(element('strong', 'text-sm text-[#292d38]', `${person.firstName} ${person.lastName}`))
  const lines = [
    `${person.matricule} · ${TRACKED_ROLE_LABELS[person.role]}`,
    `Dernière position : ${companyTime(person.position.capturedAt, context.timeZone)} (${formatAgo(person.position.capturedAt, context.serverTime)})`,
    `Suivi jusqu’à ${companyTime(person.windowEndAt, context.timeZone)}`,
  ]
  if (person.siteId) lines.push(`Site : ${context.siteName ?? 'site hors de cette zone'}`)
  if (typeof person.position.accuracyM === 'number') lines.push(`Précision : ± ${Math.round(person.position.accuracyM)} m`)
  lines.forEach((text) => content.append(element('p', 'mt-1 text-[11px] text-[#747985]', text)))
  return content
}

/** Texte au survol : le nom, ou « Dernière position il y a X min » pour une position ancienne. */
export function liveTooltip(person: LivePersonResponse, serverTime: string) {
  const name = `${person.firstName} ${person.lastName}`
  return isStalePosition(person.position.capturedAt, serverTime)
    ? `${name} — Dernière position ${formatAgo(person.position.capturedAt, serverTime)}`
    : name
}

export interface TrackLayerOptions {
  color: string
  highlighted: boolean
  dimmed: boolean
  arrows: boolean
}

function arrowIcon(bearing: number, color: string) {
  const arrow = element('span', 'mdi mdi-navigation block text-[14px] leading-none')
  arrow.style.color = color
  arrow.style.transform = `rotate(${bearing}deg)`
  return L.divIcon({ className: '!border-0 !bg-transparent', html: arrow, iconSize: [14, 14], iconAnchor: [7, 7] })
}

/** Trace d'une personne : une polyligne par segment (jamais reliés), petit point de départ, flèches de sens en option. */
export function trackLayers(track: PersonTrack, options: TrackLayerOptions): L.Layer[] {
  const layers: L.Layer[] = []
  const opacity = options.dimmed ? 0.3 : 0.9
  const name = `${track.firstName} ${track.lastName}`
  for (const segment of track.segments) {
    const positions = segment.points.map((point) => L.latLng(point.latitude, point.longitude))
    if (!positions.length) continue
    if (positions.length >= 2) {
      layers.push(L.polyline(positions, { color: options.color, weight: options.highlighted ? 6 : 3, opacity, interactive: false }))
    }
    layers.push(L.circleMarker(positions[0]!, { radius: 4, color: '#ffffff', weight: 2, fillColor: options.color, fillOpacity: opacity, opacity })
      .bindTooltip(`${name} — départ`))
    if (options.arrows) {
      directionArrows(segment.points).forEach((arrow) =>
        layers.push(L.marker([arrow.latitude, arrow.longitude], { icon: arrowIcon(arrow.bearing, options.color), interactive: false, keyboard: false, opacity })))
    }
  }
  return layers
}
