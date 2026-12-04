<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppStatusChip from '@/Components/AppStatusChip.vue'
import { formatTime } from '@/Components/sites/site-schedule'
import { formatLongDateTime } from '@/utils/date-format'
import { useAssignmentStore } from '@/stores/assignment.store'
import type { AssignmentResponse } from '@/types/assignment'

const open = defineModel<boolean>({ default: false })
const props = defineProps<{
  assignment: AssignmentResponse | null
  memberName?: string
  /** Nom d'un site à partir de son identifiant (sites de l'équipe). */
  siteName: (siteId: string) => string
  /** Nom d'une équipe à partir de son identifiant. */
  teamName: (teamId?: string) => string
  /** Le site est archivé : le créneau ne se modifie plus. */
  readonly?: boolean
  loading?: boolean
  errorMessage?: string | null
}>()
const emit = defineEmits<{ edit: []; reassign: []; cancelShift: [] }>()

const store = useAssignmentStore()
// Créneaux liés par la réaffectation, lus à l'ouverture pour connaître leur site (cible du lien) et leur horaire.
const linked = ref<Record<string, AssignmentResponse | undefined>>({})

const isPlanned = computed(() => props.assignment?.status === 'PLANNED')
const links = computed(() => {
  const assignment = props.assignment
  if (!assignment) return []
  return [
    { label: 'Réaffecté depuis', id: assignment.reassignedFromId },
    { label: 'Réaffecté vers', id: assignment.reassignedToId },
  ].flatMap((link) => link.id ? [{ ...link, id: link.id, target: linked.value[link.id] }] : [])
})

watch(() => [open.value, props.assignment?.reassignedFromId, props.assignment?.reassignedToId] as const, async ([isOpen, fromId, toId]) => {
  if (!isOpen) return
  for (const id of [fromId, toId]) {
    // Relu à chaque ouverture : le créneau lié a pu être raccourci ou annulé depuis.
    if (!id) continue
    // Un lien qu'on ne peut pas relire reste affiché, sans horaire.
    store.findAssignment(id).then((item) => { linked.value = { ...linked.value, [id]: item } }).catch(() => undefined)
  }
}, { immediate: true })

const linkTo = (id: string, target?: AssignmentResponse) => target
  ? { name: 'admin-site-details', params: { siteId: target.siteId }, query: { assignment: id } }
  : undefined
const describe = (target?: AssignmentResponse) => target
  ? `${props.siteName(target.siteId)} · ${formatLongDateTime(target.startAt)} – ${formatTime(target.endAt)}`
  : 'Créneau'
</script>

<template>
  <v-dialog v-model="open" max-width="560" :persistent="loading">
    <v-card v-if="assignment" rounded="xl" class="pa-2">
      <v-card-title class="d-flex align-center ga-3 text-h6">
        <v-avatar color="red-lighten-5" size="42"><v-icon color="primary" icon="mdi-calendar-clock" /></v-avatar>
        Détail du créneau
        <v-spacer />
        <AppStatusChip :status="isPlanned ? 'scheduled' : 'cancelled'" />
      </v-card-title>
      <v-card-text class="space-y-4">
        <v-alert v-if="errorMessage" type="error" variant="tonal" density="compact">{{ errorMessage }}</v-alert>
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <p class="text-xs text-[#848484]">Agent</p>
            <p class="mt-1 font-medium">{{ memberName ?? assignment.userId }}</p>
            <v-chip v-if="assignment.detachedFromTeamId" size="small" color="info" variant="tonal" prepend-icon="mdi-account-arrow-right-outline" class="mt-1">Détaché de {{ teamName(assignment.detachedFromTeamId) }}</v-chip>
          </div>
          <div><p class="text-xs text-[#848484]">Site</p><p class="mt-1 font-medium">{{ siteName(assignment.siteId) }}</p></div>
          <div class="sm:col-span-2"><p class="text-xs text-[#848484]">Horaire</p><p class="mt-1 font-medium">{{ formatLongDateTime(assignment.startAt) }} – {{ formatTime(assignment.endAt) }}</p></div>
        </div>

        <div v-if="links.length || assignment.reassignmentReason || assignment.reassignedAt" class="space-y-3 rounded-xl bg-[#f6f6f7] px-4 py-4">
          <div v-for="link in links" :key="link.label">
            <p class="text-xs text-[#848484]">{{ link.label }}</p>
            <router-link v-if="link.target" :to="linkTo(link.id, link.target)!" class="mt-1 inline-flex items-center gap-1 font-medium text-[#D80F16] hover:underline">
              <v-icon icon="mdi-link-variant" size="16" />{{ describe(link.target) }}
            </router-link>
            <p v-else class="mt-1 font-medium">{{ link.id }}</p>
          </div>
          <div v-if="assignment.reassignmentReason"><p class="text-xs text-[#848484]">Motif</p><p class="mt-1 font-medium">{{ assignment.reassignmentReason }}</p></div>
          <div v-if="assignment.reassignedAt"><p class="text-xs text-[#848484]">Prise d’effet</p><p class="mt-1 font-medium">{{ formatLongDateTime(assignment.reassignedAt) }}</p></div>
        </div>
      </v-card-text>
      <v-card-actions class="flex-wrap px-4 pb-4">
        <template v-if="isPlanned && !readonly">
          <v-btn variant="text" color="error" :disabled="loading" @click="emit('cancelShift')">Annuler</v-btn>
          <v-spacer />
          <v-btn variant="outlined" color="secondary" prepend-icon="mdi-pencil-outline" :disabled="loading" @click="emit('edit')">Modifier</v-btn>
          <v-btn variant="flat" color="primary" prepend-icon="mdi-swap-horizontal" :disabled="loading" @click="emit('reassign')">Réaffecter</v-btn>
        </template>
        <template v-else>
          <v-spacer />
          <v-btn variant="text" @click="open = false">Fermer</v-btn>
        </template>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
