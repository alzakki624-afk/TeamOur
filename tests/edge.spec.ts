import { enterWorkspace } from './workspaceAccount'
import { test, expect, type Page } from '@playwright/test'
import type { Space } from '../src/model'

async function enter(page: Page) {
  await enterWorkspace(page)
  await expect(page.locator('.home')).toBeVisible()
}
test('Bilah penuh menjaga pusat, nama, fokus, dan ambang gerak', async ({ page }) => {
  await enter(page)
  for (const width of [768, 960, 961, 1150, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    await page.evaluate(() => document.fonts.ready)
    const bar = await page.locator('.desk-bar').boundingBox()
    const capsule = await page.locator('.desk-bar .island').boundingBox()
    expect(bar!.width).toBeGreaterThan(width * 0.95)
    expect(Math.abs(capsule!.x + capsule!.width / 2 - width / 2)).toBeLessThan(2)
    expect(
      await page.locator('.desk-search>span').evaluate((e) => e.scrollWidth - e.clientWidth),
    ).toBeLessThanOrEqual(1)
  }
  await page.locator('.desk-search').click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('searchbox').fill('Backend')
  await sheet.getByRole('button', { name: 'Hapus pencarian' }).click()
  await expect(sheet.getByRole('searchbox')).toBeFocused()
  await page.keyboard.press('Escape')
  await page.goto('/#/app/settings')
  const header = page.locator('.desk-bar')
  for (const [y, compact] of [
    [130, 'true'],
    [80, 'true'],
    [65, 'true'],
    [1, 'false'],
  ] as const) {
    await page.locator('main').evaluate((e, y) => (e.scrollTop = y), y)
    await expect(header).toHaveAttribute('data-compact', compact)
  }
  await page.setViewportSize({ width: 1280, height: 540 })
  await expect(page.locator('.app-sidebar .nav-item.current')).toBeInViewport({ ratio: 0.9 })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => document.querySelector('main')!.scrollTo(0, 240))
  await expect(page.locator('.mobile-header')).toHaveAttribute('data-compact', 'true')
  await page.locator('.mobile-header .island-bell').click()
  await expect(page.locator('.mobile-header .island-bell')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('dialog', { name: 'Notifikasi' })).toBeVisible()
  await expect(page).toHaveURL(/app\/settings$/)
  await page.keyboard.press('Escape')
  await expect(page.locator('.mobile-header .island-bell')).toBeFocused()
})
test('Hasil peninjauan tetap pada proyek arsip dan tanggal kritis tidak hilang', async ({ page }) => {
  await enter(page)
  await page.evaluate(() => {
    const key = 'teamour.personal.' + sessionStorage.getItem('teamour.localAccount')
    const data = JSON.parse(localStorage.getItem(key)!),
      s: Space = data.spaces[0]
    const ownerId = s.users.find((u) => u.role === 'Owner')!.id
    const t = s.tasks.find((x) => x.id === 'plan')!,
      e = s.evidence.find((e) => e.taskId === t.id)!,
      r = s.projects.find((x) => x.id === 'riset')!
    const today = new Date().toLocaleDateString('sv-SE')
    s.tasks.push({
      ...t,
      id: 'urgentcase',
      title: 'Serahkan berkas akhir',
      priority: 'Kritis',
      status: 'Belum mulai',
      assignee: 'andi',
      reviewer: ownerId,
      progress: 0,
      required: false,
      deps: [],
      comments: [],
      start: today,
      due: today,
    })
    s.tasks.push({
      ...t,
      id: 'archivedcase',
      title: 'Bukti proyek arsip',
      projectId: r.id,
      start: r.start,
      due: r.due,
      required: true,
      deps: [],
      comments: [],
    })
    s.evidence.push({
      ...e,
      url: 'https://example.org/arsip',
      id: 'ev-history',
      taskId: 'archivedcase',
      at: Date.now() - 800000,
    })
    t.delegation = { to: ownerId, by: 'andi', reason: 'Pengganti', until: t.due, evidenceId: e.id }
    s.evidence.unshift({
      ...e,
      url: 'https://example.org/old',
      id: 'ev-lama',
      at: e.at - 500000,
      reviewedAt: e.at - 200000,
      reviewer: 'andi',
      note: 'Koreksi isi',
      status: 'Perlu revisi',
    })
    localStorage.setItem(key, JSON.stringify(data))
  })
  await page.reload()
  await expect(page.locator('.priority-queue')).toContainText('Serahkan berkas akhir')
  await expect(page.locator('.priority-queue')).not.toContainText('Test Plan')
  await page.goto('/#/app/reports/riset')
  await page.locator('main button').filter({ hasText: 'Bukti menunggu' }).click()
  await expect(page.locator('main')).toContainText('Bukti proyek arsip')
  await expect(page.locator('main .project-picker select')).toHaveValue('riset')
})
test('Aktivitas tanggal pilihan dan pintasan adaptif bekerja di layar kecil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await enter(page)
  await page.getByLabel('Periode aktivitas tim').selectOption('30')
  await page.getByRole('button', { name: 'Hari sebelumnya' }).click()
  await expect(page.locator('.plot input')).toHaveValue('28')
  await page.locator('.plot-controls .text-link').click()
  await expect(page).toHaveURL(/app\/activity\/\d{4}-\d{2}-\d{2}/)
  await page.goBack()
  await expect(page.locator('.plot input')).toHaveValue('28')
  await page
    .locator('.mobile-header')
    .getByRole('button', { name: /Ubah tema/ })
    .click()
  const sheet = page.getByRole('dialog')
  await sheet.getByText('Menu ponsel', { exact: true }).click()
  await sheet.getByLabel('Pintasan ketiga').selectOption('risks')
  await page.keyboard.press('Escape')
  await page.reload()
  await page.locator('.mobile-links').getByRole('button', { name: 'Risiko' }).click()
  await expect(page).toHaveURL(/app\/risks/)
  await page.locator('.mobile-header').getByRole('button', { name: 'Lainnya' }).click()
  await expect(page.getByRole('dialog').getByText('Tugas saya')).toBeVisible()
})

test('Header dan menu bawah menetap hingga ujung halaman, termasuk saat teks diperbesar', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('teamour.reading', 'regular:clear:normal:jakarta:auto:auto:normal:visible'),
  )
  await enter(page)
  await page.goto('/#/app/settings')
  for (const [width, height, zoom] of [
    [390, 844, 1],
    [667, 375, 1],
    [320, 640, 2],
    [844, 390, 1],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate((z) => {
      document.documentElement.style.fontSize = z === 1 ? '' : '200%'
      document.querySelector('main')!.scrollTo(0, 0)
    }, zoom)
    const top = page.locator('.mobile-header')
    const dock = page.locator('.mobile-nav')
    await expect(top).toHaveCSS('position', 'sticky')
    await expect(page.locator('html')).toHaveCSS('scrollbar-width', 'none')
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.querySelector<HTMLElement>('.mobile-nav')!.offsetHeight ===
            parseInt(document.documentElement.style.getPropertyValue('--dock-height')),
        ),
      )
      .toBeTruthy()
    const headerY = (await top.boundingBox())!.y
    const dockY = (await dock.boundingBox())!.y
    await page.locator('main').evaluate((m) => m.scrollTo(0, m.scrollHeight))
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    await expect(top).toHaveAttribute('data-compact', 'true')
    expect((await top.boundingBox())!.y).toBeCloseTo(headerY, 0)
    expect((await dock.boundingBox())!.y).toBeCloseTo(dockY, 0)
    const gap =
      dockY -
      (await page.locator('main > :last-child').evaluate((e) => e.getBoundingClientRect().bottom))
    expect(gap).toBeGreaterThanOrEqual(7)
    expect(gap).toBeLessThanOrEqual(14)
    await expect(page.locator('main')).toHaveCSS('scrollbar-width', 'none')
  }
})

test('Kembali saat penyimpanan draf penuh tetap menyediakan unduhan', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await enter(page)
  await page.evaluate(() => {
    const store = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('teamour.draft.')) throw new DOMException('Penuh', 'QuotaExceededError')
      return store.call(this, key, value)
    }
  })
  await page.getByRole('button', { name: 'Buat tugas', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Judul tugas').fill('Draf sebelum kembali')
  await expect(dialog.getByRole('link', { name: 'Unduh isian' })).toBeVisible()
  await page.goBack()
  await expect(dialog.getByLabel('Judul tugas')).toHaveValue('Draf sebelum kembali')
  await expect(dialog.getByRole('link', { name: 'Unduh isian' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Buang draf' }).click()
  await page.goBack()
  await expect(dialog).not.toBeVisible()
})
