<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as L from 'leaflet'

import { addTileLayer, DEFAULT_CENTER, DEFAULT_ZOOM, sectionPointIcon } from '@/Components/sites/site-map'
import { SITE_KIND_IN_ZONE_LABELS } from '@/utils/site-zone'
import { COMMUNE_STYLE, SITE_STATUS_COLORS, siteLatLngs, zoneMapBounds } from '@/utils/zone-commune'
import type { SiteResponse } from '@/types/site'
import type { CommuneBoundary } from '@/types/zone'

/**
 * Carte d'une zone : limites de la commune en pointillé (GeoJSON, longitude puis latitude) et sites en trait plein
 * (surface : contour `area` ; tronçon : tracé `path` avec départ et arrivée), colorés selon leur statut.
 * Cadrée sur la commune, ou à défaut sur les sites.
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
}>(), { sites: () => [], heightClass: 'h-[520px]', label: 'Carte de la zone', emptyText: 'Rien à afficher sur la carte.' })
const emit = defineEmits<{ view: [site: SiteResponse] }>()

const mapElement = ref<HTMLElement | null>(null)
let map: L.Map | null = null
let layers: L.FeatureGroup | null = null
let resizeObserver: ResizeObserver | null = null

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

onMounted(() => {
  if (!mapElement.value) return
  map = L.map(mapElement.value, { zoomControl: true, scrollWheelZoom: false })
  addTileLayer(map)
  refresh()
  // Dans un dialogue ou un onglet, la carte prend sa taille après le montage : on la recalcule et on recadre.
  resizeObserver = new ResizeObserver(() => {
    map?.invalidateSize()
    fit()
  })
  resizeObserver.observe(mapElement.value)
})

watch(() => [props.boundary, props.sites], refresh, { deep: true })

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  map?.remove()
  map = null
  layers = null
})
</script>

<template>
  <div class="relative overflow-hidden rounded-xl border border-[#d9dce2] bg-[#eef1f4]">
    <div ref="mapElement" class="z-0 w-full" :class="heightClass" role="img" :aria-label="label" />
    <div v-if="!boundary && !sites.length" class="pointer-events-none absolute inset-0 z-[500] grid place-items-center bg-white/60 px-6 text-center">
      <p class="flex items-center gap-2 text-sm font-medium text-[#535865]"><v-icon icon="mdi-map-search-outline" size="20" />{{ emptyText }}</p>
    </div>
  </div>
</template>
