import { test, expect } from '@playwright/test'
import { enterWorkspace } from './workspaceAccount'
for (const width of [360, 1366]) {
  test('Evaluasi dan kondisi awal tersimpan pada lebar ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 })
    await enterWorkspace(page, 'Pemilik')
    const open = async () => {
      await page.goto('./#/app/reports')
      await page.getByRole('button', { name: 'Evaluasi proyek' }).first().click()
    }
    const panel = page.getByRole('dialog').locator('.evaluation')
    const tab = (name: string) => panel.getByRole('button', { name, exact: true }).click()
    await open()
    await tab('Bobot dan jam')
    await panel.getByLabel('Bobot hasil').fill('7')
    await tab('Simpan pengukuran')
    await expect(page.getByRole('dialog').getByText('Pengukuran tugas tersimpan.')).toBeVisible()
    await tab('Jadwal')
    await expect(panel.getByText(/Jam lokal perangkat/)).toBeVisible()
    await tab('Perbandingan')
    await panel.getByLabel('Nama titik pembanding').fill('Putaran pertama')
    await tab('Simpan kondisi saat ini')
    await expect(panel.getByText('Dulu / kini')).toBeVisible()
    expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
    await page.reload()
    await open()
    await tab('Bobot dan jam')
    await expect(panel.getByLabel('Bobot hasil')).toHaveValue('7')
    await tab('Perbandingan')
    await expect(panel.getByText('Dulu / kini')).toBeVisible()
  })
}
