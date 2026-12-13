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

  it('desativa os dois botões e troca só o texto da ação clicada', async () => {
    const wrapper = mount(SearchBar)
    await wrapper.get('input').setValue('Porto Alegre')
    await wrapper.get('form').trigger('submit')

    const search = wrapper.get('button[type="submit"]')
    const locate = wrapper.get('button[type="button"]')
    expect(search.text()).toBe(copy.searchBusy)
    expect(locate.text()).toBe(copy.locateButton)
    expect(search.attributes('disabled')).toBeDefined()
    expect(locate.attributes('disabled')).toBeDefined()
    expect(wrapper.get('form').attributes('aria-busy')).toBe('true')

    await locate.trigger('click')
    expect(wrapper.emitted('localizar')).toBeUndefined()

    await wrapper.setProps({ busy: true })
    await wrapper.setProps({ busy: false })
    expect(search.text()).toBe(copy.searchButton)
    expect(locate.text()).toBe(copy.locateButton)
    expect(search.attributes('disabled')).toBeUndefined()
    expect(locate.attributes('disabled')).toBeUndefined()
  })

  it('localizar em andamento troca o texto desse botão e bloqueia a busca', async () => {
    const wrapper = mount(SearchBar, { props: { busy: true } })
    const search = wrapper.get('button[type="submit"]')
    const locate = wrapper.get('button[type="button"]')
    expect(search.text()).toBe(copy.searchButton)
    expect(locate.text()).toBe(copy.locateButton)
    expect(search.attributes('disabled')).toBeDefined()
    expect(locate.attributes('disabled')).toBeDefined()

    await wrapper.setProps({ busy: false })
    await locate.trigger('click')
    expect(wrapper.emitted('localizar')).toEqual([[]])
    expect(locate.text()).toBe(copy.locateBusy)
    expect(search.text()).toBe(copy.searchButton)
    expect(search.attributes('disabled')).toBeDefined()
  })
})
