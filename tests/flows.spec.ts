import { enterWorkspace } from './workspaceAccount'
import { expect, test, type Locator, type Page } from '@playwright/test'

const project = 'Pameran Kampus'
const design = 'Susun denah'
const followUp = 'Cetak denah'
const revision = 'Tandai pintu masuk di sisi utara.'
const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true })

async function addTask(page: Page, title: string, dependency?: string) {
  await button(page, 'Buat tugas').click()
  const form = page.getByRole('dialog', { name: 'Buat tugas' })
  await form.getByLabel('Judul tugas').fill(title)
  await form.getByLabel('Penanggung jawab').selectOption({ label: 'Citra' })
  await form.getByLabel('Peninjau').selectOption({ label: 'Andi' })
  if (dependency) await form.getByRole('checkbox', { name: new RegExp(dependency) }).check()
  const confirm = form.getByRole('checkbox', { name: /Saya sudah memeriksa/ })
  if (await confirm.isVisible()) await confirm.check()
  await button(form, 'Buat tugas').click()
  await expect(form).toHaveCount(0)
}

for (const mobile of [false, true]) {
  test.describe(mobile ? 'Ponsel' : 'Desktop', () => {
    test.use({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      hasTouch: mobile,
      isMobile: mobile,
      colorScheme: mobile ? 'dark' : 'light',
      reducedMotion: 'reduce',
    })

    test('Penugasan, hambatan, revisi, dan verifikasi dua peran', async ({ page }) => {
      test.setTimeout(90_000)
      const main = page.getByRole('main')
      const panel = page.getByRole('dialog')
      const nav = page.getByRole('navigation', { name: mobile ? 'Menu ponsel' : 'Navigasi utama' })
      const card = (title: string) =>
        main.getByRole('article').filter({ has: page.getByText(title, { exact: true }) })
      const greeting = (name: string) => page.getByRole('heading', { name: 'Halo, ' + name })

      async function switchTo(name: string) {
        if (mobile) await button(page.locator('.mobile-header'), 'Lainnya').click()
        await page.locator('button.profile-name:visible').click()
        await panel.getByRole('button', { name: new RegExp('^' + name) }).click()
        await expect(greeting(name)).toBeVisible()
      }

      async function submit(round: number) {
        await switchTo('Citra')
        await button(nav, 'Tugas saya').click()
        await main.getByLabel('Filter proyek').selectOption({ label: project })
        if (round === 2) await expect(card(design)).toContainText(revision)
        await button(card(design), round === 1 ? 'Kirim bukti' : 'Kirim ulang bukti').click()
        await expect(panel.locator('.proof-check')).toContainText('0 dari 2 lengkap')
        await panel.getByLabel('Tautan bukti').fill('https://example.org/denah/' + round)
        await panel.getByLabel('Deskripsi').fill('Denah versi ' + round)
        await expect(panel.locator('.proof-check')).toContainText('Siap dikirim')
        await button(panel, 'Kirim bukti').click()
        await expect(card(design)).toContainText('Ditinjau')
        await expect(card(followUp)).toContainText('Menunggu ' + design)
        await switchTo('Andi')
        if (mobile) await button(page.locator('.mobile-header'), 'Lainnya').click()
        await page
          .getByRole('navigation', { name: 'Navigasi utama' })
          .getByRole('button', { name: /^Bukti/ })
          .click()
        await main.getByLabel('Pilih proyek').selectOption({ label: project })
        await expect(main.getByText('Denah versi ' + round)).toBeVisible()
      }

      await enterWorkspace(page)
      await expect(greeting('Andi')).toBeVisible()
      await button(nav, 'Proyek').click()
      await button(main, 'Buat proyek').click()
      await panel.getByLabel('Nama proyek').fill(project)
      await panel.getByLabel('Status proyek').selectOption({ label: 'Aktif' })
      await button(panel, 'Pilih semua anggota').click()
      await button(panel, 'Simpan proyek').click()
      await expect(main.getByRole('heading', { name: project })).toBeVisible()
      await button(main, 'Papan').click()
      await addTask(page, design)
      await addTask(page, followUp, design)
      await expect(card(followUp)).toContainText('Menunggu ' + design)

      await card(design).getByText(design, { exact: true }).click()
      await button(panel, 'Laporkan hambatan').click()
      await panel.getByLabel('Apa hambatannya?').fill('Ukuran aula belum tersedia.')
      await button(panel, 'Simpan hambatan').click()
      if (mobile) await main.getByRole('button', { name: /^Terhambat/ }).click()
      await expect(card(design)).toContainText('Ukuran aula belum tersedia.')
      await card(design).getByText(design, { exact: true }).click()
      await button(panel, 'Selesaikan hambatan').click()
      await expect(panel.getByText('Dikerjakan', { exact: true })).toBeVisible()
      await button(panel, 'Tutup panel').click()

      await submit(1)
      await button(main, 'Minta revisi').click()
      await button(main, 'Kirim revisi').click()
      await expect(main.getByRole('alert')).toContainText('Tulis alasan revisi')
      await main.getByLabel('Alasan revisi').fill(revision)
      await button(main, 'Kirim revisi').click()
      await expect(main.getByText(revision)).toBeVisible()

      await submit(2)
      await button(main, 'Setujui bukti').click()
      const preview = main.locator('.decision-preview')
      await expect(preview).toContainText('50%')
      await expect(preview).toContainText(followUp)
      await expect(preview).toContainText('Siap hari ini')
      await button(main, 'Batal').click()
      await expect(preview).toHaveCount(0)
      await button(main, 'Setujui bukti').click()
      await button(main, 'Konfirmasi persetujuan').click()
      const approved = main.getByRole('button', { name: /^Diterima/ })
      await expect(approved).toHaveAttribute('aria-pressed', 'true')
      await page.reload()
      await expect(approved).toHaveAttribute('aria-pressed', 'true')
      const history = main.locator('section').filter({
        has: page.getByRole('heading', { name: 'Bandingkan versi' }),
      })
      await expect(history.getByText(revision, { exact: true })).toBeVisible()
      const diff = main.locator('.wk-changes')
      await expect(diff.getByText(revision, { exact: true })).toBeHidden()
      await diff.locator('summary').click()
      await expect(diff.getByText(revision, { exact: true })).toBeVisible()
      await switchTo('Citra')
      await button(nav, 'Tugas saya').click()
      await expect(card(design)).toContainText('Terverifikasi')
      await expect(button(card(followUp), 'Mulai tugas')).toBeEnabled()
    })
  })
}
