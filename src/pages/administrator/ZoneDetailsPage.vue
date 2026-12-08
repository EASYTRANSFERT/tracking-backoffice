<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import PageHeader from '@/Components/layout/PageHeader.vue'
import ZoneSitesCard from '@/Components/zones/ZoneSitesCard.vue'
import { zoneService } from '@/Services/zone.service'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useZoneStore } from '@/stores/zone.store'
import { getApiErrorMessage } from '@/utils/api-error'
import { formatLongDateTime } from '@/utils/date-format'
import { fullName } from '@/utils/people'
import type { SiteResponse } from '@/types/site'
import type { ZoneResponse } from '@/types/zone'

const route = useRoute()
const router = useRouter()
const zoneStore = useZoneStore()
const administratorStore = useAdministratorStore()

const zoneId = computed(() => route.params.zoneId as string)
const fetched = ref<ZoneResponse>()
const zone = computed(() => zoneStore.findZone(zoneId.value) ?? (fetched.value?.id === zoneId.value ? fetched.value : undefined))
const loading = ref(true)
const loadError = ref<string | null>(null)

// La zone vient de la liste déjà chargée, sinon de GET /zones/{id} (une zone archivée reste consultable).
watch(zoneId, async (id) => {
  loading.value = true
  loadError.value = null
  try {
    if (!zoneStore.findZone(id)) fetched.value = await zoneService.findOne(id)
    administratorStore.ensureUsers(zone.value?.generalSupervisorUserIds ?? []).catch(() => undefined)
  } catch (error) {
    loadError.value = getApiErrorMessage(error, 'Impossible de charger cette zone.')
  } finally {
    loading.value = false
  }
}, { immediate: true })

// Noms des missions et des équipes de ses sites.
administratorStore.loadMissions().catch(() => undefined)
administratorStore.loadTeamOptions().catch(() => undefined)
const missionName = (missionId?: string | null) => {
  if (!missionId) return 'Aucune mission'
  const mission = administratorStore.getMissionById(missionId)
  return mission ? `${mission.code} · ${mission.title}` : '—'
}
const teamName = (teamId?: string) => (teamId ? administratorStore.teamOptions.find((team) => team.id === teamId)?.name ?? administratorStore.getTeamById(teamId)?.name ?? '—' : 'Aucune équipe')
const supervisorName = (userId: string) => {
  const user = zoneStore.generalSupervisors.find((item) => item.id === userId) ?? administratorStore.findUser(userId)
  return user ? fullName(user) : 'Compte indisponible'
}

const viewSite = (site: SiteResponse) => router.push({ name: 'admin-site-details', params: { siteId: site.id } })
</script>

<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <PageHeader>
      <template #title>{{ zone?.name ?? 'Zone' }}</template>
      <template #description>{{ zone?.description || 'Sites et superviseurs généraux de la zone.' }}</template>
      <template #actions><v-btn variant="text" prepend-icon="mdi-arrow-left" :to="{ name: 'admin-zones' }">Retour</v-btn></template>
    </PageHeader>

    <v-progress-linear v-if="loading" indeterminate color="primary" />
    <v-alert v-else-if="!zone" type="error" variant="tonal" title="Zone introuvable" :text="loadError ?? undefined" />
    <div v-else class="space-y-6">
      <v-card>
        <v-card-text class="grid gap-5 px-6 py-6 sm:grid-cols-3">
          <div>
            <p class="text-xs text-[#848484]">Statut</p>
            <v-chip class="mt-1" :color="zone.status === 'ACTIVE' ? 'success' : 'secondary'" size="small" variant="tonal" :prepend-icon="zone.status === 'ACTIVE' ? 'mdi-check-circle' : 'mdi-archive-outline'">
              {{ zone.status === 'ACTIVE' ? 'Active' : 'Archivée' }}
            </v-chip>
          </div>
          <div>
            <p class="text-xs text-[#848484]">Superviseurs généraux</p>
            <div v-if="zone.generalSupervisorUserIds.length" class="mt-1 flex flex-wrap gap-1">
              <v-chip v-for="id in zone.generalSupervisorUserIds" :key="id" size="small" variant="tonal" prepend-icon="mdi-account-tie-outline">{{ supervisorName(id) }}</v-chip>
            </div>
            <p v-else class="mt-1 font-medium">Aucun</p>
          </div>
          <div><p class="text-xs text-[#848484]">Dernière mise à jour</p><p class="mt-1 font-medium">{{ formatLongDateTime(zone.archivedAt ?? zone.updatedAt) }}</p></div>
        </v-card-text>
      </v-card>

      <ZoneSitesCard :zone-id="zone.id" :mission-name="missionName" :team-name="teamName" @view="viewSite" />
    </div>
  </div>
</template>
