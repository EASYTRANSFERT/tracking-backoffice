import { AxiosError, type AxiosResponse } from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { bankService } from '@/Services/bank.service'
import { payrollService } from '@/Services/payroll.service'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useAuthStore } from '@/stores/auth.store'
import { useBankStore } from '@/stores/bank.store'
import { usePayrollStore } from '@/stores/payroll.store'
import { mapUser } from '@/stores/mappers'
import {
  bankDetailsChanges,
  bankDetailsForCreate,
  bankDetailsReasonLabel,
  filenameFromDisposition,
  groupBankOptions,
  hasModule,
  isBankNameTaken,
  isModuleDisabledError,
  mergeTeamRates,
  parseDailyRate,
  readRejectedBankDetailsReport,
  teamsWithoutRate,
  toggledModules,
} from '@/utils/payroll'
import type { BankResponse } from '@/types/payroll'
import type { TenantResponse } from '@/types/platform'
import type { UserResponse } from '@/types/user'

const bank = (id: string, name: string, code: string, kind: BankResponse['kind'], status: BankResponse['status'] = 'ACTIVE'): BankResponse => ({
  id, name, code, kind, country: 'CI', status, createdAt: '2026-11-01T08:00:00.000Z', updatedAt: '2026-11-01T08:00:00.000Z',
})

const apiError = (status: number, data: unknown) =>
  new AxiosError('failed', 'ERR_BAD_REQUEST', undefined, undefined, { status, data } as AxiosResponse)

describe('bank details import reasons', () => {
  it('translates every reason the API can send', () => {
    for (const reason of ['PHONE_UNREADABLE', 'PHONE_UNKNOWN', 'PHONE_DUPLICATED_IN_FILE', 'MATRICULE_MISMATCH', 'ACCOUNT_EMPTY', 'ACCOUNT_TOO_LONG', 'BANK_EMPTY', 'BANK_UNKNOWN']) {
      expect(bankDetailsReasonLabel(reason)).not.toBe(reason)
    }
    expect(bankDetailsReasonLabel('MATRICULE_MISMATCH')).toBe('Le matricule ne correspond pas à celui de l’employé')
    expect(bankDetailsReasonLabel('ACCOUNT_TOO_LONG')).toContain('64')
  })

  it('shows an unknown reason as is', () => {
    expect(bankDetailsReasonLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW')
  })

  it('reads the line-by-line report of a 422 BANK_DETAILS_IMPORT_REJECTED', () => {
    const rejected = [{ rowNumber: 3, reason: 'BANK_UNKNOWN', phone: '+2250700000000', matricule: 'EMP-1', accountNumber: 'X', bank: 'ZZZ' }]
    const report = readRejectedBankDetailsReport(apiError(422, { code: 'BANK_DETAILS_IMPORT_REJECTED', read: 4, matched: 3, rejected }))
    expect(report).toEqual({ read: 4, matched: 3, unchanged: 0, rejected, applied: false })
    expect(readRejectedBankDetailsReport(apiError(400, { code: 'BANK_DETAILS_IMPORT_FILE_INVALID' }))).toBeNull()
  })
})

describe('team rates', () => {
  const teams = [{ id: 'tea_b', name: 'Plateau' }, { id: 'tea_a', name: 'Cocody' }, { id: 'tea_c', name: 'abobo' }]

  it('crosses every team with the rates that exist, and flags the teams without one', () => {
    const rows = mergeTeamRates(teams, [
      { teamId: 'tea_b', dailyRate: 5000, currency: 'XOF', updatedAt: '2026-12-01T08:00:00.000Z' },
      { teamId: 'tea_gone', dailyRate: 9000, currency: 'XOF', updatedAt: '2026-12-01T08:00:00.000Z' },
    ])
    expect(rows.map((row) => [row.teamName, row.dailyRate])).toEqual([['abobo', null], ['Cocody', null], ['Plateau', 5000]])
    expect(teamsWithoutRate(rows).map((row) => row.teamId)).toEqual(['tea_c', 'tea_a'])
  })

  it('keeps a rate of zero as a fixed rate', () => {
    const rows = mergeTeamRates([{ id: 'tea_a', name: 'A' }], [{ teamId: 'tea_a', dailyRate: 0, currency: 'XOF', updatedAt: '' }])
    expect(teamsWithoutRate(rows)).toEqual([])
  })

  it('accepts whole FCFA amounts within the API bounds only', () => {
    expect(parseDailyRate('5 000')).toBe(5000)
    expect(parseDailyRate(0)).toBe(0)
    expect(parseDailyRate('12.5')).toBeNull()
    expect(parseDailyRate('-1')).toBeNull()
    expect(parseDailyRate('')).toBeNull()
    expect(parseDailyRate('10000001')).toBeNull()
  })
})

describe('bank options', () => {
  it('groups banks then mobile money, sorted by name, without an empty group', () => {
    const items = groupBankOptions([
      bank('bnk_3', 'Orange Money', 'OM', 'MOBILE_MONEY'),
      bank('bnk_1', 'Société Générale', 'SGCI', 'BANK'),
      bank('bnk_2', 'Bank of Africa', 'B.O.A', 'BANK'),
      bank('bnk_4', 'Wave', 'Wave', 'MOBILE_MONEY'),
    ])
    expect(items).toEqual([
      { type: 'subheader', title: 'Banques' },
      { title: 'Bank of Africa (B.O.A)', value: 'bnk_2' },
      { title: 'Société Générale (SGCI)', value: 'bnk_1' },
      { type: 'subheader', title: 'Mobile Money' },
      { title: 'Orange Money (OM)', value: 'bnk_3' },
      { title: 'Wave', value: 'bnk_4' },
    ])
    expect(groupBankOptions([bank('bnk_3', 'Orange Money', 'OM', 'MOBILE_MONEY')])[0]).toEqual({ type: 'subheader', title: 'Mobile Money' })
  })
})

describe('employee bank details payloads', () => {
  it('sends only the filled fields at creation', () => {
    expect(bankDetailsForCreate({ accountNumber: '  CI032 01009  ', bankId: '' })).toEqual({ accountNumber: 'CI032 01009' })
    expect(bankDetailsForCreate({})).toEqual({})
  })

  it('sends null to clear a field, and nothing for an unchanged one', () => {
    expect(bankDetailsChanges({ accountNumber: 'CI032', bankId: 'bnk_1' }, { accountNumber: '', bankId: 'bnk_1' })).toEqual({ accountNumber: null })
    expect(bankDetailsChanges({ accountNumber: 'CI032', bankId: 'bnk_1' }, { accountNumber: 'CI032', bankId: null })).toEqual({ bankId: null })
    expect(bankDetailsChanges({}, { accountNumber: 'CI040', bankId: 'bnk_2' })).toEqual({ accountNumber: 'CI040', bankId: 'bnk_2' })
    expect(bankDetailsChanges({}, { accountNumber: ' ', bankId: undefined })).toEqual({})
  })

  it('maps the bank details of a user', () => {
    const user = mapUser({ id: 'u1', matricule: 'M1', names: 'Awa Koné', phone: '+2250700000000', roles: ['AGENT'], status: 'ACTIVE', createdAt: '', updatedAt: '', accountNumber: 'CI032', bankId: 'bnk_1' } as UserResponse)
    expect(user).toMatchObject({ accountNumber: 'CI032', bankId: 'bnk_1' })
  })
})

describe('modules', () => {
  it('reads the modules of the company', () => {
    expect(hasModule(['PAYROLL'], 'PAYROLL')).toBe(true)
    expect(hasModule([], 'PAYROLL')).toBe(false)
    expect(hasModule(undefined, 'PAYROLL')).toBe(false)
  })

  it('builds the full list for PUT /platform/tenants/{id}/modules', () => {
    expect(toggledModules([], 'PAYROLL', true)).toEqual(['PAYROLL'])
    expect(toggledModules(['PAYROLL'], 'PAYROLL', true)).toEqual(['PAYROLL'])
    expect(toggledModules(['PAYROLL'], 'PAYROLL', false)).toEqual([])
    expect(toggledModules(undefined, 'PAYROLL', false)).toEqual([])
  })

  it('recognises the module and name-taken refusals', () => {
    expect(isModuleDisabledError(apiError(403, { code: 'TENANT_MODULE_DISABLED' }))).toBe(true)
    expect(isModuleDisabledError(apiError(403, { code: 'FORBIDDEN' }))).toBe(false)
    expect(isBankNameTaken(apiError(409, { code: 'BANK_NAME_TAKEN' }))).toBe(true)
  })

  it('reads the file name of the payroll sheet', () => {
    expect(filenameFromDisposition('attachment; filename="fiche-de-paie-plateau.xlsx"')).toBe('fiche-de-paie-plateau.xlsx')
    expect(filenameFromDisposition("attachment; filename*=UTF-8''fiche%20%C3%A9quipe.xlsx")).toBe('fiche équipe.xlsx')
    expect(filenameFromDisposition(undefined)).toBeNull()
  })
})

describe('payroll store', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  const tenant = (modules: TenantResponse['modules']) => ({ id: 't1', name: 'ACME', modules }) as TenantResponse

  it('shows the module only when the company has PAYROLL', () => {
    const auth = useAuthStore()
    const store = usePayrollStore()
    expect(store.isEnabled).toBe(false)
    expect(store.isDisabled).toBe(false)
    auth.tenant = tenant(['PAYROLL'])
    expect(store.isEnabled).toBe(true)
    auth.tenant = tenant([])
    expect(store.isEnabled).toBe(false)
    expect(store.isDisabled).toBe(true)
  })

  it('hides the module after a 403 TENANT_MODULE_DISABLED', async () => {
    useAuthStore().tenant = tenant(['PAYROLL'])
    vi.spyOn(useAdministratorStore(), 'loadTeamOptions').mockResolvedValue([])
    vi.spyOn(payrollService, 'listTeamRates').mockRejectedValue(apiError(403, { code: 'TENANT_MODULE_DISABLED' }))
    const store = usePayrollStore()
    await expect(store.loadTeamRates()).rejects.toBeInstanceOf(AxiosError)
    expect(store.isEnabled).toBe(false)
    expect(store.isDisabled).toBe(true)
  })

  it('returns the report of a rejected import instead of failing', async () => {
    const rejected = [{ rowNumber: 2, reason: 'PHONE_UNKNOWN', phone: '+2250100000000', matricule: '', accountNumber: 'A', bank: 'OM' }]
    vi.spyOn(payrollService, 'importBankDetails').mockRejectedValue(apiError(422, { code: 'BANK_DETAILS_IMPORT_REJECTED', read: 1, matched: 0, rejected }))
    const report = await usePayrollStore().importBankDetails(new File(['x'], 'comptes.csv'), false)
    expect(report).toMatchObject({ applied: false, rejected })
  })

  it('updates the rate of one team', async () => {
    vi.spyOn(useAdministratorStore(), 'loadTeamOptions').mockResolvedValue([{ id: 'tea_a', name: 'A', createdAt: '', updatedAt: '' }])
    vi.spyOn(payrollService, 'listTeamRates').mockResolvedValue([])
    const put = vi.spyOn(payrollService, 'setTeamRate').mockResolvedValue({ teamId: 'tea_a', dailyRate: 5000, currency: 'XOF', updatedAt: 'now' })
    const store = usePayrollStore()
    await store.loadTeamRates()
    expect(store.missingRates).toHaveLength(1)
    await store.setTeamRate('tea_a', 5000)
    expect(put).toHaveBeenCalledWith('tea_a', { dailyRate: 5000 })
    expect(store.missingRates).toHaveLength(0)
  })
})

describe('bank store', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  it('patches only the changed fields, and moves an archived bank to its tab', async () => {
    const boa = bank('bnk_1', 'Bank of Africa', 'BOA', 'BANK')
    vi.spyOn(bankService, 'listPlatform').mockResolvedValue([boa])
    const patch = vi.spyOn(bankService, 'update').mockResolvedValue({ ...boa, code: 'B.O.A' })
    vi.spyOn(bankService, 'archive').mockResolvedValue({ ...boa, code: 'B.O.A', status: 'ARCHIVED' })
    const store = useBankStore()
    await store.loadBanks('ACTIVE')

    await store.updateBank(boa, { name: 'Bank of Africa', code: ' B.O.A ', kind: 'BANK', country: 'ci' })
    expect(patch).toHaveBeenCalledWith('bnk_1', { code: 'B.O.A' })

    await store.archiveBank('bnk_1')
    expect(store.banksByStatus.ACTIVE).toEqual([])
    expect(store.banksByStatus.ARCHIVED.map((item) => item.id)).toEqual(['bnk_1'])
  })

  it('sends nothing when nothing changed', async () => {
    const boa = bank('bnk_1', 'Bank of Africa', 'BOA', 'BANK')
    const patch = vi.spyOn(bankService, 'update')
    await useBankStore().updateBank(boa, { name: 'Bank of Africa', code: 'BOA', kind: 'BANK', country: 'CI' })
    expect(patch).not.toHaveBeenCalled()
  })
})
