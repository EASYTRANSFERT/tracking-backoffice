import { computed, onMounted } from 'vue'
import { storeToRefs } from 'pinia'

import { getApiErrorMessage } from '@/utils/api-error'
import { useSupervisorStore } from '@/stores/supervisor.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { useZoneStore } from '@/stores/zone.store'

/**
 * Périmètre du superviseur général pour ses pages en lecture seule : missions et sites de ses zones actives
 * (relus à chaque page, une zone ayant pu être archivée entre-temps), équipes de ces sites.
 */
export function useGeneralSupervisorScope(options: { teams?: boolean } = {}) {
  const store = useSupervisorStore()
  const zoneStore = useZoneStore()
  const feedback = useUiFeedbackStore()
  const { missions, sites, isLoading, hasLoaded, teamsById, scopeTeams } = storeToRefs(store)

  /** Aucune zone active : rien à montrer, et on le dit plutôt que d'afficher des listes vides. */
  const hasNoZone = computed(() => zoneStore.hasLoaded && !zoneStore.activeZones.length)
  const teamName = (teamId?: string) => (teamId ? teamsById.value[teamId]?.name : undefined) ?? 'Équipe'
  const zoneName = (zoneId?: string) => zoneStore.findZone(zoneId)?.name ?? '—'
  const missionName = (missionId?: string) => (missionId ? store.getMissionById(missionId)?.title : undefined) ?? '—'

  async function load() {
    try {
      await store.loadScope(true)
      if (options.teams) await store.loadScopeTeams()
    } catch (error) {
      feedback.error(getApiErrorMessage(error, 'Impossible de charger les missions de vos zones.'))
    }
  }
  onMounted(load)

  return { missions, sites, isLoading, hasLoaded, scopeTeams, teamsById, hasNoZone, teamName, zoneName, missionName, reload: load }
}
