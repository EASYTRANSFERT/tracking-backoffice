<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as L from 'leaflet'

import LocationAutocomplete from '@/Components/sites/LocationAutocomplete.vue'
import {
  addTileLayer, DEFAULT_CENTER, DEFAULT_ZOOM, formatCoordinates, POINT_ZOOM, SECTION_ROLE_LABELS,
  sectionLayers, sectionPointMarker, sectionPointRole, toLatLng,
} from '@/Components/sites/site-map'
import { useGeocodingStore } from '@/stores/geocoding.store'
import { SITE_POINT_LIMITS } from '@/utils/site-geometry'
import type { SitePoint } from '@/types/administrator'
import type { GeocodingResult } from '@/types/geocoding'

/**
 * Éditeur du tracé d'un tronçon : chaque clic sur la carte ajoute un point à la suite (sans refermer le tracé),
 * du départ à l'arrivée. Les points se déplacent en les faisant glisser ; le « + » au milieu d'un segment
 * insère un point entre ses deux extrémités.
 */
const props = defineProps<{ radiusM?: number }>()
const emit = defineEmits<{ firstAddress: [address: string] }>()
const points = defineModel<SitePoint[]>({ required: true })

const geocodingStore = useGeocodingStore()
const mapElement = ref<HTMLElement | null>(null)
const searchValue = ref<GeocodingResult | null>(null)
const { max } = SITE_POINT_LIMITS.SECTION
const isFull = computed(() => points.value.length >= max)

let map: L.Map | null = null
let layers: L.LayerGroup | null = null

const round = (position: L.LatLng): SitePoint => ({ latitude: Number(position.lat.toFixed(6)), longitude: Number(position.lng.toFixed(6)) })
const pointLabel = (index: number) => {
  const role = sectionPointRole(index, points.value.length)
  return role === 'middle' ? `Point ${index + 1}` : SECTION_ROLE_LABELS[role]
}

function setPoints(next: SitePoint[]) {
  const hadStart = Boolean(points.value[0])
  points.value = next
  // Le départ fraîchement placé donne l'adresse du site, si elle n'est pas encore saisie.
  if (!hadStart && next[0]) void geocodingStore.findAddress(next[0]).then((address) => {
    if (address && points.value[0]?.latitude === next[0]?.latitude && points.value[0]?.longitude === next[0]?.longitude) emit('firstAddress', address)
  })
}
function appendPoint(position: L.LatLng) {
  if (!isFull.value) setPoints([...points.value, round(position)])
}
function movePoint(index: number, position: L.LatLng) {
  setPoints(points.value.map((point, current) => current === index ? round(position) : point))
}
function insertPoint(afterIndex: number, position: L.LatLng) {
  if (!isFull.value) setPoints([...points.value.slice(0, afterIndex + 1), round(position), ...points.value.slice(afterIndex + 1)])
}
function removePoint(index: number) {
  setPoints(points.value.filter((_, current) => current !== index))
}
function undoLastPoint() {
  setPoints(points.value.slice(0, -1))
}
function clearPoints() {
  setPoints([])
}

const insertIcon = L.divIcon({
  className: '!border-0 !bg-transparent',
  html: '<span class="grid h-5 w-5 place-items-center rounded-full border-2 border-[#d80f16] bg-white text-xs font-bold leading-none text-[#d80f16] shadow">+</span>',
  iconSize: [20, 20],
  iconAnchor: [10, 10],
})

function refreshLayers() {
  if (!map) return
  layers?.clearLayers()
  layers ??= L.layerGroup().addTo(map)

  const positions = points.value.map(toLatLng)
  sectionLayers(positions, props.radiusM).forEach((layer) => layers?.addLayer(layer))

  // Poignées d'insertion au milieu de chaque segment.
  if (!isFull.value) positions.slice(1).forEach((end, index) => {
    const start = positions[index]!
    const middle = L.latLng((start.lat + end.lat) / 2, (start.lng + end.lng) / 2)
    const handle = L.marker(middle, { icon: insertIcon, title: `Insérer un point entre ${pointLabel(index)} et ${pointLabel(index + 1)}`, zIndexOffset: -100 })
    handle.on('click', () => insertPoint(index, middle))
    layers?.addLayer(handle)
  })

  positions.forEach((position, index) => {
    const marker = sectionPointMarker(position, index, positions.length, { draggable: true, title: `${pointLabel(index)} : glisser pour le déplacer` })
    marker.on('dragend', () => movePoint(index, marker.getLatLng()))
    layers?.addLayer(marker)
  })
}

function initialView() {
  if (!map) return
  const positions = points.value.map(toLatLng)
  if (positions.length === 1) map.setView(positions[0]!, POINT_ZOOM)
  else if (positions.length > 1) map.fitBounds(L.latLngBounds(positions), { padding: [48, 48] })
  else map.setView(DEFAULT_CENTER, DEFAULT_ZOOM)
}

function selectResult(result: GeocodingResult | null) {
  searchValue.value = result
  if (result) map?.setView(L.latLng(result.latitude, result.longitude), POINT_ZOOM)
}

onMounted(async () => {
  if (!mapElement.value) return
  map = L.map(mapElement.value, { zoomControl: true, keyboard: true, tapHold: false, doubleClickZoom: false })
  addTileLayer(map)
  map.on('click', (event: L.LeafletMouseEvent) => appendPoint(event.latlng))
  initialView()
  refreshLayers()
  await nextTick()
  window.setTimeout(() => map?.invalidateSize(), 0)
})

watch(() => [points.value, props.radiusM], refreshLayers, { deep: true })

onBeforeUnmount(() => {
  map?.remove()
  map = null
  layers = null
})
</script>

<template>
  <div class="space-y-3">
    <LocationAutocomplete :model-value="searchValue" label="Centrer la carte sur une adresse ou un lieu" hide-details @update:model-value="selectResult" />
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-xs text-[#747985]">
        Touchez la carte pour ajouter les points à la suite, du départ à l’arrivée. Faites glisser un point pour le déplacer, touchez un « + » pour en insérer un entre deux.
      </p>
      <div class="flex gap-2">
        <v-btn variant="outlined" color="secondary" size="small" prepend-icon="mdi-undo" :disabled="!points.length" @click="undoLastPoint">Annuler le dernier point</v-btn>
        <v-btn variant="text" color="error" size="small" prepend-icon="mdi-delete-outline" :disabled="!points.length" @click="clearPoints">Tout effacer</v-btn>
      </div>
    </div>
    <div class="overflow-hidden rounded-xl border border-[#d9dce2] bg-[#eef1f4]">
      <div ref="mapElement" class="z-0 h-[420px] w-full cursor-crosshair" role="application" aria-label="Carte de tracé du tronçon" tabindex="0" />
    </div>
    <p v-if="isFull" class="text-xs text-[#747985]">Maximum de {{ max }} points atteint.</p>
    <ol v-if="points.length" class="space-y-1 text-sm">
      <li v-for="(point, index) in points" :key="index" class="flex items-center gap-3">
        <span class="w-20 shrink-0 font-medium" :class="index === 0 ? 'text-[#2e7d4f]' : 'text-[#292d38]'">{{ pointLabel(index) }}</span>
        <span class="min-w-0 flex-1 truncate text-[#535865]">{{ point.address || formatCoordinates(point) }}</span>
        <v-btn icon="mdi-close" size="x-small" variant="text" color="error" :aria-label="`Retirer ${pointLabel(index)}`" @click="removePoint(index)" />
      </li>
    </ol>
  </div>
</template>
