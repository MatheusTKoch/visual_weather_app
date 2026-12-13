import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { copy } from '@/domain/copy'
import SearchBar from './SearchBar.vue'

describe('SearchBar', () => {
  it('não emite buscar quando o texto está vazio ou só tem espaços', async () => {
    const empty = mount(SearchBar)
    await empty.get('form').trigger('submit')
    expect(empty.emitted('buscar')).toBeUndefined()

    const blank = mount(SearchBar)
    await blank.get('input').setValue('   ')
    await blank.get('form').trigger('submit')
    expect(blank.emitted('buscar')).toBeUndefined()
  })

  it('emite buscar com o texto aparado', async () => {
    const wrapper = mount(SearchBar)
    await wrapper.get('input').setValue('  Porto Alegre  ')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('buscar')).toEqual([['Porto Alegre']])
  })

  it('emite localizar ao clicar no botão de localização', async () => {
    const wrapper = mount(SearchBar)
    const locate = wrapper.get(`button[type="button"]`)
    expect(locate.text()).toBe(copy.locateButton)
    await locate.trigger('click')
    expect(wrapper.emitted('localizar')).toEqual([[]])
    expect(wrapper.emitted('buscar')).toBeUndefined()
  })
})
