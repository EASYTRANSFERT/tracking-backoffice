import { usePermissionStore } from '@/stores/permission.store'

import type { PermissionKey } from '@/types/permission'

/**
 * Vérification unique des droits délégués pour les pages : `can('MISSIONS_CREATE')`.
 * Vrai pour l'administrateur ; pour un superviseur ou un superviseur général, selon GET /permissions/me.
 * Réactif : un bouton apparaît dès que les droits du compte sont chargés.
 */
export function usePermissions() {
  const store = usePermissionStore()
  const can = (key: PermissionKey) => store.can(key)
  return { can }
}
