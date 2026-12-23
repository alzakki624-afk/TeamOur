import { expect, test, type Locator, type Page } from '@playwright/test'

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
  await expect(page.getByRole('button', { name: /demo/i })).toHaveCount(0)
  await expect(page.getByRole('radio')).toHaveCount(0)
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

const nextPassword = 'Kata sandi pengganti 2026'

test('Tautan proyek lama tidak mengalihkan akun baru dari ruang kerjanya', async ({ page }) => {
  await page.goto('/#/app/project/aurora')
  await expect(page).toHaveURL(/#\/login$/)
  await register(page)
  await expect(page.locator('.workspace-select:visible')).toContainText('Studio Nina')
  await expect(page).toHaveURL(/#\/app\/workspace$/)
  await expect(page.getByText('Halaman tidak ditemukan')).toHaveCount(0)
})

test('Tautan lama dan pilihan profil terdahulu tidak dapat membuka ruang pribadi', async ({ page }) => {
  await page.goto('/#/login')
  await register(page)
  await expect(page.locator('.workspace-select:visible')).toContainText('Studio Nina')
  const legacy = await page.evaluate(() => ({
    user: sessionStorage.getItem('teamour.user')!,
    space: sessionStorage.getItem('teamour.space')!,
  }))
  await logout(page)
  for (const [path, selected] of [
    ['demo', { user: 'andi', space: 'lab' }],
    ['app/dashboard', legacy],
    ['panduan', legacy],
  ] as const) {
    await page.evaluate(({ user, space }) => {
      sessionStorage.setItem('teamour.user', user)
      sessionStorage.setItem('teamour.space', space)
    }, selected)
    await page.goto('/?legacy=' + path + '#/' + path)
    await expect(page.getByRole('heading', { name: 'Masuk ke TeamOur' })).toBeVisible()
    await expect(page).toHaveURL(/#\/login$/)
    await expect(page.locator('.app-main')).toHaveCount(0)
    await expect(page.locator('main')).not.toContainText(/Studio Nina|Aurora Digital Lab|demo/i)
  }
  const input = page.getByLabel('Email', { exact: true })
  await input.focus()
  await page.keyboard.type(email)
  await page.keyboard.press('Tab')
  const pw = page.getByLabel('Kata sandi', { exact: true })
  await pw.focus()
  await page.keyboard.type(pass)
  await pw.press('Enter')
  await expect(page.locator('.workspace-select:visible')).toContainText('Studio Nina')
})

test('Kembali saat pendaftaran tertunda membatalkan pembuatan akun', async ({ page }) => {
  await page.goto('/#/login')
  await expect(page.getByRole('heading', { name: 'Masuk ke TeamOur' })).toBeVisible()
  await page.evaluate(async (address) => {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(address))
    const id = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
    await new Promise<void>((ready) => {
      void navigator.locks.request(
        'teamour.identity.' + id,
        () =>
          new Promise<void>((release) => {
            window.addEventListener('unlock-registration', () => release(), { once: true })
            ready()
          }),
      )
    })
  }, email)
  await register(page)
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await navigator.locks.query()).pending?.some((lock) =>
          lock.name?.startsWith('teamour.identity.'),
        ),
      ),
    )
    .toBe(true)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Masuk ke TeamOur' })).toBeVisible()
  await page.evaluate(() => {
    window.dispatchEvent(new Event('unlock-registration'))
  })
  await register(page)
  await expect(page.locator('.workspace-select:visible')).toContainText('Studio Nina')
})

async function ownProfile(page: Page) {
  await page.goto('/')
  await register(page)
  await expect(page.locator('.workspace-select:visible')).toContainText('Studio Nina')
  await page.locator('.app-sidebar').getByRole('button', { name: 'Profil saya' }).click()
  await page.getByRole('button', { name: 'Keamanan akun' }).click()
  return page.getByRole('dialog', { name: 'Keamanan akun' })
}

async function fillNewPassword(dialog: Locator) {
  await dialog.getByLabel('Kata sandi baru', { exact: true }).fill(nextPassword)
  await dialog.getByLabel('Ulangi kata sandi baru').fill(nextPassword)
}

test('Hanya kata sandi saat ini yang dapat mengesahkan penggantian kata sandi', async ({ page }) => {
  const dialog = await ownProfile(page)
  const current = dialog.getByLabel('Kata sandi saat ini')
  const save = dialog.getByRole('button', { name: 'Ganti kata sandi' })
  await current.fill('keliru')
  await fillNewPassword(dialog)
  await dialog.getByLabel('Ulangi kata sandi baru').fill('berbeda')
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('belum sama')
  await fillNewPassword(dialog)
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('tidak cocok')
  await current.fill(pass)
  await save.click()
  await expect(dialog).toContainText('berhasil diubah')
  await dialog.getByRole('button', { name: 'Selesai' }).click()
  await page.reload()
  await expect(page.locator('.profile-name:visible')).toContainText('Nina')
  await logout(page)
  await credentials(page)
  const enter = page.getByRole('button', { name: 'Masuk', exact: true })
  await enter.click()
  await expect(page.getByRole('alert')).toContainText('tidak cocok')
  await credentials(page, email, nextPassword)
  await enter.click()
  await expect(page.locator('.workspace-select:visible')).toContainText('Studio Nina')
})

test('Pemulihan lokal di tab lain hanya menerima kode terbaru sekali untuk akun pemilik', async ({
  page,
  context,
}) => {
  const profile = await ownProfile(page)
  async function issue(label: string) {
    await profile.getByRole('button', { name: 'Kode pemulihan', exact: true }).click()
    await profile.getByLabel('Kata sandi saat ini').fill(pass)
    await profile.getByRole('button', { name: label }).click()
    const code = await profile.locator('code').innerText()
    await profile.getByRole('button', { name: 'Selesai' }).click()
    return code
  }
  const oldCode = await issue('Buat kode pemulihan')
  await page.getByRole('button', { name: 'Keamanan akun' }).click()
  const code = await issue('Ganti kode pemulihan')
  const saved = await page.evaluate(() => JSON.stringify({ localStorage, sessionStorage }))
  expect(saved).not.toContain(code)
  expect(saved).not.toContain(code.replaceAll('-', '').toLowerCase())
  const other = await context.newPage()
  await other.setViewportSize({ width: 320, height: 590 })
  await other.goto('/#/login')
  const forgot = other.getByRole('button', { name: 'Lupa kata sandi?' })
  const dialog = other.getByRole('dialog', { name: 'Pulihkan akun' })
  const reset = dialog.getByRole('button', { name: 'Atur ulang kata sandi' })
  async function recover(address: string, value: string) {
    await dialog.getByLabel('Email akun').fill(address)
    await dialog.getByLabel('Kode pemulihan').fill(value)
    await fillNewPassword(dialog)
    await reset.click()
  }
  await forgot.click()
  await recover(email, oldCode)
  await expect(dialog.getByRole('alert')).toContainText('tidak cocok')
  await recover('adi@example.org', code)
  await expect(dialog.getByRole('alert')).toContainText('tidak cocok')
  await recover(email, code.toLowerCase())
  await expect(dialog).toContainText('berhasil diubah')
  await expect(page.getByRole('heading', { name: 'Masuk ke TeamOur' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Kembali ke masuk' }).click()
  await expect(other.getByLabel('Email', { exact: true })).toHaveValue(email)
  await forgot.click()
  await recover(email, code)
  await expect(dialog.getByRole('alert')).toContainText('tidak cocok')
  await other.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await credentials(page, email, nextPassword)
  await page.getByRole('button', { name: 'Masuk', exact: true }).click()
  await expect(page.locator('.workspace-select:visible')).toContainText('Studio Nina')
})
