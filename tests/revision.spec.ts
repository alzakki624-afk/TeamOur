import { enterWorkspace as enter, loginAccount, registerAccount } from './workspaceAccount'
import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('Draf bertahan saat tab lain membaca aktivitas, saat Kembali dan Escape', async ({
  page,
  context,
}) => {
  await enter(page)
  const secondary = await context.newPage()
  await enter(secondary, 'Pemilik')
  const open = page.getByRole('button', { name: 'Buat tugas', exact: true })
  await open.click()
  const field = page.getByLabel('Judul tugas')
  await field.fill('Siapkan pesanan distributor')
  const rev = () =>
    page.evaluate(
      () =>
        JSON.parse(
          localStorage.getItem('teamour.personal.' + sessionStorage.getItem('teamour.localAccount'))!,
        ).revision,
    )
  const previous = await rev()
  await secondary.locator('.brief-nav').getByText('Aktivitas').click()
  await secondary.locator('.feed-event').first().click()
  await expect.poll(rev).not.toBe(previous)
  await page.bringToFront()
  await expect(field).toHaveValue('Siapkan pesanan distributor')
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/app\/dashboard$/)
  for (let i = 0; i < 2; i++) {
    await open.click()
    await expect(field).toHaveValue('Siapkan pesanan distributor')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
})

for (const type of ['Usaha', 'Organisasi']) {
  test(type + ' bisa langsung membuat dan memulihkan ruang kerja', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto('/#/daftar')
    await expect(page.locator('.access-form')).not.toContainText(/\bNIM\b|universitas|kampus/i)
    await registerAccount(page, 'Ari', 'Selaras', type)
    await expect(page).toHaveURL(/app\/workspace$/)
    await page.reload()
    await expect(page.locator('body')).toContainText('Selaras')
    await page.goto('/#/app/settings')
    const saved = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Unduh cadangan' }).click()
    const buffer = await readFile(await (await saved).path())
    expect(JSON.parse(buffer.toString()).space).toMatchObject({ type, name: 'Selaras' })
    await page
      .locator('.upload-backup input')
      .setInputFiles({ name: 'data.json', mimeType: 'application/json', buffer })
    await page.getByRole('button', { name: 'Pulihkan', exact: true }).click()
    await expect(page.locator('body')).toContainText('Selaras (salinan)')
    await page.reload()
    await expect(page.locator('body')).toContainText('Selaras (salinan)')
  })
}

test('Tautan proyek tertutup setelah keluar dan kembali ke papan setelah masuk', async ({ page }) => {
  await enter(page, 'Pemilik')
  await page.locator('.desk-bar .profile-name').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Keluar' }).click()
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
  await page.goto('/#/app/board/aurora')
  await expect(page).toHaveURL(/#\/login$/)
  await loginAccount(page)
  await expect(page).toHaveURL(/app\/board\/aurora$/)
  await page.goto('/#/app/dashboard')
  await page.locator('.brief-nav').getByText('Ringkasan').click()
  await expect(page.locator('.metrics')).toContainText('25%')
})

test('Fokus tab di layar kecil terlihat di antara navigasi atas dan bawah', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await enter(page)
  let tested = 0
  for (let i = 0; i < 28; i++) {
    await page.keyboard.press('Tab')
    const bounds = await page.evaluate(async () => {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      const a = document.activeElement as HTMLElement
      if (!a?.closest('.app-main') || a.classList.contains('app-main')) return null
      const r = a.getBoundingClientRect()
      const top = document.querySelector('.mobile-header')?.getBoundingClientRect().bottom || 0
      const bottom = document.querySelector('.mobile-nav')!.getBoundingClientRect().top
      return {
        control: a.innerText.slice(0, 35) || a.getAttribute('aria-label'),
        clear: r.top >= top - 1 && r.bottom <= bottom + 1,
      }
    })
    if (bounds) {
      tested++
      expect(bounds.clear, JSON.stringify(bounds)).toBe(true)
    }
  }
  expect(tested).toBeGreaterThan(5)
})

test('Isi lama yang tak terbaca bisa diunduh tanpa ditimpa', async ({ page }) => {
  await enter(page, 'Pemilik')
  await page.evaluate(() =>
    localStorage.setItem('teamour.personal.' + sessionStorage.getItem('teamour.localAccount'), '{rusak'),
  )
  await page.reload()
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Unduh data lama' }).click()
  expect(await readFile(await (await saved).path(), 'utf8')).toBe('{rusak')
  await page.getByRole('button', { name: 'Coba lagi' }).click()
  await expect(page.getByRole('heading', { name: 'Data lokal belum bisa dibuka' })).toBeVisible()
})
