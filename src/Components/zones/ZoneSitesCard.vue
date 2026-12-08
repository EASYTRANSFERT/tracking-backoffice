<script setup lang="ts">
import { ref, watch } from 'vue'

import AppStatusChip from '@/Components/AppStatusChip.vue'
import AppDataTable, { type AppDataTableColumn } from '@/Components/common/AppDataTable.vue'
import AppTableFooter from '@/Components/common/AppTableFooter.vue'
import { useCursorPages } from '@/composables/useCursorPages'
import { zoneService } from '@/Services/zone.service'
import { getApiErrorMessage } from '@/utils/api-error'
import { SITE_KIND_IN_ZONE_LABELS, zoneSitesQuery, type ZoneSiteStatusFilter } from '@/utils/site-zone'
import type { SiteResponse } from '@/types/site'

/**
 * Sites d'une zone (GET /zones/{id}/sites) : ceux qui portent eux-mêmes ce zoneId, bornés au périmètre
 * de l'appelant. Pagination par curseur côté serveur, filtre par statut.
 */
const props = defineProps<{
  zoneId: string
  missionName: (missionId?: string | null) => string
  teamName: (teamId?: string) => string
}>()
const emit = defineEmits<{ view: [site: SiteResponse] }>()

const PAGE_SIZE = 20
const status = ref<ZoneSiteStatusFilter>('all')
const statusItems = [{ title: 'Tous les statuts', value: 'all' }, { title: 'Actifs', value: 'ACTIVE' }, { title: 'Archivés', value: 'ARCHIVED' }]
const error = ref<string | null>(null)

const pages = useCursorPages<SiteResponse>((cursor) => zoneService.listSites(props.zoneId, zoneSitesQuery(status.value, cursor, PAGE_SIZE)))
const { items: sites, page, hasNext, hasPrevious, isLoading } = pages

async function load(move: 'first' | 'next' | 'previous' = 'first') {
  error.value = null
  try { await pages[move]() } catch (caught) { error.value = getApiErrorMessage(caught, 'Impossible de charger les sites de cette zone.') }
}
watch([() => props.zoneId, status], () => load(), { immediate: true })

const columns: AppDataTableColumn[] = [
  { key: 'name', title: 'Site' },
  { key: 'kind', title: 'Type', class: 'w-32' },
  { key: 'mission', title: 'Mission', cellClass: 'text-sm text-[#535865]' },
  { key: 'team', title: 'Équipe', cellClass: 'text-sm text-[#535865]' },
  { key: 'status', title: 'Statut', class: 'w-32' },
]
</script>

<template>
  <AppDataTable
    :items="sites"
    :columns="columns"
    :paginate="false"
    :loading="isLoading"
    title="Sites"
    subtitle="Sites rattachés à cette zone."
    label="sites"
    table-class="min-w-[760px]"
    clickable
    empty-icon="mdi-map-marker-off-outline"
    empty-title="Aucun site"
    :empty-description="status === 'all' ? 'Aucun site n’est rattaché à cette zone.' : 'Aucun site ne correspond à ce statut.'"
    @click:row="emit('view', $event)"
  >
    <template #filters>
      <v-select v-model="status" :items="statusItems" density="compact" hide-details aria-label="Statut des sites" class="sm:max-w-[200px]" />
    </template>
    <template #cell-name="{ item: site }">
      <div class="flex min-h-14 items-center gap-3">
        <v-avatar color="red-lighten-5" rounded="lg" size="36"><v-icon :icon="site.kind === 'SECTION' ? 'mdi-vector-polyline' : 'mdi-map-marker-outline'" color="primary" size="20" /></v-avatar>
        <div>
          <p class="font-semibold text-[#292d38]">{{ site.name }}</p>
          <p class="text-xs text-[#848484]">{{ site.address || site.locationDescription || '—' }}</p>
        </div>
      </div>
    </template>
    <template #cell-kind="{ item: site }">
      <v-chip size="small" variant="tonal" :color="site.kind === 'SECTION' ? 'info' : 'secondary'" :prepend-icon="site.kind === 'SECTION' ? 'mdi-vector-polyline' : 'mdi-vector-triangle'">{{ SITE_KIND_IN_ZONE_LABELS[site.kind ?? 'AREA'] }}</v-chip>
    </template>
    <template #cell-mission="{ item: site }">{{ missionName(site.missionId) }}</template>
    <template #cell-team="{ item: site }">{{ teamName(site.teamId) }}</template>
    <template #cell-status="{ item: site }"><AppStatusChip :status="site.status === 'ACTIVE' ? 'active' : 'inactive'" /></template>
    <template #footer>
      <v-alert v-if="error" type="error" variant="tonal" class="mx-5 my-3" :text="error" />
      <AppTableFooter
        v-if="sites.length || hasPrevious"
        mode="cursor"
        :page="page"
        :page-count="1"
        :start="1"
        :end="sites.length"
        label="sites"
        :has-next="hasNext && !isLoading"
        :has-previous="hasPrevious && !isLoading"
        @next="load('next')"
        @previous="load('previous')"
      />
    </template>
  </AppDataTable>
</template>
