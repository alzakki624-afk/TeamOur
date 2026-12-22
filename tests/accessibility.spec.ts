import { test, expect } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'

for (const colorScheme of ['light', 'dark'] as const) {
  test('Kontras dan label di delapan halaman - ' + colorScheme, async ({ page }) => {
    test.setTimeout(150000)
    await page.emulateMedia({ colorScheme })
    await page.goto('/')
    await expect(page.locator('.login-cta')).toBeVisible()
    for (const screen of [
      'login',
      'dashboard',
      'projects',
      'intelligence',
      'risks',
      'evidence',
      'settings',
      'reports',
    ]) {
      if (screen === 'dashboard') {
        await page.getByRole('radio', { name: 'Project Manager' }).check()
        await page.locator('.login-cta').click()
        await expect(page.locator('.home')).toBeVisible()
      } else if (screen !== 'login') {
        await page.goto('/#/app/' + screen)
        await expect(page.getByRole('main').locator('h1').first()).toBeVisible()
      }
      await page.evaluate(() => document.fonts.ready)
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect
        .soft(
          violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })),
          screen,
        )
        .toEqual([])
    }
  })
}
