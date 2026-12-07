import { AxiosError, type AxiosResponse } from 'axios'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { permissionService } from '@/Services/permission.service'
import { useAuthStore } from '@/stores/auth.store'
import { usePermissionStore } from '@/stores/permission.store'
import { delegationErrorMessage, readInvalidHolderIds } from '@/utils/permission-error'
import type { PermissionDefinitionResponse, PermissionHolderResponse } from '@/types/permission'

const apiError = (status: number, data: unknown) => new AxiosError('error', 'ERR_BAD_REQUEST', undefined, undefined, { status, data } as AxiosResponse)
const catalog: PermissionDefinitionResponse[] = [
  { key: 'MISSIONS_CREATE', group: 'Missions', action: 'Créer', routes: [] },
  { key: 'PERIODS_CLOSE', group: 'Périodes', action: 'Clôturer', routes: [] },
  { key: 'PERIODS_REOPEN', group: 'Périodes', action: 'Rouvrir', routes: [] },
]
const holder = (userId: string, permissions: PermissionHolderResponse['permissions'] = []): PermissionHolderResponse =>
  ({ userId, firstName: 'Yann', lastName: 'Kouassi', roles: ['SUPERVISOR'], status: 'ACTIVE', permissions })

async function screenWith(holders: PermissionHolderResponse[]) {
  vi.spyOn(permissionService, 'catalog').mockResolvedValue({ items: catalog, roles: ['SUPERVISOR', 'GENERAL_SUPERVISOR'] })
  vi.spyOn(permissionService, 'listGrants').mockResolvedValue({ items: holders, nextCursor: null })
  const store = usePermissionStore()
  await store.loadCatalog()
  await store.listHolders({})
  return store
}

describe('delegated permissions', () => {
  beforeEach(() => { setActivePinia(createPinia()); vi.restoreAllMocks() })

  it('lets the administrator do everything, supervisors only what /permissions/me grants', async () => {
    vi.spyOn(permissionService, 'mine').mockResolvedValue({ roles: ['SUPERVISOR'], permissions: ['PERIODS_CLOSE'] })
    const auth = useAuthStore()
    const store = usePermissionStore()
    await store.loadMine()

    auth.activeRole = 'supervisor'
    expect(store.can('PERIODS_CLOSE')).toBe(true)
    expect(store.can('PERIODS_REOPEN')).toBe(false)
    auth.activeRole = 'administrator'
    expect(store.can('PERIODS_REOPEN')).toBe(true)
    auth.activeRole = 'operator'
    expect(store.can('PERIODS_CLOSE')).toBe(false)
  })

  it('hides every delegated action when /permissions/me fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.spyOn(permissionService, 'mine').mockRejectedValue(apiError(500, {}))
    useAuthStore().activeRole = 'supervisor'
    const store = usePermissionStore()
    await store.loadMine()
    expect(store.can('PERIODS_CLOSE')).toBe(false)
    expect(store.hasLoadedMine).toBe(true)
  })

  it('« Tous » checks every catalog key, and only changed rows are sent', async () => {
    const store = await screenWith([holder('usr_1'), holder('usr_2', ['PERIODS_CLOSE'])])
    store.toggleAll('usr_1', true)
    store.toggle('usr_2', 'PERIODS_CLOSE', false)
    store.toggle('usr_2', 'PERIODS_CLOSE', true) // retour à l'état enregistré : plus de modification
    expect(store.grantsOf('usr_1')).toEqual(['MISSIONS_CREATE', 'PERIODS_CLOSE', 'PERIODS_REOPEN'])

    const put = vi.spyOn(permissionService, 'setGrants').mockResolvedValue({ items: [holder('usr_1', ['MISSIONS_CREATE', 'PERIODS_CLOSE', 'PERIODS_REOPEN'])] })
    await store.saveGrants()
    expect(put).toHaveBeenCalledWith({ items: [{ userId: 'usr_1', permissions: ['MISSIONS_CREATE', 'PERIODS_CLOSE', 'PERIODS_REOPEN'] }] })
    expect(store.isDirty).toBe(false)
  })

  it('replays the save after the TOTP step-up', async () => {
    const store = await screenWith([holder('usr_1')])
    store.toggle('usr_1', 'MISSIONS_CREATE', true)
    const put = vi.spyOn(permissionService, 'setGrants')
      .mockRejectedValueOnce(apiError(403, { code: 'STEP_UP_REQUIRED' }))
      .mockResolvedValueOnce({ items: [holder('usr_1', ['MISSIONS_CREATE'])] })
    const stepUp = vi.spyOn(useAuthStore(), 'stepUp').mockResolvedValue()

    await expect(store.saveGrants()).rejects.toThrow()
    expect(store.isDirty).toBe(true)
    await store.saveGrants('123456')
    expect(stepUp).toHaveBeenCalledWith('123456')
    expect(put).toHaveBeenNthCalledWith(2, { items: [{ userId: 'usr_1', permissions: ['MISSIONS_CREATE'] }] })
    expect(store.grantsOf('usr_1')).toEqual(['MISSIONS_CREATE'])
  })

  it('highlights the accounts refused by PERMISSION_HOLDER_INVALID', async () => {
    const store = await screenWith([holder('usr_1')])
    store.toggle('usr_1', 'MISSIONS_CREATE', true)
    vi.spyOn(permissionService, 'setGrants').mockRejectedValue(apiError(409, { code: 'PERMISSION_HOLDER_INVALID', userIds: ['usr_1'] }))
    await expect(store.saveGrants()).rejects.toThrow()
    expect(store.invalidUserIds).toEqual(['usr_1'])
    expect(readInvalidHolderIds(apiError(409, { code: 'PERMISSION_HOLDER_INVALID', extensions: { userIds: ['usr_9'] } }))).toEqual(['usr_9'])
  })

  it('explains the delegation refusals', () => {
    expect(delegationErrorMessage(apiError(403, { code: 'DELEGATION_OUT_OF_SCOPE', detail: 'Cette équipe n’est pas dans votre périmètre.' }), 'Impossible d’enregistrer cet utilisateur.'))
      .toBe('Impossible d’enregistrer cet utilisateur : hors de votre périmètre. Cette équipe n’est pas dans votre périmètre.')
    expect(delegationErrorMessage(apiError(403, { code: 'ROLE_NOT_ASSIGNABLE' }), 'Impossible d’enregistrer cet utilisateur.'))
      .toBe('Impossible d’enregistrer cet utilisateur : rôle non attribuable. Vous ne pouvez pas attribuer ce rôle.')
  })
})
