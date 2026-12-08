<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'

import AppDataTable, { type AppDataTableColumn } from '@/Components/common/AppDataTable.vue'
import PageHeader from '@/Components/layout/PageHeader.vue'
import ZoneFormDialog from '@/Components/zones/ZoneFormDialog.vue'
import { useCreateQuery } from '@/composables/useCreateQuery'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { useZoneStore, type ZoneInput } from '@/stores/zone.store'
import { getApiErrorMessage } from '@/utils/api-error'
import { formatLongDateTime } from '@/utils/date-format'
import { fullName } from '@/utils/people'
import { zoneErrorMessage } from '@/utils/zone-error'
import type { ApiZoneStatus, ZoneResponse } from '@/types/zone'

const router = useRouter()
const store = useZoneStore()
const administratorStore = useAdministratorStore()
const feedback = useUiFeedbackStore()
const { zones, isLoading, isSaving, generalSupervisors, isSupervisorsLoading } = storeToRefs(store)

const status = ref<ApiZoneStatus | 'all'>('ACTIVE')
const statusItems = [{ title: 'Zones actives', value: 'ACTIVE' }, { title: 'Zones archivées', value: 'ARCHIVED' }, { title: 'Toutes les zones', value: 'all' }]
const filtered = computed(() => zones.value.filter((zone) => status.value === 'all' || zone.status === status.value))
const missionCount = (zoneId: string) => administratorStore.missions.filter((mission) => mission.zoneId === zoneId).length

const columns: AppDataTableColumn[] = [
  { key: 'name', title: 'Zone' },
  { key: 'commune', title: 'Commune', cellClass: 'text-sm text-[#535865]' },
  { key: 'supervisors', title: 'Superviseurs généraux' },
  { key: 'missions', title: 'Missions', class: 'w-24', cellClass: 'text-sm text-[#535865]' },
  { key: 'status', title: 'Statut', class: 'w-32' },
  { key: 'updatedAt', title: 'Dernière mise à jour', cellClass: 'whitespace-nowrap text-sm text-[#535865]' },
  { key: 'actions', title: 'Actions', class: 'w-16', srOnly: true },
]

/** Nom d'un superviseur général : un compte désigné puis désactivé n'est plus dans la liste des actifs. */
function supervisorName(userId: string) {
  const user = generalSupervisors.value.find((item) => item.id === userId) ?? administratorStore.findUser(userId)
  return user ? fullName(user) : 'Compte indisponible'
}

onMounted(async () => {
  store.loadGeneralSupervisors(true).catch((error) => feedback.error(getApiErrorMessage(error, 'Impossible de charger les superviseurs généraux.')))
  administratorStore.loadMissions().catch(() => undefined)
  try {
    await store.loadZones(true)
    administratorStore.ensureUsers(zones.value.flatMap((zone) => zone.generalSupervisorUserIds)).catch(() => undefined)
  } catch (error) { feedback.error(getApiErrorMessage(error, 'Impossible de charger les zones.')) }
})

const dialog = ref(false)
const editing = ref<ZoneResponse | null>(null)
const formError = ref<string | null>(null)
function open(zone?: ZoneResponse) {
  editing.value = zone ?? null
  formError.value = null
  dialog.value = true
}
useCreateQuery(() => open())

async function save(input: ZoneInput) {
  formError.value = null
  try {
    if (editing.value) await store.updateZone(editing.value.id, input)
    else await store.createZone(input)
    feedback.success(editing.value ? 'Zone enregistrée.' : 'Zone créée.')
    dialog.value = false
  } catch (error) {
    formError.value = zoneErrorMessage(error, 'Impossible d’enregistrer la zone.')
  }
}

async function archive(zone: ZoneResponse) {
  const count = missionCount(zone.id)
  const confirmed = await feedback.askConfirmation({
    title: 'Archiver cette zone ?',
    message: `« ${zone.name} » ne pourra plus être modifiée ni recevoir de mission, et ses superviseurs généraux ne verront plus rien de ${count > 1 ? `ses ${count} missions` : count === 1 ? 'sa mission' : 'cette zone'}. L’archivage est définitif.`,
    confirmText: 'Archiver',
    color: 'error',
  })
  if (!confirmed) return
  try {
    await store.archiveZone(zone.id)
    feedback.success('Zone archivée.')
  } catch (error) { feedback.error(zoneErrorMessage(error, 'Impossible d’archiver la zone.')) }
}
</script>

<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <PageHeader>
      <template #title>Zones</template>
      <template #description>Regroupez les missions par zone et désignez les superviseurs généraux qui les suivent.</template>
      <template #actions><v-btn color="primary" prepend-icon="mdi-plus" size="large" @click="open()">Nouvelle zone</v-btn></template>
    </PageHeader>

    <AppDataTable
      :items="filtered"
      :columns="columns"
      :loading="isLoading"
      :reset-on="[status]"
      :search-text="(zone) => [zone.name, zone.description, zone.commune?.displayName, ...zone.generalSupervisorUserIds.map(supervisorName)]"
      search-placeholder="Rechercher une zone"
      title="Zones de missions"
      subtitle="Une zone archivée ne montre plus rien à ses superviseurs généraux."
      label="zones"
      table-class="min-w-[1040px]"
      empty-icon="mdi-map-legend"
      clickable
      empty-title="Aucune zone"
      :empty-description="status === 'ARCHIVED' ? 'Aucune zone archivée.' : 'Créez une zone pour y rattacher des missions et désigner ses superviseurs généraux.'"
      @click:row="router.push({ name: 'admin-zone-details', params: { zoneId: $event.id } })"
    >
      <template #filters>
        <v-select v-model="status" :items="statusItems" density="compact" hide-details class="sm:max-w-[220px]" />
      </template>
      <template #cell-name="{ item: zone }">
        <div class="flex min-h-16 items-center gap-3">
          <v-avatar color="red-lighten-5" rounded="lg"><v-icon icon="mdi-map-legend" color="primary" /></v-avatar>
          <div>
            <p class="font-semibold text-[#292d38]">{{ zone.name }}</p>
            <p class="line-clamp-1 max-w-[320px] text-xs text-[#848484]">{{ zone.description || 'Aucune description' }}</p>
          </div>
        </div>
      </template>
      <template #cell-commune="{ item: zone }">
        <span v-if="zone.commune">{{ zone.commune.displayName }}</span>
        <v-chip v-else size="small" variant="tonal" color="warning" prepend-icon="mdi-map-marker-question-outline">Non cartographiée</v-chip>
      </template>
      <template #cell-supervisors="{ item: zone }">
        <div v-if="zone.generalSupervisorUserIds.length" class="flex flex-wrap gap-1 py-2">
          <v-chip v-for="id in zone.generalSupervisorUserIds" :key="id" size="small" variant="tonal" prepend-icon="mdi-account-tie-outline">{{ supervisorName(id) }}</v-chip>
        </div>
        <span v-else class="text-sm text-[#848484]">Aucun</span>
      </template>
      <template #cell-missions="{ item: zone }">{{ missionCount(zone.id) }}</template>
      <template #cell-status="{ item: zone }">
        <v-chip :color="zone.status === 'ACTIVE' ? 'success' : 'secondary'" size="small" variant="tonal" :prepend-icon="zone.status === 'ACTIVE' ? 'mdi-check-circle' : 'mdi-archive-outline'">
          {{ zone.status === 'ACTIVE' ? 'Active' : 'Archivée' }}
        </v-chip>
      </template>
      <template #cell-updatedAt="{ item: zone }">{{ formatLongDateTime(zone.archivedAt ?? zone.updatedAt) }}</template>
      <template #cell-actions="{ item: zone }">
        <v-menu v-if="zone.status === 'ACTIVE'" location="bottom end">
          <template #activator="{ props: menuProps }"><v-btn v-bind="menuProps" icon="mdi-dots-vertical" variant="text" size="small" :aria-label="`Actions sur ${zone.name}`" @click.stop /></template>
          <v-list density="compact" min-width="180">
            <v-list-item prepend-icon="mdi-eye-outline" title="Voir les sites" :to="{ name: 'admin-zone-details', params: { zoneId: zone.id } }" />
            <v-list-item prepend-icon="mdi-pencil-outline" title="Modifier" @click="open(zone)" />
            <v-list-item prepend-icon="mdi-archive-outline" title="Archiver" base-color="error" @click="archive(zone)" />
          </v-list>
        </v-menu>
      </template>
    </AppDataTable>

    <ZoneFormDialog
      v-model="dialog"
      :zone="editing"
      :general-supervisors="generalSupervisors"
      :supervisor-name="supervisorName"
      :supervisors-loading="isSupervisorsLoading"
      :loading="isSaving"
      :error-message="formError"
      @submit="save"
    />
  </div>
</template>
