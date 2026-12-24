import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { seed } from '../src/testSupport/fixture'

const credentials = { email: 'citra@example.org', password: 'Akun uji pusat admin' }
const reference = (n: number) => '03ca7a31-12ed-459e-b163-' + String(n).padStart(12, '0')
const blockedUser = { name: 'Nadia Pratiwi', id: reference(1) }
const minute = 60000

function report(now: number) {
  const opened = [
    2, 5, 3, 6, 5, 3, 1, 2, 4, 5, 6, 4, 5, 2, 3, 6, 7, 4, 5, 3, 2, 3, 4, 3, 6, 3, 7, 5, 4, 8,
  ]
  const answered = [
    1, 4, 4, 5, 6, 3, 2, 1, 4, 5, 5, 5, 4, 3, 4, 5, 6, 6, 4, 5, 2, 2, 5, 2, 7, 2, 7, 5, 5, 3,
  ]
  const rated = [
    1, 3, 2, 4, 4, 2, 1, 1, 3, 4, 3, 3, 3, 2, 3, 4, 5, 4, 3, 3, 2, 1, 3, 1, 5, 1, 5, 4, 3, 2,
  ]
  const backups = [79, 80, 81, 80, 82, 83, 84]
  return {
    checkedAt: now,
    trend: opened.map((count, index) => ({
      day: new Date(now - (29 - index) * 86400000).toISOString().slice(0, 10),
      opened: count,
      answered: answered[index],
      rated: rated[index],
      backups: index < 23 ? null : backups[index - 23],
    })),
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
  const summary = report(now)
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
            reference: reference(12),
            category: 'Notifikasi',
            message: 'Saya butuh bantuan',
            at: now - 360000,
            reply: 'Buka pengaturan notifikasi',
            closedAt: now,
            blocked: false,
            rating: null,
            ratedAt: null,
          },
        ],
      })
    if (loggedIn && !admin && path === 'site-support') return reply({ ok: true })
    if (!loggedIn || !admin) return route.fulfill({ status: 403, json: { error: 'Akses ditolak.' } })
    if (path === 'site-admin' && request.method() === 'GET') return reply(summary)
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
      return reply({ total: query ? rows.length : summary.stats.accounts, rows })
    }
    if (path === 'site-audit') return reply({ rows: [] })
    return route.fulfill({ status: 400, json: { error: 'Permintaan tidak dikenali.' } })
  })
  return { calls, summary }
}

async function loginAdmin(page: Page) {
  const fixture = await mockConsole(page, true)
  await page.goto('/#/login')
  await page.getByLabel('Email', { exact: true }).fill(credentials.email)
  await page.getByLabel('Kata sandi', { exact: true }).fill(credentials.password)
  await page.locator('button[type=submit]').click()
  await expect(page).toHaveURL(/#\/app\/admin$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Ringkasan', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Aktivitas situs' })).toBeVisible()
  return fixture
}

async function navigate(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Menu admin', exact: true })
  const mobile = await menu.isVisible()
  if (mobile) await menu.click()
  const root = mobile ? page.getByRole('dialog', { name: 'Admin situs' }) : page
  await root
    .getByRole('navigation', { name: 'Navigasi admin' })
    .getByRole('button', {
      name: name === 'Bantuan' ? /^Bantuan( (\d+\+?) laporan menunggu jawaban)?$/ : name,
      exact: true,
    })
    .click()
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
  await expect(page.getByRole('main').getByRole('button', { name: 'Perbarui ringkasan' })).toBeEnabled()
  await checkWidth(page)
  await screenshot(page, name)
}

async function screenshot(page: Page, name: string) {
  if (process.env.TEAMOUR_CAPTURE_ADMIN === '1')
    await page.screenshot({
      path: join('Dokumen Pendukung', 'Arsip-TeamOur', 'tmp', 'admin-' + name + '.png'),
      animations: 'disabled',
      fullPage: true,
    })
}

test('Pemilik ruang tanpa hak admin situs dialihkan dari alamat konsol', async ({ page }) => {
  const { calls } = await mockConsole(page, false)
  await page.goto('/#/app/admin')
  await expect(page).toHaveURL(/#\/app\/dashboard$/)
  await expect(page.locator('.app-main')).toBeVisible()
  expect(calls.filter((path) => path.startsWith('site-'))).toEqual([])
})

test('Grafik aktivitas mengikuti jenis, periode, dan tanggal yang dipilih dengan papan ketik', async ({
  page,
}) => {
  const { summary } = await loginAdmin(page)
  const metric = page.getByRole('combobox', { name: 'Jenis aktivitas' })
  const period = page.getByRole('combobox', { name: 'Periode aktivitas situs' })
  const dates = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const series = [
    ['opened', 'Laporan masuk', 7],
    ['answered', 'Laporan dijawab', 14],
    ['rated', 'Penilaian masuk', 30],
    ['backups', 'Cadangan ruang', 7],
  ] as const
  await expect(metric.locator('option')).toHaveText(series.map(([, label]) => label))
  await expect(period.locator('option')).toHaveText(['7 hari', '14 hari', '30 hari'])
  await expect(metric).toHaveValue('opened')
  await expect(period).toHaveValue('7')
  for (const [key, label, days] of series) {
    await metric.selectOption({ label })
    if (key === 'backups') await expect(period).toBeHidden()
    else await period.selectOption({ label: days + ' hari' })
    const plot = page.getByRole('group', { name: label + ' per hari, UTC' })
    const slider = plot.getByRole('slider', { name: 'Lihat data harian' })
    await expect(slider).toHaveAttribute('min', '0')
    await expect(slider).toHaveAttribute('max', String(days - 1))
    for (const [press, index] of [
      ['Home', 0],
      ['ArrowRight', 1],
      ['End', days - 1],
    ] as const) {
      await slider.press(press)
      const row = summary.trend.at(index - days)!
      const date = dates.format(new Date(row.day + 'T00:00:00Z'))
      await expect(slider).toHaveValue(String(index))
      await expect(slider).toHaveAttribute('aria-valuetext', date + ', ' + row[key] + ' ' + label)
    }
  }
  await metric.selectOption({ label: 'Laporan masuk' })
  await expect(period).toHaveValue('30')
  await checkWidth(page)
})

test('Draf jawaban tetap tersedia setelah ringkasan diperbarui dan akun pelapor dibuka', async ({
  page,
}) => {
  const { calls } = await loginAdmin(page)
  await navigate(page, 'Bantuan')
  const main = page.getByRole('main')
  const ticket = main.getByRole('article').filter({ hasText: blockedUser.name })
  await ticket.getByRole('button', { name: 'Jawab laporan', exact: true }).click()
  const editor = ticket.getByRole('textbox', { name: 'Jawaban untuk pelapor' })
  const draft = 'Silakan minta tautan verifikasi baru lewat pengaturan akun.'
  await editor.fill(draft)
  const refresh = main.getByRole('button', { name: 'Perbarui ringkasan' })
  await expect(refresh).toBeEnabled()
  await Promise.all([
    page.waitForResponse('**/api/site-admin'),
    page.waitForResponse('**/api/site-inbox/list'),
    refresh.click(),
  ])
  await expect(refresh).toBeEnabled()
  await expect(editor).toHaveValue(draft)
  await ticket.getByRole('button', { name: 'Lihat akun' }).click()
  await expect(main.getByRole('searchbox', { name: 'Cari akun' })).toHaveValue(blockedUser.id)
  await expect(main.getByRole('article')).toContainText(blockedUser.name)
  await navigate(page, 'Bantuan')
  await ticket.getByRole('button', { name: 'Lanjutkan jawaban' }).click()
  await expect(editor).toHaveValue(draft)
  expect(calls).not.toContain('site-inbox')
})

test('Ctrl+K mencari nama di pusat admin tanpa menaruh pencarian di alamat halaman', async ({
  page,
}) => {
  await loginAdmin(page)
  await page.keyboard.press('Control+k')
  const search = page.getByRole('dialog', { name: 'Cari di pusat admin' })
  const input = search.getByRole('searchbox', { name: 'Nama, email, atau ID akun' })
  await expect(input).toBeFocused()
  const query = 'Dimas'
  await input.fill(query)
  const lookup = page.waitForRequest(
    (req) => req.url().endsWith('/api/site-accounts/list') && req.postDataJSON().query === query,
  )
  await input.press('Enter')
  expect((await lookup).method()).toBe('POST')
  await expect(search).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Pengguna', level: 1 })).toBeVisible()
  await expect(page.getByRole('searchbox', { name: 'Cari akun' })).toHaveValue(query)
  await expect(page.getByRole('main').getByRole('article')).toContainText('Dimas Ardi')
  expect(page.url()).not.toContain(query)
})

const consoleSizes = [
  ['desktop', 1440, 960],
  ['mobile', 390, 844],
  ['ponsel-kecil', 320, 640],
  ['tablet', 820, 1024],
] as const

async function openAccount(page: Page, consoleView = false) {
  if (page.viewportSize()!.width < 768) {
    await page
      .locator('header.mobile-header')
      .getByRole('button', {
        name: consoleView ? 'Menu admin' : 'Lainnya',
        exact: true,
      })
      .click()
  }
  await page.locator('button.profile-name:visible').click()
  const dialog = page.getByRole('dialog', { name: 'Akun saya', exact: true })
  await expect(dialog).toBeVisible()
  return dialog
}

async function checkAccount(page: Page, view: 'console' | 'admin' | 'user') {
  const dialog = await openAccount(page, view === 'console')
  const role = { console: 'Admin situs', admin: 'Anggota', user: 'Pemilik' }[view]
  await expect(dialog).toContainText(view === 'user' ? 'Eka' : 'Citra Lestari')
  await expect(dialog).toContainText(role)
  const actions =
    view === 'console'
      ? ['Ruang kerja saya', 'Keluar']
      : [
          view === 'admin' ? 'Kembali ke pusat admin' : 'Bantuan admin situs',
          'Profil saya',
          'Alat kerja',
          'Pengaturan',
          'Keluar',
        ]
  const menu = dialog.locator('.account-menu')
  await expect(menu).toHaveCount(1)
  await expect(menu.getByRole('button')).toHaveCount(actions.length)
  await expect(menu.locator('button.account-row')).toHaveCount(actions.length)
  for (const name of actions) await expect(menu.getByRole('button', { name, exact: true })).toBeVisible()

  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const layout = await dialog.evaluate((panel) => {
    const rect = panel.getBoundingClientRect()
    const buttons = Array.from(panel.querySelectorAll<HTMLElement>('button.account-row'))
    const bounds = buttons.map((button) => button.getBoundingClientRect())
    const elements = [
      panel,
      ...panel.querySelectorAll<HTMLElement>('.sheet-body, .account-menu'),
      ...buttons,
    ]
    return {
      overflow: Math.max(
        document.documentElement.scrollWidth - window.innerWidth,
        ...elements.map((el) => el.scrollWidth - el.clientWidth),
      ),
      outside: Math.max(
        -rect.left,
        rect.right - window.innerWidth,
        -rect.top,
        rect.bottom - window.innerHeight,
        ...bounds.map((row) =>
          Math.max(
            rect.left - row.left,
            row.right - rect.right,
            rect.top - row.top,
            row.bottom - rect.bottom,
          ),
        ),
      ),
      below: rect.bottom - bounds.at(-1)!.bottom,
      between: Math.max(...bounds.slice(1).map((row, i) => row.top - bounds[i].bottom)),
    }
  })
  expect(layout.overflow).toBeLessThanOrEqual(1)
  expect(layout.outside).toBeLessThanOrEqual(1)
  // Leave room for bottom padding and separators, but catch an empty full-height sheet.
  expect(layout.below).toBeLessThanOrEqual(64)
  expect(layout.between).toBeLessThanOrEqual(32)
  return dialog
}

for (const [device, width, height] of consoleSizes) {
  test('Menu akun ringkas untuk admin di konsol dan ruang kerja pada ' + device, async ({ page }) => {
    if (device === 'tablet' || device === 'ponsel-kecil')
      await page.emulateMedia({ colorScheme: 'dark' })
    await page.setViewportSize({ width, height })
    await loginAdmin(page)
    const consoleAccount = await checkAccount(page, 'console')
    await consoleAccount.getByRole('button', { name: 'Ruang kerja saya', exact: true }).click()
    await expect(page).toHaveURL(/#\/app\/dashboard$/)
    await expect(page.getByRole('main')).toBeVisible()
    const account = await checkAccount(page, 'admin')
    await screenshot(page, 'account-' + device)
    await page.keyboard.press('Escape')
    await expect(account).toBeHidden()
    await expect(page).toHaveURL(/#\/app\/dashboard$/)
    await openAccount(page)
    await account.getByRole('button', { name: 'Kembali ke pusat admin' }).click()
    await expect(page).toHaveURL(/#\/app\/admin$/)
    await expect(page.getByRole('heading', { name: 'Ringkasan', level: 1 })).toBeVisible()
  })

  test('Menu akun ringkas untuk pengguna situs membuka bantuan pada ' + device, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await mockConsole(page, false)
    await page.goto('/#/app/dashboard')
    await expect(page.getByRole('main')).toBeVisible()
    const account = await checkAccount(page, 'user')
    await expect(account.getByRole('button', { name: 'Kembali ke pusat admin' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(account).toBeHidden()
    await openAccount(page)
    await account.getByRole('button', { name: 'Bantuan admin situs' }).click()
    const help = page.getByRole('dialog', { name: 'Bantuan admin situs' })
    await expect(help).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(help).toBeHidden()
    await expect(page).toHaveURL(/#\/app\/dashboard$/)
  })
}

for (const [device, width, height] of consoleSizes) {
  test('Admin situs masuk ke ringkasan dan menemukan akun pelapor di ' + device, async ({ page }) => {
    if (device === 'tablet' || device === 'ponsel-kecil')
      await page.emulateMedia({ colorScheme: 'dark' })
    await page.setViewportSize({ width, height })
    await loginAdmin(page)
    const blocked = page.getByRole('main').getByRole('button', { name: /Terhambat/i })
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
    await expect(page.getByRole('main').getByRole('article')).toHaveCount(5)
    await capture(page, device + '-bantuan')
    await navigate(page, 'Pengguna')
    await expect(page.getByRole('searchbox', { name: 'Cari akun' })).toHaveValue('')
    await expect(page.getByRole('main').getByRole('article')).toHaveCount(20)
    await capture(page, device + '-pengguna')
    await navigate(page, 'Kepuasan')
    await expect(page.locator('h1')).toContainText(/Kepuasan/i)
    await capture(page, device + '-kepuasan')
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
  await loginAdmin(page)
  await checkWidth(page)
  const bell = page
    .locator('header.mobile-header')
    .getByRole('button', { name: 'Suara laporan', exact: true })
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

test('Gangguan sementara mempertahankan ringkasan. Pencabutan izin membersihkannya', async ({
  page,
}) => {
  await loginAdmin(page)
  const button = page.getByRole('button', { name: 'Perbarui ringkasan' })
  const chart = page.getByRole('heading', { name: 'Aktivitas situs' })
  await page.route(
    '**/api/site-admin',
    (route) => route.fulfill({ status: 503, json: { error: 'Sedang dalam pemeliharaan.' } }),
    { times: 1 },
  )
  await button.click()
  await expect(page.getByRole('alert').filter({ hasText: 'data terakhir' })).toBeVisible()
  await expect(chart).toBeVisible()
  await page.getByRole('button', { name: 'Coba lagi', exact: true }).click()
  await expect(page.getByText(/Masih menampilkan data terakhir/)).toHaveCount(0)
  await expect(chart).toBeVisible()
  await page.route(
    '**/api/site-admin',
    (route) => route.fulfill({ status: 403, json: { error: 'Izin dicabut.' } }),
    { times: 1 },
  )
  await button.click()
  await expect(page.getByText('Izin dicabut.')).toBeVisible()
  await expect(chart).toHaveCount(0)
  await expect(page.getByText('648', { exact: true })).toHaveCount(0)
})

test('Situs baru memperlihatkan cadangan, sesi dan laporan kosong tanpa angka buatan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  const { summary } = await loginAdmin(page)
  for (const row of summary.trend) {
    row.opened = row.answered = row.rated = 0
    if (row.backups !== null) row.backups = 0
  }
  summary.trend.at(-1)!.backups = 1
  Object.assign(summary.stats, {
    workspaces: 1,
    accounts: 1,
    verified: 1,
    suspended: 0,
    sessions: 2,
    siteTickets: 0,
    openTickets: 0,
    aiUsed: 0,
    backedUpToday: 1,
  })
  Object.assign(summary.support, {
    pending: 0,
    closed: 0,
    blocked: 0,
    average: null,
    rated: 0,
    oldestAt: null,
    newestAt: null,
    medianMinutes: null,
    distribution: [0, 0, 0, 0, 0],
  })
  await page.getByRole('button', { name: 'Perbarui ringkasan' }).click()
  await expect(page.getByRole('combobox', { name: 'Jenis aktivitas' })).toHaveValue('backups')
  await expect(page.getByText('Tidak ada laporan yang menunggu jawaban.')).toBeVisible()
  await capture(page, 'ringkasan-awal')
  await page.getByRole('button', { name: 'Akun', exact: true }).click()
  await expect(page.getByText('Sesi aktif', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Pemakaian', exact: true }).click()
  await expect(page.getByRole('progressbar', { name: 'Ruang dicadangkan' })).toHaveAttribute(
    'value',
    '1',
  )
})

for (const colorScheme of ['light', 'dark'] as const) {
  test('Aksesibilitas kelima menu admin - ' + colorScheme, async ({ page }) => {
    test.setTimeout(150000)
    await page.emulateMedia({ colorScheme })
    await loginAdmin(page)
    for (const name of ['Ringkasan', 'Bantuan', 'Pengguna', 'Kepuasan', 'Layanan']) {
      if (name !== 'Ringkasan') await navigate(page, name)
      await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Perbarui ringkasan' })).toBeEnabled()
      if (name === 'Pengguna' || name === 'Bantuan')
        await expect(page.getByRole('article').first()).toBeVisible()
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect
        .soft(
          violations.map((v) => ({ id: v.id, targets: v.nodes.slice(0, 3).map((n) => n.target) })),
          name,
        )
        .toEqual([])
    }
  })
}

test('Konfirmasi pendaftaran batal saat pengaturan berubah di sesi lain', async ({ page }) => {
  const { summary } = await loginAdmin(page)
  await navigate(page, 'Layanan')
  await page.getByRole('button', { name: 'Jeda pendaftaran' }).click()
  const submit = page.getByRole('button', { name: 'Jeda pendaftaran' })
  await page.getByLabel('Ketik JEDA untuk melanjutkan').fill('JEDA')
  await expect(submit).toBeEnabled()
  summary.registration.revision = '3'
  await page.getByRole('button', { name: 'Perbarui ringkasan' }).click()
  await expect(page.getByText(/Pengaturan telah berubah/)).toBeVisible()
  await expect(submit).toBeDisabled()
  await page.getByRole('button', { name: 'Batal', exact: true }).click()
  await expect(page.getByLabel('Ketik JEDA untuk melanjutkan')).toHaveCount(0)
})

test('Jawaban gagal dapat dikirim ulang tanpa mengetik ulang dan tiket ditutup', async ({ page }) => {
  await loginAdmin(page)
  await navigate(page, 'Bantuan')
  const ticket = page.getByRole('article').filter({ hasText: blockedUser.name })
  await ticket.getByRole('button', { name: 'Jawab laporan' }).click()
  const text = 'Coba minta tautan verifikasi baru.'
  const editor = ticket.getByLabel('Jawaban untuk pelapor')
  await editor.fill(text)
  const button = ticket.getByRole('button', { name: 'Kirim jawaban dan tutup' })
  await page.route(
    '**/api/site-inbox',
    (r) => r.fulfill({ status: 503, json: { error: 'Gagal mengirim pesan.' } }),
    { times: 1 },
  )
  await button.click()
  await expect(ticket.getByText('Gagal mengirim pesan.')).toBeVisible()
  await expect(editor).toHaveValue(text)
  await page.route('**/api/site-inbox/list', (r) => r.fulfill({ json: { total: 0, rows: [] } }))
  await page.route('**/api/site-inbox', (r) => {
    expect(r.request().postDataJSON()).toEqual({ userId: 'citra', id: reference(100), reply: text })
    return r.fulfill({ json: { ok: true } })
  })
  await button.click()
  await expect(page.getByText('Jawaban dikirim dan laporan ditutup.')).toBeVisible()
  await expect(ticket).toHaveCount(0)
})

test('Alasan pengelolaan akun tersimpan terpisah, konfirmasi harus diketik ulang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const { calls } = await loginAdmin(page)
  await navigate(page, 'Pengguna')
  const account = page.getByRole('article').filter({ hasText: blockedUser.name })
  const manage = account.getByRole('button', { name: 'Kelola akses ' + blockedUser.name })
  await manage.click()
  const suspend = account.getByRole('button', { name: 'Tangguhkan akses' })
  await suspend.click()
  const reason = account.getByLabel(/Alasan tindakan/)
  const confirm = account.getByLabel('Ketik TANGGUHKAN untuk konfirmasi')
  const note = 'Sesuai permintaan pemilik akun.'
  await reason.fill(note)
  await confirm.fill('TANGGUHKAN')
  await expect(suspend).toBeEnabled()
  await checkWidth(page)
  await navigate(page, 'Bantuan')
  await navigate(page, 'Pengguna')
  await manage.click()
  await expect(reason).toHaveValue(note)
  await expect(confirm).toHaveValue('')
  await expect(suspend).toBeDisabled()
  await account.getByRole('button', { name: 'Batal' }).click()
  await expect(reason).toHaveCount(0)
  expect(calls).not.toContain('site-accounts')
})
