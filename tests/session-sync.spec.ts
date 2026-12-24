import { expect, test } from '@playwright/test'
import { rememberChange, saveUnsent } from '../src/community/pending'
import { seed } from '../src/testSupport/fixture'

test('Sambungan pulih tanpa menutup draf atau mengulang pengiriman yang gagal', async ({
  page,
  context,
}) => {
  const workspace = seed()
  const writes: string[] = []
  let reads = 0
  await page.setViewportSize({ width: 360, height: 760 })
  await page.addInitScript(() => {
    window.__TEAMOUR_CLOUD__ = true
    window.__TEAMOUR_SHARED__ = true
  })
  await page.route('**/api/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.pathname === '/api/config')
      return route.fulfill({
        json: { ready: true, registration: 'public', mail: false, ai: false, push: false },
      })
    if (url.pathname === '/api/session') {
      reads++
      if (url.searchParams.get('revision') === 'v1') return route.fulfill({ json: { unchanged: true } })
      return route.fulfill({
        json: { userId: 'eka', pending: [], data: { revision: 'v1', spaces: [workspace] } },
      })
    }
    if (url.pathname === '/api/workspace') {
      writes.push(req.postDataJSON().space.users.find((u: { id: string }) => u.id === 'eka').name)
      return route.fulfill({ status: 503, body: 'Temporarily unavailable' })
    }
    return route.fulfill({ json: null })
  })

  await page.goto('/#/app/profile')
  await page.getByRole('button', { name: 'Edit profil' }).click()
  const editor = page.getByRole('dialog', { name: 'Edit profil' })
  const name = editor.getByLabel('Nama tampilan')
  await name.fill('Sari Putri')
  const notice = page.locator('.unsaved-notice')
  const sync = page.getByRole('dialog', { name: 'Periksa sinkronisasi' })
  await context.setOffline(true)
  await expect(notice).toContainText('Sinkronisasi tertunda')
  await expect(sync).toHaveCount(0)
  await expect(name).toHaveValue('Sari Putri')
  const before = reads
  await context.setOffline(false)
  await expect.poll(() => reads).toBeGreaterThan(before)
  await expect(notice).toHaveCount(0)
  await expect(name).toHaveValue('Sari Putri')
  await editor.getByRole('button', { name: 'Simpan profil' }).click()
  await expect(sync).toBeVisible()
  await expect(sync).toContainText('1 perubahan belum dikonfirmasi')
  await context.setOffline(true)
  const after = reads
  await context.setOffline(false)
  await expect.poll(() => reads).toBeGreaterThan(after)
  await expect(sync).toContainText('1 perubahan belum dikonfirmasi')
  expect(writes).toEqual(['Sari Putri'])
})

test('Pulihkan judul dari salinan tanpa menimpa estimasi atau deskripsi rekan', async ({ page }) => {
  const original = { userId: 'andi', pending: [], data: { revision: 'awal', spaces: [seed()] } }
  const server = structuredClone(original)
  const local = structuredClone(original.data)
  const shell = (data: typeof local) => data.spaces[0].tasks.find((task) => task.id === 'shell')!
  local.revision = 'lokal'
  Object.assign(shell(local), { title: 'Perbarui navigasi', hours: 6 })
  const file = saveUnsent(rememberChange(original, local, 'Sambungan terputus'))
  server.data.revision = 'terbaru'
  Object.assign(shell(server.data), { description: 'Deskripsi baru dari tim', hours: 8 })
  let writes = 0
  await page.setViewportSize({ width: 375, height: 812 })
  await page.addInitScript(() => {
    window.__TEAMOUR_CLOUD__ = true
    window.__TEAMOUR_SHARED__ = true
  })
  await page.route('**/api/**', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.pathname === '/api/config')
      return route.fulfill({ json: { ready: true, registration: 'public', mail: false } })
    if (url.pathname === '/api/session')
      return route.fulfill({
        json: url.searchParams.get('revision') === server.data.revision ? { unchanged: true } : server,
      })
    if (url.pathname === '/api/workspace') {
      writes++
      const payload = req.postDataJSON()
      expect(payload.revision).toBe('terbaru')
      server.data = { revision: 'gabungan', spaces: [payload.space] }
      return route.fulfill({ json: server })
    }
    return route.fulfill({ json: null })
  })
  await page.goto('/#/app/settings')
  await page.getByRole('button', { name: /Data Ruang bersama/ }).click()
  await page.getByRole('button', { name: 'Periksa sinkronisasi' }).click()
  const panel = page.getByRole('dialog', { name: 'Periksa sinkronisasi' })
  await panel.getByText('Buka salinan perubahan').click()
  await panel.locator('input[type="file"]').setInputFiles({
    name: 'perubahan.json',
    mimeType: 'application/json',
    buffer: Buffer.from(file),
  })
  await panel.getByText('Bandingkan tugas dengan server').click()
  await expect(panel).toContainText('1 bidang berubah di kedua versi')
  await panel.getByRole('button', { name: 'Pilih hanya yang tidak bentrok (1)' }).click()
  await panel.getByRole('button', { name: 'Pratinjau penggabungan' }).click()
  await expect(panel).toContainText('Hanya 1 bidang pilihan')
  expect(writes).toBe(0)
  await panel.getByRole('button', { name: 'Kirim bidang pilihan' }).click()
  await expect(panel).toContainText('Bidang pilihan tersimpan')
  expect(writes).toBe(1)
  expect(shell(server.data)).toMatchObject({
    title: 'Perbarui navigasi',
    description: 'Deskripsi baru dari tim',
    hours: 8,
  })
})
