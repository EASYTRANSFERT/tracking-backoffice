import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'

import { useZoneStore } from '@/stores/zone.store'
import { getApiErrorMessage } from '@/utils/api-error'
import { companyDate, LIVE_REFRESH_MS, TRACKS_REFRESH_MS, tracksSince } from '@/utils/zone-tracking'
import type { LivePersonResponse, PersonTrack } from '@/types/zone'

interface ZoneTrackingOptions {
  zoneId: Ref<string | undefined>
  /** Jour affiché (YYYY-MM-DD, heure de l'entreprise). */
  date: Ref<string>
  /** Faux : rien n'est chargé (rôle sans accès, zone non chargée). */
  enabled: Ref<boolean>
  timeZone: Ref<string>
}

/**
 * Suivi en direct d'une zone. Aujourd'hui : GET /live toutes les 15 s et GET /tracks (avec `since`) toutes les 30 s ;
 * jour passé : les traces une fois, sans direct ni rafraîchissement. Les minuteries s'arrêtent quand l'onglet est caché
 * (et reprennent, avec un rafraîchissement immédiat, quand il redevient visible) et quand on quitte la page.
 */
export function useZoneTracking({ zoneId, date, enabled, timeZone }: ZoneTrackingOptions) {
  const zoneStore = useZoneStore()
  const live = shallowRef<LivePersonResponse[]>([])
  const serverTime = ref<string>()
  const tracks = shallowRef<PersonTrack[]>([])
  const loading = ref(false)
  const liveError = ref<string | null>(null)
  const tracksError = ref<string | null>(null)
  const isToday = computed(() => date.value === companyDate(new Date(), timeZone.value))

  let liveTimer: ReturnType<typeof setInterval> | undefined
  let tracksTimer: ReturnType<typeof setInterval> | undefined
  // Chaque rechargement (autre zone, autre jour) invalide les réponses encore en route.
  let generation = 0
  let disposed = false

  const pageVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
  const canPoll = () => !disposed && enabled.value && Boolean(zoneId.value) && isToday.value && pageVisible()

  function stopTimers() {
    if (liveTimer !== undefined) clearInterval(liveTimer)
    if (tracksTimer !== undefined) clearInterval(tracksTimer)
    liveTimer = undefined
    tracksTimer = undefined
  }

  async function refreshLive(run = generation) {
    const id = zoneId.value
    if (!id) return
    try {
      const response = await zoneStore.fetchZoneLive(id)
      if (run !== generation) return
      live.value = response.items
      serverTime.value = response.serverTime
      liveError.value = null
    } catch (error) {
      if (run === generation) liveError.value = getApiErrorMessage(error, 'Impossible de charger les positions en direct.')
    }
  }

  /** `incremental` : seulement les points après le dernier reçu, ajoutés aux traces connues. */
  async function refreshTracks(incremental: boolean, run = generation) {
    const id = zoneId.value
    if (!id) return
    const since = incremental ? tracksSince(tracks.value) : undefined
    try {
      const result = await zoneStore.fetchZoneTracks(id, { date: date.value, ...(since ? { since } : {}) }, since ? tracks.value : [])
      if (run !== generation) return
      tracks.value = result.tracks
      // Un jour passé n'a pas de direct : l'heure du serveur des traces sert aux « il y a X min ».
      if (!isToday.value && result.serverTime) serverTime.value = result.serverTime
      tracksError.value = null
    } catch (error) {
      if (run === generation) tracksError.value = getApiErrorMessage(error, 'Impossible de charger les traces.')
    }
  }

  function startTimers() {
    stopTimers()
    if (!canPoll()) return
    liveTimer = setInterval(() => void refreshLive(), LIVE_REFRESH_MS)
    tracksTimer = setInterval(() => void refreshTracks(true), TRACKS_REFRESH_MS)
  }

  async function reload() {
    generation += 1
    const run = generation
    stopTimers()
    live.value = []
    tracks.value = []
    serverTime.value = undefined
    liveError.value = null
    tracksError.value = null
    if (disposed || !enabled.value || !zoneId.value) return
    loading.value = true
    await Promise.all([refreshTracks(false, run), isToday.value ? refreshLive(run) : Promise.resolve()])
    if (run !== generation) return
    loading.value = false
    startTimers()
  }

  function onVisibilityChange() {
    if (!pageVisible()) {
      stopTimers()
      return
    }
    if (!canPoll()) return
    void refreshLive()
    void refreshTracks(true)
    startTimers()
  }

  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange)
  watch([zoneId, date, enabled], () => void reload(), { immediate: true })

  onScopeDispose(() => {
    disposed = true
    generation += 1
    stopTimers()
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange)
  })

  return { live, serverTime, tracks, loading, liveError, tracksError, isToday, reload, isPolling: () => liveTimer !== undefined }
}
