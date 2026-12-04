<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { storeToRefs } from 'pinia'

import PageHeader from '@/Components/layout/PageHeader.vue'
import AppEmptyState from '@/Components/common/AppEmptyState.vue'
import UserAvatar from '@/Components/users/UserAvatar.vue'
import { supervisorRightKeys, supervisorRightModules } from '@/config/supervisor-rights'
import { useAdministratorStore } from '@/stores/administrator.store'
import { matchesSearch } from '@/utils/search'

/**
 * Écran seul : les cases ne sont ni lues ni enregistrées auprès de l'API, qui ne gère pas encore les droits.
 * La logique viendra avec le modèle défini côté serveur.
 */
const administratorStore = useAdministratorStore()
const { supervisors, isDirectoryLoading } = storeToRefs(administratorStore)
const search = ref('')
const loadFailed = ref(false)
/** Droits cochés à l'écran, par superviseur. */
const granted = reactive<Record<string, Record<string, boolean>>>({})

onMounted(() => administratorStore.loadDirectory().catch(() => { loadFailed.value = true }))

const rows = computed(() => [...supervisors.value]
  .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, 'fr'))
  .filter((user) => matchesSearch(search.value, `${user.firstName} ${user.lastName}`, user.email)))

const rightsOf = (userId: string) => (granted[userId] ??= {})
const isGranted = (userId: string, key: string) => Boolean(granted[userId]?.[key])
const toggle = (userId: string, key: string, value: boolean | null) => { rightsOf(userId)[key] = Boolean(value) }
const allGranted = (userId: string) => supervisorRightKeys.every((key) => isGranted(userId, key))
const toggleAll = (userId: string, value: boolean | null) => supervisorRightKeys.forEach((key) => toggle(userId, key, value))
</script>

<template>
  <div class="mx-auto w-full max-w-[1200px]">
    <PageHeader>
      <template #title>Gestion des droits</template>
      <template #description>Choisissez les actions que chaque superviseur peut réaliser dans le back-office.</template>
      <template #actions><v-btn variant="text" prepend-icon="mdi-arrow-left" :to="{ name: 'admin-settings' }">Retour</v-btn></template>
    </PageHeader>

    <v-alert class="mb-6" type="info" variant="tonal" text="Écran en préparation : les droits cochés ne sont pas encore enregistrés." />

    <v-card>
      <v-card-title class="flex flex-wrap items-center gap-3 px-6 py-5">
        <v-avatar color="red-lighten-5" rounded="lg"><v-icon icon="mdi-shield-account-outline" color="primary" /></v-avatar>
        <div class="flex-1"><h2 class="text-base font-bold">Superviseurs</h2><p class="mt-1 text-xs font-normal text-[#747985]">{{ rows.length }} superviseur{{ rows.length > 1 ? 's' : '' }}</p></div>
        <v-text-field v-model="search" class="max-w-[280px]" density="compact" prepend-inner-icon="mdi-magnify" placeholder="Rechercher un superviseur" hide-details clearable />
      </v-card-title>
      <v-divider />

      <v-progress-linear v-if="isDirectoryLoading && !supervisors.length" indeterminate color="primary" />
      <AppEmptyState v-else-if="loadFailed && !supervisors.length" icon="mdi-alert-circle-outline" title="Superviseurs indisponibles" description="La liste des superviseurs n’a pas pu être chargée." />
      <AppEmptyState v-else-if="!rows.length" icon="mdi-account-tie-outline" title="Aucun superviseur" :description="search ? 'Aucun superviseur ne correspond à cette recherche.' : 'Créez un compte superviseur depuis la page Employés pour lui attribuer des droits.'" />

      <div v-else class="overflow-x-auto">
        <v-table class="rights-table" density="comfortable">
          <thead>
            <tr>
              <th rowspan="2" class="sticky-col min-w-[240px]">Superviseur</th>
              <th v-for="module in supervisorRightModules" :key="module.key" :colspan="module.actions.length" class="module-start text-center !h-10">{{ module.title }}</th>
              <th rowspan="2" class="module-start min-w-[80px] text-center">Tous</th>
            </tr>
            <tr>
              <template v-for="module in supervisorRightModules" :key="module.key">
                <th v-for="(action, index) in module.actions" :key="action.key" class="action-head min-w-[88px] text-center !h-9" :class="{ 'module-start': index === 0 }">
                  <v-tooltip :text="action.description" location="top">
                    <template #activator="{ props: tip }"><span v-bind="tip" class="cursor-help">{{ action.label }}</span></template>
                  </v-tooltip>
                </th>
              </template>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in rows" :key="user.id">
              <td class="sticky-col">
                <div class="flex items-center gap-3 py-2">
                  <UserAvatar :user="user" :size="34" />
                  <div class="min-w-0">
                    <p class="truncate font-medium">{{ user.firstName }} {{ user.lastName }}</p>
                    <p class="truncate text-xs text-[#747985]">{{ user.email || user.phone }}</p>
                  </div>
                </div>
              </td>
              <template v-for="module in supervisorRightModules" :key="module.key">
                <td v-for="(action, index) in module.actions" :key="action.key" class="text-center" :class="{ 'module-start': index === 0 }">
                  <v-checkbox-btn class="justify-center" color="primary" :model-value="isGranted(user.id, `${module.key}.${action.key}`)" :aria-label="`${action.description} — ${user.firstName} ${user.lastName}`" @update:model-value="toggle(user.id, `${module.key}.${action.key}`, $event)" />
                </td>
              </template>
              <td class="module-start text-center">
                <v-checkbox-btn class="justify-center" color="primary" :model-value="allGranted(user.id)" :aria-label="`Tous les droits pour ${user.firstName} ${user.lastName}`" @update:model-value="toggleAll(user.id, $event)" />
              </td>
            </tr>
          </tbody>
        </v-table>
      </div>
    </v-card>

    <div class="mt-6 flex justify-end">
      <v-btn color="primary" variant="flat" prepend-icon="mdi-content-save-outline" disabled>Enregistrer</v-btn>
    </div>
  </div>
</template>

<style scoped>
.rights-table .sticky-col {
  position: sticky;
  left: 0;
  z-index: 1;
  background: rgb(var(--v-theme-surface));
}

/* Un filet discret sépare les modules ; les actions d'un même module restent groupées. */
.rights-table .module-start {
  border-left: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.rights-table .action-head {
  font-size: 12px;
  font-weight: 400;
  color: rgb(var(--v-theme-secondary));
}
</style>
