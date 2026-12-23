import { AxiosError, type AxiosResponse } from 'axios'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createVuetify } from 'vuetify'

import EmployeeImportPanel from '@/Components/users/EmployeeImportPanel.vue'
import { useEmployeeImportAccess } from '@/composables/useEmployeeImportAccess'
import UsersPage from '@/pages/administrator/UsersPage.vue'
import { apiClient } from '@/Services/api-client'
import { COMPANY_USERS_URL, employeeImportService, tenantUsersUrl } from '@/Services/employee-import.service'
import { useAuthStore } from '@/stores/auth.store'
import { usePermissionStore } from '@/stores/permission.store'
import {
  columnLabel,
  EMPLOYEE_IMPORT_MAX_BYTES,
  employeeFileProblem,
  employeeImportErrorMessage,
  FILE_TOO_LARGE_MESSAGE,
  isImportConflict,
  isImportOutcomeUnknown,
  readRejectedEmployeeReport,
  REJECTION_LABELS,
  rejectionLabel,
} from '@/utils/employee-import'
import type { EmployeeImportReport, EmployeeRejection } from '@/types/employee-import'
import type { UserRole } from '@/types/roles'

const apiError = (status: number, data: unknown) =>
  new AxiosError('failed', 'ERR_BAD_REQUEST', undefined, undefined, { status, data } as AxiosResponse)
const file = (name = 'employes.csv') => new File(['Nom;Prénoms'], name)
const report = (overrides: Partial<EmployeeImportReport> = {}): EmployeeImportReport =>
  ({ read: 2, valid: 2, rejected: [], teamsToCreate: [], applied: false, created: [], invitationsSent: 0, invitationsFailed: [], ...overrides })
const rejection: EmployeeRejection = { rowNumber: 3, reason: 'TEAM_UNKNOWN', lastName: 'Koné', firstName: 'Awa', phone: '0700000001', role: 'Agent', team: 'Nord' }

const page = { template: '<div />' }
const testRouter = () => createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: page }, { path: '/fiche/:id', component: page }, ...['admin-user-import', 'admin-employee-import', 'admin-user-create'].map((name) => ({ path: `/${name}`, name, component: page }))],
})

beforeEach(() => { setActivePinia(createPinia()) })
afterEach(() => { vi.restoreAllMocks() })

describe('import request', () => {
  const spyPost = () => vi.spyOn(apiClient, 'post').mockResolvedValue({ data: report() })

  it('previews with dryRun=true, the file under `file`, and no hand-written Content-Type', async () => {
    const post = spyPost()
    const chosen = file()
    await employeeImportService.importFile(COMPANY_USERS_URL, chosen, true)
    const [url, body, config] = post.mock.calls[0]!
    expect(url).toBe('/users/import')
    expect((body as FormData).get('file')).toBe(chosen)
    expect(config?.params).toEqual({ dryRun: true })
    expect(Object.keys(config?.headers ?? {}).map((name) => name.toLowerCase())).not.toContain('content-type')
  })

  it('never sends dryRun on the real import, whatever its value', async () => {
    const post = spyPost()
    await employeeImportService.importFile(tenantUsersUrl('ten_1'), file(), false)
    const [url, , config] = post.mock.calls[0]!
    expect(url).toBe('/platform/tenants/ten_1/users/import')
    expect(apiClient.getUri({ url, params: config?.params })).not.toContain('dryRun')
  })

  it('never reuses an idempotency key between the preview and the imports', async () => {
    const post = spyPost()
    await employeeImportService.importFile(COMPANY_USERS_URL, file(), true)
    await employeeImportService.importFile(COMPANY_USERS_URL, file(), false)
    await employeeImportService.importFile(COMPANY_USERS_URL, file(), false)
    const keys = post.mock.calls.map(([, , config]) => (config?.headers as Record<string, string> | undefined)?.['Idempotency-Key'])
    expect(keys[0]).toBeUndefined()
    expect(keys[1]).toBeTruthy()
    expect(keys[2]).not.toBe(keys[1])
  })

  it('resends an invitation on the route of the targeted company', async () => {
    const post = spyPost()
    await employeeImportService.resendInvitation(COMPANY_USERS_URL, 'usr_1')
    await employeeImportService.resendInvitation(tenantUsersUrl('ten_1'), 'usr_1')
    expect(post.mock.calls.map(([url]) => url)).toEqual(['/users/usr_1/invitation', '/platform/tenants/ten_1/users/usr_1/invitation'])
  })
})

describe('labels and file check', () => {
  it('translates the 21 reasons of the API, and shows an unknown one as is', () => {
    expect(Object.keys(REJECTION_LABELS)).toHaveLength(21)
    expect(rejectionLabel('PHONE_ALREADY_USED')).toBe('Numéro déjà utilisé par un employé')
    expect(rejectionLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW')
  })

  it('keeps the unavailable e-mail reason neutral', () => {
    expect(rejectionLabel('EMAIL_UNAVAILABLE')).not.toMatch(/entreprise|existe|utilisée? par/i)
  })

  it('names the required columns in French', () => {
    expect(['lastName', 'firstName', 'phone', 'role'].map(columnLabel)).toEqual(['Nom', 'Prénoms', 'Téléphone', 'Fonction'])
  })

  it('checks extension and size before sending', () => {
    expect(employeeFileProblem({ name: 'Employés.XLSX', size: EMPLOYEE_IMPORT_MAX_BYTES })).toBeNull()
    expect(employeeFileProblem({ name: 'a.csv', size: EMPLOYEE_IMPORT_MAX_BYTES + 1 })).toBe(FILE_TOO_LARGE_MESSAGE)
    expect(employeeFileProblem({ name: 'a.xls', size: 10 })).toContain('.xlsx ou .csv')
    expect(employeeFileProblem({ name: 'a.csv', size: 0 })).toContain('vide')
  })
})

describe('call errors', () => {
  const message = (status: number, data: unknown) => employeeImportErrorMessage(apiError(status, data), 'Impossible de créer les employés')

  it('400: shows the detail, or the missing columns in French', () => {
    expect(message(400, { code: 'EMPLOYEE_IMPORT_FILE_INVALID', detail: 'Fichier illisible.' })).toBe('Fichier illisible.')
    const missing = message(400, { code: 'EMPLOYEE_IMPORT_FILE_INVALID', detail: "Colonnes introuvables dans l'en-tête : phone, role.", missing: ['phone', 'role'] })
    expect(missing).toContain('Téléphone, Fonction')
    expect(missing).not.toContain('role')
  })

  it('403, 404 and 413', () => {
    expect(message(403, { code: 'FORBIDDEN', detail: 'x' })).toBe("Vous n'avez pas le droit d'importer des employés")
    expect(message(404, { code: 'NOT_FOUND', detail: 'x' })).toBe('Entreprise introuvable')
    // Trop de lignes, taille refusée par l'API, ou réponse HTML d'un proxy : le statut seul décide.
    for (const data of [{ code: 'EMPLOYEE_IMPORT_FILE_INVALID', detail: 'x', rows: 6000 }, { code: 'INTERNAL_ERROR', detail: 'File too large' }, '<html>']) expect(message(413, data)).toBe(FILE_TOO_LARGE_MESSAGE)
  })

  it('409: shows the detail, and asks for a new preview only when a value was taken', () => {
    for (const code of ['USER_PHONE_TAKEN', 'USER_EMAIL_TAKEN', 'USER_MATRICULE_TAKEN', 'TEAM_NAME_TAKEN']) {
      expect(message(409, { code, detail: 'Redéposez le fichier.' })).toBe('Redéposez le fichier.')
      expect(isImportConflict(apiError(409, { code }))).toBe(true)
    }
    // Le corps porte alors le statut de l'entreprise à la place du statut HTTP.
    const terminated = { code: 'TENANT_STATUS_CONFLICT', status: 'TERMINATED', detail: 'Le contrat est résilié.' }
    expect(message(409, terminated)).toBe('Le contrat est résilié.')
    expect(isImportConflict(apiError(409, terminated))).toBe(false)
  })

  it('422: gives back the line-by-line report', () => {
    expect(readRejectedEmployeeReport(apiError(422, { code: 'EMPLOYEE_IMPORT_REJECTED', read: 2, valid: 1, rejected: [rejection] })))
      .toEqual(report({ valid: 1, rejected: [rejection] }))
    expect(readRejectedEmployeeReport(apiError(400, { code: 'EMPLOYEE_IMPORT_FILE_INVALID' }))).toBeNull()
  })

  it('does not know the outcome without a response, or on a 5xx', () => {
    expect(isImportOutcomeUnknown(new AxiosError('Network Error'))).toBe(true)
    expect(isImportOutcomeUnknown(apiError(502, ''))).toBe(true)
    expect(isImportOutcomeUnknown(apiError(409, {}))).toBe(false)
  })
})

describe('who can import', () => {
  function accessOf(role: UserRole, permissions: string[] = []) {
    useAuthStore().activeRole = role
    usePermissionStore().mine = permissions as never
    const { canImportEmployees, canImportTenantEmployees } = useEmployeeImportAccess()
    return [canImportEmployees.value, canImportTenantEmployees.value]
  }

  it('follows the role, then USERS_CREATE for a supervisor', () => {
    expect(accessOf('administrator')).toEqual([true, false])
    expect(accessOf('supervisor')).toEqual([false, false])
    expect(accessOf('supervisor', ['USERS_UPDATE'])).toEqual([false, false])
    expect(accessOf('supervisor', ['USERS_CREATE'])).toEqual([true, false])
    expect(accessOf('operator')).toEqual([false, true])
  })

  it('hides the button of the employees page without the right', () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { items: [], nextCursor: null } })
    const render = (role: UserRole, permissions: string[]) => {
      accessOf(role, permissions)
      return mount(UsersPage, { global: { plugins: [createVuetify(), testRouter()], stubs: { UserTable: true } } }).text()
    }
    expect(render('administrator', [])).toContain('Importer des employés')
    expect(render('supervisor', [])).not.toContain('Importer des employés')
    expect(render('supervisor', ['USERS_CREATE'])).toContain('Importer des employés')
  })
})

describe('import panel', () => {
  const created = [
    { rowNumber: 2, userId: 'usr_1', matricule: 'GEN-1', names: 'Awa Koné', role: 'AGENT' as const, photoRequired: true },
    { rowNumber: 3, userId: 'usr_2', matricule: 'GEN-2', names: 'Issa Traoré', role: 'SUPERVISOR' as const, photoRequired: false },
  ]
  const render = (props: object = {}) => mount(EmployeeImportPanel, {
    props: { usersUrl: COMPANY_USERS_URL, userRoute: (userId: string) => `/fiche/${userId}`, ...props },
    global: { plugins: [createVuetify(), testRouter()] },
  })
  async function choose(wrapper: ReturnType<typeof render>, chosen = file()) {
    await wrapper.get('[data-test="drop-zone"]').trigger('drop', { dataTransfer: { files: [chosen] } })
    await flushPromises()
  }
  const confirm = (wrapper: ReturnType<typeof render>) => wrapper.get('[data-test="confirm"]')

  it('previews, creates with the same file, then reports photos and failed invitations', async () => {
    const importFile = vi.spyOn(employeeImportService, 'importFile')
      .mockResolvedValueOnce(report({ teamsToCreate: ['Équipe Plateau'] }))
      .mockResolvedValueOnce(report({ applied: true, created, invitationsFailed: ['usr_2'] }))
    const resend = vi.spyOn(employeeImportService, 'resendInvitation').mockResolvedValue()
    const wrapper = render()
    const chosen = file()
    await choose(wrapper, chosen)
    expect(wrapper.text()).toContain('Équipe Plateau')
    expect(confirm(wrapper).text()).toBe('Créer 2 employés')

    await confirm(wrapper).trigger('click')
    await flushPromises()
    expect(importFile.mock.calls).toEqual([['/users', chosen, true], ['/users', chosen, false]])
    expect(wrapper.emitted('imported')).toHaveLength(1)
    expect(wrapper.get('[data-test="photos"]').text()).toContain('1 photo à ajouter')
    expect(wrapper.html()).toContain('/fiche/usr_1')
    expect(wrapper.html()).not.toContain('/fiche/usr_2')

    await wrapper.get('[data-test="invitations"] button').trigger('click')
    await flushPromises()
    expect(resend).toHaveBeenCalledWith('/users', 'usr_2')
    expect(wrapper.get('[data-test="invitations"]').text()).toContain('Invitation envoyée')
  })

  it('blocks the import while a line is rejected', async () => {
    const importFile = vi.spyOn(employeeImportService, 'importFile').mockResolvedValue(report({ valid: 1, rejected: [rejection] }))
    const wrapper = render()
    await choose(wrapper)
    expect(confirm(wrapper).text()).toBe('Corrigez le fichier puis rechargez-le')
    expect(confirm(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.get('tbody').text()).toContain('3')
    expect(wrapper.get('tbody').text()).toContain(REJECTION_LABELS.TEAM_UNKNOWN)
    expect(importFile).toHaveBeenCalledTimes(1)
  })

  it('sends the real import once on a double click', async () => {
    const importFile = vi.spyOn(employeeImportService, 'importFile').mockResolvedValueOnce(report()).mockReturnValue(new Promise(() => undefined))
    const wrapper = render()
    await choose(wrapper)
    void confirm(wrapper).trigger('click')
    await confirm(wrapper).trigger('click')
    expect(importFile).toHaveBeenCalledTimes(2)
    expect(confirm(wrapper).attributes('disabled')).toBeDefined()
  })

  it('keeps the API message and previews again after a conflict', async () => {
    const importFile = vi.spyOn(employeeImportService, 'importFile')
      .mockResolvedValueOnce(report())
      .mockRejectedValueOnce(apiError(409, { code: 'USER_PHONE_TAKEN', detail: 'Un numéro vient d’être pris.' }))
      .mockResolvedValueOnce(report({ valid: 1, rejected: [{ ...rejection, reason: 'PHONE_ALREADY_USED' }] }))
    const wrapper = render()
    await choose(wrapper)
    await confirm(wrapper).trigger('click')
    await flushPromises()
    expect(importFile.mock.calls.map((call) => call[2])).toEqual([true, false, true])
    expect(wrapper.get('[data-test="import-error"]').text()).toContain('Un numéro vient d’être pris.')
    expect(wrapper.text()).toContain(REJECTION_LABELS.PHONE_ALREADY_USED)
    expect(wrapper.emitted('imported')).toBeUndefined()
  })

  it('does not announce a success without applied: true', async () => {
    vi.spyOn(employeeImportService, 'importFile').mockResolvedValue(report())
    const wrapper = render()
    await choose(wrapper)
    await confirm(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.emitted('imported')).toBeUndefined()
    expect(wrapper.get('[data-test="import-error"]').text()).toContain('n’a pas confirmé')
  })

  it('refuses a wrong file without calling the API', async () => {
    const importFile = vi.spyOn(employeeImportService, 'importFile')
    const wrapper = render()
    await choose(wrapper, file('employes.pdf'))
    expect(wrapper.get('[data-test="import-error"]').text()).toContain('.xlsx ou .csv')
    expect(importFile).not.toHaveBeenCalled()
  })

  it('leaves the photos to the client company when the operator imports', async () => {
    vi.spyOn(employeeImportService, 'importFile').mockResolvedValueOnce(report()).mockResolvedValueOnce(report({ applied: true, created }))
    const wrapper = render({ usersUrl: tenantUsersUrl('ten_1'), userRoute: undefined })
    await choose(wrapper)
    await confirm(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-test="photos"]').text()).toContain('l’entreprise cliente')
    expect(wrapper.text()).not.toContain('Ajouter la photo')
  })
})
