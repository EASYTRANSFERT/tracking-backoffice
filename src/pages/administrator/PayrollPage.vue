<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import PageHeader from '@/Components/layout/PageHeader.vue'
import PayrollBankDetailsImport from '@/Components/payroll/PayrollBankDetailsImport.vue'
import PayrollSheets from '@/Components/payroll/PayrollSheets.vue'
import PayrollTeamRates from '@/Components/payroll/PayrollTeamRates.vue'

type PayrollTab = 'rates' | 'bank-details' | 'sheets'
const tabs: { value: PayrollTab; title: string; icon: string }[] = [
  { value: 'rates', title: 'Taux journaliers', icon: 'mdi-cash-clock' },
  { value: 'bank-details', title: 'Import des comptes', icon: 'mdi-file-upload-outline' },
  { value: 'sheets', title: 'Fiches de paie', icon: 'mdi-file-excel-outline' },
]

const route = useRoute()
const router = useRouter()
// Module coupé (entreprise chargée ou 403 TENANT_MODULE_DISABLED) : le menu disparaît, et DashboardLayout
// remplace la page par « Module Paie non activé » (meta.requiredModule de la route).

// L'onglet est dans l'adresse (?tab=) : un lien ou un rechargement y ramène.
const tab = computed<PayrollTab>({
  get: () => tabs.some((item) => item.value === route.query.tab) ? route.query.tab as PayrollTab : 'rates',
  set: (value) => { router.replace({ query: { ...route.query, tab: value } }) },
})
</script>

<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <PageHeader>
      <template #title>Paie</template>
      <template #description>Taux journaliers des équipes, numéros de compte des employés et fiches de paie Excel.</template>
    </PageHeader>

    <v-tabs v-model="tab" color="primary" class="mb-6">
      <v-tab v-for="item in tabs" :key="item.value" :value="item.value" :prepend-icon="item.icon">{{ item.title }}</v-tab>
    </v-tabs>
    <PayrollTeamRates v-if="tab === 'rates'" />
    <PayrollBankDetailsImport v-else-if="tab === 'bank-details'" />
    <PayrollSheets v-else @open-rates="tab = 'rates'" />
  </div>
</template>
