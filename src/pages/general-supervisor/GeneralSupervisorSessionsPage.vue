<script setup lang="ts">
import AttendanceTable from '@/Components/attendance/AttendanceTable.vue'
import AppEmptyState from '@/Components/common/AppEmptyState.vue'
import PageHeader from '@/Components/layout/PageHeader.vue'
import NoZoneAlert from '@/Components/zones/NoZoneAlert.vue'
import { useGeneralSupervisorScope } from '@/composables/useGeneralSupervisorScope'

// Lecture seule : ni décision, ni régularisation, ni contrôle de présence.
const { sites, isLoading, hasLoaded, hasNoZone, teamName } = useGeneralSupervisorScope({ teams: true })
</script>

<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <PageHeader>
      <template #title>Sessions</template>
      <template #description>Pointages des agents sur les sites des missions de vos zones.</template>
      <template #actions><span /></template>
    </PageHeader>
    <NoZoneAlert v-if="hasNoZone" />
    <v-progress-linear v-if="isLoading && !hasLoaded" indeterminate color="primary" />
    <AttendanceTable v-else-if="sites.length" :sites="sites" :team-name="teamName" />
    <v-card v-else-if="!hasNoZone"><AppEmptyState icon="mdi-map-marker-off-outline" title="Aucun site" description="Les missions de vos zones n’ont pas encore de site." /></v-card>
  </div>
</template>
