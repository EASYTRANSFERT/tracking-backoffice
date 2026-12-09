<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import AppStatusChip from '@/Components/AppStatusChip.vue'
import PageHeader from '@/Components/layout/PageHeader.vue'
import QrCodeCard from '@/Components/sites/QrCodeCard.vue'
import { formatCoordinates } from '@/Components/sites/site-map'
import SiteGovernanceCard from '@/Components/sites/SiteGovernanceCard.vue'
import SitePerimeterMap from '@/Components/sites/SitePerimeterMap.vue'
import SiteScheduleCard from '@/Components/sites/SiteScheduleCard.vue'
import { useSiteQrCode } from '@/composables/useSiteQrCode'
import { getApiErrorMessage } from '@/utils/api-error'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { useZoneStore } from '@/stores/zone.store'
import { useTenantModules } from '@/composables/useTenantModules'
import { siteZoneName } from '@/utils/site-zone'
import type { Team } from '@/types/administrator'

const route = useRoute()
const store = useAdministratorStore()
const feedback = useUiFeedbackStore()
const { generatingId, printingId, generate, print } = useSiteQrCode()
const loading = ref(true)
const archiving = ref(false)
const site = computed(() => store.getSiteById(route.params.siteId as string))
const mission = computed(() => site.value?.missionId ? store.getMissionById(site.value.missionId) : undefined)
const zoneStore = useZoneStore()
const { trackingEnabled } = useTenantModules()
// Nom de la zone d'après la liste des zones (chargée une fois) ; « — » sans zone.
const zoneName = computed(() => siteZoneName(site.value?.zoneId, zoneStore.zones))
zoneStore.loadZones().catch(() => undefined)

// Suivi du paramètre (et non au montage seulement) : un lien de réaffectation mène d'un site à un autre sans recréer la page.
watch(() => route.params.siteId, async (siteId) => {
  if (typeof siteId !== 'string') return
  loading.value = true
  try {
    await Promise.all([store.loadSite(siteId), store.loadDirectory(), store.loadMissions()])
  } catch (error) {
    feedback.error(getApiErrorMessage(error, 'Impossible de charger ce site.'))
  } finally {
    loading.value = false
  }
}, { immediate: true })

async function archive() {
  if (!site.value) return
  const confirmed = await feedback.askConfirmation({ title: 'Archiver ce site ?', message: `Le site « ${site.value.name} » ne pourra plus être modifié ni recevoir de pointage.`, confirmText: 'Archiver', color: 'error' })
  if (!confirmed) return
  archiving.value = true
  try {
    await store.archiveSite(site.value.id)
    feedback.success('Site archivé.')
  } catch (error) {
    feedback.error(getApiErrorMessage(error, 'Impossible d’archiver le site.'))
  } finally {
    archiving.value = false
  }
}
const team = ref<Team>()
const supervisor = computed(() => store.findSiteSupervisor(site.value))
const teamLead = computed(() => store.findUser(team.value?.leadUserId))
const peopleLoading = ref(false)

// Les noms ne sont pas forcément dans la page d'utilisateurs déjà chargée : on charge ceux qui manquent.
watch(() => [store.siteSupervisorId(site.value), team.value?.leadUserId], async (ids) => {
  peopleLoading.value = true
  try { await store.ensureUsers(ids) } finally { peopleLoading.value = false }
}, { immediate: true })
watch(() => site.value?.teamId, async (teamId) => {
  team.value = undefined
  if (!teamId) return
  try { team.value = await store.loadTeam(teamId) } catch { team.value = undefined }
}, { immediate: true })
</script>

<template>
  <div class="mx-auto w-full max-w-[1280px]">
    <PageHeader>
      <template #title>{{ site?.name ?? 'Site introuvable' }}</template>
      <template #description>Configuration, périmètre, encadrement et personnel affecté.</template>
      <template #actions>
        <v-btn variant="outlined" prepend-icon="mdi-arrow-left" :to="{ name: 'admin-sites' }">Retour</v-btn>
        <v-btn v-if="site && site.status !== 'inactive'" color="primary" prepend-icon="mdi-pencil-outline" :to="{ name: 'admin-site-edit', params: { siteId: site.id } }">Modifier</v-btn>
      </template>
    </PageHeader>

    <v-progress-linear v-if="loading && !site" indeterminate color="primary" />
    <v-alert v-else-if="!site" type="error" variant="tonal" title="Site introuvable" />

    <div v-else class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div class="space-y-6">
        <v-card>
          <v-card-title class="flex items-center justify-between px-6 py-5">
            <div class="flex items-center gap-3">
              <v-avatar color="red-lighten-5" rounded="lg">
                <v-icon icon="mdi-office-building-marker-outline" color="primary" />
              </v-avatar>
              <div>
                <h2 class="text-base font-bold">Informations du site</h2>
                <p class="mt-1 text-xs font-normal text-[#747985]">Identité et localisation</p>
              </div>
            </div>
            <AppStatusChip :status="site.status" />
          </v-card-title>
          <v-divider />
          <v-card-text class="grid gap-5 px-6 py-6 sm:grid-cols-2">
            <div><p class="text-xs text-[#848484]">Nom</p><p class="mt-1 font-medium">{{ site.name }}</p></div>
            <div><p class="text-xs text-[#848484]">Ville</p><p class="mt-1 font-medium">{{ site.city || 'À compléter' }}</p></div>
            <div class="sm:col-span-2"><p class="text-xs text-[#848484]">Adresse</p><p class="mt-1 font-medium">{{ site.address || 'À compléter' }}</p></div>
            <div class="sm:col-span-2"><p class="text-xs text-[#848484]">Description de l’emplacement</p><p class="mt-1 font-medium">{{ site.locationDescription || '—' }}</p></div>
            <div><p class="text-xs text-[#848484]">Équipe</p><p class="mt-1 font-medium">{{ team?.name ?? (site.teamId ? '…' : 'Aucune équipe affectée') }}</p></div>
            <div><p class="text-xs text-[#848484]">Mission</p><p class="mt-1 font-medium">{{ mission ? `${mission.code} · ${mission.title}` : site.missionId || 'Aucune mission' }}</p></div>
            <div v-if="trackingEnabled"><p class="text-xs text-[#848484]">Zone</p><p class="mt-1 font-medium">{{ zoneName }}</p></div>
          </v-card-text>
          <v-divider />
          <v-card-actions v-if="site.status !== 'inactive'" class="px-6 py-4">
            <v-btn variant="tonal" color="error" prepend-icon="mdi-archive-outline" :loading="archiving" @click="archive">Archiver le site</v-btn>
          </v-card-actions>
        </v-card>

        <v-card>
          <v-card-title class="flex items-center gap-3 px-6 py-5">
            <v-avatar color="red-lighten-5" rounded="lg">
              <v-icon icon="mdi-crosshairs-gps" color="primary" />
            </v-avatar>
            <div>
              <h2 class="text-base font-bold">{{ site.kind === 'SECTION' ? 'Tronçon autorisé' : 'Périmètre autorisé' }}</h2>
              <p class="mt-1 text-xs font-normal text-[#747985]">{{ site.kind === 'SECTION' ? 'Tracé du départ à l’arrivée et largeur admise pour pointer' : 'Zone géographique de présence et de pointage' }}</p>
            </div>
          </v-card-title>
          <v-divider />
          <v-card-text class="px-6 pt-6 pb-0">
            <SitePerimeterMap :points="site.points ?? []" :kind="site.kind" :radius-m="site.radiusM" :empty-text="site.kind === 'SECTION' ? 'Aucun tracé enregistré pour ce tronçon.' : 'Aucun contour enregistré pour ce site.'" />
          </v-card-text>
          <v-card-text class="grid gap-5 px-6 py-6 sm:grid-cols-3">
            <div class="sm:col-span-2">
              <p class="text-xs text-[#848484]">{{ site.kind === 'SECTION' ? 'Tracé' : 'Contour' }} ({{ site.points?.length ?? 0 }} points)</p>
              <ol v-if="site.points?.length" class="mt-1 space-y-1 text-sm font-medium">
                <li v-for="(point, index) in site.points" :key="index">
                  <template v-if="site.kind === 'SECTION' && (index === 0 || index === site.points.length - 1)">{{ index === 0 ? 'Départ' : 'Arrivée' }} : </template>
                  <template v-else>{{ index + 1 }}. </template>{{ point.address || formatCoordinates(point) }}
                </li>
              </ol>
              <p v-else class="mt-1 font-medium">À compléter</p>
            </div>
            <div><p class="text-xs text-[#848484]">{{ site.kind === 'SECTION' ? 'Largeur admise de chaque côté' : 'Tolérance GPS' }}</p><p class="mt-1 font-medium">{{ site.radiusM ? `${site.radiusM} mètres` : 'À compléter' }}</p></div>
          </v-card-text>
          <v-divider />
          <v-card-text class="px-6 py-4">
            <div class="flex items-center gap-3 rounded-xl bg-[#f6f6f7] px-4 py-4">
              <v-icon icon="mdi-map-marker-radius-outline" color="primary" size="28" />
              <div><p class="text-sm font-semibold">Zone de contrôle</p><p class="mt-1 text-xs text-[#747985]">Les contrôles de présence s’appliqueront à l’intérieur du contour, avec la tolérance GPS autour.</p></div>
            </div>
          </v-card-text>
        </v-card>

      </div>

      <div class="space-y-6">
        <SiteGovernanceCard :supervisor="supervisor" :team-lead="teamLead" :has-mission="Boolean(site.missionId)" :has-team="Boolean(site.teamId)" :loading="peopleLoading" />
        <QrCodeCard :site="site" :loading="generatingId === site.id" :printing="printingId === site.id" @print="print" @regenerate="generate" />
      </div>
    </div>
    <SiteScheduleCard v-if="site" :site="site" :team="team" class="mt-6" />
  </div>
</template>
