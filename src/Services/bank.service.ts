import { apiClient } from './api-client'
import { idempotencyHeaders } from './request-headers'

import type { BankListQuery, BankListResponse, BankResponse, CreateBankRequest, UpdateBankRequest } from '@/types/payroll'

/** Catalogue des banques et opérateurs mobile money : tenu par l'opérateur, lu par l'administrateur. */
export const bankService = {
  /** Opérateur : banques actives par défaut, `status: 'ARCHIVED'` pour les archivées. */
  async listPlatform(query: BankListQuery = {}): Promise<BankResponse[]> {
    const response = await apiClient.get<BankListResponse>('/platform/banks', { params: query })
    return response.data.items
  },

  async create(payload: CreateBankRequest): Promise<BankResponse> {
    const response = await apiClient.post<BankResponse>('/platform/banks', payload, { headers: idempotencyHeaders() })
    return response.data
  },

  async update(id: string, payload: UpdateBankRequest): Promise<BankResponse> {
    const response = await apiClient.patch<BankResponse>(`/platform/banks/${id}`, payload, { headers: idempotencyHeaders() })
    return response.data
  },

  async archive(id: string): Promise<BankResponse> {
    const response = await apiClient.post<BankResponse>(`/platform/banks/${id}/archive`, undefined, { headers: idempotencyHeaders() })
    return response.data
  },

  async restore(id: string): Promise<BankResponse> {
    const response = await apiClient.post<BankResponse>(`/platform/banks/${id}/restore`, undefined, { headers: idempotencyHeaders() })
    return response.data
  },

  /** Administrateur : banques actives, pour la fiche employé (ouvert sans le module Paie). */
  async listActive(): Promise<BankResponse[]> {
    const response = await apiClient.get<BankListResponse>('/banks')
    return response.data.items
  },
}
