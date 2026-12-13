import { mkdir } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const shots = '/tmp/weather-visual'
const temperaturePattern = /\d+(?:[.,]\d+)?\s*°/

test.beforeAll(async () => {
  await mkdir(shots, { recursive: true })
})

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
})

test('buscar Porto Alegre mostra a cidade, a temperatura e um canvas', async ({ page }) => {
  await openHome(page)
  await page.locator('input[name="cidade"]').fill('Porto Alegre')
  await page.getByRole('button', { name: 'Buscar' }).click()

  await expect(page.getByRole('heading', { name: 'Porto Alegre' })).toBeVisible({ timeout: 45_000 })
  const temperature = page.getByText(temperaturePattern).first()
  await expect(temperature).toBeVisible()
  await expect(page.locator('canvas')).toBeVisible()

  const temperatureText = (await temperature.innerText()).match(temperaturePattern)?.[0] ?? ''
  console.log(`PORTO_ALEGRE_TEMP ${temperatureText}`)
  console.log(`ATRIBUICAO_VIEWPORT ${String(await attributionInViewport(page))}`)

  await page.waitForTimeout(2000)
  await page.screenshot({ path: `${shots}/porto-alegre.png`, type: 'png' })
})

test('buscar zzzzzzzznaoexiste mostra a cidade inexistente', async ({ page }) => {
  await openHome(page)
  await page.locator('input[name="cidade"]').fill('zzzzzzzznaoexiste')
  await page.getByRole('button', { name: 'Buscar' }).click()

  await expect(page.getByText('Cidade não encontrada. Tente outro nome.', { exact: true })).toBeVisible({
    timeout: 45_000,
  })
  await expect(page.locator('a[href="https://open-meteo.com/"]')).toBeVisible()

  await page.waitForTimeout(2000)
  await page.screenshot({ path: `${shots}/inexistente.png`, type: 'png' })
})

async function openHome(page: Page): Promise<void> {
  await page.goto('./')
}

async function attributionInViewport(page: Page): Promise<boolean> {
  return page.locator('a[href="https://open-meteo.com/"]').evaluate((element) => {
    const box = element.getBoundingClientRect()
    return box.width > 0 && box.top >= 0 && box.bottom <= window.innerHeight
  })
}
