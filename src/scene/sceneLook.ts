import type { SceneKind, SceneView } from '../domain/weather'

const CLOUD_KINDS = new Set<SceneKind>([
  'partly-cloudy',
  'cloudy',
  'fog',
  'drizzle',
  'rain',
  'storm',
])

const PRECIPITATION_COUNT: Partial<Record<SceneKind, number>> = {
  drizzle: 400,
  rain: 1200,
  storm: 1200,
  snow: 800,
}

export const NARROW_VIEWPORT = 768
export const NARROW_PARTICLE_SCALE = 0.35

const DAY_SKY: Record<SceneKind, string> = {
  clear: '#6eb6f5',
  'partly-cloudy': '#8eafd0',
  cloudy: '#9aa6b3',
  fog: '#c5ccd2',
  drizzle: '#7d94a8',
  rain: '#5d7284',
  snow: '#d5e2ee',
  storm: '#3a4454',
}

const NIGHT_SKY: Record<SceneKind, string> = {
  clear: '#070b18',
  'partly-cloudy': '#101628',
  cloudy: '#171c28',
  fog: '#2a3038',
  drizzle: '#141c28',
  rain: '#101820',
  snow: '#1b2433',
  storm: '#0c1018',
}

const DAY_GROUND: Record<SceneKind, string> = {
  clear: '#7d9a62',
  'partly-cloudy': '#6d8868',
  cloudy: '#8a9088',
  fog: '#a3a8a4',
  drizzle: '#6d7c74',
  rain: '#5c6b66',
  snow: '#e7eef4',
  storm: '#3e4748',
}

const NIGHT_GROUND: Record<SceneKind, string> = {
  clear: '#1a2430',
  'partly-cloudy': '#1a222c',
  cloudy: '#1c2228',
  fog: '#2c3238',
  drizzle: '#1a2228',
  rain: '#161c22',
  snow: '#2a3440',
  storm: '#12161c',
}

const DAY_ZENITH: Record<SceneKind, string> = {
  clear: '#1d6ec8',
  'partly-cloudy': '#5d88b4',
  cloudy: '#6e7c8c',
  fog: '#aeb6bd',
  drizzle: '#6d8aa3',
  rain: '#5d758c',
  snow: '#c5d4e4',
  storm: '#3a4658',
}

const NIGHT_ZENITH: Record<SceneKind, string> = {
  clear: '#04060f',
  'partly-cloudy': '#070b16',
  cloudy: '#0c1018',
  fog: '#1a2028',
  drizzle: '#0a1018',
  rain: '#080e14',
  snow: '#101722',
  storm: '#06080e',
}

const DAY_HORIZON: Record<SceneKind, string> = {
  clear: '#d7f3ff',
  'partly-cloudy': '#e7eef5',
  cloudy: '#d5dbe3',
  fog: '#e4e8ec',
  drizzle: '#d5e0e8',
  rain: '#c5d0da',
  snow: '#f7fafc',
  storm: '#9aa6b4',
}

const NIGHT_HORIZON: Record<SceneKind, string> = {
  clear: '#1a2744',
  'partly-cloudy': '#243044',
  cloudy: '#2a3140',
  fog: '#3e4650',
  drizzle: '#243444',
  rain: '#1c2836',
  snow: '#334052',
  storm: '#161c28',
}

export function skyColor(kind: SceneKind, isDay: boolean): string {
  return isDay ? DAY_SKY[kind] : NIGHT_SKY[kind]
}

export function skyZenith(kind: SceneKind, isDay: boolean): string {
  return isDay ? DAY_ZENITH[kind] : NIGHT_ZENITH[kind]
}

export function skyHorizon(kind: SceneKind, isDay: boolean): string {
  return isDay ? DAY_HORIZON[kind] : NIGHT_HORIZON[kind]
}

export function groundColor(kind: SceneKind, isDay: boolean): string {
  return isDay ? DAY_GROUND[kind] : NIGHT_GROUND[kind]
}

export function showsClouds(kind: SceneKind, cloudCover: number): boolean {
  return cloudCover > 20 || CLOUD_KINDS.has(kind)
}

export function showsSun(kind: SceneKind, isDay: boolean): boolean {
  return isDay && (kind === 'clear' || kind === 'partly-cloudy')
}

export function isNarrowViewport(width: number): boolean {
  return width < NARROW_VIEWPORT
}

export function precipitationCount(scene: SceneView, width: number): number {
  if (scene.reducedMotion) {
    return 0
  }

  const desktop = PRECIPITATION_COUNT[scene.kind] ?? 0
  if (desktop === 0) {
    return 0
  }

  if (isNarrowViewport(width)) {
    return Math.round(desktop * NARROW_PARTICLE_SCALE)
  }

  return desktop
}
