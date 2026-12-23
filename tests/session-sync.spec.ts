import { expect, test } from '@playwright/test'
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
