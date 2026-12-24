import { expect, test, type Page } from '@playwright/test'
import { seed } from '../src/testSupport/fixture'

const first = { id: '10000000-0000-4000-8000-000000000001', name: 'Tim Barat' }
const second = { id: '10000000-0000-4000-8000-000000000002', name: 'Tim Timur' }
const incoming = { id: '10000000-0000-4000-8000-000000000003', name: 'Forum Mitra' }
const reference = '20000000-0000-4000-8000-000000000001'
const email = 'anggota@example.org'

async function directory(page: Page, verified = true, fromWorkspace = false) {
  const changes: { route: string; body: unknown }[] = []
  const available = verified ? [first, second] : [first]
  let current = first
  const userId = () =>
    current === first ? 'citra' : current === second ? 'budi' : current === incoming ? 'deni' : 'eka'
  const snapshot = () => {
    const space = Object.assign(seed(), current)
    Object.assign(
      space.users.find((user) => user.id === userId())!,
      { email, name: 'Nina' },
    )
    return {
      userId: userId(),
      pending: [],
      accountInfo: {
        mailEnabled: true,
        verifiedAt: verified ? Date.now() : undefined,
        multiWorkspace: true,
      },
      data: { revision: 'rev-' + current.id, spaces: [space] },
    }
  }
  await page.addInitScript(() => {
    window.__TEAMOUR_CLOUD__ = true
    window.__TEAMOUR_SHARED__ = true
  })
  await page.route('**/api/**', (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.slice('/api/'.length)
    if (path === 'config')
      return route.fulfill({
        json: { ready: true, registration: 'public', mail: true, multiWorkspace: true },
      })
    if (path === 'session') return route.fulfill({ json: snapshot() })
    if (path === 'memberships')
      return route.fulfill({
        json: {
          verified,
          canCreate: true,
          spaces: available.map((space) => ({
            ...space,
            role: 'Member',
            type: 'Umum',
            current: space === current,
            primary: space === first,
          })),
          invitations:
            verified && !available.includes(incoming)
              ? [
                  {
                    ...incoming,
                    type: 'Umum',
                    owner: 'Rini',
                    role: 'Member',
                    reference,
                    until: Date.now() + 3600000,
                  },
                ]
              : [],
        },
      })
    if (request.method() === 'POST' && ['join', 'switch-space', 'create-space'].includes(path)) {
      const body = request.postDataJSON()
      changes.push({ route: path, body })
      if (path === 'switch-space') current = available.find((space) => space.id === body.id)!
      else {
        current =
          path === 'join'
            ? incoming
            : { id: '10000000-0000-4000-8000-000000000004', name: body.workspace }
        available.push(current)
      }
      return route.fulfill({ json: snapshot() })
    }
    return route.fulfill({ status: 404, json: { error: 'Rute tidak tersedia' } })
  })
  if (fromWorkspace) {
    await page.goto('/#/app/workspace')
    await page.getByRole('button', { name: 'Ruang & undangan' }).click()
  } else {
    await page.goto('/#/app/dashboard')
    await page.locator('.desk-bar .profile-name').click()
    await page
      .getByRole('dialog', { name: 'Akun saya' })
      .getByRole('button', { name: 'Ruang & undangan' })
      .click()
  }
  const panel = page.getByRole('dialog', { name: 'Ruang & undangan' })
  await expect(panel.getByRole('button', { name: /Tim Barat/ })).toBeDisabled()
  return { panel, changes }
}

test('Anggota berpindah ke ruang lain tanpa keluar', async ({ page }) => {
  const { panel, changes } = await directory(page)
  await panel.getByRole('button', { name: /Tim Timur/ }).click()
  await expect(panel).toBeHidden()
  await expect(page.locator('.workspace-select:visible')).toContainText(second.name)
  expect(changes).toEqual([{ route: 'switch-space', body: { id: second.id, userId: 'citra' } }])
})

test('Panel undangan dapat digunakan dari Ruang kerja di ponsel kecil', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const { panel, changes } = await directory(page, true, true)
  const bounds = await panel.boundingBox()
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320)
  expect(bounds!.y).toBeGreaterThanOrEqual(0)
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(568)
  expect(
    await panel.locator('.sheet-body').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1)
  await panel.getByRole('button', { name: 'Gabung lewat tautan' }).click()
  await panel.getByLabel('Tautan atau kode undangan').fill('pendek')
  await panel.getByRole('textbox').press('Enter')
  await expect(panel.getByRole('alert')).toContainText('Gunakan tautan TeamOur')
  await panel.getByRole('button', { name: 'Kembali ke daftar ruang' }).click()
  expect(changes).toEqual([])
  await panel.getByRole('button', { name: 'Terima undangan' }).click()
  await expect(panel).toBeHidden()
  expect(changes[0].route).toBe('join')
})

test('Undangan masuk menampilkan pengirim dan menunggu persetujuan anggota', async ({ page }) => {
  const { panel, changes } = await directory(page)
  const invite = panel.getByRole('article').filter({ hasText: incoming.name })
  await expect(invite).toContainText('Rini mengundang Anda sebagai Anggota')
  expect(changes).toEqual([])
  await invite.getByRole('button', { name: 'Terima undangan' }).click()
  await expect(panel).toBeHidden()
  await expect(page.locator('.workspace-select:visible')).toContainText(incoming.name)
  expect(changes).toEqual([{ route: 'join', body: { id: incoming.id, reference, userId: 'citra' } }])
})

test('Anggota dapat membuat ruang tambahan dan wajib mengisi nama', async ({ page }) => {
  const { panel, changes } = await directory(page)
  await panel.getByRole('button', { name: 'Buat ruang kerja' }).click()
  const name = panel.getByLabel('Nama ruang kerja')
  const create = panel.getByRole('button', { name: 'Buat dan buka ruang' })
  await name.fill('    ')
  await create.click()
  await expect(panel.getByRole('alert')).toContainText('Isi nama ruang kerja')
  expect(changes).toEqual([])
  await name.fill('  Ruang Acara  ')
  await create.click()
  await expect(panel).toBeHidden()
  await expect(page.locator('.workspace-select:visible')).toContainText('Ruang Acara')
  expect(changes).toEqual([
    { route: 'create-space', body: { workspace: 'Ruang Acara', type: 'Umum', userId: 'citra' } },
  ])
})

test('Anggota yang belum memverifikasi email diarahkan ke profil', async ({ page }) => {
  const { panel, changes } = await directory(page, false)
  await expect(panel.getByRole('heading', { name: 'Verifikasi email Anda' })).toBeVisible()
  await expect(panel).toContainText(email)
  await expect(
    panel.getByRole('button', { name: /Buat ruang kerja|Gabung lewat tautan|Terima undangan/ }),
  ).toHaveCount(0)
  await panel.getByRole('button', { name: 'Buka profil' }).click()
  await expect(page).toHaveURL(/#\/app\/profile$/)
  expect(changes).toEqual([])
})
