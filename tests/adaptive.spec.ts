import { test, expect } from '@playwright/test'

test('Panel adaptif menampilkan bentuk dan pratinjau kaca, lalu memulihkan pilihan perangkat', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/demo')
  await page.getByRole('button', { name: /Ubah tema/ }).click()
  const root = page.locator('html')
  const panel = page.getByRole('dialog')
  await panel.getByText('Keterbacaan dan jarak').click()
  for (const [size, px] of Object.entries({ regular: 12.8, small: 14.4, medium: 16, large: 18 })) {
    await panel.getByLabel('Ukuran teks').selectOption(size)
    await expect(root).toHaveCSS('font-size', px + 'px')
  }
  await panel.getByLabel('Ukuran teks').selectOption('regular')
  for (const face of ['inter', 'helvetica', 'aptos', 'aptos-display']) {
    await panel.getByLabel('Jenis huruf').selectOption(face)
    await expect(root).toHaveAttribute('data-face', face)
    await expect(panel.locator('.reading-sample')).toHaveCSS(
      'font-family',
      new RegExp(face.replace('-', ' '), 'i'),
    )
  }
  await panel.getByText('Kaca cair', { exact: true }).click()
  const preview = panel.locator('.glass-preview .glass')
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await panel.getByRole('radio', { name: 'Terang', exact: true }).check()
    const before = await preview.evaluate((el) => getComputedStyle(el).backgroundColor)
    await panel.getByRole('radio', { name: 'Gelap', exact: true }).check()
    await expect(root).toHaveAttribute('data-glass-tone', 'dark')
    await expect(preview).not.toHaveCSS('background-color', before)
  }
  const slider = panel.getByRole('slider', { name: 'Blur' })
  await slider.press('End')
  await expect(preview).toHaveCSS('backdrop-filter', /blur\(40px\)/)
  await panel.getByRole('slider', { name: 'Pencahayaan' }).press('Home')
  await panel.getByRole('slider', { name: 'Kontras' }).press('End')
  await panel.getByRole('slider', { name: 'Kepekatan' }).press('End')
  await expect(preview).toHaveCSS('backdrop-filter', /brightness\(0\.85\).*contrast\(1\.2\)/)
  await panel.getByText('Menu ponsel', { exact: true }).click()
  await panel.getByRole('radio', { name: 'Kanan', exact: true }).check()
  await expect(panel.getByText('Posisi menu', { exact: true })).toHaveCount(0)
  await expect(root).toHaveAttribute('data-mobile-menu', 'right')
  await page.keyboard.press('Escape')
  await page.reload()
  await page.getByRole('button', { name: /Ubah tema/ }).click()
  await panel.getByText('Kaca cair', { exact: true }).click()
  await expect(slider).toHaveValue('40')
  await expect(panel.getByRole('slider', { name: 'Kepekatan' })).toHaveValue('75')
  await expect(root).toHaveAttribute('data-mobile-menu', 'right')
  await panel.getByText('Keterbacaan dan jarak').click()
  await panel.getByLabel('Kurangi transparansi').check()
  await panel.getByText('Kaca cair', { exact: true }).click()
  await expect(slider).toBeDisabled()
  await expect(preview).toHaveCSS('backdrop-filter', 'none')
  await panel.getByRole('button', { name: 'Aktifkan efek kaca' }).click()
  await expect(slider).toBeEnabled()
  await panel.getByText('Pulihkan tampilan awal').click()
  await expect(root).toHaveAttribute('data-mobile-menu', 'bottom')
  await expect(slider).toHaveValue('22')
  await expect(root).toHaveAttribute('data-glass-tone', 'auto')
})

test('Warna kaca mengikuti pilihan pengguna tanpa mengubah latar konten', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  const panel = page.getByRole('dialog')
  const main = page.getByRole('main')
  const card = page.locator('.brief-lead')
  const dock = page.locator('.mobile-links')
  await expect(card).toBeVisible()
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      colorScheme === 'dark' ? 'tinted' : 'clear',
    )
    const background = await main.evaluate((el) => getComputedStyle(el).background)
    await page
      .locator('.mobile-header')
      .getByRole('button', { name: /Ubah tema/ })
      .click()
    await panel.getByText('Kaca cair', { exact: true }).click()
    await panel
      .getByRole('radio', { name: colorScheme === 'dark' ? 'Terang' : 'Gelap', exact: true })
      .check()
    await page.keyboard.press('Escape')
    const film = colorScheme === 'dark' ? /^rgba\(255, 255, 255,/ : /^rgba\(3, 5, 9,/
    await expect(card).toHaveCSS('background-color', film)
    await expect(dock).toHaveCSS('background-color', film)
    await expect(main).toHaveCSS('background', background)
  }
})

test('Sembilan nama menu khusus tetap lengkap saat pintasan ponsel diringkas', async ({ page }) => {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await page
    .locator('.desk-bar')
    .getByRole('button', { name: /Ubah tema/ })
    .click()
  const panel = page.getByRole('dialog')
  await page.setViewportSize({ width: 390, height: 844 })
  await panel.getByText('Menu ponsel', { exact: true }).click()
  await panel.getByLabel('Pintasan ketiga').selectOption('reports')
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(panel.getByLabel('Pintasan ketiga')).toHaveCount(0)
  await panel.getByText('Nama menu ruang kerja').click()
  const names = [
    'Dashboard',
    'Project',
    'Task',
    'Team',
    'Analysis',
    'Risk',
    'Evidence',
    'Activity',
    'Report',
  ].map((name) => name.padEnd(22, 'W'))
  const input = panel.locator('input[maxlength="22"]')
  await expect(input).toHaveCount(9)
  for (const [index, label] of names.entries()) await input.nth(index).fill(label)
  await panel.getByRole('button', { name: 'Simpan nama menu' }).click()
  await page.keyboard.press('Escape')
  await page.reload()
  const verifyNames = async (selector: string) => {
    const nav = page.locator(selector)
    await expect(nav).toBeVisible()
    for (const name of names) {
      const span = nav.getByText(name, { exact: true })
      await expect(span).toBeVisible()
      const cut = await span.evaluate((el) => {
        const box = el.getBoundingClientRect()
        const button = el.closest('button')!.getBoundingClientRect()
        return (
          el.scrollWidth > el.clientWidth + 1 ||
          el.scrollHeight > el.clientHeight + 1 ||
          box.right > button.right + 1 ||
          box.bottom > button.bottom + 1
        )
      })
      expect(cut, selector + name).toBe(false)
    }
  }
  await verifyNames('.app-sidebar')
  for (const [width, height, zoom] of [
    [320, 640, '200%'],
    [667, 375, '100%'],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), zoom)
    const dock = page.locator('.mobile-links button')
    await expect(dock).toHaveCount(3)
    await expect(dock.last()).toHaveAccessibleName(names[8])
    expect((await dock.last().boundingBox())!.height).toBeLessThan(90)
    await page.locator('.mobile-header').getByRole('button', { name: 'Lainnya' }).click()
    await verifyNames('.menu-list')
    await page.keyboard.press('Escape')
  }
})

test('Preferensi adaptif bertahan dari layar masuk, dapat dibalik dan diatur ulang', async ({
  page,
}) => {
  await page.goto('/#/demo')
  await page.getByRole('button', { name: /Ubah tema/ }).click()
  const panel = page.getByRole('dialog')
  await panel.getByText('Keterbacaan dan jarak').click()
  await panel.getByLabel('Ukuran teks').selectOption('small')
  await panel.getByLabel('Jenis huruf').selectOption('system')
  await panel.getByLabel('Kurangi animasi').check()
  await panel.getByText('Menu samping', { exact: true }).click()
  await panel.getByRole('radio', { name: 'Kanan', exact: true }).check()
  await panel.getByRole('radio', { name: 'Ikon saja', exact: true }).check()
  await page.keyboard.press('Escape')
  await page.reload()
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  const root = page.locator('html')
  for (const [key, value] of Object.entries({
    sidebar: 'right',
    rail: 'icons',
    motion: 'reduced',
    face: 'system',
    text: 'small',
  }))
    await expect(root).toHaveAttribute('data-' + key, value)
  const sidebar = page.locator('.app-sidebar')
  await expect(sidebar).toBeVisible()
  const side = await sidebar.boundingBox()
  expect(side!.width).toBeLessThan(90)
  expect(side!.x).toBeGreaterThan(1000)
  await page.getByRole('button', { name: 'Ubah lebar sidebar' }).click()
  await expect(root).toHaveAttribute('data-rail', 'expanded')
  await expect(sidebar.getByText('Pengaturan')).toBeVisible()
  await page.getByRole('button', { name: /Ubah tema/ }).click()
  await panel.getByText('Pulihkan tampilan awal').click()
  await expect(root).toHaveAttribute('data-sidebar', 'left')
  await expect(root).toHaveAttribute('data-rail', 'auto')
})

test('Riwayat aktivitas bisa dijelajahi dengan keyboard dan antrean dapat dicari', async ({ page }) => {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await page.getByLabel('Periode aktivitas tim').selectOption('30')
  const slider = page.getByRole('slider', { name: 'Aktivitas per hari' })
  await slider.press('Home')
  await expect(slider).toHaveValue('0')
  await slider.press('End')
  await expect(slider).toHaveValue('29')
  await page.getByLabel('Periode aktivitas tim').selectOption('7')
  await expect(slider).toHaveAttribute('max', '6')
  const input = page.getByRole('searchbox', { name: 'Cari tindakan' })
  await input.fill('Budi')
  await expect(page.locator('.action-line')).toHaveCount(1)
  await expect(page.locator('.action-line')).toContainText('Backend API')
  await input.fill('TidakTerdaftar')
  await expect(page.getByText('Tidak ada hasil')).toBeVisible()
  await input.fill('')
  await expect(page.locator('.action-line')).toHaveCount(3)
})

test('Tampilan disinkronkan hanya antartab milik akun dan ruang yang sama', async ({
  page,
  context,
}) => {
  const other = await context.newPage()
  for (const tab of [page, other]) {
    await tab.emulateMedia({ colorScheme: 'light' })
    await tab.goto('/#/demo')
    await tab.getByRole('radio', { name: 'Pengelola proyek' }).check()
    await tab.locator('.login-cta').click()
    await expect(tab.locator('.desk-bar .profile-name')).toContainText('Andi')
  }
  const account = page.locator('.desk-bar .profile-name')
  const change = page.locator('.desk-bar').getByRole('button', { name: /Ubah tema/ })
  const panel = page.getByRole('dialog')
  const root = page.locator('html')
  const mirror = other.locator('html')
  await change.click()
  await panel.getByText('Tinted', { exact: true }).click()
  await panel.getByText('Keterbacaan dan jarak').click()
  await panel.getByLabel('Ukuran teks').selectOption('large')
  await panel.getByText('Menu samping', { exact: true }).click()
  await panel.getByRole('radio', { name: 'Kanan', exact: true }).check()
  await page.keyboard.press('Escape')
  await expect(mirror).toHaveAttribute('data-theme', 'tinted')
  await expect(mirror).toHaveAttribute('data-sidebar', 'right')
  await expect(mirror).toHaveAttribute('data-text', 'large')

  await account.click()
  await panel.getByRole('button', { name: /^Eka/ }).click()
  await expect(account).toContainText('Eka')
  await expect(root).toHaveAttribute('data-theme', 'clear')
  await expect(root).toHaveAttribute('data-text', 'regular')
  await expect(root).toHaveAttribute('data-sidebar', 'left')
  await change.click()
  await panel.getByText('Keterbacaan dan jarak').click()
  await panel.getByLabel('Ukuran teks').selectOption('small')
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(root).toHaveAttribute('data-text', 'small')
  await expect(mirror).toHaveAttribute('data-text', 'large')

  await account.click()
  await panel.getByRole('button', { name: /^Andi/ }).click()
  await expect(root).toHaveAttribute('data-theme', 'tinted')
  await expect(root).toHaveAttribute('data-text', 'large')
  await expect(root).toHaveAttribute('data-sidebar', 'right')
  await account.click()
  await panel.getByRole('button', { name: 'Keluar' }).click()
  await expect(root).toHaveAttribute('data-theme', 'clear')
  await expect(root).toHaveAttribute('data-text', 'regular')
  await expect(root).toHaveAttribute('data-sidebar', 'left')
  await expect(mirror).toHaveAttribute('data-theme', 'tinted')
  await other.close()
})

test('Pratinjau bukti mengikuti tampilan dan tetap terpisah dari pengaturan akun', async ({ page }) => {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await page
    .locator('.desk-bar')
    .getByRole('button', { name: /Ubah tema/ })
    .click()
  const panel = page.getByRole('dialog')
  await panel.getByText('Tinted', { exact: true }).click()
  await panel.getByText('Keterbacaan dan jarak').click()
  await panel.getByLabel('Jenis huruf').selectOption('serif')
  await panel.getByLabel('Ukuran teks').selectOption('large')
  await panel.getByLabel('Kurangi transparansi').check()
  await page.keyboard.press('Escape')
  await page.goto('/#/app/evidence/plan')
  const link = page.locator('.wk-proof a.wk-file').first()
  await expect(link).toHaveAttribute('href', /\/bukti\/plan\.html#mode=tinted/)
  const preview = await Promise.all([page.waitForEvent('popup'), link.click()]).then(([tab]) => tab)
  await preview.setViewportSize({ width: 320, height: 640 })
  const root = preview.locator('html')
  await expect(root).toHaveAttribute('data-theme', 'tinted')
  await expect(root).toHaveAttribute('data-size', 'large')
  await expect(root).toHaveAttribute('data-face', 'serif')
  await expect(root).toHaveAttribute('data-glass', 'solid')
  expect(preview.url()).not.toMatch(/andi|teamour\.mode|local\/lab/)
  expect(await preview.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await preview.locator('#mode').click()
  await expect(root).toHaveAttribute('data-theme', 'clear')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'tinted')
  await preview.close()
})
