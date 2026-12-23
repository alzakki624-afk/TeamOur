import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { EventEmitter } from 'node:events'
import pg from 'pg'
import { generateVAPIDKeys } from 'web-push'
import { createTeamHandler } from './team-handler.mjs'
import { RequestError, requireThat } from './access.mjs'
import { createCloudStore, CloudStoreError } from './cloud-store.mjs'
import { createMailer } from './mailer.mjs'

const digest = (value) => createHash('sha256').update(value).digest('hex')
const matches = (provided, expected) =>
  typeof provided === 'string' &&
  timingSafeEqual(Buffer.from(digest(provided)), Buffer.from(digest(expected)))
const day = 86400
const json = (value, status = 200, headers = {}) =>
  Response.json(value, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  })
const invalidLogin = () => json({ error: 'Email atau kata sandi tidak cocok.' }, 401)
const invalidLink = () =>
  json({ error: 'Tautan tidak berlaku atau sudah digunakan. Minta tautan baru.' }, 400)

export function connectedStore(env) {
  const connectionString = env.DATABASE_URL?.trim() || env.POSTGRES_URL?.trim()
  if (!connectionString) return null
  const db = new URL(connectionString)
  if (!['postgresql:', 'postgres:'].includes(db.protocol)) throw Error('Periksa DATABASE_URL.')
  if (!['localhost', '127.0.0.1', '[::1]'].includes(db.hostname)) {
    if (!db.password) throw Error('Gunakan koneksi dengan kata sandi.')
    db.searchParams.set('sslmode', 'verify-full')
  }
  const pool = new pg.Pool({
    connectionString: db.href,
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 8000,
    allowExitOnIdle: true,
  })
  pool.on('error', () => console.warn('Koneksi database terputus.'))
  return createCloudStore(pool)
}

function getPath(url) {
  // Rewrites can expose the original URL or the function destination.
  const path = url.pathname === '/api/teamour' ? url.searchParams.get('route') : url.pathname.slice(5)
  requireThat(
    url.pathname.startsWith('/api/') && typeof path === 'string' && /^[a-z-]+(?:\/[a-z-]+)?$/.test(path),
    'Alamat layanan tidak ditemukan.',
    404,
  )
  return path
}

async function readPayload(request, url, route) {
  if (request.method === 'GET') return {}
  requireThat(request.headers.get('origin') === url.origin && request.headers.get('x-teamour') === 'app')
  requireThat(
    request.headers.get('content-type')?.split(';')[0] === 'application/json',
    'Gunakan JSON.',
    415,
  )
  const max = (route === 'chat' ? 2.5 : 4) * 1024 * 1024
  requireThat(
    Number(request.headers.get('content-length') || 0) <= max,
    'Data terlalu besar. Gunakan tautan.',
    413,
  )
  const raw = await request.arrayBuffer()
  requireThat(raw.byteLength <= max, 'Data terlalu besar. Gunakan tautan.', 413)
  let payload
  try {
    payload = JSON.parse(new TextDecoder().decode(raw))
  } catch {
    throw new RequestError(400, 'Periksa data yang dikirim.')
  }
  requireThat(
    payload && typeof payload === 'object' && !Array.isArray(payload),
    'Isi permintaan tidak valid.',
    400,
  )
  return payload
}

function validateSession(record, key, member, revision) {
  const session = record?.runtime.sessions.find(([hash]) => hash === key)?.[1]
  requireThat(
    session?.id === member.id && session.until > Date.now() && record.state.revision === revision,
    'Sesi atau data berubah. Muat ulang untuk melanjutkan.',
    409,
  )
}

// Buffer the response until the transaction has committed, including Set-Cookie.
async function dispatch(record, options, request, url, route, client) {
  const headers = new Headers()
  let status, body
  const res = Object.assign(new EventEmitter(), {
    setHeader: (name, value) => headers.set(name, String(value)),
    writeHead(code, values) {
      status = code
      for (const [key, val] of Object.entries(values)) headers.set(key, val)
    },
    end(text) {
      body = text
    },
  })
  const req = {
    method: request.method,
    url: '/api/' + route + url.search,
    headers: { ...Object.fromEntries(request.headers), host: url.host },
    socket: { remoteAddress: client },
  }
  const owner = record?.state.space.users.find((u) => u.role === 'Owner')
  const operatorId = record?.state.accounts.find((a) => a.id === owner?.id)?.serviceId
  const app = createTeamHandler({
    getOrigin: () => url.origin,
    secure: url.protocol === 'https:',
    sendMail: options.sendMail,
    initialState: record?.state ?? { space: null, accounts: [], invites: [], revision: '' },
    runtime: record?.runtime,
    backupAt: () => record?.backupAt ?? null,
    operatorId,
    cloud: options,
    accountLimit: options.accountLimit,
    serverLimit: options.serverLimit,
  })
  const abort = () => res.emit('close')
  request.signal.addEventListener('abort', abort, { once: true })
  try {
    await app.handler(req, res)
  } finally {
    request.signal.removeEventListener('abort', abort)
  }
  requireThat(status && body, 'Respons layanan tidak tersedia.', 503)
  requireThat(Buffer.byteLength(body) < 4400000, 'Data ruang terlalu besar. Hubungi pemilik ruang.', 413)
  const result = new Response(body, { status, headers })
  return { record: options.create && !result.ok ? null : app.snapshot(), result }
}

// Deliver only after committing the workspace. Remove expired subscriptions
// only if another request has not replaced them in the meantime.
async function deliverAlerts(store, id, jobs) {
  const stale = new Map()
  async function run() {
    while (jobs.length) {
      const { key, session, push, send } = jobs.shift()
      await send()
      if (!session.push) stale.set(key, push)
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, jobs.length) }, run))
  if (!stale.size) return
  await store.mutate(id, async (record) => {
    for (const [key, session] of record.runtime.sessions) {
      const expired = stale.get(key)
      if (
        expired &&
        session.push?.subscription.endpoint === expired.subscription.endpoint &&
        session.push.last === expired.last
      )
        delete session.push
    }
    return { record }
  })
}

export function createCloudApp({
  env = process.env,
  database,
  sendMail = createMailer(env),
  waitUntil,
} = {}) {
  let store = database
  let pushPromise
  const setupCode = env.TEAMOUR_SETUP_CODE?.trim()
  const cron = env.CRON_SECRET?.trim()
  const backup = !!cron && cron.length >= 16
  const ai = !!env.DATTIO_API_KEY?.trim()
  const previewDisabled = env.VERCEL_ENV === 'preview' && env.TEAMOUR_ALLOW_PREVIEW !== '1'
  function pushConfig(origin) {
    const contact =
      env.TEAMOUR_PUSH_CONTACT?.trim() ||
      (env.GMAIL_USER?.trim() ? 'mailto:' + env.GMAIL_USER.trim() : origin)
    if (env.TEAMOUR_PUSH_PUBLIC && env.TEAMOUR_PUSH_PRIVATE)
      return {
        TEAMOUR_PUSH_PUBLIC: env.TEAMOUR_PUSH_PUBLIC,
        TEAMOUR_PUSH_PRIVATE: env.TEAMOUR_PUSH_PRIVATE,
        TEAMOUR_PUSH_CONTACT: contact,
      }
    return (pushPromise ??= store
      .getPushKeys(generateVAPIDKeys)
      .then((keys) => ({
        TEAMOUR_PUSH_PUBLIC: keys.publicKey,
        TEAMOUR_PUSH_PRIVATE: keys.privateKey,
        TEAMOUR_PUSH_CONTACT: contact,
      }))
      .catch((error) => {
        pushPromise = undefined
        throw error
      }))
  }

  return async function handle(request) {
    let route
    try {
      const url = new URL(request.url)
      route = getPath(url)
      const method = request.method
      if (!['GET', 'POST', 'PUT'].includes(method)) return json({ error: 'Metode tidak tersedia.' }, 405)
      const config = method === 'GET' && route === 'config'
      const health = method === 'GET' && route === 'health'
      function unavailable(issue) {
        return config
          ? json({
              ready: false,
              issue,
              registration: 'closed',
              ai: false,
              mail: false,
              push: false,
              backup: false,
            })
          : json({ ok: false, error: 'Layanan tim belum tersedia. Periksa konfigurasi Vercel.' }, 503)
      }
      if (previewDisabled) return unavailable('preview_disabled')
      if (env.VERCEL && url.protocol !== 'https:') return unavailable('settings')
      if (env.TEAMOUR_ORIGIN && env.TEAMOUR_ORIGIN.trim() !== url.origin) return unavailable('settings')
      const accountLimit = Number(env.TEAMOUR_CHAT_PER_ACCOUNT || 60),
        serverLimit = Number(env.TEAMOUR_CHAT_PER_SERVER || 600)
      if ([accountLimit, serverLimit].some((n) => !Number.isSafeInteger(n) || n < 1 || n > 1000000))
        return unavailable('settings')
      if (setupCode && (setupCode.length < 16 || setupCode.length > 128))
        return unavailable('setup_code')
      if (route === 'backup') {
        if (
          !backup ||
          method !== 'GET' ||
          !matches(request.headers.get('authorization'), 'Bearer ' + cron)
        )
          return json({ error: 'Tidak diizinkan.' }, 401)
      }
      if (store === undefined) store = connectedStore(env)
      if (!store) return unavailable('database_missing')
      await store.init()
      if (route === 'backup') return json({ ok: true, saved: await store.backup() })
      const push = await pushConfig(url.origin)
      if (config || health) {
        const empty = await store.isEmpty()
        const registration = setupCode ? (empty ? 'private' : 'closed') : 'public'
        const flags = {
          mail: !!sendMail,
          push: !!push.TEAMOUR_PUSH_PUBLIC,
          backup: true,
          scheduledBackup: backup,
        }
        return json(
          config ? { ...flags, ready: true, registration, ai } : { ...flags, ok: true, chat: ai },
        )
      }
      const payload = await readPayload(request, url, route)
      const client = digest(
        request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() || 'local',
      )
      const token = (request.headers.get('cookie') ?? '').match(
        /(?:^|;\s*)teamour_session=([\w-]{43})(?:;|$)/,
      )?.[1]
      const key = digest(token || '')
      const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
      const auth = [
        'login',
        'register',
        'request-reset',
        'confirm-email',
        'confirm-change',
        'reset-password',
      ].includes(route)
      if (auth) {
        requireThat(method === 'POST', 'Gunakan formulir akun.', 405)
        requireThat(
          await store.throttle('access/' + client, 30, 60),
          'Tunggu satu menit sebelum mencoba lagi.',
          429,
        )
      }
      let id,
        create = false
      if (route === 'register' && payload.token === undefined) {
        if (setupCode)
          requireThat(matches(payload.setupCode, setupCode), 'Kode penyiapan tidak sesuai.', 403)
        requireThat(
          await store.throttle('signup/' + client, 10, 3600),
          'Batas pendaftaran tercapai. Coba lagi nanti.',
          429,
        )
        requireThat(
          email.length <= 254 &&
            /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) &&
            !/[\p{Cc}\p{Bidi_Control}]/u.test(email),
          'Periksa alamat email.',
          400,
        )
        id = randomUUID()
        create = true
      } else if (route === 'login' || route === 'request-reset') {
        if (route === 'request-reset' && !sendMail)
          return json({ error: 'Layanan email belum diaktifkan.' }, 503)
        id = email.length <= 254 && email ? await store.findEmail(email) : null
        if (!id) return route === 'login' ? invalidLogin() : json(null)
      } else if (auth) {
        if (typeof payload.token !== 'string' || payload.token.length !== 43) return invalidLink()
        id = await store.findLink(digest(payload.token))
        if (!id) return invalidLink()
      } else {
        id = token ? await store.findSession(key) : null
        if (!id) {
          if (method === 'GET' && route === 'session') return json(null)
          if (method === 'POST' && route === 'logout')
            return json(null, 200, {
              'Set-Cookie': 'teamour_session=; Max-Age=0; HttpOnly; Path=/; Secure; SameSite=Strict',
            })
          return json({ error: 'Silakan masuk kembali.' }, 401)
        }
      }
      const jobs = []
      const options = {
        payload,
        create,
        push,
        sendMail,
        accountLimit,
        serverLimit,
        enqueue: (job) => jobs.push(job),
      }
      const execute = (record) => dispatch(record, options, request, url, route, client)
      if (method === 'GET') return (await execute(await store.read(id))).result
      if (['chat', 'chat-models', 'project-advice', 'project-advice-models'].includes(route)) {
        const record = await store.read(id)
        const user = record?.runtime.sessions.find(([hash]) => hash === key)?.[1]?.id
        const member = record?.state.accounts.find((a) => a.id === user)
        requireThat(member, 'Silakan masuk kembali.', 401)
        requireThat(ai, 'Layanan percakapan belum aktif. Gunakan Lokal.', 503)
        requireThat(member.verifiedAt, 'Verifikasi email di Profil saya sebelum menggunakan AI daring.')
        const advice = route === 'project-advice'
        requireThat(
          await store.throttle(route + '/' + member.serviceId, advice ? 1 : 6, 60),
          'Tunggu satu menit sebelum mencoba lagi.',
          429,
        )
        // Reserve usage atomically, but release the row before contacting the model.
        options.reserve = async (ops, me, sessionKey, revision) => {
          const limit = serverLimit
          const now = Math.floor(Date.now() / 1000)
          requireThat(
            await store.throttle('ai-total/' + Math.floor(now / day), limit, day - (now % day)),
            'Kuota AI hari ini telah habis.',
            429,
          )
          await store.mutate(id, async (current) => {
            validateSession(current, sessionKey, me, revision)
            current.state.usage = ops.reserve(current.state, me)
            return { record: current }
          })
        }
        const sent = await execute(record)
        if (sent.result.ok) validateSession(await store.read(id), key, member, record.state.revision)
        return sent.result
      }
      const result = await store.mutate(id, execute, { create, onlyIfEmpty: create && !!setupCode })
      if (result.ok && jobs.length) {
        const delivery = deliverAlerts(store, id, jobs).catch(() =>
          console.warn('Notifikasi perangkat tertunda.'),
        )
        if (waitUntil) waitUntil(delivery)
        else await delivery
      }
      return result
    } catch (error) {
      if (error instanceof RequestError || error instanceof CloudStoreError)
        return json({ error: error.message }, error.status || error.statusCode || 400)
      if (route === 'config')
        return json({
          ready: false,
          registration: 'closed',
          issue: 'database_unavailable',
          mail: false,
          ai: false,
          push: false,
          backup: false,
        })
      return json({ error: 'Layanan belum siap. Periksa sambungan dan konfigurasi server.' }, 503)
    }
  }
}
