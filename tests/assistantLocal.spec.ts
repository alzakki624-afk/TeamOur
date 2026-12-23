import { test, expect, type Page } from '@playwright/test'
import { enterWorkspace } from './workspaceAccount'
async function open(page: Page) {
  await enterWorkspace(page)
  const start = page.locator('.island-assistant:visible')
  await start.click()
  const d = page.getByRole('dialog')
  const button = (name: string) => d.getByRole('button', { name, exact: true })
  const edit = d.getByRole('textbox', { name: 'Pesan', exact: true })
  return { start, d, button, edit }
}
test('Sesi sementara dan pemeriksaan lokal tidak meneruskan pesan', async ({ page }) => {
  let sent = 0
  await page.route('**/api/{health,chat}', async (r) => {
    sent++
    await r.abort()
  })
  const { start, d, button, edit } = await open(page)
  await button('Riwayat').click()
  await d.getByText('Penyimpanan obrolan', { exact: true }).click()
  await button('Obrolan sementara').click()
  await button('Hanya lokal').click()
  await edit.fill('Cek semua proyek')
  await button('Kirim pesan').click()
  await expect(d.locator('.chat-reply')).toContainText('proyek yang dapat diakses')
  await button('Smart Knowledge').click()
  await button('Sistem').click()
  await expect(d).toContainText('Pemeriksaan jaringan dimatikan')
  await page.keyboard.press('Escape')
  await start.click()
  await button('Riwayat').click()
  await expect(d).toContainText('Obrolan pertama')
  expect(sent).toBe(0)
})
test('Prioritas perlu disetujui dan dapat diurungkan', async ({ page }) => {
  const { d, button, edit } = await open(page)
  await edit.fill('Ubah prioritas tugas Backend API jadi rendah')
  await button('Tinjau tindakan').click()
  await expect(d).toContainText('Tinggi → Rendah')
  await button('Setujui perubahan').click()
  await expect(d).toContainText('Rendah → Tinggi')
  await button('Urungkan perubahan').click()
  await expect(d).toContainText('Prioritas dikembalikan.')
})
test('SOP aktif dijawab lokal dan berhenti setelah dicabut', async ({ page }) => {
  const { d, button, edit } = await open(page)
  const library = async () => {
    await button('Smart Knowledge').click()
    await button('Panduan').click()
    await d.getByText(/SOP dan alias ruang/).click()
  }
  await library()
  await d.getByText('Tambah SOP atau alias').click()
  await d.getByLabel('Judul SOP').fill('Serah dokumen')
  await d.getByLabel('Langkah kerja').fill('Catat nomor keluaran.')
  await button('Simpan versi').click()
  await button('Kembali').click()
  await edit.fill('SOP Serah dokumen')
  await button('Kirim pesan').click()
  await expect(d).toContainText('Catat nomor keluaran.')
  await library()
  await d.getByText(/Serah dokumen · v1/).click()
  await button('Cabut').click()
  await button('Konfirmasi cabut').click()
  await button('Kembali').click()
  await edit.fill('SOP Serah dokumen')
  await button('Kirim pesan').click()
  await expect(d).toContainText('Tidak ada SOP aktif')
})
