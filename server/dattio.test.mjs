import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { start } from './main.mjs'
import { catalog, counts, modelNames, requestAdvice, requestChat, summaryService } from './dattio.mjs'
const mocked = (json) => new Response(JSON.stringify(json))
const token = 'local-fixture'
const name = 'DeepSeek V4 Pro'
const model = 'deepseek-v4-pro'
const data = [{ id: model }, { id: 'glm-5.3' }]
const response = { model, choices: [{ message: { content: 'Tinjau bukti terlebih dahulu.' } }] }
const messages = [{ role: 'user', content: 'Bagaimana cara mengatur jadwal?' }]
const screenshot = {
  kind: 'image',
  name: 'Rahasia.png',
  size: 1200,
  dataUrl: 'data:image/jpeg;base64,' + btoa('\xff\xd8\xff\xe0\x00\x02\xff\xd9'),
}
const document = { kind: 'text', name: 'Rahasia.txt', size: 12, text: 'Agenda rapat' }
const member = { id: 'a', role: 'Member' }
const lead = { ...member, role: 'Project Manager' }
const example = {
  projects: [{ id: 'one', members: ['a'], name: 'Private Plan' }],
  tasks: [
    { projectId: 'one', title: 'Private Note', status: 'Ditinjau' },
    { projectId: 'two', status: 'Terhambat' },
  ],
}

test('Tidak ada model pengganti dan pemeriksaan katalog tidak membawa kunci', async () => {
  let calls = 0
  const request = async (url, init) => {
    assert.equal(url, 'https://api.dattioai.com/v1/models')
    assert.equal(init.headers, undefined)
    calls++
    return mocked({ data: [{ id: 'auto' }] })
  }
  assert.ok((await catalog(request)).models.every((m) => m.id === null))
  await assert.rejects(() => requestAdvice('contoh', { name, token, request }), /tidak tersedia/)
  assert.equal(calls, 2)
})

test('Saran proyek dengan pilihan manual hanya menerima nama dari daftar model', async () => {
  assert.deepEqual(modelNames, [name, 'GLM 5.3', 'Kimi K2.8'])
  for (const choice of ['auto', 'glm-5.3', undefined, 42, ['GLM 5.3'], 'DeepSeek V4 Pro Pro']) {
    await assert.rejects(
      () => requestAdvice('contoh', { name: choice, token, request: () => assert.fail() }),
      /diizinkan/,
    )
  }
})

test('ID ambigu, varian dan duplikat tidak dapat dipakai', async () => {
  for (const items of [
    [model, model],
    [model, name],
    ['deepseek-v4-pro-flash', 'glm-5.3-test'],
    ['Gemini 4', 'GPT 6'],
  ]) {
    const result = await catalog(async () => mocked({ data: items.map((id) => ({ id })) }))
    assert.ok(result.models.every((m) => m.id === null))
  }
  await assert.rejects(() => catalog(async () => mocked({ data: [{}, ...data] })), /tidak terbaca/)
})

test('Hanya ID model pilihan yang muncul persis di katalog diteruskan', async () => {
  for (const id of ['glm-5.3', 'GLM 5.3']) {
    const request = async (url, init) => {
      if (url.endsWith('/models')) return mocked({ data: [{ id: model }, { id }] })
      assert.equal(JSON.parse(init.body).model, id)
      assert.equal(init.headers.Authorization, 'Bearer ' + token)
      return mocked({ ...response, model: id })
    }
    const result = await requestAdvice('contoh', { name: 'GLM 5.3', token, request })
    assert.equal(result.model, 'GLM 5.3')
    assert.equal(result.text, response.choices[0].message.content)
  }
})

test('Batal sebelum mengirim hitungan bila data atau sesi berubah saat membaca katalog', async () => {
  const request = async (url) => {
    assert.ok(url.endsWith('/models'))
    return mocked({ data })
  }
  const check = () => {
    throw Error('Data berubah.')
  }
  await assert.rejects(
    () => summaryService({ token, request })(example, lead, 'one', name, check),
    /berubah/,
  )
})

test('Kunci kosong dan jawaban dari model berbeda dihentikan', async () => {
  await assert.rejects(
    () => requestAdvice('contoh', { name, token: '', request: () => assert.fail() }),
    /belum diatur/,
  )
  for (const item of [
    { ...response, model: 'auto' },
    { ...response, model: 'glm-5.3' },
    { ...response, choices: [{ message: { content: token } }] },
  ]) {
    const request = async (url) => mocked(url.endsWith('models') ? { data } : item)
    await assert.rejects(() => requestAdvice('contoh', { name, token, request }), /tidak sesuai/)
  }
})
test('Saran hanya memakai hitungan proyek yang dikelola dan dibatasi per menit', async () => {
  let sent = 0
  const request = async (url, options) => {
    if (url.endsWith('models')) return mocked({ data })
    const body = JSON.parse(options.body)
    assert.doesNotMatch(options.body, /Private|local-fixture/)
    assert.equal(body.model, model)
    assert.equal(
      body.messages[1].content,
      'Jumlah tugas proyek saat ini per status ' + JSON.stringify(counts(example.tasks.slice(0, 1))),
    )
    sent++
    return mocked(response)
  }
  let now = 0
  const ask = summaryService({ token, request, clock: () => now })
  await assert.rejects(() => ask(example, member, 'one', name))
  await assert.rejects(() => ask(example, lead, 'two', name))
  await assert.rejects(() =>
    ask({ ...example, projects: [{ ...example.projects[0], memberOnly: ['a'] }] }, lead, 'one', name),
  )
  assert.equal(sent, 0)
  assert.equal((await ask(example, lead, 'one', name)).model, name)
  now = 1
  await assert.rejects(() => ask(example, lead, 'one', 'GLM 5.3'), /menit/)
  assert.equal(sent, 1)
  now = 60000
  await ask(example, lead, 'one', name)
  assert.equal(sent, 2)
})

test('Percakapan membatasi riwayat, hitungan, dan pintasan di baris terakhir', async () => {
  const turns = Array.from({ length: 11 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: 'Pesan ' + i,
    extra: 'Rahasia',
  }))
  let answer = 'Buka Ruang kerja \u2014 pilih jadwal.\r\n[AKSI:workspace]'
  const request = async (url, init) => {
    if (url.endsWith('/models')) return mocked({ data })
    const body = JSON.parse(init.body)
    assert.equal(body.model, model)
    assert.equal(body.messages.length, 10)
    assert.equal(body.messages[0].role, 'system')
    assert.match(body.messages[0].content, /"total":2/)
    assert.deepEqual(body.messages[1], { role: 'user', content: 'Pesan 2' })
    assert.equal(body.messages.at(-1).content, 'Pesan 10')
    assert.doesNotMatch(init.body, /Rahasia|Private|local-fixture/)
    return mocked({ model, choices: [{ message: { content: answer } }] })
  }
  const ask = () =>
    requestChat(turns, {
      token,
      name,
      request,
      stats: { ...counts(example.tasks), extra: 'Rahasia' },
    })
  assert.deepEqual(await ask(), {
    model: name,
    text: 'Buka Ruang kerja - pilih jadwal.',
    action: 'workspace',
  })
  for (const action of ['constructor', 'other', 'projects/one', 'my\u2014tasks']) {
    answer = 'Jawaban.\n[AKSI:' + action + ']'
    assert.deepEqual(await ask(), { model: name, text: 'Jawaban.' })
  }
  answer = 'Buka proyek. [AKSI:projects]'
  assert.equal((await ask()).action, undefined)
  answer = '[AKSI:dashboard]'
  await assert.rejects(ask, /tidak sesuai/)
})

test('Pesan kosong, peran terlarang, dan pesan berlebih ditolak sebelum memanggil penyedia', async () => {
  const options = { token, name, request: () => assert.fail() }
  for (const input of [
    [],
    [null],
    [{ role: 'system', content: 'Teks' }, ...messages],
    [{ role: 'assistant', content: 'Teks' }],
    [{ role: 'user', content: ' ' }],
    [{ role: 'user', content: 'a'.repeat(6001) }],
    [{ role: 'user', content: 'sk-' + 'x'.repeat(30) }],
    [{ role: 'assistant', content: 'a'.repeat(6001) }, ...messages],
  ])
    await assert.rejects(() => requestChat(input, options), /percakapan/)
  await assert.rejects(() => requestChat(messages, { ...options, name: 'auto' }), /diizinkan/)
  await assert.rejects(
    () => requestChat(messages, { ...options, stats: { total: 'Rahasia' } }),
    /Hitungan/,
  )
})

test('Model otomatis dipilih dari katalog sesuai jenis berkas tanpa pengiriman ganda', async () => {
  for (const [ids, attachments, expected] of [
    [[model, 'glm-5.3', 'kimi-k2.8'], [], model],
    [['glm-5.3', 'kimi-k2.8'], [document], 'glm-5.3'],
    [['kimi-k2.8', model, 'mimo-v2.6-pro'], [screenshot], 'kimi-k2.8'],
    [[model, 'mimo-v2.6-pro'], [document, screenshot], 'mimo-v2.6-pro'],
    [['glm-5.3-flash', 'glm-5.3'], [screenshot], 'glm-5.3-flash'],
  ]) {
    let calls = 0
    const request = async (url, init) => {
      if (url.endsWith('/models')) {
        assert.equal(init.headers, undefined)
        return mocked({ data: ids.map((id) => ({ id })) })
      }
      ++calls
      const body = JSON.parse(init.body)
      assert.equal(body.model, expected)
      assert.doesNotMatch(init.body, /Rahasia|local-fixture/)
      assert.equal(init.headers.Authorization, 'Bearer ' + token)
      assert.equal(init.redirect, 'error')
      assert.equal(body.messages[1].content, 'Halo')
      const content = body.messages.at(-1).content
      if (attachments.includes(screenshot)) {
        assert.deepEqual(content[1], { type: 'image_url', image_url: { url: screenshot.dataUrl } })
        assert.equal(content[0].type, 'text')
      } else assert.equal(typeof content, 'string')
      const text = typeof content === 'string' ? content : content[0].text
      assert.ok(text.startsWith(messages[0].content))
      assert.equal(text.includes(document.text), attachments.includes(document))
      return mocked({ model: expected, choices: [{ message: { content: 'Siap.\n[AKSI:reports]' } }] })
    }
    const history = [
      { role: 'user', content: 'Halo' },
      { role: 'assistant', content: 'Hai' },
      ...messages,
    ]
    const result = await requestChat(history, { token, request, attachments })
    assert.equal(result.model.toLowerCase().replaceAll(' ', '-'), expected)
    assert.equal(result.text, 'Siap.')
    assert.equal(result.action, attachments.length ? undefined : 'reports')
    assert.equal(calls, 1)
  }
})

test('Berkas tidak valid ditolak sebelum membuka koneksi', async () => {
  for (const attachments of [
    null,
    {},
    [null],
    [document, document, document, document],
    [{ ...document, kind: 'video' }],
    [{ ...document, text: ' ' }],
    [{ ...document, text: 'a'.repeat(12001) }],
    [{ ...document, text: 'sk-' + 'x'.repeat(30) }],
    [{ ...document, name: 'halaman\npribadi' }],
    [{ ...document, size: 8388609 }],
    [{ ...screenshot, dataUrl: 'https://example.org/photo.jpeg' }],
    [{ ...screenshot, dataUrl: screenshot.dataUrl.slice(0, -4) }],
    [{ ...screenshot, dataUrl: screenshot.dataUrl + 'x'.repeat(600000) }],
  ]) {
    await assert.rejects(
      () => requestChat(messages, { token, request: () => assert.fail(), attachments }),
      /Lampiran/,
    )
  }
})

test('Gambar tidak pernah dikirim ke model teks dan pesan gagal tidak diulang otomatis', async () => {
  let posts = 0
  const request = async (url) => {
    if (url.endsWith('/models')) return mocked({ data })
    ++posts
    return new Response('', { status: 429 })
  }
  await assert.rejects(
    () => requestChat(messages, { token, request, attachments: [screenshot] }),
    /gambar/,
  )
  await assert.rejects(
    () => requestChat(messages, { name, token, request, attachments: [screenshot] }),
    /diizinkan/,
  )
  assert.equal(posts, 0)
  await assert.rejects(() => requestChat(messages, { token, request }), /Tunggu/)
  assert.equal(posts, 1)
})

test('Rute saran dan percakapan memeriksa akses, revisi, model dan kuota', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'teamour-advice-'))
  const server = await start({ port: 0, directory })
  const prior = process.env.DATTIO_API_KEY
  t.after(async () => {
    if (prior === undefined) delete process.env.DATTIO_API_KEY
    else process.env.DATTIO_API_KEY = prior
    await new Promise((resolve) => server.server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  })
  process.env.DATTIO_API_KEY = token
  const local = fetch
  let calls = 0
  let sent
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'https://api.dattioai.com/v1/models')
      return mocked({ data: [{ id: model }, { id: 'mimo-v2.6-pro' }] })
    assert.equal(url, 'https://api.dattioai.com/v1/chat/completions')
    sent = JSON.parse(init.body)
    assert.equal(init.headers.Authorization, 'Bearer ' + token)
    assert.equal(sent.model, Array.isArray(sent.messages.at(-1).content) ? 'mimo-v2.6-pro' : model)
    calls++
    return mocked({ ...response, model: sent.model })
  })
  let cookie = ''
  async function send(path, payload, status = 200) {
    const res = await local(server.origin + '/api/' + path, {
      method: path === 'workspace' ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-TeamOur': 'app',
        Origin: server.origin,
        Cookie: cookie,
      },
      body: JSON.stringify(payload),
    })
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
    const result = await res.json()
    assert.equal(res.status, status, result?.error)
    return result
  }
  await send('project-advice-models', {}, 401)
  await send('chat-models', {}, 401)
  await send('chat', {}, 401)
  const owner = await send('register', {
    email: 'sari@example.org',
    password: 'contoh-account-local-only',
    token: server.setup,
    name: 'Sari',
    workspace: 'Roti',
    type: 'Usaha',
  })
  const space = owner.data.spaces[0]
  const userId = owner.userId
  const user = { id: 'guest', name: 'Ali', role: 'Member', capacity: 20, email: 'ali@example.org' }
  space.users.push(user)
  const dates = { start: '2026-12-01', due: '2026-12-07' }
  space.projects.push({
    id: 'one',
    name: 'Adonan',
    description: '',
    manager: userId,
    members: [userId, user.id],
    status: 'Aktif',
    priority: 'Sedang',
    milestones: [],
    ...dates,
  })
  space.projects.push({ ...space.projects[0], id: 'hidden', name: 'Rahasia', members: [userId] })
  space.tasks.push({
    id: 'test',
    title: 'Timbang tepung',
    projectId: 'one',
    assignee: userId,
    reviewer: userId,
    description: '',
    status: 'Belum mulai',
    priority: 'Sedang',
    progress: 0,
    hours: 2,
    required: false,
    milestone: '',
    deps: [],
    updated: Date.now(),
    comments: [],
    ...dates,
  })
  const snapshot = await send('workspace', { space, userId, revision: owner.data.revision })
  const payload = { projectId: 'one', revision: snapshot.data.revision }
  await send('project-advice', { ...payload, model: name, revision: owner.data.revision }, 409)
  await send('project-advice', { ...payload, model: 'auto' }, 400)
  const list = await send('project-advice-models', payload)
  assert.deepEqual(list.models, [
    { name, available: true },
    { name: 'GLM 5.3', available: false },
    { name: 'Kimi K2.8', available: false },
  ])
  assert.equal(calls, 0)
  assert.equal((await send('project-advice', { ...payload, model: name })).model, name)
  await send('project-advice', { ...payload, model: name }, 429)
  assert.equal(calls, 1)

  const invite = new URL((await send('invite', { id: user.id })).url).hash.split('=')[1]
  cookie = ''
  const guest = await send('register', {
    token: invite,
    email: user.email,
    password: 'test-account-local-only',
  })
  const revision = guest.data.revision
  const chat = { revision, model: name, messages }
  assert.deepEqual(await send('chat-models', { revision }), list)
  await send('chat', { ...chat, revision: owner.data.revision }, 409)
  await send('chat', { ...chat, model: 'auto' }, 400)
  await send('chat', { ...chat, messages: [] }, 400)
  await send('chat', { ...chat, attachments: [screenshot] }, 400)
  await send('chat', { revision, messages, attachments: [{ ...screenshot, dataUrl: 'file:abc' }] }, 400)
  await send('chat', { revision, messages, attachments: [document], projectId: 'hidden' }, 403)
  await send('chat', { ...chat, projectId: 'hidden' }, 403)
  await send('project-advice', { ...chat, projectId: 'one' }, 403)
  assert.equal(calls, 1)
  await send('chat', { ...chat, stats: { total: 42 } })
  assert.doesNotMatch(sent.messages[0].content, /"total"/)
  assert.deepEqual(sent.messages.slice(1), messages)
  await send('chat', { ...chat, projectId: 'one', stats: { total: 42 } })
  assert.match(sent.messages[0].content, /"total":1/)
  assert.doesNotMatch(JSON.stringify(sent), /Adonan|Timbang|Rahasia|local-fixture/)
  const result = await send('chat', {
    revision,
    messages,
    attachments: [document, screenshot],
    token: 'ignored',
  })
  assert.equal(result.model, 'MiMo V2.6 Pro')
  assert.match(sent.messages.at(-1).content[0].text, /Agenda rapat/)
  assert.equal(sent.messages.at(-1).content[1].image_url.url, screenshot.dataUrl)
  assert.doesNotMatch(JSON.stringify(sent), /Rahasia|ignored|local-fixture/)
  for (let i = 0; i < 3; i++) await send('chat', chat)
  await send('chat', chat, 429)
  assert.equal(calls, 7)
})

test('Rute lama memeriksa model, hanya beralih pada penolakan model yang tegas', async () => {
  const seen = []
  const result = await requestChat(messages, {
    token,
    legacy: true,
    request: async (url, init) => {
      assert.ok(url.startsWith('https://bandelbanget.xyz/v1/'))
      if (url.endsWith('/models')) return mocked({ data })
      const id = JSON.parse(init.body).model
      seen.push(id)
      if (id === model) return new Response('model disabled', { status: 403 })
      return mocked({ ...response, model: id })
    },
  })
  assert.equal(result.model, 'GLM 5.3')
  assert.deepEqual(seen, [model, 'glm-5.3'])
})
