<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'

/**
 * Logo de l'entreprise : choix et aperçu seulement.
 * L'envoi à l'API viendra quand le point d'accès sera défini ; le fichier choisi est émis à l'appelant.
 */
const MAX_SIZE_MB = 2
const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']

defineProps<{ companyName: string }>()
const emit = defineEmits<{ change: [file: File | null] }>()

const input = ref<HTMLInputElement>()
const previewUrl = ref<string | null>(null)
const fileName = ref<string | null>(null)
const error = ref<string | null>(null)
const dragging = ref(false)

function setPreview(file: File | null) {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = file ? URL.createObjectURL(file) : null
  fileName.value = file?.name ?? null
  emit('change', file)
}

function pick(file?: File | null) {
  if (!file) return
  error.value = null
  if (!ACCEPTED_TYPES.includes(file.type)) { error.value = 'Format non pris en charge : choisissez une image PNG, JPG, WEBP ou SVG.'; return }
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

onBeforeUnmount(() => { if (previewUrl.value) URL.revokeObjectURL(previewUrl.value) })
</script>

<template>
  <v-card class="mb-6">
    <v-card-title class="flex items-center gap-3 px-6 py-5">
      <v-avatar color="red-lighten-5" rounded="lg"><v-icon icon="mdi-image-outline" color="primary" /></v-avatar>
      <div><h2 class="text-base font-bold">Logo de l’entreprise</h2><p class="mt-1 text-xs font-normal text-[#747985]">PNG, JPG, WEBP ou SVG, {{ MAX_SIZE_MB }} Mo au maximum. Un format carré est conseillé.</p></div>
    </v-card-title>
    <v-divider />
    <v-card-text class="flex flex-col gap-6 px-6 py-6 sm:flex-row sm:items-center">
      <div
        class="flex h-32 w-32 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed transition-colors"
        :class="dragging ? 'border-primary bg-red-50' : 'border-[#d9dbe0]'"
        role="button"
        tabindex="0"
        :aria-label="previewUrl ? 'Changer le logo' : 'Choisir un logo'"
        @click="input?.click()"
        @keydown.enter.prevent="input?.click()"
        @keydown.space.prevent="input?.click()"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
      >
        <img v-if="previewUrl" :src="previewUrl" :alt="`Logo de ${companyName}`" class="h-full w-full object-contain p-2" />
        <div v-else class="flex flex-col items-center gap-1 px-2 text-center text-[#848484]">
          <v-icon icon="mdi-cloud-upload-outline" size="28" />
          <span class="text-xs">Glissez une image</span>
        </div>
      </div>

      <div class="min-w-0 flex-1 space-y-3">
        <p v-if="fileName" class="truncate text-sm font-medium">{{ fileName }}</p>
        <p v-else class="text-sm text-[#747985]">Aucun logo choisi. Il apparaîtra dans le back-office de votre entreprise.</p>
        <div class="flex flex-wrap gap-3">
          <v-btn variant="tonal" color="primary" prepend-icon="mdi-upload" @click="input?.click()">{{ previewUrl ? 'Changer' : 'Choisir un logo' }}</v-btn>
          <v-btn v-if="previewUrl" variant="text" prepend-icon="mdi-delete-outline" @click="remove">Retirer</v-btn>
        </div>
        <p v-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
      </div>

      <input ref="input" type="file" class="hidden" :accept="ACCEPTED_TYPES.join(',')" @change="onInput" />
    </v-card-text>
  </v-card>
</template>
