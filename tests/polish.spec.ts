import { enterWorkspace, loginAccount } from './workspaceAccount'
import { test, expect, type Page } from '@playwright/test'

async function enter(page: Page) {
  await enterWorkspace(page)
  await expect(page.locator('.home-brief')).toBeVisible()
}
test('Pilihan halaman awal, alasan prioritas, dan tautan langsung', async ({ page }) => {
  await enter(page)
  await page.locator('.brief-nav').getByText('Ringkasan').click()
  await page.getByText('Alasan prioritas').click()
  await expect(page.locator('.why-priority')).toContainText('4 tugas berikutnya')
  await expect(page.locator('.advice')).toHaveCount(0)
  await page.locator('.desk-bar .profile-name').click()
  await page.getByRole('dialog').getByRole('button', { name: /^Eka/ }).click()
  await expect(page.locator('.desk-bar .profile-name')).toContainText('Eka')
  await page.goto('/#/app/settings')
  await page.getByLabel(/Halaman setelah masuk/).selectOption('my-tasks')
  await page.getByText('Keterbacaan dan jarak').click()
  await page.getByLabel('Kurangi transparansi').check()
  await page.locator('.desk-bar .profile-name').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Keluar' }).click()
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
  await loginAccount(page)
  await expect(page).toHaveURL(/my-tasks$/)
  await expect(page.locator('html')).toHaveAttribute('data-glass', 'solid')
  await page.goto('/#/app/project/aurora')
  await expect(page.locator('main h1')).toContainText('Project Aurora')
})
test('Pencarian peran dan pengurungan tampilan dua tab', async ({ page, context }) => {
  await enter(page)
  const other = await context.newPage()
  await enter(other)
  const save = async (p: Page, label: string) => {
    const finder = p.locator('.finder')
    await finder.getByRole('button', { name: 'Simpan tampilan' }).click()
    await finder.getByLabel('Nama tampilan').fill(label)
    await finder.getByRole('button', { name: 'Simpan', exact: true }).click()
    await expect(finder.getByRole('button', { name: label, exact: true })).toBeVisible()
  }
  await page.keyboard.press('Control+k')
  await other.keyboard.press('Control+k')
  await page.locator('.finder').getByRole('searchbox').fill('pemilik')
  await expect(page.locator('.finder [data-result]').filter({ hasText: 'Eka' }).first()).toBeVisible()
  await save(page, 'Satu')
  await save(other, 'Dua')
  await page.getByRole('button', { name: 'Hapus tampilan Satu' }).click()
  await expect(page.getByText('Urungkan penghapusan Satu')).toBeVisible()
  await other.getByText('Urungkan penyimpanan').click()
  await expect(page.locator('.saved-searches')).toHaveCount(0)
  await page.getByText('Urungkan penghapusan Satu').click()
  await expect(other.getByRole('button', { name: 'Satu', exact: true })).toBeVisible()
  await expect(other.getByRole('button', { name: 'Dua', exact: true })).toHaveCount(0)
})
test('Temukan komentar tepat dan kembali ke pencarian', async ({ page }) => {
  await enter(page)
  await page.evaluate(() => {
    const key = 'teamour.personal.' + sessionStorage.getItem('teamour.localAccount')
    const data = JSON.parse(localStorage.getItem(key)!)
    const task = data.spaces[0].tasks.find((t: { id: string }) => t.id === 'api')
    task.comments.push({
      id: 'catatan-unik',
      text: 'Konfirmasi penerimaan kemasan',
      userId: 'andi',
      at: Date.now(),
    })
    localStorage.setItem(key, JSON.stringify(data))
  })
  await page.reload()
  await page.locator('.home-brief').waitFor()
  await page.keyboard.press('Control+k')
  await page.locator('.finder').getByRole('searchbox').fill('penerimaan kemasan')
  await page.locator('.finder [data-result="api"]').click()
  await expect(page.locator('#catatan-catatan-unik')).toBeInViewport()
  await page.goBack()
  if ((await page.locator('.finder').count()) === 0) await page.goBack()
  await expect(page.locator('.finder').getByRole('searchbox')).toHaveValue('penerimaan kemasan')
})
test('Pratinjau menghormati pilihan jenis ruang dan ukuran layar tanpa membuat data', async ({
  page,
}) => {
  await page.goto('/#/daftar')
  const field = page.getByLabel('Jenis ruang kerja')
  for (const value of ['Usaha', 'Organisasi', 'Pendidikan']) {
    await field.selectOption(value)
    await page.getByRole('button', { name: 'Contoh berikutnya' }).first().click()
    await expect(field).toHaveValue(value)
    expect(
      await page.evaluate(() =>
        Object.keys(localStorage).filter((k) => k.startsWith('teamour.personal.')),
      ),
    ).toEqual([])
  }
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 800 })
    const preview = page.locator('.preview-devices')
    await expect(preview).toBeVisible()
    await expect
      .poll(() =>
        preview
          .locator('img')
          .evaluateAll((images) =>
            images.every((image) => (image as HTMLImageElement).naturalWidth > 0),
          ),
      )
      .toBe(true)
    const bounds = await preview.boundingBox()
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1)
  }
})
