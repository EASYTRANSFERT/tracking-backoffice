import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VSelect } from 'vuetify/components/VSelect'

import UserForm from '@/Components/users/UserForm.vue'
import vuetify from '@/plugins/vuetify'
import { userService } from '@/Services/user.service'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useZoneStore } from '@/stores/zone.store'
import type { EnterpriseUserInput } from '@/types/administrator'
import type { UserResponse } from '@/types/user'

const apiUser = (id: string, status: UserResponse['status'], roles: UserResponse['roles'] = ['GENERAL_SUPERVISOR']): UserResponse =>
  ({ id, matricule: `M-${id}`, names: `Awa ${id}`, phone: '+2250700000005', roles, status, createdAt: '', updatedAt: '' })

const mountForm = () => mount(UserForm, { props: { teams: [] }, global: { plugins: [vuetify] }, attachTo: document.body })
const labels = (wrapper: ReturnType<typeof mountForm>) => wrapper.findAll('label').map((label) => label.text())

describe('general supervisor, mobile account', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = '' })

  it('asks only for the name and the phone, and never sends a password', async () => {
    const wrapper = mountForm()
    wrapper.findComponent(VSelect).vm.$emit('update:modelValue', 'generalSupervisor')
    await flushPromises()
    expect(labels(wrapper)).not.toContain('E-mail professionnel')
    expect(labels(wrapper).some((label) => /mot de passe/i.test(label))).toBe(false)
    expect(labels(wrapper)).not.toContain('Équipe')
    expect(wrapper.text()).toContain('Créer le compte')

    for (const [index, value] of ['Awa', 'Diallo', '+225 07 00 00 00 05'].entries()) await wrapper.findAll('input[type="text"], input:not([type])')[index]!.setValue(value)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    const [payload] = wrapper.emitted('submit')![0] as [EnterpriseUserInput]
    expect(payload).toMatchObject({ role: 'generalSupervisor', firstName: 'Awa', lastName: 'Diallo', phone: '+2250700000005', email: '', password: '' })
  })

  it('still asks a zone supervisor for an e-mail and a temporary password', async () => {
    const wrapper = mountForm()
    wrapper.findComponent(VSelect).vm.$emit('update:modelValue', 'supervisor')
    await flushPromises()
    expect(labels(wrapper)).toContain('E-mail professionnel')
    expect(labels(wrapper)).toContain('Mot de passe temporaire')
    expect(wrapper.text()).toContain('Créer et inviter')
  })

  it('creates the account without password, e-mail nor team', async () => {
    const create = vi.spyOn(userService, 'create').mockResolvedValue(apiUser('usr_gs', 'PENDING_ACTIVATION'))
    const store = useAdministratorStore()
    const id = await store.createUser({ employeeNumber: '', firstName: 'Awa', lastName: 'Diallo', email: 'x@y.z', phone: '+2250700000005', role: 'generalSupervisor', teamId: 'team-1', password: 'motdepasse-long' })
    expect(create).toHaveBeenCalledWith({ names: 'Awa Diallo', email: undefined, phone: '+2250700000005', role: 'GENERAL_SUPERVISOR', teamId: undefined, password: undefined }, undefined)
    expect(store.findUser(id)).toMatchObject({ status: 'invited', employeeNumber: 'M-usr_gs' })
  })

  it('offers general supervisors awaiting activation on a zone, not disabled ones', async () => {
    const list = vi.spyOn(userService, 'list').mockResolvedValue({ items: [apiUser('a', 'ACTIVE'), apiUser('b', 'PENDING_ACTIVATION'), apiUser('c', 'DISABLED')], nextCursor: null })
    const store = useZoneStore()
    await store.loadGeneralSupervisors()
    expect(list.mock.calls[0]![0]).toMatchObject({ role: 'GENERAL_SUPERVISOR' })
    expect(list.mock.calls[0]![0]).not.toHaveProperty('status')
    expect(store.generalSupervisors.map((user) => user.id)).toEqual(['a', 'b'])
  })
})
