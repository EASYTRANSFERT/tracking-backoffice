<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AppEmptyState from '@/Components/common/AppEmptyState.vue'
import PageHeader from '@/Components/layout/PageHeader.vue'
import SitePicker from '@/Components/sites/SitePicker.vue'
import WeekNavigator from '@/Components/sites/WeekNavigator.vue'
import { formatTime, startOfWeek, weekDays, weekRange } from '@/Components/sites/site-schedule'
import NoZoneAlert from '@/Components/zones/NoZoneAlert.vue'
import { useGeneralSupervisorScope } from '@/composables/useGeneralSupervisorScope'
import { assignmentService } from '@/Services/assignment.service'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { getApiErrorMessage } from '@/utils/api-error'
import { listAllPages } from '@/utils/pagination'
import { byName, fullName } from '@/utils/people'
import type { EnterpriseUser } from '@/types/administrator'
import type { AssignmentResponse } from '@/types/assignment'

/** Planning d'un site, semaine par semaine, en lecture seule : ni ajout, ni modification, ni réaffectation de créneau. */
const route = useRoute()
const router = useRouter()
const administratorStore = useAdministratorStore()
const feedback = useUiFeedbackStore()
const { sites, isLoading: isScopeLoading, hasLoaded, hasNoZone, teamName, missionName } = useGeneralSupervisorScope({ teams: true })

const selectedSiteId = computed({
  get: () => (typeof route.query.siteId === 'string' ? route.query.siteId : undefined),
  set: (siteId?: string) => { void router.replace({ query: { ...route.query, siteId } }) },
})
const site = computed(() => sites.value.find((item) => item.id === selectedSiteId.value) ?? sites.value[0])
const weekStart = ref(startOfWeek())
const days = computed(() => weekDays(weekStart.value))

const shifts = ref<AssignmentResponse[]>([])
const members = ref<EnterpriseUser[]>([])
const isLoading = ref(false)

const userName = (userId: string) => {
  const user = members.value.find((member) => member.id === userId) ?? administratorStore.findUser(userId)
  return user ? fullName(user) : 'Agent'
}
/** Lignes : les membres de l'équipe du site, puis les agents détachés d'une autre équipe qui y ont un créneau. */
const rows = computed(() => {
  const memberIds = new Set(members.value.map((member) => member.id))
  const detached = [...new Set(shifts.value.map((shift) => shift.userId))].filter((id) => !memberIds.has(id))
  return [
    ...members.value.map((member) => ({ id: member.id, name: fullName(member), detail: member.role === 'teamLeader' ? 'Chef d’équipe' : member.employeeNumber })),
    ...detached.map((id) => ({ id, name: userName(id), detail: 'Détaché d’une autre équipe' })),
  ]
})
const shiftsOf = (userId: string, dayKey: string) => shifts.value
  .filter((shift) => shift.userId === userId && shift.day === dayKey)
  .sort((a, b) => a.startAt.localeCompare(b.startAt))

let requestId = 0
async function load() {
  const current = site.value
  shifts.value = []
  members.value = []
  if (!current) return
  const request = ++requestId
  isLoading.value = true
  try {
    const [loadedShifts, loadedMembers] = await Promise.all([
      listAllPages((page) => assignmentService.list({ ...page, siteId: current.id, ...weekRange(weekStart.value) })),
      current.teamId ? administratorStore.listTeamMembers(current.teamId).catch(() => []) : Promise.resolve([]),
    ])
    // Une réponse arrivée après un changement de site ou de semaine est ignorée.
    if (request !== requestId) return
    shifts.value = loadedShifts
    members.value = [...loadedMembers].sort(byName)
    administratorStore.ensureUsers(loadedShifts.map((shift) => shift.userId)).catch(() => undefined)
  } catch (error) {
    if (request === requestId) feedback.error(getApiErrorMessage(error, 'Impossible de charger le planning de ce site.'))
  } finally {
    if (request === requestId) isLoading.value = false
  }
}
watch([() => site.value?.id, weekStart], load, { immediate: true })
</script>

<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <PageHeader>
      <template #title>Planning</template>
      <template #description>Créneaux planifiés sur les sites des missions de vos zones, en lecture seule.</template>
      <template #actions><span /></template>
    </PageHeader>
    <NoZoneAlert v-if="hasNoZone" />
    <v-progress-linear v-if="isScopeLoading && !hasLoaded" indeterminate color="primary" />
    <v-card v-else-if="!sites.length && !hasNoZone"><AppEmptyState icon="mdi-map-marker-off-outline" title="Aucun site" description="Les missions de vos zones n’ont pas encore de site." /></v-card>

    <div v-else-if="site" :class="sites.length > 1 ? 'grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]' : ''">
      <SitePicker v-if="sites.length > 1" :sites="sites" :selected-id="site.id" :team-name="teamName" @select="selectedSiteId = $event" />
      <v-card class="min-w-0 overflow-hidden">
        <v-card-title class="flex flex-wrap items-center gap-3 px-6 py-5">
          <v-avatar color="red-lighten-5" rounded="lg"><v-icon icon="mdi-calendar-week" color="primary" /></v-avatar>
          <div class="min-w-0">
            <h2 class="truncate text-base font-bold">{{ site.name }}</h2>
            <p class="mt-1 text-xs font-normal text-[#747985]">{{ missionName(site.missionId) }} · {{ site.teamId ? teamName(site.teamId) : 'Aucune équipe affectée' }}</p>
          </div>
          <v-spacer />
          <WeekNavigator :week-start="weekStart" @change="weekStart = $event" />
        </v-card-title>
        <v-divider />
        <v-progress-linear v-if="isLoading" indeterminate color="primary" height="2" />
        <div v-if="rows.length" class="overflow-x-auto">
          <v-table density="comfortable" class="min-w-[900px]">
            <thead>
              <tr>
                <th class="w-56">Agent</th>
                <th v-for="day in days" :key="day.key" class="text-center" :class="day.isToday ? 'text-[#D80F16]' : ''">
                  <span class="block text-xs font-bold uppercase">{{ day.weekday }}</span>
                  <span class="block text-xs font-normal">{{ day.date }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rows" :key="row.id">
                <td class="py-2">
                  <p class="font-semibold text-[#292d38]">{{ row.name }}</p>
                  <p class="text-xs text-[#848484]">{{ row.detail || '—' }}</p>
                </td>
                <td v-for="day in days" :key="day.key" class="text-center align-top">
                  <div class="flex flex-col items-center gap-1 py-2">
                    <v-chip
                      v-for="shift in shiftsOf(row.id, day.key)"
                      :key="shift.id"
                      size="small"
                      :variant="shift.status === 'CANCELLED' ? 'outlined' : 'tonal'"
                      :color="shift.status === 'CANCELLED' ? undefined : 'primary'"
                      :class="shift.status === 'CANCELLED' ? 'line-through opacity-60' : ''"
                    >
                      {{ formatTime(shift.startAt) }} – {{ formatTime(shift.endAt) }}
                    </v-chip>
                  </div>
                </td>
              </tr>
            </tbody>
          </v-table>
        </div>
        <AppEmptyState
          v-else-if="!isLoading"
          icon="mdi-calendar-blank-outline"
          title="Aucun créneau"
          :description="site.teamId ? 'Aucun agent n’est planifié sur ce site cette semaine.' : 'Aucune équipe n’est affectée à ce site.'"
        />
      </v-card>
    </div>
  </div>
</template>
