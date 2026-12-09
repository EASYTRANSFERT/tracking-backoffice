import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'

import { useAuthStore } from '@/stores/auth.store'
import { hasModule, PAYROLL_MODULE, readDisabledModule, TRACKING_MODULE } from '@/utils/tenant-modules'
import type { TenantModule } from '@/types/tenant-module'

/**
 * Seule source de « module actif ? » pour l'entreprise connectée (Paie, Zones et suivi en direct).
 * Un module est utilisable s'il figure dans `modules` de GET /platform/tenants/{id} et qu'aucune
 * route n'a répondu 403 TENANT_MODULE_DISABLED pour lui depuis le chargement de l'entreprise.
 * Les réponses 403 sont remontées ici par un intercepteur de l'API (main.ts) et par les stores.
 */
export const useTenantModulesStore = defineStore('tenant-modules', () => {
  const auth = useAuthStore()
  const disabledByServer = ref<TenantModule[]>([])
  const tenantModules = computed(() => auth.tenant?.modules)

  // L'entreprise relue (nouvelle session, module réactivé) fait de nouveau foi.
  watch(() => auth.tenant, () => { disabledByServer.value = [] }, { flush: 'sync' })

  /** Module utilisable : l'entreprise est chargée, le module y est activé et l'API ne l'a pas refusé. */
  const isEnabled = (module: TenantModule) => !disabledByServer.value.includes(module) && hasModule(tenantModules.value, module)

  /**
   * Module coupé, d'après l'entreprise chargée ou une réponse 403 de l'API. Différent de `!isEnabled` :
   * tant que l'entreprise n'est pas connue (chargement, superviseur général sans accès à
   * GET /platform/tenants/{id}), seule une réponse 403 dit que le module est coupé.
   */
  const isDisabled = (module: TenantModule) =>
    disabledByServer.value.includes(module) || (Boolean(auth.tenant) && !hasModule(tenantModules.value, module))

  function markDisabled(module: TenantModule) {
    if (!disabledByServer.value.includes(module)) disabledByServer.value = [...disabledByServer.value, module]
  }

  /**
   * Retient le module d'une réponse 403 TENANT_MODULE_DISABLED (`extensions.module`, ou le premier niveau).
   * Sans module dans la réponse, `fallback` (le module de la route appelée) est retenu, s'il est donné.
   * Renvoie le module coupé, ou null si l'erreur n'est pas celle-là.
   */
  function reportError(error: unknown, fallback?: TenantModule): TenantModule | null {
    const disabled = readDisabledModule(error)
    if (disabled === null) return null
    const module = disabled ?? fallback
    if (!module) return null
    markDisabled(module)
    return module
  }

  function reset() { disabledByServer.value = [] }

  const payrollEnabled = computed(() => isEnabled(PAYROLL_MODULE))
  const payrollDisabled = computed(() => isDisabled(PAYROLL_MODULE))
  const trackingEnabled = computed(() => isEnabled(TRACKING_MODULE))
  const trackingDisabled = computed(() => isDisabled(TRACKING_MODULE))

  return { isEnabled, isDisabled, markDisabled, reportError, reset, payrollEnabled, payrollDisabled, trackingEnabled, trackingDisabled }
})
