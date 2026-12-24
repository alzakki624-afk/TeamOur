import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { seed } from '../src/testSupport/fixture'

const credentials = { email: 'citra@example.org', password: 'Akun uji pusat admin' }
const reference = (n: number) => '03ca7a31-12ed-459e-b163-' + String(n).padStart(12, '0')
const blockedUser = { name: 'Nadia Pratiwi', id: reference(1) }
const minute = 60000

function report(now: number) {
  return {
    checkedAt: now,
    registration: { paused: false, canChange: true, revision: '2', changedAt: now - 4 * 86400000 },
    services: {
      mail: true,
      ai: true,
      pooled: true,
      scheduledBackup: true,
      accountLimit: 60,
      serverLimit: 600,
      signupLimit: 60,
    },
    stats: {
      workspaces: 86,
      accounts: 648,
      verified: 609,
      suspended: 4,
      sessions: 137,
      openTickets: 9,
      siteTickets: 5,
      aiUsed: 246,
      backedUpToday: 84,
    },
    support: {
      pending: 5,
      blocked: 2,
      closed: 147,
      rated: 100,
      average: 4.52,
      distribution: [1, 2, 7, 24, 66],
      newestAt: now - 6 * minute,
      oldestAt: now - 153 * minute,
      medianMinutes: 28,
      byCategory: [
        { category: 'Akun', total: 2, blocked: 1 },
        { category: 'Sinkronisasi', total: 1, blocked: 1 },
        { category: 'Notifikasi', total: 1, blocked: 0 },
        { category: 'Asisten', total: 1, blocked: 0 },
        { category: 'Lainnya', total: 0, blocked: 0 },
      ],
    },
  }
}

async function mockConsole(page: Page, admin: boolean) {
  const now = Date.now()
  const workspace = seed()
  const user = workspace.users.find((u) => u.id === (admin ? 'citra' : 'eka'))!
  if (admin) Object.assign(user, { name: 'Citra Lestari', email: credentials.email })
  const session = {
    userId: user.id,
    pending: [],
    personalRevision: '',
    invites: {},
    invitationLog: {},
    accountInfo: {
      verifiedAt: now - 30 * 86400000,
      mailEnabled: true,
      operator: !admin,
      siteAdmin: admin,
      siteHelp: true,
    },
    data: { revision: 'v1', spaces: [workspace] },
  }
  const tickets = [
    ['Akun', 'Tautan verifikasi kedaluwarsa sebelum saya dapat masuk.', blockedUser.name, 6],
    ['Notifikasi', 'Bagaimana cara mengatur jam tenang di ponsel?', '', 14],
    ['Sinkronisasi', 'Perubahan dari komputer belum terlihat di ponsel.', 'Dimas Ardi', 41],
    ['Asisten', 'Kapan batas pesan harian diperbarui?', '', 72],
    ['Akun', 'Saya ingin mengganti alamat email akun.', '', 153],
  ] as const
  const inbox = tickets.map(([category, message, sender, age], i) => ({
    id: reference(100 + i),
    category,
    message,
    reference: reference(i + 1),
    blocked: !!sender,
    sender: sender || undefined,
    at: now - age * minute,
    rating: null,
    ratedAt: null,
  }))
  const names = [
    blockedUser.name,
    'Fitri Astuti',
    'Dimas Ardi',
    'Surya Wijaya',
    'Amelia Putri',
    'Citra Lestari',
    'Agung Setiawan',
    'Ayu Lestari',
    'Ari Wibowo',
    'Bima Kurnia',
    'Dewi Sari',
    'Eka Saputra',
    'Intan Puspita',
    'Indah Laksmi',
    'Laras Pertiwi',
    'Nadia Safitri',
    'Rani Utami',
    'Riko Pranata',
    'Sari Rahma',
    'Yuni Pratiwi',
  ]
  const accounts = names.map((name, i) => ({
    id: reference(i + 1),
    name,
    email: name[0].toLowerCase() + '***@example.org',
    verified: true,
    suspended: false,
    siteSuspended: false,
    owner: i % 4 === 0,
    self: name === user.name,
    sessions: 1 + (i % 2),
  }))
  const calls: string[] = []
  let loggedIn = !admin
  await page.addInitScript(() => {
    window.__TEAMOUR_SHARED__ = true
    window.__TEAMOUR_CLOUD__ = true
  })
  await page.route('**/api/**', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.slice('/api/'.length)
    calls.push(path)
    const reply = (json: unknown) => route.fulfill({ json })
    if (path === 'config')
      return reply({ ready: true, registration: 'public', mail: true, ai: true, push: false })
    if (path === 'login') {
      expect(request.postDataJSON()).toEqual(credentials)
      loggedIn = true
      return reply(session)
    }
    if (path === 'session')
      return reply(
        !loggedIn ? null : url.searchParams.get('revision') === 'v1' ? { unchanged: true } : session,
      )
    if (path === 'personal-plan') return reply({ revision: '', enabled: false, ids: [] })
    if (loggedIn && !admin && path === 'site-support/list')
      return reply({
        total: 1,
        rows: [
          {
            id: reference(9),
            category: 'Notifikasi',
            message: 'Saya butuh bantuan',
            at: now - 360000,
            reply: 'Buka pengaturan notifikasi',
            closedAt: now,
            blocked: false,
            rating: null,
          },
        ],
      })
    if (loggedIn && !admin && path === 'site-support') return reply({ ok: true })
    if (!loggedIn || !admin) return route.fulfill({ status: 403, json: { error: 'Akses ditolak.' } })
    if (path === 'site-admin' && request.method() === 'GET') return reply(report(now))
    if (path === 'site-maintenance') return reply({ saved: 2 })
    if (path === 'site-inbox/list') {
      const { blockedOnly, closed } = request.postDataJSON()
      const rows = closed ? [] : inbox.filter((ticket) => !blockedOnly || ticket.blocked)
      return reply({ total: rows.length, rows })
    }
    if (path === 'site-accounts/list') {
      const { query } = request.postDataJSON()
      const rows = accounts.filter(
        (a) => !query || a.id === query || a.name.toLowerCase().includes(query.toLowerCase()),
      )
      return reply({ total: query ? rows.length : report(now).stats.accounts, rows })
    }
    if (path === 'site-audit') return reply({ rows: [] })
    return route.fulfill({ status: 400, json: { error: 'Permintaan tidak dikenali.' } })
  })
  return calls
}

async function navigate(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Menu admin', exact: true })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('button', { name, exact: true }).click()
}

async function checkWidth(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
    .toBeLessThanOrEqual(0)
  await expect
    .poll(() => page.getByRole('main').evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(0)
}

async function capture(page: Page, name: string) {
  await expect(page.getByRole('button', { name: 'Perbarui ringkasan' })).toBeEnabled()
  await checkWidth(page)
  if (process.env.TEAMOUR_CAPTURE_ADMIN === '1')
    await page.screenshot({
      path: join('Dokumen Pendukung', 'Arsip-TeamOur', 'tmp', 'admin-' + name + '.png'),
      animations: 'disabled',
      fullPage: true,
    })
}

test('Pemilik ruang tanpa hak admin situs dialihkan dari alamat konsol', async ({ page }) => {
  const calls = await mockConsole(page, false)
  await page.goto('/#/app/admin')
  await expect(page).toHaveURL(/#\/app\/dashboard$/)
  await expect(page.locator('.app-main')).toBeVisible()
  expect(calls.filter((path) => path.startsWith('site-'))).toEqual([])
})

for (const [device, width, height] of [
  ['desktop', 1440, 960],
  ['mobile', 390, 844],
] as const) {
  test('Admin situs masuk ke ringkasan dan menemukan akun pelapor di ' + device, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await mockConsole(page, true)
    await page.goto('/#/login')
    await page.getByLabel('Email', { exact: true }).fill(credentials.email)
    await page.getByLabel('Kata sandi', { exact: true }).fill(credentials.password)
    await page.locator('button[type=submit]').click()
    await expect(page).toHaveURL(/#\/app\/admin$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Ringkasan', exact: true })).toBeVisible()
    const blocked = page.getByRole('button', { name: /Terhambat/i })
    await expect(blocked).toBeVisible()
    await capture(page, device + '-ringkasan')
    await blocked.click()
    await expect(page.getByRole('checkbox', { name: /Hanya laporan yang menghambat/ })).toBeChecked()
    const ticket = page.getByRole('article').filter({ hasText: blockedUser.name })
    await expect(ticket).toBeVisible()
    await checkWidth(page)
    await expect(page.getByText('Bagaimana cara mengatur jam tenang di ponsel?')).toHaveCount(0)
    const lookup = page.waitForRequest(
      (req) =>
        req.url().endsWith('/api/site-accounts/list') && req.postDataJSON().query === blockedUser.id,
    )
    await ticket.getByRole('button', { name: 'Lihat akun' }).click()
    await lookup
    await expect(page.getByRole('searchbox', { name: 'Cari akun' })).toHaveValue(blockedUser.id)
    await expect(page.getByRole('article').filter({ hasText: blockedUser.name })).toContainText(
      'n***@example.org',
    )
    expect(page.url()).not.toContain(blockedUser.id)
    await checkWidth(page)
    await navigate(page, 'Bantuan')
    await expect(page.getByRole('heading', { name: 'Kotak masuk admin situs' })).toBeVisible()
    await navigate(page, 'Pengguna')
    await expect(page.getByRole('searchbox', { name: 'Cari akun' })).toBeVisible()
    await navigate(page, 'Kepuasan')
    await expect(page.locator('h1')).toContainText(/Kepuasan/i)
    await checkWidth(page)
    await navigate(page, 'Layanan')
    await expect(page.locator('h1')).toContainText(/Layanan/i)
    await capture(page, device + '-layanan')
    await navigate(page, 'Ruang kerja saya')
    await expect(page).toHaveURL(/#\/app\/dashboard$/)
    await expect(page.locator('.app-main')).toBeVisible()
  })
}

test('Admin dapat mengaktifkan suara dan melengkapi cadangan dengan konfirmasi', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 620 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await mockConsole(page, true)
  await page.goto('/#/login')
  await page.getByLabel('Email', { exact: true }).fill(credentials.email)
  await page.getByLabel('Kata sandi', { exact: true }).fill(credentials.password)
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('heading', { name: 'Ringkasan' })).toBeVisible()
  await checkWidth(page)
  const bell = page.getByRole('button', { name: 'Suara laporan' })
  await bell.click()
  const dialog = page.getByRole('dialog')
  const choice = dialog.locator('select')
  await expect(choice).toHaveValue('off')
  for (const tone of ['ketuk', 'tetes']) {
    await choice.selectOption(tone)
    const response = page.waitForResponse((res) => res.url().endsWith('/sounds/' + tone + '.wav'))
    await dialog.getByRole('button', { name: 'Coba suara' }).click()
    expect((await response).ok()).toBeTruthy()
    await expect(dialog.getByText(/Suara belum dapat diputar/)).toHaveCount(0)
  }
  await dialog.getByRole('button', { name: 'Simpan', exact: true }).click()
  await bell.click()
  await expect(choice).toHaveValue('tetes')
  await dialog.getByRole('button', { name: 'Batal' }).click()
  await navigate(page, 'Layanan')
  await page.getByRole('button', { name: 'Lengkapi cadangan' }).click()
  const action = page.getByRole('button', { name: 'Jalankan pencadangan' })
  await expect(action).toBeDisabled()
  await page.getByLabel('Ketik CADANGKAN').fill('CADANGKAN')
  const req = page.waitForRequest('**/api/site-maintenance')
  await action.click()
  expect((await req).postDataJSON()).toEqual({ userId: 'citra', confirm: 'CADANGKAN' })
  await expect(page.getByText('2 ruang berhasil dicadangkan.')).toBeVisible()
  await checkWidth(page)
})

test('Pengguna bisa menandai pekerjaan terhambat dan menilai jawaban situs', async ({ page }) => {
  await mockConsole(page, false)
  await page.goto('/#/app/settings/data')
  await page.getByRole('button', { name: 'Bantuan admin situs' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('textarea[name=message]').fill('Tidak bisa memperbarui status.')
  await dialog.getByLabel('Saya tidak bisa melanjutkan pekerjaan').check()
  const create = page.waitForRequest('**/api/site-support')
  await dialog.getByRole('button', { name: 'Kirim laporan ke admin situs' }).click()
  expect((await create).postDataJSON()).toMatchObject({
    userId: 'eka',
    blocked: true,
    message: 'Tidak bisa memperbarui status.',
  })
  await expect(dialog.getByText(/Laporan terkirim/)).toBeVisible()
  await dialog.locator('article select').selectOption('4')
  const rate = page.waitForRequest('**/api/site-support')
  await dialog.getByRole('button', { name: 'Kirim nilai' }).click()
  expect((await rate).postDataJSON()).toEqual({ userId: 'eka', id: reference(9), rating: 4 })
  await expect(dialog.getByText('4/5')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Kirim nilai' })).toHaveCount(0)
})
