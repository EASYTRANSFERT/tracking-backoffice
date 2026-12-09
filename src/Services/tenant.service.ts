import { apiClient } from './api-client'
import { idempotencyHeaders } from './request-headers'

import type {
  AssignTenantPlanRequest,
  CreateTenantRequest,
  CursorPage,
  CursorQuery,
  SuspendTenantRequest,
  TenantResponse,
  TenantSettings,
  UpdateTenantRequest,
} from '@/types/platform'
import type { SetTenantModulesRequest } from '@/types/tenant-module'
import type { CreateTenantUserRequest, UserResponse } from '@/types/user'

export const tenantService = {
  async list(query: CursorQuery = {}): Promise<CursorPage<TenantResponse>> {
    const response = await apiClient.get<CursorPage<TenantResponse>>('/platform/tenants', { params: query })
    return response.data
  },

  async findOne(id: string): Promise<TenantResponse> {
    const response = await apiClient.get<TenantResponse>(`/platform/tenants/${id}`)
    return response.data
  },

  // Lecture d'affichage (nom de l'entreprise) : un refus ne doit pas fermer la session.
  async findForProfile(id: string): Promise<TenantResponse> {
    const response = await apiClient.get<TenantResponse>(`/platform/tenants/${id}`, { skipAuthRefresh: true })
    return response.data
  },

  async create(payload: CreateTenantRequest): Promise<TenantResponse> {
    const response = await apiClient.post<TenantResponse>('/platform/tenants', payload, { headers: idempotencyHeaders() })
    return response.data
  },

  async update(id: string, payload: UpdateTenantRequest): Promise<TenantResponse> {
    const response = await apiClient.patch<TenantResponse>(`/platform/tenants/settings/${id}`, payload, { headers: idempotencyHeaders() })
    return response.data
  },

  /** Enregistre les paramètres : l'API répond avec le seul bloc de paramètres, pas avec l'entreprise. */
  async updateSettings(id: string, settings: TenantSettings): Promise<TenantSettings> {
    const response = await apiClient.patch<TenantSettings>(`/platform/tenants/settings/${id}`, { settings }, { headers: idempotencyHeaders() })
    return response.data
  },

  /** Ajoute ou remplace le logo (PNG, JPEG ou WebP, 2 Mo au plus) ; réservé à l'administrateur de l'entreprise. */
  async uploadLogo(id: string, file: File): Promise<TenantResponse> {
    const form = new FormData()
    form.append('logo', file)
    const response = await apiClient.put<TenantResponse>(`/platform/tenants/${id}/logo`, form, { headers: idempotencyHeaders() })
    return response.data
  },

  async removeLogo(id: string): Promise<TenantResponse> {
    const response = await apiClient.delete<TenantResponse>(`/platform/tenants/${id}/logo`, { headers: idempotencyHeaders() })
    return response.data
  },

  async activate(id: string): Promise<TenantResponse> {
    const response = await apiClient.post<TenantResponse>(`/platform/tenants/${id}/activate`, undefined, { headers: idempotencyHeaders() })
    return response.data
  },

  async suspend(id: string, payload: SuspendTenantRequest): Promise<TenantResponse> {
    const response = await apiClient.post<TenantResponse>(`/platform/tenants/${id}/suspend`, payload, { headers: idempotencyHeaders() })
    return response.data
  },

  async assignPlan(id: string, payload: AssignTenantPlanRequest): Promise<TenantResponse> {
    const response = await apiClient.put<TenantResponse>(`/platform/tenants/${id}/plan`, payload, { headers: idempotencyHeaders() })
    return response.data
  },

  /** Remplace la liste des modules optionnels ; une liste vide les coupe tous (les données sont conservées). */
  async setModules(id: string, payload: SetTenantModulesRequest): Promise<TenantResponse> {
    const response = await apiClient.put<TenantResponse>(`/platform/tenants/${id}/modules`, payload, { headers: idempotencyHeaders() })
    return response.data
  },

  async createUser(id: string, payload: CreateTenantUserRequest): Promise<UserResponse> {
    const response = await apiClient.post<UserResponse>(
      `/platform/tenants/${id}/users`,
      payload,
      { headers: idempotencyHeaders() },
    )

    return response.data
  },

  /** Nouveau lien de choix du mot de passe ; le précédent cesse de valoir. */
  async resendInvitation(id: string, userId: string): Promise<void> {
    await apiClient.post(`/platform/tenants/${id}/users/${userId}/invitation`, undefined, { headers: idempotencyHeaders() })
  },
}
