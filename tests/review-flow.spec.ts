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
  await panel.getByText('Simulasi giliran').click()
  await panel.getByRole('button', { name: 'Maks. 1 bukti 0 siap' }).click()
  await expect(panel.locator('.sim-result')).toContainText('Perlu sedikitnya 2 persetujuan')
  await panel.getByRole('button', { name: 'Maks. 2 bukti 1 siap' }).click()
  await expect(panel.locator('.sim-result')).toContainText('1 tugas siap dari 2 persetujuan')
  await panel.getByRole('button', { name: 'Uji revisi Periksa anggaran' }).click()
  await expect(panel.locator('.sim-result')).toContainText('tidak ada tugas tambahan')
  await panel.getByRole('button', { name: 'Sertakan kembali' }).click()
  await expect(panel.locator('.sim-result')).toContainText('1 tugas siap dari 2 persetujuan')
  await panel.getByText('Simulasi giliran').click()
  await panel.getByText('Menunggu beberapa keputusan (1)').click()
  const group = panel.locator('section').filter({ hasText: 'Cetak denah' })
  await expect(group.getByRole('button')).toHaveCount(2)
  await group.getByRole('button', { name: /Periksa anggaran/ }).click()
  await expect(page).toHaveURL(/\/evidence\/cost~ev-cost$/)
  await page.getByRole('button', { name: 'Setujui bukti' }).click()
  await expect(page.locator('.decision-preview')).toContainText('Menunggu 1 syarat lagi')
})

for (const width of [375, 1440]) {
  test(
    'Dari simulasi ke pemeriksaan revisi tanpa mengubah kiriman pada ' + width + ' px',
    async ({ page }) => {
      await page.setViewportSize({ width, height: width > 800 ? 900 : 812 })
      await enterWorkspace(page)
      await page.evaluate(() => {
        const key = 'teamour.personal.' + sessionStorage.getItem('teamour.localAccount')
        const data = JSON.parse(localStorage.getItem(key)!)
        const space: { tasks: Task[]; evidence: Evidence[] } = data.spaces[0]
        const task = space.tasks.find((t) => t.id === 'plan')!
        const file = space.evidence.find((e) => e.taskId === 'plan')!
        const next = { ...task, status: 'Belum mulai' as const, progress: 0 }
        space.tasks.push(
          { ...task, id: 'budget', title: 'Anggaran' },
          { ...next, id: 'contract', title: 'Kirim kontrak', deps: ['plan'], due: task.start },
          { ...next, id: 'print', title: 'Cetak denah', deps: ['budget'] },
          { ...next, id: 'order', title: 'Pesan kertas', deps: ['budget'] },
        )
        space.evidence.push(
          { ...file, id: 'budget-file', taskId: 'budget', url: 'https://example.org/anggaran' },
          {
            ...file,
            id: 'v1',
            status: 'Perlu revisi',
            reviewer: task.reviewer,
            at: file.at - 7200000,
            reviewedAt: file.at - 3600000,
            note: 'Cek ulang koordinat',
            description: 'Naskah awal',
          },
        )
        localStorage.setItem(key, JSON.stringify(data))
        history.replaceState(null, '', '#/app/reports')
      })
      await page.reload()
      await expect(page.locator('.ins-report')).toBeVisible()
      await page.getByRole('button', { name: /Waktu tinjauan/ }).click()
      const panel = page.getByRole('dialog', { name: 'Waktu tinjauan' })
      await panel.getByText('Simulasi giliran').click()
      await panel.getByRole('button', { name: /Maks. 1 bukti/ }).click()
      const sim = panel.locator('.review-sim')
      await expect(sim).toContainText('Kirim kontrak')
      await sim.getByRole('button', { name: 'Jumlah tugas' }).click()
      await expect(sim).toContainText('Pesan kertas')
      await expect(sim).not.toContainText('Kirim kontrak')
      await sim.getByRole('button', { name: 'Uji revisi Anggaran' }).click()
      await expect(sim.getByRole('status')).toBeFocused()
      await expect(sim).toContainText('Kirim kontrak')
      expect(await sim.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      await sim.getByRole('button', { name: /Test Plan.*Buka versi ini/ }).click()
      await expect(page).toHaveURL(/plan~ev-plan$/)
      await page.getByText(/Perubahan sejak versi 1/).click()
      const changes = page.locator('.wk-changes')
      await expect(changes).toContainText('Cek ulang koordinat')
      await expect(changes).toContainText('Deskripsi diperbarui')
      await expect(changes).toContainText('Tautan sama')
      await expect(page.getByRole('button', { name: 'Setujui bukti' })).toBeVisible()
      expect(await changes.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    },
  )
}
