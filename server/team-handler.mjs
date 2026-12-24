import { deviceAlerts } from './device-alerts.mjs'
import { parseAppearance } from '../src/appearance.ts'
import {
  catalog,
  counts,
  dattioConfig,
  modelNames,
  requestChat,
  summaryService,
  validChatAttachments,
  validChatMessages,
} from './dattio.mjs'
import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { accountLinks, deliver } from './account-links.mjs'
import { operationalService } from './operations.mjs'
import { RequestError, requireThat, view, applyWorkspace } from './access.mjs'
import { suggestedHours } from '../src/community/requests.ts'
import { applyPersonal } from '../src/community/personal.ts'
import { canManageProject, today } from '../src/model.ts'
import { validateSpace } from '../src/validation.ts'

const secret = () => randomBytes(32).toString('base64url')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const encode = promisify(scrypt)
export const derive = (pass, salt) =>
  encode(pass, salt, 64, { N: 2 ** 16, r: 8, p: 1, maxmem: 96 * 1024 * 1024 })
const hour = 3600000
async function body(req, limitMB = 6) {
  requireThat(
    req.headers['content-type']?.split(';')[0].trim().toLowerCase() === 'application/json',
    'Gunakan JSON.',
    415,
  )
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    requireThat(size <= limitMB * 1024 * 1024, 'Data terlalu besar. Kurangi ukuran kiriman.', 413)
    chunks.push(chunk)
  }
  try {
    const obj = JSON.parse(Buffer.concat(chunks).toString())
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj
  } catch {
    /* Rejected below. */
  }
  throw new RequestError(400, 'Isi permintaan tidak valid.')
}

export function createTeamHandler({
  initialState,
  write,
  backupAt,
  getOrigin,
  page,
  secure,
  sendMail,
  operatorId,
  accountLimit,
  serverLimit,
  cloud,
  runtime = {},
}) {
  let state = initialState
  function persist(next) {
    write?.(next)
    state = next
  }
  const links = accountLinks(sendMail, Date.now, runtime.links, state.accounts)
  const operations = operationalService({ operatorId, accountLimit, serverLimit })
  const adviceTimes = new Map(runtime.adviceTimes)
  const setup = state.space ? null : secret()
  const created = Date.now()
  const sessions = new Map(runtime.sessions)
  const alerts = deviceAlerts(sessions, cloud?.push)
  const personalRevision = new Map(runtime.personalRevision)
  const inviteHistory = (id, action, until) => [
    ...(state.invitationLog?.[id]?.history ?? []).slice(-19),
    { action, at: Date.now(), until },
  ]
  const attempts = new Map(runtime.attempts)
  const cookie = (token, n) =>
    'teamour_session=' +
    token +
    '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
    n +
    (secure ? '; Secure' : '')
  function expire() {
    for (const [key, session] of sessions) if (session.until <= Date.now()) sessions.delete(key)
    for (const [key, at] of attempts) if (at.until <= Date.now()) attempts.delete(key)
  }
  const handler = async (req, res) => {
    const origin = getOrigin()
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    const send = (value) => {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(value))
    }
    try {
      requireThat(req.headers.host === new URL(origin).host, 'Host tidak sesuai.', 421)
      const url = new URL(req.url, origin)
      requireThat(url.origin === origin)
      if (req.method === 'GET' && !url.pathname.startsWith('/api/')) return page(res, url.pathname)
      expire()
      const route = req.method + ' ' + url.pathname
      if (route === 'GET /api/health') return send({ ok: true })
      const key = digest(
        (req.headers.cookie ?? '').match(/(?:^|;\s*)teamour_session=([\w-]+)/)?.[1] ?? '',
      )
      const payload =
        req.method === 'GET'
          ? {}
          : await (async () => {
              requireThat(req.headers.origin === origin && req.headers['x-teamour'] === 'app')
              return cloud ? cloud.payload : body(req, route === 'POST /api/chat' ? 2.5 : 6)
            })()
      const me = state.space?.users.find((u) => u.id === sessions.get(key)?.id)
      function bundle(user) {
        const account = state.accounts.find((a) => a.id === user.id)
        const visible = view(state.space, user)
        const activeAccounts = new Set(state.accounts.map((a) => a.id))
        const pending = new Set(
          state.space.users.filter((u) => !activeAccounts.has(u.id)).map((u) => u.id),
        )
        return {
          userId: user.id,
          appearance: state.privateAppearances?.find((row) => row.userId === user.id)?.value,
          personalRevision: personalRevision.get(user.id) ?? '',
          accountInfo: {
            mailEnabled: !!sendMail,
            ...(cloud && { multiWorkspace: true, linked: !!account?.linked }),
            verifiedAt: account?.verifiedAt,
            // A cloud transfer can change the owner after the request's operator was selected.
            operator: (!cloud || user.role === 'Owner') && operations.isOperator(account),
            ...(cloud?.hasSiteAccess?.(account, user) && { siteAdmin: true }),
            ...(cloud?.siteHelp && account?.verifiedAt && { siteHelp: true }),
          },
          invitationLog: user.role === 'Owner' ? (state.invitationLog ?? {}) : {},
          data: {
            revision: state.revision,
            spaces: [
              {
                ...visible,
                users: visible.users.map((u) => (pending.has(u.id) ? { ...u, pending: true } : u)),
                events:
                  user.role === 'Owner'
                    ? visible.events
                    : visible.events.map((event) => ({
                        ...event,
                        readBy: event.readBy.filter((id) => id === user.id),
                        snoozed: event.snoozed?.[user.id]
                          ? { [user.id]: event.snoozed[user.id] }
                          : undefined,
                      })),
              },
            ],
          },
          invites:
            user.role === 'Owner' ? Object.fromEntries(state.invites.map((i) => [i.id, i.until])) : {},
          pending: user.role === 'Owner' ? [...pending] : [],
        }
      }
      function login(id) {
        const token = secret()
        sessions.delete(key)
        const devices = [...sessions]
          .filter(([, entry]) => entry.id === id)
          .sort((a, b) => a[1].until - b[1].until)
        for (const [old] of devices.slice(0, Math.max(0, devices.length - 9))) sessions.delete(old)
        sessions.set(digest(token), { id, until: Date.now() + 8 * hour })
        res.setHeader('Set-Cookie', cookie(token, 8 * 3600))
        send(bundle(state.space.users.find((u) => u.id === id)))
      }
      if (route === 'POST /api/enter-space' && cloud?.enterId) {
        const account = state.accounts.find((a) => a.id === cloud.enterId && !a.suspendedAt)
        requireThat(
          account && state.space.users.some((u) => u.id === account.id),
          'Keanggotaan tidak aktif.',
          403,
        )
        return login(account.id)
      }
      if (route === 'GET /api/session') {
        if (!me) return send(null)
        if (
          url.searchParams.get('revision') === state.revision &&
          (url.searchParams.get('personal') ?? '') === (personalRevision.get(me.id) ?? '') &&
          url.searchParams.get('user') === me.id
        )
          return send({ unchanged: true })
        return send(bundle(me))
      }
      if (route === 'POST /api/logout') {
        sessions.delete(key)
        res.setHeader('Set-Cookie', cookie('', 0))
        return send(null)
      }
      if (
        [
          'POST /api/request-reset',
          'POST /api/verify-email',
          'POST /api/change-email',
          'POST /api/confirm-change',
          'POST /api/confirm-email',
          'POST /api/reset-password',
        ].includes(route)
      ) {
        const source =
          'mail/' +
          req.socket.remoteAddress +
          (cloud ? '/' + (me?.id ?? digest(String(payload.email ?? payload.token))) : '')
        const guard = attempts.get(source) ?? { until: Date.now() + 60000, n: 0 }
        attempts.set(source, guard)
        requireThat(++guard.n <= 12, 'Tunggu satu menit sebelum mencoba lagi.', 429)
        requireThat(sendMail, 'Layanan email belum diaktifkan. Hubungi administrator server tim.', 503)
        if (route === 'POST /api/change-email' || route === 'POST /api/confirm-change') {
          const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
          requireThat(
            email.length <= 254 &&
              /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) &&
              !/[\p{Cc}\p{Bidi_Control}]/u.test(email),
            'Periksa alamat email baru.',
            400,
          )
          const available = () =>
            !state.space.users.some((u) => u.email.toLowerCase() === email) &&
            !state.accounts.some((a) => a.email === email)
          if (route === 'POST /api/change-email') {
            requireThat(me && payload.userId === me.id, 'Silakan masuk kembali.', 401)
            const account = state.accounts.find((a) => a.id === me.id)
            requireThat(!account?.linked, 'Pindah ke ruang utama untuk mengubah email akun.', 409)
            requireThat(account?.verifiedAt, 'Verifikasi email lama lebih dahulu.')
            requireThat(
              typeof payload.password === 'string' &&
                payload.password.length >= 12 &&
                payload.password.length <= 256,
              'Masukkan kata sandi saat ini.',
              400,
            )
            const proof = await derive(payload.password, account.salt)
            const session = sessions.get(key)
            requireThat(
              session?.id === me.id &&
                session.until > Date.now() &&
                state.accounts.includes(account) &&
                timingSafeEqual(proof, Buffer.from(account.hash, 'hex')),
              'Kata sandi salah atau sesi sudah berakhir.',
              401,
            )
            requireThat(available(), 'Gunakan alamat email yang belum dipakai.', 409)
            requireThat(
              await links.request(account, 'change', origin, email),
              'Email belum dikirim. Coba lagi dalam satu menit.',
              503,
            )
            return send(null)
          }
          const account = links.claim(payload.token, 'change', state.accounts, email)
          requireThat(account, 'Alamat baru tidak cocok atau tautan telah kedaluwarsa.', 400)
          requireThat(available(), 'Alamat email sudah dipakai. Pilih alamat lain.', 409)
          const space = structuredClone(state.space)
          const user = space.users.find((u) => u.id === account.id)
          requireThat(
            user && user.email === account.email,
            'Akun sudah berubah. Minta tautan baru.',
            409,
          )
          user.email = email
          validateSpace(space)
          persist({
            ...state,
            revision: randomUUID(),
            space,
            accounts: state.accounts.map((a) =>
              a === account ? { ...a, email, verifiedAt: Date.now() } : a,
            ),
          })
          for (const [k, session] of sessions) if (session.id === account.id) sessions.delete(k)
          return send(null)
        }
        if (route === 'POST /api/request-reset') {
          const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
          requireThat(
            email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
            'Periksa alamat email.',
            400,
          )
          const account = state.accounts.find((a) => a.email === email)
          // Keep the public response identical for unknown, inactive and active addresses.
          if (account?.verifiedAt && !account.suspendedAt) {
            const delivery = links.request(account, 'recover', origin)
            if (cloud) await delivery
          }
          return send(null)
        }
        if (route === 'POST /api/verify-email') {
          requireThat(me, 'Silakan masuk kembali.', 401)
          const account = state.accounts.find((a) => a.id === me.id)
          if (!account.verifiedAt)
            requireThat(
              await links.request(account, 'verify', origin),
              'Email belum terkirim. Periksa layanan email atau coba lagi.',
              503,
            )
          return send(null)
        }
        const reset = route === 'POST /api/reset-password'
        if (reset)
          requireThat(
            typeof payload.password === 'string' &&
              payload.password.length >= 12 &&
              payload.password.length <= 256,
            'Gunakan kata sandi 12 sampai 256 karakter.',
            400,
          )
        const account = links.claim(payload.token, reset ? 'recover' : 'verify', state.accounts)
        requireThat(account, 'Tautan sudah digunakan atau kedaluwarsa. Minta tautan baru.', 400)
        const replacement = { ...account, verifiedAt: account.verifiedAt ?? Date.now() }
        if (reset) {
          replacement.salt = secret()
          replacement.hash = (await derive(payload.password, replacement.salt)).toString('hex')
        }
        requireThat(state.accounts.includes(account), 'Akun sudah berubah. Minta tautan baru.', 409)
        persist({
          ...state,
          revision: randomUUID(),
          accounts: state.accounts.map((a) => (a === account ? replacement : a)),
        })
        if (reset) {
          for (const [k, session] of sessions) if (session.id === account.id) sessions.delete(k)
        }
        return send(null)
      }
      if (route === 'POST /api/register' || route === 'POST /api/login') {
        const { email: raw, password } = payload
        const identity = cloud?.identity
        const token = cloud?.create ? setup : payload.token
        const email = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
        requireThat(
          email.length <= 254 &&
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
            (identity ||
              (typeof password === 'string' && password.length >= 12 && password.length <= 256)),
          'Isi email dan kata sandi 12 hingga 256 karakter.',
          400,
        )
        const ip = cloud ? digest(email + '/' + req.socket.remoteAddress) : req.socket.remoteAddress
        const guard = attempts.get(ip) ?? { until: Date.now() + 60000, n: 0 }
        attempts.set(ip, guard)
        requireThat(++guard.n <= 12, 'Terlalu banyak percobaan. Coba lagi dalam satu menit.', 429)
        if (route === 'POST /api/login') {
          const account = state.accounts.find((a) => !a.linked && a.email === email)
          const hashed = cloud?.credentials?.hash ?? (await derive(password, account?.salt ?? secret()))
          requireThat(
            account &&
              (!cloud || cloud.credentials?.salt === account.salt) &&
              state.accounts.includes(account) &&
              timingSafeEqual(hashed, Buffer.from(account.hash, 'hex')),
            'Email atau kata sandi tidak cocok.',
            401,
          )
          requireThat(
            !account.suspendedAt,
            account.siteSuspendedAt
              ? 'Akses ditangguhkan. Hubungi admin situs.'
              : 'Akses ditangguhkan. Hubungi operator server tim.',
            403,
          )
          return login(account.id)
        }
        requireThat(
          cloud?.reference || (typeof token === 'string' && token.length === 43),
          'Tautan tidak valid.',
          400,
        )
        const owner = setup && token === setup && !state.space && Date.now() < created + hour
        const invitation = state.invites.find(
          (i) =>
            (cloud?.reference ? i.reference === cloud.reference : i.token === digest(token)) &&
            i.until > Date.now() &&
            i.email === email,
        )
        requireThat(owner || invitation, 'Email tidak cocok atau tautan sudah tidak berlaku.', 400)
        requireThat(owner || !state.space.archived, 'Ruang kerja diarsipkan.', 409)
        requireThat(
          !invitation?.existing || !!identity,
          'Gunakan akun yang sudah terdaftar untuk menerima undangan ini.',
          409,
        )
        const salt = identity ? undefined : (cloud?.credentials?.salt ?? secret())
        const hash = identity
          ? undefined
          : (cloud?.credentials?.hash ?? (await derive(password, salt))).toString('hex')
        let space = state.space
        const id = owner ? randomUUID() : invitation.id
        if (owner) {
          const { name, workspace, type } = payload
          const capacity = Number(payload.capacity ?? suggestedHours(type))
          requireThat(
            capacity >= 0.1 && capacity <= 168 && Number.isInteger(capacity * 10),
            'Periksa jam kerja per minggu.',
            400,
          )
          requireThat(
            !space &&
              [name, workspace].every((s) => typeof s === 'string' && s.trim() && s.length <= 60) &&
              ['Usaha', 'Organisasi', 'Pendidikan', 'Umum'].includes(type),
            'Periksa nama dan jenis ruang kerja.',
            400,
          )
          space = {
            id: randomUUID(),
            name: workspace.trim(),
            description: '',
            type,
            users: [{ id, email, name: name.trim(), role: 'Owner', capacity }],
            projects: [],
            tasks: [],
            events: [],
            evidence: [],
            risks: {},
            cancelled: [],
          }
        } else
          requireThat(
            state.invites.includes(invitation) &&
              invitation.until > Date.now() &&
              space.users.some((u) => u.id === id && u.email === email),
          )
        requireThat(
          !state.accounts.some((a) => a.id === id || a.email === email),
          'Akun sudah aktif.',
          409,
        )
        if (identity && !owner) {
          const user = space.users.find((u) => u.id === id)
          user.name = identity.name
          validateSpace(space)
        }
        const account = identity
          ? { id, email, linked: true, serviceId: identity.serviceId, verifiedAt: identity.verifiedAt }
          : { id, email, salt, hash, serviceId: randomUUID() }
        persist({
          ...state,
          space,
          revision: randomUUID(),
          accounts: [...state.accounts, account],
          invitationLog: owner
            ? {}
            : {
                ...state.invitationLog,
                [id]: {
                  ...state.invitationLog?.[id],
                  activatedAt: Date.now(),
                  history: inviteHistory(id, 'Diaktifkan'),
                },
              },
          invites: state.invites.filter((i) => i.id !== id),
        })
        return login(id)
      }
      requireThat(me, 'Silakan masuk kembali.', 401)
      if (
        [
          'GET /api/admin',
          'POST /api/admin/access',
          'POST /api/admin/resolve',
          'GET /api/support',
          'POST /api/support',
        ].includes(route)
      ) {
        const result = operations.handle({
          route,
          state,
          user: me,
          payload,
          persist,
          backupAt,
          endSessions: (id) => {
            for (const [k, s] of sessions) if (s.id === id) sessions.delete(k)
          },
        })
        if (req.method === 'GET' && cloud?.siteReference) {
          result.siteReference = cloud.siteReference(state.accounts.find((a) => a.id === me.id))
        }
        return send(result)
      }
      if (route === 'GET /api/device-alerts' || route === 'POST /api/device-alerts')
        return send(alerts.settings(sessions.get(key), me, req.method === 'POST' ? payload : undefined))
      const chat = route === 'POST /api/chat' || route === 'POST /api/chat-models'
      if (chat || route === 'POST /api/project-advice' || route === 'POST /api/project-advice-models') {
        const dattio = cloud ? cloud.dattio : dattioConfig()
        requireThat(!!dattio?.token, 'Layanan percakapan belum aktif di server tim.', 503)
        const advise = summaryService({ times: adviceTimes, ...dattio })
        const lookup = route.endsWith('-models')
        const scoped = !chat || (!lookup && payload.projectId !== undefined)
        const allowed = scoped ? view(state.space, me) : undefined
        const project = allowed?.projects.find((p) => p.id === payload.projectId)
        if (scoped) requireThat(project, 'Proyek tidak tersedia untuk akun ini.')
        if (!chat) requireThat(!allowed.archived && canManageProject(me, project))
        const checkCurrent = () => {
          const session = sessions.get(key)
          requireThat(
            payload.revision === state.revision && session?.id === me.id && session.until > Date.now(),
            chat
              ? 'Data berubah. Periksa kembali sebelum mengirim.'
              : 'Data proyek berubah. Periksa ringkasan terbaru.',
            409,
          )
        }
        checkCurrent()
        let charged = false
        const beforeSend = async () => {
          checkCurrent()
          if (!charged) {
            if (cloud) await cloud.reserve(operations, me, key, state.revision)
            else persist({ ...state, usage: operations.reserve(state, me) })
            charged = true
          }
        }
        const disconnect = new AbortController()
        const cancel = () => disconnect.abort()
        res.once('close', cancel)
        const request = (url, init) =>
          fetch(url, { ...init, signal: AbortSignal.any([disconnect.signal, init.signal]) })
        try {
          if (!lookup) {
            if (!chat || payload.model !== undefined)
              requireThat(modelNames.includes(payload.model), 'Pilih model yang diizinkan.', 400)
            if (chat) {
              requireThat(validChatMessages(payload.messages), 'Isi percakapan tidak valid.', 400)
              requireThat(
                validChatAttachments(payload.attachments),
                'Periksa isi dan ukuran lampiran.',
                400,
              )
              if (payload.attachments?.some((file) => file.kind === 'image'))
                requireThat(
                  payload.model === undefined || payload.model === 'Kimi K2.8',
                  'Gunakan pilihan otomatis untuk gambar.',
                  400,
                )
            }
          }
          if (chat || lookup) {
            const source = (lookup ? 'catalog/' : 'chat/') + me.id
            const guard = attempts.get(source) ?? { until: Date.now() + 60000, n: 0 }
            attempts.set(source, guard)
            if (++guard.n > 6) {
              const wait = Math.max(1, Math.ceil((guard.until - Date.now()) / 1000))
              res.setHeader('Retry-After', wait)
              throw new RequestError(429, 'Coba lagi dalam ' + wait + ' detik atau gunakan mode lokal.')
            }
          }
          if (lookup) {
            const { models } = await catalog(request, undefined, dattio.legacy)
            checkCurrent()
            return send({ models: models.map(({ name, id }) => ({ name, available: !!id })) })
          }
          const response = chat
            ? await requestChat(payload.messages, {
                name: payload.model,
                ...dattio,
                attachments: payload.attachments,
                request,
                beforeSend,
                stats: project
                  ? counts(allowed.tasks.filter((task) => task.projectId === project.id))
                  : undefined,
              })
            : await advise(allowed, me, project.id, payload.model, beforeSend)
          checkCurrent()
          return send(response)
        } catch (error) {
          if (error instanceof RequestError) throw error
          if (error.code === 'DATTIO_AUTH')
            throw new RequestError(
              503,
              'Dattio menolak koneksi. Minta pengelola memeriksa kunci dan alamat API di server.',
            )
          if (
            error.message === 'Tunggu satu menit sebelum meminta saran lagi.' ||
            error.message === 'Tunggu sebentar, lalu kirim ulang pesan.'
          )
            throw new RequestError(429, error.message)
          if (error.message === 'Model gambar tidak tersedia.')
            throw new RequestError(
              503,
              'Gambar belum bisa dibaca. Coba lagi nanti atau kirim teks saja.',
            )
          if (error.message === 'Model tidak tersedia.')
            throw new RequestError(503, 'Model belum tersedia. Coba lagi nanti.')
          if (chat) throw new RequestError(503, 'Jawaban belum tersedia. Coba kirim ulang nanti.')
          throw new RequestError(503, 'Saran belum tersedia. Ringkasan proyek tetap bisa digunakan.')
        } finally {
          res.off('close', cancel)
        }
      }
      if (route === 'POST /api/invite-email') {
        requireThat(me.role === 'Owner' && !state.space.archived)
        const space = structuredClone(state.space)
        const user = space.users.find((u) => u.id === payload.id)
        requireThat(
          user && user.email === payload.previous && !state.accounts.some((a) => a.id === user.id),
          'Data undangan berubah atau akun sudah aktif. Muat ulang daftar anggota.',
          409,
        )
        const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
        requireThat(
          email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
          'Periksa alamat email.',
          400,
        )
        requireThat(
          !space.users.some((u) => u.email.toLowerCase() === email) &&
            !state.accounts.some((a) => a.email === email),
          'Alamat email sudah dipakai.',
          409,
        )
        user.email = email
        validateSpace(space)
        const status = {
          ...state.invitationLog?.[user.id],
          revokedAt: Date.now(),
          history: inviteHistory(user.id, 'Email diperbarui'),
        }
        persist({
          ...state,
          space,
          revision: randomUUID(),
          invites: state.invites.filter((i) => i.id !== user.id),
          invitationLog: { ...state.invitationLog, [user.id]: status },
        })
        return send({ ok: true })
      }
      if (route === 'POST /api/invite') {
        requireThat(me.role === 'Owner' && (!state.space.archived || payload.cancel))
        const user = state.space.users.find((u) => u.id === payload.id)
        requireThat(
          user && !state.accounts.some((a) => a.id === user.id),
          'Pengguna tidak tersedia atau sudah aktif.',
          409,
        )
        if (!payload.cancel && payload.email !== undefined)
          requireThat(payload.email === user.email, 'Alamat tujuan berubah. Periksa penerima.', 409)
        const emailRequested = payload.deliver === true && !payload.cancel
        if (emailRequested && sendMail) {
          if (cloud)
            requireThat(
              state.accounts.find((account) => account.id === me.id)?.verifiedAt,
              'Verifikasi email di Profil saya untuk mengirim undangan atau bagikan tautan pribadi.',
            )
          requireThat(payload.email === user.email, 'Alamat tujuan berubah. Periksa penerima.', 409)
          const source = 'invite/' + me.id
          const guard = attempts.get(source) ?? { until: Date.now() + 60000, n: 0 }
          attempts.set(source, guard)
          requireThat(++guard.n <= 6, 'Tunggu satu menit sebelum mengirim undangan lagi.', 429)
        }
        const code = secret()
        const invitation = {
          id: user.id,
          email: user.email,
          until: Date.now() + 24 * hour,
          token: digest(code),
          ...(cloud && { reference: randomUUID(), existing: payload.existing === true }),
        }
        const invites = state.invites.filter((i) => i.id !== user.id && i.until > Date.now())
        if (!payload.cancel) invites.push(invitation)
        const replaced = state.invites.some((i) => i.id === user.id && i.until > Date.now())
        const status = payload.cancel
          ? {
              ...state.invitationLog?.[user.id],
              revokedAt: Date.now(),
              history: inviteHistory(user.id, 'Dicabut'),
            }
          : {
              issuedAt: Date.now(),
              ...(cloud && { existing: invitation.existing }),
              until: invitation.until,
              history: inviteHistory(user.id, replaced ? 'Diganti' : 'Dibuat', invitation.until),
            }
        persist({
          ...state,
          invites,
          revision: randomUUID(),
          invitationLog: { ...state.invitationLog, [user.id]: status },
        })
        if (payload.cancel) return send(null)
        const url = origin + '/#invite=' + code
        if (!emailRequested) return send({ url, status })
        const accepted = await deliver(sendMail, {
          to: user.email,
          purpose: 'invite',
          url,
          expiresAt: invitation.until,
        })
        requireThat(
          sessions.get(key)?.id === me.id &&
            sessions.get(key).until > Date.now() &&
            state.space.users.some((u) => u.id === me.id && u.role === 'Owner'),
          'Masuk kembali untuk memeriksa undangan.',
          401,
        )
        requireThat(
          state.invites.includes(invitation),
          'Tautan sudah berubah atau digunakan. Muat ulang undangan.',
          409,
        )
        const delivery = accepted ? 'accepted' : 'manual'
        const event = accepted ? 'Diterima layanan email' : 'Perlu dibagikan manual'
        const sentStatus = {
          ...status,
          delivery,
          history: inviteHistory(user.id, event, invitation.until),
        }
        persist({
          ...state,
          revision: randomUUID(),
          invitationLog: { ...state.invitationLog, [user.id]: sentStatus },
        })
        return send({ url, status: sentStatus })
      }
      if (route === 'POST /api/appearance') {
        requireThat(payload.userId === me.id && payload.spaceId === state.space.id)
        const update = parseAppearance(payload.update)
        requireThat(update, 'Periksa tema dan nama menu Anda.', 400)
        const rows = state.privateAppearances ?? []
        const prior = rows.find((row) => row.userId === me.id)
        requireThat(
          (prior?.value.revision ?? 0) === update.revision,
          'Tampilan di perangkat lain berubah. Muat pilihan akun atau gunakan tampilan perangkat ini.',
          409,
        )
        const value = { ...update, revision: update.revision + 1 }
        persist({
          ...state,
          privateAppearances: [...rows.filter((row) => row !== prior), { userId: me.id, value }],
        })
        personalRevision.set(me.id, randomUUID())
        return send(value)
      }
      if (route === 'POST /api/personal-plan') {
        const { userId, spaceId, day, update } = payload
        requireThat(userId === me.id && spaceId === state.space.id)
        // Devices and the server may be on opposite sides of local midnight.
        requireThat([today(-1), today(), today(1)].includes(day), 'Periksa tanggal perangkat.', 400)
        // Keep priorities outside the workspace, including owner views and exports.
        const plans = state.privatePlans ?? []
        const plan = plans.find((p) => p.userId === me.id && p.spaceId === spaceId)
        const revision = plan?.revision ?? ''
        const mine = new Set(
          view(state.space, me)
            .tasks.filter((t) => t.assignee === me.id)
            .map((t) => t.id),
        )
        if (update === undefined)
          return send({
            revision,
            enabled: plan?.enabled ?? false,
            ids: plan?.enabled && plan.day === day ? plan.ids.filter((id) => mine.has(id)) : [],
          })
        requireThat(!state.space.archived)
        requireThat(
          update?.revision === revision,
          'Rencana berubah di perangkat lain. Muat rencana akun sebelum menyimpan lagi.',
          409,
        )
        const { enabled, ids } = update
        requireThat(
          typeof enabled === 'boolean' &&
            Array.isArray(ids) &&
            ids.length <= mine.size &&
            (enabled || !ids.length) &&
            new Set(ids).size === ids.length &&
            ids.every((id) => mine.has(id)),
          'Pilih tugas Anda yang masih tersedia tanpa duplikat.',
          400,
        )
        const saved = { revision: randomUUID(), enabled, ids }
        persist({
          ...state,
          privatePlans: [...plans.filter((p) => p !== plan), { userId, spaceId, day, ...saved }],
        })
        return send(saved)
      }
      if (route === 'POST /api/notices') {
        requireThat(payload.userId === me.id && payload.spaceId === state.space.id)
        const space = structuredClone(state.space)
        const user = space.users.find((u) => u.id === me.id)
        try {
          applyPersonal(view(space, user), user, payload.update)
          validateSpace(space)
        } catch (err) {
          throw new RequestError(409, err.message)
        }
        persist({ ...state, space })
        personalRevision.set(me.id, randomUUID())
        return send(bundle(user))
      }
      if (route === 'PUT /api/workspace') {
        requireThat(
          payload.revision === state.revision && payload.userId === me.id,
          'Versi berubah. Periksa data terbaru sebelum mengulangi.',
          409,
        )
        const hasRows = (rows) => Array.isArray(rows) && rows.every((row) => typeof row?.id === 'string')
        requireThat(
          hasRows(payload.space?.users) && hasRows(payload.space.events),
          'Data ruang tidak lengkap. Muat ulang dan periksa perubahan.',
          400,
        )
        // Personal edits have their own revision and must survive concurrent work saves.
        const events = new Map(state.space.events.map((e) => [e.id, e]))
        for (const e of payload.space.events) {
          const prev = events.get(e.id)
          if (!prev) continue
          e.readBy = prev.readBy
          if (prev.snoozed) e.snoozed = prev.snoozed
          else delete e.snoozed
        }
        for (const u of payload.space.users) {
          const prev = state.space.users.find((i) => i.id === u.id)
          if (prev?.notifications && (me.role === 'Owner' || u.id === me.id))
            u.notifications = prev.notifications
          else delete u.notifications
        }
        if (me.role === 'Owner') {
          const owner = payload.space.users.find((u) => u.role === 'Owner')
          requireThat(
            !state.accounts.some((a) => a.id === owner?.id && a.suspendedAt),
            'Pulihkan akses anggota sebelum mengalihkan kepemilikan.',
          )
        }
        const space = applyWorkspace(
          state.space,
          me,
          payload.space,
          new Set(state.accounts.filter((a) => !a.suspendedAt).map((a) => a.id)),
        )
        const previousSpace = state.space
        const active = new Set(space.users.map((u) => u.id))
        requireThat(
          Buffer.byteLength(JSON.stringify(space)) <= (cloud ? 4 : 6) * 1024 * 1024 - 32768,
          'Data gabungan ruang hampir mencapai batas ' +
            (cloud ? 4 : 6) +
            ' MB. Kurangi lampiran baru atau gunakan tautan.',
          413,
        )
        const invitationLog = { ...state.invitationLog }
        for (const u of state.space.users)
          if (!active.has(u.id) && invitationLog[u.id]) {
            invitationLog[u.id] = {
              history: inviteHistory(u.id, 'Keanggotaan berakhir'),
              revokedAt: Date.now(),
            }
          }
        persist({
          ...state,
          space,
          revision: randomUUID(),
          accounts: state.accounts.filter((a) => active.has(a.id)),
          workLog: operations.recordWork(state, me, space),
          support: (state.support ?? []).filter((ticket) =>
            state.accounts.some((a) => active.has(a.id) && ticket.actor === a.serviceId),
          ),
          privatePlans: state.privatePlans?.filter((p) => active.has(p.userId)),
          privateAppearances: state.privateAppearances?.filter((row) => active.has(row.userId)),
          invitationLog,
          invites: state.invites.filter((i) => active.has(i.id)),
        })
        for (const [k, s] of sessions) if (!active.has(s.id)) sessions.delete(k)
        const notification = alerts
          .notify(previousSpace, space, new Date(), cloud?.enqueue)
          .catch(() => console.warn('Notifikasi perangkat tertunda.'))
        if (cloud) await notification
        return send(bundle(space.users.find((u) => u.id === me.id)))
      }
      throw new RequestError(404, 'Tidak ditemukan.')
    } catch (e) {
      const recognized = e instanceof RequestError
      if (recognized && e.retryAfter) res.setHeader('Retry-After', e.retryAfter)
      res.writeHead(recognized ? e.status : 500, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(
        JSON.stringify({
          error: recognized
            ? e.message
            : 'Perubahan tidak dapat diproses. Periksa data dan penyimpanan server.',
        }),
      )
    }
  }
  function snapshot() {
    expire()
    return {
      state,
      runtime: {
        sessions: [...sessions],
        personalRevision: [...personalRevision],
        links: links.snapshot(state.accounts),
        attempts: [...attempts],
        adviceTimes: [...adviceTimes].filter(([, until]) => until > Date.now()),
      },
    }
  }
  return { handler, setup, snapshot }
}
