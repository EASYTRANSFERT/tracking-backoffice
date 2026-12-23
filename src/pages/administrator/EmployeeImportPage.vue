<script setup lang="ts">
import PageHeader from '@/Components/layout/PageHeader.vue'
import EmployeeImportPanel from '@/Components/users/EmployeeImportPanel.vue'
import { useEmployeeImportAccess } from '@/composables/useEmployeeImportAccess'
import { useTenantModules } from '@/composables/useTenantModules'
import { COMPANY_USERS_URL } from '@/Services/employee-import.service'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'

const store = useAdministratorStore()
const feedback = useUiFeedbackStore()
const { trackingEnabled } = useTenantModules()
const { canImportEmployees, isDelegated } = useEmployeeImportAccess()

const userRoute = (userId: string) => ({ name: 'admin-user-details', params: { userId } })

/** Les comptes sont créés : un échec de l'actualisation ne doit pas passer pour un échec de l'import. */
async function refreshLists() {
  try { await Promise.all([store.loadDirectory(true), store.loadTeamOptions()]) }
  catch { feedback.warning('Employés créés, mais les listes n’ont pas pu être actualisées : rechargez la page.') }
}
</script>

<template>
  <div class="mx-auto w-full max-w-[1250px]">
    <PageHeader>
      <template #title>Importer des employés</template>
      <template #description>Créez plusieurs employés d’un coup à partir d’un fichier Excel ou CSV.</template>
      <template #actions><v-btn variant="text" prepend-icon="mdi-arrow-left" :to="{ name: 'admin-users' }">Retour aux employés</v-btn></template>
    </PageHeader>
    <EmployeeImportPanel v-if="canImportEmployees" :users-url="COMPANY_USERS_URL" :tracking-enabled="trackingEnabled" :delegated="isDelegated" :user-route="userRoute" @imported="refreshLists" />
    <v-alert v-else type="error" variant="tonal" text="Vous n'avez pas le droit d'importer des employés" />
  </div>
</template>
