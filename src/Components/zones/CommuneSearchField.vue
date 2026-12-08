<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'

import { zoneService } from '@/Services/zone.service'
import { communeSearchErrorMessage, createCommuneSearchScheduler, isCommuneQueryValid, noCommuneFoundMessage, sameCommune } from '@/utils/zone-commune'
import type { CommuneRef, CommuneSearchResult } from '@/types/zone'

/**
 * Recherche d'une commune dans l'annuaire : à la touche Entrée, au bouton « Rechercher » ou après 600 ms sans frappe,
 * une requête par seconde au plus. Les résultats s'affichent par nom complet (il y a des homonymes).
 */
const props = defineProps<{ selected?: CommuneRef | null; disabled?: boolean; autofocus?: boolean }>()
const emit = defineEmits<{ select: [commune: CommuneSearchResult] }>()

const query = ref('')
const results = ref<CommuneSearchResult[]>([])
const isSearching = ref(false)
const message = ref<string | null>(null)
/** Aucun résultat : information ; refus ou annuaire indisponible : erreur. */
const messageType = ref<'info' | 'error'>('info')
let requestId = 0

async function search(text: string) {
  const id = ++requestId
  isSearching.value = true
  message.value = null
  try {
    const { items } = await zoneService.searchCommunes(text)
    if (id !== requestId) return
    results.value = items
    messageType.value = 'info'
    if (!items.length) message.value = noCommuneFoundMessage(text)
  } catch (error) {
    if (id !== requestId) return
    results.value = []
    messageType.value = 'error'
    message.value = communeSearchErrorMessage(error)
  } finally {
    if (id === requestId) isSearching.value = false
  }
}

const scheduler = createCommuneSearchScheduler((text) => { void search(text) })
onBeforeUnmount(scheduler.cancel)

function onInput(value: string | null) {
  query.value = value ?? ''
  scheduler.type(query.value)
}
function submit() {
  if (!isCommuneQueryValid(query.value)) {
    messageType.value = 'info'
    message.value = 'Saisissez au moins 2 caractères.'
    return
  }
  scheduler.submit(query.value)
}
</script>

<template>
  <div class="space-y-2">
    <div class="flex items-start gap-2">
      <v-text-field
        :model-value="query"
        label="Commune"
        placeholder="Ex. : Koumassi"
        prepend-inner-icon="mdi-map-search-outline"
        :disabled="disabled"
        :autofocus="autofocus"
        :maxlength="100"
        hide-details="auto"
        clearable
        @update:model-value="onInput"
        @keydown.enter.prevent="submit"
      />
      <v-btn color="primary" variant="tonal" size="large" class="mt-1" :loading="isSearching" :disabled="disabled" @click="submit">Rechercher</v-btn>
    </div>
    <v-alert v-if="message" :type="messageType" variant="tonal" density="compact" :text="message" />
    <v-list v-if="results.length" density="compact" class="rounded-lg border border-[#d9dce2] py-0" aria-label="Communes trouvées">
      <v-list-item
        v-for="item in results"
        :key="`${item.osmType}-${item.osmId}`"
        :title="item.displayName"
        prepend-icon="mdi-map-marker-radius-outline"
        :active="sameCommune(item, props.selected)"
        color="primary"
        :disabled="disabled"
        @click="emit('select', item)"
      />
    </v-list>
  </div>
</template>
