<script setup lang="ts">
import { computed } from 'vue'

import { formatAgo, isStalePosition, TRACKED_ROLE_ICONS, TRACKED_ROLE_LABELS, trackColor, trackedInitials } from '@/utils/zone-tracking'
import type { LivePersonResponse, PersonTrack, TrackedRole } from '@/types/zone'

/**
 * Panneau « Personnes suivies » : les personnes de /live (nom, rôle, ancienneté de la position), puis celles qui n'ont
 * plus que leur trace (suivi terminé, ou jour passé). Un clic centre la carte ; la case masque ou affiche la trace.
 */
const props = defineProps<{
  live: LivePersonResponse[]
  tracks: PersonTrack[]
  serverTime?: string
  isToday: boolean
  selectedUserId?: string | null
  loading?: boolean
}>()
const hiddenTrackIds = defineModel<string[]>('hiddenTrackIds', { default: () => [] })
const roleFilter = defineModel<TrackedRole | 'ALL'>('roleFilter', { default: 'ALL' })
const emit = defineEmits<{ focus: [userId: string] }>()

const roleOptions = [
  { value: 'ALL', title: 'Tous' },
  { value: 'TEAM_LEAD', title: 'Chefs d’équipe' },
  { value: 'GENERAL_SUPERVISOR', title: 'Superviseurs généraux' },
] as const

const matchesRole = (role: TrackedRole) => roleFilter.value === 'ALL' || roleFilter.value === role
const byName = (a: { lastName: string; firstName: string }, b: { lastName: string; firstName: string }) =>
  `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, 'fr')

const livePeople = computed(() => props.live.filter((person) => matchesRole(person.role)).sort(byName))
const liveIds = computed(() => new Set(props.live.map((person) => person.userId)))
const trackOnly = computed(() => props.tracks
  .filter((track) => !liveIds.value.has(track.userId) && matchesRole(track.role) && track.segments.some((segment) => segment.points.length))
  .sort(byName))
const hasTrack = (userId: string) => props.tracks.some((track) => track.userId === userId && track.segments.some((segment) => segment.points.length))

function toggleTrack(userId: string, visible: boolean | null) {
  const hidden = new Set(hiddenTrackIds.value)
  if (visible) hidden.delete(userId)
  else hidden.add(userId)
  hiddenTrackIds.value = [...hidden]
}

const ago = (person: LivePersonResponse) => (props.serverTime ? formatAgo(person.position.capturedAt, props.serverTime) : '')
const stale = (person: LivePersonResponse) => Boolean(props.serverTime) && isStalePosition(person.position.capturedAt, props.serverTime!)
</script>

<template>
  <aside class="flex min-h-0 flex-col rounded-xl border border-[#d9dce2] bg-white" aria-label="Personnes suivies">
    <div class="space-y-3 border-b border-[#eceef2] p-4">
      <div class="flex items-center justify-between gap-2">
        <h3 class="text-sm font-bold text-[#292d38]">Personnes suivies</h3>
        <v-chip v-if="isToday" size="x-small" color="success" variant="tonal" prepend-icon="mdi-access-point">En direct</v-chip>
        <v-chip v-else size="x-small" variant="tonal" prepend-icon="mdi-history">Traces seulement</v-chip>
      </div>
      <v-select v-model="roleFilter" :items="roleOptions" density="compact" variant="outlined" hide-details label="Rôle" />
    </div>
    <v-progress-linear v-if="loading" indeterminate color="primary" />
    <div class="min-h-0 flex-1 overflow-y-auto">
      <template v-if="isToday">
        <p v-if="!livePeople.length" class="px-4 py-5 text-xs text-[#747985]">Personne n’est suivi en ce moment : le suivi n’a lieu que pendant le planning.</p>
        <div
          v-for="person in livePeople"
          :key="person.userId"
          class="flex items-center gap-2 border-b border-[#f1f2f5] px-3 py-2"
          :class="{ 'bg-[#f6f7fa]': selectedUserId === person.userId }"
        >
          <v-checkbox-btn
            :model-value="!hiddenTrackIds.includes(person.userId)"
            :disabled="!hasTrack(person.userId)"
            density="compact"
            :aria-label="`Afficher la trace de ${person.firstName} ${person.lastName}`"
            @update:model-value="toggleTrack(person.userId, $event)"
          />
          <button type="button" class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left" @click="emit('focus', person.userId)">
            <span class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-[11px] font-bold" :class="{ 'grayscale opacity-70': stale(person) }" :style="{ border: `2px solid ${trackColor(person.userId)}`, color: trackColor(person.userId) }">{{ trackedInitials(person) }}</span>
            <span class="min-w-0">
              <span class="block truncate text-sm font-medium text-[#292d38]">{{ person.firstName }} {{ person.lastName }}</span>
              <span class="flex items-center gap-1 text-[11px] text-[#747985]">
                <v-icon :icon="TRACKED_ROLE_ICONS[person.role]" size="12" />{{ TRACKED_ROLE_LABELS[person.role] }} · <span :class="{ 'font-semibold text-[#b26a00]': stale(person) }">{{ ago(person) }}</span>
              </span>
            </span>
          </button>
        </div>
      </template>
      <template v-if="trackOnly.length">
        <p class="px-4 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wide text-[#848484]">{{ isToday ? 'Suivi terminé' : 'Traces de la journée' }}</p>
        <div
          v-for="track in trackOnly"
          :key="track.userId"
          class="flex items-center gap-2 border-b border-[#f1f2f5] px-3 py-2"
          :class="{ 'bg-[#f6f7fa]': selectedUserId === track.userId }"
        >
          <v-checkbox-btn
            :model-value="!hiddenTrackIds.includes(track.userId)"
            density="compact"
            :aria-label="`Afficher la trace de ${track.firstName} ${track.lastName}`"
            @update:model-value="toggleTrack(track.userId, $event)"
          />
          <button type="button" class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left" @click="emit('focus', track.userId)">
            <span class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-[11px] font-bold" :style="{ border: `2px solid ${trackColor(track.userId)}`, color: trackColor(track.userId) }">{{ trackedInitials(track) }}</span>
            <span class="min-w-0">
              <span class="block truncate text-sm font-medium text-[#292d38]">{{ track.firstName }} {{ track.lastName }}</span>
              <span class="flex items-center gap-1 text-[11px] text-[#747985]"><v-icon :icon="TRACKED_ROLE_ICONS[track.role]" size="12" />{{ TRACKED_ROLE_LABELS[track.role] }} · {{ track.segments.length }} plage{{ track.segments.length > 1 ? 's' : '' }}</span>
            </span>
          </button>
        </div>
      </template>
      <p v-if="!isToday && !trackOnly.length && !loading" class="px-4 py-5 text-xs text-[#747985]">Aucune trace ce jour-là.</p>
    </div>
  </aside>
</template>
