import { usePayrollStore } from '@/stores/payroll.store'
import type { TenantModule } from '@/types/payroll'

/**
 * Modules optionnels utilisables par l'entreprise connectée : présents dans `modules` de
 * GET /platform/tenants/{id}, et non refusés par l'API (403 TENANT_MODULE_DISABLED).
 */
export function useTenantModules() {
  const payroll = usePayrollStore()
  const hasModule = (module: TenantModule) => module === 'PAYROLL' ? payroll.isEnabled : false
  return { hasModule }
}
