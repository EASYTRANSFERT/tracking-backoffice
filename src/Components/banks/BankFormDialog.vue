<script setup lang="ts">
import { reactive, ref, watch } from 'vue'

import AppDialogClose from '@/Components/common/AppDialogClose.vue'
import { bankKindLabels } from '@/utils/payroll'
import type { BankKind, BankResponse, CreateBankRequest } from '@/types/payroll'

/** Création ou modification d'une banque. `nameTaken` : 409 BANK_NAME_TAKEN, affiché sous le nom et le sigle. */
const props = defineProps<{ modelValue: boolean; bank?: BankResponse | null; loading?: boolean; nameTaken?: string | null }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; submit: [input: CreateBankRequest]; edit: [] }>()

const form = ref()
const data = reactive<CreateBankRequest & { kind: BankKind }>({ name: '', code: '', kind: 'BANK', country: 'CI' })
watch(() => props.modelValue, (open) => {
  if (!open) return
  Object.assign(data, { name: props.bank?.name ?? '', code: props.bank?.code ?? '', kind: props.bank?.kind ?? 'BANK', country: props.bank?.country ?? 'CI' })
  form.value?.resetValidation()
}, { immediate: true })
// Une saisie efface le refus précédent du serveur.
watch(() => [data.name, data.code], () => emit('edit'))

const kindItems = (Object.keys(bankKindLabels) as BankKind[]).map((value) => ({ title: bankKindLabels[value], value }))
const required = (value: string) => Boolean(value?.trim()) || 'Ce champ est obligatoire'
const maxLength = (max: number) => (value: string) => (value ?? '').trim().length <= max || `${max} caractères au plus`
const countryCode = (value: string) => /^[A-Za-z]{2}$/.test(value ?? '') || 'Code pays à deux lettres (ISO), par exemple CI'

async function submit() {
  const { valid } = await form.value.validate()
  if (!valid) return
  emit('submit', { ...data })
}
</script>

<template>
  <v-dialog :model-value="modelValue" persistent max-width="560" @update:model-value="emit('update:modelValue', $event)">
    <v-card rounded="xl" class="pa-2">
      <v-card-title class="px-6 pt-5">
        <h2 class="text-lg font-bold">{{ bank ? 'Modifier la banque' : 'Nouvelle banque' }}</h2>
        <p class="mt-1 text-xs font-normal text-[#747985]">Le nom et le sigle servent à reconnaître la banque dans les fichiers importés par les entreprises.</p>
        <AppDialogClose @close="emit('update:modelValue', false)" />
      </v-card-title>
      <v-form ref="form" @submit.prevent="submit">
        <v-card-text class="grid gap-x-4 gap-y-2 px-6 sm:grid-cols-[1fr_160px]">
          <v-text-field v-model="data.name" label="Nom" placeholder="Bank of Africa" :rules="[required, maxLength(120)]" :error-messages="nameTaken ?? undefined" counter="120" autofocus />
          <v-text-field v-model="data.code" label="Sigle" placeholder="B.O.A" :rules="[required, maxLength(20)]" :error-messages="nameTaken ?? undefined" hint="Repris sur la fiche de paie" persistent-hint />
          <v-select v-model="data.kind" label="Type" :items="kindItems" />
          <v-text-field v-model="data.country" label="Pays" maxlength="2" :rules="[countryCode]" @update:model-value="data.country = String($event ?? '').toUpperCase()" />
        </v-card-text>
        <v-card-actions class="justify-end gap-2 px-6 pb-4">
          <v-btn variant="text" @click="emit('update:modelValue', false)">Annuler</v-btn>
          <v-btn type="submit" color="primary" variant="flat" :loading="loading" prepend-icon="mdi-content-save-outline">{{ bank ? 'Enregistrer' : 'Ajouter la banque' }}</v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>
</template>
