import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import CompanyLogoPicker from '@/Components/settings/CompanyLogoPicker.vue'
import vuetify from '@/plugins/vuetify'

URL.createObjectURL = vi.fn(() => 'blob:logo')
URL.revokeObjectURL = vi.fn()

const mountCard = (props: { logoUrl?: string | null; loading?: boolean } = {}) =>
  mount(CompanyLogoPicker, { props: { companyName: 'Solibra', ...props }, global: { plugins: [vuetify] } })

async function choose(wrapper: ReturnType<typeof mountCard>, file: File) {
  const input = wrapper.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
  await input.trigger('change')
}

const removeButton = (wrapper: ReturnType<typeof mountCard>) => wrapper.findAll('button').find((button) => button.text() === 'Retirer')

describe('CompanyLogoPicker', () => {
  it('affiche l’aperçu du logo choisi et le transmet', async () => {
    const wrapper = mountCard()
    const file = new File(['x'], 'logo.png', { type: 'image/png' })
    await choose(wrapper, file)

    expect(wrapper.find('img').attributes('src')).toBe('blob:logo')
    expect(wrapper.emitted('change')?.[0]?.[0]).toBe(file)
  })

  it('affiche le logo enregistré et demande son retrait', async () => {
    const wrapper = mountCard({ logoUrl: 'https://signed/logo.png' })
    expect(wrapper.find('img').attributes('src')).toBe('https://signed/logo.png')

    await removeButton(wrapper)!.trigger('click')
    expect(wrapper.emitted('change')?.[0]?.[0]).toBeNull()
  })

  it('remplace l’aperçu local par le logo de l’API une fois l’envoi terminé', async () => {
    const wrapper = mountCard({ loading: false })
    await choose(wrapper, new File(['x'], 'logo.png', { type: 'image/png' }))
    await wrapper.setProps({ loading: true })
    expect(wrapper.text()).toContain('Envoi du logo')

    await wrapper.setProps({ loading: false, logoUrl: 'https://signed/new.png' })
    expect(wrapper.find('img').attributes('src')).toBe('https://signed/new.png')
  })

  it('refuse un format non pris en charge, SVG compris', async () => {
    const wrapper = mountCard()
    await choose(wrapper, new File(['x'], 'logo.pdf', { type: 'application/pdf' }))
    expect(wrapper.text()).toContain('Format non pris en charge')
    await choose(wrapper, new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }))
    expect(wrapper.emitted('change')).toBeUndefined()
  })

  it('refuse une image de plus de 2 Mo', async () => {
    const wrapper = mountCard()
    await choose(wrapper, new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'logo.png', { type: 'image/png' }))
    expect(wrapper.text()).toContain('Image trop lourde')
  })
})
