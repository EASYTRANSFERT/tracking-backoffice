<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import PageHeader from '@/Components/layout/PageHeader.vue'
import ZoneFormDialog from '@/Components/zones/ZoneFormDialog.vue'
import ZoneMap from '@/Components/zones/ZoneMap.vue'
import ZoneSitesCard from '@/Components/zones/ZoneSitesCard.vue'
import TrackedPeoplePanel from '@/Components/zones/TrackedPeoplePanel.vue'
import { useTenantModules } from '@/composables/useTenantModules'
import { useZoneTracking } from '@/composables/useZoneTracking'
import { zoneService } from '@/Services/zone.service'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useAuthStore } from '@/stores/auth.store'
import { useSupervisorStore } from '@/stores/supervisor.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { useZoneStore, type ZoneInput } from '@/stores/zone.store'
import { getApiErrorMessage } from '@/utils/api-error'
import { formatLongDateTime } from '@/utils/date-format'
import { listAllPages } from '@/utils/pagination'
import { fullName } from '@/utils/people'
import { zoneErrorMessage } from '@/utils/zone-error'
import { clampTrackDate, DEFAULT_COMPANY_TIMEZONE, trackDateBounds } from '@/utils/zone-tracking'
import type { SiteResponse } from '@/types/site'
import type { TrackedRole, ZoneResponse } from '@/types/zone'

/**
 * Détail d'une zone : la carte est la vue principale (commune en pointillé, sites en trait plein), la liste des sites
 * reste dans un onglet. Administrateur : modification et cartographie ; superviseur général : lecture seule, ses zones.
 */
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const zoneStore = useZoneStore()
const administratorStore = useAdministratorStore()
const supervisorStore = useSupervisorStore()
const feedback = useUiFeedbackStore()
const readonly = computed(() => auth.activeRole === 'generalSupervisor')

const zoneId = computed(() => route.params.zoneId as string)
const zone = ref<ZoneResponse>()
const mapSites = ref<SiteResponse[]>([])
const loading = ref(true)
const sitesLoading = ref(false)
const loadError = ref<string | null>(null)
const sitesError = ref<string | null>(null)
const tab = ref<'map' | 'list'>('map')

/** GET /zones/{id} (avec les limites de la commune), puis toutes les pages de ses sites pour la carte. */
async function load(id: string) {
  loading.value = true
  loadError.value = null
  try {
    zone.value = await zoneStore.fetchZone(id)
  } catch (error) {
    zone.value = undefined
    loadError.value = getApiErrorMessage(error, 'Impossible de charger cette zone.')
  } finally {
    loading.value = false
  }
  if (!zone.value) return
  if (!readonly.value) administratorStore.ensureUsers(zone.value.generalSupervisorUserIds).catch(() => undefined)
  sitesLoading.value = true
  sitesError.value = null
  try {
    mapSites.value = await listAllPages((query) => zoneService.listSites(id, query))
  } catch (error) {
    sitesError.value = getApiErrorMessage(error, 'Impossible de charger les sites de cette zone.')
  } finally {
    sitesLoading.value = false
  }
}
watch(zoneId, (id) => { if (id) void load(id) }, { immediate: true })

// Noms des missions et des équipes : ceux de l'entreprise pour l'administrateur, ceux de son périmètre pour le superviseur général.
if (readonly.value) {
  supervisorStore.loadScope(true).then(() => supervisorStore.loadScopeTeams()).catch(() => undefined)
} else {
  administratorStore.loadMissions().catch(() => undefined)
  administratorStore.loadTeamOptions().catch(() => undefined)
}
function missionName(missionId?: string | null) {
  if (!missionId) return 'Aucune mission'
  const mission = readonly.value ? supervisorStore.getMissionById(missionId) : administratorStore.getMissionById(missionId)
  return mission ? `${mission.code} · ${mission.title}` : '—'
}
function teamName(teamId?: string) {
  if (!teamId) return 'Aucune équipe'
  const team = readonly.value
    ? supervisorStore.teamsById[teamId]
    : administratorStore.teamOptions.find((item) => item.id === teamId) ?? administratorStore.getTeamById(teamId)
  return team?.name ?? '—'
}
function supervisorName(userId: string) {
  const user = zoneStore.generalSupervisors.find((item) => item.id === userId) ?? administratorStore.findUser(userId)
  return user ? fullName(user) : 'Compte indisponible'
}

function viewSite(site: SiteResponse) {
  if (readonly.value) void router.push({ name: 'general-supervisor-planning', query: { siteId: site.id } })
  else void router.push({ name: 'admin-site-details', params: { siteId: site.id } })
}
const backRoute = computed(() => ({ name: readonly.value ? 'general-supervisor-zones' : 'admin-zones' }))

// Suivi en direct (administrateur) : positions et traces des chefs d'équipe et superviseurs généraux pendant leur planning.
const timeZone = computed(() => auth.tenant?.timezone || DEFAULT_COMPANY_TIMEZONE)
const dateBounds = ref(trackDateBounds(new Date(), timeZone.value))
const trackDate = ref(dateBounds.value.max)
watch(timeZone, (value) => { dateBounds.value = trackDateBounds(new Date(), value); trackDate.value = clampTrackDate(trackDate.value, dateBounds.value) })
function changeTrackDate(value: string) {
  dateBounds.value = trackDateBounds(new Date(), timeZone.value)
  trackDate.value = clampTrackDate(value, dateBounds.value)
}
// Les rappels n'ont lieu que tant que la carte est affichée.
// Couches de suivi en direct : seulement avec le module « Zones et suivi en direct ».
const tenantModules = useTenantModules()
const showTracking = computed(() => !readonly.value && tenantModules.trackingEnabled.value)
const trackingEnabled = computed(() => showTracking.value && Boolean(zone.value) && tab.value === 'map')
const tracking = useZoneTracking({ zoneId: computed(() => zone.value?.id), date: trackDate, enabled: trackingEnabled, timeZone })
const { live, tracks, serverTime, isToday } = tracking
const hiddenTrackIds = ref<string[]>([])
const roleFilter = ref<TrackedRole | 'ALL'>('ALL')
const selectedUserId = ref<string | null>(null)
const showAccuracy = ref(false)
const showArrows = ref(false)
const matchesRole = (role: TrackedRole) => roleFilter.value === 'ALL' || roleFilter.value === role
const visibleLiveIds = computed(() => live.value.filter((person) => matchesRole(person.role)).map((person) => person.userId))
const visibleTrackIds = computed(() => tracks.value
  .filter((track) => matchesRole(track.role) && !hiddenTrackIds.value.includes(track.userId))
  .map((track) => track.userId))
watch(trackDate, () => { selectedUserId.value = null })
// Photos des personnes suivies, quand l'API les connaît (sinon : initiales).
watch(() => live.value.map((person) => person.userId).join(), () => {
  administratorStore.ensureUsers(live.value.map((person) => person.userId)).catch(() => undefined)
})
const trackedPhotoUrl = (userId: string) => administratorStore.findUser(userId)?.photoUrl
const trackedSiteName = (siteId: string) => mapSites.value.find((site) => site.id === siteId)?.name
const zoneMap = ref<InstanceType<typeof ZoneMap>>()
function focusPerson(userId: string) {
  selectedUserId.value = selectedUserId.value === userId ? null : userId
  if (!selectedUserId.value) return
  hiddenTrackIds.value = hiddenTrackIds.value.filter((id) => id !== userId)
  zoneMap.value?.focusPerson(userId)
}

// Modification (administrateur), dont la cartographie d'une zone créée avant les communes.
const dialog = ref(false)
const startWithSearch = ref(false)
const formError = ref<string | null>(null)
function openEdit(search = false) {
  startWithSearch.value = search
  formError.value = null
  dialog.value = true
  zoneStore.loadGeneralSupervisors().catch(() => undefined)
}
async function save(input: ZoneInput) {
  if (!zone.value) return
  formError.value = null
  try {
    // updateZone compare avec la zone connue du store : la liste doit être chargée.
    await zoneStore.loadZones()
    await zoneStore.updateZone(zone.value.id, input)
    feedback.success('Zone enregistrée.')
    dialog.value = false
    await load(zone.value.id)
  } catch (error) {
    formError.value = zoneErrorMessage(error, 'Impossible d’enregistrer la zone.')
  }
}
</script>

<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <PageHeader>
      <template #title>{{ zone?.name ?? 'Zone' }}</template>
      <template #description>{{ zone?.commune?.displayName ?? zone?.description ?? 'Commune et sites de la zone.' }}</template>
      <template #actions>
        <v-btn variant="text" prepend-icon="mdi-arrow-left" :to="backRoute">Retour</v-btn>
        <v-btn v-if="zone && !readonly && zone.status === 'ACTIVE'" color="primary" variant="outlined" prepend-icon="mdi-pencil-outline" @click="openEdit()">Modifier</v-btn>
      </template>
    </PageHeader>

    <v-progress-linear v-if="loading" indeterminate color="primary" />
    <v-alert v-else-if="!zone" type="error" variant="tonal" title="Zone introuvable" :text="loadError ?? undefined" />
    <div v-else class="space-y-6">
      <v-alert v-if="!zone.commune" type="warning" variant="tonal" icon="mdi-map-marker-question-outline">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <span>Cette zone n’est pas encore cartographiée{{ mapSites.length ? ' : la carte montre ses sites seuls.' : '.' }}</span>
          <v-btn v-if="!readonly && zone.status === 'ACTIVE'" color="warning" variant="flat" size="small" prepend-icon="mdi-map-search-outline" @click="openEdit(true)">Rechercher la commune</v-btn>
        </div>
      </v-alert>

      <v-card>
        <v-card-text class="grid gap-5 px-6 py-5 sm:grid-cols-4">
          <div>
            <p class="text-xs text-[#848484]">Statut</p>
            <v-chip class="mt-1" :color="zone.status === 'ACTIVE' ? 'success' : 'secondary'" size="small" variant="tonal" :prepend-icon="zone.status === 'ACTIVE' ? 'mdi-check-circle' : 'mdi-archive-outline'">
              {{ zone.status === 'ACTIVE' ? 'Active' : 'Archivée' }}
            </v-chip>
          </div>
          <div><p class="text-xs text-[#848484]">Commune</p><p class="mt-1 font-medium">{{ zone.commune?.displayName ?? 'Non cartographiée' }}</p></div>
          <div v-if="!readonly">
            <p class="text-xs text-[#848484]">Superviseurs généraux</p>
            <div v-if="zone.generalSupervisorUserIds.length" class="mt-1 flex flex-wrap gap-1">
              <v-chip v-for="id in zone.generalSupervisorUserIds" :key="id" size="small" variant="tonal" prepend-icon="mdi-account-tie-outline">{{ supervisorName(id) }}</v-chip>
            </div>
            <p v-else class="mt-1 font-medium">Aucun</p>
          </div>
          <div><p class="text-xs text-[#848484]">Dernière mise à jour</p><p class="mt-1 font-medium">{{ formatLongDateTime(zone.archivedAt ?? zone.updatedAt) }}</p></div>
        </v-card-text>
      </v-card>

      <v-card>
        <v-tabs v-model="tab" color="primary" class="px-4">
          <v-tab value="map" prepend-icon="mdi-map-outline">Carte</v-tab>
          <v-tab value="list" prepend-icon="mdi-format-list-bulleted">Liste des sites</v-tab>
        </v-tabs>
        <v-divider />
        <v-window v-model="tab">
          <v-window-item value="map">
            <div class="space-y-3 p-4">
              <v-progress-linear v-if="sitesLoading" indeterminate color="primary" />
              <v-alert v-if="sitesError" type="error" variant="tonal" density="compact" :text="sitesError" />
              <div class="flex flex-wrap items-center gap-4 text-xs text-[#535865]">
                <span class="flex items-center gap-2"><span class="inline-block w-6 border-t-2 border-dashed border-[#d80f16]" />Limites de la commune</span>
                <span class="flex items-center gap-2"><span class="inline-block w-6 border-t-[3px] border-[#2e7d4f]" />Site actif</span>
                <span class="flex items-center gap-2"><span class="inline-block w-6 border-t-[3px] border-[#848484]" />Site archivé</span>
                <span v-if="showTracking" class="flex items-center gap-2"><span class="inline-block w-6 border-t-[3px] border-[#1e62d0]" />Trace (couleur de la personne)</span>
                <span class="ml-auto">{{ mapSites.length }} site{{ mapSites.length > 1 ? 's' : '' }}</span>
              </div>
              <div v-if="showTracking" class="flex flex-wrap items-center gap-3">
                <v-text-field
                  :model-value="trackDate"
                  type="date"
                  label="Jour"
                  density="compact"
                  variant="outlined"
                  hide-details
                  :min="dateBounds.min"
                  :max="dateBounds.max"
                  class="max-w-[190px]"
                  @update:model-value="changeTrackDate"
                />
                <v-btn v-if="!isToday" variant="text" size="small" prepend-icon="mdi-calendar-today" @click="changeTrackDate(dateBounds.max)">Aujourd’hui</v-btn>
                <v-switch v-model="showAccuracy" :disabled="!isToday" color="primary" density="compact" hide-details label="Précision" />
                <v-switch v-model="showArrows" color="primary" density="compact" hide-details label="Sens de déplacement" />
              </div>
              <v-alert v-if="showTracking && (tracking.liveError.value || tracking.tracksError.value)" type="error" variant="tonal" density="compact" :text="tracking.liveError.value ?? tracking.tracksError.value ?? undefined" />
              <div :class="showTracking ? 'grid gap-4 lg:grid-cols-[1fr_300px]' : ''">
                <ZoneMap
                  ref="zoneMap"
                  :boundary="zone.commune?.boundary"
                  :sites="mapSites"
                  :mission-name="missionName"
                  :team-name="teamName"
                  :view-label="readonly ? 'Voir le planning' : 'Voir la fiche du site'"
                  :label="`Carte de la zone ${zone.name}`"
                  empty-text="Zone non cartographiée, sans site à afficher."
                  :tracking="showTracking"
                  :live="live"
                  :tracks="tracks"
                  :server-time="serverTime"
                  :time-zone="timeZone"
                  :visible-live-ids="visibleLiveIds"
                  :visible-track-ids="visibleTrackIds"
                  :highlight-user-id="selectedUserId"
                  :show-accuracy="showAccuracy"
                  :show-arrows="showArrows"
                  :photo-url="trackedPhotoUrl"
                  :site-name="trackedSiteName"
                  @view="viewSite"
                />
                <TrackedPeoplePanel
                  v-if="showTracking"
                  v-model:hidden-track-ids="hiddenTrackIds"
                  v-model:role-filter="roleFilter"
                  class="lg:h-[520px]"
                  :live="live"
                  :tracks="tracks"
                  :server-time="serverTime"
                  :is-today="isToday"
                  :selected-user-id="selectedUserId"
                  :loading="tracking.loading.value"
                  @focus="focusPerson"
                />
              </div>
              <p v-if="showTracking" class="text-xs text-[#747985]">Positions relevées uniquement pendant le planning, conservées 30 jours.</p>
            </div>
          </v-window-item>
          <v-window-item value="list">
            <ZoneSitesCard :zone-id="zone.id" :mission-name="missionName" :team-name="teamName" flat @view="viewSite" />
          </v-window-item>
        </v-window>
      </v-card>
    </div>

    <ZoneFormDialog
      v-if="!readonly"
      v-model="dialog"
      :zone="zone"
      :general-supervisors="zoneStore.generalSupervisors"
      :supervisor-name="supervisorName"
      :supervisors-loading="zoneStore.isSupervisorsLoading"
      :loading="zoneStore.isSaving"
      :error-message="formError"
      :start-with-search="startWithSearch"
      @submit="save"
    />
  </div>
</template>
