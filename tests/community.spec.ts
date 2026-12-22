import { expect, test, type Page } from '@playwright/test'

test.use({ reducedMotion: 'reduce' })

async function openAsOwner(page: Page, route: 'notifications' | 'workspace') {
  await page.goto('/')
  await page.getByRole('radio', { name: 'Owner' }).check()
  await page.locator('.login-cta').click()
  await expect(page.locator('.home')).toBeVisible()
  await page.goto('/#/app/' + route)
  await expect(page.locator('.cm-page')).toBeVisible()
}

test('Editor dua tab menyatukan peran dan jam serta memperingatkan konflik pada kolom yang sama', async ({
  page,
  context,
}) => {
  const other = await context.newPage()
  await openAsOwner(page, 'workspace')
  await openAsOwner(other, 'workspace')
  const edit = (tab: Page) => tab.getByRole('button', { name: 'Atur anggota Budi' }).click()
  const modal = (tab: Page) => tab.getByRole('dialog')
  const hours = (tab: Page) => modal(tab).getByLabel(/Kapasitas per minggu/)
  const save = (tab: Page) => modal(tab).getByRole('button', { name: 'Simpan perubahan' }).click()
  await edit(page)
  await edit(other)
  await hours(page).fill('27')
  await modal(other)
    .getByRole('radio', { name: /Project Manager/ })
    .check()
  await save(other)
  await expect(modal(page)).toContainText('Data berubah di tab lain')
  await save(page)
  const row = (tab: Page) => tab.locator('.cm-roster li').filter({ hasText: 'Budi' })
  await expect(row(other)).toContainText('27 jam per minggu')
  await expect(row(other)).toContainText('Project Manager')
  await edit(page)
  await edit(other)
  await hours(page).fill('31')
  await hours(other).fill('35')
  await save(other)
  await expect(modal(page)).toContainText('Data berubah di tab lain')
  await save(page)
  await expect(modal(page).getByRole('alert')).toContainText('memengaruhi kapasitas')
  await expect(hours(page)).toHaveValue('31')
  await modal(page).getByRole('button', { name: 'Muat data terbaru' }).click()
  await expect(hours(page)).toHaveValue('35')
  await expect(row(other)).toContainText('35 jam per minggu')
  await other.close()
})

test('Aksi pada hasil notifikasi bisa diurungkan dan ditunda tanpa mengubah hasil lain', async ({
  page,
  context,
}) => {
  const other = await context.newPage()
  await openAsOwner(page, 'notifications')
  await openAsOwner(other, 'notifications')
  const unread = other.locator('.cm-unread')
  await expect(unread).toHaveCount(4)
  await page.getByRole('searchbox').fill('Backend API')
  await page.getByRole('button', { name: 'Tandai 1 hasil dibaca' }).click()
  await expect(unread).toHaveCount(3)
  await expect(unread.filter({ hasText: 'Backend API' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Urungkan' }).click()
  await expect(unread).toHaveCount(4)
  const reminder = page.getByRole('button', { name: /Atur pengingat untuk .*Backend API/ })
  await reminder.click()
  await page.getByRole('button', { name: 'Satu jam lagi' }).click()
  await expect(unread).toHaveCount(3)
  await page.getByRole('button', { name: 'Ditunda', exact: true }).click()
  await reminder.click()
  await page.getByRole('button', { name: 'Batalkan pengingat' }).click()
  await expect(unread).toHaveCount(4)
  await other.close()
})
