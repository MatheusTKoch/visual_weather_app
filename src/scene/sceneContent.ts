import {
  AmbientLight,
  BufferGeometry,
  DirectionalLight,
  FogExp2,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  SphereGeometry,
  type Material,
} from 'three'
import type { SceneKind, SceneView } from '../domain/weather'
import { groundColor, precipitationCount, showsClouds, showsSun } from './sceneLook'

const MIN_FLASH_GAP_MS = 4000
const MIN_FLASH_MS = 100
const MAX_FLASH_MS = 180
const MAX_STEP_MS = 50

export interface SceneContent {
  objects: Object3D[]
  fog: FogExp2 | null
  update: (deltaSeconds: number) => void
  dispose: () => void
}

export function createSceneContent(
  scene: SceneView,
  width: number,
  random: () => number = Math.random,
): SceneContent {
  const kind = scene.kind
  const isDay = scene.isDay
  const animate = !scene.reducedMotion
  const wind = Math.max(0, scene.windSpeed)
  const precipitation = Math.max(0, scene.precipitation)
  const objects: Object3D[] = []
  const geometries = new Set<BufferGeometry>()
  const materials = new Set<Material>()
  const cloudBases = new Map<Object3D, number>()

  const ambient = new AmbientLight(0xffffff, ambientIntensity(kind, isDay))
  ambient.name = 'ambient'
  objects.push(ambient)

  if (showsSun(kind, isDay)) {
    objects.push(createSun(geometries, materials))
  } else if (!isDay) {
    objects.push(createMoon(geometries, materials))
  } else {
    const overcast = new DirectionalLight(0xd5dde8, kind === 'storm' ? 0.18 : 0.4)
    overcast.name = 'overcast-light'
    overcast.position.set(2, 10, 6)
    objects.push(overcast)
    objects.push(overcast.target)
  }

  const groundMaterial = trackMaterial(
    materials,
    new MeshLambertMaterial({ color: groundColor(kind, isDay) }),
  )
  const ground = new Mesh(trackGeometry(geometries, new PlaneGeometry(90, 90)), groundMaterial)
  ground.name = 'ground'
  ground.rotation.x = -Math.PI / 2
  objects.push(ground)

  if (showsClouds(kind, scene.cloudCover)) {
    objects.push(createClouds(kind, scene.cloudCover, isDay, geometries, materials, cloudBases))
  }

  const count = precipitationCount(scene, width)
  const precipitationPoints = count > 0 ? createPrecipitation(kind, count, geometries, materials) : null
  if (precipitationPoints) {
    objects.push(precipitationPoints.points)
  }

  const flash = kind === 'storm' && animate ? createFlash(geometries, materials) : null
  if (flash) {
    objects.push(flash.mesh, flash.light)
  }

  const fog = kind === 'fog' ? new FogExp2(isDay ? 0xc5ccd2 : 0x3a4250, 0.04) : null
  let elapsedMs = 0
  let phase: 'wait' | 'flash' = 'wait'
  let phaseEnds = MIN_FLASH_GAP_MS

  return {
    objects,
    fog,
    update(deltaSeconds: number) {
      if (!animate) {
        return
      }

      const stepMs = Math.round(Math.min(Math.max(deltaSeconds, 0), MAX_STEP_MS / 1000) * 1000)
      if (stepMs <= 0) {
        return
      }

      elapsedMs += stepMs
      const seconds = elapsedMs / 1000
      const stepSeconds = stepMs / 1000

      for (const [puff, origin] of cloudBases) {
        puff.position.x = wrap(origin + seconds * (0.22 + wind * 0.015), -16, 16)
      }

      precipitationPoints?.tick(stepSeconds, seconds, wind, precipitation)

      if (!flash) {
        return
      }

      if (phase === 'wait' && elapsedMs >= phaseEnds) {
        phase = 'flash'
        const duration = MIN_FLASH_MS + Math.round(random() * (MAX_FLASH_MS - MIN_FLASH_MS))
        phaseEnds = elapsedMs + duration
        flash.setActive(true)
      } else if (phase === 'flash' && elapsedMs >= phaseEnds) {
        phase = 'wait'
        phaseEnds = elapsedMs + MIN_FLASH_GAP_MS + Math.round(random() * 2000)
        flash.setActive(false)
      }
    },
    dispose() {
      for (const geometry of geometries) {
        geometry.dispose()
      }

      for (const material of materials) {
        material.dispose()
      }

      geometries.clear()
      materials.clear()
      cloudBases.clear()
    },
  }
}

function ambientIntensity(kind: SceneKind, isDay: boolean): number {
  if (!isDay) {
    return 0.1
  }

  if (showsSun(kind, true)) {
    return 0.36
  }

  if (kind === 'storm') {
    return 0.16
  }

  return 0.58
}

function createSun(geometries: Set<BufferGeometry>, materials: Set<Material>): DirectionalLight {
  const light = new DirectionalLight(0xffe0b0, 1.7)
  light.name = 'sun-light'
  light.position.set(7, 9, -6)
  light.add(createDisc(geometries, materials, 'sun-disc', 0.7, 0xffd27a))
  return light
}

function createMoon(geometries: Set<BufferGeometry>, materials: Set<Material>): DirectionalLight {
  const light = new DirectionalLight(0xc5d4ff, 0.22)
  light.name = 'moon-light'
  light.position.set(-7, 8, -6)
  light.add(createDisc(geometries, materials, 'moon-disc', 0.45, 0xe4ebff))
  return light
}

function createDisc(
  geometries: Set<BufferGeometry>,
  materials: Set<Material>,
  name: string,
  radius: number,
  color: number,
): Mesh {
  const disc = new Mesh(
    trackGeometry(geometries, new SphereGeometry(radius, 18, 14)),
    trackMaterial(materials, new MeshBasicMaterial({ color, toneMapped: false })),
  )
  disc.name = name
  return disc
}

function createClouds(
  kind: SceneKind,
  cloudCover: number,
  isDay: boolean,
  geometries: Set<BufferGeometry>,
  materials: Set<Material>,
  bases: Map<Object3D, number>,
): Group {
  const group = new Group()
  group.name = 'clouds'
  const geometry = trackGeometry(geometries, new SphereGeometry(1, 7, 5))
  const material = trackMaterial(
    materials,
    new MeshLambertMaterial({
      color: isDay ? 0xf3f6f8 : 0xb7c0cc,
      transparent: true,
      opacity: kind === 'fog' ? 0.28 : 0.42 + Math.min(Math.max(cloudCover, 0), 100) / 280,
      depthWrite: false,
    }),
  )
  const puffCount = Math.min(8, (kind === 'partly-cloudy' ? 3 : 5) + Math.round(Math.min(cloudCover, 100) / 34))
  const lobes: ReadonlyArray<readonly [number, number, number, number]> = [
    [0, 0, 0, 1],
    [0.85, 0.12, 0.08, 0.72],
    [-0.75, 0.05, 0.12, 0.64],
    [0.2, 0.38, -0.04, 0.52],
  ]

  for (let puffIndex = 0; puffIndex < puffCount; puffIndex += 1) {
    const puff = new Group()
    const origin = -11 + unit(puffIndex + 1) * 22
    puff.position.set(origin, 5.4 + unit(puffIndex + 5) * 2.4, -2 - unit(puffIndex + 9) * 6)
    bases.set(puff, origin)

    for (const [offsetX, offsetY, offsetZ, scale] of lobes) {
      const lobe = new Mesh(geometry, material)
      lobe.position.set(offsetX, offsetY, offsetZ)
      lobe.scale.set(scale * 1.35, scale * 0.72, scale)
      puff.add(lobe)
    }

    group.add(puff)
  }

  return group
}

function createPrecipitation(
  kind: SceneKind,
  count: number,
  geometries: Set<BufferGeometry>,
  materials: Set<Material>,
): { points: Points; tick: (stepSeconds: number, seconds: number, wind: number, precipitation: number) => void } {
  const seed: number[] = []
  const speed = new Float32Array(count)
  const phase = new Float32Array(count)

  for (let index = 0; index < count; index += 1) {
    seed.push((unit(index + 1) - 0.5) * 24, unit(index + 2) * 15, (unit(index + 3) - 0.5) * 14)
    speed[index] = 0.55 + unit(index + 4) * 0.7
    phase[index] = unit(index + 5) * Math.PI * 2
  }

  const geometry = trackGeometry(geometries, new BufferGeometry())
  const attribute = new Float32BufferAttribute(seed, 3)
  geometry.setAttribute('position', attribute)
  const coords = attribute.array as Float32Array
  const snow = kind === 'snow'
  const material = trackMaterial(
    materials,
    new PointsMaterial({
      color: snow ? 0xf7fbff : 0xd5e2ee,
      size: snow ? 0.22 : kind === 'drizzle' ? 0.07 : 0.1,
      transparent: true,
      opacity: snow ? 0.92 : 0.78,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  )
  const points = new Points(geometry, material)
  points.name = 'precipitation'
  points.frustumCulled = false
  const fall = snow ? 0.85 : kind === 'drizzle' ? 2.1 : 8.5

  return {
    points,
    tick(stepSeconds, seconds, wind, precipitation) {
      const distance = fall * (1 + Math.min(precipitation, 20) / 40) * stepSeconds
      const drift = wind * 0.03 * stepSeconds

      for (let index = 0; index < count; index += 1) {
        const offset = index * 3
        let x = (coords[offset] ?? 0) + drift
        let y = (coords[offset + 1] ?? 0) - distance * (speed[index] ?? 1)

        if (snow) {
          x += Math.sin(seconds * 0.8 + (phase[index] ?? 0)) * 0.35 * stepSeconds
        }

        if (y < -1) {
          y = 14
        }

        if (x > 12) {
          x = -12
        } else if (x < -12) {
          x = 12
        }

        coords[offset] = x
        coords[offset + 1] = y
      }

      attribute.needsUpdate = true
    },
  }
}

function createFlash(
  geometries: Set<BufferGeometry>,
  materials: Set<Material>,
): { mesh: Mesh; light: PointLight; setActive: (active: boolean) => void } {
  const material = trackMaterial(
    materials,
    new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    }),
  )
  const mesh = new Mesh(trackGeometry(geometries, new PlaneGeometry(30, 18)), material)
  mesh.name = 'flash'
  mesh.position.set(0, 4.2, 5)
  mesh.visible = false
  mesh.renderOrder = 10

  const light = new PointLight(0xffffff, 0, 36, 1.5)
  light.name = 'flash-light'
  light.position.set(0, 8, 6)

  return {
    mesh,
    light,
    setActive(active: boolean) {
      mesh.visible = active
      material.opacity = active ? 0.9 : 0
      light.intensity = active ? 14 : 0
    },
  }
}

function trackGeometry<T extends BufferGeometry>(geometries: Set<BufferGeometry>, geometry: T): T {
  geometries.add(geometry)
  return geometry
}

function trackMaterial<T extends Material>(materials: Set<Material>, material: T): T {
  materials.add(material)
  return material
}

function unit(index: number): number {
  const value = Math.sin(index * 12.9898) * 43758.5453
  return value - Math.floor(value)
}

function wrap(value: number, min: number, max: number): number {
  const span = max - min
  let next = (value - min) % span
  if (next < 0) {
    next += span
  }

  return next + min
}
