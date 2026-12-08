<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

/**
 * Logo de l'entreprise, intégré à l'en-tête de la carte d'identité de l'entreprise :
 * la vignette affiche le logo (ou l'icône par défaut) et un petit lien permet de l'ajouter,
 * le changer ou le retirer. Le contenu du slot (nom, sous-titre) s'affiche à côté.
 * Le fichier choisi est vérifié ici (format, poids) puis émis à la page, qui l'envoie à l'API
 * (PUT /platform/tenants/{id}/logo) ; `null` demande le retrait.
 * Le SVG n'est pas accepté : l'API refuse ce format, qu'elle ne sait pas assainir.
 */
const MAX_SIZE_MB = 2
const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const HINT = `PNG, JPG ou WEBP, ${MAX_SIZE_MB} Mo au maximum. Un format carré est conseillé.`

const props = defineProps<{ companyName: string; logoUrl?: string | null; loading?: boolean }>()
const emit = defineEmits<{ change: [file: File | null] }>()

const input = ref<HTMLInputElement>()
const previewUrl = ref<string | null>(null)
const error = ref<string | null>(null)
const dragging = ref(false)

// Aperçu local pendant l'envoi, puis le logo enregistré renvoyé par l'API.
const displayedUrl = computed(() => previewUrl.value ?? props.logoUrl ?? null)

function clearPreview() {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = null
}

// L'envoi terminé (réussi ou non), l'aperçu local cède la place au logo de l'API.
watch(() => props.loading, (loading, wasLoading) => {
  if (wasLoading && !loading) clearPreview()
})

function open() {
  if (!props.loading) input.value?.click()
}

function pick(file?: File | null) {
  if (!file || props.loading) return
  error.value = null
  if (!ACCEPTED_TYPES.includes(file.type)) { error.value = 'Format non pris en charge : choisissez une image PNG, JPG ou WEBP.'; return }
  if (file.size > MAX_SIZE_MB * 1024 * 1024) { error.value = `Image trop lourde : ${MAX_SIZE_MB} Mo au maximum.`; return }
  clearPreview()
  previewUrl.value = URL.createObjectURL(file)
  emit('change', file)
}

function onInput(event: Event) {
  const target = event.target as HTMLInputElement
  pick(target.files?.[0])
  target.value = ''
}

function onDrop(event: DragEvent) {
  dragging.value = false
  pick(event.dataTransfer?.files?.[0])
}

function remove() {
  error.value = null
  clearPreview()
  emit('change', null)
}

onBeforeUnmount(clearPreview)
</script>

<template>
  <div class="flex min-w-0 items-center gap-3">
    <div
      class="flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border transition-colors"
      :class="dragging ? 'border-dashed border-primary bg-red-50' : displayedUrl ? 'border-[#e6e7ea] bg-white' : 'border-transparent bg-red-50'"
      role="button"
      tabindex="0"
      :title="HINT"
      :aria-label="displayedUrl ? 'Changer le logo' : 'Ajouter le logo'"
      @click="open"
      @keydown.enter.prevent="open"
      @keydown.space.prevent="open"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.prevent="onDrop"
    >
      <img v-if="displayedUrl" :src="displayedUrl" :alt="`Logo de ${companyName}`" class="h-full w-full object-contain p-1" />
      <v-icon v-else icon="mdi-domain" color="primary" />
    </div>

    <div class="min-w-0">
      <slot />
      <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-normal">
        <span v-if="loading" class="text-[#747985]">Envoi du logo…</span>
        <template v-else>
          <button type="button" class="text-primary hover:underline" :title="HINT" @click="open">{{ displayedUrl ? 'Changer le logo' : 'Ajouter le logo' }}</button>
          <button v-if="displayedUrl" type="button" class="text-[#747985] hover:underline" @click="remove">Retirer</button>
        </template>
      </div>
      <p v-if="error" class="mt-1 text-xs font-normal text-error" role="alert">{{ error }}</p>
    </div>

    <input ref="input" type="file" class="hidden" :accept="ACCEPTED_TYPES.join(',')" @change="onInput" />
  </div>
</template>
