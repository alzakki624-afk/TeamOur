import { test, expect } from '@playwright/test'
import { enterWorkspace } from './workspaceAccount'
import { business } from '../src/operations/business'
import { organization } from '../src/operations/organization'
import { education } from '../src/operations/education'
import { quality } from '../src/operations/quality'
import { services } from '../src/operations/services'
import { general } from '../src/operations/general'
import type { Field } from '../src/operations/engine'

function examples(fields: Field[], i = 0): string[] {
  return fields.flatMap((f): string[] => {
    switch (f.type) {
      case 'rows':
        return Array.from({ length: f.min }, (_, k) => examples(f.fields, k)).flat()
      case 'date':
        return ['2035-10-15']
      case 'time':
        return [f.key === 'end' ? '17:30' : '08:30']
      case 'number':
      case 'amount':
        return [String(['reducible', 'late'].includes(f.key) ? 0 : f.key === 'minutes' ? 15 : 1)]
      case 'select':
        return [f.options![0]]
      default:
        return [f.key + ' ' + i]
    }
  })
}
for (const [index, group] of [business, organization, education, quality, services, general].entries()) {
  test('Alur operasional mulai dari ' + group[0].name, async ({ page }) => {
    test.setTimeout(150000)
    page.setDefaultTimeout(18000)
    await page.setViewportSize({ width: index % 2 === 0 ? 390 : 1280, height: 800 })
    await enterWorkspace(page, 'Pemilik')
    const open = async () => {
      await page.goto('./#/app/projects')
      await page.getByRole('button', { name: 'Alat kerja', exact: true }).first().click()
    }
    await open()
    const panel = page.getByRole('dialog').locator('.op-panel')
    for (const tool of group) {
      await test.step(tool.name, async () => {
        await panel.locator('.op-tabs').getByRole('button', { name: 'Alat', exact: true }).click()
        await panel.getByRole('searchbox').fill(tool.name)
        await panel.locator('.op-list button').filter({ hasText: tool.name }).first().click()
        await panel.getByLabel('Nama catatan').fill('Uji ' + tool.name)
        const fields = panel.locator('form.op-stack > .op-grid .op-field').locator('input,select')
        const values = examples(tool.fields)
        await expect(fields).toHaveCount(values.length)
        for (const [j, value] of values.entries()) {
          const field = fields.nth(j)
          if (await field.evaluate((el) => el.tagName === 'SELECT'))
            await field.selectOption({ label: value })
          else await field.fill(value)
        }
        await expect(panel.locator('.op-result')).toBeVisible()
        expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
        await panel.getByRole('button', { name: 'Simpan dan lanjutkan' }).click()
        await expect(panel.locator('.op-heading h3')).toHaveText('Uji ' + tool.name)
        await panel.locator('.op-back').click()
      })
    }
    await page.reload()
    await open()
    await panel.getByRole('button', { name: 'Catatan (' + group.length + ')', exact: true }).click()
    for (const tool of group) await expect(panel.locator('.op-list')).toContainText('Uji ' + tool.name)
  })
}
