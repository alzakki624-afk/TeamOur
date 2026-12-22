import { test, expect, type Page } from '@playwright/test'
import type { Space } from '../src/model'

async function start(page: Page, role = 'Pengelola proyek') {
  await page.goto('/#/demo')
  const choice = page.getByRole('radio', { name: role })
  await choice.check()
  await page.getByRole('button', { name: 'Pilih peran', exact: true }).click()
  await expect(choice).toBeChecked()
  await page.locator('.login-cta').click()
  await expect(page.locator('.home')).toBeVisible()
}

test('Jenis kegiatan tidak mengganti jam kerja yang ditulis pemilik', async ({ page }) => {
  await page.goto('/#/demo')
  await page.getByRole('button', { name: /Buat ruang kerja sendiri/ }).click()
  const hours = page.getByLabel(/Jam tersedia per minggu/)
  await hours.fill('26')
  for (const kind of ['Organisasi', 'Usaha']) {
    await page.getByLabel('Jenis ruang kerja').selectOption(kind)
    await expect(hours).toHaveValue('26')
    await expect(page.getByRole('dialog')).not.toContainText(/NIM|kampus|universitas/i)
  }
  await page.getByRole('button', { name: /Gunakan saran/ }).click()
  await expect(hours).toHaveValue('40')
})

test('Bukti, profil dan tugas terhambat bisa kembali ke kueri sebelumnya', async ({ page }) => {
  await start(page)
  const finder = page.locator('.finder')
  const q = finder.getByRole('searchbox')
  await page.keyboard.press('Control+k')
  for (const [title, selector, path] of [
    ['Test Plan', '[data-result^=ev-]', 'evidence'],
    ['Budi', '[data-result=budi]', 'team'],
  ]) {
    await q.fill(title)
    await finder.locator(selector).first().click()
    await expect(page).toHaveURL(new RegExp('app/' + path))
    await page.goBack()
    await expect(q).toHaveValue(title)
    await expect(finder.locator(selector).first()).toBeFocused()
  }
  await finder.getByRole('button', { name: 'Filter' }).click()
  await finder.locator('#filter-member').selectOption('budi')
  await finder.getByRole('button', { name: /Lihat .* hasil/ }).click()
  await expect(finder.locator('.active-filters')).toContainText('Budi')
  await expect(finder.locator('[data-result=api]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(finder).toHaveCount(0)
  await page.locator('.brief-nav').getByText('Ringkasan').click()
  await page.locator('.metrics button').filter({ hasText: 'Terhambat' }).click()
  await q.fill('API')
  await finder.locator('[data-result=api]').click()
  await expect(finder).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(q).toHaveValue('API')
  await expect(finder.locator('[data-result=api]')).toBeFocused()
})

test('Tautan laporan dari arsip tetap pada proyek yang dipilih setelah muat ulang', async ({ page }) => {
  await start(page, 'Pemilik')
  const name = await page.evaluate(() => {
    const key = 'teamour.data.1',
      data = JSON.parse(localStorage.getItem(key)!),
      s: Space = data.spaces[0]
    const r = s.projects.find((x) => x.id === 'riset')!
    const task = s.tasks.find((x) => x.status === 'Terverifikasi')!
    if (!s.tasks.some((t) => t.projectId === r.id))
      s.tasks.push({
        ...task,
        id: 'riset1',
        projectId: r.id,
        start: r.start,
        due: r.due,
        required: false,
        title: 'Rangkum wawancara',
        deps: [],
        comments: [],
      })
    localStorage.setItem(key, JSON.stringify(data))
    return r.name
  })
  await page.reload()
  await page.goto('/#/app/project/riset')
  await page.getByText('Buka laporan', { exact: true }).click()
  await expect(page).toHaveURL(/app\/reports\/riset$/)
  await page.reload()
  await expect(page.locator('main')).toContainText(name)
  await expect(page.locator('main .project-picker select')).toHaveValue('riset')
})

test('Tiga keputusan terlihat di ponsel dan anggota membuka kiriman sendiri', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const last = page.locator('.priority-queue .queue-item').nth(2)
    await expect(last).toBeVisible()
    const end = await last.evaluate((e) => e.getBoundingClientRect().bottom)
    expect(end).toBeLessThan(
      await page.locator('.mobile-nav').evaluate((e) => e.getBoundingClientRect().top),
    )
  }
  await page.getByRole('button', { name: 'Lainnya', exact: true }).click()
  await page.locator('button.profile-name:visible').click()
  await page.locator('dialog .demo-account').filter({ hasText: 'Citra' }).click()
  await page.locator('.brief-nav').getByText('Ringkasan').click()
  await page.locator('.focus-card').filter({ hasText: 'Hasil kerja' }).click()
  await expect(page.locator('main')).toContainText('Kiriman saya · Citra')
  await expect(page.locator('main')).not.toContainText('Test Plan')
})
