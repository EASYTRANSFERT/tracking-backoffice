import { apiClient } from './api-client'

import type {
  MyPermissionsResponse,
  PermissionCatalogResponse,
  PermissionGrantsResponse,
  PermissionHolderListQuery,
  PermissionHolderPageResponse,
  SetPermissionGrantsRequest,
} from '@/types/permission'

/**
 * Droits délégués : catalogue, lignes et enregistrement de « Gestion des droits » (administrateur),
 * et droits du compte connecté (tous les profils du back-office).
 */
export const permissionService = {
  async catalog(): Promise<PermissionCatalogResponse> {
    const response = await apiClient.get<PermissionCatalogResponse>('/permissions/catalog')
    return response.data
  },

  async listGrants(query: PermissionHolderListQuery = {}): Promise<PermissionHolderPageResponse> {
    const response = await apiClient.get<PermissionHolderPageResponse>('/permissions/grants', { params: query })
    return response.data
  },

  /** Ré-authentification récente exigée (STEP_UP_REQUIRED). Tout ou rien : un compte refusé fait tout refuser. */
  async setGrants(payload: SetPermissionGrantsRequest): Promise<PermissionGrantsResponse> {
    const response = await apiClient.put<PermissionGrantsResponse>('/permissions/grants', payload)
    return response.data
  },

  async mine(): Promise<MyPermissionsResponse> {
    const response = await apiClient.get<MyPermissionsResponse>('/permissions/me')
    return response.data
  },
}
