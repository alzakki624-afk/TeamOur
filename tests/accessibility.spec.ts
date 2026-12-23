import { enterWorkspace } from './workspaceAccount'
import { test, expect } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'

test.use({ trace: 'off' })

for (const colorScheme of ['light', 'dark'] as const) {
  test('Kontras dan label di sebelas halaman - ' + colorScheme, async ({ page }) => {
    test.setTimeout(150000)
    await page.emulateMedia({ colorScheme })
    await page.goto('/#/login')
    await expect(page.getByRole('button', { name: 'Daftar' })).toBeVisible()
    for (const screen of [
      'login',
      'daftar',
      'dashboard',
      'projects',
      'workspace',
      'intelligence',
      'risks',
      'evidence',
      'profile',
      'settings',
      'reports',
    ]) {
      if (screen === 'dashboard') {
        await enterWorkspace(page)
        await expect(page.locator('.home')).toBeVisible()
      } else if (screen === 'daftar') {
        await page.goto('/#/' + screen)
        await expect(page.getByRole('main').locator('h1').first()).toBeVisible()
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
