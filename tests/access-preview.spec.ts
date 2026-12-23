import { enterWorkspace } from './workspaceAccount'
import { expect, test } from '@playwright/test'

test('Pratinjau akun bisa diganti tanpa menghapus formulir dan tetap muat di layar', async ({
  page,
}) => {
  await page.goto('/#/login')
  const preview = page.locator('.access-preview')
  const email = page.getByLabel('Email', { exact: true })
  const next = preview.getByRole('button', { name: 'Contoh berikutnya' })
  await expect(preview.locator('.preview-screen img')).toHaveAttribute('src', './preview-clear.webp')
  await email.fill('nina@example.org')
  await next.focus()
  await page.keyboard.press('Enter')
  await expect(preview).toContainText('Papan proyek')
  await expect(email).toHaveValue('nina@example.org')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(preview.locator('.preview-phone img')).toHaveAttribute('src', './board-tinted-phone.webp')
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
  await enterWorkspace(page)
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

test('Masuk dan daftar memakai skala desktop 80% dan formulir tetap terjangkau di ponsel', async ({
  page,
}) => {
  for (const path of ['login', 'daftar']) {
    await page.goto('/#/' + path)
    const access = page.locator('.access-screen')
    await expect(access).toHaveAttribute('data-register', String(path === 'daftar'))
    await page.evaluate(() => document.fonts.ready)
    for (const [width, height] of [
      [1536, 725],
      [768, 1024],
      [320, 590],
      [390, 844],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height })
      const desktop = width === 1536
      await expect(access).toHaveCSS('zoom', desktop ? '0.8' : '1')
      const form = access.locator('form')
      const submit = form.locator('button[type="submit"]')
      const email = form.locator('input[type=email]')
      for (const control of [email, form.locator('input[name=password]'), submit]) {
        await control.scrollIntoViewIfNeeded()
        await expect(control).toBeInViewport({ ratio: 0.99 })
        const bounds = (await control.boundingBox())!
        expect(bounds.x).toBeGreaterThanOrEqual(0)
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1)
        if (!desktop) expect(bounds.height).toBeGreaterThanOrEqual(44)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
  }
})
