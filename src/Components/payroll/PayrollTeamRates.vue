<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'

import AppDataTable, { type AppDataTableColumn } from '@/Components/common/AppDataTable.vue'
import { usePayrollStore } from '@/stores/payroll.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { formatFcfa, parseDailyRate, payrollErrorMessage, type TeamRateRow } from '@/utils/payroll'

/** Taux journalier (FCFA) de chaque équipe : colonne « C.U » de la fiche de paie. */
const store = usePayrollStore()
const feedback = useUiFeedbackStore()
const { teamRates, isLoadingRates, missingRates } = storeToRefs(store)
const loadError = ref<string | null>(null)

async function load() {
  loadError.value = null
  try { await store.loadTeamRates() }
  catch (error) { loadError.value = payrollErrorMessage(error, 'Impossible de charger les taux journaliers.') }
}
onMounted(load)

const columns: AppDataTableColumn[] = [
  { key: 'teamName', title: 'Équipe' },
  { key: 'dailyRate', title: 'Taux journalier', class: 'w-72' },
  { key: 'updatedAt', title: 'Modifié le', class: 'w-40', cellClass: 'text-sm text-[#535865] whitespace-nowrap' },
]
const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' })

// Édition en ligne d'un seul taux à la fois.
const editingId = ref<string | null>(null)
const draft = ref('')
const saving = ref(false)
const draftValid = computed(() => parseDailyRate(draft.value) !== null)
const rateRule = (value: string) => parseDailyRate(value) !== null || 'Montant entier en FCFA, 10 000 000 au plus'

function edit(row: TeamRateRow) {
  editingId.value = row.teamId
  draft.value = row.dailyRate === null ? '' : String(row.dailyRate)
}

async function save(row: TeamRateRow) {
  const dailyRate = parseDailyRate(draft.value)
  if (dailyRate === null || saving.value) return
  saving.value = true
  try {
    await store.setTeamRate(row.teamId, dailyRate)
    feedback.success(`Taux de ${row.teamName} fixé à ${formatFcfa(dailyRate)} par jour.`)
    editingId.value = null
  } catch (error) {
    feedback.error(payrollErrorMessage(error, 'Impossible d’enregistrer le taux.'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <v-alert v-if="loadError" type="error" variant="tonal" :text="loadError">
      <template #append><v-btn variant="text" @click="load">Réessayer</v-btn></template>
    </v-alert>
    <v-alert v-else-if="missingRates.length" type="warning" variant="tonal" density="compact" icon="mdi-alert-outline">
      {{ missingRates.length === 1 ? 'Une équipe n’a pas de taux' : `${missingRates.length} équipes n’ont pas de taux` }} : leur colonne C.U restera vide sur la fiche de paie.
    </v-alert>

    <AppDataTable
      :items="teamRates"
      :columns="columns"
      item-key="teamId"
      :loading="isLoadingRates"
      title="Taux journaliers"
      subtitle="Montant d’une journée travaillée, en FCFA, repris dans la colonne C.U de la fiche de paie."
      label="équipes"
      :search-text="(row: TeamRateRow) => [row.teamName]"
      search-placeholder="Rechercher une équipe"
      :row-class="(row: TeamRateRow) => row.dailyRate === null ? 'bg-[#FFF8E6]' : undefined"
      empty-icon="mdi-account-multiple-outline"
      empty-title="Aucune équipe"
      empty-description="Créez d’abord les équipes de l’entreprise."
    >
      <template #cell-teamName="{ item: row }">
        <span class="font-semibold text-[#292d38]">{{ row.teamName }}</span>
        <v-chip v-if="row.dailyRate === null" size="x-small" color="warning" variant="tonal" class="ml-2" prepend-icon="mdi-alert-outline">Sans taux</v-chip>
      </template>
      <template #cell-dailyRate="{ item: row }">
        <form v-if="editingId === row.teamId" class="flex items-center gap-2 py-2" @submit.prevent="save(row)">
          <v-text-field v-model="draft" density="compact" inputmode="numeric" suffix="FCFA" :rules="[rateRule]" hide-details="auto" autofocus class="max-w-44" aria-label="Taux journalier en FCFA" @keydown.esc="editingId = null" />
          <v-btn type="submit" icon="mdi-check" size="small" color="primary" variant="flat" :loading="saving" :disabled="!draftValid" aria-label="Enregistrer le taux" />
          <v-btn icon="mdi-close" size="small" variant="text" aria-label="Annuler" @click="editingId = null" />
        </form>
        <div v-else class="flex items-center gap-2">
          <span v-if="row.dailyRate !== null" class="font-medium tabular-nums">{{ formatFcfa(row.dailyRate) }}</span>
          <span v-else class="text-sm text-[#B26A00]">Non fixé</span>
          <v-btn size="small" variant="text" color="primary" :prepend-icon="row.dailyRate === null ? 'mdi-plus' : 'mdi-pencil-outline'" @click="edit(row)">{{ row.dailyRate === null ? 'Fixer' : 'Modifier' }}</v-btn>
        </div>
      </template>
      <template #cell-updatedAt="{ item: row }">{{ row.updatedAt ? dateFormat.format(new Date(row.updatedAt)) : '—' }}</template>
    </AppDataTable>
  </div>
</template>
