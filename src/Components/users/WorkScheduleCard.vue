<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { userService } from '@/Services/user.service'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { getApiErrorMessage } from '@/utils/api-error'
import {
  applyToWeekdays, DEFAULT_RANGE, EMPTY_SCHEDULE_WARNING, emptyGrid, gridFromSlots, MAX_RANGES_PER_DAY, rangeKey,
  scheduleEntries, validateWorkSchedule, WEEKDAYS, workScheduleErrorKey, workScheduleErrorMessage, workScheduleSlotReason,
  type ScheduleGrid,
} from '@/utils/work-schedule'

/**
 * Horaires de suivi d'un superviseur général : une ou deux plages par jour, du lundi au dimanche, à l'heure de
 * l'entreprise. Sa position n'est relevée que pendant ces plages ; sans horaires, il n'est jamais suivi.
 */
const props = defineProps<{ userId: string }>()
const feedback = useUiFeedbackStore()

const grid = ref<ScheduleGrid>(emptyGrid())
const savedSignature = ref('')
const timezone = ref<string>()
const loading = ref(false)
const saving = ref(false)
const loadError = ref<string | null>(null)
const saveError = ref<string | null>(null)
/** Erreur de l'API rattachée à une plage (`extensions.slot`). */
const serverErrors = ref<Record<string, string>>({})
const submitted = ref(false)

const signature = (value: ScheduleGrid) => JSON.stringify(scheduleEntries(value).map((entry) => entry.slot))
const dirty = computed(() => signature(grid.value) !== savedSignature.value)
const clientErrors = computed(() => validateWorkSchedule(grid.value))
// Fin avant début et chevauchement se signalent dès la saisie ; les heures incomplètes, à l'enregistrement.
const liveErrors = computed(() => Object.fromEntries(Object.entries(clientErrors.value).filter(([, message]) => !message.startsWith('Heures'))))
const errors = computed(() => ({ ...(submitted.value ? clientErrors.value : liveErrors.value), ...serverErrors.value }))
const isEmpty = computed(() => scheduleEntries(grid.value).length === 0)

async function load() {
  loading.value = true
  loadError.value = null
  try {
    const schedule = await userService.getWorkSchedule(props.userId)
    grid.value = gridFromSlots(schedule.slots)
    savedSignature.value = signature(grid.value)
    timezone.value = schedule.timezone
  } catch (error) {
    loadError.value = getApiErrorMessage(error, 'Impossible de charger les horaires de suivi.')
  } finally {
    loading.value = false
  }
}
watch(() => props.userId, () => void load(), { immediate: true })

function touched() {
  serverErrors.value = {}
  saveError.value = null
}
function addRange(weekday: number) {
  const ranges = grid.value[weekday] ?? []
  const last = ranges[ranges.length - 1]
  // Seconde plage : à la suite de la première, jusqu'en fin de journée (à ajuster).
  const next = last ? { startTime: last.endTime, endTime: '23:59' } : { ...DEFAULT_RANGE }
  grid.value = { ...grid.value, [weekday]: [...ranges, next] }
  touched()
}
function removeRange(weekday: number, index: number) {
  grid.value = { ...grid.value, [weekday]: (grid.value[weekday] ?? []).filter((_, at) => at !== index) }
  touched()
}
function updateRange(weekday: number, index: number, field: 'startTime' | 'endTime', value: string) {
  grid.value = { ...grid.value, [weekday]: (grid.value[weekday] ?? []).map((range, at) => (at === index ? { ...range, [field]: value } : range)) }
  touched()
}
function applyMonday() {
  grid.value = applyToWeekdays(grid.value)
  touched()
}

async function save() {
  submitted.value = true
  touched()
  if (Object.keys(clientErrors.value).length) return
  const sent = scheduleEntries(grid.value)
  saving.value = true
  try {
    const schedule = await userService.updateWorkSchedule(props.userId, { slots: sent.map((entry) => entry.slot) })
    grid.value = gridFromSlots(schedule.slots)
    savedSignature.value = signature(grid.value)
    timezone.value = schedule.timezone ?? timezone.value
    submitted.value = false
    feedback.success(schedule.slots.length ? 'Horaires de suivi enregistrés.' : 'Horaires retirés : ce superviseur général ne sera plus suivi.')
  } catch (error) {
    const key = workScheduleErrorKey(error, sent)
    if (key) serverErrors.value = { [key]: workScheduleSlotReason(error) }
    else saveError.value = workScheduleErrorMessage(error)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-card>
    <v-card-title class="d-flex align-center flex-wrap gap-2 px-6 py-5">
      Horaires de suivi
      <v-spacer />
      <v-btn variant="text" size="small" prepend-icon="mdi-content-copy" :disabled="loading || !(grid[1]?.length)" @click="applyMonday">Appliquer du lundi au vendredi</v-btn>
      <v-btn color="primary" variant="flat" size="small" :disabled="loading || !dirty" :loading="saving" @click="save">Enregistrer</v-btn>
    </v-card-title>
    <v-divider />
    <v-progress-linear v-if="loading" indeterminate color="primary" />
    <v-card-text class="space-y-4 px-6 py-5">
      <p class="text-xs text-[#747985]">
        La position du superviseur général n’est relevée que pendant ces plages{{ timezone ? ` (heure de l’entreprise, ${timezone})` : '' }}. Deux plages par jour au maximum.
      </p>
      <v-alert v-if="loadError" type="error" variant="tonal" density="compact" :text="loadError" />
      <v-alert v-if="saveError" type="error" variant="tonal" density="compact" :text="saveError" />
      <v-alert v-if="!loading && !loadError && isEmpty" type="warning" variant="tonal" density="compact" icon="mdi-map-marker-off-outline" :text="EMPTY_SCHEDULE_WARNING" />
      <v-alert v-if="errors.total" type="error" variant="tonal" density="compact" :text="errors.total" />
      <div v-if="!loadError" class="divide-y divide-[#eceef2]">
        <div v-for="day in WEEKDAYS" :key="day.weekday" class="grid gap-2 py-3 sm:grid-cols-[110px_1fr] sm:items-start">
          <p class="pt-2 text-sm font-medium text-[#292d38]">{{ day.label }}</p>
          <div class="space-y-2">
            <p v-if="!(grid[day.weekday]?.length)" class="pt-2 text-xs text-[#848484]">Pas de suivi</p>
            <div v-for="(range, index) in grid[day.weekday]" :key="index" :data-slot="rangeKey(day.weekday, index)">
              <div class="flex flex-wrap items-center gap-2">
                <v-text-field
                  :model-value="range.startTime"
                  type="time"
                  density="compact"
                  variant="outlined"
                  hide-details
                  :label="`Début ${index + 1}`"
                  class="max-w-[140px]"
                  :error="Boolean(errors[rangeKey(day.weekday, index)])"
                  @update:model-value="updateRange(day.weekday, index, 'startTime', $event)"
                />
                <span class="text-[#848484]">→</span>
                <v-text-field
                  :model-value="range.endTime"
                  type="time"
                  density="compact"
                  variant="outlined"
                  hide-details
                  :label="`Fin ${index + 1}`"
                  class="max-w-[140px]"
                  :error="Boolean(errors[rangeKey(day.weekday, index)])"
                  @update:model-value="updateRange(day.weekday, index, 'endTime', $event)"
                />
                <v-btn icon="mdi-close" variant="text" size="small" :aria-label="`Retirer la plage ${index + 1} du ${day.label.toLocaleLowerCase('fr')}`" @click="removeRange(day.weekday, index)" />
              </div>
              <p v-if="errors[rangeKey(day.weekday, index)]" class="mt-1 text-xs text-[#d80f16]" role="alert">{{ errors[rangeKey(day.weekday, index)] }}</p>
            </div>
            <v-btn
              v-if="(grid[day.weekday]?.length ?? 0) < MAX_RANGES_PER_DAY"
              variant="text"
              size="small"
              color="primary"
              prepend-icon="mdi-plus"
              @click="addRange(day.weekday)"
            >Ajouter une plage</v-btn>
          </div>
        </div>
      </div>
    </v-card-text>
  </v-card>
</template>
