import { expect, type Page } from '@playwright/test'
import { seed } from '../src/testSupport/fixture'

const email = 'eka@example.org'
const password = 'Akun pengujian lokal 2026'

async function credentials(page: Page) {
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Kata sandi', { exact: true }).fill(password)
}

export async function loginAccount(page: Page) {
  await credentials(page)
  await page.getByLabel('Kata sandi', { exact: true }).press('Enter')
  await expect(page.locator('.app-main')).toBeVisible()
}

export async function registerAccount(
  page: Page,
  name = 'Eka',
  workspace = 'Aurora Digital Lab',
  type = 'Usaha',
) {
  await page.getByLabel('Nama Anda', { exact: true }).fill(name)
  await credentials(page)
  await page.getByLabel('Jenis ruang kerja').selectOption(type)
  await page.getByLabel('Nama ruang kerja (opsional)').fill(workspace)
  await page.getByRole('button', { name: 'Buat akun dan masuk' }).click()
  await expect(page.locator('.app-main')).toBeVisible()
}

// The production form creates the identity and the session. Only the workspace contents come from tests.
export async function enterWorkspace(page: Page, role = 'Pengelola proyek') {
  await page.goto('./#/login')
  await expect(page.getByRole('heading', { name: 'Masuk ke TeamOur' })).toBeVisible()
  if (
    await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('teamour.identity.')))
  ) {
    await loginAccount(page)
  } else {
    await page.getByRole('button', { name: 'Daftar', exact: true }).click()
    await registerAccount(page)
    await page.evaluate((fixture) => {
      const key = 'teamour.personal.' + sessionStorage.getItem('teamour.localAccount')
      const data = JSON.parse(localStorage.getItem(key)!)
      const space = data.spaces[0]
      const owner = space.users[0]
      fixture.users.find((user) => user.role === 'Owner')!.email = owner.email
      fixture.id = space.id
      for (const file of fixture.evidence)
        file.url = new URL(new URL(file.url).pathname.slice(1), document.baseURI).href
      data.spaces = [fixture]
      localStorage.setItem(
        key,
        JSON.stringify(data, (_, value) => (value === 'eka' ? owner.id : value)),
      )
      history.replaceState(null, '', '#/app/dashboard')
    }, seed())
    await page.reload()
  }
  await expect(page.locator('.home')).toBeVisible()
  if (role === 'Pemilik') return
  const name = role === 'Pengelola proyek' ? 'Andi' : role === 'Anggota' ? 'Citra' : role
  if (await page.locator('.mobile-header').isVisible())
    await page.locator('.mobile-header').getByRole('button', { name: 'Lainnya' }).click()
  await page.locator('button.profile-name:visible').click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: new RegExp('^' + name) })
    .click()
  await expect(page.locator('.home-brief h1')).toContainText(name)
}
