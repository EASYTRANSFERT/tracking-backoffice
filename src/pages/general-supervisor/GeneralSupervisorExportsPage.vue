<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'

import PageHeader from '@/Components/layout/PageHeader.vue'
import { addDays, startOfWeek } from '@/Components/sites/site-schedule'
import NoZoneAlert from '@/Components/zones/NoZoneAlert.vue'
import { useGeneralSupervisorScope } from '@/composables/useGeneralSupervisorScope'
import { useExportStore } from '@/stores/export.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { getApiErrorMessage } from '@/utils/api-error'
import type { ExportFormat } from '@/types/export'

/** Export du planning d'un site de ses zones (POST /exports/assignments), au format Excel ou PDF. */
const feedback = useUiFeedbackStore()
const exportStore = useExportStore()
const { isExporting } = storeToRefs(exportStore)
const { sites, isLoading, hasNoZone, missionName } = useGeneralSupervisorScope()

const siteId = ref<string | null>(null)
const from = ref(startOfWeek())
const to = ref(addDays(startOfWeek(), 6))
const format = ref<ExportFormat>('XLSX')
const formats = [{ title: 'Excel (.xlsx)', value: 'XLSX' }, { title: 'PDF', value: 'PDF' }]
const siteItems = computed(() => sites.value.map((site) => ({ title: site.name, subtitle: missionName(site.missionId), value: site.id })))
const periodError = computed(() => from.value && to.value && from.value > to.value ? 'La première journée doit précéder la dernière.' : '')
const canExport = computed(() => Boolean(siteId.value && from.value && to.value && !periodError.value))

async function submit() {
  if (!canExport.value) return
  try {
    await exportStore.exportAssignments({
      format: format.value,
      siteId: siteId.value!,
      status: 'PLANNED',
      from: new Date(`${from.value}T00:00:00`).toISOString(),
      to: new Date(`${addDays(to.value, 1)}T00:00:00`).toISOString(),
    })
    feedback.success('Export prêt : le téléchargement a commencé.')
  } catch (error) { feedback.error(getApiErrorMessage(error, 'Impossible d’exporter le planning.')) }
}
</script>

<template>
  <div class="mx-auto w-full max-w-[900px]">
    <PageHeader>
      <template #title>Exports</template>
      <template #description>Téléchargez le planning d’un site de vos zones.</template>
      <template #actions><span /></template>
    </PageHeader>
    <NoZoneAlert v-if="hasNoZone" />
    <v-card>
      <v-card-title class="flex items-center gap-3 px-6 py-5">
        <v-avatar color="red-lighten-5" rounded="lg"><v-icon icon="mdi-download-outline" color="primary" /></v-avatar>
        <div><h2 class="text-base font-bold">Planning d’un site</h2><p class="mt-1 text-xs font-normal text-[#747985]">Créneaux planifiés, journées de début et de fin incluses. Le fichier est produit en arrière-plan.</p></div>
      </v-card-title>
      <v-divider />
      <v-form @submit.prevent="submit">
        <v-card-text class="grid gap-x-5 gap-y-2 px-6 py-6 md:grid-cols-2">
          <v-autocomplete v-model="siteId" :items="siteItems" :loading="isLoading" label="Site*" prepend-inner-icon="mdi-map-marker-outline" no-data-text="Aucun site dans vos zones." class="md:col-span-2" />
          <v-text-field v-model="from" type="date" label="Du*" :error-messages="periodError" />
          <v-text-field v-model="to" type="date" label="Au*" />
          <v-select v-model="format" :items="formats" label="Format" />
        </v-card-text>
        <v-card-actions class="justify-end px-6 pb-6">
          <v-btn type="submit" color="primary" variant="flat" size="large" prepend-icon="mdi-download-outline" :disabled="!canExport" :loading="isExporting">Exporter</v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </div>
</template>
