import type { ApiUserRole, ApiUserStatus } from '@/types/user'

/** Droits délégués par l'administrateur à un superviseur ou un superviseur général (enum `Permission` de l'API). */
export type PermissionKey =
  | 'USERS_CREATE'
  | 'USERS_UPDATE'
  | 'TEAMS_CREATE'
  | 'TEAMS_UPDATE'
  | 'SITES_CREATE'
  | 'SITES_UPDATE'
  | 'MISSIONS_CREATE'
  | 'MISSIONS_UPDATE'
  | 'PERIODS_CLOSE'
  | 'PERIODS_REOPEN'
  | 'ADJUSTMENTS_VALIDATE'
  | 'DEVICES_REPLACE'
  | 'DEVICES_REVOKE'
  | 'AUDIT_READ'

/** Une colonne de « Gestion des droits » : groupe (« Missions »), action (« Créer ») et routes que le droit ouvre. */
export interface PermissionDefinitionResponse {
  key: PermissionKey
  group: string
  action: string
  routes: string[]
}

/** GET /permissions/catalog : colonnes dans leur ordre d'affichage, et rôles qui peuvent recevoir ces droits. */
export interface PermissionCatalogResponse {
  items: PermissionDefinitionResponse[]
  roles: ApiUserRole[]
}

/** Rôles qui peuvent recevoir des droits délégués. */
export type DelegableRole = Extract<ApiUserRole, 'SUPERVISOR' | 'GENERAL_SUPERVISOR'>

export interface PermissionHolderListQuery {
  search?: string
  role?: DelegableRole
  cursor?: string
  limit?: number
}

/** Une ligne de « Gestion des droits » : un compte superviseur et ses droits délégués. */
export interface PermissionHolderResponse {
  userId: string
  firstName: string
  lastName: string
  email?: string
  roles: ApiUserRole[]
  status: ApiUserStatus
  permissions: PermissionKey[]
}

export interface PermissionHolderPageResponse {
  items: PermissionHolderResponse[]
  nextCursor: string | null
}

/** Jeu complet des droits d'un compte : il remplace l'actuel (vide : tout retirer). */
export interface PermissionGrant {
  userId: string
  permissions: PermissionKey[]
}

export interface SetPermissionGrantsRequest {
  items: PermissionGrant[]
}

export interface PermissionGrantsResponse {
  items: PermissionHolderResponse[]
}

/** GET /permissions/me : droits délégués effectifs du compte connecté (vides pour un administrateur, déjà tout-puissant). */
export interface MyPermissionsResponse {
  roles: ApiUserRole[]
  permissions: PermissionKey[]
}
