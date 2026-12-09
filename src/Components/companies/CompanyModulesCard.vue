<script setup lang="ts">
import { computed, ref } from 'vue'

import AppSectionCard from '@/Components/common/AppSectionCard.vue'
import { useOperatorStore } from '@/stores/operator.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { getApiErrorMessage } from '@/utils/api-error'
import { hasModule, PAYROLL_MODULE } from '@/utils/payroll'
import type { Company } from '@/types/operator'

/** Modules optionnels de l'entreprise, facturés à part : c'est l'opérateur qui les active. */
const props = defineProps<{ company: Company }>()

const store = useOperatorStore()
const feedback = useUiFeedbackStore()
const saving = ref(false)
const payrollEnabled = computed(() => hasModule(props.company.modules, PAYROLL_MODULE))

async function togglePayroll(value: boolean | null) {
  const enabled = Boolean(value)
  if (enabled === payrollEnabled.value || saving.value) return
  if (!enabled && !await feedback.askConfirmation({
    title: 'Couper le module Paie ?',
    message: `Le menu Paie disparaîtra du back-office de ${props.company.legalName}. Les taux journaliers et les coordonnées bancaires des employés sont conservés : ils réapparaîtront si vous réactivez le module.`,
    confirmText: 'Couper le module',
  })) return
  saving.value = true
  try {
    await store.setCompanyModule(props.company.id, PAYROLL_MODULE, enabled)
    feedback.success(enabled ? 'Module Paie activé.' : 'Module Paie coupé. Les données sont conservées.')
  } catch (error) {
    feedback.error(getApiErrorMessage(error, enabled ? 'Impossible d’activer le module Paie.' : 'Impossible de couper le module Paie.'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppSectionCard title="Modules" description="Fonctions optionnelles, facturées à part" icon="mdi-puzzle-outline">
    <div class="flex items-start justify-between gap-4">
      <div>
        <p class="font-semibold text-[#252830]">Gestion de Paie</p>
        <p class="mt-1 text-xs leading-5 text-[#747985]">Taux journaliers des équipes, import des numéros de compte et fiches de paie Excel.</p>
      </div>
      <v-switch
        :model-value="payrollEnabled"
        color="primary"
        inset
        hide-details
        density="compact"
        :loading="saving ? 'primary' : false"
        :disabled="saving"
        aria-label="Module Paie"
        @update:model-value="togglePayroll"
      />
    </div>
    <p class="mt-4 flex gap-2 text-xs leading-5 text-[#747985]">
      <v-icon icon="mdi-information-outline" size="16" class="mt-0.5" />
      <span>Couper un module le retire du back-office de l’entreprise sans rien effacer : ses données sont conservées et réapparaissent à la réactivation.</span>
    </p>
  </AppSectionCard>
</template>
