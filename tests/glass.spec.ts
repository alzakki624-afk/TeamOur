import { expect, test, type Page } from '@playwright/test'

async function login(page: Page) {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await expect(page.locator('.brief-nav')).toBeVisible()
}

test('Kanvas polos, tepi kaca mengikuti kursor dan preferensi gerak dihormati', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await login(page)
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      colorScheme === 'light' ? 'clear' : 'tinted',
    )
    expect(
      await page.evaluate(() => [
        getComputedStyle(document.body).backgroundImage,
        getComputedStyle(document.body, '::before').backgroundImage,
      ]),
    ).toEqual(['none', 'none'])
    const panel = page.locator('.brief-lead')
    await expect(panel).toHaveCSS('backdrop-filter', /blur\(/)
    await page.mouse.move(0, 0)
    await panel.hover({ position: { x: 15, y: 15 } })
    await expect(panel).toHaveAttribute('data-reflection', '')
    const first = await panel.evaluate((el) => getComputedStyle(el).getPropertyValue('--light-x'))
    await panel.hover({ position: { x: 130, y: 18 } })
    await expect
      .poll(() => panel.evaluate((el) => getComputedStyle(el).getPropertyValue('--light-x')))
      .not.toBe(first)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('.brief-lead').hover({ position: { x: 40, y: 15 } })
  await expect(page.locator('[data-reflection]')).toHaveCount(0)
})

test('Pilihan kaca di ponsel berpindah tanpa menggeser tombol', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page)
  const group = page.locator('.brief-nav')
  const second = group.getByRole('button', { name: 'Ringkasan' })
  const dock = page.locator('.mobile-links')
  const box = await dock.boundingBox()
  await second.click()
  await expect(second.locator('.glass-lens')).toHaveCount(1)
  expect(await second.locator('.glass-lens').evaluate((el) => el.getAnimations().length)).toBe(0)
  const projects = dock.getByRole('button', { name: 'Proyek', exact: true })
  await projects.click()
  await expect(projects.locator('.glass-lens')).toHaveCount(1)
  expect(await dock.boundingBox()).toEqual(box)
})

test('Nama proyek panjang terbaca penuh saat memilih di ponsel', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await login(page)
  const menu = page.locator('.mobile-links')
  await menu.getByRole('button', { name: 'Proyek', exact: true }).click()
  const main = page.getByRole('main')
  await main.getByRole('button', { name: 'Buat proyek' }).first().click()
  const dialog = page.getByRole('dialog')
  const title = 'Pendampingan UMKM Kecamatan Tampan Tahap Dua'
  await dialog.getByLabel('Nama proyek').fill(title)
  await dialog.getByLabel('Status proyek').selectOption({ label: 'Aktif' })
  await dialog.getByRole('button', { name: 'Pilih semua anggota' }).click()
  await dialog.getByRole('button', { name: 'Simpan proyek' }).click()
  await expect(main.getByRole('heading', { name: title })).toBeVisible()
  await menu.getByRole('button', { name: 'Beranda', exact: true }).click()
  await main.getByRole('button', { name: /Pilih proyek, saat ini/ }).click()
  const label = dialog.getByText(title, { exact: true })
  await expect(label).toBeVisible()
  expect(await label.evaluate((e) => e.clientWidth >= e.scrollWidth)).toBe(true)
  await dialog.getByText('Project Aurora', { exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(main.locator('.project-chooser')).toContainText('Project Aurora')
})
