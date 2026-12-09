import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { bankService } from '@/Services/bank.service'
import { payrollService } from '@/Services/payroll.service'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useTenantModulesStore } from '@/stores/tenant-modules.store'
import { openDownload } from '@/utils/download'
import {
  mergeTeamRates,
  PAYROLL_MODULE,
  readRejectedBankDetailsReport,
  teamsWithoutRate,
  type TeamRateRow,
} from '@/utils/payroll'
import type { BankDetailsImportReport, BankResponse } from '@/types/payroll'

/**
 * Module Paie de l'administrateur, et catalogue des banques qu'il lit pour la fiche employé.
 * Le module n'existe pour l'entreprise que si `modules` de GET /platform/tenants/{id} contient PAYROLL ;
 * une route qui répond 403 TENANT_MODULE_DISABLED le masque aussi, jusqu'au prochain chargement de l'entreprise.
 * L'état du module est tenu par le store `tenant-modules`, commun à tous les modules.
 */
export const usePayrollStore = defineStore('payroll', () => {
  const modules = useTenantModulesStore()
  /** Le menu Paie n'apparaît que si l'entreprise est chargée et que le module y est activé. */
  const isEnabled = computed(() => modules.isEnabled(PAYROLL_MODULE))
  /** Module coupé, d'après l'entreprise chargée ou une réponse 403 de l'API. */
  const isDisabled = computed(() => modules.isDisabled(PAYROLL_MODULE))

  // Une réponse sans module, venant d'une route /payroll, compte pour la Paie ; avec module, le module indiqué.
  async function guarded<T>(task: () => Promise<T>): Promise<T> {
    try {
      return await task()
    } catch (error) {
      modules.reportError(error, PAYROLL_MODULE)
      throw error
    }
  }

  // --- Catalogue des banques (fiche employé, sans le module) ---
  const banks = ref<BankResponse[]>([])
  const banksLoaded = ref(false)
  const isLoadingBanks = ref(false)

  async function loadBanks(force = false) {
    if (banksLoaded.value && !force) return banks.value
    isLoadingBanks.value = true
    try {
      banks.value = await bankService.listActive()
      banksLoaded.value = true
      return banks.value
    } finally {
      isLoadingBanks.value = false
    }
  }

  const findBank = (id?: string | null) => (id ? banks.value.find((bank) => bank.id === id) : undefined)

  // --- Taux journaliers ---
  const teamRates = ref<TeamRateRow[]>([])
  const isLoadingRates = ref(false)
  const missingRates = computed(() => teamsWithoutRate(teamRates.value))

  async function loadTeamRates() {
    isLoadingRates.value = true
    try {
      const [teams, rates] = await Promise.all([
        useAdministratorStore().loadTeamOptions(),
        guarded(() => payrollService.listTeamRates()),
      ])
      teamRates.value = mergeTeamRates(teams, rates)
      return teamRates.value
    } finally {
      isLoadingRates.value = false
    }
  }

  async function setTeamRate(teamId: string, dailyRate: number) {
    const saved = await guarded(() => payrollService.setTeamRate(teamId, { dailyRate }))
    teamRates.value = teamRates.value.map((row) => row.teamId === teamId ? { ...row, dailyRate: saved.dailyRate, updatedAt: saved.updatedAt } : row)
    return saved
  }

  // --- Import des coordonnées bancaires ---
  /** Simulation (dryRun) puis application. Un fichier refusé (422) renvoie quand même son rapport ligne par ligne. */
  async function importBankDetails(file: File, dryRun: boolean): Promise<BankDetailsImportReport> {
    try {
      const report = await guarded(() => payrollService.importBankDetails(file, dryRun))
      // Les fiches employé déjà chargées doivent montrer les nouvelles coordonnées.
      if (report.applied && report.matched > 0) await useAdministratorStore().loadDirectory(true).catch(() => undefined)
      return report
    } catch (error) {
      const report = readRejectedBankDetailsReport(error)
      if (report) return report
      throw error
    }
  }

  // --- Fiches de paie ---
  async function downloadSheet(periodId: string) {
    const file = await guarded(() => payrollService.downloadSheet(periodId))
    const url = URL.createObjectURL(file.blob)
    openDownload(url, file.filename)
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
    return file.filename
  }

  // L'état du module (coupé ou non) vit dans le store tenant-modules, remis à zéro au rechargement de l'entreprise.
  function resetData() {
    banks.value = []
    banksLoaded.value = false
    teamRates.value = []
  }

  return {
    isEnabled, isDisabled,
    banks, isLoadingBanks, loadBanks, findBank,
    teamRates, isLoadingRates, missingRates, loadTeamRates, setTeamRate,
    importBankDetails, downloadSheet,
    resetData,
  }
})
