<script setup lang="ts">
import { useRouter } from 'vue-router'

import PageHeader from '@/Components/layout/PageHeader.vue'
import MissionTable from '@/Components/missions/MissionTable.vue'
import NoZoneAlert from '@/Components/zones/NoZoneAlert.vue'
import { useGeneralSupervisorScope } from '@/composables/useGeneralSupervisorScope'
import type { Mission } from '@/types/administrator'

const router = useRouter()
const { missions, isLoading, hasNoZone, zoneName } = useGeneralSupervisorScope()
const viewMission = (mission: Mission) => router.push({ name: 'general-supervisor-mission-details', params: { missionId: mission.id } })
</script>

<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <PageHeader>
      <template #title>Missions</template>
      <template #description>Missions des zones qui vous sont confiées, en lecture seule.</template>
      <template #actions><span /></template>
    </PageHeader>
    <NoZoneAlert v-if="hasNoZone" />
    <MissionTable
      :missions="missions"
      :loading="isLoading"
      :zone-name="(mission) => zoneName(mission.zoneId)"
      title="Missions de mes zones"
      description="Cliquez sur une mission pour voir ses sites, ses équipes, ses agents et leurs pointages."
      :show-actions="false"
      row-clickable
      @view="viewMission"
    />
  </div>
</template>
