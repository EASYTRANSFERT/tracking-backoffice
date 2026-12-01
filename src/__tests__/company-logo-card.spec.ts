import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import CompanyLogoCard from '@/Components/settings/CompanyLogoCard.vue'
import vuetify from '@/plugins/vuetify'

URL.createObjectURL = vi.fn(() => 'blob:logo')
URL.revokeObjectURL = vi.fn()

const mountCard = () => mount(CompanyLogoCard, { props: { companyName: 'Solibra' }, global: { plugins: [vuetify] } })

async function choose(wrapper: ReturnType<typeof mountCard>, file: File) {
  const input = wrapper.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
  await input.trigger('change')
}

describe('CompanyLogoCard', () => {
  it('affiche l’aperçu du logo choisi et le transmet', async () => {
    const wrapper = mountCard()
    const file = new File(['x'], 'logo.png', { type: 'image/png' })
    await choose(wrapper, file)

    expect(wrapper.find('img').attributes('src')).toBe('blob:logo')
    expect(wrapper.text()).toContain('logo.png')
    expect(wrapper.emitted('change')?.[0]?.[0]).toBe(file)

    await wrapper.findAll('button').find((button) => button.text() === 'Retirer')!.trigger('click')
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.emitted('change')?.[1]?.[0]).toBeNull()
  })

  it('refuse un format non pris en charge', async () => {
    const wrapper = mountCard()
    await choose(wrapper, new File(['x'], 'logo.pdf', { type: 'application/pdf' }))
    expect(wrapper.text()).toContain('Format non pris en charge')
    expect(wrapper.emitted('change')).toBeUndefined()
  })

  it('refuse une image de plus de 2 Mo', async () => {
    const wrapper = mountCard()
    await choose(wrapper, new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'logo.png', { type: 'image/png' }))
    expect(wrapper.text()).toContain('Image trop lourde')
  })
})
