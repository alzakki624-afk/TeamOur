import { test, expect, type Page } from '@playwright/test'

async function start(page: Page, role: string) {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: new RegExp('^' + role) }).check()
  await page.locator('.login-cta').click()
  await expect(page.locator('.home-brief')).toBeVisible()
}

for (const role of ['Pemilik', 'Pengelola proyek', 'Anggota']) {
  test('Fokus, ringkasan dan aktivitas untuk ' + role, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await start(page, role)
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme })
      const tabs = page.locator('.brief-nav')
      await expect(page.locator(role === 'Anggota' ? '.queue-ready' : '.priority-queue')).toBeVisible()
      await expect(page.locator('.recent')).toHaveCount(0)
      await tabs.getByText('Ringkasan').click()
      await expect(page.locator('.metrics')).toBeVisible()
      await tabs.getByText('Aktivitas').click()
      await expect(page.locator('.recent')).toBeVisible()
      const actions = tabs.getByRole('button', { name: /^Tindakan/ })
      await actions.click()
      await expect(actions).toHaveAttribute('aria-pressed', 'true')
      await expect(tabs.getByRole('button', { pressed: true })).toHaveCount(1)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    }
    await page.goto('/#/app/dashboard')
    await page.reload()
    await expect(page.locator('.home-brief')).toBeVisible()
    await page.locator('.switch-brief').click()
    await expect(page.locator('.salutation')).toBeVisible()
  })
}

test('Beranda mempertahankan cakupan dan urutan panel saat ukuran layar berubah', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await start(page, 'Pengelola proyek')
  const area = (selector: string) =>
    page.locator(selector).evaluate((el) => el.getBoundingClientRect().toJSON())
  const lead = await area('.brief-lead')
  expect((await area('.app-sidebar')).right).toBeLessThanOrEqual(lead.left)
  expect((await area('.brief-panel')).left).toBeGreaterThanOrEqual(lead.right)
  expect((await area('.desk-bar')).bottom).toBeLessThanOrEqual(lead.top)
  expect((await area('.trend')).top).toBeGreaterThanOrEqual(lead.bottom)
  expect((await area('.brief-table')).top).toBeGreaterThanOrEqual((await area('.brief-panel')).bottom)
  await page.getByLabel('Cakupan tindakan').selectOption('one')
  for (const [width, height] of [
    [320, 640],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    const nav = await area('.brief-nav')
    expect((await area('.brief-panel')).bottom).toBeLessThanOrEqual(nav.top)
    expect((await area('.trend')).top).toBeGreaterThanOrEqual(nav.bottom)
    await expect(page.getByLabel('Cakupan tindakan')).toHaveValue('one')
    const cta = await area('.brief-panel > button')
    expect(cta.height).toBeGreaterThanOrEqual(44)
    expect(cta.bottom).toBeLessThanOrEqual((await area('.mobile-nav')).top)
  }
})

test('Fokus membuka bukti yang tepat dan menyimpan pilihan per akun', async ({ page }) => {
  await start(page, 'Pengelola proyek')
  await page.getByLabel('Cakupan tindakan').selectOption('one')
  await page.locator('.brief-nav').getByText('Ringkasan').click()
  await page.locator('.brief-nav').getByText('Tindakan').click()
  await expect(page.getByLabel('Cakupan tindakan')).toHaveValue('one')
  await page.locator('.priority-queue .review-link').first().click()
  await expect(page).toHaveURL(/\/evidence\/plan$/)
  await page.goBack()
  await expect(page.locator('.home-brief')).toBeVisible()
  await expect(page.getByLabel('Cakupan tindakan')).toHaveValue('one')
  await page.locator('.switch-brief').click()
  await expect(page.locator('.salutation')).toBeVisible()
  await page.locator('button.profile-name:visible').first().click()
  await page.locator('dialog .demo-account').filter({ hasText: 'Citra' }).click()
  await expect(page.locator('.home-brief')).toBeVisible()
})
