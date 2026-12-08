<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import PageHeader from '@/Components/layout/PageHeader.vue'
import SiteTable from '@/Components/sites/SiteTable.vue'
import NoZoneAlert from '@/Components/zones/NoZoneAlert.vue'
import { useGeneralSupervisorScope } from '@/composables/useGeneralSupervisorScope'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useSupervisorStore } from '@/stores/supervisor.store'
import { useZoneStore } from '@/stores/zone.store'
import { nameOr } from '@/utils/people'
import { ALL_ZONES, filterSitesByZone, siteZoneName, zoneFilterItems } from '@/utils/site-zone'
import type { Site } from '@/types/administrator'

const router = useRouter()
const administratorStore = useAdministratorStore()
const supervisorStore = useSupervisorStore()
const { sites, isLoading, hasNoZone } = useGeneralSupervisorScope()

// Le superviseur d'un site est celui de sa mission.
const supervisorIdOf = (site: Site) => (site.missionId ? supervisorStore.getMissionById(site.missionId)?.supervisorUserId : undefined) ?? site.managerId
const supervisorName = (site: Site) => nameOr(administratorStore.findUser(supervisorIdOf(site)), 'Non renseigné')
watch(sites, (list) => { administratorStore.ensureUsers(list.map(supervisorIdOf)).catch(() => undefined) }, { immediate: true })

// Ses zones seulement (GET /zones est borné à son périmètre, chargé par useGeneralSupervisorScope) ; ses sites sont déjà tous chargés.
const zoneStore = useZoneStore()
const zoneFilter = ref(ALL_ZONES)
const zoneItems = computed(() => zoneFilterItems(zoneStore.activeZones))
const zoneName = (site: Site) => siteZoneName(site.zoneId, zoneStore.zones)
const displayedSites = computed(() => filterSitesByZone(sites.value, zoneFilter.value))

const view = (site: Site) => router.push({ name: 'general-supervisor-planning', query: { siteId: site.id } })
</script>

<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <PageHeader>
      <template #title>Sites</template>
      <template #description>Lieux d’intervention des missions de vos zones et leurs périmètres de pointage.</template>
      <template #actions><span /></template>
    </PageHeader>
    <NoZoneAlert v-if="hasNoZone" />
    <v-progress-linear v-if="isLoading" indeterminate color="primary" class="mb-4" />
    <SiteTable v-model:zone-id="zoneFilter" :sites="displayedSites" :supervisor-name="supervisorName" :zone-name="zoneName" :zone-items="zoneItems" readonly @view="view" />
  </div>
</template>
