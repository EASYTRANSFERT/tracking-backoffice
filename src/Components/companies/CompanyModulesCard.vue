<script setup lang="ts">
import { ref } from 'vue'

import AppSectionCard from '@/Components/common/AppSectionCard.vue'
import { useOperatorStore } from '@/stores/operator.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { getApiErrorMessage } from '@/utils/api-error'
import { hasModule, PAYROLL_MODULE, TENANT_MODULE_LABELS, TRACKING_MODULE } from '@/utils/tenant-modules'
import type { Company } from '@/types/operator'
import type { TenantModule } from '@/types/tenant-module'

/**
 * Modules optionnels de l'entreprise, facturés à part : c'est l'opérateur qui les active.
 * Chaque interrupteur envoie la liste complète des modules (PUT /platform/tenants/{id}/modules) :
 * basculer l'un ne coupe jamais l'autre.
 */
const props = defineProps<{ company: Company }>()

const store = useOperatorStore()
const feedback = useUiFeedbackStore()
/** Un seul appel à la fois : deux bascules simultanées partiraient de la même liste et s'écraseraient. */
const saving = ref<TenantModule | null>(null)

interface ModuleOption {
  module: TenantModule
  title: string
  description: string
  /** Avertissement avant de couper le module. */
  cutWarning: (companyName: string) => string
}

const options: ModuleOption[] = [
  {
    module: PAYROLL_MODULE,
    title: 'Gestion de Paie',
    description: 'Taux journaliers des équipes, import des numéros de compte et fiches de paie Excel.',
    cutWarning: (name) => `Le menu Paie disparaîtra du back-office de ${name}. Les taux journaliers et les coordonnées bancaires des employés sont conservés : ils réapparaîtront si vous réactivez le module.`,
  },
  {
    module: TRACKING_MODULE,
    title: 'Zones et suivi en direct',
    description: 'Zones (communes), superviseurs généraux, horaires de suivi et positions des chefs d’équipe sur la carte.',
    cutWarning: () => 'Les superviseurs généraux ne verront plus rien et le suivi sur téléphone s’arrête. Les données sont conservées.',
  },
]

const isOn = (module: TenantModule) => hasModule(props.company.modules, module)

async function toggle(option: ModuleOption, value: boolean | null) {
  const enabled = Boolean(value)
  const label = TENANT_MODULE_LABELS[option.module]
  if (enabled === isOn(option.module) || saving.value) return
  if (!enabled && !await feedback.askConfirmation({
    title: `Couper le module ${label} ?`,
    message: option.cutWarning(props.company.legalName),
    confirmText: 'Couper le module',
  })) return
  saving.value = option.module
  try {
    await store.setCompanyModule(props.company.id, option.module, enabled)
    feedback.success(enabled ? `Module ${label} activé.` : `Module ${label} coupé. Les données sont conservées.`)
  } catch (error) {
    feedback.error(getApiErrorMessage(error, enabled ? `Impossible d’activer le module ${label}.` : `Impossible de couper le module ${label}.`))
  } finally {
    saving.value = null
  }
}
</script>

<template>
  <AppSectionCard title="Modules" description="Fonctions optionnelles, facturées à part" icon="mdi-puzzle-outline">
    <div class="grid gap-5">
      <div v-for="option in options" :key="option.module" class="flex items-start justify-between gap-4">
        <div>
          <p class="font-semibold text-[#252830]">{{ option.title }}</p>
          <p class="mt-1 text-xs leading-5 text-[#747985]">{{ option.description }}</p>
        </div>
        <v-switch
          :model-value="isOn(option.module)"
          color="primary"
          inset
          hide-details
          density="compact"
          :loading="saving === option.module ? 'primary' : false"
          :disabled="Boolean(saving)"
          :aria-label="`Module ${TENANT_MODULE_LABELS[option.module]}`"
          @update:model-value="toggle(option, $event)"
        />
      </div>
    </div>
    <p class="mt-4 flex gap-2 text-xs leading-5 text-[#747985]">
      <v-icon icon="mdi-information-outline" size="16" class="mt-0.5" />
      <span>Couper un module le retire du back-office de l’entreprise sans rien effacer : ses données sont conservées et réapparaissent à la réactivation.</span>
    </p>
  </AppSectionCard>
</template>
