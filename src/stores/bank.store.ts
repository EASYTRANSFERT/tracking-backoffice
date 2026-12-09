import { ref } from 'vue'
import { defineStore } from 'pinia'

import { bankService } from '@/Services/bank.service'
import { changedFields } from '@/utils/payload'
import type { BankResponse, BankStatus, CreateBankRequest, UpdateBankRequest } from '@/types/payroll'

/** Catalogue des banques et opérateurs mobile money, tenu par l'opérateur KAYBIC. */
export const useBankStore = defineStore('bank', () => {
  const banksByStatus = ref<Record<BankStatus, BankResponse[]>>({ ACTIVE: [], ARCHIVED: [] })
  const loaded = ref<Record<BankStatus, boolean>>({ ACTIVE: false, ARCHIVED: false })
  const isLoading = ref(false)

  async function loadBanks(status: BankStatus, force = false) {
    if (loaded.value[status] && !force) return banksByStatus.value[status]
    isLoading.value = true
    try {
      // Sans paramètre, l'API rend les actives.
      banksByStatus.value[status] = await bankService.listPlatform(status === 'ARCHIVED' ? { status } : {})
      loaded.value[status] = true
      return banksByStatus.value[status]
    } finally {
      isLoading.value = false
    }
  }

  /** Place la banque dans la liste de son statut, et la retire de l'autre. */
  function place(bank: BankResponse) {
    for (const status of ['ACTIVE', 'ARCHIVED'] as const) {
      const others = banksByStatus.value[status].filter((item) => item.id !== bank.id)
      banksByStatus.value[status] = status === bank.status
        ? [bank, ...others].sort((left, right) => left.name.localeCompare(right.name, 'fr', { sensitivity: 'base' }))
        : others
    }
    return bank
  }

  async function createBank(input: CreateBankRequest) {
    return place(await bankService.create({ ...input, name: input.name.trim(), code: input.code.trim(), country: (input.country || 'CI').toUpperCase() }))
  }

  /** N'envoie que les champs modifiés ; rien de modifié, pas de requête. */
  async function updateBank(bank: BankResponse, input: CreateBankRequest) {
    const changes = changedFields<UpdateBankRequest>(bank, {
      name: input.name.trim(), code: input.code.trim(), kind: input.kind, country: (input.country || 'CI').toUpperCase(),
    })
    if (!Object.keys(changes).length) return bank
    return place(await bankService.update(bank.id, changes))
  }

  async function archiveBank(id: string) {
    return place(await bankService.archive(id))
  }

  async function restoreBank(id: string) {
    return place(await bankService.restore(id))
  }

  function resetData() {
    banksByStatus.value = { ACTIVE: [], ARCHIVED: [] }
    loaded.value = { ACTIVE: false, ARCHIVED: false }
  }

  return { banksByStatus, isLoading, loadBanks, createBank, updateBank, archiveBank, restoreBank, resetData }
})
