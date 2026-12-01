<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { storeToRefs } from 'pinia'

import PageHeader from '@/Components/layout/PageHeader.vue'
import AppEmptyState from '@/Components/common/AppEmptyState.vue'
import UserAvatar from '@/Components/users/UserAvatar.vue'
import { supervisorRights } from '@/config/supervisor-rights'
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
const allGranted = (userId: string) => supervisorRights.every((right) => isGranted(userId, right.key))
const toggleAll = (userId: string, value: boolean | null) => supervisorRights.forEach((right) => toggle(userId, right.key, value))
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
              <th class="sticky-col min-w-[240px]">Superviseur</th>
              <th v-for="right in supervisorRights" :key="right.key" class="min-w-[120px] text-center">
                <v-tooltip :text="right.description" location="top">
                  <template #activator="{ props: tip }"><span v-bind="tip" class="cursor-help">{{ right.title }}</span></template>
                </v-tooltip>
              </th>
              <th class="min-w-[90px] text-center">Tous</th>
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
              <td v-for="right in supervisorRights" :key="right.key" class="text-center">
                <v-checkbox-btn class="justify-center" color="primary" :model-value="isGranted(user.id, right.key)" :aria-label="`${right.title} pour ${user.firstName} ${user.lastName}`" @update:model-value="toggle(user.id, right.key, $event)" />
              </td>
              <td class="text-center">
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
</style>
