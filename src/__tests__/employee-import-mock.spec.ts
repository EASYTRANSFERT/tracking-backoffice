import { setupServer } from 'msw/node'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { employeeImportHandlers } from '@/mocks/employee-import-handlers'
import type { EmployeeImportReport } from '@/types/employee-import'
import type { TenantResponse } from '@/types/platform'
import type { TeamResponse } from '@/types/team'
import type { UserResponse } from '@/types/user'

const base = 'http://mock.test'
const account = (id: string, phone: string, role: UserResponse['roles'][number]): UserResponse => ({ id, matricule: `EMP-${id}`, names: id, phone, roles: [role], status: 'ACTIVE', createdAt: '', updatedAt: '' })
const users = [account('admin', '+2250700000001', 'ADMIN'), account('supervisor', '+2250700000002', 'SUPERVISOR'), account('operator', '+2250700000003', 'OPERATOR')]
const teams: TeamResponse[] = [{ id: 'team-1', name: 'Équipe Nord', createdAt: '', updatedAt: '' }]
const tenants = [{ id: 'company-solibra', status: 'ACTIVE', modules: [] }, { id: 'client', status: 'ACTIVE', modules: ['TRACKING'] }, { id: 'ended', status: 'TERMINATED' }] as unknown as TenantResponse[]
const problem = (status: number, code: string, detail: string) => Response.json({ status, code, detail }, { status })
const server = setupServer(...employeeImportHandlers((path) => `${base}${path}`, problem, { tenants: () => tenants, users: () => users, teams: () => teams, sites: () => [] }))

// Corps multipart écrit à la main : le FormData de jsdom ne passe pas par le fetch de Node.
const boundary = 'employees-test'
const header = 'Nom;Prénoms;Téléphone (+225 ...);Email;FONCTION;Équipe;Matricule'
const send = (rows: string[], { path = '/users/import', caller = 'admin', head = header } = {}) => fetch(`${base}${path}`, {
  method: 'POST',
  headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}`, Authorization: `Bearer mock-access-token-${caller}` },
  body: [`--${boundary}`, 'Content-Disposition: form-data; name="file"; filename="employes.csv"', 'Content-Type: text/csv', '', [head, ...rows].join('\n'), `--${boundary}--`, ''].join('\r\n'),
})
const reasons = (report: EmployeeImportReport) => report.rejected.map((row) => [row.rowNumber, row.reason])

describe('employee import mock', () => {
  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
  afterAll(() => server.close())

  it('previews, creates the employees and their team, then refuses the same file', async () => {
    const rows = ["KONE;Awa;07 00 00 00 10;;Chef d'équipe;Plateau;", 'TRAORE;Issa;0700000011;;Agent;PLATEAU;EMP-9', 'YAO;Paul;+2250700000012;echec@test.ci;Superviseur;;']
    const preview = await (await send(rows, { path: '/users/import?dryRun=true' })).json() as EmployeeImportReport
    expect(preview).toMatchObject({ read: 3, valid: 3, rejected: [], teamsToCreate: ['Plateau'], applied: false, created: [] })
    expect(users).toHaveLength(3)

    const done = await (await send(rows)).json() as EmployeeImportReport
    expect(done.applied).toBe(true)
    expect(done.created.map((item) => [item.names, item.role, item.photoRequired])).toEqual([['Awa KONE', 'TEAM_LEAD', true], ['Issa TRAORE', 'AGENT', true], ['Paul YAO', 'SUPERVISOR', false]])
    expect(done.invitationsFailed).toEqual([done.created[2]!.userId])
    expect(users).toHaveLength(6)
    expect(teams[0]).toMatchObject({ name: 'Plateau', leadUserId: done.created[0]!.userId })
    expect(done.created[1]!.teamId).toBe(teams[0]!.id)

    const again = await send(rows)
    expect(again.status).toBe(422)
    expect(reasons(await again.json() as EmployeeImportReport)).toEqual([[2, 'PHONE_ALREADY_USED'], [3, 'PHONE_ALREADY_USED'], [4, 'PHONE_ALREADY_USED']])
  })

  it('reads dryRun=false as a preview, like the API', async () => {
    const response = await send(['A;B;0700000020;;Agent;;'], { path: '/users/import?dryRun=false' })
    expect(await response.json()).toMatchObject({ applied: false, created: [] })
  })

  it('rejects lines with their row number, blank lines included in the count', async () => {
    const rows = ['A;B;0700000030;;Agent;Inconnue;', ';;;;;;', 'A;B;0700000031;;Superviseur;;', 'A;B;0700000032;;Superviseur général;;', 'A;B;0700000033;;Administrateur;;', 'A;B;12;;Agent;;']
    const preview = await (await send(rows, { path: '/users/import?dryRun=true' })).json() as EmployeeImportReport
    expect(reasons(preview)).toEqual([[2, 'TEAM_UNKNOWN'], [4, 'EMAIL_REQUIRED'], [5, 'ROLE_MODULE_DISABLED'], [6, 'ROLE_NOT_ASSIGNABLE'], [7, 'PHONE_UNREADABLE']])
  })

  it('lists missing columns', async () => {
    const response = await send(['A;Agent'], { head: 'Nom;Fonction' })
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: 'EMPLOYEE_IMPORT_FILE_INVALID', missing: ['firstName', 'phone'] })
  })

  it('reserves each route: USERS_CREATE for a supervisor, the operator for a client company', async () => {
    const row = ['A;B;0700000040;;Superviseur général;;']
    expect((await send(row, { caller: 'supervisor' })).status).toBe(403)
    expect((await send(row, { path: '/platform/tenants/client/users/import' })).status).toBe(403)
    expect((await send(row, { path: '/platform/tenants/unknown/users/import', caller: 'operator' })).status).toBe(404)
    expect((await send(row, { path: '/platform/tenants/ended/users/import', caller: 'operator' })).status).toBe(409)
    const before = users.length
    expect(await (await send(row, { path: '/platform/tenants/client/users/import', caller: 'operator' })).json()).toMatchObject({ applied: true })
    expect(users).toHaveLength(before)
  })
})
