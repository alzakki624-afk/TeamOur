import { test, expect, type Page } from '@playwright/test'
import { seed } from '../src/testSupport/fixture'

async function workspace(page: Page, userId = 'eka', verified = true) {
  const space = seed()
  const session = {
    userId,
    pending: [] as string[],
    personalRevision: '',
    invites: {} as Record<string, number>,
    invitationLog: {} as Record<string, object>,
    accountInfo: {
      verifiedAt: verified ? Date.now() : undefined,
      mailEnabled: true,
      multiWorkspace: true,
    },
    data: { revision: 'v1', spaces: [space] },
  }
  const issued: { id: string; email: string; existing: boolean; deliver: boolean; cancel: boolean }[] =
    []
  await page.addInitScript(() => {
    window.__TEAMOUR_CLOUD__ = true
    window.__TEAMOUR_SHARED__ = true
  })
  await page.route('**/api/**', (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const reply = (json: unknown) => route.fulfill({ json })
    if (path === '/api/config')
      return reply({ ready: true, registration: 'public', multiWorkspace: true, mail: true })
    if (path === '/api/session') return reply(session)
    if (path === '/api/personal-plan') return reply({ revision: '', enabled: false, ids: [] })
    if (path === '/api/workspace') {
      const next = request.postDataJSON().space as typeof space
      const added = next.users.find((u) => !space.users.some((other) => other.id === u.id))!
      added.pending = true
      session.pending.push(added.id)
      session.data = { revision: 'v2', spaces: [next] }
      return reply(session)
    }
    if (path === '/api/invite') {
      const payload = request.postDataJSON()
      issued.push(payload)
      session.data.revision = 'invite-' + issued.length
      const issuedAt = Date.now()
      if (payload.cancel) {
        delete session.invites[payload.id]
        session.invitationLog[payload.id] = { revokedAt: issuedAt, existing: issued[0].existing }
        return reply(null)
      }
      const status = {
        issuedAt,
        until: issuedAt + 86400000,
        existing: payload.existing,
        delivery: payload.deliver ? 'accepted' : undefined,
      }
      session.invites[payload.id] = status.until
      session.invitationLog[payload.id] = status
      return reply({ url: 'https://example.org/#invite=' + 'a'.repeat(43), status })
    }
    return route.fulfill({ status: 404, json: { error: 'Rute uji tidak tersedia.' } })
  })
  await page.goto('/#/app/workspace')
  await expect(page.getByRole('heading', { name: 'Ruang kerja', exact: true })).toBeVisible()
  return { session, issued }
}

for (const existing of [true, false]) {
  test(
    existing
      ? 'Pemilik mengundang pengguna terdaftar lewat email'
      : 'Pemilik mendaftarkan anggota baru lewat tautan pribadi',
    async ({ page }) => {
      if (!existing) await page.setViewportSize({ width: 320, height: 720 })
      const { session, issued } = await workspace(page, 'eka', existing)
      await page.getByRole('button', { name: 'Tambah anggota', exact: true }).click()
      const editor = page.getByRole('dialog', { name: 'Tambah anggota' })
      await expect(editor.getByLabel('Nama anggota')).toHaveCount(0)
      if (!existing) {
        await editor.getByRole('radio', { name: /Daftarkan anggota baru/ }).check()
        await editor.getByLabel('Nama anggota').fill('Sari Putri')
      }
      const email = 'sari@example.org'
      await editor.getByLabel('Email', { exact: true }).fill(email)
      await editor.getByRole('button', { name: 'Lanjut ke undangan' }).click()
      const send = page.getByRole('dialog', { name: 'Undangan akun' })
      await expect(send).toContainText(email)
      await expect(send.locator('input[type=password]')).toHaveCount(0)
      expect(session.pending).toHaveLength(1)
      expect(issued).toHaveLength(0)
      const mail = send.getByRole('button', { name: 'Kirim undangan lewat email' })
      if (existing) await mail.click()
      else {
        await expect(mail).toHaveCount(0)
        await expect(send).toContainText('Verifikasi email Anda')
        await send.getByRole('button', { name: 'Buat tautan', exact: true }).click()
      }
      const invitation = page.getByRole('dialog', { name: 'Undangan pribadi' })
      await expect(invitation.getByLabel('Tautan undangan')).toHaveValue(/#invite=/)
      expect(issued).toEqual([
        { id: session.pending[0], email, existing, deliver: existing, cancel: false },
      ])
      if (!existing) await expect(invitation).toContainText('Sari Putri')
      expect(await invitation.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      await invitation.getByRole('button', { name: 'Selesai', exact: true }).click()
      await page.getByRole('button', { name: /^Kelola undangan untuk/ }).click()
      await send.getByRole('button', { name: 'Cabut tautan' }).click()
      await expect(send).toContainText('Tautan telah dicabut')
      expect(issued[1]).toMatchObject({ cancel: true, deliver: false })
    },
  )
}

test('Anggota biasa tidak bisa membuka formulir penambahan anggota', async ({ page }) => {
  const { issued } = await workspace(page, 'citra')
  await expect(page.getByRole('button', { name: 'Tambah anggota', exact: true })).toHaveCount(0)
  await page.goto('/#/app/workspace/~invite')
  await expect(page.getByRole('dialog')).toContainText('Hanya pemilik')
  expect(issued).toHaveLength(0)
})
