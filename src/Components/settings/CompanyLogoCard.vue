<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'

/**
 * Logo de l'entreprise, en tête de la carte entreprise : une vignette cliquable (ou glisser-déposer)
 * et un lien discret. Choix et aperçu seulement : l'envoi à l'API viendra quand le point d'accès sera défini.
 */
const MAX_SIZE_MB = 2
const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']

defineProps<{ companyName: string }>()
const emit = defineEmits<{ change: [file: File | null] }>()

const input = ref<HTMLInputElement>()
const previewUrl = ref<string | null>(null)
const error = ref<string | null>(null)
const dragging = ref(false)

function setPreview(file: File | null) {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = file ? URL.createObjectURL(file) : null
  emit('change', file)
}

function pick(file?: File | null) {
  if (!file) return
  error.value = null
  if (!ACCEPTED_TYPES.includes(file.type)) { error.value = 'Format non pris en charge (PNG, JPG, WEBP ou SVG).'; return }
  if (file.size > MAX_SIZE_MB * 1024 * 1024) { error.value = `Image trop lourde : ${MAX_SIZE_MB} Mo au maximum.`; return }
  setPreview(file)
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
  setPreview(null)
}

const open = () => input.value?.click()

onBeforeUnmount(() => { if (previewUrl.value) URL.revokeObjectURL(previewUrl.value) })
</script>

<template>
  <div class="flex items-center gap-4">
    <button
      type="button"
      class="group relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg transition-colors"
      :class="previewUrl ? 'bg-white ring-1 ring-[#e6e7ea]' : dragging ? 'bg-red-100 ring-1 ring-primary' : 'bg-red-50'"
      :aria-label="previewUrl ? 'Changer le logo' : 'Ajouter un logo'"
      :title="`PNG, JPG, WEBP ou SVG, ${MAX_SIZE_MB} Mo au maximum`"
      @click="open"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.prevent="onDrop"
    >
      <img v-if="previewUrl" :src="previewUrl" :alt="`Logo de ${companyName}`" class="h-full w-full object-contain p-1" />
      <v-icon v-else icon="mdi-domain" color="primary" />
      <span class="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
        <v-icon icon="mdi-camera-outline" color="white" size="20" />
      </span>
    </button>

    <div class="min-w-0">
      <h2 class="truncate text-base font-bold">{{ companyName }}</h2>
      <div class="mt-1 flex flex-wrap items-center gap-x-3 text-xs font-normal">
        <button type="button" class="font-medium text-primary hover:underline" @click="open">{{ previewUrl ? 'Changer le logo' : 'Ajouter un logo' }}</button>
        <button v-if="previewUrl" type="button" class="text-[#747985] hover:underline" @click="remove">Retirer</button>
        <span v-if="error" class="text-error" role="alert">{{ error }}</span>
      </div>
    </div>

    <input ref="input" type="file" class="hidden" :accept="ACCEPTED_TYPES.join(',')" @change="onInput" />
  </div>
</template>
