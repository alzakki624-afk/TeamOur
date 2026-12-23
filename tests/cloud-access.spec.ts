import { expect, test, type Page } from '@playwright/test'
import type { CloudConfig } from '../src/access/CloudStart'

const credentials = { email: 'eka@example.org', password: 'Akun pengujian cloud' }

async function mockCloud(page: Page, overrides: Partial<CloudConfig> = {}) {
  const config: CloudConfig = {
    registration: 'public',
    mail: true,
    ai: true,
    push: false,
    ready: true,
    ...overrides,
  }
  const calls: string[] = []
  await page.addInitScript(() => {
    window.__TEAMOUR_SHARED__ = true
    window.__TEAMOUR_CLOUD__ = true
  })
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname
    calls.push(path)
    if (path === '/api/config') return route.fulfill({ json: config })
    if (path === '/api/session') return route.fulfill({ json: null })
    return route.fulfill({ status: 400, json: { error: 'Permintaan diterima di pengujian.' } })
  })
  return { config, calls }
}

async function submit(page: Page, action: 'login' | 'register', setupCode?: string) {
  if (setupCode) await page.getByLabel('Kode penyiapan').fill(setupCode)
  if (await page.getByLabel('Nama Anda').count()) {
    await page.getByLabel('Nama Anda').fill('Eka')
    await page.getByLabel('Nama ruang kerja').fill('Tim Uji')
  }
  await page.getByLabel('Email', { exact: true }).fill(credentials.email)
  await page.getByLabel('Kata sandi', { exact: true }).fill(credentials.password)
  if (action === 'register') await page.getByLabel('Ulangi kata sandi').fill(credentials.password)
  const request = page.waitForRequest('**/api/' + action)
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('alert')).toHaveText('Permintaan diterima di pengujian.')
  return (await request).postDataJSON()
}

test('Pendaftaran publik dan masuk di layar ponsel tidak mengirim kode penyiapan', async ({ page }) => {
  await mockCloud(page)
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Daftar', exact: true }).click()
  await expect(page).toHaveURL(/#\/daftar$/)
  await expect(page.getByRole('heading', { name: 'Daftar akun' })).toBeVisible()
  await expect(page.getByLabel('Kode penyiapan')).toHaveCount(0)
  expect(await submit(page, 'register')).toEqual({
    name: 'Eka',
    workspace: 'Tim Uji',
    type: 'Usaha',
    capacity: '40',
    ...credentials,
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Masuk ke TeamOur' })).toBeVisible()
  expect(await submit(page, 'login')).toEqual(credentials)
  await expect(page.getByRole('button', { name: 'Lupa kata sandi?' })).toBeVisible()
})

test('Pendaftaran privat meminta kode dan undangan tetap berlaku setelah pendaftaran ditutup', async ({
  page,
}) => {
  const { config } = await mockCloud(page, { registration: 'private', mail: false })
  await page.goto('/#/daftar')
  await expect(page.getByLabel('Kode penyiapan')).toHaveAttribute('type', 'password')
  const setupCode = 'Kode uji pengelola'
  expect(await submit(page, 'register', setupCode)).toMatchObject({ ...credentials, setupCode })
  config.registration = 'closed'
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Masuk ke TeamOur' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Daftar' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Lupa kata sandi?' })).toHaveCount(0)
  await page.goto('/#invite=undangan_uji')
  await expect(page.getByRole('heading', { name: 'Aktifkan akun' })).toBeVisible()
  expect(await submit(page, 'register')).toEqual({ ...credentials, token: 'undangan_uji' })
})

test('Konfigurasi yang belum siap menahan akses dan dapat diperiksa lagi', async ({ page }) => {
  const { config, calls } = await mockCloud(page, { ready: false, issue: 'database_missing' })
  await page.goto('/#/daftar')
  await expect(page.getByRole('alert')).toContainText('DATABASE_URL')
  await expect(page.locator('form')).toHaveCount(0)
  expect(calls).toEqual(['/api/config'])
  config.ready = true
  await page.getByRole('button', { name: 'Coba lagi' }).click()
  await expect(page.getByRole('heading', { name: 'Daftar akun' })).toBeVisible()
  expect(calls).toContain('/api/session')
  expect(await page.evaluate(() => window.__TEAMOUR_ADVICE__)).toBe(true)
})
