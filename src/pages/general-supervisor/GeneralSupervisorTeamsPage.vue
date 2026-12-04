<script setup lang="ts">
import { watch } from 'vue'
import { storeToRefs } from 'pinia'

import PageHeader from '@/Components/layout/PageHeader.vue'
import TeamTable from '@/Components/teams/TeamTable.vue'
import NoZoneAlert from '@/Components/zones/NoZoneAlert.vue'
import { useGeneralSupervisorScope } from '@/composables/useGeneralSupervisorScope'
import { useAdministratorStore } from '@/stores/administrator.store'

const administratorStore = useAdministratorStore()
const { teamDirectoryUsers, teamMemberCounts } = storeToRefs(administratorStore)
const { scopeTeams, isLoading, hasNoZone } = useGeneralSupervisorScope({ teams: true })

// Chefs d'équipe et nombre de membres : un complément d'affichage, sans bloquer la page.
watch(scopeTeams, (teams) => {
  administratorStore.ensureUsers(teams.map((team) => team.leadUserId)).catch(() => undefined)
  administratorStore.loadTeamMemberCounts(teams.map((team) => team.id)).catch(() => undefined)
}, { immediate: true })
</script>

<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <PageHeader>
      <template #title>Équipes</template>
      <template #description>Équipes affectées aux sites des missions de vos zones.</template>
      <template #actions><span /></template>
    </PageHeader>
    <NoZoneAlert v-if="hasNoZone" />
    <v-progress-linear v-if="isLoading" indeterminate color="primary" class="mb-4" />
    <TeamTable
      :teams="scopeTeams"
      :users="teamDirectoryUsers"
      :member-counts="teamMemberCounts"
      readonly
      title="Équipes de mes zones"
      subtitle="Chaque équipe travaille sur un ou plusieurs sites de vos missions."
    />
  </div>
</template>
