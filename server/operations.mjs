import { randomUUID } from 'node:crypto'
import { RequestError, requireThat } from './access.mjs'

const day = 86400000
const topics = ['Akun', 'Undangan', 'Sinkronisasi', 'Tampilan', 'Asisten', 'Lainnya']

function limit(value, fallback) {
  const n = Number(value ?? fallback)
  if (!Number.isSafeInteger(n) || n < 1 || n > 1000000)
    throw Error('Batas harian harus berupa bilangan bulat antara 1 dan 1000000.')
  return n
}

function note(value) {
  requireThat(
    typeof value === 'string' &&
      value.trim().length >= 5 &&
      value.length <= 500 &&
      !/[\u0000-\u0008\u000b-\u001f\u007f\p{Bidi_Control}]/u.test(value.replaceAll('\r\n', '\n')),
    'Tulis 5 sampai 500 karakter tanpa simbol kontrol.',
    400,
  )
  return value.trim()
}

export function operationalService({ operatorId, accountLimit, serverLimit, now = Date.now }) {
  const maxPerAccount = limit(accountLimit, 60)
  const maxTotal = limit(serverLimit, 600)
  const isOperator = (account) =>
    Boolean(
      operatorId && account?.verifiedAt && !account.suspendedAt && account.serviceId === operatorId,
    )
  const enabled = (state) => state.accounts.some(isOperator)
  const actor = (state, user) => state.accounts.find((a) => a.id === user.id)
  function usage(state, account) {
    const resetsAt = (Math.floor(now() / day) + 1) * day
    const stats = state.usage?.resetsAt === resetsAt ? state.usage : { resetsAt, total: 0, rows: [] }
    const used = stats.rows.find((row) => row.id === account.serviceId)?.count ?? 0
    return { stats, used }
  }
  function reserve(state, user) {
    const account = actor(state, user)
    const { stats, used } = usage(state, account)
    if (used >= maxPerAccount || stats.total >= maxTotal) {
      const seconds = Math.max(1, Math.ceil((stats.resetsAt - now()) / 1000))
      const scope = used >= maxPerAccount ? 'akun Anda' : 'server tim'
      const message =
        'Batas harian ' +
        scope +
        ' tercapai. Coba lagi dalam ' +
        Math.ceil(seconds / 60) +
        ' menit atau gunakan mode lokal.'
      throw Object.assign(new RequestError(429, message), { retryAfter: seconds })
    }
    const rows = stats.rows.filter((row) => row.id !== account.serviceId)
    rows.push({ id: account.serviceId, count: used + 1 })
    return { ...stats, total: stats.total + 1, rows }
  }
  function recordWork(state, user, space) {
    const members = new Map(state.space.users.map((u) => [u.id, u.role]))
    const tasks = new Map(state.space.tasks.map((t) => [t.id, t.status]))
    const changes =
      space.users.filter((u) => members.get(u.id) !== u.role).length +
      state.space.users.filter((u) => !space.users.some((current) => current.id === u.id)).length
    const reviews = space.tasks.filter(
      (t) => t.status === 'Terverifikasi' && tasks.get(t.id) !== t.status,
    ).length
    const entry = { at: now(), actor: actor(state, user).serviceId, changes, reviews }
    return [entry, ...(state.workLog ?? [])].slice(0, 200)
  }
  function handle({ route, state, user, payload, persist, backupAt, endSessions }) {
    const account = actor(state, user)
    const admin = route.includes('/admin')
    if (admin) requireThat(isOperator(account))
    const tickets = (state.support ?? []).filter(
      (ticket) =>
        (!ticket.closedAt || ticket.closedAt > now() - 90 * day) &&
        state.accounts.some((a) => a.serviceId === ticket.actor),
    )
    const byMe = (ticket) => ticket.actor === account.serviceId
    const { stats, used } = usage(state, account)
    if (route === 'GET /api/support')
      return {
        enabled: enabled(state),
        tickets: tickets.filter(byMe).map(({ actor, ...ticket }) => ticket),
        used,
        maxPerAccount,
        resetsAt: stats.resetsAt,
      }
    if (route === 'GET /api/admin') {
      const ids = new Map(state.accounts.map((a) => [a.id, a]))
      const users = state.space.users.map((u) => {
        const owner = ids.get(u.id)
        return {
          id: u.id,
          name: u.name,
          role: u.role,
          pending: !owner,
          verified: !!owner?.verifiedAt,
          suspendedAt: owner?.suspendedAt,
          used: owner ? usage(state, owner).used : 0,
        }
      })
      const labels = new Map(
        state.accounts.map((a) => [a.serviceId, state.space.users.find((u) => u.id === a.id)?.name]),
      )
      const describe = ({ actor, ...entry }) => ({
        ...entry,
        name: labels.get(actor) ?? 'Mantan anggota',
      })
      return {
        users,
        decisions: (state.decisions ?? []).map(describe),
        tickets: tickets.map(describe),
        work: (state.workLog ?? []).map(describe),
        backupAt: backupAt(),
        used: stats.total,
        maxTotal,
        maxPerAccount,
        resetsAt: stats.resetsAt,
      }
    }
    requireThat(payload.userId === user.id, 'Akun berubah. Muat ulang halaman.', 409)
    if (route === 'POST /api/admin/access') {
      const target = state.accounts.find((a) => a.id === payload.id)
      const profile = state.space.users.find((u) => u.id === payload.id)
      requireThat(
        target && profile && target.id !== account.id && profile.role !== 'Owner',
        'Akun tersebut tidak dapat diubah oleh operator.',
      )
      requireThat(!target.siteSuspendedAt, 'Penangguhan ini hanya dapat dipulihkan oleh admin situs.')
      requireThat(
        typeof payload.suspend === 'boolean' && payload.suspend !== !!target.suspendedAt,
        'Status akun berubah. Muat ulang daftar.',
        409,
      )
      requireThat(payload.confirm === profile.name, 'Ketik nama anggota sesuai daftar.', 400)
      const at = now()
      const decision = {
        at,
        actor: account.serviceId,
        target: profile.name,
        suspended: payload.suspend,
        reason: note(payload.reason),
      }
      persist({
        ...state,
        revision: randomUUID(),
        accounts: state.accounts.map((a) =>
          a === target ? { ...target, suspendedAt: payload.suspend ? at : undefined } : a,
        ),
        decisions: [decision, ...(state.decisions ?? [])].slice(0, 200),
      })
      endSessions(target.id)
      return { ok: true }
    }
    if (route === 'POST /api/support') {
      requireThat(enabled(state), 'Operator dukungan belum aktif.', 503)
      requireThat(topics.includes(payload.topic), 'Pilih jenis bantuan.', 400)
      const mine = tickets.filter(byMe)
      requireThat(
        mine.filter((t) => !t.closedAt).length < 3,
        'Tunggu jawaban untuk salah satu laporan sebelumnya.',
        429,
      )
      requireThat(
        mine.filter((t) => t.at > now() - day).length < 10 && tickets.length < 2000,
        'Batas laporan tercapai. Coba lagi besok.',
        429,
      )
      const ticket = {
        id: randomUUID(),
        actor: account.serviceId,
        at: now(),
        topic: payload.topic,
        message: note(payload.message),
      }
      persist({ ...state, support: [ticket, ...tickets] })
      return { ok: true }
    }
    requireThat(route === 'POST /api/admin/resolve' && isOperator(account))
    const target = tickets.find((t) => t.id === payload.id)
    requireThat(target && !target.closedAt, 'Laporan sudah ditutup atau tidak tersedia.', 409)
    const closed = { ...target, reply: note(payload.reply), closedAt: now() }
    persist({ ...state, support: tickets.map((t) => (t === target ? closed : t)) })
    return { ok: true }
  }
  return { isOperator, reserve, handle, recordWork }
}
