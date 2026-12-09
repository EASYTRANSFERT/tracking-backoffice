import { AxiosError, type AxiosResponse } from 'axios'
import { setupServer } from 'msw/node'
import { createPinia, setActivePinia } from 'pinia'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { http, HttpResponse } from 'msw'

import { dashboardNavigation, isNavigationItemVisible } from '@/config/dashboard-navigation'
import { createTenantModuleMock, MOCK_MODULES_TENANT_ID } from '@/mocks/tenant-module-mock'
import { payrollHandlers } from '@/mocks/payroll-handlers'
import { tenantService } from '@/Services/tenant.service'
import { useAuthStore } from '@/stores/auth.store'
import { useOperatorStore } from '@/stores/operator.store'
import { usePayrollStore } from '@/stores/payroll.store'
import { useTenantModulesStore } from '@/stores/tenant-modules.store'
import { payrollErrorMessage } from '@/utils/payroll'
import {
  isModuleDisabledError,
  moduleDisabledMessage,
  normalizeModules,
  readDisabledModule,
  toggledModules,
} from '@/utils/tenant-modules'
import { assignableRoleOptions, withoutTrackingRoles } from '@/utils/user-role'
import type { Company } from '@/types/operator'
import type { TenantResponse } from '@/types/platform'
import type { TenantModule } from '@/types/tenant-module'

const apiError = (status: number, data: unknown) =>
  new AxiosError('failed', 'ERR_BAD_REQUEST', undefined, undefined, { status, data } as AxiosResponse)
const disabled = (extra: Record<string, unknown> = {}) => apiError(403, { code: 'TENANT_MODULE_DISABLED', detail: 'Module coupé.', ...extra })
const tenant = (modules: TenantModule[]) => ({ id: 't1', name: 'ACME', modules }) as TenantResponse

describe('module list sent to PUT /platform/tenants/{id}/modules', () => {
  it('always sends the full list: switching one module never cuts the other', () => {
    expect(toggledModules(['PAYROLL'], 'TRACKING', true)).toEqual(['PAYROLL', 'TRACKING'])
    expect(toggledModules(['TRACKING'], 'PAYROLL', true)).toEqual(['PAYROLL', 'TRACKING'])
    expect(toggledModules(['PAYROLL', 'TRACKING'], 'TRACKING', false)).toEqual(['PAYROLL'])
    expect(toggledModules(['PAYROLL', 'TRACKING'], 'PAYROLL', false)).toEqual(['TRACKING'])
    expect(toggledModules(undefined, 'TRACKING', true)).toEqual(['TRACKING'])
  })

  it('removes duplicates and unknown values, in a stable order', () => {
    expect(toggledModules(['TRACKING', 'TRACKING', 'LEGACY'], 'PAYROLL', true)).toEqual(['PAYROLL', 'TRACKING'])
    expect(normalizeModules(['TRACKING', 'PAYROLL', 'OTHER'])).toEqual(['PAYROLL', 'TRACKING'])
    expect(normalizeModules(null)).toEqual([])
  })
})

describe('module named by a 403 TENANT_MODULE_DISABLED', () => {
  it('reads extensions.module, then the first level of the problem details', () => {
    expect(readDisabledModule(disabled({ extensions: { module: 'TRACKING' } }))).toBe('TRACKING')
    expect(readDisabledModule(disabled({ module: 'TRACKING' }))).toBe('TRACKING')
    expect(readDisabledModule(disabled({ module: 'PAYROLL', extensions: { module: 'TRACKING' } }))).toBe('TRACKING')
  })

  it('tells a module-less refusal apart from another error', () => {
    expect(readDisabledModule(disabled())).toBeUndefined()
    expect(readDisabledModule(disabled({ module: 'UNKNOWN' }))).toBeUndefined()
    expect(readDisabledModule(apiError(403, { code: 'FORBIDDEN', module: 'TRACKING' }))).toBeNull()
    expect(readDisabledModule(new Error('boom'))).toBeNull()
    expect(readDisabledModule(apiError(403, 'not json'))).toBeNull()
  })

  it('matches the expected module, the route module standing in for a missing one', () => {
    const tracking = disabled({ module: 'TRACKING' })
    expect(isModuleDisabledError(tracking)).toBe(true)
    expect(isModuleDisabledError(tracking, 'TRACKING')).toBe(true)
    expect(isModuleDisabledError(tracking, 'PAYROLL', 'PAYROLL')).toBe(false)
    expect(isModuleDisabledError(disabled(), 'PAYROLL', 'PAYROLL')).toBe(true)
    expect(isModuleDisabledError(disabled(), 'TRACKING')).toBe(false)
  })

  it('names the right module in the message', () => {
    expect(moduleDisabledMessage('TRACKING')).toBe('Module Zones et suivi en direct non activé, contactez KAYBIC.')
    expect(payrollErrorMessage(disabled({ module: 'TRACKING' }), 'Impossible.')).toBe(moduleDisabledMessage('TRACKING'))
    expect(payrollErrorMessage(disabled(), 'Impossible.')).toBe(moduleDisabledMessage('PAYROLL'))
  })
})

describe('tracking-dependent options', () => {
  it('drops the general supervisor role without the module, but keeps it on an account that has it', () => {
    const values = (options: readonly { value: string }[]) => options.map((option) => option.value)
    expect(values(withoutTrackingRoles(assignableRoleOptions, true))).toContain('generalSupervisor')
    expect(values(withoutTrackingRoles(assignableRoleOptions, false))).toEqual(['supervisor', 'teamLeader', 'agent'])
    expect(values(withoutTrackingRoles(assignableRoleOptions, false, 'generalSupervisor'))).toContain('generalSupervisor')
  })

  it('shows the administrator Zones menu only with TRACKING', () => {
    const zones = dashboardNavigation.find((item) => item.routeName === 'admin-zones')!
    const visible = (modules: TenantModule[]) => isNavigationItemVisible(zones, 'administrator', { mockMode: false, hasModule: (module) => modules.includes(module) })
    expect(visible(['TRACKING'])).toBe(true)
    expect(visible(['PAYROLL'])).toBe(false)
  })
})

describe('tenant modules store', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  it('follows the modules of the loaded company', () => {
    const auth = useAuthStore()
    const store = useTenantModulesStore()
    expect(store.trackingEnabled).toBe(false)
    expect(store.trackingDisabled).toBe(false)
    auth.tenant = tenant(['PAYROLL'])
    expect(store.payrollEnabled).toBe(true)
    expect(store.trackingEnabled).toBe(false)
    expect(store.trackingDisabled).toBe(true)
    auth.tenant = tenant(['PAYROLL', 'TRACKING'])
    expect(store.trackingEnabled).toBe(true)
  })

  it('cuts only the module named by the refusal, until the company is reloaded', () => {
    const auth = useAuthStore()
    auth.tenant = tenant(['PAYROLL', 'TRACKING'])
    const store = useTenantModulesStore()
    expect(store.reportError(disabled({ extensions: { module: 'TRACKING' } }))).toBe('TRACKING')
    expect(store.trackingEnabled).toBe(false)
    expect(store.trackingDisabled).toBe(true)
    expect(store.payrollEnabled).toBe(true)
    expect(usePayrollStore().isEnabled).toBe(true)

    auth.tenant = tenant(['PAYROLL', 'TRACKING'])
    expect(store.trackingEnabled).toBe(true)
  })

  it('sees the cut even without the company (general supervisor), and ignores other errors', () => {
    const store = useTenantModulesStore()
    expect(store.reportError(apiError(403, { code: 'FORBIDDEN' }))).toBeNull()
    expect(store.reportError(disabled())).toBeNull()
    expect(store.trackingDisabled).toBe(false)
    store.reportError(disabled({ module: 'TRACKING' }))
    expect(store.trackingDisabled).toBe(true)
  })
})

describe('operator modules switch', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.restoreAllMocks())

  it('sends both modules when turning one on', async () => {
    const store = useOperatorStore()
    store.companies = [{ id: 'c1', legalName: 'ACME', modules: ['PAYROLL'] } as Company]
    const setModules = vi.spyOn(tenantService, 'setModules').mockResolvedValue({ id: 'c1', name: 'ACME', status: 'ACTIVE', modules: ['PAYROLL', 'TRACKING'] } as TenantResponse)
    await store.setCompanyModule('c1', 'TRACKING', true)
    expect(setModules).toHaveBeenCalledWith('c1', { modules: ['PAYROLL', 'TRACKING'] })
    expect(store.getCompanyById('c1')?.modules).toEqual(['PAYROLL', 'TRACKING'])
  })
})

describe('tenant modules mock', () => {
  const base = 'http://mock.test'
  const api = (path: string) => `${base}${path}`
  const tenants = [{ id: MOCK_MODULES_TENANT_ID, name: 'Solibra', modules: ['PAYROLL', 'TRACKING'] }] as TenantResponse[]
  const problem = (status: number, code: string, detail: string) => Response.json({ status, code, detail }, { status })
  const modules = createTenantModuleMock(() => tenants)
  const server = setupServer(
    ...modules.trackingGuards(api),
    ...payrollHandlers(api, problem, { tenants: () => tenants, users: () => [], teams: () => [], periods: () => [] }),
    http.get(api('/zones'), () => HttpResponse.json({ items: [], nextCursor: null })),
    http.get(api('/zones/:id/live'), () => HttpResponse.json({ items: [] })),
  )
  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
  afterAll(() => server.close())

  const setModules = (list: string[]) => fetch(api(`/platform/tenants/${MOCK_MODULES_TENANT_ID}/modules`), { method: 'PUT', body: JSON.stringify({ modules: list }) })

  it('lets tracking routes through while TRACKING is on', async () => {
    expect((await fetch(api('/zones'))).status).toBe(200)
    expect((await fetch(api('/zones/z1/live'))).status).toBe(200)
  })

  it('switches the two modules independently, and refuses tracking routes with the module named', async () => {
    expect((await setModules(['PAYROLL'])).status).toBe(200)
    expect(tenants[0]!.modules).toEqual(['PAYROLL'])
    const refused = await fetch(api('/zones'))
    expect(refused.status).toBe(403)
    expect(await refused.json()).toMatchObject({ code: 'TENANT_MODULE_DISABLED', module: 'TRACKING', extensions: { module: 'TRACKING' } })
    expect((await fetch(api('/payroll/team-rates'))).status).toBe(200)

    expect((await setModules(['TRACKING'])).status).toBe(200)
    const payroll = await fetch(api('/payroll/team-rates'))
    expect(await payroll.json()).toMatchObject({ code: 'TENANT_MODULE_DISABLED', extensions: { module: 'PAYROLL' } })
    expect((await fetch(api('/zones/z1/live'))).status).toBe(200)

    expect((await setModules(['TRACKING', 'UNKNOWN'])).status).toBe(400)
  })
})
