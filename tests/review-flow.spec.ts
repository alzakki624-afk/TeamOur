import { expect, test } from '@playwright/test'

test('Pengelola membuka versi bukti yang tepat dari Waktu tinjauan', async ({ page }) => {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await expect(page.locator('.home')).toBeVisible()

  await page.locator('.app-sidebar').getByRole('button', { name: 'Laporan', exact: true }).click()
  await page.getByRole('button', { name: /Waktu tinjauan/ }).click()
  const panel = page.getByRole('dialog', { name: 'Waktu tinjauan' })
  await expect(panel).toContainText('Median 2 jam')
  const submission = panel.getByRole('button', { name: /Test Plan.*Buka bukti/ })
  await expect(submission).toContainText('Giliran Anda')
  await submission.click()

  await expect(page).toHaveURL(/\/evidence\/plan~ev-plan$/)
  await expect(panel).toHaveCount(0)
  const proof = page.locator('.wk-proof a.wk-file').first()
  await expect(proof).toHaveAttribute('href', /\/bukti\/plan\.html/)
})
