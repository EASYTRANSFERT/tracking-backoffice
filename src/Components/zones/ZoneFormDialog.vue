<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'

import AppMissingOption from '@/Components/common/AppMissingOption.vue'
import { fullName } from '@/utils/people'
import type { EnterpriseUser } from '@/types/administrator'
import type { ZoneInput } from '@/stores/zone.store'
import type { ZoneResponse } from '@/types/zone'

/**
 * Création ou modification d'une zone. generalSupervisors : comptes non désactivés portant le rôle Superviseur général,
 * y compris ceux en attente d'activation ; un compte déjà désigné puis désactivé reste listé (supervisorName) pour pouvoir le retirer.
 */
const props = defineProps<{
  modelValue: boolean
  zone?: ZoneResponse | null
  generalSupervisors: EnterpriseUser[]
  supervisorName: (userId: string) => string
  loading?: boolean
  supervisorsLoading?: boolean
  errorMessage?: string | null
}>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; submit: [input: ZoneInput] }>()

const form = ref()
const data = reactive<ZoneInput>({ name: '', description: '', generalSupervisorUserIds: [] })
watch(() => props.modelValue, (open) => {
  if (!open) return
  data.name = props.zone?.name ?? ''
  data.description = props.zone?.description ?? ''
  data.generalSupervisorUserIds = [...(props.zone?.generalSupervisorUserIds ?? [])]
}, { immediate: true })

const supervisorItems = computed(() => {
  const active = props.generalSupervisors.map((user) => ({ title: user.status === 'invited' ? `${fullName(user)} (en attente d’activation)` : fullName(user), value: user.id }))
  const known = new Set(active.map((item) => item.value))
  const others = data.generalSupervisorUserIds.filter((id) => !known.has(id)).map((id) => ({ title: props.supervisorName(id), value: id }))
  return [...active, ...others]
})
const required = (value: string) => Boolean(value?.trim()) || 'Ce champ est obligatoire'

async function submit() {
  const { valid } = await form.value.validate()
  if (valid) emit('submit', { ...data, generalSupervisorUserIds: [...data.generalSupervisorUserIds] })
}
</script>

<template>
  <v-dialog :model-value="modelValue" persistent max-width="560" @update:model-value="emit('update:modelValue', $event)">
    <v-card rounded="xl" class="pa-2">
      <v-card-title class="d-flex align-center ga-3 text-h6">
        <v-avatar color="red-lighten-5" size="42"><v-icon color="primary" icon="mdi-map-legend" /></v-avatar>
        {{ zone ? 'Modifier la zone' : 'Nouvelle zone' }}
      </v-card-title>
      <v-form ref="form" @submit.prevent="submit">
        <v-card-text class="space-y-4">
          <p class="text-sm text-[#535865]">
            Une zone regroupe des missions (une commune, un secteur). Ses superviseurs généraux suivent ces missions en lecture seule :
            sites, équipes, planning, pointages et journal d’activité.
          </p>
          <v-alert v-if="errorMessage" type="error" variant="tonal" density="compact">{{ errorMessage }}</v-alert>
          <v-text-field v-model="data.name" label="Nom de la zone*" :rules="[required]" :disabled="loading" autofocus />
          <v-textarea v-model="data.description" label="Description" rows="3" :disabled="loading" />
          <v-autocomplete
            v-model="data.generalSupervisorUserIds"
            :items="supervisorItems"
            :loading="supervisorsLoading"
            :disabled="loading"
            multiple
            chips
            closable-chips
            clearable
            label="Superviseurs généraux"
            placeholder="Rechercher un superviseur général"
            prepend-inner-icon="mdi-account-tie-outline"
            hint="Comptes portant le rôle Superviseur général, même pas encore activés sur leur téléphone. Facultatif : ils peuvent être désignés plus tard."
            persistent-hint
          >
            <template #no-data><AppMissingOption text="Aucun superviseur général." label="Créer un compte" :to="{ name: 'admin-user-create' }" /></template>
          </v-autocomplete>
        </v-card-text>
        <v-card-actions class="justify-end px-4 pb-4">
          <v-btn variant="text" :disabled="loading" @click="emit('update:modelValue', false)">Annuler</v-btn>
          <v-btn type="submit" color="primary" variant="flat" :loading="loading">{{ zone ? 'Enregistrer' : 'Créer la zone' }}</v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>
</template>
