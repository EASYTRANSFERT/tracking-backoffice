<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'

import PageHeader from '@/Components/layout/PageHeader.vue'
import EmployeeImportPanel from '@/Components/users/EmployeeImportPanel.vue'
import { tenantUsersUrl } from '@/Services/employee-import.service'
import { useOperatorStore } from '@/stores/operator.store'
import { hasModule, TRACKING_MODULE } from '@/utils/tenant-modules'

const route = useRoute()
const store = useOperatorStore()
const companyId = computed(() => route.params.companyId as string)
const company = computed(() => store.getCompanyById(companyId.value))
const trackingEnabled = computed(() => hasModule(company.value?.modules, TRACKING_MODULE))
// L'état des modules peut dater ; sans réponse, l'import reste possible et l'API tranche.
onMounted(() => { store.refreshCompany(companyId.value).catch(() => undefined) })
</script>

<template>
  <div class="mx-auto w-full max-w-[1250px]">
    <PageHeader>
      <template #title>Importer des employés</template>
      <template #description>{{ company ? `Personnel de ${company.legalName}` : 'Personnel de l’entreprise cliente' }}, à partir d’un fichier Excel ou CSV.</template>
      <template #actions><v-btn variant="text" prepend-icon="mdi-arrow-left" :to="{ name: 'company-details', params: { companyId } }">Retour à l’entreprise</v-btn></template>
    </PageHeader>
    <EmployeeImportPanel :key="companyId" :users-url="tenantUsersUrl(companyId)" :tracking-enabled="trackingEnabled" />
  </div>
</template>
