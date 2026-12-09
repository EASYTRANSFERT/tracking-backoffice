<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'

import AppDataTable, { type AppDataTableColumn } from '@/Components/common/AppDataTable.vue'
import BankFormDialog from '@/Components/banks/BankFormDialog.vue'
import PageHeader from '@/Components/layout/PageHeader.vue'
import { useBankStore } from '@/stores/bank.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { getApiErrorMessage } from '@/utils/api-error'
import { BANK_NAME_TAKEN_MESSAGE, bankKindLabels, isBankNameTaken } from '@/utils/payroll'
import type { BankResponse, BankStatus, CreateBankRequest } from '@/types/payroll'

const store = useBankStore()
const feedback = useUiFeedbackStore()
const { banksByStatus, isLoading } = storeToRefs(store)

const tab = ref<BankStatus>('ACTIVE')
const loadError = ref<string | null>(null)
const banks = computed(() => banksByStatus.value[tab.value])

async function load(force = false) {
  loadError.value = null
  try { await store.loadBanks(tab.value, force) }
  catch (error) { loadError.value = getApiErrorMessage(error, 'Impossible de charger les banques.') }
}
onMounted(() => load())
watch(tab, () => load())

const cell = 'text-sm text-[#535865]'
const columns: AppDataTableColumn[] = [
  { key: 'name', title: 'Nom' },
  { key: 'code', title: 'Sigle', class: 'w-36', cellClass: `${cell} font-medium` },
  { key: 'kind', title: 'Type', class: 'w-40' },
  { key: 'country', title: 'Pays', class: 'w-24', cellClass: cell },
  { key: 'status', title: 'Statut', class: 'w-32' },
  { key: 'actions', title: 'Actions', class: 'w-40', srOnly: true },
]

// --- Formulaire ---
const dialog = ref(false)
const editing = ref<BankResponse | null>(null)
const saving = ref(false)
const nameTaken = ref<string | null>(null)

function openForm(bank: BankResponse | null = null) {
  editing.value = bank
  nameTaken.value = null
  dialog.value = true
}

async function save(input: CreateBankRequest) {
  saving.value = true
  try {
    if (editing.value) await store.updateBank(editing.value, input)
    else await store.createBank(input)
    feedback.success(editing.value ? 'Banque modifiée.' : 'Banque ajoutée au catalogue.')
    dialog.value = false
  } catch (error) {
    if (isBankNameTaken(error)) nameTaken.value = BANK_NAME_TAKEN_MESSAGE
    else feedback.error(getApiErrorMessage(error, 'Impossible d’enregistrer la banque.'))
  } finally {
    saving.value = false
  }
}

// --- Archivage ---
const busyId = ref<string>()
async function archive(bank: BankResponse) {
  if (!await feedback.askConfirmation({
    title: `Archiver ${bank.name} ?`,
    message: 'Elle ne sera plus proposée aux entreprises ni reconnue à l’import. Les employés déjà rattachés le restent.',
    confirmText: 'Archiver',
  })) return
  busyId.value = bank.id
  try { await store.archiveBank(bank.id); feedback.success('Banque archivée.') }
  catch (error) { feedback.error(getApiErrorMessage(error, 'Impossible d’archiver la banque.')) }
  finally { busyId.value = undefined }
}

async function restore(bank: BankResponse) {
  busyId.value = bank.id
  try { await store.restoreBank(bank.id); feedback.success('Banque réactivée.') }
  catch (error) { feedback.error(getApiErrorMessage(error, 'Impossible de réactiver la banque.')) }
  finally { busyId.value = undefined }
}
</script>

<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <PageHeader>
      <template #title>Banques</template>
      <template #description>Catalogue des banques et opérateurs mobile money proposés aux entreprises pour les fiches de paie.</template>
      <template #actions><v-btn color="primary" prepend-icon="mdi-plus" size="large" @click="openForm()">Nouvelle banque</v-btn></template>
    </PageHeader>

    <v-tabs v-model="tab" color="primary" class="mb-4">
      <v-tab value="ACTIVE" prepend-icon="mdi-bank-outline">Actives</v-tab>
      <v-tab value="ARCHIVED" prepend-icon="mdi-archive-outline">Archivées</v-tab>
    </v-tabs>

    <v-alert v-if="loadError" type="error" variant="tonal" class="mb-4" :text="loadError">
      <template #append><v-btn variant="text" @click="load(true)">Réessayer</v-btn></template>
    </v-alert>

    <AppDataTable
      :items="banks"
      :columns="columns"
      :loading="isLoading"
      :title="tab === 'ACTIVE' ? 'Banques actives' : 'Banques archivées'"
      label="banques"
      :search-text="(bank: BankResponse) => [bank.name, bank.code]"
      search-placeholder="Rechercher par nom ou sigle"
      :reset-on="[tab]"
      empty-icon="mdi-bank-outline"
      :empty-title="tab === 'ACTIVE' ? 'Aucune banque active' : 'Aucune banque archivée'"
      :empty-description="tab === 'ACTIVE' ? 'Ajoutez les banques et opérateurs mobile money que les entreprises pourront choisir.' : undefined"
    >
      <template #cell-name="{ item: bank }"><span class="font-semibold text-[#292d38]">{{ bank.name }}</span></template>
      <template #cell-kind="{ item: bank }">
        <v-chip size="small" variant="tonal" :color="bank.kind === 'BANK' ? 'primary' : 'warning'" :prepend-icon="bank.kind === 'BANK' ? 'mdi-bank-outline' : 'mdi-cellphone'">{{ bankKindLabels[bank.kind] }}</v-chip>
      </template>
      <template #cell-status="{ item: bank }">
        <v-chip size="small" variant="tonal" :color="bank.status === 'ACTIVE' ? 'success' : 'secondary'">{{ bank.status === 'ACTIVE' ? 'Active' : 'Archivée' }}</v-chip>
      </template>
      <template #cell-actions="{ item: bank }">
        <div class="flex justify-end gap-1">
          <v-btn icon="mdi-pencil-outline" variant="text" size="small" :aria-label="`Modifier ${bank.name}`" title="Modifier" @click.stop="openForm(bank)" />
          <v-btn v-if="bank.status === 'ACTIVE'" variant="text" size="small" color="error" prepend-icon="mdi-archive-arrow-down-outline" :loading="busyId === bank.id" @click.stop="archive(bank)">Archiver</v-btn>
          <v-btn v-else variant="text" size="small" color="success" prepend-icon="mdi-archive-arrow-up-outline" :loading="busyId === bank.id" @click.stop="restore(bank)">Réactiver</v-btn>
        </div>
      </template>
    </AppDataTable>

    <BankFormDialog v-model="dialog" :bank="editing" :loading="saving" :name-taken="nameTaken" @submit="save" @edit="nameTaken = null" />
  </div>
</template>
