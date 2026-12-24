import { createHash } from 'node:crypto'
import { requireThat } from './access.mjs'

// A reference identifies an account. It cannot be used as a login credential.
export function siteReference(account) {
  if (!account?.verifiedAt || account.suspendedAt || !account.serviceId || !account.email) return
  return createHash('sha256')
    .update(JSON.stringify(['teamour-site-v1', account.serviceId, account.email.trim().toLowerCase()]))
    .digest('hex')
}

export function siteAccess(env) {
  const pin = env.TEAMOUR_SITE_ADMIN_ID?.trim()
  const enabled = Boolean(pin && /^[0-9a-f]{64}$/.test(pin))
  const check = (account, user) =>
    Boolean(enabled && user && account?.id === user.id && siteReference(account) === pin)
  return Object.assign(check, { enabled })
}

export async function manageSite({
  route,
  store,
  id,
  key,
  method,
  payload,
  hasAccess,
  services,
  canChange,
}) {
  const personal = route === 'site-support' || route === 'site-support/list'
  function authorize(record) {
    const session = record?.runtime.sessions.find(([hash]) => hash === key)?.[1]
    requireThat(session?.until > Date.now(), 'Silakan masuk kembali.', 401)
    const account = record.state.accounts.find((a) => a.id === session.id)
    const user = record.state.space.users.find((u) => u.id === session.id)
    if (personal)
      requireThat(
        hasAccess.enabled && user && siteReference(account),
        'Bantuan situs memerlukan akun aktif terverifikasi.',
      )
    else requireThat(hasAccess(account, user), 'Panel ini khusus admin situs.')
    if (method === 'POST')
      requireThat(payload.userId === user.id, 'Akun berubah. Muat ulang halaman.', 409)
    return account
  }

  const account = authorize(await store.read(id))
  if (route === 'site-maintenance') {
    requireThat(method === 'POST', 'Metode tidak tersedia.', 405)
    requireThat(payload.confirm === 'CADANGKAN', 'Ketik CADANGKAN untuk melanjutkan.', 400)
    requireThat(
      await store.throttle('site-admin/maintenance', 1, 60),
      'Tunggu satu menit sebelum menjalankan pencadangan lagi.',
      429,
    )
    return { saved: await store.siteBackup({ workspaceId: id, authorize }) }
  }
  const actor = siteReference(account)
  const reading = method === 'GET' || route.endsWith('/list')
  requireThat(
    await store.throttle(
      'site-admin/' + (reading ? 'read' : 'write') + '/' + actor,
      reading ? 60 : 8,
      60,
    ),
    'Beri jeda satu menit sebelum mencoba lagi.',
    429,
  )
  if (personal || route === 'site-inbox' || route === 'site-inbox/list') {
    return store.siteSupport({
      accountId: account.serviceId,
      admin: !personal,
      method: reading ? 'GET' : 'POST',
      payload,
      workspaceId: id,
      authorize,
    })
  }
  if (route === 'site-accounts/list') {
    const page = await store.listAccounts({ query: payload.query, offset: payload.offset })
    authorize(await store.read(id))
    return { ...page, rows: page.rows.map((row) => ({ ...row, self: row.id === account.serviceId })) }
  }
  if (route === 'site-audit') {
    const audit = await store.accountAudit()
    authorize(await store.read(id))
    return audit
  }
  if (route === 'site-accounts') {
    const { target, action, reason, confirm } = payload
    const words = { suspend: 'TANGGUHKAN', restore: 'PULIHKAN', logout: 'KELUARKAN' }
    requireThat(
      typeof action === 'string' && Object.hasOwn(words, action) && words[action] === confirm,
      'Periksa tindakan dan kata konfirmasi.',
      400,
    )
    return store.changeAccount({ target, action, reason, actor, authorize, workspaceId: id })
  }
  requireThat(route === 'site-admin', 'Alamat layanan tidak ditemukan.', 404)
  if (method === 'GET') {
    const [registration, stats, { trend, ...support }] = await Promise.all([
      store.registrationState(),
      store.siteStats(),
      store.supportMetrics(),
    ])
    authorize(await store.read(id))
    return {
      registration: { ...registration, canChange },
      // Align totals with the chart even if a reply or backup arrives mid-refresh.
      stats: { ...stats, siteTickets: support.pending, backedUpToday: trend.at(-1).backups },
      support,
      trend,
      services,
      checkedAt: Date.now(),
    }
  }
  requireThat(canChange, 'Pendaftaran dibatasi oleh konfigurasi server.')
  const { paused, revision, confirm } = payload
  requireThat(
    typeof paused === 'boolean' && confirm === (paused ? 'JEDA' : 'BUKA'),
    'Ketik kata konfirmasi sesuai tindakan yang dipilih.',
    400,
  )
  requireThat(
    typeof revision === 'string' && revision.length > 0 && revision.length <= 80,
    'Perbarui data pendaftaran.',
    400,
  )
  await store.setRegistration({ paused, revision, actor, workspaceId: id, authorize })
  return { ok: true }
}
