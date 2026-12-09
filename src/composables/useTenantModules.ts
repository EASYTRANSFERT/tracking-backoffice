import { storeToRefs } from 'pinia'

import { useTenantModulesStore } from '@/stores/tenant-modules.store'
import { moduleDisabledMessage, TRACKING_MODULE } from '@/utils/tenant-modules'
import type { TenantModule } from '@/types/tenant-module'

/** Message affiché quand « Zones et suivi en direct » est coupé. */
export const TRACKING_DISABLED_MESSAGE = moduleDisabledMessage(TRACKING_MODULE)

/**
 * Modules optionnels utilisables par l'entreprise connectée (menu, champs, pages) :
 * façade du store `tenant-modules`, seule source de « module actif ? ».
 */
export function useTenantModules() {
  const store = useTenantModulesStore()
  const { payrollEnabled, payrollDisabled, trackingEnabled, trackingDisabled } = storeToRefs(store)
  const hasModule = (module: TenantModule) => store.isEnabled(module)
  const isModuleDisabled = (module: TenantModule) => store.isDisabled(module)
  return { hasModule, isModuleDisabled, payrollEnabled, payrollDisabled, trackingEnabled, trackingDisabled, trackingDisabledMessage: TRACKING_DISABLED_MESSAGE }
}
