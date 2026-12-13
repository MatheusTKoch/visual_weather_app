import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import forecastPortoAlegre from '../fixtures/forecast-porto-alegre.json'
import geocodingEmpty from '../fixtures/geocoding-empty.json'
import geocodingPortoAlegre from '../fixtures/geocoding-porto-alegre.json'
import type { Place } from '../domain/weather'
import { WeatherRequestError, fetchWeather, fetchWeatherByCoords, searchPlaces } from './openMeteo'

const portoAlegre: Place = {
  name: 'Porto Alegre',
  country: 'Brasil',
  admin1: 'Rio Grande do Sul',
  latitude: -30.03283,
  longitude: -51.23019,
  timezone: 'America/Sao_Paulo',
}

const FORECAST_PARAMS = [
  'latitude=-30.03283',
  'longitude=-51.23019',
  'current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,is_day',
  'hourly=temperature_2m,precipitation_probability,weather_code',
  'daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max',
  'timezone=auto',
  'forecast_days=7',
  'wind_speed_unit=kmh',
  'precipitation_unit=mm',
] as const

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input
  }
  if (input instanceof URL) {
    return input.href
  }
  return input.url
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function fakeFetch(impl: (url: string) => Response | Promise<Response>): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL) => impl(requestUrl(input))) as typeof fetch
}

describe('openMeteo', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('cidade encontrada produz o snapshot do dia', async () => {
    const fetcher = fakeFetch((url) => {
      if (url.includes('geocoding-api.open-meteo.com')) {
        return jsonResponse(geocodingPortoAlegre)
      }
      if (url.includes('api.open-meteo.com')) {
        return jsonResponse(forecastPortoAlegre)
      }
      throw new Error(`URL inesperada: ${url}`)
    })
    const now = () => new Date('2026-12-14T02:30:00.000Z')

    const places = await searchPlaces('Porto Alegre', fetcher)
    expect(places).toEqual([portoAlegre])

    const place = places[0]
    if (place === undefined) {
      throw new Error('busca sem resultados')
    }

    const snapshot = await fetchWeather(place, fetcher, now)

    expect(snapshot.place).toEqual(portoAlegre)
    expect(snapshot.fetchedAt).toBe('2026-12-14T02:30:00.000Z')
    expect(snapshot.current).toEqual({
      time: '2026-12-13T15:00',
      temperature: 22.4,
      apparentTemperature: 24.1,
      humidity: 86,
      precipitation: 1.4,
      weatherCode: 61,
      cloudCover: 92,
      windSpeed: 14.8,
      windDirection: 160,
      isDay: true,
      scene: 'rain',
    })
    expect(snapshot.hourly).toEqual([
      {
        time: '2026-12-13T14:00',
        temperature: 21.3,
        precipitationProbability: 70,
        weatherCode: 61,
        scene: 'rain',
      },
      {
        time: '2026-12-13T15:00',
        temperature: 22.4,
        precipitationProbability: 85,
        weatherCode: 80,
        scene: 'rain',
      },
    ])
    expect(snapshot.daily).toEqual([
      {
        date: '2026-12-13',
        tempMax: 26.1,
        tempMin: 19.4,
        precipitationProbability: 90,
        weatherCode: 61,
        scene: 'rain',
        sunrise: '2026-12-13T05:18',
        sunset: '2026-12-13T19:24',
        uvIndex: 6.5,
      },
      {
        date: '2026-12-14',
        tempMax: 28.7,
        tempMin: 20.2,
        precipitationProbability: 25,
        weatherCode: 3,
        scene: 'cloudy',
        sunrise: '2026-12-14T05:19',
        sunset: '2026-12-14T19:25',
        uvIndex: null,
      },
    ])
  })

  it('a URL do forecast contém os parâmetros da Open-Meteo e não contém apikey', async () => {
    const urls: string[] = []
    const fetcher = fakeFetch((url) => {
      urls.push(url)
      return jsonResponse(forecastPortoAlegre)
    })
    const now = () => new Date('2026-12-13T18:00:00.000Z')

    await fetchWeather(portoAlegre, fetcher, now)

    const url = urls[0]
    if (url === undefined) {
      throw new Error('fetch não foi chamado')
    }

    expect(url.startsWith('https://api.open-meteo.com/v1/forecast?')).toBe(true)
    for (const param of FORECAST_PARAMS) {
      expect(url).toContain(param)
    }
    expect(url.toLowerCase()).not.toContain('apikey')
    expect(url).not.toContain('latitude=-30.03&')
    expect(url).not.toContain('longitude=-51.23&')
  })

  it('geocoding vazio devolve lista vazia', async () => {
    const absent = fakeFetch(() => jsonResponse(geocodingEmpty))
    await expect(searchPlaces('Lugar Nenhum', absent)).resolves.toEqual([])

    const emptyList = fakeFetch(() => jsonResponse({ results: [], generationtime_ms: 0.2 }))
    await expect(searchPlaces('Lugar Nenhum', emptyList)).resolves.toEqual([])
  })

  it('devolve a lista inteira e codifica o nome', async () => {
    const mock = vi.fn(async (input: RequestInfo | URL) => {
      expect(requestUrl(input)).toBe(
        'https://geocoding-api.open-meteo.com/v1/search?name=Porto%20Alegre&count=5&language=pt&format=json',
      )
      return jsonResponse({
        results: [
          {
            name: 'Porto Alegre',
            country: 'Brasil',
            admin1: 'Rio Grande do Sul',
            latitude: -30.03283,
            longitude: -51.23019,
            timezone: 'America/Sao_Paulo',
          },
          {
            name: 'Porto',
            country: 'Portugal',
            latitude: 41.14961,
            longitude: -8.61099,
            timezone: 'Europe/Lisbon',
          },
        ],
      })
    })

    await expect(searchPlaces('Porto Alegre', mock as typeof fetch)).resolves.toEqual([
      portoAlegre,
      {
        name: 'Porto',
        country: 'Portugal',
        admin1: null,
        latitude: 41.14961,
        longitude: -8.61099,
        timezone: 'Europe/Lisbon',
      },
    ])
  })

  it('HTTP 500 lança WeatherRequestError e não grava cache', async () => {
    const mock = vi.fn(async () => new Response('falha', { status: 500 }))
    const fetcher = mock as typeof fetch
    const now = () => new Date('2026-12-13T15:00:00.000Z')

    await expect(searchPlaces('Porto Alegre', fetcher)).rejects.toBeInstanceOf(WeatherRequestError)
    await expect(fetchWeather(portoAlegre, fetcher, now)).rejects.toBeInstanceOf(WeatherRequestError)
    await expect(fetchWeather(portoAlegre, fetcher, now)).rejects.toBeInstanceOf(WeatherRequestError)

    expect(mock).toHaveBeenCalledTimes(3)
    expect(sessionStorage.length).toBe(0)
  })

  it('reusa o cache na mesma hora UTC e busca de novo na hora seguinte', async () => {
    const mock = vi.fn(async () => jsonResponse(forecastPortoAlegre))
    const fetcher = mock as typeof fetch

    const first = await fetchWeather(portoAlegre, fetcher, () => new Date('2026-12-13T02:30:00.000Z'))
    const second = await fetchWeather(portoAlegre, fetcher, () => new Date('2026-12-13T02:45:00.000Z'))

    expect(mock).toHaveBeenCalledTimes(1)
    expect(second).toEqual(first)
    expect(sessionStorage.getItem('om:-30.03:-51.23:2026-12-13T02')).not.toBeNull()

    const third = await fetchWeather(portoAlegre, fetcher, () => new Date('2026-12-13T03:00:00.000Z'))

    expect(mock).toHaveBeenCalledTimes(2)
    expect(third.fetchedAt).toBe('2026-12-13T03:00:00.000Z')
    expect(sessionStorage.getItem('om:-30.03:-51.23:2026-12-13T03')).not.toBeNull()
  })

  it('JSON inválido no cache dispara busca nova', async () => {
    const key = 'om:-30.03:-51.23:2026-12-13T15'
    sessionStorage.setItem(key, '{não é json')
    const getItem = vi.spyOn(sessionStorage, 'getItem')
    const mock = vi.fn(async () => jsonResponse(forecastPortoAlegre))

    const snapshot = await fetchWeather(
      portoAlegre,
      mock as typeof fetch,
      () => new Date('2026-12-13T15:20:00.000Z'),
    )

    expect(getItem).toHaveBeenCalledWith(key)
    expect(mock).toHaveBeenCalledTimes(1)
    expect(snapshot.current.scene).toBe('rain')
    expect(JSON.parse(sessionStorage.getItem(key) ?? '')).toMatchObject({
      current: { scene: 'rain', weatherCode: 61 },
    })
  })

  it('busca por coordenadas sem geocoder e usa o fuso da previsão', async () => {
    const mock = vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input)
      expect(url).not.toContain('geocoding-api')
      expect(url).toContain('latitude=-30.11111')
      expect(url).toContain('longitude=-51.99999')
      return jsonResponse(forecastPortoAlegre)
    })

    const snapshot = await fetchWeatherByCoords(
      -30.11111,
      -51.99999,
      'Localização atual',
      mock as typeof fetch,
      () => new Date('2026-12-13T15:00:00.000Z'),
    )

    expect(snapshot.place).toEqual({
      name: 'Localização atual',
      country: '',
      admin1: null,
      latitude: -30.11111,
      longitude: -51.99999,
      timezone: 'America/Sao_Paulo',
    })
    expect(snapshot.current.temperature).toBe(22.4)
    expect(snapshot.current.scene).toBe('rain')
  })

  it('sem timezone na previsão usa auto', async () => {
    const body = { ...forecastPortoAlegre, timezone: '' }
    const fetcher = fakeFetch(() => jsonResponse(body))

    const snapshot = await fetchWeatherByCoords(
      -30.03283,
      -51.23019,
      'Aqui',
      fetcher,
      () => new Date('2026-12-13T11:00:00.000Z'),
    )

    expect(snapshot.place.timezone).toBe('auto')
    expect(snapshot.place.country).toBe('')
    expect(snapshot.place.admin1).toBeNull()
  })

  it('is_day 0 vira false e o código 61 continua chuva', async () => {
    const body = structuredClone(forecastPortoAlegre)
    body.current.is_day = 0
    const fetcher = fakeFetch(() => jsonResponse(body))

    const snapshot = await fetchWeather(
      portoAlegre,
      fetcher,
      () => new Date('2026-12-13T21:00:00.000Z'),
    )

    expect(snapshot.current.isDay).toBe(false)
    expect(snapshot.current.scene).toBe('rain')
  })
})
