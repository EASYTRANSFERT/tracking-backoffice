<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'

import AppEmptyState from '@/Components/common/AppEmptyState.vue'
import PageHeader from '@/Components/layout/PageHeader.vue'
import PeriodTable from '@/Components/periods/PeriodTable.vue'
import { usePeriodStore } from '@/stores/period.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { getApiErrorMessage } from '@/utils/api-error'
import { periodStateOptions } from '@/utils/period-format'
import type { ApiPeriodState } from '@/types/period'

/**
 * Gestion de paie : liste de toutes les périodes.
 * Écran seul : le téléchargement Excel au clic sur une ligne sera branché plus tard.
 */
const store = usePeriodStore()
const feedback = useUiFeedbackStore()
const { periods, isLoading } = storeToRefs(store)

const state = ref<ApiPeriodState | null>(null)
const filtered = computed(() => periods.value.filter((period) => !state.value || period.state === state.value))

onMounted(async () => {
  try { await store.loadPeriods(true) }
  catch (error) { feedback.error(getApiErrorMessage(error, 'Impossible de charger les périodes.')) }
})

const download = () => feedback.info('Le téléchargement du fichier Excel sera bientôt disponible.')
</script>

<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <PageHeader>
      <template #title>Gestion de paie</template>
      <template #description>Téléchargez le bilan Excel d’une période pour préparer la paie.</template>
      <template #actions><span /></template>
    </PageHeader>
    <v-progress-linear v-if="isLoading" indeterminate color="primary" class="mb-4" />
    <v-card class="overflow-hidden">
      <div class="flex flex-col gap-4 px-5 py-5 lg:flex-row lg:items-center">
        <div>
          <h2 class="text-lg font-bold text-[#252830]">Périodes</h2>
          <p class="mt-1 text-xs text-[#747985]">Cliquez sur une période pour télécharger son fichier Excel.</p>
        </div>
        <v-spacer />
        <v-select v-model="state" :items="periodStateOptions" placeholder="Tous les états" density="compact" hide-details clearable class="lg:max-w-[240px]" />
      </div>
      <v-divider />
      <PeriodTable v-if="filtered.length" :periods="filtered" :reset-on="[state]" open-icon="mdi-microsoft-excel" @view="download" />
      <AppEmptyState v-else-if="!isLoading" icon="mdi-cash-multiple" title="Aucune période" description="Les périodes créées depuis la page Périodes apparaîtront ici." />
    </v-card>
  </div>
</template>
