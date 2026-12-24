import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { requestChange, signature } from '../src/community/requests.ts'
import { applyWorkspace, view } from './access.mjs'
import { today } from '../src/model.ts'
import { start } from './main.mjs'
import { accountLinks } from './account-links.mjs'
import { operationalService } from './operations.mjs'

const password = () => randomBytes(24).toString('base64url')
function browser(origin) {
  let cookie = ''
  return async (path, payload, status = 200) => {
    const res = await fetch(origin + '/api/' + path, {
      method: payload ? (path === 'workspace' ? 'PUT' : 'POST') : 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-TeamOur': 'app',
        Origin: origin,
        Cookie: cookie,
      },
      body: payload && JSON.stringify(payload),
    })
    const result = await res.json()
    assert.equal(res.status, status, path + ' ' + (result?.error ?? ''))
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
    return result
  }
}
function update(snapshot, change) {
  const space = structuredClone(snapshot.data.spaces[0])
  change(space)
  return { space, revision: snapshot.data.revision, userId: snapshot.userId }
}
test('Kuota harian terpisah per akun dan server, bertahan setelah mulai ulang dan berganti hari', () => {
  let time = Date.UTC(2026, 5, 18, 23, 59)
  const service = () => operationalService({ accountLimit: 2, serverLimit: 3, now: () => time })
  const a = { id: 'a', serviceId: 'one' },
    b = { id: 'b', serviceId: 'two' }
  const state = { accounts: [a, b] }
  const send = (account) => {
    state.usage = service().reserve(structuredClone(state), account)
  }
  send(a)
  send(a)
  assert.throws(() => send(a), { status: 429, retryAfter: 60 })
  send(b)
  assert.throws(() => send(b), { status: 429, retryAfter: 60 })
  time += 60000
  send(b)
  assert.equal(state.usage.total, 1)
  assert.deepEqual(state.usage.rows, [{ id: 'two', count: 1 }])
})

test('Layanan tim memisahkan operator, dukungan pribadi dan undangan dengan jalur manual', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'teamour-service-'))
  const sent = []
  let unavailable = false
  const sendMail = async (message) => {
    if (unavailable) throw Error('offline')
    sent.push(message)
  }
  let service = await start({ directory, port: 0, sendMail })
  const close = () => new Promise((resolve) => service.server.close(resolve))
  t.after(async () => {
    await close()
    await rm(directory, { recursive: true, force: true })
  })
  let owner = browser(service.origin)
  const credentials = { email: 'dina@example.org', password: password() }
  assert.deepEqual(await owner('health'), { ok: true })
  await owner('admin', undefined, 401)
  const initial = await owner('register', {
    ...credentials,
    token: service.setup,
    name: 'Dina',
    workspace: 'Ruang rahasia',
    type: 'Umum',
  })
  await owner('request-reset', { email: credentials.email })
  assert.equal(sent.length, 0)
  await owner('admin', undefined, 403)
  const first = { id: 'nina', name: 'Nina', email: 'nina@example.org', role: 'Member', capacity: 8 }
  await owner(
    'workspace',
    update(initial, (space) => space.users.push(first)),
  )
  const request = { id: first.id, email: first.email, deliver: true }
  await owner('invite', { ...request, email: 'salah@example.org' }, 409)
  unavailable = true
  const fallback = await owner('invite', request)
  assert.equal(fallback.status.delivery, 'manual')
  unavailable = false
  const delivered = await owner('invite', request)
  assert.equal(delivered.status.delivery, 'accepted')
  assert.equal(sent[0].purpose, 'invite')
  assert.equal(sent[0].to, first.email)
  assert.equal(sent.shift().url, delivered.url)
  const register = { email: first.email, password: password() }
  const token = (invitation) => new URL(invitation.url).hash.split('=')[1]
  const guest = browser(service.origin)
  await guest('register', { ...register, token: token(fallback) }, 400)
  await guest('register', { ...register, token: token(delivered) })
  await guest('register', { ...register, token: token(delivered) }, 400)
  const raw = await readFile(join(directory, 'workspace.json'), 'utf8')
  assert.ok(!raw.includes(token(delivered)))
  const operatorId = JSON.parse(raw).accounts[0].serviceId
  await close()
  service = await start({ directory, port: 0, sendMail, operatorId })
  owner = browser(service.origin)
  assert.equal((await owner('login', credentials)).accountInfo.operator, false)
  await owner('admin', undefined, 403)
  await owner('verify-email', {})
  await owner('confirm-email', { token: token(sent.shift()) })
  assert.equal((await owner('session')).accountInfo.operator, true)
  const member = browser(service.origin)
  await member('login', register)
  await member('admin', undefined, 403)
  const report = { userId: first.id, topic: 'Asisten', message: 'Kolom pesan tertutup.' }
  await member('support', { ...report, userId: initial.userId }, 409)
  await member('support', report)
  assert.equal((await owner('support')).tickets.length, 0)
  const board = await owner('admin')
  assert.equal(board.users.length, 2)
  assert.equal(board.work[0].name, 'Dina')
  assert.equal(board.tickets[0].name, 'Nina')
  assert.doesNotMatch(
    JSON.stringify(board),
    /Ruang rahasia|example\.org|serviceId|password|hash|salt|messages|projects/,
  )
  const reply = { id: board.tickets[0].id, reply: 'Perbarui peramban.', userId: initial.userId }
  await member('admin/resolve', { ...reply, userId: first.id }, 403)
  await owner('admin/resolve', reply)
  await owner('admin/resolve', reply, 409)
  assert.equal((await member('support')).tickets[0].reply, reply.reply)
  const access = {
    id: first.id,
    userId: initial.userId,
    confirm: first.name,
    suspend: true,
    reason: 'Perangkat hilang',
  }
  await member('admin/access', { ...access, userId: first.id }, 403)
  await owner('admin/access', { ...access, id: initial.userId }, 403)
  await owner('admin/access', { ...access, confirm: 'salah' }, 400)
  await owner('admin/access', access)
  await owner('admin/access', access, 409)
  assert.equal(await member('session'), null)
  await member('login', register, 403)
  await owner('admin/access', { ...access, suspend: false, reason: 'Perangkat sudah kembali' })
  assert.equal((await owner('admin')).decisions.length, 2)
  assert.equal((await member('login', register)).userId, first.id)
})
test('two sessions, invitations, project isolation, optimistic conflicts and persistence', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'teamour-test-'))
  const service = await start({ port: 0, directory })
  let server = service.server
  const stop = () => new Promise((resolve) => server.close(resolve))
  t.after(async () => {
    await stop()
    await rm(directory, { recursive: true, force: true })
  })
  const owner = browser(service.origin)
  const member = browser(service.origin)
  const ownerLogin = { email: 'sari@example.org', password: password() }
  const initial = await owner('register', {
    ...ownerLogin,
    token: service.setup,
    name: 'Sari',
    workspace: 'Roti',
    type: 'Usaha',
  })
  const id = initial.userId
  const user = { id: 'test', name: 'Ali', role: 'Member', capacity: 20, email: 'ali@example.org' }
  const project = {
    name: 'Roti',
    description: '',
    manager: id,
    status: 'Aktif',
    milestones: [],
    priority: 'Sedang',
    start: '2026-12-01',
    due: '2026-12-07',
  }
  const before = await owner(
    'workspace',
    update(initial, (s) => {
      s.users.push(user)
      s.projects.push(
        { ...project, id: 'visible', members: [id, user.id] },
        { ...project, id: 'private', members: [id] },
      )
    }),
  )
  function assign(s) {
    s.tasks.push({
      id: 'job',
      projectId: 'visible',
      title: 'Siapkan adonan',
      description: '',
      assignee: user.id,
      reviewer: id,
      priority: 'Sedang',
      hours: 2,
      start: project.start,
      due: project.due,
      status: 'Belum mulai',
      required: true,
      progress: 0,
      deps: [],
      milestone: '',
      updated: Date.now(),
      comments: [],
    })
  }
  await owner('workspace', update(before, assign), 403)
  assert.deepEqual(before.pending, [user.id])
  const invite = async () => new URL((await owner('invite', { id: user.id })).url).hash.split('=')[1]
  const credentials = { email: user.email, password: password() }
  const staleLink = await invite()
  const corrected = 'corrected-team@example.org'
  await owner('invite-email', { id: user.id, previous: user.email, email: 'invalid' }, 400)
  await owner('invite-email', { id: user.id, previous: user.email, email: corrected })
  await owner('invite-email', { id: user.id, previous: user.email, email: 'stale@example.org' }, 409)
  await owner('invite-email', { id: user.id, previous: corrected, email: user.email })
  await member('register', { ...credentials, token: staleLink }, 400)
  const cancelled = await invite()
  assert.ok((await owner('session')).invitationLog[user.id].issuedAt)
  await owner('invite', { id: user.id, cancel: true })
  assert.ok((await owner('session')).invitationLog[user.id].revokedAt)
  await member('register', { ...credentials, token: cancelled }, 400)
  const activation = { ...credentials, token: await invite() }
  const joined = await member('register', activation)
  await owner('invite-email', { id: user.id, previous: user.email, email: corrected }, 409)
  await member('invite-email', { id: user.id, previous: user.email, email: corrected }, 403)
  await member('register', activation, 400)
  await member('invite', { id: user.id }, 403)
  assert.deepEqual(
    joined.data.spaces[0].projects.map((p) => p.id),
    ['visible'],
  )
  await member(
    'workspace',
    update(joined, (s) => (s.users[1].role = 'Project Manager')),
    403,
  )
  await owner(
    'workspace',
    update(await owner('session'), (s) => {
      assign(s)
      s.tasks.push({ ...s.tasks[0], id: 'second', title: 'Siapkan loyang' })
      s.events.push({
        id: 'prepared',
        userId: id,
        projectId: 'visible',
        taskId: 'job',
        kind: 'Tugas',
        text: 'menambahkan tugas',
        at: Date.now(),
        readBy: [id],
      })
    }),
  )
  const change = update(await member('session'), (s) =>
    Object.assign(s.tasks[0], { status: 'Dikerjakan', progress: 50, updated: Date.now() }),
  )
  await member('workspace', change)
  await member('workspace', change, 409)
  await owner(
    'workspace',
    update(before, (s) => (s.name = 'Nama lama')),
    409,
  )
  const beforeRead = await owner('session')
  const plan = { userId: user.id, spaceId: joined.data.spaces[0].id, day: today() }
  const empty = { revision: '', enabled: false, ids: [] }
  const order = ['second', 'job']
  const saveOrder = { ...plan, update: { revision: '', enabled: true, ids: order } }
  assert.deepEqual(await member('personal-plan', plan), empty)
  await member('personal-plan', { ...plan, spaceId: 'other' }, 403)
  await member('personal-plan', { ...plan, day: 'invalid' }, 400)
  await owner('personal-plan', plan, 403)
  await owner('personal-plan', saveOrder, 403)
  await owner('personal-plan', { ...saveOrder, userId: id }, 400)
  await member('personal-plan', { ...plan, update: { ...saveOrder.update, ids: ['job', 'job'] } }, 400)
  const savedPlan = await member('personal-plan', saveOrder)
  assert.deepEqual(savedPlan.ids, order)
  assert.equal(savedPlan.enabled, true)
  const phone = browser(service.origin)
  await phone('login', credentials)
  assert.deepEqual(await phone('personal-plan', plan), savedPlan)
  assert.deepEqual((await phone('personal-plan', { ...plan, day: today(1) })).ids, [])
  await phone('personal-plan', saveOrder, 409)
  assert.deepEqual(await owner('personal-plan', { ...plan, userId: id }), empty)
  assert.deepEqual(await owner('session'), beforeRead)
  const personal = await member('notices', {
    userId: user.id,
    spaceId: joined.data.spaces[0].id,
    update: {
      changes: [],
      due: [],
      add: [],
      remove: [],
      prefs: [{ key: 'digest', value: true }],
    },
  })
  assert.equal(personal.data.revision, beforeRead.data.revision)
  const concurrent = await owner(
    'workspace',
    update(beforeRead, (s) => {
      s.description = 'Pekerjaan baru'
    }),
  )
  assert.equal(concurrent.data.spaces[0].users[1].notifications.digest, true)
  assert.deepEqual(await phone('personal-plan', plan), savedPlan)
  const current = await owner('session')
  assert.deepEqual(
    current.invitationLog[user.id].history.map((h) => h.action),
    ['Dibuat', 'Email diperbarui', 'Email diperbarui', 'Dibuat', 'Dicabut', 'Dibuat', 'Diaktifkan'],
  )
  assert.ok(current.invitationLog[user.id].activatedAt)
  assert.equal(current.invitationLog[user.id].revokedAt, undefined)
  assert.equal(current.accountInfo.mailEnabled, false)
  await owner('verify-email', {}, 503)
  assert.equal(current.data.spaces[0].tasks[0].progress, 50)
  assert.equal(current.data.spaces[0].projects.length, 2)
  assert.deepEqual(current.pending, [])
  const ownerDelay = Date.now() + 3_600_000
  await owner('notices', {
    userId: id,
    spaceId: joined.data.spaces[0].id,
    update: {
      changes: [{ id: 'prepared', until: ownerDelay }],
      due: [],
      add: [],
      remove: [],
      prefs: [{ key: 'digest', value: true }],
    },
  })
  const memberView = await member('session')
  assert.equal(memberView.data.spaces[0].users[0].notifications, undefined)
  assert.deepEqual(memberView.data.spaces[0].events[0].readBy, [])
  assert.equal(memberView.data.spaces[0].events[0].snoozed, undefined)
  const memberDelay = ownerDelay + 3_600_000
  const seen = await member('notices', {
    userId: user.id,
    spaceId: joined.data.spaces[0].id,
    update: {
      changes: [{ id: 'prepared', read: true, until: memberDelay }],
      due: [],
      add: [],
      remove: [],
      prefs: [],
    },
  })
  assert.deepEqual(seen.data.spaces[0].events[0].readBy, [user.id])
  assert.deepEqual(seen.data.spaces[0].events[0].snoozed, { [user.id]: memberDelay })
  const changedProfile = await member(
    'workspace',
    update(memberView, (s) => {
      s.users[1].name = 'Ali Nugraha'
      s.users[1].skills = ['Desain']
    }),
  )
  assert.equal(changedProfile.data.spaces[0].users[1].name, 'Ali Nugraha')
  assert.equal(changedProfile.data.spaces[0].users[0].notifications, undefined)
  assert.deepEqual(changedProfile.data.spaces[0].events[0].readBy, [user.id])
  assert.deepEqual(changedProfile.data.spaces[0].events[0].snoozed, { [user.id]: memberDelay })
  const preserved = (await owner('session')).data.spaces[0]
  assert.equal(preserved.users[0].notifications.digest, true)
  assert.deepEqual(preserved.events[0].readBy, [id, user.id])
  assert.deepEqual(preserved.events[0].snoozed, { [id]: ownerDelay, [user.id]: memberDelay })
  await member('logout', {})
  assert.equal(await member('session'), null)
  await member('workspace', change, 401)
  await member('personal-plan', plan, 401)
  await stop()
  const restart = await start({ port: 0, directory })
  server = restart.server
  assert.equal(restart.setup, null)
  const nextDevice = browser(restart.origin)
  const again = await nextDevice('login', credentials)
  assert.equal(again.userId, user.id)
  assert.equal(again.data.spaces[0].users[1].name, 'Ali Nugraha')
  assert.deepEqual(again.data.spaces[0].users[1].skills, ['Desain'])
  assert.equal(again.data.spaces[0].users[1].notifications.digest, true)
  assert.equal(again.data.spaces[0].tasks[0].progress, 50)
  assert.deepEqual(await nextDevice('personal-plan', plan), savedPlan)
  await nextDevice('personal-plan', {
    ...plan,
    update: { revision: savedPlan.revision, enabled: false, ids: [] },
  })
  const disabled = await nextDevice('personal-plan', plan)
  assert.equal(disabled.enabled, false)
  assert.deepEqual(disabled.ids, [])
})

test('Penggantian email perlu kata sandi dan konfirmasi alamat baru, lalu mengakhiri sesi lama', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'teamour-address-'))
  const sent = []
  const { server, origin, setup } = await start({
    port: 0,
    directory,
    sendMail: async (mail) => sent.push(mail),
  })
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  })
  const owner = browser(origin)
  const other = browser(origin)
  const credentials = { email: 'awal@example.org', password: password() }
  const { userId } = await owner('register', {
    ...credentials,
    token: setup,
    name: 'Rani',
    workspace: 'Kas',
    type: 'Usaha',
  })
  const change = { userId, password: credentials.password, email: 'baru@example.org' }
  const key = () => new URL(sent.shift().url).hash.split('=')[1]
  await owner('change-email', change, 403)
  await owner('verify-email', {})
  await other('confirm-email', { token: key() })
  await other('change-email', change, 401)
  await owner('change-email', { ...change, password: password() }, 401)
  await owner('change-email', { ...change, email: credentials.email }, 409)
  assert.equal(sent.length, 0)
  await owner('change-email', change)
  assert.equal(sent[0].to, change.email)
  assert.equal(sent[0].purpose, 'change')
  const token = key()
  await other('login', credentials)
  await other('confirm-email', { token }, 400)
  await other('confirm-change', { token, email: 'salah@example.org' }, 400)
  assert.equal((await owner('session')).data.spaces[0].users[0].email, credentials.email)
  const confirm = { token, email: change.email.toUpperCase() }
  await other('confirm-change', confirm)
  await other('confirm-change', confirm, 400)
  assert.equal(await owner('session'), null)
  assert.equal(await other('session'), null)
  await owner('login', credentials, 401)
  const result = await owner('login', { email: change.email, password: credentials.password })
  assert.equal(result.data.spaces[0].users[0].email, change.email)
  assert.equal(result.userId, userId)
  assert.ok(result.accountInfo.verifiedAt)
})

test('Tautan verifikasi dan pemulihan memakai pengirim uji tanpa menghubungi layanan luar', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'teamour-mail-'))
  const delivered = []
  let unavailable = true
  const { server, origin, setup } = await start({
    port: 0,
    directory,
    sendMail: async (mail) => {
      if (unavailable) throw Error('Offline')
      delivered.push(mail)
    },
  })
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  })
  const owner = browser(origin),
    other = browser(origin)
  const credentials = { email: 'rani@example.org', password: password() }
  const initial = await owner('register', {
    ...credentials,
    token: setup,
    name: 'Rani',
    workspace: 'Kas',
    type: 'Organisasi',
  })
  assert.equal(initial.accountInfo.mailEnabled, true)
  await owner(
    'workspace',
    update(initial, (space) =>
      space.users.push({
        id: 'invitee',
        role: 'Member',
        name: 'Adi',
        capacity: 25,
        email: 'adi@example.org',
      }),
    ),
  )
  await owner('verify-email', {}, 503)
  unavailable = false
  await other('request-reset', { email: 'adi@example.org' })
  assert.equal(delivered.length, 0)
  await owner('verify-email', {})
  const readMail = (purpose) => {
    const mail = delivered.shift()
    assert.equal(mail.purpose, purpose)
    assert.equal(mail.to, credentials.email)
    const url = new URL(mail.url)
    assert.equal(url.origin, origin)
    return url.hash.split('=')[1]
  }
  const verification = readMail('verify')
  await other('confirm-email', { token: verification })
  await other('confirm-email', { token: verification }, 400)
  assert.ok((await owner('session')).accountInfo.verifiedAt)
  await other('request-reset', { email: credentials.email })
  const token = readMail('recover')
  const next = password()
  await other('reset-password', { token, password: next })
  await other('reset-password', { token, password: password() }, 400)
  assert.equal(await owner('session'), null)
  assert.equal(
    (await owner('login', { email: credentials.email, password: next })).userId,
    initial.userId,
  )
})

test('Tautan dibatasi waktu dan pengiriman gagal tidak menghasilkan tiket', async () => {
  let now = 0
  const account = { id: 'u', email: 'uji@example.org' }
  const origin = 'http://127.0.0.1'
  let code,
    failure = true
  const links = accountLinks(
    async ({ url }) => {
      code = new URL(url).hash.split('=')[1]
      if (failure) throw new Error('Offline')
    },
    () => now,
  )
  assert.equal(await links.request(account, 'recover', origin), false)
  assert.equal(links.claim(code, 'recover', [account]), undefined)
  failure = false
  assert.equal(await links.request(account, 'recover', origin), true)
  now = 15 * 60 * 1000
  assert.equal(links.claim(code, 'recover', [account]), undefined)
})
test('Cadangan yang gagal dipulihkan tidak menimpa salinan hari yang sama', async (t) => {
  const { saveSnapshot, inspectSnapshot } = await import('./snapshots.mjs')
  const directory = await mkdtemp(join(tmpdir(), 'teamour-slot-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const space = reviewFixture()
  const workspace = {
    space,
    revision: '1',
    accounts: [{ id: 'owner', email: space.users[0].email, hash: 'test', salt: 'test' }],
  }
  const source = join(directory, 'workspace.json')
  await writeFile(source, JSON.stringify(workspace))
  const slot = await saveSnapshot(directory, new Date('2026-12-17T09:00:00Z'))
  const saved = await readFile(slot, 'utf8')
  Object.assign(space.tasks[0], { status: 'Terverifikasi', progress: 100 })
  space.evidence = []
  await writeFile(source, JSON.stringify(workspace))
  await assert.rejects(saveSnapshot(directory, new Date('2026-12-24T09:00:00Z')), /Bukti yang diterima/)
  assert.equal(await readFile(slot, 'utf8'), saved)
  assert.equal((await inspectSnapshot(slot)).evidence, 1)
})

test('Pemulihan layanan menolak verifikasi tanpa bukti wajib sebelum membuat ruang', async (t) => {
  const { restoreSnapshot } = await import('./snapshots.mjs')
  const directory = await mkdtemp(join(tmpdir(), 'teamour-evidence-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const space = reviewFixture()
  Object.assign(space.tasks[0], { status: 'Terverifikasi', progress: 100 })
  space.evidence = []
  const source = join(directory, 'copy.json')
  await writeFile(
    source,
    JSON.stringify({
      space,
      revision: '1',
      savedAt: new Date().toISOString(),
      accounts: [{ id: 'owner', email: space.users[0].email, hash: 'test', salt: 'test' }],
    }),
  )
  await assert.rejects(restoreSnapshot(source, join(directory, 'restored')), /Bukti yang diterima/)
})

function reviewFixture() {
  const owner = { id: 'owner', name: 'Eka', email: 'eka@example.org', role: 'Owner', capacity: 32 }
  const users = [
    owner,
    { ...owner, id: 'manager', role: 'Project Manager', email: 'andi@example.org', name: 'Andi' },
    { ...owner, id: 'member', role: 'Member', email: 'citra@example.org', name: 'Citra' },
  ]
  const project = {
    id: 'p',
    name: 'Tinjauan',
    description: '',
    start: today(-1),
    due: today(5),
    manager: 'manager',
    members: users.map((u) => u.id),
    priority: 'Tinggi',
    status: 'Aktif',
    milestones: [],
  }
  const task = {
    id: 'a',
    title: 'Konsep',
    description: '',
    projectId: 'p',
    start: today(),
    due: today(2),
    updated: Date.now(),
    assignee: 'member',
    reviewer: 'manager',
    status: 'Ditinjau',
    progress: 90,
    hours: 2,
    priority: 'Sedang',
    required: true,
    deps: [],
    comments: [],
  }
  const proof = {
    id: 'submission',
    userId: 'member',
    type: 'Tautan',
    taskId: 'a',
    description: 'Konsep pertama',
    at: Date.now(),
    url: 'https://example.org/1',
    priorProgress: 60,
    status: 'Menunggu',
  }
  return {
    id: 'contoh',
    type: 'Usaha',
    name: 'Contoh',
    description: '',
    users,
    projects: [project],
    tasks: [task],
    events: [],
    risks: {},
    evidence: [proof],
  }
}
test('Anggota membuat proyek dan menugaskan rekan tanpa mengubah akses proyek lain', () => {
  const db = reviewFixture()
  const [owner, manager, member] = db.users
  const second = { ...member, id: 'second', name: 'Ayu', email: 'ayu@example.org' }
  db.users.push(second)
  const ids = new Set(db.users.map((u) => u.id))
  const draft = structuredClone(view(db, member))
  draft.projects.unshift({
    ...draft.projects[0],
    id: 'baru',
    name: 'Pameran',
    manager: member.id,
    members: [member.id, second.id],
    createdBy: member.id,
  })
  draft.events.push({
    id: 'start',
    userId: member.id,
    kind: 'Proyek',
    text: 'membuat proyek Pameran',
    readBy: [member.id],
    projectId: 'baru',
    at: Date.now(),
  })
  const created = applyWorkspace(db, member, draft, ids)
  assert.equal(view(created, manager).projects.length, 1)
  assert.equal(view(created, owner).projects.length, 2)
  assert.equal(view(created, second).projects[0].id, 'baru')
  assert.equal(view(created, second).projects.length, 1)
  const edit = structuredClone(view(created, member))
  edit.projects[0].name = 'Pameran foto'
  edit.tasks.push({
    ...edit.tasks[0],
    id: 'b',
    projectId: 'baru',
    reviewer: member.id,
    assignee: second.id,
    progress: 0,
    status: 'Belum mulai',
  })
  const saved = applyWorkspace(created, member, edit, ids)
  assert.equal(view(saved, second).tasks[0].reviewer, member.id)
  assert.equal(view(saved, member).projects[0].name, 'Pameran foto')
  assert.equal(saved.users.find((u) => u.id === member.id).role, 'Member')
  for (const modify of [
    (s) => {
      s.projects[1].name = 'Terlarang'
    },
    (s) => {
      s.projects[1].createdBy = member.id
      s.projects[1].manager = member.id
    },
    (s) => {
      s.tasks[0].title = 'Terlarang'
    },
    (s) => {
      s.users[2].role = 'Project Manager'
    },
    (s) => {
      s.tasks.push({ ...s.tasks[1], id: 'c', projectId: 'p', assignee: owner.id, reviewer: manager.id })
    },
  ]) {
    const changed = structuredClone(view(saved, member))
    modify(changed)
    assert.throws(() => applyWorkspace(saved, member, changed, ids))
  }
  const secondEdit = structuredClone(view(saved, second))
  secondEdit.projects[0].name = 'Terlarang'
  assert.throws(() => applyWorkspace(saved, second, secondEdit, ids), /hanya menjadi anggota/)
})
test('Biaya khusus pengelola dan suara tiap anggota terpisah saat membaca dan menyimpan', () => {
  const db = reviewFixture()
  const [, manager, member] = db.users
  const second = { ...member, id: 'second', name: 'Ayu', email: 'ayu@example.org' }
  db.users.push(second)
  db.projects[0].members.push(second.id)
  const ids = new Set(db.users.map((u) => u.id))
  const record = { namespace: 'operations', projectId: 'p', by: manager.id, updatedAt: Date.now() }
  const prices = { ...record, id: 'price', value: { audience: 'managers', price: 520000 } }
  const ballot = (by) => ({
    ...record,
    namespace: 'operations-response',
    id: 'vote-' + by,
    by,
    value: { vote: 'setuju' },
  })
  db.records = [prices, ballot(second.id)]
  const own = view(db, member)
  assert.deepEqual(own.records, [])
  const forged = structuredClone(own)
  forged.records.push(ballot(second.id))
  assert.throws(() => applyWorkspace(db, member, forged, ids))
  forged.records = [{ ...prices, by: member.id }]
  assert.throws(() => applyWorkspace(db, member, forged, ids))
  own.records.push(ballot(member.id))
  const voted = applyWorkspace(db, member, own, ids)
  assert.deepEqual(
    view(voted, member).records.map((r) => r.id),
    ['vote-member'],
  )
  assert.deepEqual(
    view(voted, second).records.map((r) => r.id),
    ['vote-second'],
  )
  const changed = structuredClone(view(voted, manager))
  assert.equal(changed.records.length, 3)
  changed.records.find((r) => r.id === 'price').value.price = 440000
  const revised = applyWorkspace(voted, manager, changed, ids)
  assert.equal(revised.records.find((r) => r.id === 'price').value.price, 440000)
  const invalid = structuredClone(view(revised, manager))
  invalid.records.find((r) => r.id === 'vote-member').value.vote = 'tolak'
  assert.throws(() => applyWorkspace(revised, manager, invalid, ids))
})
test('Pemulihan tugas memelihara utas asli tanpa menganggap komentar lama sebagai baru', () => {
  const db = reviewFixture()
  db.evidence = []
  const task = db.tasks.pop()
  task.status = 'Dikerjakan'
  task.comments = [
    { id: 'ask', text: 'Siap?', kind: 'Pertanyaan', at: Date.now(), userId: 'manager' },
    { id: 'answer', replyTo: 'ask', kind: 'Balasan', text: 'Siap', at: Date.now(), userId: 'member' },
  ]
  db.cancelled = [{ task, by: 'manager', at: Date.now(), reason: 'Tunda' }]
  const next = structuredClone(db)
  next.tasks.push(next.cancelled.pop().task)
  const ids = new Set(db.users.map((u) => u.id))
  assert.deepEqual(applyWorkspace(db, db.users[0], next, ids).tasks[0].comments, task.comments)
  next.tasks[0].comments[0].text = 'Tidak sesuai'
  assert.throws(() => applyWorkspace(db, db.users[0], next, ids))
})
test('Beban privat menghitung proyek tersembunyi ketika menilai simulasi', () => {
  const db = reviewFixture(),
    [owner, pm, b] = db.users,
    ids = new Set(db.users.map((u) => u.id))
  b.capacity = 14
  db.evidence = []
  const task = db.tasks[0]
  Object.assign(task, {
    assignee: owner.id,
    start: today(),
    due: today(6),
    hours: 6,
    progress: 0,
    status: 'Belum mulai',
  })
  db.projects[0].due = today(6)
  db.projects.push({
    ...db.projects[0],
    id: 'other',
    name: 'Lain',
    manager: owner.id,
    members: [owner.id, b.id],
  })
  db.tasks.push({
    ...task,
    id: 'otherjob',
    projectId: 'other',
    assignee: b.id,
    reviewer: owner.id,
    hours: 10,
  })
  const next = structuredClone(view(db, pm))
  assert.deepEqual(
    next.projects.map((p) => p.id),
    ['p'],
  )
  assert.ok(next.hiddenLoad[b.id])
  next.tasks[0].assignee = b.id
  next.events = [
    {
      id: 'move',
      at: Date.now(),
      kind: 'Tugas',
      projectId: 'p',
      text: 'mengalihkan',
      userId: pm.id,
      taskId: task.id,
      readBy: [pm.id],
      simulated: true,
    },
  ]
  assert.throws(() => applyWorkspace(db, pm, next, ids), /Jadwal penerima/)
})
test('Tugas selesai menerima catatan ketika pelaksana sudah keluar', () => {
  const db = reviewFixture(),
    [owner, pm, b] = db.users,
    ids = new Set([owner.id, pm.id])
  db.formerUsers = [db.users.pop()]
  db.projects[0].members = db.projects[0].members.filter((id) => id !== b.id)
  Object.assign(db.tasks[0], { status: 'Terverifikasi', progress: 100 })
  db.evidence[0].status = 'Diterima'
  const next = structuredClone(db)
  next.tasks[0].comments.push({ text: 'Terima kasih', userId: owner.id, at: Date.now() })
  assert.equal(applyWorkspace(db, owner, next, ids).tasks[0].comments.length, 1)
})
test('Profil mandiri tidak dapat mengubah kolega, peran, email atau kapasitas', () => {
  const db = reviewFixture()
  const accounts = new Set(db.users.map((user) => user.id))
  for (const me of db.users) {
    const apply = (change) => {
      const next = structuredClone(view(db, me))
      change(
        next.users.find((user) => user.id === me.id),
        next.users.find((user) => user.id !== me.id),
      )
      return applyWorkspace(db, me, next, accounts)
    }
    const result = apply((user) => {
      user.name = 'Sari Putri'
      user.bio = 'Perancang produk'
    })
    assert.equal(result.users.find((u) => u.id === me.id).bio, 'Perancang produk')
    assert.throws(
      () =>
        apply((_, other) => {
          other.bio = 'Editor'
        }),
      { status: 403 },
    )
    assert.throws(
      () =>
        apply((user) => {
          user.bio = 'a'.repeat(161)
        }),
      { status: 400 },
    )
    assert.equal(result.users.find((u) => u.id === me.id).name, 'Sari Putri')
    for (const photo of [
      'https://example.org/photo.jpg',
      'data:image/jpeg;base64,/9j/2Q==',
      'x'.repeat(33000),
    ])
      assert.throws(
        () =>
          apply((user) => {
            user.photo = photo
          }),
        { status: 400 },
      )
    assert.throws(
      () =>
        apply((user) => {
          user.name = 'A'.repeat(61)
        }),
      { status: 400 },
    )
    assert.throws(
      () =>
        apply((user) => {
          user.skills = ['A'.repeat(41)]
        }),
      { status: 400 },
    )
    if (me.role === 'Owner') continue
    assert.throws(
      () =>
        apply((_, other) => {
          other.name = 'X'
        }),
      { status: 403 },
    )
    assert.throws(
      () =>
        apply((user) => {
          user.capacity = 42
        }),
      { status: 403 },
    )
    assert.throws(
      () =>
        apply((user) => {
          user.email = 'other@example.org'
        }),
      { status: 403 },
    )
    db.archived = true
    const archived = apply((user) => {
      user.skills = ['Fotografi']
    })
    assert.deepEqual(archived.users.find((u) => u.id === me.id).skills, ['Fotografi'])
    delete db.archived
  }
})

test('Preferensi notifikasi rekan tidak ikut dikirim atau tertimpa saat anggota menyimpan', () => {
  const db = reviewFixture()
  const [owner, , member] = db.users
  owner.notifications = { digest: true }
  member.notifications = { digest: true }
  const changes = structuredClone(view(db, member))
  assert.equal(changes.users[0].notifications, undefined)
  assert.deepEqual(changes.users[2].notifications, member.notifications)
  changes.users[2].notifications.digest = false
  const result = applyWorkspace(db, member, changes, new Set(db.users.map((u) => u.id)))
  assert.equal(result.users[0].notifications.digest, true)
  assert.equal(result.users[2].notifications.digest, false)
})

test('Pengajuan cuti dan pergantian koordinator diperiksa di server', () => {
  const db = reviewFixture(),
    [owner, pm, b] = db.users,
    ids = new Set(db.users.map((u) => u.id))
  const request = { type: 'Cuti', id: 'cuti', by: b.id, start: today(), end: today(2), hours: 0 }
  const draft = structuredClone(view(db, b))
  requestChange(draft, b, request)
  const sent = applyWorkspace(db, b, draft, ids)
  const approved = structuredClone(sent)
  requestChange(approved, owner, {
    ...request,
    result: 'Disetujui',
    decidedBy: owner.id,
    decidedAt: Date.now(),
  })
  const ready = applyWorkspace(sent, owner, approved, ids)
  assert.equal(ready.users[2].unavailable.length, 3)
  const transfer = {
    type: 'Serah terima',
    id: 'ganti',
    from: pm.id,
    by: pm.id,
    to: owner.id,
    start: today(),
    projectId: 'p',
    work: signature(ready, 'p', pm.id),
  }
  const offer = structuredClone(view(ready, pm))
  requestChange(offer, pm, transfer)
  const offered = applyWorkspace(ready, pm, offer, ids)
  const agreed = structuredClone(offered)
  requestChange(agreed, owner, {
    ...transfer,
    result: 'Disetujui',
    decidedBy: owner.id,
    decidedAt: Date.now(),
  })
  const done = applyWorkspace(offered, owner, agreed, ids)
  assert.equal(done.projects[0].manager, owner.id)
  assert.equal(done.tasks[0].reviewer, owner.id)
})
test('Delegasi sementara memberi peninjau pengganti keputusan pada versi yang ditugaskan', () => {
  const initial = reviewFixture()
  const [owner, manager] = initial.users
  const ids = new Set([owner.id, manager.id])
  const assigned = structuredClone(initial)
  assigned.tasks[0].delegation = {
    by: manager.id,
    to: owner.id,
    evidenceId: 'submission',
    until: today(1),
    reason: 'Tugas luar',
  }
  const delegated = applyWorkspace(initial, manager, assigned, ids)
  const missing = structuredClone(delegated)
  missing.projects[0].members = missing.projects[0].members.filter((id) => id !== owner.id)
  assert.throws(() => applyWorkspace(delegated, manager, missing, ids), /peninjau/)
  const accepted = structuredClone(delegated)
  delete accepted.tasks[0].delegation
  Object.assign(accepted.tasks[0], { status: 'Terverifikasi', progress: 100, verifiedAt: Date.now() })
  Object.assign(accepted.evidence[0], { status: 'Diterima', reviewer: owner.id, reviewedAt: Date.now() })
  assert.equal(applyWorkspace(delegated, owner, accepted, ids).evidence[0].reviewer, owner.id)
})
test('Pengelola dengan akses anggota dapat menjawab sebutan pada proyek rekan', () => {
  const db = reviewFixture()
  const [owner, pm] = db.users
  db.projects[0].memberOnly = [pm.id]
  db.projects[0].manager = owner.id
  const task = db.tasks[0]
  task.reviewer = owner.id
  const accounts = new Set(db.users.map((u) => u.id))
  task.comments = [
    {
      id: 'question',
      userId: owner.id,
      text: 'Cocok?',
      at: Date.now(),
      mentions: [pm.id],
      kind: 'Pertanyaan',
    },
  ]
  const changed = structuredClone(view(db, pm))
  changed.tasks[0].comments.push({
    id: 'reply',
    userId: pm.id,
    text: 'Ya',
    at: Date.now(),
    replyTo: 'question',
    kind: 'Balasan',
  })
  assert.equal(applyWorkspace(db, pm, changed, accounts).tasks[0].comments.length, 2)
  changed.projects[0].name = 'Rencana baru'
  assert.throws(() => applyWorkspace(db, pm, changed, accounts), /hanya menjadi anggota/)
})
test('Koreksi persetujuan wajib beralasan dan terkunci ketika tugas berikutnya sudah dimulai', () => {
  const initial = reviewFixture()
  const [owner, manager] = initial.users
  const ids = new Set([owner.id, manager.id])
  Object.assign(initial.tasks[0], { status: 'Terverifikasi', progress: 100, verifiedAt: Date.now() })
  Object.assign(initial.evidence[0], {
    status: 'Diterima',
    reviewer: manager.id,
    reviewedAt: Date.now(),
  })
  const revised = structuredClone(initial)
  delete revised.tasks[0].verifiedAt
  Object.assign(revised.tasks[0], { status: 'Perlu revisi', progress: 60, revisionPending: true })
  Object.assign(revised.evidence[0], {
    status: 'Perlu revisi',
    note: 'Koreksi persetujuan · Warna keliru',
  })
  revised.events = [
    {
      id: 'event',
      taskId: 'a',
      projectId: 'p',
      evidenceId: 'submission',
      kind: 'Bukti',
      text: 'Koreksi. Warna keliru',
      userId: manager.id,
      at: Date.now(),
      readBy: [manager.id],
    },
  ]
  assert.equal(applyWorkspace(initial, manager, revised, ids).tasks[0].status, 'Perlu revisi')
  const next = { ...initial.tasks[0], id: 'b', deps: ['a'], status: 'Dikerjakan', progress: 10 }
  for (const space of [initial, revised]) space.tasks.push(next)
  assert.throws(() => applyWorkspace(initial, manager, revised, ids), /sudah dimulai/)
})

test('Salinan layanan dipulihkan pada direktori baru tanpa menimpa akun sebelumnya', async (t) => {
  const { saveSnapshot, restoreSnapshot, inspectSnapshot } = await import('./snapshots.mjs')
  const directory = await mkdtemp(join(tmpdir(), 'teamour-restore-'))
  const source = await start({ port: 0, directory })
  const servers = [source.server]
  t.after(async () => {
    for (const server of servers) await new Promise((resolve) => server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  })
  const account = { email: 'restore@example.org', password: password() }
  const registered = await browser(source.origin)('register', {
    ...account,
    name: 'Tara',
    workspace: 'Koperasi',
    type: 'Usaha',
    token: source.setup,
  })
  const file = await saveSnapshot(directory)
  const restored = join(directory, 'restored')
  await restoreSnapshot(file, restored)
  await assert.rejects(restoreSnapshot(file, restored), { code: 'EEXIST' })
  const preview = await start({ port: 0, directory: restored })
  servers.push(preview.server)
  const session = await browser(preview.origin)('login', account)
  assert.equal(session.userId, registered.userId)
  assert.equal(session.data.spaces[0].name, 'Koperasi')
  assert.notEqual(session.data.revision, registered.data.revision)
  const old = JSON.parse(await readFile(file, 'utf8'))
  delete old.accounts[0].serviceId
  delete old.snapshotVersion
  const legacy = join(directory, 'old.json')
  await writeFile(legacy, JSON.stringify(old))
  const before = await readFile(legacy, 'utf8')
  const target = join(directory, 'legacy')
  const report = await inspectSnapshot(legacy)
  assert.deepEqual(await restoreSnapshot(legacy, target), report)
  assert.equal(report.from, 1)
  assert.equal(report.to, 2)
  assert.equal(report.idsToAssign, 1)
  assert.equal((await inspectSnapshot(file)).idsToAssign, 0)
  assert.equal(await readFile(legacy, 'utf8'), before)
  const upgraded = await start({ port: 0, directory: target })
  servers.push(upgraded.server)
  const restoredSession = await browser(upgraded.origin)('login', account)
  assert.equal(restoredSession.accountInfo.operator, false)
  assert.equal(restoredSession.userId, registered.userId)
  assert.equal(restoredSession.data.spaces[0].id, session.data.spaces[0].id)
  const corrupt = join(directory, 'duplicate.json')
  await writeFile(corrupt, JSON.stringify({ ...old, accounts: [...old.accounts, ...old.accounts] }))
  await assert.rejects(restoreSnapshot(corrupt, join(directory, 'rejected')), /ganda/)
  await writeFile(corrupt, JSON.stringify({ ...old, snapshotVersion: 900 }))
  await assert.rejects(inspectSnapshot(corrupt), /Versi/)
})
