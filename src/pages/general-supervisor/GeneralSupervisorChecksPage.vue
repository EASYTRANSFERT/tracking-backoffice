<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import AppDataTable, { type AppDataTableColumn } from '@/Components/common/AppDataTable.vue'
import PageHeader from '@/Components/layout/PageHeader.vue'
import { checkResultConfig, formatDateTime } from '@/Components/attendance/attendance-labels'
import { addDays, toDayKey } from '@/Components/sites/site-schedule'
import { dayBoundToIso } from '@/Components/audit/audit-format'
import NoZoneAlert from '@/Components/zones/NoZoneAlert.vue'
import { useGeneralSupervisorScope } from '@/composables/useGeneralSupervisorScope'
import { checkService } from '@/Services/check.service'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { getApiErrorMessage } from '@/utils/api-error'
import { listAllPages } from '@/utils/pagination'
import { fullName } from '@/utils/people'
import type { ApiCheckResult, CheckResponse } from '@/types/check'

/**
 * Contrôles de présence des équipes des zones du superviseur général : résultats seulement.
 * Ni déclenchement, ni programme de contrôle (réservés à l'administrateur et au superviseur).
 */
const administratorStore = useAdministratorStore()
const feedback = useUiFeedbackStore()
const { scopeTeams, hasNoZone, teamName } = useGeneralSupervisorScope({ teams: true })

const today = toDayKey(new Date())
const dateFrom = ref<string | null>(addDays(today, -6))
const dateTo = ref<string | null>(today)
const result = ref<ApiCheckResult | null>(null)
const checks = ref<CheckResponse[]>([])
const isLoading = ref(false)

const resultItems = Object.entries(checkResultConfig).map(([value, config]) => ({ title: config.label, value }))
const periodError = computed(() => dateFrom.value && dateTo.value && dateFrom.value > dateTo.value ? 'Le début doit précéder la fin.' : '')
const columns: AppDataTableColumn[] = [
  { key: 'dueAt', title: 'Contrôle', cellClass: 'whitespace-nowrap text-sm text-[#535865]' },
  { key: 'team', title: 'Équipe', cellClass: 'text-sm text-[#535865]' },
  { key: 'agent', title: 'Agent' },
  { key: 'result', title: 'Résultat' },
  { key: 'answeredAt', title: 'Réponse', cellClass: 'whitespace-nowrap text-sm text-[#535865]' },
]
const agentName = (userId: string) => {
  const user = administratorStore.findUser(userId)
  return user ? fullName(user) : 'Agent'
}

let requestId = 0
async function load() {
  if (periodError.value) return
  const teamIds = scopeTeams.value.map((team) => team.id)
  const request = ++requestId
  if (!teamIds.length) { checks.value = []; return }
  isLoading.value = true
  try {
    // Une requête par équipe : sans teamId, l'API viserait toute l'entreprise.
    const query = {
      from: dateFrom.value ? dayBoundToIso(dateFrom.value, 'start') : undefined,
      to: dateTo.value ? new Date(`${addDays(dateTo.value, 1)}T00:00:00`).toISOString() : undefined,
      result: result.value ?? undefined,
    }
    const pages = await Promise.all(teamIds.map((teamId) => listAllPages((page) => checkService.list({ ...page, ...query, teamId }))))
    if (request !== requestId) return
    checks.value = pages.flat().sort((a, b) => b.dueAt.localeCompare(a.dueAt))
    administratorStore.ensureUsers(checks.value.map((check) => check.userId)).catch(() => undefined)
  } catch (error) {
    if (request === requestId) feedback.error(getApiErrorMessage(error, 'Impossible de charger les contrôles de présence.'))
  } finally {
    if (request === requestId) isLoading.value = false
  }
}
watch([scopeTeams, dateFrom, dateTo, result], load, { immediate: true })
</script>

<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <PageHeader>
      <template #title>Contrôles</template>
      <template #description>Résultats des contrôles de présence des équipes de vos zones.</template>
      <template #actions><span /></template>
    </PageHeader>
    <NoZoneAlert v-if="hasNoZone" />
    <AppDataTable
      :items="checks"
      :columns="columns"
      :loading="isLoading"
      :reset-on="[dateFrom, dateTo, result]"
      :search-text="(check) => [agentName(check.userId), teamName(check.teamId)]"
      search-placeholder="Rechercher un agent ou une équipe"
      title="Contrôles de présence"
      subtitle="Le chef d’équipe répond avec un selfie, ou déclare l’agent absent."
      label="contrôles"
      header-class="lg:flex-row lg:items-center"
      table-class="min-w-[760px]"
      empty-icon="mdi-account-clock-outline"
      empty-title="Aucun contrôle"
      empty-description="Aucun contrôle de présence sur cette période."
    >
      <template #filters>
        <div class="grid w-full gap-3 sm:grid-cols-3 lg:max-w-[620px]">
          <v-text-field v-model="dateFrom" type="date" label="Du" density="compact" hide-details="auto" :error-messages="periodError" />
          <v-text-field v-model="dateTo" type="date" label="Au" density="compact" hide-details />
          <v-select v-model="result" :items="resultItems" label="Résultat" placeholder="Tous" density="compact" hide-details clearable />
        </div>
      </template>
      <template #cell-dueAt="{ item: check }">{{ formatDateTime(check.dueAt) }}</template>
      <template #cell-team="{ item: check }">{{ teamName(check.teamId) }}</template>
      <template #cell-agent="{ item: check }"><span class="font-semibold text-[#292d38]">{{ agentName(check.userId) }}</span></template>
      <template #cell-result="{ item: check }">
        <v-chip size="small" variant="tonal" :color="checkResultConfig[check.result].color" :prepend-icon="checkResultConfig[check.result].icon">{{ checkResultConfig[check.result].label }}</v-chip>
      </template>
      <template #cell-answeredAt="{ item: check }">{{ check.answeredAt ? `${formatDateTime(check.answeredAt)}${check.remote ? ' · à distance' : ''}` : '—' }}</template>
    </AppDataTable>
  </div>
</template>
