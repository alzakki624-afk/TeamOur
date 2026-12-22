import { test, expect } from '@playwright/test'

test('Tiga pintasan dan pencarian terpisah muat di ponsel, Lainnya tetap di atas', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await expect(page.locator('.home')).toBeVisible()
  const dock = page.getByRole('navigation', { name: 'Menu ponsel' })
  const more = page.locator('.mobile-header').getByRole('button', { name: 'Lainnya' })
  const find = dock.getByRole('button', { name: 'Cari di ruang kerja' })
  for (const [width, height] of [
    [320, 640],
    [360, 740],
    [390, 844],
    [430, 932],
    [568, 320],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(more).toBeInViewport()
    await expect(dock.locator('button')).toHaveCount(4)
    await expect(dock.locator('.mobile-links button')).toHaveCount(3)
    const rail = await dock.locator('.mobile-links').boundingBox()
    const search = await find.boundingBox()
    expect(search!.x - (rail!.x + rail!.width)).toBeGreaterThanOrEqual(8)
    expect(search!.height).toEqual(search!.width)
    const touch = await dock.locator('button').evaluateAll((items) =>
      items.map((el) => {
        const { height, width, x, y } = el.getBoundingClientRect()
        return (
          height >= 44 &&
          width >= 44 &&
          el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
        )
      }),
    )
    expect(touch).toEqual([true, true, true, true])
  }
  await find.click()
  await expect(page.locator('dialog[open] input[type=search]').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(find).toBeFocused()
  await more.click()
  const menu = page.getByRole('dialog', { name: 'Menu', exact: true })
  await menu.getByRole('button', { name: 'Profil saya' }).click()
  await expect(page.locator('#cm-settings-profile')).toBeFocused()
  await expect(page.getByRole('button', { name: 'Edit profil' })).toBeVisible()
})

test('Tombol navigasi mempertahankan ukuran saat hover dan membedakan pilihan aktif', async ({
  page,
}) => {
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  const nav = page.locator('.app-sidebar .nav-list')
  const projects = nav.getByRole('button', { name: 'Proyek', exact: true })
  await expect(projects).toBeVisible()
  await page.mouse.move(0, 0)
  const state = () =>
    projects.evaluate((el) => {
      const s = getComputedStyle(el)
      return [s.backgroundColor, s.boxShadow, s.color]
    })
  const normal = await state()
  const start = await projects.boundingBox()
  await projects.hover()
  expect(await state()).not.toEqual(normal)
  expect(await projects.boundingBox()).toEqual(start)
  await projects.click()
  await expect(projects).toHaveAttribute('aria-current', 'page')
  await expect(nav.locator('[aria-current=page]')).toHaveCount(1)
  await page.mouse.move(0, 0)
  expect(await state()).not.toEqual(normal)
  await expect(page.locator('.wk-project-grid')).toBeVisible()
})
