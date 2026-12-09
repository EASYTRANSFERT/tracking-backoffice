import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'

import { bankService } from '@/Services/bank.service'
import { payrollService } from '@/Services/payroll.service'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useAuthStore } from '@/stores/auth.store'
import { openDownload } from '@/utils/download'
import {
  hasModule,
  isModuleDisabledError,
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
 */
export const usePayrollStore = defineStore('payroll', () => {
  const auth = useAuthStore()

  const disabledByServer = ref(false)
  const tenantModules = computed(() => auth.tenant?.modules)
  /** Le menu Paie n'apparaît que si l'entreprise est chargée et que le module y est activé. */
  const isEnabled = computed(() => !disabledByServer.value && hasModule(tenantModules.value, PAYROLL_MODULE))
  /** Module coupé, d'après l'entreprise chargée ou une réponse 403 de l'API. */
  const isDisabled = computed(() => disabledByServer.value || (Boolean(auth.tenant) && !hasModule(tenantModules.value, PAYROLL_MODULE)))

  // L'entreprise relue (nouvelle session, module réactivé) fait de nouveau foi.
  watch(() => auth.tenant, () => { disabledByServer.value = false })

  async function guarded<T>(task: () => Promise<T>): Promise<T> {
    try {
      return await task()
    } catch (error) {
      if (isModuleDisabledError(error)) disabledByServer.value = true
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

  function resetData() {
    disabledByServer.value = false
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
