import { mount } from '@vue/test-utils'
import { FogExp2, Mesh, Points } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SCENE_KINDS, type SceneKind, type SceneView } from '../domain/weather'
import { createSceneContent, type SceneContent } from './sceneContent'
import { hasWebGL } from './webgl'
import WeatherCanvas from './WeatherCanvas.vue'

vi.mock('@tresjs/core', () => ({
  TresCanvas: {
    name: 'TresCanvas',
    template: '<canvas />',
  },
}))

vi.mock('@tresjs/cientos', () => ({
  Stars: {
    name: 'Stars',
    template: '<div />',
  },
}))

vi.mock('./webgl', () => ({
  hasWebGL: vi.fn(() => false),
}))

function sceneView(overrides: Partial<SceneView> & Pick<SceneView, 'kind'>): SceneView {
  return {
    kind: overrides.kind,
    isDay: overrides.isDay ?? true,
    cloudCover: overrides.cloudCover ?? 0,
    precipitation: overrides.precipitation ?? 0,
    windSpeed: overrides.windSpeed ?? 0,
    reducedMotion: overrides.reducedMotion ?? false,
  }
}

function pointCount(content: SceneContent): number {
  const precipitation = content.objects.find((object) => object.name === 'precipitation')
  if (!(precipitation instanceof Points)) {
    return 0
  }

  return precipitation.geometry.getAttribute('position').count
}

function advance(content: SceneContent, milliseconds: number): void {
  let left = milliseconds
  while (left > 0) {
    const chunk = Math.min(50, left)
    content.update(chunk / 1000)
    left -= chunk
  }
}

describe('WeatherCanvas', () => {
  beforeEach(() => {
    vi.mocked(hasWebGL).mockReturnValue(false)
  })

  it.each(SCENE_KINDS)('marca data-scene=%s', (kind: SceneKind) => {
    const wrapper = mount(WeatherCanvas, { props: { scene: sceneView({ kind }) } })
    expect(wrapper.attributes('data-scene')).toBe(kind)
    expect(wrapper.attributes('data-day')).toBe('day')
    expect(wrapper.find('[data-fallback]').exists()).toBe(true)
    expect(wrapper.find('canvas').exists()).toBe(false)
    wrapper.unmount()
  })

  it('marca a noite como data-day="night"', () => {
    const wrapper = mount(WeatherCanvas, {
      props: { scene: sceneView({ kind: 'clear', isDay: false }) },
    })
    expect(wrapper.attributes('data-day')).toBe('night')
    wrapper.unmount()
  })

  it('com forceFallback renderiza o fallback sem canvas', () => {
    vi.mocked(hasWebGL).mockReturnValue(true)
    const wrapper = mount(WeatherCanvas, {
      props: { scene: sceneView({ kind: 'rain' }), forceFallback: true },
    })
    expect(wrapper.find('[data-fallback]').exists()).toBe(true)
    expect(wrapper.find('canvas').exists()).toBe(false)
    wrapper.unmount()
  })

  it('com WebGL renderiza canvas sem fallback', () => {
    vi.mocked(hasWebGL).mockReturnValue(true)
    const wrapper = mount(WeatherCanvas, {
      props: { scene: sceneView({ kind: 'clear' }) },
    })
    expect(wrapper.find('canvas').exists()).toBe(true)
    expect(wrapper.find('[data-fallback]').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('cena', () => {
  it('acende o sol de dia em céu limpo e a lua de noite', () => {
    const day = createSceneContent(sceneView({ kind: 'clear', cloudCover: 0 }), 1024)
    const night = createSceneContent(sceneView({ kind: 'clear', isDay: false, cloudCover: 0 }), 1024)
    expect(day.objects.some((object) => object.name === 'sun-light')).toBe(true)
    expect(day.objects.some((object) => object.name === 'moon-light')).toBe(false)
    expect(day.objects.some((object) => object.name === 'clouds')).toBe(false)
    expect(night.objects.some((object) => object.name === 'moon-light')).toBe(true)
    expect(night.objects.some((object) => object.name === 'sun-light')).toBe(false)
    expect(night.fog).toBeNull()
    day.dispose()
    night.dispose()
  })

  it('mostra nuvens com cobertura acima de 20 ou nos kinds nublados', () => {
    const covered = createSceneContent(sceneView({ kind: 'clear', cloudCover: 21 }), 1024)
    const partial = createSceneContent(sceneView({ kind: 'partly-cloudy', cloudCover: 0 }), 1024)
    const snow = createSceneContent(sceneView({ kind: 'snow', cloudCover: 0 }), 1024)
    expect(covered.objects.some((object) => object.name === 'clouds')).toBe(true)
    expect(partial.objects.some((object) => object.name === 'clouds')).toBe(true)
    expect(partial.objects.some((object) => object.name === 'sun-light')).toBe(true)
    expect(snow.objects.some((object) => object.name === 'clouds')).toBe(false)
    covered.dispose()
    partial.dispose()
    snow.dispose()
  })

  it('usa FogExp2 só em fog', () => {
    const fog = createSceneContent(sceneView({ kind: 'fog' }), 1024)
    const rain = createSceneContent(sceneView({ kind: 'rain' }), 1024)
    expect(fog.fog).toBeInstanceOf(FogExp2)
    expect(rain.fog).toBeNull()
    fog.dispose()
    rain.dispose()
  })

  it('dimensiona a precipitação no desktop e abaixo de 768 px', () => {
    const cases: ReadonlyArray<readonly [SceneKind, number, number]> = [
      ['drizzle', 1024, 400],
      ['drizzle', 767, 140],
      ['rain', 800, 1200],
      ['storm', 400, 420],
      ['snow', 768, 800],
      ['snow', 767, 280],
    ]

    for (const [kind, width, count] of cases) {
      const content = createSceneContent(sceneView({ kind }), width)
      expect(pointCount(content)).toBe(count)
      content.dispose()
    }
  })

  it('omite partículas e clarão quando reducedMotion está ativo', () => {
    const storm = createSceneContent(sceneView({ kind: 'storm', reducedMotion: true }), 1024)
    expect(pointCount(storm)).toBe(0)
    expect(storm.objects.some((object) => object.name === 'flash')).toBe(false)
    storm.dispose()
  })

  it('acende o clarão da tempestade entre 100 e 180 ms, com intervalo de pelo menos 4 s', () => {
    const storm = createSceneContent(sceneView({ kind: 'storm' }), 1024, () => 0)
    const flash = storm.objects.find((object) => object.name === 'flash')
    expect(flash).toBeInstanceOf(Mesh)
    if (!(flash instanceof Mesh)) {
      return
    }

    expect(flash.visible).toBe(false)
    advance(storm, 3990)
    expect(flash.visible).toBe(false)
    advance(storm, 10)
    expect(flash.visible).toBe(true)
    advance(storm, 90)
    expect(flash.visible).toBe(true)
    advance(storm, 10)
    expect(flash.visible).toBe(false)
    advance(storm, 3990)
    expect(flash.visible).toBe(false)
    advance(storm, 10)
    expect(flash.visible).toBe(true)
    storm.dispose()
  })
})

describe('hasWebGL', () => {
  it('devolve false quando getContext lança', async () => {
    const actual = await vi.importActual<typeof import('./webgl')>('./webgl')
    const restore = stubCanvas(() => {
      throw new Error('sem gpu')
    })

    expect(actual.hasWebGL()).toBe(false)
    restore()
  })

  it('devolve false sem contexto', async () => {
    const actual = await vi.importActual<typeof import('./webgl')>('./webgl')
    const restore = stubCanvas(() => null)
    expect(actual.hasWebGL()).toBe(false)
    restore()
  })

  it('aceita webgl2 e, na falta dele, webgl', async () => {
    const actual = await vi.importActual<typeof import('./webgl')>('./webgl')
    const webgl2 = stubCanvas((type) => (type === 'webgl2' ? ({} as WebGLRenderingContext) : null))
    expect(actual.hasWebGL()).toBe(true)
    webgl2()

    const webgl = stubCanvas((type) => (type === 'webgl' ? ({} as WebGLRenderingContext) : null))
    expect(actual.hasWebGL()).toBe(true)
    webgl()
  })
})

function stubCanvas(getContext: (type: string) => WebGLRenderingContext | null): () => void {
  const canvas = document.createElement('canvas')
  vi.spyOn(canvas, 'getContext').mockImplementation(((type: string) => {
    if (type === 'webgl2' || type === 'webgl') {
      return getContext(type)
    }

    return null
  }) as HTMLCanvasElement['getContext'])

  const nativeCreate = Document.prototype.createElement
  const create = vi.spyOn(document, 'createElement').mockImplementation(((
    tag: string,
    options?: ElementCreationOptions,
  ) => {
    if (tag === 'canvas') {
      return canvas
    }

    return nativeCreate.call(document, tag, options)
  }) as typeof document.createElement)

  return () => {
    create.mockRestore()
  }
}
