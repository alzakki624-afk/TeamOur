import { expect, test, type Page } from '@playwright/test'

const email = 'nina@example.org'
const pass = 'Tes lokal saja 2026'

async function credentials(page: Page, address = email, password = pass) {
  await page.getByLabel('Email', { exact: true }).fill(address)
  await page.getByLabel('Kata sandi', { exact: true }).fill(password)
}

async function register(page: Page, name = 'Nina', address = email) {
  await page.getByRole('button', { name: 'Daftar' }).click()
  await page.getByLabel('Nama Anda', { exact: true }).fill(name)
  await credentials(page, address)
  await page.getByLabel('Nama ruang kerja (opsional)').fill('Studio ' + name)
  await page.getByRole('button', { name: 'Buat akun dan masuk' }).click()
}

async function logout(page: Page) {
  await page.locator('.profile-name:visible').click()
  const account = page.getByRole('dialog', { name: 'Akun saya' })
  await account.getByRole('button', { name: 'Keluar' }).click()
  await expect(page.getByRole('heading', { name: 'Masuk ke TeamOur' })).toBeVisible()
}

test('Pendaftaran, keluar, masuk kembali dan pemisahan akun lokal', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Masuk ke TeamOur' })).toBeVisible()
  await expect(page.getByRole('radio')).toHaveCount(0)
  await register(page)
  await expect(page.locator('.workspace-select:visible')).toContainText('Studio Nina')
  await page.reload()
  await expect(page.locator('.profile-name:visible')).toContainText('Nina')
  const saved = await page.evaluate(() => JSON.stringify({ localStorage, sessionStorage }))
  expect(saved).not.toContain(pass)
  await logout(page)
  await page.goto('/#/app/dashboard')
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
  await credentials(page, email, 'salah')
  await page.getByLabel('Kata sandi', { exact: true }).press('Enter')
  await expect(page.getByRole('alert')).toContainText('tidak cocok')
  await register(page)
  await expect(page.getByRole('alert')).toContainText('sudah terdaftar')
  await page.getByRole('button', { name: 'Masuk', exact: true }).click()
  await credentials(page, email.toUpperCase())
  await page.getByRole('button', { name: 'Masuk', exact: true }).click()
  await expect(page.locator('.workspace-select:visible')).toContainText('Studio Nina')
  await logout(page)
  await register(page, 'Adi', 'adi@example.org')
  await expect(page.locator('.workspace-select:visible')).toContainText('Studio Adi')
  await expect(page.getByText('Studio Nina')).toHaveCount(0)
  await logout(page)
  await page.getByRole('button', { name: 'Buka demo' }).click()
  await expect(page.getByRole('radio', { name: 'Pemilik' })).toBeVisible()
  await expect(page.locator('main')).not.toContainText(/Studio (Adi|Nina)/)
})

test('Masuk dan daftar pada layar sempit, validasi dan papan ketik', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 590 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/#/login')
  await page.getByRole('button', { name: 'Masuk', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('email lengkap')
  await expect(page.getByLabel('Email', { exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Daftar' }).click()
  await page.getByLabel('Nama Anda', { exact: true }).fill('Nina')
  await credentials(page, email, 'pendek')
  await page.getByRole('button', { name: 'Buat akun dan masuk' }).click()
  await expect(page.getByRole('alert')).toContainText('minimal 12 karakter')
  await page.getByRole('button', { name: 'Tampilkan kata sandi' }).click()
  await expect(page.locator('[name=password]')).toHaveAttribute('type', 'text')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})
