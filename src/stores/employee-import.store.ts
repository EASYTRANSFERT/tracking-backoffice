import { defineStore } from 'pinia'

import { employeeImportService } from '@/Services/employee-import.service'
import { readRejectedEmployeeReport } from '@/utils/employee-import'
import type { EmployeeImportReport } from '@/types/employee-import'

/** Import d'employés par fichier, commun à l'entreprise et à l'opérateur : `usersUrl` désigne l'entreprise visée. */
export const useEmployeeImportStore = defineStore('employee-import', () => {
  /** Un fichier refusé en bloc (422) renvoie quand même son rapport ligne par ligne, pour l'afficher comme l'aperçu. */
  async function importEmployees(usersUrl: string, file: File, dryRun: boolean): Promise<EmployeeImportReport> {
    try {
      return await employeeImportService.importFile(usersUrl, file, dryRun)
    } catch (error) {
      const report = readRejectedEmployeeReport(error)
      if (report) return report
      throw error
    }
  }

  const resendInvitation = (usersUrl: string, userId: string) => employeeImportService.resendInvitation(usersUrl, userId)

  return { importEmployees, resendInvitation }
})
