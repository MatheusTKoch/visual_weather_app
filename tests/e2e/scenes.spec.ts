import { mkdir, writeFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { skyLuminance } from './pngLuminance'

const shots = '/tmp/weather-visual'
const scenes = ['clear', 'rain', 'snow', 'storm'] as const

test.beforeAll(async () => {
  await mkdir(shots, { recursive: true })
})

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.route(/https:\/\/[^/]*open-meteo\.com\//, (route) => route.abort())
})

for (const scene of scenes) {
  test(`/?cena=${scene} expõe data-scene=${scene}`, async ({ page }) => {
    // Barra inicial substitui o path do baseURL. A query relativa permanece em /visual_weather_app/.
    await page.goto(`?cena=${scene}`)
    await expect(page.locator(`[data-scene="${scene}"]`)).toBeVisible()

    if (scene === 'clear') {
      await expect(page.locator('a[href="https://open-meteo.com/"]')).toBeVisible()
      console.log(`WEBGL ${JSON.stringify(await webglInfo(page))}`)
    }

    if (scene === 'storm') {
      const flash = await captureStorm(page, `${shots}/storm.png`)
      console.log(`STORM_LUMA ${JSON.stringify(flash)}`)
      return
    }

    await page.waitForTimeout(2000)
    await page.screenshot({ path: `${shots}/${scene}.png`, type: 'png' })
  })
}

test('/?cena=rain&webgl=0 mostra o fallback e não mostra canvas', async ({ page }) => {
  await page.goto('?cena=rain&webgl=0')
  await expect(page.locator('[data-scene="rain"]')).toBeVisible()
  await expect(page.locator('[data-fallback]')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  await page.waitForTimeout(2000)
  await page.screenshot({ path: `${shots}/fallback.png`, type: 'png' })
})

async function webglInfo(page: Page): Promise<{
  context: boolean
  canvas: number
  renderer: string | null
}> {
  return page.evaluate(() => {
    const probe = document.createElement('canvas')
    let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null
    try {
      gl = probe.getContext('webgl2') ?? probe.getContext('webgl')
    } catch {
      gl = null
    }

    if (gl == null) {
      return { context: false, canvas: document.querySelectorAll('canvas').length, renderer: null }
    }

    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = info
      ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER))

    return {
      context: true,
      canvas: document.querySelectorAll('canvas').length,
      renderer,
    }
  })
}

async function captureStorm(
  page: Page,
  dest: string,
): Promise<{ frames: number; median: number; best: number; delta: number; caught: boolean }> {
  const samples: number[] = []
  let bestPng: Buffer | null = null
  let best = -1
  const deadline = Date.now() + 12_000

  while (Date.now() < deadline) {
    const png = await page.screenshot({ type: 'png' })
    const luma = skyLuminance(png)
    samples.push(luma)
    if (luma > best) {
      best = luma
      bestPng = png
    }
  }

  if (bestPng == null) {
    throw new Error('nenhum frame da tempestade')
  }

  await writeFile(dest, bestPng)
  const sorted = [...samples].sort((left, right) => left - right)
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0
  const delta = best - median

  return {
    frames: samples.length,
    median: Number(median.toFixed(2)),
    best: Number(best.toFixed(2)),
    delta: Number(delta.toFixed(2)),
    caught: delta >= 18,
  }
}
