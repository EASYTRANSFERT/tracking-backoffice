import { isAxiosError } from 'axios'

import { apiClient } from './api-client'
import { idempotencyHeaders } from './request-headers'

import { filenameFromDisposition } from '@/utils/payroll'
import type { BankDetailsImportReport, DownloadedFile, SetTeamPayRateRequest, TeamPayRateListResponse, TeamPayRateResponse } from '@/types/payroll'

/** Module Paie : chaque route répond 403 TENANT_MODULE_DISABLED si l'opérateur ne l'a pas activé. */
export const payrollService = {
  /** Seules les équipes dont le taux a été fixé figurent dans la réponse. */
  async listTeamRates(): Promise<TeamPayRateResponse[]> {
    const response = await apiClient.get<TeamPayRateListResponse>('/payroll/team-rates')
    return response.data.items
  },

  async setTeamRate(teamId: string, payload: SetTeamPayRateRequest): Promise<TeamPayRateResponse> {
    const response = await apiClient.put<TeamPayRateResponse>(`/payroll/team-rates/${teamId}`, payload, { headers: idempotencyHeaders() })
    return response.data
  },

  /**
   * Fiche de paie (xlsx) d'une période d'équipe. La route exige le jeton : pas de simple lien. En cas d'échec,
   * le corps d'erreur arrive lui aussi en blob : on le relit pour que `code` reste exploitable.
   */
  async downloadSheet(periodId: string): Promise<DownloadedFile> {
    try {
      const response = await apiClient.get<Blob>(`/payroll/periods/${periodId}/sheet`, { responseType: 'blob' })
      const disposition = response.headers?.['content-disposition'] as string | undefined
      return { blob: response.data, filename: filenameFromDisposition(disposition) ?? 'fiche-de-paie.xlsx' }
    } catch (error) {
      if (isAxiosError(error) && error.response?.data instanceof Blob) {
        error.response.data = await error.response.data.text().then((text) => JSON.parse(text) as unknown).catch(() => undefined)
      }
      throw error
    }
  },

  /**
   * Coordonnées bancaires des employés à partir d'un classeur (.xlsx ou .csv : téléphone, matricule,
   * numéro de compte, banque), envoyé en multipart sous le champ `file`.
   * dryRun : rend le rapport sans rien écrire.
   */
  async importBankDetails(file: File, dryRun: boolean): Promise<BankDetailsImportReport> {
    const body = new FormData()
    body.append('file', file)
    const response = await apiClient.post<BankDetailsImportReport>('/payroll/bank-details/import', body, {
      params: dryRun ? { dryRun: true } : undefined,
      headers: dryRun ? undefined : idempotencyHeaders(),
    })
    return response.data
  },
}
