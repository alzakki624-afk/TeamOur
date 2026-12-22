import { test, expect, type Page } from '@playwright/test'

async function enter(page: Page) {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await expect(page.locator('.home')).toBeVisible()
}

test('Pencarian di kapsul menjaga fokus, cakupan, dan kata yang dipilih', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await enter(page)
  const find = page.locator('.desk-search')
  await find.click()
  const popup = page.getByRole('dialog')
  await expect(popup).toBeVisible()
  const box = await popup.boundingBox()
  expect(Math.abs(box!.x + box!.width / 2 - 683)).toBeLessThan(2)
  const input = popup.getByRole('searchbox')
  await expect(input).toBeFocused()
  await input.fill('Pengembangan')
  await expect(popup).toContainText('Backend API')
  await page.keyboard.press('Escape')
  await expect(find).toBeFocused()
  const local = page.getByRole('searchbox', { name: 'Cari tindakan' })
  await local.fill('Tinjau bukti')
  await expect(page.locator('.action-line')).toHaveCount(1)
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(local).toBeVisible()
  await expect(local).toHaveValue('Tinjau bukti')
  await local.fill('')
  await expect(page.locator('.action-line')).toHaveCount(3)
  await page.locator('.mobile-search').click()
  await expect(input).toHaveValue('Pengembangan')
  const phone = await popup.boundingBox()
  expect(phone!.y + phone!.height).toBeCloseTo(640, 0)
})

test('Bilah lama tidak muncul, gulir dan bantuan manual tetap bekerja', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('teamour.reading', 'regular:clear:normal:jakarta:auto:auto:normal:visible:off'),
  )
  await enter(page)
  await page.goto('/#/app/settings')
  const main = page.locator('#konten')
  await page.setViewportSize({ width: 1200, height: 580 })
  await expect(main).toHaveCSS('scrollbar-width', 'none')
  await main.focus()
  await page.keyboard.press('PageDown')
  await expect.poll(() => main.evaluate((e) => e.scrollTop)).toBeGreaterThan(80)
  await expect(page.locator('.desk-bar .island')).toHaveAttribute('data-compact', 'true')
  await page.keyboard.press('Control+k')
  await expect(page.locator('.island-results')).toBeVisible()
  await page.keyboard.press('Escape')
  await page
    .locator('.desk-bar')
    .getByRole('button', { name: /Ubah tema/ })
    .click()
  const panel = page.getByRole('dialog')
  await panel.getByText('Keterbacaan dan jarak').click()
  await expect(panel.getByLabel('Nonaktifkan pintasan tanda tanya')).toBeChecked()
  await expect(panel.getByLabel('Tampilkan bilah gulir')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(panel).not.toBeVisible()
  await page.getByRole('button', { name: 'Pintasan keyboard' }).click()
  await expect(panel.getByRole('heading', { name: 'Pintasan' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).not.toBeVisible()
  await page.reload()
  await expect(main).toHaveCSS('scrollbar-width', 'none')
})

test('Teks 200% tetap dapat dibaca dan tanggal awal serta akhir tersedia', async ({ page }) => {
  await enter(page)
  await page.setViewportSize({ width: 320, height: 640 })
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  for (const days of ['7', '14', '30']) {
    await page.getByLabel('Periode aktivitas tim').selectOption(days)
    await expect(page.locator('.plot-day:visible')).toHaveCount(2)
  }
  for (const route of ['dashboard', 'reports', 'evidence', 'intelligence', 'timeline/aurora']) {
    await page.goto('/#/app/' + route)
    await expect(page.locator('main h1').first()).toBeVisible()
    const result = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      nav: [...document.querySelectorAll('.mobile-links button')].some(
        (e) => e.scrollWidth > e.clientWidth + 1,
      ),
      oversized: [...document.querySelectorAll('main button')].some(
        (e) => e.clientWidth && parseFloat(getComputedStyle(e).fontSize) > 80,
      ),
    }))
    expect(result, route).toEqual({ overflow: 0, nav: false, oversized: false })
  }
})
