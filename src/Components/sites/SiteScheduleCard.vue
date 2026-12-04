<script setup lang="ts">
import { fullName } from '@/utils/people'
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { isAxiosError } from 'axios'
import { useRoute, useRouter } from 'vue-router'
import AppEmptyState from '@/Components/common/AppEmptyState.vue'
import WeekNavigator from '@/Components/sites/WeekNavigator.vue'
import SiteShiftDialog from '@/Components/sites/SiteShiftDialog.vue'
import AssignmentDetailsDialog from '@/Components/sites/AssignmentDetailsDialog.vue'
import AssignmentReassignDialog from '@/Components/sites/AssignmentReassignDialog.vue'
import { formatTime, startOfWeek, toDayKey, weekDays, weekRange } from '@/Components/sites/site-schedule'
import { getApiErrorMessage } from '@/utils/api-error'
import { dayInPeriods } from '@/utils/period-format'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useAssignmentStore } from '@/stores/assignment.store'
import { useExportStore } from '@/stores/export.store'
import { usePeriodStore } from '@/stores/period.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import type { Site, Team } from '@/types/administrator'
import type { AssignmentResponse, AssignmentSlot, ReassignAssignmentRequest } from '@/types/assignment'
import type { ExportFormat } from '@/types/export'

const props = defineProps<{ site: Site; team?: Team }>()

const store = useAssignmentStore()
const administratorStore = useAdministratorStore()
const route = useRoute()
const router = useRouter()
const feedback = useUiFeedbackStore()
const exportStore = useExportStore()
const periodStore = usePeriodStore()
const { members, teamSites, weekStart, byMemberAndDay, isLoading, isSaving } = storeToRefs(store)
const days = computed(() => weekDays(weekStart.value))
const canPlan = computed(() => Boolean(props.site.teamId) && props.site.status !== 'inactive' && members.value.length > 0)
const loadError = ref<string | null>(null)

// Un jour hors des périodes de l'équipe n'est pas planifiable (l'API le refuse). Tant que les périodes
// ne sont pas connues (ou si leur chargement échoue), on ne bloque rien : l'API reste juge.
const teamPeriods = computed(() => props.site.teamId ? periodStore.teamPeriods[props.site.teamId] : undefined)
const isDayAllowed = (dayKey: string) => !teamPeriods.value || dayInPeriods(dayKey, teamPeriods.value)

const dialogOpen = ref(false)
const editing = ref<AssignmentResponse | null>(null)
const presetUserIds = ref<string[]>([])
const presetDays = ref<string[]>([])
const dialogError = ref<string | null>(null)

// Détail d'un créneau (point d'entrée de Modifier, Réaffecter et Annuler) et fenêtre de réaffectation.
const selected = ref<AssignmentResponse | null>(null)
const detailsOpen = ref(false)
const detailsError = ref<string | null>(null)
const reassignOpen = ref(false)
const reassignError = ref<string | null>(null)
const memberNameOf = (userId?: string) => {
  const user = members.value.find((item) => item.id === userId) ?? administratorStore.findUser(userId)
  return user ? fullName(user) : undefined
}
const teamName = (teamId?: string) => (teamId ? administratorStore.getTeamById(teamId)?.name : undefined) ?? (teamId === props.team?.id ? props.team?.name : undefined) ?? teamId ?? 'une autre équipe'

// Agents détachés d'une autre équipe vers ce site : ils ont des créneaux ici sans être membres de l'équipe.
const detachedUserIds = computed(() => {
  const memberIds = new Set(members.value.map((member) => member.id))
  return Object.keys(byMemberAndDay.value).filter((userId) => !memberIds.has(userId))
})
watch(detachedUserIds, (ids) => { administratorStore.ensureUsers(ids).catch(() => undefined) }, { immediate: true })
const detachedFromOf = (userId: string) =>
  Object.values(byMemberAndDay.value[userId] ?? {}).flat().find((shift) => shift.detachedFromTeamId)?.detachedFromTeamId
/** Lignes du planning : l'équipe, puis les agents détachés vers ce site. */
const rows = computed(() => [
  ...members.value.map((user) => ({ id: user.id, name: fullName(user), detail: user.role === 'teamLeader' ? 'Chef d’équipe' : user.employeeNumber, detached: false })),
  ...detachedUserIds.value.map((userId) => {
    const user = administratorStore.findUser(userId)
    return { id: userId, name: user ? fullName(user) : userId, detail: `Détaché de ${teamName(detachedFromOf(userId))}`, detached: true }
  }),
])
const siteName = (siteId: string) =>
  teamSites.value.find((site) => site.id === siteId)?.name ?? administratorStore.getSiteById(siteId)?.name ?? (siteId === props.site.id ? props.site.name : siteId)
const isReassignedAway = (shift: AssignmentResponse) => shift.status === 'CANCELLED'

const shiftsOf = (userId: string, day: string) => byMemberAndDay.value[userId]?.[day] ?? []
const endsNextDay = (shift: AssignmentResponse) => toDayKey(new Date(shift.endAt)) !== toDayKey(new Date(shift.startAt))
const totalHours = (userId: string) => {
  const minutes = Object.values(byMemberAndDay.value[userId] ?? {}).flat()
    .filter((shift) => shift.status === 'PLANNED')
    .reduce((sum, shift) => sum + shift.durationMin, 0)
  return minutes ? `${Math.round((minutes / 60) * 10) / 10} h` : '—'
}

async function load() {
  loadError.value = null
  detailsOpen.value = reassignOpen.value = dialogOpen.value = false
  if (!props.site.teamId) { members.value = []; return }
  try {
    periodStore.loadTeamPeriods(props.site.teamId).catch(() => undefined)
    await Promise.all([
      store.loadTeamMembers(props.site.teamId),
      store.loadWeek(props.site.id, weekStart.value),
      // Destinations d'une réaffectation : sans elles, la fenêtre l'indique, le planning reste utilisable.
      store.loadTeamSites(props.site.teamId).catch(() => undefined),
    ])
  } catch (error) {
    loadError.value = getApiErrorMessage(error, 'Impossible de charger le planning du site.')
    return
  }
  await openFromRoute()
}

/** Lien « Réaffecté depuis / vers » : ?assignment=<id> ouvre le détail du créneau, dans sa semaine. */
async function openFromRoute() {
  const id = typeof route.query.assignment === 'string' ? route.query.assignment : undefined
  if (!id) return
  try {
    const assignment = await store.findAssignment(id)
    if (assignment.siteId !== props.site.id) return
    const week = startOfWeek(new Date(assignment.startAt))
    if (week !== weekStart.value) await store.loadWeek(props.site.id, week)
    openDetails(store.assignments.find((item) => item.id === id) ?? assignment)
  } catch (error) {
    feedback.error(getApiErrorMessage(error, 'Impossible d’afficher ce créneau.'))
  }
}

function openDetails(shift: AssignmentResponse) {
  selected.value = shift
  detailsError.value = null
  detailsOpen.value = true
}

// Le détail fermé par l'utilisateur, le lien n'a plus lieu d'être dans l'adresse.
// (Pas sur une fermeture programmée : elle peut accompagner une navigation vers un autre site.)
function onDetailsToggle(isOpen: boolean) {
  if (isOpen || !route.query.assignment) return
  const query = { ...route.query }
  delete query.assignment
  router.replace({ query })
}

async function goToWeek(nextWeekStart: string) {
  try { await store.loadWeek(props.site.id, nextWeekStart) } catch (error) { feedback.error(getApiErrorMessage(error, 'Impossible de charger cette semaine.')) }
}

function openPlan(userIds: string[] = [], dayKeys: string[] = []) {
  if (!canPlan.value) return
  editing.value = null
  presetUserIds.value = userIds
  presetDays.value = dayKeys
  dialogError.value = null
  dialogOpen.value = true
}

function openEdit(shift: AssignmentResponse) {
  if (props.site.status === 'inactive') return
  editing.value = shift
  dialogError.value = null
  detailsOpen.value = false
  dialogOpen.value = true
}

function openReassign() {
  if (!selected.value || props.site.status === 'inactive') return
  // Sites de toutes les équipes, pour « Détacher vers une autre équipe ».
  administratorStore.loadSites().catch(() => undefined)
  reassignError.value = null
  reassignOpen.value = true
}

async function reassign(payload: ReassignAssignmentRequest) {
  if (!selected.value) return
  reassignError.value = null
  try {
    const { previous, next } = await store.reassign(selected.value.id, payload)
    feedback.success(`Créneau réaffecté à ${siteName(next.siteId)}.`)
    reassignOpen.value = false
    // Le détail de l'ancien créneau montre aussitôt le lien vers le nouveau.
    selected.value = previous
  } catch (error) {
    reassignError.value = describeError(error, 'Impossible de réaffecter ce créneau.')
  }
}

// L'API situe l'erreur sur l'agent en cause : on le nomme dans le message.
function describeError(error: unknown, fallback: string) {
  const message = getApiErrorMessage(error, fallback)
  const userId = isAxiosError<{ userId?: string }>(error) ? error.response?.data?.userId : undefined
  const user = members.value.find((item) => item.id === userId)
  return user ? `${message} (${fullName(user)})` : message
}

async function plan(userIds: string[], slots: AssignmentSlot[]) {
  dialogError.value = null
  try {
    const count = await store.plan(userIds, slots)
    feedback.success(count > 1 ? `${count} créneaux planifiés.` : 'Créneau planifié.')
    dialogOpen.value = false
  } catch (error) {
    dialogError.value = describeError(error, 'Impossible de planifier ces créneaux.')
  }
}

async function reschedule(slot: AssignmentSlot) {
  if (!editing.value) return
  dialogError.value = null
  try {
    await store.reschedule(editing.value.id, slot)
    feedback.success('Créneau mis à jour.')
    dialogOpen.value = false
  } catch (error) {
    dialogError.value = describeError(error, 'Impossible de modifier ce créneau.')
  }
}

async function cancelShift(shift = editing.value, showError = (message: string) => { dialogError.value = message }) {
  if (!shift) return
  const confirmed = await feedback.askConfirmation({
    title: 'Annuler ce créneau ?',
    message: 'L’agent ne sera plus attendu sur ce site à cet horaire. Le créneau reste dans l’historique.',
    confirmText: 'Annuler le créneau', cancelText: 'Garder', color: 'error',
  })
  if (!confirmed) return
  try {
    await store.cancel(shift.id)
    feedback.success('Créneau annulé.')
    dialogOpen.value = false
    detailsOpen.value = false
  } catch (error) {
    showError(describeError(error, 'Impossible d’annuler ce créneau.'))
  }
}

// Exporte le planning du site pour la semaine affichée (mêmes filtres que la grille).
async function exportWeek(format: ExportFormat) {
  try {
    await exportStore.exportAssignments({ format, siteId: props.site.id, status: 'PLANNED', ...weekRange(weekStart.value) })
    feedback.success('Export prêt : le téléchargement démarre.')
  } catch (error) {
    feedback.error(getApiErrorMessage(error, 'Impossible d’exporter le planning.'))
  }
}

watch(() => [props.site.id, props.site.teamId], load, { immediate: true })
watch(() => route.query.assignment, openFromRoute)
</script>

<template>
  <v-card class="overflow-hidden">
    <div class="flex flex-wrap items-center justify-between gap-4 px-6 py-5">
      <div class="flex items-center gap-3">
        <v-avatar color="red-lighten-5" rounded="lg"><v-icon icon="mdi-calendar-account-outline" color="primary" /></v-avatar>
        <div>
          <h2 class="text-base font-bold text-[#252830]">Planning de l’équipe</h2>
          <p class="mt-0.5 text-xs text-[#747985]">{{ team ? `${team.name} · ${members.length} agent${members.length > 1 ? 's' : ''}` : 'Aucune équipe affectée' }}</p>
        </div>
      </div>
      <div v-if="site.teamId" class="flex flex-wrap items-center gap-3">
        <WeekNavigator :week-start="weekStart" @change="goToWeek" />
        <v-btn variant="outlined" color="secondary" prepend-icon="mdi-calendar-import-outline" :to="{ name: 'admin-assignment-import' }">Importer</v-btn>
        <v-btn color="primary" prepend-icon="mdi-calendar-plus" :disabled="!canPlan" @click="openPlan()">Planifier</v-btn>
      </div>
    </div>
    <v-divider />
    <v-progress-linear v-if="isLoading" indeterminate color="primary" height="2" />

    <AppEmptyState v-if="!site.teamId" icon="mdi-account-group-outline" title="Aucune équipe sur ce site" description="Affectez une équipe au site pour planifier les créneaux de ses agents.">
      <v-btn v-if="site.status !== 'inactive'" color="primary" variant="tonal" prepend-icon="mdi-pencil-outline" :to="{ name: 'admin-site-edit', params: { siteId: site.id } }">Affecter une équipe</v-btn>
    </AppEmptyState>
    <v-alert v-else-if="loadError" type="error" variant="tonal" class="ma-6" :text="loadError" />
    <AppEmptyState v-else-if="!members.length && !isLoading" icon="mdi-account-off-outline" title="L’équipe n’a pas encore d’agent" description="Ajoutez des agents à l’équipe depuis la page Équipes." />

    <template v-else>
    <v-alert v-if="teamPeriods && !teamPeriods.length" type="warning" variant="tonal" density="compact" class="mx-6 mt-4" text="Aucune période n’est définie pour cette équipe : aucun jour ne peut être planifié. Créez-en une depuis la page Périodes." />
    <div class="overflow-x-auto">
      <table class="w-full min-w-[880px] table-fixed border-collapse text-sm">
        <colgroup>
          <col class="w-[200px]">
          <col v-for="day in days" :key="day.key">
        </colgroup>
        <thead>
          <tr>
            <th class="relative h-14 border-b border-r border-[#eceef2] bg-[#FAFAFB]">
              <svg class="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="0" x2="100%" y2="100%" stroke="#e3e5ea" /></svg>
              <span class="absolute right-3 top-2 text-[11px] font-semibold uppercase tracking-wide text-[#9a9ea8]">Jour</span>
              <span class="absolute bottom-2 left-4 text-[11px] font-semibold uppercase tracking-wide text-[#9a9ea8]">Agents</span>
            </th>
            <th
              v-for="day in days"
              :key="day.key"
              class="border-b border-r border-[#eceef2] px-2 py-2 text-center font-normal last:border-r-0"
              :class="[!isDayAllowed(day.key) ? 'bg-gray-100 opacity-50' : day.isToday ? 'bg-[#FDE9EA]' : 'bg-[#FAFAFB]']"
            >
              <span class="block text-[11px] font-semibold uppercase tracking-wide" :class="day.isToday ? 'text-[#D80F16]' : 'text-[#9a9ea8]'">{{ day.weekday }}</span>
              <span class="mt-0.5 block font-semibold" :class="day.isToday ? 'text-[#D80F16]' : 'text-[#252830]'">{{ day.date }}</span>
            </th>
          </tr>
        </thead>
        <tbody class="[&>tr:last-child>td]:border-b-0">
          <tr v-for="member in rows" :key="member.id">
            <td class="border-b border-r border-[#eceef2] px-4 py-3">
              <p class="truncate font-semibold text-[#252830]">{{ member.name }}</p>
              <p class="mt-0.5 truncate text-xs" :class="member.detached ? 'text-[#34406A]' : 'text-[#848484]'">
                <v-icon v-if="member.detached" icon="mdi-account-arrow-right-outline" size="13" />
                {{ member.detail }} · {{ totalHours(member.id) }}
              </p>
            </td>
            <td
              v-for="day in days"
              :key="day.key"
              class="group h-[68px] border-b border-r border-[#eceef2] p-1.5 align-top last:border-r-0"
              :class="!isDayAllowed(day.key) ? 'cursor-not-allowed bg-gray-100' : day.isToday ? 'bg-[#FFF7F7]' : ''"
            >
              <div class="flex h-full flex-col gap-1">
                <button
                  v-for="shift in shiftsOf(member.id, day.key)"
                  :key="shift.id"
                  type="button"
                  class="flex h-7 w-full items-center justify-center gap-1 rounded-md border-l-[3px] text-xs font-semibold transition"
                  :class="isReassignedAway(shift) ? 'border-[#b8bcc6] bg-[#f3f4f6] text-[#848484] line-through hover:bg-[#eceef2]' : endsNextDay(shift) ? 'border-[#4B5A86] bg-[#EEF0F7] text-[#34406A] hover:bg-[#E2E6F2]' : 'border-[#D80F16] bg-[#FDE9EA] text-[#B00C12] hover:bg-[#F9D7D9]'"
                  :title="isReassignedAway(shift) ? `Créneau de ${member.name} réaffecté à un autre site` : `Créneau de ${member.name}`"
                  @click="openDetails(shift)"
                >
                  <v-icon v-if="shift.reassignedToId || shift.reassignedFromId" icon="mdi-swap-horizontal" size="13" />
                  <v-icon v-else-if="endsNextDay(shift)" icon="mdi-weather-night" size="13" />
                  {{ formatTime(shift.startAt) }} – {{ formatTime(shift.endAt) }}
                </button>
                <button
                  v-if="canPlan && !member.detached && isDayAllowed(day.key)"
                  type="button"
                  class="flex min-h-7 w-full flex-1 items-center justify-center rounded-md border border-dashed border-transparent text-[#b8bcc6] opacity-0 transition hover:border-[#e3a7aa] hover:text-[#D80F16] focus:opacity-100 group-hover:opacity-100"
                  :aria-label="`Planifier ${member.name} le ${day.weekday} ${day.date}`"
                  @click="openPlan([member.id], [day.key])"
                >
                  <v-icon icon="mdi-plus" size="16" />
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <v-divider />
    <div class="flex justify-end px-6 py-4">
      <v-menu location="top end">
        <template #activator="{ props: menuProps }">
          <v-btn v-bind="menuProps" color="primary" prepend-icon="mdi-download-outline" :loading="exportStore.isExporting">Exporter</v-btn>
        </template>
        <v-list density="compact">
          <v-list-item prepend-icon="mdi-file-excel-outline" title="Excel (.xlsx)" subtitle="Valeurs triables et additionnables" @click="exportWeek('XLSX')" />
          <v-list-item prepend-icon="mdi-file-pdf-box" title="PDF" subtitle="Document à imprimer (5 000 lignes max.)" @click="exportWeek('PDF')" />
        </v-list>
      </v-menu>
    </div>
    </template>

    <SiteShiftDialog
      v-model="dialogOpen"
      :members="members"
      :days="days"
      :is-day-allowed="isDayAllowed"
      :assignment="editing"
      :preset-user-ids="presetUserIds"
      :preset-days="presetDays"
      :loading="isSaving"
      :error-message="dialogError"
      @plan="plan"
      @reschedule="reschedule"
      @cancel-shift="cancelShift()"
    />
    <AssignmentDetailsDialog
      v-model="detailsOpen"
      @update:model-value="onDetailsToggle"
      :assignment="selected"
      :member-name="memberNameOf(selected?.userId)"
      :site-name="siteName"
      :team-name="teamName"
      :readonly="site.status === 'inactive'"
      :loading="isSaving"
      :error-message="detailsError"
      @edit="selected && openEdit(selected)"
      @reassign="openReassign"
      @cancel-shift="cancelShift(selected, (message) => { detailsError = message })"
    />
    <AssignmentReassignDialog
      v-model="reassignOpen"
      :assignment="selected"
      :member-name="memberNameOf(selected?.userId)"
      :sites="teamSites"
      :all-sites="administratorStore.sites"
      :team-name="teamName"
      :loading="isSaving"
      :error-message="reassignError"
      @submit="reassign"
    />
  </v-card>
</template>
