import { expect, test } from '@playwright/test'

test('Skala desktop mengubah seluruh bingkai dan membiarkan dialog tetap di layar', async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 725 })
  await page.goto('/#/demo')
  await page.getByRole('radio', { name: 'Pengelola proyek' }).check()
  await page.locator('.login-cta').click()
  await page.locator('.home').waitFor()
  const sidebar = page.locator('.app-sidebar')
  const bar = page.locator('.desk-bar')
  const island = bar.locator('.island')
  const settings = bar.getByRole('button', { name: /Ubah tema/ })
  const main = page.locator('.app-main')
  for (const scale of [0.8, 0.9, 1]) {
    const side = (await sidebar.boundingBox())!
    const area = (await main.boundingBox())!
    expect(Math.abs(side.width - 240 * scale)).toBeLessThan(1)
    expect(Math.abs((await island.boundingBox())!.width - 400 * scale)).toBeLessThan(1)
    expect(Math.abs((await bar.boundingBox())!.height - 62 * scale)).toBeLessThan(2)
    expect(Math.abs(area.height - side.height) + Math.abs(area.y - side.y)).toBeLessThan(1)
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(725)
    await settings.click()
    const panel = page.getByRole('dialog')
    const box = (await panel.boundingBox())!
    expect(Math.abs(box.y) + Math.abs(box.height - 725)).toBeLessThan(2)
    expect(Math.abs(box.width - 560 * scale)).toBeLessThan(2)
    const size = panel.getByLabel('Ukuran teks')
    if (!(await size.isVisible())) await panel.getByText('Keterbacaan dan jarak').click()
    await size.selectOption(scale === 0.8 ? 'small' : scale === 0.9 ? 'medium' : 'regular')
    await page.keyboard.press('Escape')
  }
})
