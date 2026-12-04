<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { formatTime } from '@/Components/sites/site-schedule'
import { formatLongDateTime } from '@/utils/date-format'
import { REASSIGN_REASON_MAX, buildReassignPayload, hasStarted, reasonError, toDateTimeInput } from '@/utils/assignment-reassign'
import type { Site } from '@/types/administrator'
import type { AssignmentResponse, ReassignAssignmentRequest } from '@/types/assignment'

const open = defineModel<boolean>({ default: false })
const props = defineProps<{
  assignment: AssignmentResponse | null
  memberName?: string
  /** Sites de l'équipe du créneau ; le site actuel est retiré de la liste. */
  sites: Site[]
  /** Sites de toutes les équipes, proposés quand « Détacher vers une autre équipe » est cochée. */
  allSites: Site[]
  /** Nom d'une équipe à partir de son identifiant. */
  teamName: (teamId?: string) => string
  loading?: boolean
  errorMessage?: string | null
}>()
const emit = defineEmits<{ submit: [payload: ReassignAssignmentRequest] }>()

const siteId = ref<string | null>(null)
const detach = ref(false)
const reason = ref('')
const effectiveAt = ref('')
const validationError = ref<string | null>(null)
// Figé à l'ouverture : l'heure de prise d'effet n'apparaît que si le créneau avait commencé.
const openedAt = ref(new Date())
const started = computed(() => Boolean(props.assignment) && hasStarted(props.assignment!, openedAt.value))

const siteOptions = computed(() => {
  const source = detach.value
    // Un même site peut revenir plusieurs fois d'une liste paginée : un seul exemplaire par identifiant.
    ? [...new Map(props.allSites.filter((site) => site.status !== 'inactive' && site.teamId).map((site) => [site.id, site])).values()]
    : props.sites
  return source
    .filter((site) => site.id !== props.assignment?.siteId)
    .map((site) => ({ title: site.name, value: site.id, subtitle: detach.value ? props.teamName(site.teamId) : undefined }))
})

// La liste change avec la case : un site qui n'y figure plus est désélectionné.
watch(siteOptions, (options) => {
  if (siteId.value && !options.some((option) => option.value === siteId.value)) siteId.value = null
})
const reasonRules = [(value: string) => reasonError(value ?? '') ?? true]

watch(open, (isOpen) => {
  if (!isOpen || !props.assignment) return
  validationError.value = null
  detach.value = false
  siteId.value = siteOptions.value.length === 1 ? siteOptions.value[0]!.value : null
  reason.value = ''
  openedAt.value = new Date()
  effectiveAt.value = toDateTimeInput(openedAt.value)
})

function submit() {
  if (!props.assignment) return
  validationError.value = null
  const result = buildReassignPayload(props.assignment, { siteId: siteId.value, reason: reason.value, effectiveAt: effectiveAt.value, detach: detach.value }, openedAt.value)
  if ('error' in result) { validationError.value = result.error; return }
  emit('submit', result.payload)
}
</script>

<template>
  <v-dialog v-model="open" max-width="560" :persistent="loading">
    <v-card v-if="assignment" rounded="xl" class="pa-2">
      <v-card-title class="d-flex align-center ga-3 text-h6">
        <v-avatar color="red-lighten-5" size="42"><v-icon color="primary" icon="mdi-swap-horizontal" /></v-avatar>
        Réaffecter le créneau
      </v-card-title>
      <v-form @submit.prevent="submit">
        <v-card-text class="space-y-4">
          <v-alert v-if="validationError || errorMessage" type="error" variant="tonal" density="compact">{{ validationError ?? errorMessage }}</v-alert>
          <p class="text-sm text-[#535865]">
            Créneau de <strong>{{ memberName ?? assignment.userId }}</strong>, {{ formatLongDateTime(assignment.startAt) }} – {{ formatTime(assignment.endAt) }}.
            {{ started ? 'Il a commencé : il prendra fin à l’heure de prise d’effet, et un nouveau créneau commencera sur le site choisi.' : 'Il sera annulé et remplacé par un créneau au même horaire sur le site choisi.' }}
          </p>
          <v-checkbox
            v-model="detach"
            label="Détacher vers une autre équipe"
            hint="L’agent est prêté au site d’une autre équipe pour ce créneau."
            persistent-hint
            density="compact"
            :disabled="loading"
          />
          <v-alert v-if="!siteOptions.length" type="info" variant="tonal" density="compact" :text="detach ? 'Aucun autre site actif avec une équipe.' : 'L’équipe n’a pas d’autre site actif vers lequel réaffecter ce créneau. Cochez « Détacher vers une autre équipe » pour voir les sites des autres équipes.'" />
          <!-- item-props : le nom de l'équipe s'affiche sous celui du site (subtitle). -->
          <v-select v-model="siteId" :items="siteOptions" item-props label="Nouveau site" :disabled="loading || !siteOptions.length" />
          <v-textarea
            v-model="reason"
            label="Motif"
            placeholder="Renfort sur le site B"
            rows="2"
            auto-grow
            counter
            :maxlength="REASSIGN_REASON_MAX"
            :rules="reasonRules"
            :disabled="loading"
          />
          <v-text-field v-if="started" v-model="effectiveAt" type="datetime-local" label="Heure de prise d’effet" :disabled="loading" hint="Par défaut, maintenant." persistent-hint />
        </v-card-text>
        <v-card-actions class="px-4 pb-4">
          <v-spacer />
          <v-btn variant="text" :disabled="loading" @click="open = false">Fermer</v-btn>
          <v-btn type="submit" color="primary" variant="flat" :loading="loading" :disabled="!siteOptions.length">Réaffecter</v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>
</template>
