import { setupServer } from 'msw/node'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { MOCK_PAYROLL_TENANT_ID, payrollHandlers } from '@/mocks/payroll-handlers'
import type { BankDetailsImportReport, BankResponse } from '@/types/payroll'
import type { TenantResponse } from '@/types/platform'
import type { UserResponse } from '@/types/user'

const base = 'http://mock.test'
const tenants = [{ id: MOCK_PAYROLL_TENANT_ID, name: 'Solibra', modules: ['PAYROLL'] }] as TenantResponse[]
const users = [{ id: 'u1', matricule: 'EMP-1', names: 'Awa Koné', phone: '+2250700000001', roles: ['AGENT'], status: 'ACTIVE', createdAt: '', updatedAt: '' }] as UserResponse[]
const problem = (status: number, code: string, detail: string) => Response.json({ status, code, detail }, { status })
const server = setupServer(...payrollHandlers((path) => `${base}${path}`, problem, {
  tenants: () => tenants, users: () => users, teams: () => [{ id: 'team-1', name: 'Nord' }] as never, periods: () => [],
}))

// Corps multipart écrit à la main : le FormData de jsdom ne passe pas par le fetch de Node.
const boundary = 'payroll-test'
const csv = (rows: string[]) => [
  `--${boundary}`,
  'Content-Disposition: form-data; name="file"; filename="comptes.csv"',
  'Content-Type: text/csv',
  '',
  ['telephone;matricule;compte;banque', ...rows].join('\n'),
  `--${boundary}--`,
  '',
].join('\r\n')
const importFile = (rows: string[], dryRun: boolean) => fetch(`${base}/payroll/bank-details/import${dryRun ? '?dryRun=true' : ''}`, {
  method: 'POST', body: csv(rows), headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
})

describe('payroll mock', () => {
  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
  afterAll(() => server.close())

  it('reports rejected rows in a dry run, and refuses the whole file when applied', async () => {
    const rows = ['+2250700000001;EMP-1;CI032;B.O.A', '+2250700000009;;CI040;OM', '+2250700000001;EMP-1;CI033;Inconnue']
    const report = await (await importFile(rows, true)).json() as BankDetailsImportReport
    expect(report).toMatchObject({ read: 3, matched: 1, applied: false })
    expect(report.rejected.map((row) => [row.rowNumber, row.reason])).toEqual([[3, 'PHONE_UNKNOWN'], [4, 'PHONE_DUPLICATED_IN_FILE']])

    const refused = await importFile(rows, false)
    expect(refused.status).toBe(422)
    expect(await refused.json()).toMatchObject({ code: 'BANK_DETAILS_IMPORT_REJECTED' })
    expect(users[0]!.accountNumber).toBeUndefined()
  })

  it('applies a clean file, matching the bank by its code', async () => {
    const response = await importFile(['+2250700000001;EMP-1;CI032;b.o.a'], false)
    expect(await response.json()).toMatchObject({ matched: 1, applied: true })
    expect(users[0]).toMatchObject({ accountNumber: 'CI032', bankId: 'bnk_mock_boa' })
  })

  it('refuses a taken bank name, and payroll routes once the module is cut', async () => {
    const taken = await fetch(`${base}/platform/banks`, { method: 'POST', body: JSON.stringify({ name: 'Nouvelle', code: 'BOA', kind: 'BANK' }) })
    expect(taken.status).toBe(409)
    const archived = await (await fetch(`${base}/platform/banks?status=ARCHIVED`)).json() as { items: BankResponse[] }
    expect(archived.items.map((item) => item.code)).toEqual(['BICICI'])

    await fetch(`${base}/platform/tenants/${MOCK_PAYROLL_TENANT_ID}/modules`, { method: 'PUT', body: JSON.stringify({ modules: [] }) })
    const rates = await fetch(`${base}/payroll/team-rates`)
    expect(rates.status).toBe(403)
    expect(await rates.json()).toMatchObject({ code: 'TENANT_MODULE_DISABLED' })
  })
})
