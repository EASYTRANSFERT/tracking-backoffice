import { computed } from 'vue'

import { usePermissions } from '@/composables/usePermissions'
import { useAuthStore } from '@/stores/auth.store'

/**
 * Qui voit « Importer des employés ».
 * - Dans son entreprise : l'administrateur (par son rôle, sa liste de droits est vide) et le superviseur qui a USERS_CREATE.
 * - Dans une entreprise cliente : l'opérateur seul.
 * `isDelegated` : l'import est limité aux agents et chefs d'équipe de ses équipes, sans création d'équipe.
 */
export function useEmployeeImportAccess() {
  const auth = useAuthStore()
  const { can } = usePermissions()
  const canImportEmployees = computed(() => can('USERS_CREATE'))
  const canImportTenantEmployees = computed(() => auth.activeRole === 'operator')
  const isDelegated = computed(() => auth.activeRole === 'supervisor' || auth.activeRole === 'generalSupervisor')
  return { canImportEmployees, canImportTenantEmployees, isDelegated }
}
