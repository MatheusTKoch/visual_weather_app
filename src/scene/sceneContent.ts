import {
  AdditiveBlending,
  NormalBlending,
  AmbientLight,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  FogExp2,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  type Material,
  type Texture,
} from 'three'
import type { SceneKind, SceneView } from '../domain/weather'
import { groundColor, precipitationCount, showsClouds, showsSun, skyHorizon, skyZenith } from './sceneLook'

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

  objects.push(createSky(kind, isDay, geometries, materials))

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

  objects.push(createGround(kind, isDay, geometries, materials))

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

function createSky(
  kind: SceneKind,
  isDay: boolean,
  geometries: Set<BufferGeometry>,
  materials: Set<Material>,
): Mesh {
  const material = trackMaterial(
    materials,
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        zenith: { value: new Color(skyZenith(kind, isDay)) },
        horizon: { value: new Color(skyHorizon(kind, isDay)) },
      },
      vertexShader: `
        varying float vHeight;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vHeight = normalize(world.xyz).y;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform vec3 zenith;
        uniform vec3 horizon;
        varying float vHeight;
        void main() {
          float t = smoothstep(-0.05, 0.55, vHeight);
          gl_FragColor = vec4(mix(horizon, zenith, t), 1.0);
        }
      `,
    }),
  )
  const sky = new Mesh(trackGeometry(geometries, new SphereGeometry(80, 24, 16)), material)
  sky.name = 'sky'
  sky.frustumCulled = false
  sky.renderOrder = -1
  return sky
}

function createGround(
  kind: SceneKind,
  isDay: boolean,
  geometries: Set<BufferGeometry>,
  materials: Set<Material>,
): Mesh {
  const geometry = trackGeometry(geometries, new PlaneGeometry(140, 90, 1, 18))
  const position = geometry.attributes.position
  if (position == null) {
    throw new Error('O chão não tem posição.')
  }
  const colors = new Float32Array(position.count * 3)
  const near = new Color(groundColor(kind, isDay))
  const far = new Color(skyHorizon(kind, isDay))
  const color = new Color()
  for (let index = 0; index < position.count; index += 1) {
    const height = position.getY(index)
    const blend = Math.min(1, Math.max(0, (height + 45) / 90))
    color.copy(near).lerp(far, blend * blend)
    colors[index * 3] = color.r
    colors[index * 3 + 1] = color.g
    colors[index * 3 + 2] = color.b
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  const ground = new Mesh(
    geometry,
    trackMaterial(materials, new MeshBasicMaterial({ vertexColors: true })),
  )
  ground.name = 'ground'
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.15
  return ground
}

function createSun(geometries: Set<BufferGeometry>, materials: Set<Material>): DirectionalLight {
  const light = new DirectionalLight(0xfff1d0, 1.35)
  light.name = 'sun-light'
  light.position.set(7, 9, -6)
  light.add(createDisc(geometries, materials, 'sun-disc', 0.55, 0xfff3c4))
  const glowMap = sunGlowTexture()
  if (glowMap) light.add(softSprite(materials, glowMap, 0xffe2a0, 7.5, AdditiveBlending, 0.9, 1))
  return light
}

function createMoon(geometries: Set<BufferGeometry>, materials: Set<Material>): DirectionalLight {
  const light = new DirectionalLight(0xc5d4ff, 0.28)
  light.name = 'moon-light'
  light.position.set(-7, 8, -6)
  light.add(createDisc(geometries, materials, 'moon-disc', 0.38, 0xf4f7ff))
  const glowMap = moonGlowTexture()
  if (glowMap) light.add(softSprite(materials, glowMap, 0xd5e2ff, 3.2, AdditiveBlending, 0.45, 1))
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
  const texture = cloudTexture()
  const tint = isDay ? 0xf7f9fb : 0xc5ced8
  const cover = Math.min(Math.max(cloudCover, 0), 100)
  const opacity = kind === 'fog' ? 0.28 : 0.55 + cover / 320
  const puffCount = Math.min(5, (kind === 'partly-cloudy' ? 3 : 4) + Math.round(cover / 50))
  const lobes: ReadonlyArray<readonly [number, number, number]> = [
    [0, 0.1, 1],
    [1.7, 0.05, 0.72],
    [-1.55, 0, 0.68],
  ]

  for (let puffIndex = 0; puffIndex < puffCount; puffIndex += 1) {
    const puff = new Group()
    const origin = -12 + unit(puffIndex + 1) * 24
    puff.position.set(origin, 6.2 + unit(puffIndex + 5) * 1.6, -6 - unit(puffIndex + 9) * 8)
    bases.set(puff, origin)

    for (const [offsetX, offsetY, scale] of lobes) {
      const sprite = texture
        ? softSprite(materials, texture, tint, 6.4 * scale, NormalBlending, opacity, 0.55)
        : null
      if (sprite) {
        sprite.position.set(offsetX, offsetY, 0)
        puff.add(sprite)
        continue
      }
      const lobe = new Mesh(
        trackGeometry(geometries, new SphereGeometry(1, 10, 8)),
        trackMaterial(
          materials,
          new MeshBasicMaterial({
            color: tint,
            transparent: true,
            opacity,
            depthWrite: false,
          }),
        ),
      )
      lobe.position.set(offsetX, offsetY, 0)
      lobe.scale.set(scale * 2.4, scale * 0.7, scale * 1.2)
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
  const streak = snow ? snowTexture() : rainTexture()
  const material = trackMaterial(
    materials,
    new PointsMaterial({
      color: snow ? 0xf7fbff : 0xe7eef6,
      map: streak ?? undefined,
      size: snow ? 0.72 : kind === 'drizzle' ? 0.42 : 1.15,
      transparent: true,
      opacity: snow ? 0.85 : 0.72,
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
      color: 0xf4f7ff,
      map: sunGlowTexture() ?? undefined,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    }),
  )
  const mesh = new Mesh(trackGeometry(geometries, new PlaneGeometry(16, 16)), material)
  mesh.name = 'flash'
  mesh.position.set(-1, 6.4, -2)
  mesh.visible = false
  mesh.renderOrder = 3

  const light = new PointLight(0xe8eeff, 0, 24, 1.2)
  light.name = 'flash-light'
  light.position.set(-1, 7, -4)

  return {
    mesh,
    light,
    setActive(active: boolean) {
      mesh.visible = active
      material.opacity = active ? 0.95 : 0
      light.intensity = active ? 4 : 0
    },
  }
}

function softSprite(
  materials: Set<Material>,
  texture: Texture,
  color: number,
  size: number,
  blending: SpriteMaterial['blending'] = NormalBlending,
  opacity = 1,
  aspect = 0.62,
): Sprite {
  const material = trackMaterial(
    materials,
    new SpriteMaterial({
      map: texture,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending,
      toneMapped: false,
      fog: true,
    }),
  )
  const sprite = new Sprite(material)
  sprite.scale.set(size, size * aspect, 1)
  return sprite
}

let cloudMap: CanvasTexture | null | undefined
let rainMap: CanvasTexture | null | undefined
let snowMap: CanvasTexture | null | undefined
let sunMap: CanvasTexture | null | undefined
let moonMap: CanvasTexture | null | undefined

function cloudTexture(): CanvasTexture | null {
  cloudMap ??= paintTexture(128, 64, (ctx) => {
    const puffs: ReadonlyArray<readonly [number, number, number]> = [
      [42, 36, 26],
      [68, 28, 30],
      [94, 36, 22],
      [64, 40, 24],
    ]
    for (const [x, y, radius] of puffs) {
      const gradient = ctx.createRadialGradient(x, y, radius * 0.15, x, y, radius)
      gradient.addColorStop(0, 'rgba(255,255,255,0.85)')
      gradient.addColorStop(0.5, 'rgba(255,255,255,0.28)')
      gradient.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, Math.PI * 2)
      ctx.fill()
    }
  })
  return cloudMap
}

function rainTexture(): CanvasTexture | null {
  rainMap ??= paintTexture(32, 64, (ctx) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, 64)
    gradient.addColorStop(0, 'rgba(255,255,255,0)')
    gradient.addColorStop(0.18, 'rgba(226,236,255,0.2)')
    gradient.addColorStop(0.5, 'rgba(255,255,255,0.95)')
    gradient.addColorStop(0.82, 'rgba(226,236,255,0.2)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(12, 0, 8, 64)
  })
  return rainMap
}

function snowTexture(): CanvasTexture | null {
  snowMap ??= paintTexture(32, 32, (ctx) => {
    const gradient = ctx.createRadialGradient(16, 16, 1, 16, 16, 15)
    gradient.addColorStop(0, 'rgba(255,255,255,0.95)')
    gradient.addColorStop(0.45, 'rgba(255,255,255,0.35)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 32, 32)
  })
  return snowMap
}

function sunGlowTexture(): CanvasTexture | null {
  sunMap ??= paintTexture(64, 64, (ctx) => {
    const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(255,248,220,0.95)')
    gradient.addColorStop(0.25, 'rgba(255,214,120,0.45)')
    gradient.addColorStop(1, 'rgba(255,214,120,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
  })
  return sunMap
}

function moonGlowTexture(): CanvasTexture | null {
  moonMap ??= paintTexture(64, 64, (ctx) => {
    const gradient = ctx.createRadialGradient(32, 32, 4, 32, 32, 30)
    gradient.addColorStop(0, 'rgba(244,247,255,0.8)')
    gradient.addColorStop(0.4, 'rgba(210,220,255,0.25)')
    gradient.addColorStop(1, 'rgba(210,220,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
  })
  return moonMap
}

function paintTexture(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): CanvasTexture | null {
  if (typeof document === 'undefined') return null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (ctx == null || typeof ctx.createRadialGradient !== 'function') return null
    paint(ctx)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    return texture
  } catch {
    return null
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
