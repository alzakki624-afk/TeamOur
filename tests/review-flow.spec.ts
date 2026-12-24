import { enterWorkspace } from './workspaceAccount'
import { expect, test } from '@playwright/test'
import type { Task, Evidence } from '../src/model'

test('Pengelola membuka versi bukti yang tepat dari Waktu tinjauan', async ({ page }) => {
  await enterWorkspace(page)
  await expect(page.locator('.home')).toBeVisible()

  await page.locator('.app-sidebar').getByRole('button', { name: 'Laporan', exact: true }).click()
  await page.getByRole('button', { name: /Waktu tinjauan/ }).click()
  const panel = page.getByRole('dialog', { name: 'Waktu tinjauan' })
  await expect(panel).toContainText('Median 2 jam')
  const submission = panel.getByRole('button', { name: /Test Plan.*Buka bukti/ })
  await expect(submission).toContainText('Giliran Anda')
  await submission.click()

  await expect(page).toHaveURL(/\/evidence\/plan~ev-plan$/)
  await expect(panel).toHaveCount(0)
  const proof = page.locator('.wk-proof a.wk-file').first()
  await expect(proof).toHaveAttribute('href', /\/bukti\/plan\.html/)
})

test('Tinjauan gabungan membuka versi yang dipilih dan menjelaskan prasyarat lain', async ({ page }) => {
  await enterWorkspace(page)
  await page.evaluate(() => {
    const key = 'teamour.personal.' + sessionStorage.getItem('teamour.localAccount')
    const data = JSON.parse(localStorage.getItem(key)!)
    const space: { tasks: Task[]; evidence: Evidence[] } = data.spaces[0]
    const plan = space.tasks.find((t) => t.id === 'plan')!
    const file = space.evidence.find((e) => e.taskId === 'plan')!
    space.tasks.push(
      { ...plan, id: 'cost', title: 'Periksa anggaran' },
      {
        ...plan,
        id: 'printing',
        title: 'Cetak denah',
        status: 'Belum mulai',
        progress: 0,
        deps: ['plan', 'cost'],
      },
    )
    space.evidence.push({
      ...file,
      id: 'ev-cost',
      taskId: 'cost',
      url: 'https://example.org/anggaran',
      description: 'Usulan biaya cetak',
    })
    localStorage.setItem(key, JSON.stringify(data))
  })
  await page.reload()
  await expect(page.locator('.home')).toBeVisible()
  await page.locator('.app-sidebar').getByRole('button', { name: 'Laporan', exact: true }).click()
  await page.getByRole('button', { name: /Waktu tinjauan/ }).click()
  const panel = page.getByRole('dialog', { name: 'Waktu tinjauan' })
  await panel.getByText('Menunggu beberapa keputusan (1)').click()
  const group = panel.locator('section').filter({ hasText: 'Cetak denah' })
  await expect(group.getByRole('button')).toHaveCount(2)
  await group.getByRole('button', { name: /Periksa anggaran/ }).click()
  await expect(page).toHaveURL(/\/evidence\/cost~ev-cost$/)
  await page.getByRole('button', { name: 'Setujui bukti' }).click()
  await expect(page.locator('.decision-preview')).toContainText('Menunggu 1 syarat lagi')
})
