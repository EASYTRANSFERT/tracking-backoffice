<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'

import AppMissingOption from '@/Components/common/AppMissingOption.vue'
import CommuneSearchField from '@/Components/zones/CommuneSearchField.vue'
import ZoneMap from '@/Components/zones/ZoneMap.vue'
import { zoneService } from '@/Services/zone.service'
import { fullName } from '@/utils/people'
import type { EnterpriseUser } from '@/types/administrator'
import type { ZoneInput } from '@/stores/zone.store'
import type { CommuneBoundary, CommuneSearchResult, ZoneResponse } from '@/types/zone'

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
  /** Ouvre directement la recherche de commune (bouton « Cartographier » d'une zone non cartographiée). */
  startWithSearch?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; submit: [input: ZoneInput] }>()

const form = ref()
/** Commune choisie dans les résultats de recherche. */
const selected = ref<CommuneSearchResult | null>(null)
const searching = ref(false)
const currentBoundary = ref<CommuneBoundary | null>(null)
const boundary = computed(() => selected.value?.boundary ?? currentBoundary.value)
const communeLabel = computed(() => selected.value?.displayName ?? props.zone?.commune?.displayName)
/** Création : une commune doit être choisie. Modification : facultatif, la commune actuelle est gardée. */
const canSave = computed(() => Boolean(props.zone || selected.value))

function choose(commune: CommuneSearchResult) {
  selected.value = commune
  // Prérempli avec le nom de la commune, qui reste modifiable.
  data.name = commune.name
}
const data = reactive<ZoneInput>({ name: '', description: '', generalSupervisorUserIds: [] })
watch(() => props.modelValue, (open) => {
  if (!open) return
  data.name = props.zone?.name ?? ''
  data.description = props.zone?.description ?? ''
  data.generalSupervisorUserIds = [...(props.zone?.generalSupervisorUserIds ?? [])]
  selected.value = null
  searching.value = !props.zone || Boolean(props.startWithSearch)
  currentBoundary.value = props.zone?.commune?.boundary ?? null
  // La liste des zones ne porte pas les limites : on relit la zone pour tracer sa commune actuelle.
  const zone = props.zone
  if (zone?.commune && !zone.commune.boundary) {
    zoneService.findOne(zone.id)
      .then((detail) => { if (props.zone?.id === zone.id) currentBoundary.value = detail.commune?.boundary ?? null })
      .catch(() => undefined)
  }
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
  if (!valid || !canSave.value) return
  emit('submit', { ...data, generalSupervisorUserIds: [...data.generalSupervisorUserIds], commune: selected.value ?? props.zone?.commune ?? null })
}
</script>

<template>
  <v-dialog :model-value="modelValue" persistent max-width="760" @update:model-value="emit('update:modelValue', $event)">
    <v-card rounded="xl" class="pa-2">
      <v-card-title class="d-flex align-center ga-3 text-h6">
        <v-avatar color="red-lighten-5" size="42"><v-icon color="primary" icon="mdi-map-legend" /></v-avatar>
        {{ zone ? 'Modifier la zone' : 'Nouvelle zone' }}
      </v-card-title>
      <v-form ref="form" @submit.prevent="submit">
        <v-card-text class="space-y-4">
          <p class="text-sm text-[#535865]">
            Une zone est une commune : ses missions et ses sites y sont rattachés. Ses superviseurs généraux les suivent en lecture seule :
            sites, équipes, planning, pointages et journal d’activité.
          </p>
          <v-alert v-if="errorMessage" type="error" variant="tonal" density="compact">{{ errorMessage }}</v-alert>

          <section class="space-y-3" aria-label="Commune">
            <v-alert v-if="zone && !zone.commune && !selected" type="warning" variant="tonal" density="compact" icon="mdi-map-marker-question-outline">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span>Cette zone n’est pas encore cartographiée.</span>
                <v-btn v-if="!searching" size="small" variant="flat" color="warning" prepend-icon="mdi-map-search-outline" @click="searching = true">Rechercher la commune</v-btn>
              </div>
            </v-alert>
            <div v-else-if="communeLabel" class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-sm"><span class="text-[#848484]">Commune :</span> <span class="font-medium">{{ communeLabel }}</span></p>
              <v-btn v-if="zone && !searching" size="small" variant="text" color="primary" prepend-icon="mdi-map-search-outline" @click="searching = true">Changer de commune</v-btn>
            </div>
            <CommuneSearchField v-if="searching" :selected="selected" :disabled="loading" :autofocus="!zone || startWithSearch" @select="choose" />
            <ZoneMap v-if="boundary || !zone" :boundary="boundary" height-class="h-[260px]" label="Limites de la commune" empty-text="Recherchez une commune pour voir ses limites." />
          </section>

          <v-text-field v-model="data.name" label="Nom de la zone*" :rules="[required]" :disabled="loading" :hint="selected ? 'Prérempli avec le nom de la commune : modifiable.' : undefined" persistent-hint />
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
          <v-btn type="submit" color="primary" variant="flat" :loading="loading" :disabled="!canSave">{{ zone ? 'Enregistrer' : 'Créer la zone' }}</v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>
</template>
