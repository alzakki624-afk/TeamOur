import { expect, test, type Page } from '@playwright/test'
import type { CloudConfig } from '../src/access/CloudStart'
import { seed } from '../src/testSupport/fixture'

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

const inviteCode = 'I_'.repeat(21) + 'Z'

test('Gabung tim dari pendaftaran tidak membuat ruang pribadi', async ({ page }) => {
  await mockCloud(page, { multiWorkspace: true })
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/#/daftar')
  await expect(page.locator('.access-screen')).toHaveCSS('display', 'grid')
  await page.getByRole('button', { name: 'Gabung tim' }).click()
  await expect(page).toHaveURL(/#\/gabung$/)
  await expect(page.getByLabel('Nama ruang kerja')).toHaveCount(0)
  const entry = page.getByLabel('Tautan atau kode undangan')
  await entry.fill(new URL('/#invite=' + inviteCode, page.url()).href)
  await page.getByRole('button', { name: 'Lanjutkan', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Akun baru', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByLabel('Nama ruang kerja')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Daftar dan bergabung' })).toBeVisible()
  expect(await submit(page, 'register')).toEqual({ ...credentials, token: inviteCode })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('Gabung tim tetap tersedia saat pendaftaran ditutup dan memakai kata sandi akun lama', async ({
  page,
}) => {
  const { calls } = await mockCloud(page, { multiWorkspace: true, registration: 'closed' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Gabung tim' }).click()
  await expect(page.getByRole('button', { name: 'Ruang baru' })).toHaveCount(0)
  const entry = page.getByLabel('Tautan atau kode undangan')
  await entry.fill('https://contoh.invalid/#invite=' + inviteCode)
  await page.getByRole('button', { name: 'Lanjutkan', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('43 karakter')
  expect(calls).not.toContain('/api/register')
  await entry.fill(inviteCode)
  await page.getByRole('button', { name: 'Lanjutkan', exact: true }).click()
  await page.getByRole('button', { name: 'Sudah terdaftar', exact: true }).click()
  await expect(page.getByLabel('Ulangi kata sandi')).toHaveCount(0)
  await page.getByLabel('Email', { exact: true }).fill(credentials.email)
  const password = page.getByLabel('Kata sandi', { exact: true })
  await expect(password).toHaveAttribute('autocomplete', 'current-password')
  await password.fill(credentials.password)
  const request = page.waitForRequest('**/api/register')
  await page.getByRole('button', { name: 'Masuk dan bergabung' }).click()
  expect((await request).postDataJSON()).toEqual({ ...credentials, token: inviteCode, existing: true })
  await expect(page.getByRole('alert')).toContainText('Permintaan diterima')
})

test('Gabung tim saat sudah masuk menunggu persetujuan dan bisa dibatalkan', async ({ page }) => {
  const { calls } = await mockCloud(page, { multiWorkspace: true })
  const workspace = seed()
  const session = {
    userId: 'eka',
    pending: [],
    accountInfo: { verifiedAt: Date.now(), mailEnabled: true },
    data: { revision: 'v1', spaces: [workspace] },
  }
  const joined = { ...workspace, id: 'tim-kedua', name: 'Tim Kedua' }
  await page.route('**/api/session*', (route) => route.fulfill({ json: session }))
  await page.route('**/api/join', (route) => {
    session.data = { revision: 'v2', spaces: [joined] }
    return route.fulfill({ json: session })
  })
  await page.goto('/#invite=' + inviteCode)
  await expect(page.getByText('eka@teamour.id')).toBeVisible()
  await expect(page.getByLabel('Kata sandi')).toHaveCount(0)
  await page.getByRole('button', { name: 'Kembali ke ruang kerja' }).click()
  await expect(page.locator('.workspace-select:visible')).toContainText(workspace.name)
  await page.goto('/#/gabung')
  await page.getByLabel('Tautan atau kode undangan').fill(inviteCode)
  const request = page.waitForRequest('**/api/join')
  await page.getByRole('button', { name: 'Terima undangan' }).click()
  expect((await request).postDataJSON()).toEqual({ token: inviteCode, userId: session.userId })
  await expect(page).toHaveURL(/#\/app\/dashboard$/)
  await expect(page.locator('.workspace-select:visible')).toContainText(joined.name)
  expect(calls).not.toContain('/api/logout')
  expect(calls).not.toContain('/api/register')
})
