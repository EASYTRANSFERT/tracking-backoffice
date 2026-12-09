<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as L from 'leaflet'

import { addTileLayer, DEFAULT_CENTER, DEFAULT_ZOOM, sectionPointIcon } from '@/Components/sites/site-map'
import { SITE_KIND_IN_ZONE_LABELS } from '@/utils/site-zone'
import { COMMUNE_STYLE, SITE_STATUS_COLORS, siteLatLngs, zoneMapBounds } from '@/utils/zone-commune'
import { DEFAULT_COMPANY_TIMEZONE, isStalePosition, trackColor } from '@/utils/zone-tracking'
import { liveMarkerIcon, livePopup, liveTooltip, trackLayers, type LiveMarkerContext } from '@/Components/zones/zone-tracking-map'
import type { SiteResponse } from '@/types/site'
import type { CommuneBoundary, LivePersonResponse, PersonTrack } from '@/types/zone'

/**
 * Carte d'une zone : limites de la commune en pointillé (GeoJSON, longitude puis latitude) et sites en trait plein
 * (surface : contour `area` ; tronçon : tracé `path` avec départ et arrivée), colorés selon leur statut.
 * Cadrée sur la commune, ou à défaut sur les sites.
 * Avec `tracking`, deux couches en plus : « En direct » (un marqueur par personne suivie, déplacé sans recharger la
 * carte) et « Traces » (une polyligne par plage de planning).
 */
const props = withDefaults(defineProps<{
  boundary?: CommuneBoundary | null
  sites?: SiteResponse[]
  missionName?: (missionId?: string | null) => string
  teamName?: (teamId?: string) => string
  /** Libellé du lien de l'infobulle ; sans lui, pas de lien. */
  viewLabel?: string
  heightClass?: string
  label?: string
  emptyText?: string
  /** Couches « En direct » et « Traces » et leur sélecteur. */
  tracking?: boolean
  live?: LivePersonResponse[]
  tracks?: PersonTrack[]
  serverTime?: string
  timeZone?: string
  /** Personnes dont le marqueur / la trace s'affiche ; undefined : toutes. */
  visibleLiveIds?: string[]
  visibleTrackIds?: string[]
  /** Trace mise en évidence (les autres s'estompent). */
  highlightUserId?: string | null
  showAccuracy?: boolean
  showArrows?: boolean
  photoUrl?: (userId: string) => string | undefined
  siteName?: (siteId: string) => string | undefined
}>(), {
  sites: () => [], heightClass: 'h-[520px]', label: 'Carte de la zone', emptyText: 'Rien à afficher sur la carte.',
  live: () => [], tracks: () => [], timeZone: DEFAULT_COMPANY_TIMEZONE, highlightUserId: null,
})
const emit = defineEmits<{ view: [site: SiteResponse] }>()

const mapElement = ref<HTMLElement | null>(null)
let map: L.Map | null = null
let layers: L.FeatureGroup | null = null
let resizeObserver: ResizeObserver | null = null
let liveGroup: L.LayerGroup | null = null
let tracksGroup: L.LayerGroup | null = null
let layerControl: L.Control.Layers | null = null
/** Marqueurs en direct par userId : mis à jour sur place à chaque rappel de /live. */
const liveMarkers = new Map<string, { marker: L.Marker; circle?: L.Circle; person: LivePersonResponse }>()

function popup(site: SiteResponse) {
  const content = document.createElement('div')
  content.className = 'min-w-[200px] font-sans'
  const title = document.createElement('strong')
  title.className = 'text-sm text-[#292d38]'
  title.textContent = site.name
  content.append(title)
  const lines = [
    `${SITE_KIND_IN_ZONE_LABELS[site.kind ?? 'AREA']} · ${site.status === 'ACTIVE' ? 'Actif' : 'Archivé'}`,
    `Mission : ${props.missionName?.(site.missionId) ?? '—'}`,
    `Équipe : ${props.teamName?.(site.teamId) ?? '—'}`,
  ]
  lines.forEach((text) => {
    const line = document.createElement('p')
    line.className = 'mt-1 text-[11px] text-[#747985]'
    line.textContent = text
    content.append(line)
  })
  if (props.viewLabel) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'mt-2 cursor-pointer border-0 bg-transparent p-0 font-sans text-xs font-semibold text-[#d80f16]'
    button.textContent = props.viewLabel
    button.addEventListener('click', () => emit('view', site))
    content.append(button)
  }
  return content
}

function siteLayers(site: SiteResponse): L.Layer[] {
  const positions = siteLatLngs(site)
  const color = SITE_STATUS_COLORS[site.status] ?? SITE_STATUS_COLORS.ACTIVE
  const style = { color, weight: 3, fillColor: color, fillOpacity: 0.2 }
  if (site.kind === 'SECTION') {
    if (positions.length < 2) return []
    const line = L.polyline(positions, { ...style, weight: 4 }).bindPopup(() => popup(site))
    const last = positions.length - 1
    const start = L.marker(positions[0]!, { icon: sectionPointIcon(0, positions.length), title: `${site.name} — départ` }).bindPopup(() => popup(site))
    const end = L.marker(positions[last]!, { icon: sectionPointIcon(last, positions.length), title: `${site.name} — arrivée` }).bindPopup(() => popup(site))
    return [line, start, end]
  }
  return positions.length >= 3 ? [L.polygon(positions, style).bindPopup(() => popup(site))] : []
}

function refresh() {
  if (!map) return
  layers?.clearLayers()
  layers ??= L.featureGroup().addTo(map)
  if (props.boundary) layers.addLayer(L.geoJSON(props.boundary, { style: { ...COMMUNE_STYLE }, interactive: false }))
  props.sites.flatMap(siteLayers).forEach((layer) => layers?.addLayer(layer))
  fit()
}

function fit() {
  if (!map) return
  const bounds = zoneMapBounds(props.boundary, props.sites)
  if (bounds) map.fitBounds(bounds, { padding: [24, 24] })
  else map.setView(DEFAULT_CENTER, DEFAULT_ZOOM)
}

function markerContext(person: LivePersonResponse): LiveMarkerContext {
  return {
    serverTime: props.serverTime ?? person.position.capturedAt,
    timeZone: props.timeZone,
    color: trackColor(person.userId),
    photoUrl: props.photoUrl?.(person.userId),
    siteName: person.siteId ? props.siteName?.(person.siteId) : undefined,
  }
}

/** Ajoute, déplace ou retire les marqueurs par userId, sans toucher au reste de la carte. */
function refreshLive() {
  if (!liveGroup) return
  const visible = props.visibleLiveIds ? new Set(props.visibleLiveIds) : null
  const people = props.live.filter((person) => !visible || visible.has(person.userId))
  const seen = new Set(people.map((person) => person.userId))
  for (const [userId, entry] of liveMarkers) {
    if (seen.has(userId)) continue
    liveGroup.removeLayer(entry.marker)
    if (entry.circle) liveGroup.removeLayer(entry.circle)
    liveMarkers.delete(userId)
  }
  for (const person of people) {
    const context = markerContext(person)
    const position = L.latLng(person.position.latitude, person.position.longitude)
    let entry = liveMarkers.get(person.userId)
    if (!entry) {
      const marker = L.marker(position, { icon: liveMarkerIcon(person, context), zIndexOffset: 1000, title: `${person.firstName} ${person.lastName}` })
      entry = { marker, person }
      marker.bindPopup(() => livePopup(entry!.person, markerContext(entry!.person)))
      marker.bindTooltip(liveTooltip(person, context.serverTime), { direction: 'top' })
      liveGroup.addLayer(marker)
      liveMarkers.set(person.userId, entry)
    } else {
      entry.person = person
      entry.marker.setLatLng(position)
      entry.marker.setIcon(liveMarkerIcon(person, context))
      entry.marker.setTooltipContent(liveTooltip(person, context.serverTime))
      if (entry.marker.isPopupOpen()) entry.marker.setPopupContent(livePopup(person, context))
    }
    const accuracy = props.showAccuracy && typeof person.position.accuracyM === 'number' ? person.position.accuracyM : null
    if (accuracy === null) {
      if (entry.circle) liveGroup.removeLayer(entry.circle)
      entry.circle = undefined
    } else {
      const color = isStalePosition(person.position.capturedAt, context.serverTime) ? '#9aa0a6' : context.color
      if (!entry.circle) {
        entry.circle = L.circle(position, { radius: accuracy, color, weight: 1, fillColor: color, fillOpacity: 0.12, interactive: false })
        liveGroup.addLayer(entry.circle)
      } else {
        entry.circle.setLatLng(position).setRadius(accuracy).setStyle({ color, fillColor: color })
      }
    }
  }
}

function refreshTracks() {
  if (!tracksGroup) return
  tracksGroup.clearLayers()
  const visible = props.visibleTrackIds ? new Set(props.visibleTrackIds) : null
  props.tracks
    .filter((track) => !visible || visible.has(track.userId))
    .flatMap((track) => trackLayers(track, {
      color: trackColor(track.userId),
      highlighted: props.highlightUserId === track.userId,
      dimmed: Boolean(props.highlightUserId) && props.highlightUserId !== track.userId,
      arrows: Boolean(props.showArrows),
    }))
    .forEach((layer) => tracksGroup?.addLayer(layer))
}

function setupTracking() {
  if (!map || !props.tracking || liveGroup) return
  tracksGroup = L.layerGroup().addTo(map)
  liveGroup = L.layerGroup().addTo(map)
  layerControl = L.control.layers(undefined, { 'En direct': liveGroup, Traces: tracksGroup }, { collapsed: false, position: 'topright' }).addTo(map)
  refreshTracks()
  refreshLive()
}

/** Centre la carte sur la personne (marqueur en direct, sinon dernier point de sa trace) et ouvre son infobulle. */
function focusPerson(userId: string) {
  if (!map) return
  const entry = liveMarkers.get(userId)
  if (entry) {
    if (liveGroup && !map.hasLayer(liveGroup)) liveGroup.addTo(map)
    map.setView(entry.marker.getLatLng(), Math.max(map.getZoom(), 16))
    entry.marker.openPopup()
    return
  }
  const points = props.tracks.find((track) => track.userId === userId)?.segments.flatMap((segment) => segment.points) ?? []
  const last = points[points.length - 1]
  if (last) map.setView([last.latitude, last.longitude], Math.max(map.getZoom(), 16))
}
defineExpose({ focusPerson })

onMounted(() => {
  if (!mapElement.value) return
  map = L.map(mapElement.value, { zoomControl: true, scrollWheelZoom: false })
  addTileLayer(map)
  refresh()
  setupTracking()
  // Dans un dialogue ou un onglet, la carte prend sa taille après le montage : on la recalcule et on recadre.
  resizeObserver = new ResizeObserver(() => {
    map?.invalidateSize()
    fit()
  })
  resizeObserver.observe(mapElement.value)
})

watch(() => [props.boundary, props.sites], refresh, { deep: true })
watch(() => [props.live, props.serverTime, props.visibleLiveIds, props.showAccuracy], refreshLive)
watch(() => [props.tracks, props.visibleTrackIds, props.highlightUserId, props.showArrows], refreshTracks)
watch(() => props.tracking, setupTracking)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  layerControl?.remove()
  map?.remove()
  map = null
  layers = null
  liveGroup = null
  tracksGroup = null
  layerControl = null
  liveMarkers.clear()
})
</script>

<template>
  <div class="relative overflow-hidden rounded-xl border border-[#d9dce2] bg-[#eef1f4]">
    <div ref="mapElement" class="z-0 w-full" :class="heightClass" role="img" :aria-label="label" />
    <div v-if="!boundary && !sites.length && !live.length && !tracks.length" class="pointer-events-none absolute inset-0 z-[500] grid place-items-center bg-white/60 px-6 text-center">
      <p class="flex items-center gap-2 text-sm font-medium text-[#535865]"><v-icon icon="mdi-map-search-outline" size="20" />{{ emptyText }}</p>
    </div>
  </div>
</template>
