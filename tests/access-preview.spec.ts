import { expect, test } from '@playwright/test'

test('Pratinjau akun bisa diganti tanpa menghapus formulir dan tetap muat di layar', async ({
  page,
}) => {
  await page.goto('/#/login')
  const preview = page.locator('.access-preview')
  const email = page.getByLabel('Email', { exact: true })
  const next = preview.getByRole('button', { name: 'Contoh berikutnya' })
  await expect(preview.locator('.preview-screen img')).toHaveAttribute('src', './demo-clear.webp')
  await email.fill('nina@example.org')
  await next.focus()
  await page.keyboard.press('Enter')
  await expect(preview).toContainText('Papan proyek')
  await expect(email).toHaveValue('nina@example.org')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(preview.locator('.preview-phone img')).toHaveAttribute(
    'src',
    './tour-0-tinted-phone.webp',
  )
  await page.setViewportSize({ width: 360, height: 680 })
  await next.click()
  await expect(preview).toContainText('Risiko')
  await page.getByRole('button', { name: 'Daftar' }).click()
  await expect(preview).toContainText('Papan proyek')
  const options = page.getByRole('combobox', { name: 'Jenis ruang kerja' })
  await options.click()
  const list = page.getByRole('listbox')
  await expect(list).toBeVisible()
  await options.evaluate(() => document.dispatchEvent(new Event('scroll')))
  await expect(list).toBeVisible()
  const box = (await list.boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(360)
  expect(box.y + box.height).toBeLessThanOrEqual(680)
  await list.getByRole('option', { name: 'Usaha', exact: true }).click()
  await expect(options).toHaveValue('Usaha')
  await page.setViewportSize({ width: 1366, height: 768 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight)).toBe(768)
})

test('Ukuran awal dan tinta hover konsisten pada kedua tema', async ({ page }) => {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await expect(page.locator('.home')).toBeVisible()
  await expect(page.locator('html')).toHaveCSS('font-size', '12.8px')
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    for (const control of [
      page.locator('.app-sidebar .nav-item:not(.current)').first(),
      page.locator('.profile-name:visible'),
      page.locator('.desk-bar .island-assistant'),
      page.locator('.home .btn.primary').first(),
    ]) {
      await control.hover()
      await expect(control).toHaveCSS('color', 'rgb(255, 255, 255)')
      await expect(control).toHaveCSS('background-color', 'rgb(5, 6, 8)')
    }
  }
})
