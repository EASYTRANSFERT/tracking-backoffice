<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'

import AppDataTable, { type AppDataTableColumn } from '@/Components/common/AppDataTable.vue'
import PeriodStateChip from '@/Components/periods/PeriodStateChip.vue'
import { useAdministratorStore } from '@/stores/administrator.store'
import { usePayrollStore } from '@/stores/payroll.store'
import { usePeriodStore } from '@/stores/period.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { getApiErrorMessage } from '@/utils/api-error'
import { formatPeriodRange } from '@/utils/period-format'
import { formatFcfa, payrollErrorMessage } from '@/utils/payroll'
import type { PeriodResponse } from '@/types/period'

/** Une fiche de paie (xlsx) par période d'équipe ; provisoire tant que la période n'est pas close. */
const emit = defineEmits<{ 'open-rates': [] }>()
const periodStore = usePeriodStore()
const administratorStore = useAdministratorStore()
const payroll = usePayrollStore()
const feedback = useUiFeedbackStore()
const { periods, isLoading } = storeToRefs(periodStore)
const loadError = ref<string | null>(null)

async function load() {
  loadError.value = null
  try {
    await Promise.all([periodStore.loadPeriods(true), administratorStore.loadTeamOptions()])
  } catch (error) {
    loadError.value = getApiErrorMessage(error, 'Impossible de charger les périodes.')
  }
  // Taux des équipes : pour signaler, avant le téléchargement, une colonne C.U qui serait vide.
  payroll.loadTeamRates().catch(() => undefined)
}
onMounted(load)

const sortedPeriods = computed(() => [...periods.value].sort((left, right) => right.from.localeCompare(left.from)))
const teamName = (teamId?: string) => administratorStore.findTeam(teamId)?.name ?? '—'
const rateOf = (teamId?: string) => payroll.teamRates.find((row) => row.teamId === teamId)?.dailyRate ?? null
const ratesKnown = computed(() => payroll.teamRates.length > 0)

const columns: AppDataTableColumn[] = [
  { key: 'team', title: 'Équipe' },
  { key: 'range', title: 'Période', cellClass: 'text-sm text-[#535865] whitespace-nowrap' },
  { key: 'state', title: 'État', class: 'w-52' },
  { key: 'rate', title: 'Taux journalier', class: 'w-44' },
  { key: 'download', title: 'Fiche de paie', class: 'w-64', srOnly: true },
]

const downloadingId = ref<string>()
async function download(period: PeriodResponse) {
  downloadingId.value = period.id
  try {
    await payroll.downloadSheet(period.id)
    if (period.state !== 'CLOSED') feedback.info('Fiche provisoire : les chiffres peuvent encore changer jusqu’à la clôture de la période.')
  } catch (error) {
    feedback.error(payrollErrorMessage(error, 'Impossible de télécharger la fiche de paie.'))
  } finally {
    downloadingId.value = undefined
  }
}
</script>

<template>
  <div class="space-y-4">
    <v-alert type="info" variant="tonal" density="compact" icon="mdi-lightbulb-on-outline">
      Fixez le taux journalier de l’équipe avant de télécharger sa fiche : sans taux, la colonne C.U (et donc le montant à payer) reste vide.
      <template #append><v-btn variant="text" size="small" color="primary" @click="emit('open-rates')">Taux journaliers</v-btn></template>
    </v-alert>
    <v-alert v-if="loadError" type="error" variant="tonal" :text="loadError">
      <template #append><v-btn variant="text" @click="load">Réessayer</v-btn></template>
    </v-alert>

    <AppDataTable
      :items="sortedPeriods"
      :columns="columns"
      :loading="isLoading"
      title="Fiches de paie"
      subtitle="Une fiche par période d’équipe, au modèle « Fiche de paie des journaliers »."
      label="périodes"
      :search-text="(period: PeriodResponse) => [teamName(period.teamId)]"
      search-placeholder="Rechercher une équipe"
      empty-icon="mdi-calendar-range"
      empty-title="Aucune période"
      empty-description="Créez les périodes des équipes depuis le menu Périodes."
    >
      <template #cell-team="{ item: period }"><span class="font-semibold text-[#292d38]">{{ teamName(period.teamId) }}</span></template>
      <template #cell-range="{ item: period }">{{ formatPeriodRange(period) }}</template>
      <template #cell-state="{ item: period }">
        <div class="flex flex-wrap items-center gap-2">
          <PeriodStateChip :state="period.state" />
          <v-chip v-if="period.state !== 'CLOSED'" size="x-small" color="warning" variant="flat" title="Chiffres provisoires tant que la période n’est pas close">provisoire</v-chip>
        </div>
      </template>
      <template #cell-rate="{ item: period }">
        <span v-if="rateOf(period.teamId) !== null" class="tabular-nums">{{ formatFcfa(rateOf(period.teamId)!) }}</span>
        <span v-else-if="ratesKnown" class="flex items-center gap-1 text-sm text-[#B26A00]"><v-icon icon="mdi-alert-outline" size="16" />Non fixé</span>
        <span v-else class="text-sm text-[#848484]">—</span>
      </template>
      <template #cell-download="{ item: period }">
        <v-btn size="small" variant="tonal" color="primary" prepend-icon="mdi-file-excel-outline" :loading="downloadingId === period.id" @click.stop="download(period)">Télécharger la fiche de paie</v-btn>
      </template>
    </AppDataTable>
  </div>
</template>
