import { expect, test, type Page } from '@playwright/test'

async function signIn(page: Page) {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await expect(page.locator('.home')).toBeVisible()
}

test('Kanvas sejajar, menu kiri dan kanan serta gulir di dalam panel', async ({ page }) => {
  await signIn(page)
  await page.goto('/#/app/settings')
  const main = page.locator('.app-main')
  const side = page.locator('.app-sidebar')
  await expect(main.locator('h1')).toHaveText('Pengaturan')
  await main.getByText('Menu samping', { exact: true }).click()
  await expect(main.getByLabel('Pintasan ketiga')).toHaveCount(0)
  for (const position of ['Kanan', 'Kiri']) {
    await main.getByRole('radio', { name: position, exact: true }).check()
    const a = (await main.boundingBox())!
    const b = (await side.boundingBox())!
    expect(a.y).toBeCloseTo(b.y, 0)
    expect(a.height).toBeCloseTo(b.height, 0)
    expect(a.x < b.x).toEqual(position === 'Kanan')
  }
  await main.getByRole('radio', { name: 'Ikon saja', exact: true }).check()
  await page.setViewportSize({ width: 412, height: 924 })
  await expect(main.getByText('Menu ponsel', { exact: true })).toBeVisible()
  await expect(main.getByText('Tampilan menu', { exact: true })).toHaveCount(0)
  for (const label of ['Kanan', 'Kiri', 'Bawah']) {
    await main.getByRole('radio', { name: label, exact: true }).check()
    await page.getByRole('button', { name: 'Lainnya', exact: true }).click()
    const sheet = page.getByRole('dialog', { name: 'Menu', exact: true })
    await expect(sheet).toBeVisible()
    const box = (await sheet.boundingBox())!
    if (label === 'Bawah') expect(box.width).toBeCloseTo(412, 0)
    else {
      expect(box.width).toBeLessThan(412)
      expect(box.height).toBeCloseTo(924, 0)
      expect(label === 'Kiri' ? box.x : box.x + box.width).toBeCloseTo(label === 'Kiri' ? 0 : 412, 0)
    }
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
  }
  await main.evaluate((m) => m.scrollTo(0, m.scrollHeight))
  expect(await main.evaluate((m) => m.scrollTop)).toBeGreaterThan(0)
  expect(await page.evaluate(() => window.scrollY)).toEqual(0)
  expect(await page.locator('.mobile-nav button').count()).toEqual(4)
  await expect(page.locator('.mobile-header .island-bell svg')).toHaveCSS('width', '16px')
  await main.getByRole('radio', { name: 'Kanan', exact: true }).check()
  await main.getByLabel('Pintasan ketiga').selectOption('reports')
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(side).toBeHidden()
  await expect(main.getByLabel('Pintasan ketiga')).toHaveValue('reports')
  await page.setViewportSize({ width: 844, height: 511 })
  await expect(side).toBeVisible()
  await expect(main.getByLabel('Pintasan ketiga')).toHaveCount(0)
  await expect(main.getByRole('radio', { name: 'Kiri', exact: true })).toBeChecked()
  await expect(main.getByRole('radio', { name: 'Ikon saja', exact: true })).toBeChecked()
  await main.getByText('Pulihkan tampilan awal').click()
  await page.setViewportSize({ width: 844, height: 510 })
  await expect(main.getByRole('radio', { name: 'Kanan', exact: true })).toBeChecked()
  await expect(main.getByLabel('Pintasan ketiga')).toHaveValue('reports')
})

test('Tombol saran hanya mengirim jumlah tugas dan kembali ke percakapan', async ({ page }) => {
  await signIn(page)
  const notices: string[] = []
  await page.route('**/api/chat', async (route) => {
    const body = route.request().postDataJSON()
    expect(body.stats.total).toBe(12)
    expect(JSON.stringify(body)).not.toMatch(/Andi|Aurora|Backend API|Test Plan|@/)
    notices.push('sent')
    await route.fulfill({ json: { model: 'DeepSeek V4 Pro', text: 'Tangani tugas yang terhambat.' } })
  })
  await page.locator('.island-assistant:visible').click()
  const d = page.getByRole('dialog')
  await d.getByRole('button', { name: 'Proyek', exact: true }).click()
  await d.getByRole('button', { name: 'Minta saran' }).click()
  await expect(d).toContainText('Tangani tugas yang terhambat.')
  expect(notices).toHaveLength(1)
  await d.getByRole('button', { name: 'Proyek', exact: true }).click()
  await d.locator('.assistant-task').click()
  await expect(page.locator('dialog[open]')).toContainText('Backend API')
})
test('Koneksi gagal mempertahankan draf dan tidak meminta kredensial', async ({ page }) => {
  await signIn(page)
  await page.route('**/api/chat', (r) => r.fulfill({ status: 503, json: { error: 'Belum tersedia.' } }))
  await page.locator('.island-assistant:visible').click()
  const d = page.getByRole('dialog')
  const editor = d.getByRole('textbox', { name: 'Pesan' })
  await editor.fill('Bagaimana menghitung pajak?')
  await d.getByRole('button', { name: 'Kirim pesan' }).click()
  await expect(d.getByRole('alert')).toBeVisible()
  await expect(editor).toHaveValue('Bagaimana menghitung pajak?')
  await expect(d.locator('input[type=password]')).toHaveCount(0)
})
