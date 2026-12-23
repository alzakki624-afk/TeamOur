import { test, expect } from '@playwright/test'

test('Ringkasan giliran bisa disalin tanpa mengakhiri rapat', async ({ page }) => {
  await page.addInitScript(() => {
    let content = ''
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        async writeText(text: string) {
          content = text
        },
        async readText() {
          return content
        },
      },
    })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await page.locator('.home').waitFor()
  await page.goto('/#/app/reports')
  await page.getByText('Evaluasi, ketepatan waktu dan rapat', { exact: true }).click()
  await page.getByRole('button', { name: 'Rapat tim', exact: true }).click()
  const panel = page.getByRole('dialog')
  await panel.getByText('Ringkasan pergantian giliran').click()
  const draft = await panel.getByLabel('Catatan untuk tim').inputValue()
  expect(draft).toContain('Project Aurora')
  expect(draft).toContain('Test Plan')
  await panel.getByRole('button', { name: 'Salin ringkasan' }).click()
  await expect(panel.getByText('Ringkasan disalin.', { exact: false })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(draft)
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await panel.getByRole('button', { name: 'Salin ringkasan' }).click()
  await expect(panel.getByLabel('Catatan untuk tim')).toBeFocused()
  expect(
    await panel
      .getByLabel('Catatan untuk tim')
      .evaluate((el) => (el as HTMLTextAreaElement).selectionEnd),
  ).toBe(draft.length)
  await expect(panel.getByText('Urungkan penanda rapat')).toHaveCount(0)
})
