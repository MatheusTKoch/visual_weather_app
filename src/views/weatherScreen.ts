import { reactive } from 'vue'
import { copy } from '@/domain/copy'
import { parseSceneOverride, sceneViewFromSnapshot } from '@/domain/weather'
import type { Place, SceneKind, SceneView, ScreenStatus, WeatherSnapshot } from '@/domain/weather'
import { WeatherRequestError } from '@/services/openMeteo'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

const OVERRIDE_LOOK: Record<SceneKind, { cloudCover: number; precipitation: number }> = {
  clear: { cloudCover: 0, precipitation: 0 },
  'partly-cloudy': { cloudCover: 45, precipitation: 0 },
  cloudy: { cloudCover: 80, precipitation: 0 },
  fog: { cloudCover: 90, precipitation: 0 },
  drizzle: { cloudCover: 70, precipitation: 0.5 },
  rain: { cloudCover: 85, precipitation: 4 },
  snow: { cloudCover: 50, precipitation: 2 },
  storm: { cloudCover: 100, precipitation: 8 },
}

export interface WeatherScreenServices {
  searchPlaces: (name: string) => Promise<Place[]>
  fetchWeather: (place: Place) => Promise<WeatherSnapshot>
  fetchWeatherByCoords: (
    latitude: number,
    longitude: number,
    label: string,
  ) => Promise<WeatherSnapshot>
}

export interface GeoPosition {
  coords: {
    latitude: number
    longitude: number
  }
}

export interface GeoClient {
  getCurrentPosition(
    success: (position: GeoPosition) => void,
    error?: (reason: unknown) => void,
  ): void
}

export interface RouteWeatherInput {
  cidade?: string | null
  cena?: string | null
  geo?: string | null
}

export interface LocateLocation {
  name: 'Home'
  query: {
    geo: '1'
  }
}

export interface ResultLocation {
  name: 'Resultado'
  params: {
    cidade: string
  }
}

export interface WeatherScreen {
  status: ScreenStatus
  snapshot: WeatherSnapshot | null
  errorMessage: string | null
  loadCity: (name: string) => Promise<void>
  locate: () => Promise<void>
  reset: () => void
  applyRoute: (input: RouteWeatherInput) => Promise<void>
}

export function firstQueryValue(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' ? raw : null
}

export function cidadeFromParam(value: unknown): string {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' ? raw : ''
}

export function forceFallbackFromQuery(value: string | null | undefined): boolean {
  return value === '0'
}

export function locateLocation(): LocateLocation {
  return { name: 'Home', query: { geo: '1' } }
}

export function resultLocation(cidade: string): ResultLocation | null {
  const name = cidade.trim()
  if (name === '') return null
  return { name: 'Resultado', params: { cidade: name } }
}

export function resolveScene(input: {
  override: SceneKind | null
  snapshot: WeatherSnapshot | null
  reducedMotion: boolean
}): SceneView {
  if (input.override != null) {
    const look = OVERRIDE_LOOK[input.override]
    return {
      kind: input.override,
      isDay: true,
      cloudCover: look.cloudCover,
      precipitation: look.precipitation,
      windSpeed: 0,
      reducedMotion: false,
    }
  }

  if (input.snapshot != null) {
    return sceneViewFromSnapshot(input.snapshot, input.reducedMotion)
  }

  return {
    kind: 'clear',
    isDay: true,
    cloudCover: 0,
    precipitation: 0,
    windSpeed: 0,
    reducedMotion: input.reducedMotion,
  }
}

export function subscribeReducedMotion(onChange: (matches: boolean) => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    onChange(false)
    return () => {}
  }

  let media: MediaQueryList
  try {
    media = window.matchMedia(REDUCED_MOTION_QUERY)
  } catch {
    onChange(false)
    return () => {}
  }

  onChange(media.matches)
  const listener = (): void => {
    onChange(media.matches)
  }

  if (typeof media.addEventListener !== 'function') {
    return () => {}
  }

  media.addEventListener('change', listener)
  return () => {
    media.removeEventListener('change', listener)
  }
}

export function createWeatherScreen(
  services: WeatherScreenServices,
  geolocation?: GeoClient | null,
): WeatherScreen {
  let requestId = 0

  const screen = reactive<WeatherScreen>({
    status: 'idle',
    snapshot: null,
    errorMessage: null,
    loadCity: (name) => loadCity(name),
    locate: () => locate(),
    reset: () => reset(),
    applyRoute: (input) => applyRoute(input),
  })

  return screen

  function current(id: number): boolean {
    return id === requestId
  }

  function fail(id: number, message: string): void {
    if (!current(id)) return
    screen.status = 'error'
    screen.errorMessage = message
  }

  async function loadCity(name: string): Promise<void> {
    const query = name.trim()
    if (query === '') return

    const id = ++requestId
    screen.status = 'loading'
    screen.errorMessage = null

    try {
      const places = await services.searchPlaces(query)
      if (!current(id)) return

      const place = places[0]
      if (place === undefined) {
        screen.snapshot = null
        screen.status = 'not-found'
        screen.errorMessage = null
        return
      }

      const snapshot = await services.fetchWeather(place)
      if (!current(id)) return
      screen.snapshot = snapshot
      screen.status = 'ready'
      screen.errorMessage = null
    } catch (error: unknown) {
      if (error instanceof WeatherRequestError) {
        fail(id, copy.error)
        return
      }
      fail(id, copy.error)
    }
  }

  async function locate(): Promise<void> {
    const id = ++requestId
    screen.status = 'loading'
    screen.errorMessage = null

    const position = await readPosition(client())
    if (!current(id)) return
    if (position == null) {
      fail(id, copy.locateDenied)
      return
    }

    try {
      const snapshot = await services.fetchWeatherByCoords(
        position.coords.latitude,
        position.coords.longitude,
        copy.locateName,
      )
      if (!current(id)) return
      screen.snapshot = snapshot
      screen.status = 'ready'
      screen.errorMessage = null
    } catch (error: unknown) {
      if (error instanceof WeatherRequestError) {
        fail(id, copy.error)
        return
      }
      fail(id, copy.error)
    }
  }

  function reset(): void {
    requestId += 1
    screen.status = 'idle'
    screen.snapshot = null
    screen.errorMessage = null
  }

  async function applyRoute(input: RouteWeatherInput): Promise<void> {
    if (parseSceneOverride(input.cena) != null) {
      requestId += 1
      screen.status = 'idle'
      screen.errorMessage = null
      return
    }

    if (input.geo === '1') {
      await locate()
      return
    }

    const cidade = input.cidade?.trim() ?? ''
    if (cidade === '') return
    await loadCity(cidade)
  }

  function client(): GeoClient | null {
    if (geolocation !== undefined) return geolocation
    return readNavigatorGeolocation()
  }
}

function readPosition(geo: GeoClient | null): Promise<GeoPosition | null> {
  if (geo == null) return Promise.resolve(null)

  return new Promise((resolve) => {
    try {
      geo.getCurrentPosition(
        (position) => resolve(position),
        () => resolve(null),
      )
    } catch {
      resolve(null)
    }
  })
}

function readNavigatorGeolocation(): GeoClient | null {
  if (typeof navigator === 'undefined' || navigator.geolocation == null) return null
  const geo = navigator.geolocation
  if (typeof geo.getCurrentPosition !== 'function') return null

  return {
    getCurrentPosition(success, error) {
      geo.getCurrentPosition(
        (position) => {
          success({
            coords: {
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
            },
          })
        },
        () => {
          error?.(new Error('geolocation'))
        },
      )
    },
  }
}
