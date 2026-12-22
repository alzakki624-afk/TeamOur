import { expect, test, type Page } from '@playwright/test'

async function projects(page: Page) {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await expect(page.locator('.home')).toBeVisible()
  await page.goto('/#/app/projects')
  return page.getByRole('combobox', { name: 'Status proyek' })
}

test('Pilihan proyek bisa dinavigasi dengan papan ketik tanpa mengubah nilai saat dibatalkan', async ({
  page,
}) => {
  const field = await projects(page)
  await field.press('Alt+ArrowDown')
  const popup = page.getByRole('listbox')
  await expect(popup).toBeFocused()
  await page.keyboard.press('End')
  await page.keyboard.press('Escape')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('Semua')
  await page.keyboard.press('Space')
  await page.keyboard.press('a')
  await page.keyboard.press('Enter')
  await expect(field).toHaveValue('Aktif')
  await expect(popup).toHaveCount(0)
  await field.selectOption('Ditunda')
  await expect(field).toHaveValue('Ditunda')
  await field.click()
  await expect(popup).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(field).not.toBeFocused()
  await expect(popup).toHaveCount(0)
})

test.describe('Di layar sentuh', () => {
  test.use({ viewport: { width: 412, height: 924 }, hasTouch: true, isMobile: true })
  test('Pilihan dibatasi layar, bisa diketuk dan tidak menutup dialog induk', async ({ page }) => {
    const field = await projects(page)
    await field.tap()
    const popup = page.getByRole('listbox')
    await expect(popup).toBeVisible()
    const box = (await popup.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(8)
    expect(box.x + box.width).toBeLessThanOrEqual(404)
    expect(box.height).toBeLessThanOrEqual(300)
    await popup.getByRole('option', { name: /^Aktif/ }).tap()
    await expect(field).toHaveValue('Aktif')
    await page.getByRole('button', { name: 'Buat proyek', exact: true }).first().tap()
    const dialog = page.getByRole('dialog')
    const status = dialog.getByRole('combobox', { name: 'Status proyek' })
    await status.tap()
    await expect(popup).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    await expect(status).toBeFocused()
    await status.tap()
    await popup.getByRole('option', { name: 'Aktif' }).tap()
    await expect(status).toHaveValue('Aktif')
  })
})
