import { expect, test, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
async function open(page: Page) {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await page.locator('.home').waitFor()
  await page.locator('.island-assistant:visible').click()
  const d = page.getByRole('dialog', { name: 'Asisten TeamOur' })
  const button = (name: string) => d.getByRole('button', { name, exact: true })
  const edit = d.getByRole('textbox', { name: 'Pesan' })
  await edit.waitFor()
  return { d, edit, button }
}
async function mock(page: Page) {
  const calls: any[] = []
  await page.route('**/api/chat', async (route) => {
    const req = route.request()
    expect(req.headers().authorization).toBeUndefined()
    const data = req.postDataJSON()
    expect(JSON.stringify(data)).not.toMatch(/Andi|Aurora|Backend API|Test Plan|@/)
    calls.push(data)
    await route.fulfill({
      json: {
        model: 'DeepSeek V4 Pro',
        text: 'Jawaban ke ' + calls.length,
        action: data.messages.at(-1).content === 'Arahkan saya' ? 'reports' : undefined,
      },
    })
  })
  return calls
}
test('Delapan pesan, batas riwayat dan pilihan konteks', async ({ page }) => {
  const calls = await mock(page)
  const { d, edit, button } = await open(page)
  for (let n = 1; n <= 8; n++) {
    if (n >= 7) await button('Statistik proyek').click()
    await edit.fill('Pertanyaan ' + n)
    await button('Kirim pesan').click()
    await expect(d).toContainText('Jawaban ke ' + n)
    expect(calls[n - 1].messages.length).toBe(n >= 7 ? 1 : Math.min(9, n * 2 - 1))
    expect(calls[n - 1].stats?.total).toBe(n === 7 ? 12 : undefined)
  }
  await edit.fill('Arahkan saya')
  await button('Kirim pesan').click()
  await expect(button('Izinkan dan buka')).toBeVisible()
  await expect(edit).toBeEditable()
  await expect(button('Lampirkan berkas')).toBeEnabled()
  await button('Batalkan').click()
  await expect(page).toHaveURL(/dashboard/)
})
test('Buka ulang, beri judul, buat, cari dan hapus obrolan', async ({ page }) => {
  await mock(page)
  const { d, edit, button } = await open(page)
  await edit.fill('Rencana besok')
  await edit.press('Enter')
  await expect(d).toContainText('Jawaban ke 1')
  await page.keyboard.press('Escape')
  await page.reload()
  await page.locator('.island-assistant:visible').click()
  await expect(d).toContainText('Jawaban ke 1')
  await button('Obrolan baru').click()
  await expect(d).not.toContainText('Jawaban ke 1')
  await button('Riwayat').click()
  await button('Ubah judul').click()
  await d.getByLabel('Judul obrolan').fill('Susunan rapat')
  await button('Simpan judul').click()
  await d.getByLabel('Cari obrolan').fill('rapat')
  await button('Susunan rapat').click()
  await expect(d).toContainText('Rencana besok')
  await button('Riwayat').click()
  await button('Hapus obrolan').click()
  await button('Hapus').click()
  await expect(d).not.toContainText('Susunan rapat')
  await button('Riwayat').click()
  await expect(d).toContainText('Obrolan pertama')
})
test('PDF, DOCX dan tempel tangkapan layar, kolom tumbuh terbatas', async ({ page }) => {
  const calls = await mock(page)
  const { d, edit, button } = await open(page)
  await page.setViewportSize({ width: 390, height: 844 })
  const h = (await edit.boundingBox())!.height
  await edit.fill('Pesan panjang. '.repeat(180))
  const long = (await edit.boundingBox())!.height
  expect(long).toBeGreaterThan(h * 2)
  expect(long).toBeLessThan(160)
  await edit.fill('Jelaskan dokumen')
  const doc = Buffer.from(
    zipSync({
      'word/document.xml': strToU8(
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Rangkuman kerja</w:t></w:r></w:p></w:body></w:document>',
      ),
    }),
  )
  const sheet = await page.context().newPage()
  await sheet.setContent('<p>Jadwal operasional</p>')
  const pdf = await sheet.pdf()
  await sheet.close()
  await d.locator('input[type=file]').setInputFiles([
    {
      name: 'contoh.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: doc,
    },
    { name: 'contoh.pdf', mimeType: 'application/pdf', buffer: pdf },
  ])
  await expect(d.locator('.chat-files>div')).toHaveCount(2, { timeout: 26000 })
  await edit.evaluate(async (el) => {
    const canvas = document.createElement('canvas')
    const data = new DataTransfer()
    data.items.add(
      new File([await (await fetch(canvas.toDataURL())).blob()], 'image.png', { type: 'image/png' }),
    )
    el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, clipboardData: data }))
  })
  await expect(d.locator('.chat-files img')).toHaveCount(1)
  await button('Kirim pesan').click()
  await expect(d).toContainText('Jawaban ke 1')
  const [word, paper, pic] = calls[0].attachments
  expect(word.text).toContain('Rangkuman kerja')
  expect(paper.text).toContain('Jadwal operasional')
  expect(pic.dataUrl).toMatch(/^data:image\/jpeg;base64,/)
  await edit.fill('Lanjut')
  await button('Kirim pesan').click()
  await expect(d).toContainText('Jawaban ke 2')
  expect(JSON.stringify(calls[1])).not.toMatch(/base64|Jadwal operasional|Rangkuman kerja/)
})
for (const width of [320, 1280]) {
  test('Izin pintasan lokal pada ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 680 })
    const calls = await mock(page)
    const { d, edit, button } = await open(page)
    for (const accept of [false, true]) {
      await edit.fill('Buka laporan')
      await button('Tinjau tindakan').click()
      await expect(page).toHaveURL(/dashboard/)
      expect(await d.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBeTruthy()
      await button(accept ? 'Izinkan dan buka' : 'Batalkan').click()
    }
    await expect(page).toHaveURL(/reports/)
    expect(calls).toHaveLength(0)
  })
}
