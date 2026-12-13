import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copy } from '@/domain/copy'
import type { SceneView, WeatherSnapshot } from '@/domain/weather'
import { WeatherRequestError } from '@/services/openMeteo'
import HomeView from './HomeView.vue'
import WeatherCanvas from '@/scene/WeatherCanvas.vue'

const searchPlaces = vi.hoisted(() => vi.fn())
const fetchWeather = vi.hoisted(() => vi.fn())
const fetchWeatherByCoords = vi.hoisted(() => vi.fn())

vi.mock('@/services/openMeteo', async () => {
  const actual = await vi.importActual<typeof import('@/services/openMeteo')>('@/services/openMeteo')
  return {
    ...actual,
    searchPlaces,
    fetchWeather,
    fetchWeatherByCoords,
  }
})

vi.mock('@/scene/WeatherCanvas.vue', () => ({
  default: {
    name: 'WeatherCanvas',
    props: {
      scene: { type: Object, required: true },
      forceFallback: { type: Boolean, default: false },
    },
    template:
      '<div class="weather-canvas" :data-scene="scene.kind" :data-day="scene.isDay ? \'day\' : \'night\'" />',
  },
}))

function portoAlegre(): WeatherSnapshot {
  return {
    place: {
      name: 'Porto Alegre',
      country: 'Brasil',
      admin1: 'Rio Grande do Sul',
      latitude: -30.03,
      longitude: -51.23,
      timezone: 'America/Sao_Paulo',
    },
    current: {
      time: '2026-12-13T15:00',
      temperature: 21.2,
      apparentTemperature: 20.6,
      humidity: 72,
      precipitation: 0.2,
      weatherCode: 2,
      cloudCover: 40,
      windSpeed: 14,
      windDirection: 90,
      isDay: true,
      scene: 'partly-cloudy',
    },
    hourly: [],
    daily: [],
    fetchedAt: '2026-12-13T18:00:00.000Z',
  }
}

function installMatchMedia(initial = false): { set(matches: boolean): void } {
  let matches = initial
  const listeners = new Set<() => void>()
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return matches
    },
    addEventListener(_type: string, listener: () => void) {
      listeners.add(listener)
    },
    removeEventListener(_type: string, listener: () => void) {
      listeners.delete(listener)
    },
  }))
  return {
    set(next: boolean) {
      matches = next
      for (const listener of listeners) listener()
    },
  }
}

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'Home', component: HomeView },
      { path: '/resultado/:cidade', name: 'Resultado', component: HomeView },
    ],
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(HomeView, { global: { plugins: [router] } })
  await flushPromises()
  return { router, wrapper }
}

describe('HomeView', () => {
  beforeEach(() => {
    searchPlaces.mockReset()
    fetchWeather.mockReset()
    fetchWeatherByCoords.mockReset()
    searchPlaces.mockResolvedValue([])
    fetchWeather.mockResolvedValue(portoAlegre())
    fetchWeatherByCoords.mockResolvedValue(portoAlegre())
    installMatchMedia(false)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('empilha o canvas atrás do painel, com o palco transparente e alto', async () => {
    const { wrapper } = await mountAt('/')
    const stage = wrapper.get('main')
    expect(stage.classes()).toContain('stage')
    expect(stage.attributes('style') ?? '').not.toMatch(/background/i)

    const canvas = wrapper.get('.weather-canvas')
    const overlay = wrapper.get('.overlay')
    expect(stage.element.firstElementChild).toBe(canvas.element)
    expect(canvas.element.nextElementSibling).toBe(overlay.element)
    expect(overlay.find('form').exists()).toBe(true)
    expect(overlay.text()).toContain(copy.idle)

    const canvasView = wrapper.getComponent(WeatherCanvas)
    expect(canvasView.props('forceFallback')).toBe(false)
    const scene = canvasView.props('scene') as SceneView
    expect(scene.kind).toBe('clear')
    expect(wrapper.text()).toContain(copy.idle)
    expect(wrapper.text()).toContain(copy.searchButton)
  })

  it('buscar navega para a cidade codificada uma vez e mostra o snapshot', async () => {
    const snapshot = portoAlegre()
    searchPlaces.mockResolvedValue([snapshot.place])
    fetchWeather.mockResolvedValue(snapshot)
    const { router, wrapper } = await mountAt('/')

    await wrapper.get('input').setValue('  São Paulo  ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(router.currentRoute.value.params.cidade).toBe('São Paulo')
    expect(router.currentRoute.value.fullPath).toBe(`/resultado/${encodeURIComponent('São Paulo')}`)
    expect(searchPlaces).toHaveBeenCalledWith('São Paulo')
    expect(fetchWeather).toHaveBeenCalledWith(snapshot.place)
    expect(wrapper.text()).toContain('21,2')
    expect(wrapper.text()).toContain('Porto Alegre')
  })

  it('deixa buscar e localizar desativados enquanto a consulta não termina', async () => {
    let releaseSearch: (places: ReturnType<typeof portoAlegre>['place'][]) => void = () => {}
    searchPlaces.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseSearch = resolve
        }),
    )
    const { wrapper } = await mountAt('/')
    await wrapper.get('input').setValue('Curitiba')
    await wrapper.get('form').trigger('submit')

    const search = wrapper.get('form button[type="submit"]')
    const locate = wrapper.get('form button[type="button"]')
    await vi.waitFor(() => {
      expect(searchPlaces).toHaveBeenCalled()
    })
    expect(search.text()).toBe(copy.searchBusy)
    expect(locate.text()).toBe(copy.locateButton)
    expect(search.attributes('disabled')).toBeDefined()
    expect(locate.attributes('disabled')).toBeDefined()

    releaseSearch([portoAlegre().place])
    await flushPromises()
    expect(search.text()).toBe(copy.searchButton)
    expect(search.attributes('disabled')).toBeUndefined()
    expect(locate.attributes('disabled')).toBeUndefined()
  })

  it('cena=rain não consulta a API e webgl só liga no valor 0', async () => {
    const media = installMatchMedia(true)
    const { router, wrapper } = await mountAt('/resultado/Porto%20Alegre?cena=rain&webgl=0')

    expect(searchPlaces).not.toHaveBeenCalled()
    expect(fetchWeather).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain(copy.idle)

    const canvas = wrapper.getComponent(WeatherCanvas)
    const scene = canvas.props('scene') as SceneView
    expect(scene.kind).toBe('rain')
    expect(scene.isDay).toBe(true)
    expect(scene.precipitation).toBeGreaterThan(0)
    expect(scene.reducedMotion).toBe(false)
    expect(canvas.props('forceFallback')).toBe(true)

    await router.push({ name: 'Home', query: { webgl: '1' } })
    await flushPromises()
    expect(wrapper.getComponent(WeatherCanvas).props('forceFallback')).toBe(false)
    expect(searchPlaces).not.toHaveBeenCalled()
    media.set(false)
  })

  it('erro HTTP conserva a mensagem de copy.error no cartão', async () => {
    const snapshot = portoAlegre()
    searchPlaces.mockResolvedValue([snapshot.place])
    fetchWeather.mockResolvedValueOnce(snapshot)
    const { router, wrapper } = await mountAt('/resultado/Porto%20Alegre')
    expect(wrapper.text()).toContain('21,2')

    fetchWeather.mockRejectedValueOnce(new WeatherRequestError('HTTP 500'))
    await router.push({ name: 'Resultado', params: { cidade: 'Curitiba' } })
    await flushPromises()

    expect(wrapper.text()).toContain(copy.error)
    expect(wrapper.text()).toContain('21,2')
  })

  it('o logo volta à tela inicial sem manter a cidade na URL', async () => {
    const snapshot = portoAlegre()
    searchPlaces.mockResolvedValue([snapshot.place])
    fetchWeather.mockResolvedValue(snapshot)
    const { router, wrapper } = await mountAt('/resultado/Porto%20Alegre')
    expect(wrapper.text()).toContain('Porto Alegre')

    await wrapper.get('.masthead button').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/')
    expect(wrapper.text()).toContain(copy.idle)
    expect(wrapper.text()).not.toContain('21,2')
  })

  it('localização recusada não coloca coordenadas na rota', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'geolocation')
    const getCurrentPosition = vi.fn(
      (
        _success: (position: { coords: { latitude: number; longitude: number } }) => void,
        error?: (reason: unknown) => void,
      ) => {
        error?.(new Error('denied'))
      },
    )
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    })

    try {
      const { router, wrapper } = await mountAt('/')
      await wrapper.get('form button[type="button"]').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.fullPath).toBe('/?geo=1')
      expect(router.currentRoute.value.fullPath).not.toMatch(/-?\d+\.\d+/)
      expect(fetchWeatherByCoords).not.toHaveBeenCalled()
      expect(wrapper.text()).toContain(copy.locateDenied)
      expect(wrapper.text()).toContain(copy.github)
      expect(wrapper.text()).toContain(copy.developedBy)
    } finally {
      if (descriptor != null) {
        Object.defineProperty(navigator, 'geolocation', descriptor)
      } else {
        Reflect.deleteProperty(navigator, 'geolocation')
      }
    }
  })
})
