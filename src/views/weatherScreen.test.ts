import { createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it, vi } from 'vitest'
import { copy } from '@/domain/copy'
import { SCENE_KINDS, sceneViewFromSnapshot } from '@/domain/weather'
import type { Place, SceneKind, WeatherSnapshot } from '@/domain/weather'
import { WeatherRequestError } from '@/services/openMeteo'
import {
  createWeatherScreen,
  forceFallbackFromQuery,
  resolveScene,
  resultLocation,
  subscribeReducedMotion,
  type GeoClient,
  type WeatherScreenServices,
} from './weatherScreen'

function portoAlegre(name = 'Porto Alegre'): WeatherSnapshot {
  return {
    place: {
      name,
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

function place(name: string, latitude = -30.03): Place {
  return {
    name,
    country: 'Brasil',
    admin1: null,
    latitude,
    longitude: -51.23,
    timezone: 'America/Sao_Paulo',
  }
}

function services(): WeatherScreenServices {
  return {
    searchPlaces: vi.fn(async () => []),
    fetchWeather: vi.fn(async () => portoAlegre()),
    fetchWeatherByCoords: vi.fn(async () => portoAlegre(copy.locateName)),
  }
}

function deniedGeo(): GeoClient {
  return {
    getCurrentPosition(_success, error) {
      error?.(new Error('denied'))
    },
  }
}

describe('weatherScreen', () => {
  it('cidade achada produz snapshot ready e busca pelo nome', async () => {
    const api = services()
    const first = place('Porto Alegre', -30.03)
    const second = place('Porto Alegre', -30.1)
    const snapshot = portoAlegre()
    vi.mocked(api.searchPlaces).mockResolvedValue([first, second])
    vi.mocked(api.fetchWeather).mockResolvedValue(snapshot)
    const screen = createWeatherScreen(api)

    const pending = screen.loadCity('Porto Alegre')
    expect(screen.status).toBe('loading')
    await pending

    expect(screen.status).toBe('ready')
    expect(screen.snapshot).toEqual(snapshot)
    expect(api.searchPlaces).toHaveBeenCalledTimes(1)
    expect(api.searchPlaces).toHaveBeenCalledWith('Porto Alegre')
    expect(api.fetchWeather).toHaveBeenCalledTimes(1)
    expect(api.fetchWeather).toHaveBeenCalledWith(first)
  })

  it('geocoding vazio marca not-found e zera o snapshot', async () => {
    const api = services()
    const previous = portoAlegre()
    vi.mocked(api.searchPlaces).mockResolvedValueOnce([previous.place])
    vi.mocked(api.fetchWeather).mockResolvedValueOnce(previous)
    const screen = createWeatherScreen(api)
    await screen.loadCity('Porto Alegre')

    vi.mocked(api.searchPlaces).mockResolvedValueOnce([])
    await screen.loadCity('Narnia')

    expect(screen.status).toBe('not-found')
    expect(screen.snapshot).toBeNull()
    expect(api.fetchWeather).toHaveBeenCalledTimes(1)
  })

  it('WeatherRequestError marca error, usa copy.error e conserva o snapshot', async () => {
    const api = services()
    const previous = portoAlegre()
    vi.mocked(api.searchPlaces).mockResolvedValue([previous.place])
    vi.mocked(api.fetchWeather).mockResolvedValueOnce(previous)
    const screen = createWeatherScreen(api)
    await screen.loadCity('Porto Alegre')

    const failure = new WeatherRequestError('HTTP 500')
    expect(failure).toBeInstanceOf(WeatherRequestError)
    vi.mocked(api.fetchWeather).mockRejectedValueOnce(failure)

    const pending = screen.loadCity('Curitiba')
    expect(screen.status).toBe('loading')
    expect(screen.snapshot).toEqual(previous)
    await pending

    expect(screen.status).toBe('error')
    expect(screen.errorMessage).toBe(copy.error)
    expect(screen.snapshot).toEqual(previous)
  })

  it('localização recusada marca error com copy.locateDenied e não busca coordenadas', async () => {
    const api = services()
    const previous = portoAlegre()
    vi.mocked(api.searchPlaces).mockResolvedValue([previous.place])
    vi.mocked(api.fetchWeather).mockResolvedValue(previous)
    const screen = createWeatherScreen(api, deniedGeo())
    await screen.loadCity('Porto Alegre')

    await screen.locate()

    expect(screen.status).toBe('error')
    expect(screen.errorMessage).toBe(copy.locateDenied)
    expect(screen.snapshot).toEqual(previous)
    expect(api.fetchWeatherByCoords).not.toHaveBeenCalled()
  })

  it('cena=rain não chama a API e monta a cena de chuva de dia', async () => {
    const api = services()
    const screen = createWeatherScreen(api)

    await screen.applyRoute({ cidade: 'Porto Alegre', cena: 'rain' })

    expect(api.searchPlaces).not.toHaveBeenCalled()
    expect(api.fetchWeather).not.toHaveBeenCalled()
    expect(screen.status).toBe('idle')
    const scene = resolveScene({
      override: 'rain',
      snapshot: screen.snapshot,
      reducedMotion: true,
    })
    expect(scene.kind).toBe('rain')
    expect(scene.isDay).toBe(true)
    expect(scene.precipitation).toBeGreaterThan(0)
    expect(scene.reducedMotion).toBe(false)
  })

  it('webgl=0 liga forceFallback e qualquer outro valor desliga', () => {
    expect(forceFallbackFromQuery('0')).toBe(true)
    expect(forceFallbackFromQuery('1')).toBe(false)
    expect(forceFallbackFromQuery('false')).toBe(false)
    expect(forceFallbackFromQuery('')).toBe(false)
    expect(forceFallbackFromQuery(null)).toBe(false)
    expect(forceFallbackFromQuery(undefined)).toBe(false)
  })

  it('ignora busca em branco sem chamar a API', async () => {
    const api = services()
    const screen = createWeatherScreen(api)

    await screen.loadCity('   ')
    await screen.applyRoute({ cidade: '  ', cena: null })

    expect(resultLocation('   ')).toBeNull()
    expect(api.searchPlaces).not.toHaveBeenCalled()
    expect(screen.status).toBe('idle')
  })

  it('navega com o nome cru e o path codifica a cidade uma vez', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'Home', component: { template: '<div />' } },
        { path: '/resultado/:cidade', name: 'Resultado', component: { template: '<div />' } },
      ],
    })
    const cidade = 'São Paulo'
    const location = resultLocation(`  ${cidade}  `)
    expect(location?.params.cidade).toBe(cidade)

    await router.push(location!)

    expect(router.currentRoute.value.params.cidade).toBe(cidade)
    expect(router.currentRoute.value.fullPath).toBe(`/resultado/${encodeURIComponent(cidade)}`)
    expect(router.currentRoute.value.fullPath).not.toContain('%25')
  })

  it('cena inválida segue para a busca e o override válido cobre cada kind', async () => {
    const api = services()
    const snapshot = portoAlegre()
    vi.mocked(api.searchPlaces).mockResolvedValue([snapshot.place])
    vi.mocked(api.fetchWeather).mockResolvedValue(snapshot)
    const screen = createWeatherScreen(api)

    await screen.applyRoute({ cidade: 'Porto Alegre', cena: 'arco-iris' })

    expect(api.searchPlaces).toHaveBeenCalledWith('Porto Alegre')
    expect(screen.status).toBe('ready')

    const looks: Record<SceneKind, { cloudCover: number; precipitation: number }> = {
      clear: { cloudCover: 0, precipitation: 0 },
      'partly-cloudy': { cloudCover: 45, precipitation: 0 },
      cloudy: { cloudCover: 80, precipitation: 0 },
      fog: { cloudCover: 90, precipitation: 0 },
      drizzle: { cloudCover: 70, precipitation: 0.5 },
      rain: { cloudCover: 85, precipitation: 4 },
      snow: { cloudCover: 50, precipitation: 2 },
      storm: { cloudCover: 100, precipitation: 8 },
    }

    for (const kind of SCENE_KINDS) {
      const scene = resolveScene({ override: kind, snapshot, reducedMotion: true })
      expect(scene).toEqual({
        kind,
        isDay: true,
        cloudCover: looks[kind].cloudCover,
        precipitation: looks[kind].precipitation,
        windSpeed: 0,
        reducedMotion: false,
      })
    }
  })

  it('sem override usa o snapshot ou o céu limpo ocioso', () => {
    const snapshot = portoAlegre()
    expect(resolveScene({ override: null, snapshot, reducedMotion: true })).toEqual(
      sceneViewFromSnapshot(snapshot, true),
    )
    expect(resolveScene({ override: null, snapshot: null, reducedMotion: false })).toEqual({
      kind: 'clear',
      isDay: true,
      cloudCover: 0,
      precipitation: 0,
      windSpeed: 0,
      reducedMotion: false,
    })
  })

  it('localização aceita chama fetchWeatherByCoords com copy.locateName', async () => {
    const api = services()
    const snapshot = portoAlegre(copy.locateName)
    vi.mocked(api.fetchWeatherByCoords).mockResolvedValue(snapshot)
    const geo: GeoClient = {
      getCurrentPosition(success) {
        success({ coords: { latitude: -30.03, longitude: -51.23 } })
      },
    }
    const screen = createWeatherScreen(api, geo)

    await screen.locate()

    expect(api.fetchWeatherByCoords).toHaveBeenCalledWith(-30.03, -51.23, copy.locateName)
    expect(screen.status).toBe('ready')
    expect(screen.snapshot).toEqual(snapshot)
  })

  it('geo=1 consulta a localização e o reset volta ao início', async () => {
    const api = services()
    const snapshot = portoAlegre(copy.locateName)
    vi.mocked(api.fetchWeatherByCoords).mockResolvedValue(snapshot)
    const geo: GeoClient = {
      getCurrentPosition(success) {
        success({ coords: { latitude: -30.03, longitude: -51.23 } })
      },
    }
    const screen = createWeatherScreen(api, geo)

    await screen.applyRoute({ cidade: 'Porto Alegre', geo: '1' })

    expect(api.searchPlaces).not.toHaveBeenCalled()
    expect(api.fetchWeatherByCoords).toHaveBeenCalledOnce()
    expect(screen.status).toBe('ready')

    screen.reset()

    expect(screen.status).toBe('idle')
    expect(screen.snapshot).toBeNull()
    expect(screen.errorMessage).toBeNull()
  })

  it('atualiza reducedMotion quando a media query muda e assume false sem matchMedia', () => {
    const listeners = new Set<() => void>()
    let matches = false
    const media = {
      get matches() {
        return matches
      },
      addEventListener(_type: string, listener: () => void) {
        listeners.add(listener)
      },
      removeEventListener(_type: string, listener: () => void) {
        listeners.delete(listener)
      },
    }
    vi.stubGlobal('matchMedia', () => media)

    const seen: boolean[] = []
    const stop = subscribeReducedMotion((value) => seen.push(value))
    expect(seen).toEqual([false])
    matches = true
    for (const listener of listeners) listener()
    expect(seen).toEqual([false, true])
    stop()

    vi.stubGlobal('matchMedia', undefined)
    const fallback: boolean[] = []
    const stopFallback = subscribeReducedMotion((value) => fallback.push(value))
    expect(fallback).toEqual([false])
    stopFallback()
    vi.unstubAllGlobals()
  })
})
