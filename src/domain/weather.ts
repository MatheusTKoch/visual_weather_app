export const SCENE_KINDS = [
  'clear',
  'partly-cloudy',
  'cloudy',
  'fog',
  'drizzle',
  'rain',
  'snow',
  'storm',
] as const

export type SceneKind = (typeof SCENE_KINDS)[number]

export type ScreenStatus = 'idle' | 'loading' | 'ready' | 'not-found' | 'error'

export interface Place {
  name: string
  country: string
  admin1: string | null
  latitude: number
  longitude: number
  timezone: string
}

export interface CurrentConditions {
  time: string
  temperature: number
  apparentTemperature: number
  humidity: number
  precipitation: number
  weatherCode: number
  cloudCover: number
  windSpeed: number
  windDirection: number
  isDay: boolean
  scene: SceneKind
}

export interface HourlyPoint {
  time: string
  temperature: number
  precipitationProbability: number
  weatherCode: number
  scene: SceneKind
}

export interface DailyPoint {
  date: string
  tempMax: number
  tempMin: number
  precipitationProbability: number
  weatherCode: number
  scene: SceneKind
  sunrise: string
  sunset: string
  uvIndex: number | null
}

export interface WeatherSnapshot {
  place: Place
  current: CurrentConditions
  hourly: HourlyPoint[]
  daily: DailyPoint[]
  fetchedAt: string
}

export interface SceneView {
  kind: SceneKind
  isDay: boolean
  cloudCover: number
  precipitation: number
  windSpeed: number
  reducedMotion: boolean
}

const WEATHER_CODES: Readonly<Record<number, SceneKind>> = {
  0: 'clear',
  1: 'partly-cloudy',
  2: 'partly-cloudy',
  3: 'cloudy',
  45: 'fog',
  48: 'fog',
  51: 'drizzle',
  53: 'drizzle',
  55: 'drizzle',
  56: 'drizzle',
  57: 'drizzle',
  61: 'rain',
  63: 'rain',
  65: 'rain',
  66: 'rain',
  67: 'rain',
  80: 'rain',
  81: 'rain',
  82: 'rain',
  71: 'snow',
  73: 'snow',
  75: 'snow',
  77: 'snow',
  85: 'snow',
  86: 'snow',
  95: 'storm',
  96: 'storm',
  99: 'storm',
}

const SCENE_LABELS: Record<SceneKind, string> = {
  clear: 'Céu limpo',
  'partly-cloudy': 'Parcialmente nublado',
  cloudy: 'Nublado',
  fog: 'Neblina',
  drizzle: 'Garoa',
  rain: 'Chuva',
  snow: 'Neve',
  storm: 'Tempestade',
}

const CARDINALS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'] as const

/** `isDay` permanece na assinatura e não altera o kind. */
export function mapWeatherCode(code: number, isDay: boolean): SceneKind {
  void isDay
  return WEATHER_CODES[code] ?? 'cloudy'
}

export function sceneLabel(kind: SceneKind): string {
  return SCENE_LABELS[kind]
}

export function windCardinal(degrees: number): (typeof CARDINALS)[number] {
  const normalized = ((degrees % 360) + 360) % 360
  const index = Math.round(normalized / 45) % 8
  return CARDINALS[index] ?? 'N'
}

export function sceneViewFromSnapshot(
  snapshot: WeatherSnapshot,
  reducedMotion: boolean,
): SceneView {
  return {
    kind: snapshot.current.scene,
    isDay: snapshot.current.isDay,
    cloudCover: snapshot.current.cloudCover,
    precipitation: snapshot.current.precipitation,
    windSpeed: snapshot.current.windSpeed,
    reducedMotion,
  }
}

export function parseSceneOverride(value: string | null | undefined): SceneKind | null {
  if (value == null) {
    return null
  }

  for (const kind of SCENE_KINDS) {
    if (kind === value) {
      return kind
    }
  }

  return null
}
