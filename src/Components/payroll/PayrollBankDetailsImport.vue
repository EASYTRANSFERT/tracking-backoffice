<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { usePayrollStore } from '@/stores/payroll.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { BANK_DETAILS_IMPORT_TEMPLATE, bankDetailsReasonLabel, payrollErrorMessage } from '@/utils/payroll'
import type { BankDetailsImportReport } from '@/types/payroll'

/** Import des numéros de compte et banques : vérification (dryRun) puis « Appliquer ». Tout ou rien. */
const store = usePayrollStore()
const feedback = useUiFeedbackStore()

const fileInput = ref<File | File[] | null>(null)
// Selon la version de Vuetify, le champ renvoie un fichier ou une liste.
const file = computed(() => (Array.isArray(fileInput.value) ? fileInput.value[0] : fileInput.value) ?? null)
const report = ref<BankDetailsImportReport | null>(null)
const checking = ref(false)
const applying = ref(false)
// Un autre fichier invalide le rapport précédent.
watch(file, () => { report.value = null })

/** « Appliquer » n'est proposé qu'après une vérification sans ligne refusée. */
const canApply = computed(() => Boolean(file.value && report.value && !report.value.applied && !report.value.rejected.length && report.value.matched > 0))

const stats = computed(() => report.value ? [
  { label: 'Lignes lues', value: report.value.read, color: 'text-[#252830]' },
  { label: report.value.applied ? 'Employés modifiés' : 'Employés à modifier', value: report.value.matched, color: 'text-[#1E7D4F]' },
  { label: 'Déjà à jour', value: report.value.unchanged, color: 'text-[#535865]' },
  { label: 'Lignes refusées', value: report.value.rejected.length, color: report.value.rejected.length ? 'text-[#D80F16]' : 'text-[#535865]' },
] : [])

async function check() {
  if (!file.value) return
  checking.value = true
  try { report.value = await store.importBankDetails(file.value, true) }
  catch (error) { feedback.error(payrollErrorMessage(error, 'Impossible de vérifier ce fichier.')) }
  finally { checking.value = false }
}

async function apply() {
  if (!file.value || !canApply.value) return
  applying.value = true
  try {
    report.value = await store.importBankDetails(file.value, false)
    if (report.value.applied) feedback.success(`Coordonnées bancaires de ${report.value.matched} employé${report.value.matched > 1 ? 's' : ''} mises à jour.`)
    else feedback.error('Le fichier a été refusé : aucune coordonnée bancaire n’a été modifiée.')
  } catch (error) {
    feedback.error(payrollErrorMessage(error, 'Impossible d’appliquer l’import.'))
  } finally {
    applying.value = false
  }
}

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([`﻿${BANK_DETAILS_IMPORT_TEMPLATE}`], { type: 'text/csv;charset=utf-8' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: 'modele-import-comptes.csv' })
  link.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="grid gap-6 lg:grid-cols-[1fr_340px]">
    <div class="space-y-6">
      <v-card>
        <v-card-title class="px-6 py-5">Fichier des comptes</v-card-title>
        <v-divider />
        <v-card-text class="px-6 py-7">
          <div class="rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 px-6 py-10 text-center">
            <v-icon icon="mdi-file-table-outline" color="primary" size="48" />
            <h3 class="mt-4 font-bold text-[#292d38]">Déposez un fichier Excel (.xlsx) ou CSV</h3>
            <p class="mx-auto mt-2 max-w-md text-sm text-[#747985]">Quatre colonnes : téléphone, matricule, numéro de compte, banque (nom ou sigle). Chaque ligne est rattachée à l’employé qui porte ce numéro.</p>
            <v-file-input v-model="fileInput" class="mx-auto mt-6 max-w-lg" accept=".xlsx,.csv" label="Choisir un fichier" prepend-icon="" prepend-inner-icon="mdi-paperclip" :disabled="checking || applying" hide-details />
          </div>
        </v-card-text>
        <v-divider />
        <v-card-actions class="flex-wrap justify-end gap-2 px-6 py-4">
          <v-btn variant="outlined" color="primary" prepend-icon="mdi-file-search-outline" :disabled="!file || applying" :loading="checking" @click="check">Vérifier le fichier</v-btn>
          <v-btn color="primary" variant="flat" prepend-icon="mdi-check-all" :disabled="!canApply" :loading="applying" @click="apply">Appliquer</v-btn>
        </v-card-actions>
      </v-card>

      <v-card v-if="report">
        <v-card-title class="flex items-center justify-between gap-3 px-6 py-5">
          <span>{{ report.applied ? 'Import appliqué' : 'Résultat de la vérification' }}</span>
          <v-chip v-if="report.applied" color="success" variant="tonal" prepend-icon="mdi-check-circle-outline">Enregistré</v-chip>
          <v-chip v-else-if="report.rejected.length" color="error" variant="tonal" prepend-icon="mdi-close-circle-outline">À corriger</v-chip>
          <v-chip v-else-if="report.matched" color="primary" variant="tonal" prepend-icon="mdi-file-check-outline">Prêt à appliquer</v-chip>
        </v-card-title>
        <v-divider />
        <v-card-text class="space-y-6 px-6 py-6">
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div v-for="stat in stats" :key="stat.label" class="rounded-lg border border-[#eceef2] px-4 py-3">
              <p class="text-xs text-[#848484]">{{ stat.label }}</p>
              <p class="mt-1 text-2xl font-bold tabular-nums" :class="stat.color">{{ stat.value }}</p>
            </div>
          </div>

          <v-alert v-if="report.rejected.length" type="error" variant="tonal" density="compact" text="Rien n’est modifié tant qu’une ligne est refusée. Corrigez le fichier puis vérifiez-le à nouveau." />
          <v-alert v-else-if="!report.applied && report.read > 0 && report.matched === 0" type="info" variant="tonal" density="compact" text="Toutes les coordonnées du fichier sont déjà à jour." />

          <div v-if="report.rejected.length" class="overflow-x-auto">
            <h3 class="mb-2 text-sm font-bold text-[#292d38]">Lignes refusées</h3>
            <v-table density="compact">
              <thead><tr><th>Ligne</th><th>Téléphone</th><th>Matricule</th><th>N° de compte</th><th>Banque</th><th>Motif</th></tr></thead>
              <tbody>
                <tr v-for="row in report.rejected" :key="`${row.rowNumber}-${row.reason}`">
                  <td class="tabular-nums">{{ row.rowNumber }}</td>
                  <td class="tabular-nums">{{ row.phone || '—' }}</td>
                  <td>{{ row.matricule || '—' }}</td>
                  <td class="max-w-[200px] truncate" :title="row.accountNumber">{{ row.accountNumber || '—' }}</td>
                  <td>{{ row.bank || '—' }}</td>
                  <td class="text-[#B00C12]">{{ bankDetailsReasonLabel(row.reason) }}</td>
                </tr>
              </tbody>
            </v-table>
          </div>
        </v-card-text>
      </v-card>
    </div>

    <v-card class="h-fit">
      <v-card-title class="px-5 py-5">Avant de commencer</v-card-title>
      <v-divider />
      <v-list lines="three" class="py-2">
        <v-list-item prepend-icon="mdi-download-outline" title="Télécharger le modèle" subtitle="Fichier CSV avec les colonnes téléphone, matricule, numéro de compte, banque." @click="downloadTemplate" />
        <v-list-item prepend-icon="mdi-phone-check-outline" title="Le téléphone fait foi" subtitle="Le matricule, s’il est écrit, doit être celui de l’employé. La banque se désigne par son nom ou son sigle." />
        <v-list-item prepend-icon="mdi-shield-check-outline" title="Tout ou rien" subtitle="Vérifiez d’abord le fichier : « Appliquer » enregistre tout, ou rien si une ligne est fautive." />
      </v-list>
    </v-card>
  </div>
</template>
