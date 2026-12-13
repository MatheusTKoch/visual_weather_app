import { mapWeatherCode } from '../domain/weather'
import type { CurrentConditions, DailyPoint, HourlyPoint, Place, WeatherSnapshot } from '../domain/weather'

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'

const CURRENT_VARS =
  'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,is_day'
const HOURLY_VARS = 'temperature_2m,precipitation_probability,weather_code'
const DAILY_VARS =
  'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max'

export class WeatherNotFoundError extends Error {
  constructor(message = 'Cidade não encontrada.') {
    super(message)
    this.name = 'WeatherNotFoundError'
  }
}

export class WeatherRequestError extends Error {
  constructor(message = 'Falha ao consultar a Open-Meteo.') {
    super(message)
    this.name = 'WeatherRequestError'
  }
}

export function searchPlaces(name: string, fetcher?: typeof fetch): Promise<Place[]> {
  const url = `${GEOCODING_URL}?name=${encodeURIComponent(name)}&count=5&language=pt&format=json`
  return requestJson(url, fetcher).then((body) => placesFromGeocoding(body))
}

export function fetchWeather(
  place: Place,
  fetcher?: typeof fetch,
  now: () => Date = () => new Date(),
): Promise<WeatherSnapshot> {
  return loadForecast(place.latitude, place.longitude, () => place, fetcher, now)
}

export function fetchWeatherByCoords(
  latitude: number,
  longitude: number,
  label: string,
  fetcher?: typeof fetch,
  now: () => Date = () => new Date(),
): Promise<WeatherSnapshot> {
  return loadForecast(
    latitude,
    longitude,
    (body) => ({
      name: label,
      country: '',
      admin1: null,
      latitude,
      longitude,
      timezone: timezoneFromForecast(body),
    }),
    fetcher,
    now,
  )
}

function forecastUrl(latitude: number, longitude: number): string {
  const query = [
    `latitude=${latitude}`,
    `longitude=${longitude}`,
    `current=${CURRENT_VARS}`,
    `hourly=${HOURLY_VARS}`,
    `daily=${DAILY_VARS}`,
    'timezone=auto',
    'forecast_days=7',
    'wind_speed_unit=kmh',
    'precipitation_unit=mm',
  ].join('&')
  return `${FORECAST_URL}?${query}`
}

async function loadForecast(
  latitude: number,
  longitude: number,
  resolvePlace: (body: unknown) => Place,
  fetcher: typeof fetch | undefined,
  now: () => Date,
): Promise<WeatherSnapshot> {
  const clock = now()
  const key = cacheKey(latitude, longitude, clock)
  const cached = readCache(key)
  if (cached !== null) {
    return cached
  }

  const body = await requestJson(forecastUrl(latitude, longitude), fetcher)
  const snapshot = snapshotFromForecast(body, resolvePlace(body), clock.toISOString())
  writeCache(key, snapshot)
  return snapshot
}

async function requestJson(url: string, fetcher: typeof fetch | undefined): Promise<unknown> {
  // Chamada direta no padrão: extrair `fetch` quebra no navegador (Illegal invocation).
  const response = fetcher === undefined ? await fetch(url) : await fetcher(url)
  if (!response.ok) {
    throw new WeatherRequestError(`HTTP ${response.status}`)
  }

  try {
    const body: unknown = await response.json()
    return body
  } catch (error) {
    if (error instanceof WeatherRequestError) {
      throw error
    }
    throw new WeatherRequestError('Resposta inválida.')
  }
}

function placesFromGeocoding(body: unknown): Place[] {
  if (!isRecord(body) || !Array.isArray(body.results)) {
    return []
  }

  return body.results.map((item) => placeFromGeocoding(item))
}

function placeFromGeocoding(item: unknown): Place {
  if (!isRecord(item)) {
    throw new WeatherRequestError('Resultado de geocoding inválido.')
  }

  return {
    name: readString(item.name, 'name'),
    country: typeof item.country === 'string' ? item.country : '',
    admin1: typeof item.admin1 === 'string' ? item.admin1 : null,
    latitude: readNumber(item.latitude, 'latitude'),
    longitude: readNumber(item.longitude, 'longitude'),
    timezone: typeof item.timezone === 'string' ? item.timezone : '',
  }
}

function snapshotFromForecast(body: unknown, place: Place, fetchedAt: string): WeatherSnapshot {
  if (!isRecord(body) || !isRecord(body.current) || !isRecord(body.hourly) || !isRecord(body.daily)) {
    throw new WeatherRequestError('Previsão inválida.')
  }

  const current = currentFrom(body.current)
  const day = current.time.slice(0, 10)

  return {
    place,
    current,
    hourly: hourlyFrom(body.hourly, day, current.isDay),
    daily: dailyFrom(body.daily),
    fetchedAt,
  }
}

function currentFrom(current: Record<string, unknown>): CurrentConditions {
  const weatherCode = readNumber(current.weather_code, 'current.weather_code')
  const isDay = readNumber(current.is_day, 'current.is_day') === 1

  return {
    time: readString(current.time, 'current.time'),
    temperature: readNumber(current.temperature_2m, 'current.temperature_2m'),
    apparentTemperature: readNumber(current.apparent_temperature, 'current.apparent_temperature'),
    humidity: readNumber(current.relative_humidity_2m, 'current.relative_humidity_2m'),
    precipitation: readNumber(current.precipitation, 'current.precipitation'),
    weatherCode,
    cloudCover: readNumber(current.cloud_cover, 'current.cloud_cover'),
    windSpeed: readNumber(current.wind_speed_10m, 'current.wind_speed_10m'),
    windDirection: readNumber(current.wind_direction_10m, 'current.wind_direction_10m'),
    isDay,
    scene: mapWeatherCode(weatherCode, isDay),
  }
}

function hourlyFrom(hourly: Record<string, unknown>, day: string, isDay: boolean): HourlyPoint[] {
  const times = readStringArray(hourly.time, 'hourly.time')
  const points: HourlyPoint[] = []

  for (let index = 0; index < times.length; index += 1) {
    const time = times[index]
    if (time === undefined || time.slice(0, 10) !== day) {
      continue
    }

    const weatherCode = readColumnNumber(hourly.weather_code, index, 'hourly.weather_code')
    points.push({
      time,
      temperature: readColumnNumber(hourly.temperature_2m, index, 'hourly.temperature_2m'),
      precipitationProbability: readColumnNumber(
        hourly.precipitation_probability,
        index,
        'hourly.precipitation_probability',
      ),
      weatherCode,
      scene: mapWeatherCode(weatherCode, isDay),
    })
  }

  return points
}

function dailyFrom(daily: Record<string, unknown>): DailyPoint[] {
  const dates = readStringArray(daily.time, 'daily.time')

  return dates.map((date, index) => {
    const weatherCode = readColumnNumber(daily.weather_code, index, 'daily.weather_code')
    return {
      date,
      tempMax: readColumnNumber(daily.temperature_2m_max, index, 'daily.temperature_2m_max'),
      tempMin: readColumnNumber(daily.temperature_2m_min, index, 'daily.temperature_2m_min'),
      precipitationProbability: readColumnNumber(
        daily.precipitation_probability_max,
        index,
        'daily.precipitation_probability_max',
      ),
      weatherCode,
      scene: mapWeatherCode(weatherCode, true),
      sunrise: readColumnString(daily.sunrise, index, 'daily.sunrise'),
      sunset: readColumnString(daily.sunset, index, 'daily.sunset'),
      uvIndex: readUv(daily.uv_index_max, index),
    }
  })
}

function timezoneFromForecast(body: unknown): string {
  if (!isRecord(body) || typeof body.timezone !== 'string' || body.timezone === '') {
    return 'auto'
  }
  return body.timezone
}

function cacheKey(latitude: number, longitude: number, clock: Date): string {
  const horaUtc = clock.toISOString().slice(0, 13)
  return `om:${latitude.toFixed(2)}:${longitude.toFixed(2)}:${horaUtc}`
}

function readCache(key: string): WeatherSnapshot | null {
  try {
    const store = sessionStore()
    if (store === null) {
      return null
    }
    const raw = store.getItem(key)
    if (raw === null) {
      return null
    }
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) {
      return null
    }
    return parsed as unknown as WeatherSnapshot
  } catch {
    return null
  }
}

function writeCache(key: string, snapshot: WeatherSnapshot): void {
  try {
    const store = sessionStore()
    if (store === null) {
      return
    }
    store.setItem(key, JSON.stringify(snapshot))
  } catch {
    // Sem sessionStorage o app segue sem cache.
  }
}

function sessionStore(): Storage | null {
  try {
    if (typeof sessionStorage === 'undefined') {
      return null
    }
    return sessionStorage
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new WeatherRequestError(`Campo inválido: ${field}`)
  }
  return value
}

function readNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new WeatherRequestError(`Campo inválido: ${field}`)
  }
  return value
}

function asArray(value: unknown, field: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new WeatherRequestError(`Campo inválido: ${field}`)
  }
  const items: readonly unknown[] = value
  return items
}

function readStringArray(value: unknown, field: string): string[] {
  const items = asArray(value, field)
  const strings: string[] = []
  for (const item of items) {
    if (typeof item !== 'string') {
      throw new WeatherRequestError(`Campo inválido: ${field}`)
    }
    strings.push(item)
  }
  return strings
}

function readColumnNumber(column: unknown, index: number, field: string): number {
  const items = asArray(column, field)
  return readNumber(items[index], field)
}

function readColumnString(column: unknown, index: number, field: string): string {
  const items = asArray(column, field)
  return readString(items[index], field)
}

function readUv(column: unknown, index: number): number | null {
  if (!Array.isArray(column)) {
    return null
  }
  const items: readonly unknown[] = column
  const value = items[index]
  if (value == null) {
    return null
  }
  return readNumber(value, 'daily.uv_index_max')
}
