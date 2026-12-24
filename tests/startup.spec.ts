import { expect, test } from '@playwright/test'

test('Modul yang belum termuat bisa dicoba lagi dengan papan ketik tanpa kehilangan alamat', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.route(/\/(assets\/index-[\w-]+\.js|src\/main\.tsx)$/, (route) => route.abort(), {
    times: 1,
  })
  await page.goto('/?source=entry#/login')
  const retry = page.getByRole('button', { name: 'Coba lagi' })
  await expect(retry).toBeVisible({ timeout: 15000 })
  await page.keyboard.press('Tab')
  await expect(retry).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Masuk ke TeamOur' })).toBeVisible()
  await expect(page).toHaveURL(/\?source=entry#\/login$/)
  await expect(page.locator('#opening')).toHaveCount(0)
})

test('Penanda situs tim mencegah peralihan ke akun lokal saat skrip konfigurasi gagal', async ({
  page,
}) => {
  await page.route('**/api/config', (route) =>
    route.fulfill({ json: { ready: true, registration: 'public', mail: true } }),
  )
  await page.route('**/api/session', (route) => route.fulfill({ json: null }))
  await page.route('**/index.html', async (route) => {
    const response = await route.fetch()
    const html = await response.text()
    await route.fulfill({
      response,
      body: html.replace('<head>', '<head><meta name="teamour-cloud" content="true">'),
    })
  })
  const cloud = page.waitForResponse('**/api/config', { timeout: 20000 })
  await page.goto('/index.html')
  expect((await cloud).ok()).toBe(true)
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
})
