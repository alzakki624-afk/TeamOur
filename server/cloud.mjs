import { attachDatabasePool } from '@vercel/functions'
import { cloudMail } from './cloud-mail.mjs'
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { EventEmitter } from 'node:events'
import pg from 'pg'
import { generateVAPIDKeys } from 'web-push'
import { createTeamHandler, derive } from './team-handler.mjs'
import { RequestError, requireThat } from './access.mjs'
import { createCloudStore, CloudStoreError } from './cloud-store.mjs'
import { createMailer } from './mailer.mjs'
import { dattioConfig } from './dattio.mjs'
import { manageSite, siteAccess, siteReference } from './site-admin.mjs'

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

const routes = {
  GET: new Set([
    'session',
    'memberships',
    'admin',
    'site-admin',
    'site-audit',
    'device-alerts',
    'support',
    'backup',
    'health',
    'config',
  ]),
  POST: new Set([
    'admin/access',
    'admin/resolve',
    'site-admin',
    'site-maintenance',
    'site-accounts/list',
    'site-accounts',
    'site-inbox/list',
    'site-inbox',
    'site-support/list',
    'site-support',
    'appearance',
    'change-email',
    'chat',
    'chat-models',
    'confirm-change',
    'confirm-email',
    'device-alerts',
    'invite',
    'invite-email',
    'join',
    'switch-space',
    'create-space',
    'login',
    'logout',
    'notices',
    'personal-plan',
    'project-advice',
    'project-advice-models',
    'register',
    'request-reset',
    'reset-password',
    'support',
    'verify-email',
  ]),
  PUT: new Set(['workspace']),
}
const envLimit = (value, fallback, max) => {
  const n = Number(value?.trim() || fallback)
  return Number.isSafeInteger(n) && n >= 1 && n <= max ? n : fallback
}
const tooBusy = () =>
  json({ error: 'Server sedang sibuk. Coba lagi sebentar.' }, 503, { 'Retry-After': '5' })

// Keep password work outside transactions. The handler checks the salt again under the write lock.
let deriving = 0
async function credentials(password, salt = randomBytes(32).toString('base64url')) {
  requireThat(
    typeof password === 'string' && password.length >= 12 && password.length <= 256,
    'Gunakan kata sandi 12 sampai 256 karakter.',
    400,
  )
  requireThat(deriving < 20, 'Proses masuk sedang ramai. Silakan coba lagi.', 503)
  deriving++
  try {
    return { salt, hash: await derive(password, salt) }
  } finally {
    deriving--
  }
}

function connectionStatus(env) {
  const connectionString = env.DATABASE_URL?.trim() || env.POSTGRES_URL?.trim()
  if (!connectionString || !URL.canParse(connectionString)) return {}
  const host = new URL(connectionString).hostname
  return host.endsWith('.neon.tech') ? { pooled: host.split('.')[0].endsWith('-pooler') } : {}
}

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
    max: envLimit(env.TEAMOUR_DB_POOL_MAX, 6, 20),
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 8000,
    allowExitOnIdle: true,
  })
  if (env.VERCEL) attachDatabasePool(pool)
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
  const max =
    (route === 'chat'
      ? 2560
      : route === 'workspace'
        ? 4096
        : ['notices', 'personal-plan'].includes(route)
          ? 512
          : 32) * 1024
  requireThat(
    Number(request.headers.get('content-length') || 0) <= max,
    'Data terlalu besar. Gunakan tautan.',
    413,
  )
  requireThat(request.body, 'Isi permintaan kosong.', 400)
  const stream = request.body.getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await stream.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await stream.cancel().catch(() => {})
      throw new RequestError(413, 'Data terlalu besar. Gunakan tautan.')
    }
    chunks.push(value)
  }
  const raw = Buffer.concat(chunks, size)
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
  if (status === 429 && !headers.has('Retry-After')) headers.set('Retry-After', '60')
  if (status === 503 && !headers.has('Retry-After')) headers.set('Retry-After', '5')
  const result = new Response(body, { status, headers })
  return { record: result.ok && request.method !== 'GET' ? app.snapshot() : null, result }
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
  const dattio = dattioConfig(env)
  const ai = !!dattio.token
  const hasSiteAccess = siteAccess(env)
  const signupLimit =
    env.TEAMOUR_SIGNUPS_PER_HOUR?.trim() === '0' ? 0 : envLimit(env.TEAMOUR_SIGNUPS_PER_HOUR, 60, 2000)
  const previewDisabled = env.VERCEL_ENV === 'preview' && env.TEAMOUR_ALLOW_PREVIEW !== '1'
  async function pushConfig(origin) {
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
      if (!Object.hasOwn(routes, method)) return json({ error: 'Metode tidak tersedia.' }, 405)
      if (!routes[method].has(route)) return json({ error: 'Alamat layanan tidak ditemukan.' }, 404)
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
      const needPush = config || health || route === 'device-alerts' || route === 'workspace'
      const push = needPush
        ? await pushConfig(url.origin).catch(() => {
            console.warn('Konfigurasi notifikasi belum tersedia.')
            return {}
          })
        : {}
      if (config || health) {
        const { paused } = await store.registrationState()
        const registration =
          !signupLimit || paused
            ? 'closed'
            : setupCode
              ? config && (await store.isEmpty())
                ? 'private'
                : 'closed'
              : 'public'
        const flags = {
          mail: !!sendMail,
          push: !!push.TEAMOUR_PUSH_PUBLIC,
          backup: true,
          scheduledBackup: backup,
          ...connectionStatus(env),
        }
        return json(
          config
            ? { ...flags, ready: true, registration, ai, multiWorkspace: true }
            : { ...flags, ok: true, chat: ai },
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
          await store.throttle('access/' + client, 900, 60),
          'Tunggu satu menit sebelum mencoba lagi.',
          429,
        )
      }
      if (route === 'login' || route === 'request-reset' || route === 'register') {
        requireThat(
          email.length <= 254 &&
            /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) &&
            !/[\p{Cc}\p{Bidi_Control}]/u.test(email),
          'Periksa alamat email.',
          400,
        )
        const limit = route === 'request-reset' ? 3 : route === 'register' ? 6 : 12
        requireThat(
          await store.throttle(route + '/' + email, limit, 60),
          'Tunggu satu menit sebelum mencoba lagi.',
          429,
        )
      }
      let id,
        proof,
        sessionRecord,
        create = false
      if (route === 'register' && payload.token === undefined) {
        requireThat(
          signupLimit > 0 && !(await store.registrationState()).paused,
          'Pendaftaran ruang baru dijeda. Gunakan undangan atau masuk ke akun Anda.',
          403,
        )
        if (setupCode)
          requireThat(matches(payload.setupCode, setupCode), 'Kode penyiapan tidak sesuai.', 403)
        requireThat(
          await store.throttle('signup/' + client, signupLimit, 3600),
          'Batas pendaftaran tercapai. Coba lagi nanti.',
          429,
        )
        id = randomUUID()
        create = true
      } else if (route === 'login' || route === 'request-reset') {
        if (route === 'request-reset' && !sendMail)
          return json({ error: 'Layanan email belum diaktifkan.' }, 503)
        id = await store.findEmail(email)
        if (route === 'login') {
          const row = id ? await store.read(id) : null
          const salt = row?.state.accounts.find((a) => a.email === email)?.salt
          proof = await credentials(payload.password, salt)
        }
        if (!id) return route === 'login' ? invalidLogin() : json(null)
      } else if (auth) {
        if (typeof payload.token !== 'string' || payload.token.length !== 43) return invalidLink()
        id = await store.findLink(digest(payload.token))
        if (!id) return invalidLink()
      } else {
        if (token && route === 'session') {
          const poll = await store.pollSession(key, {
            user: url.searchParams.get('user'),
            revision: url.searchParams.get('revision'),
            personal: url.searchParams.get('personal'),
            loadChanges: true,
          })
          if (poll?.unchanged) return json({ unchanged: true })
          id = poll?.id
          sessionRecord = poll?.record
        } else id = token ? await store.findSession(key) : null
        if (!id) {
          if (method === 'GET' && route === 'session') return json(null)
          if (method === 'POST' && route === 'logout')
            return json(null, 200, {
              'Set-Cookie': 'teamour_session=; Max-Age=0; HttpOnly; Path=/; Secure; SameSite=Strict',
            })
          return json({ error: 'Silakan masuk kembali.' }, 401)
        }
      }
      if (route.startsWith('site-')) {
        return json(
          await manageSite({
            route,
            store,
            id,
            key,
            method,
            payload,
            hasAccess: hasSiteAccess,
            canChange: signupLimit > 0 && !setupCode,
            services: {
              mail: !!sendMail,
              ai,
              scheduledBackup: backup,
              pooled: connectionStatus(env).pooled === true,
              accountLimit,
              serverLimit,
              signupLimit,
            },
          }),
        )
      }
      if (route === 'memberships') {
        const directory = await store.directory(id, key)
        return json({
          ...directory,
          canCreate: !!signupLimit && !setupCode && !(await store.registrationState()).paused,
        })
      }
      let source, reference, authenticatedProof
      if (route === 'register') {
        if (!create) {
          const destination = await store.read(id)
          const invite = destination?.state.invites.find(
            (i) => i.token === digest(payload.token) && i.until > Date.now(),
          )
          requireThat(
            invite?.email === email,
            'Email tidak cocok atau undangan sudah tidak berlaku.',
            400,
          )
          source = await store.findEmail(email)
          if (source) {
            const home = await store.read(source)
            const account = home?.state.accounts.find((a) => a.email === email && !a.linked)
            authenticatedProof = await credentials(payload.password, account?.salt)
          } else if (payload.existing === true || invite.existing) {
            await credentials(payload.password)
            return invalidLogin()
          }
        }
        if (!source) proof = await credentials(payload.password)
      }
      if (['join', 'switch-space', 'create-space'].includes(route)) {
        source = id
        requireThat(
          await store.throttle('membership/' + key, 30, 60),
          'Tunggu satu menit sebelum mencoba lagi.',
          429,
        )
        if (route === 'create-space') {
          requireThat(signupLimit > 0 && !setupCode, 'Pendaftaran ruang baru dijeda.', 403)
          requireThat(
            await store.throttle('signup/' + client, signupLimit, 3600),
            'Batas pendaftaran tercapai. Coba lagi nanti.',
            429,
          )
          id = randomUUID()
          create = true
        } else if (route === 'join' && payload.token !== undefined) {
          if (typeof payload.token !== 'string' || payload.token.length !== 43) return invalidLink()
          id = await store.findLink(digest(payload.token))
          if (!id) return invalidLink()
        } else {
          requireThat(
            typeof payload.id === 'string' && /^[0-9a-f-]{36}$/.test(payload.id),
            'Pilih ruang kerja.',
            400,
          )
          id = payload.id
          if (route === 'join') {
            requireThat(
              typeof payload.reference === 'string' && /^[0-9a-f-]{36}$/.test(payload.reference),
              'Pilih undangan.',
              400,
            )
            reference = payload.reference
          }
        }
      }
      const mail = cloudMail(sendMail)
      const jobs = []
      const options = {
        hasSiteAccess,
        siteHelp: hasSiteAccess.enabled,
        siteReference,
        payload,
        create,
        push,
        credentials: proof,
        sendMail: mail.enqueue,
        accountLimit,
        serverLimit,
        enqueue: (job) => jobs.push(job),
      }
      if (source) {
        return await store.move(
          { source, target: id, create, key, proof: authenticatedProof, email, userId: payload.userId },
          async (destination, account, member) => {
            if (route === 'switch-space') {
              const target = destination.state.accounts.find(
                (a) => a.serviceId === account.serviceId && !a.suspendedAt,
              )
              requireThat(target, 'Anda tidak memiliki akses ke ruang ini.', 403)
              return dispatch(
                destination,
                { ...options, enterId: target.id },
                request,
                url,
                'enter-space',
                client,
              )
            }
            const identity = {
              serviceId: account.serviceId,
              verifiedAt: account.verifiedAt,
              name: member.name,
            }
            return dispatch(
              destination,
              {
                ...options,
                identity,
                reference,
                payload: { ...payload, name: member.name, email: account.email },
              },
              request,
              url,
              'register',
              client,
            )
          },
        )
      }
      const execute = (record) => dispatch(record, options, request, url, route, client)
      if (method === 'GET') return (await execute(sessionRecord ?? (await store.read(id)))).result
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
          // Reject a spent account before reserving a slot in the global budget.
          ops.reserve(record.state, me)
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
        options.dattio = dattio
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
      return await mail.complete(store, id, result, waitUntil)
    } catch (error) {
      if (error instanceof RequestError || error instanceof CloudStoreError) {
        const status = error.status || error.statusCode || 400
        return json(
          { error: error.message },
          status,
          status === 503
            ? { 'Retry-After': '5' }
            : status === 429
              ? { 'Retry-After': String(error.retryAfter || 60) }
              : {},
        )
      }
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
      return tooBusy()
    }
  }
}
