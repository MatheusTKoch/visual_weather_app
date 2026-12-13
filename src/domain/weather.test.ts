import { describe, expect, it } from 'vitest'
import {
  SCENE_KINDS,
  mapWeatherCode,
  parseSceneOverride,
  sceneLabel,
  sceneViewFromSnapshot,
  windCardinal,
} from './weather'
import type { CurrentConditions, SceneKind, WeatherSnapshot } from './weather'

const codes: ReadonlyArray<readonly [number, SceneKind]> = [
  [0, 'clear'],
  [1, 'partly-cloudy'],
  [2, 'partly-cloudy'],
  [3, 'cloudy'],
  [45, 'fog'],
  [48, 'fog'],
  [51, 'drizzle'],
  [53, 'drizzle'],
  [55, 'drizzle'],
  [56, 'drizzle'],
  [57, 'drizzle'],
  [61, 'rain'],
  [63, 'rain'],
  [65, 'rain'],
  [66, 'rain'],
  [67, 'rain'],
  [80, 'rain'],
  [81, 'rain'],
  [82, 'rain'],
  [71, 'snow'],
  [73, 'snow'],
  [75, 'snow'],
  [77, 'snow'],
  [85, 'snow'],
  [86, 'snow'],
  [95, 'storm'],
  [96, 'storm'],
  [99, 'storm'],
  [4, 'cloudy'],
  [50, 'cloudy'],
  [999, 'cloudy'],
]

const labels: Record<SceneKind, string> = {
  clear: 'Céu limpo',
  'partly-cloudy': 'Parcialmente nublado',
  cloudy: 'Nublado',
  fog: 'Neblina',
  drizzle: 'Garoa',
  rain: 'Chuva',
  snow: 'Neve',
  storm: 'Tempestade',
}

const rose: ReadonlyArray<readonly [number, 'N' | 'NE' | 'L' | 'SE' | 'S' | 'SO' | 'O' | 'NO']> = [
  [0, 'N'],
  [45, 'NE'],
  [90, 'L'],
  [135, 'SE'],
  [180, 'S'],
  [225, 'SO'],
  [270, 'O'],
  [315, 'NO'],
  [359, 'N'],
  [360, 'N'],
]

function snapshot(current: Partial<CurrentConditions> = {}): WeatherSnapshot {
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
      time: '2026-12-13T14:00',
      temperature: 22,
      apparentTemperature: 21,
      humidity: 60,
      precipitation: 1.5,
      weatherCode: 61,
      cloudCover: 80,
      windSpeed: 12,
      windDirection: 180,
      isDay: false,
      scene: 'rain',
      ...current,
    },
    hourly: [
      {
        time: '2026-12-13T14:00',
        temperature: 9,
        precipitationProbability: 10,
        weatherCode: 71,
        scene: 'snow',
      },
    ],
    daily: [],
    fetchedAt: '2026-12-13T17:00:00.000Z',
  }
}

describe('mapWeatherCode', () => {
  it('mapeia céu limpo à noite como clear', () => {
    expect(mapWeatherCode(0, false)).toBe('clear')
  })

  it('mapeia o código 999 como cloudy', () => {
    expect(mapWeatherCode(999, true)).toBe('cloudy')
    expect(mapWeatherCode(999, false)).toBe('cloudy')
  })

  it.each(codes)('código %s → %s, de dia e de noite', (code, kind) => {
    expect(mapWeatherCode(code, true)).toBe(kind)
    expect(mapWeatherCode(code, false)).toBe(kind)
  })
})

describe('sceneLabel', () => {
  it.each(SCENE_KINDS)('rótulo de %s', (kind) => {
    expect(sceneLabel(kind)).toBe(labels[kind])
  })
})

describe('windCardinal', () => {
  it.each(rose)('%s° → %s', (degrees, cardinal) => {
    expect(windCardinal(degrees)).toBe(cardinal)
  })

  it('normaliza ângulos negativos e acima de 360', () => {
    expect(windCardinal(-90)).toBe('O')
    expect(windCardinal(450)).toBe('L')
  })
})

describe('parseSceneOverride', () => {
  it.each(SCENE_KINDS)('aceita %s', (kind) => {
    expect(parseSceneOverride(kind)).toBe(kind)
  })

  it.each([null, undefined, '', 'rainbow', 'Clear', 'chuva'])('rejeita %s', (value) => {
    expect(parseSceneOverride(value)).toBeNull()
  })
})

describe('sceneViewFromSnapshot', () => {
  it('lê a condição atual e o reducedMotion', () => {
    const view = sceneViewFromSnapshot(snapshot(), true)

    expect(view).toEqual({
      kind: 'rain',
      isDay: false,
      cloudCover: 80,
      precipitation: 1.5,
      windSpeed: 12,
      reducedMotion: true,
    })
  })

  it('não usa a cena horária no lugar da atual', () => {
    const view = sceneViewFromSnapshot(snapshot({ scene: 'clear', isDay: true }), false)

    expect(view.kind).toBe('clear')
    expect(view.isDay).toBe(true)
    expect(view.reducedMotion).toBe(false)
  })
})
