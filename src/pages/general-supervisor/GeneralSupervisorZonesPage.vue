<script setup lang="ts">
import { onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'

import AppDataTable, { type AppDataTableColumn } from '@/Components/common/AppDataTable.vue'
import PageHeader from '@/Components/layout/PageHeader.vue'
import NoZoneAlert from '@/Components/zones/NoZoneAlert.vue'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { useZoneStore } from '@/stores/zone.store'
import { getApiErrorMessage } from '@/utils/api-error'
import type { ZoneResponse } from '@/types/zone'

/** Zones du superviseur général (GET /zones les borne aux siennes) ; une zone archivée ne lui montre plus rien. */
const router = useRouter()
const store = useZoneStore()
const feedback = useUiFeedbackStore()
const { activeZones, isLoading, hasLoaded } = storeToRefs(store)

const columns: AppDataTableColumn[] = [
  { key: 'name', title: 'Zone' },
  { key: 'commune', title: 'Commune', cellClass: 'text-sm text-[#535865]' },
]
onMounted(() => store.loadZones(true).catch((error) => feedback.error(getApiErrorMessage(error, 'Impossible de charger vos zones.'))))
const view = (zone: ZoneResponse) => router.push({ name: 'general-supervisor-zone-details', params: { zoneId: zone.id } })
</script>

<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <PageHeader>
      <template #title>Zones</template>
      <template #description>Communes qui vous sont confiées : cliquez sur une zone pour voir sa carte et ses sites.</template>
      <template #actions><span /></template>
    </PageHeader>
    <NoZoneAlert v-if="hasLoaded && !activeZones.length" />
    <AppDataTable
      :items="activeZones"
      :columns="columns"
      :loading="isLoading"
      :search-text="(zone) => [zone.name, zone.commune?.displayName]"
      search-placeholder="Rechercher une zone"
      title="Mes zones"
      label="zones"
      clickable
      empty-icon="mdi-map-legend"
      empty-title="Aucune zone"
      empty-description="Aucune zone active ne vous est attribuée."
      @click:row="view"
    >
      <template #cell-name="{ item: zone }">
        <div class="flex min-h-14 items-center gap-3">
          <v-avatar color="red-lighten-5" rounded="lg"><v-icon icon="mdi-map-legend" color="primary" /></v-avatar>
          <p class="font-semibold text-[#292d38]">{{ zone.name }}</p>
        </div>
      </template>
      <template #cell-commune="{ item: zone }">
        <span v-if="zone.commune">{{ zone.commune.displayName }}</span>
        <v-chip v-else size="small" variant="tonal" color="warning" prepend-icon="mdi-map-marker-question-outline">Non cartographiée</v-chip>
      </template>
    </AppDataTable>
  </div>
</template>
