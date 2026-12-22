import { test, expect, type Page } from '@playwright/test'

async function enter(page: Page) {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await expect(page.locator('.home-brief')).toBeVisible()
}
test('Pilihan halaman awal, alasan prioritas, dan tautan langsung', async ({ page }) => {
  await enter(page)
  await page.locator('.brief-nav').getByText('Ringkasan').click()
  await page.getByText('Alasan prioritas').click()
  await expect(page.locator('.why-priority')).toContainText('4 tugas berikutnya')
  await expect(page.locator('.advice')).toHaveCount(0)
  await page.goto('/#/app/settings')
  await page.getByLabel(/Halaman setelah masuk/).selectOption('my-tasks')
  await page.getByText('Keterbacaan dan jarak').click()
  await page.getByLabel('Kurangi transparansi').check()
  await page.locator('.desk-bar .profile-name').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Keluar' }).click()
  await page.getByRole('button', { name: 'Buka demo' }).click()
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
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
  await expect(page.locator('.finder [data-result="eka"]')).toBeVisible()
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
    const key = 'teamour.data.1'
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
test('Tiga latihan tidak mengubah data asli dan gambar demo sesuai layar', async ({ page }) => {
  await page.goto('/#/panduan')
  const raw = () => page.evaluate(() => localStorage.getItem('teamour.data.1'))
  const base = await raw()
  for (const [value, title] of [
    ['Usaha', 'Daftar pesanan'],
    ['Organisasi', 'Jadwal relawan'],
    ['Pendidikan', 'Daftar pertanyaan'],
  ]) {
    await page.getByText('Coba latihan interaktif').click()
    await page.getByLabel('Pilih contoh kegiatan').selectOption(value)
    await page.getByRole('button', { name: 'Tinjau bukti' }).click()
    await page.getByRole('button', { name: 'Setujui bukti' }).click()
    await expect(page.getByRole('dialog')).toContainText(title + ' terverifikasi')
    await page.getByRole('button', { name: 'Selesai', exact: true }).click()
    expect(await raw()).toEqual(base)
  }
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 800 })
    await page.getByRole('button', { name: 'Perbesar contoh' }).click()
    const source = await page
      .locator('.preview-scroll img')
      .evaluate((e: HTMLImageElement) => e.currentSrc)
    expect(source.includes('-phone.')).toBe(width === 390)
    await page.keyboard.press('Escape')
  }
})
