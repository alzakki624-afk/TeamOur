import { expect, test, type Locator } from '@playwright/test'
import { enterWorkspace } from './workspaceAccount'

async function aligned(controls: Locator, expected: number) {
  await expect(controls).toHaveCount(expected)
  const boxes = await controls.evaluateAll((items) =>
    items.map((item) => {
      const { top, bottom } = item.getBoundingClientRect()
      return [top, bottom]
    }),
  )
  for (const [top, bottom] of boxes) {
    expect.soft(Math.abs(top - boxes[0][0]), controls.toString()).toBeLessThan(1)
    expect.soft(Math.abs(bottom - boxes[0][1]), controls.toString()).toBeLessThan(1)
    expect.soft(bottom).toBeGreaterThan(top)
  }
}

test('Filter, pencarian dan kelompok tombol berbagi tepi atas dan bawah pada baris yang sama', async ({
  page,
}) => {
  await enterWorkspace(page)
  await page.goto('./#/app/team')
  await expect(page.locator('.cm-team-tools')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const tools = page.locator('.cm-roster-tools')
  await aligned(page.locator('.cm-team-tools > *'), 2)
  const search = '.search-control input, .cm-team-search > .btn'
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 840 })
    await aligned(tools.locator(width === 320 ? search : search + ', .tabs'), width === 320 ? 2 : 3)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await tools.getByRole('button', { name: 'Filter' }).click()
  await aligned(tools.locator(search + ', select, .tabs'), 4)
  await page.goto('./#/app/evidence')
  await aligned(page.locator('.wk-proof-controls > *'), 3)
  await page.goto('./#/app/activity')
  await aligned(page.locator('.cm-history-filters :is(.cm-kinds, input, .btn)'), 3)
  await page.setViewportSize({ width: 320, height: 640 })
  await aligned(page.locator('.cm-history-filters :is(select, .btn)'), 2)
})
