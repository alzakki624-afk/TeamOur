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

test('Asisten meminta persetujuan, hanya mengirim hitungan dan melupakan kunci', async ({ page }) => {
  await signIn(page)
  let requests = 0
  const sample = 'testing-purpose-only'
  await page.route('https://api.dattioai.com/v1/**', async (route) => {
    const request = route.request()
    if (request.url().endsWith('/models')) {
      expect(request.headers().authorization).toBeUndefined()
      await route.fulfill({ json: { data: [{ id: 'glm-5.3' }, { id: 'deepseek-v4-pro' }] } })
      return
    }
    requests++
    const body = request.postDataJSON()
    expect(request.headers().authorization).toBe('Bearer ' + sample)
    expect(body.model).toBe('deepseek-v4-pro')
    expect(body.messages[1].content).toContain('"total":12')
    expect(JSON.stringify(body)).not.toMatch(/Andi|API|Aurora|@/)
    await route.fulfill({
      json: {
        model: body.model,
        choices: [{ message: { content: 'Tangani tugas yang terhambat.' }, finish_reason: 'stop' }],
      },
    })
  })
  await page.getByRole('button', { name: /Asisten TeamOur/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Asisten TeamOur' })
  await dialog.getByRole('button', { name: 'Proyek', exact: true }).click()
  await dialog.getByRole('button', { name: 'Periksa model Dattio' }).click()
  await expect(dialog.getByText('DeepSeek V4 Pro')).toBeVisible()
  expect(requests).toBe(0)
  await dialog.getByLabel('Kunci Dattio pribadi').fill(sample)
  await dialog.getByText('Kirim hitungan dan minta saran').click()
  await expect(dialog.locator('.assistant [role=status]')).toContainText('Tangani tugas')
  expect(requests).toBe(1)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(sample)
  await dialog.locator('.assistant-task').click()
  await expect(page.locator('dialog[open]')).toContainText('Backend API')
})

test('Katalog yang berubah memerlukan konfirmasi baru sebelum mengirim hitungan', async ({ page }) => {
  await signIn(page)
  let catalogs = 0
  let sent = 0
  await page.route('https://api.dattioai.com/v1/**', async (route) => {
    if (route.request().url().endsWith('/models')) {
      catalogs++
      await route.fulfill({ json: { data: [{ id: catalogs === 1 ? 'deepseek-v4-pro' : 'glm-5.3' }] } })
      return
    }
    sent++
    await route.abort()
  })
  await page.getByRole('button', { name: /Asisten TeamOur/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Asisten TeamOur' })
  await dialog.getByRole('button', { name: 'Proyek', exact: true }).click()
  await dialog.getByRole('button', { name: 'Periksa model Dattio' }).click()
  await dialog.getByLabel('Kunci Dattio pribadi').fill('test-only')
  await dialog.getByText('Kirim hitungan dan minta saran').click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await dialog.getByText('Pilih ulang dari katalog').click()
  await dialog.getByRole('button', { name: 'Periksa model Dattio' }).click()
  await expect(dialog.getByText('GLM 5.3')).toBeVisible()
  await expect(dialog.getByLabel('Kunci Dattio pribadi')).toHaveValue('')
  expect(sent).toBe(0)
})
