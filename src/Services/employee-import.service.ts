import { apiClient } from './api-client'
import { idempotencyHeaders } from './request-headers'

import type { EmployeeImportReport } from '@/types/employee-import'

/** Collection visée par l'import : l'entreprise du compte connecté, ou une entreprise cliente (opérateur). */
export const COMPANY_USERS_URL = '/users'
export const tenantUsersUrl = (tenantId: string) => `/platform/tenants/${tenantId}/users`

export const employeeImportService = {
  /**
   * Création d'employés à partir d'un classeur (.xlsx ou .csv), envoyé en multipart sous le champ `file`.
   * Aperçu : `?dryRun=true`, sans clé d'idempotence. Import réel : jamais de paramètre `dryRun`, même à `false`
   * (l'API le lirait comme `true`), et une clé neuve (celle de l'aperçu ferait renvoyer sa réponse sans rien créer).
   */
  async importFile(usersUrl: string, file: File, dryRun: boolean): Promise<EmployeeImportReport> {
    const body = new FormData()
    body.append('file', file)
    const response = await apiClient.post<EmployeeImportReport>(`${usersUrl}/import`, body, {
      params: dryRun ? { dryRun: true } : undefined,
      headers: dryRun ? undefined : idempotencyHeaders(),
    })
    return response.data
  },

  /** Nouveau lien de choix du mot de passe ; le précédent cesse de valoir. */
  async resendInvitation(usersUrl: string, userId: string): Promise<void> {
    await apiClient.post(`${usersUrl}/${userId}/invitation`, undefined, { headers: idempotencyHeaders() })
  },
}
