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
  return (account, user) =>
    Boolean(
      user?.role === 'Owner' && pin && /^[0-9a-f]{64}$/.test(pin) && siteReference(account) === pin,
    )
}

export async function manageSite({ store, id, key, method, payload, hasAccess, services, canChange }) {
  function authorize(record) {
    const session = record?.runtime.sessions.find(([hash]) => hash === key)?.[1]
    requireThat(session?.until > Date.now(), 'Silakan masuk kembali.', 401)
    const account = record.state.accounts.find((a) => a.id === session.id)
    const user = record.state.space.users.find((u) => u.id === session.id)
    requireThat(hasAccess(account, user), 'Panel ini khusus admin situs.')
    if (method === 'POST')
      requireThat(payload.userId === user.id, 'Akun berubah. Muat ulang halaman.', 409)
    return siteReference(account)
  }

  const actor = authorize(await store.read(id))
  requireThat(
    await store.throttle('site-admin/' + method + '/' + actor, method === 'GET' ? 30 : 6, 60),
    'Beri jeda satu menit sebelum mencoba lagi.',
    429,
  )
  if (method === 'GET') {
    const [registration, stats] = await Promise.all([store.registrationState(), store.siteStats()])
    authorize(await store.read(id))
    return { registration: { ...registration, canChange }, stats, services, checkedAt: Date.now() }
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
