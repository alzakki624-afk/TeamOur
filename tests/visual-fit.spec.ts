import { expect, test, type Locator } from '@playwright/test'
import { enterWorkspace } from './workspaceAccount'

async function sameHeight(controls: Locator) {
  const heights = await controls.evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().height),
  )
  expect(heights.length).toBeGreaterThan(1)
  expect(Math.min(...heights)).toBeGreaterThan(0)
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1)
}

test('Kontrol beranda dan formulir tugas tetap sejajar saat ukuran layar berubah', async ({ page }) => {
  await enterWorkspace(page)
  const sizes = [
    [1366, 768],
    [768, 1024],
    [667, 375],
    [320, 568],
  ]
  const tabs = page.locator('.brief-nav')
  await expect(tabs).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await sameHeight(tabs.locator('button, .glass-lens'))
  }

  await page.getByRole('button', { name: 'Buat tugas', exact: true }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByLabel('Judul tugas')).toBeVisible()
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await sameHeight(sheet.locator('#task-form input[required]:visible, footer > .btn'))
    await expect(sheet.locator('footer')).toBeInViewport({ ratio: 1 })
    const body = sheet.locator('.sheet-body')
    expect(await body.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
    await body.evaluate((node) => node.scrollTo(0, node.scrollHeight))
    await expect(sheet.getByRole('button', { name: 'Batal' })).toBeInViewport()
  }
})
