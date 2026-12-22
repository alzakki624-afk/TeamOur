import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { start } from './main.mjs'
import { catalog, counts, modelNames, requestAdvice, summaryService } from './dattio.mjs'
const mocked = (json) => new Response(JSON.stringify(json))
const token = 'local-fixture'
const name = 'DeepSeek V4 Pro'
const model = 'deepseek-v4-pro'
const data = [{ id: model }, { id: 'glm-5.3' }]
const response = { model, choices: [{ message: { content: 'Tinjau bukti terlebih dahulu.' } }] }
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
  await assert.rejects(() => requestAdvice('demo', { name, token, request }), /tidak tersedia/)
  assert.equal(calls, 2)
})

test('Pilihan harus dari daftar model dan tidak boleh kosong', async () => {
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
    () => requestAdvice('demo', { name, token: '', request: () => assert.fail() }),
    /belum diatur/,
  )
  for (const item of [
    { ...response, model: 'auto' },
    { ...response, model: 'glm-5.3' },
    { ...response, choices: [{ message: { content: token } }] },
  ]) {
    const request = async (url) => mocked(url.endsWith('models') ? { data } : item)
    await assert.rejects(() => requestAdvice('demo', { name, token, request }), /tidak sesuai/)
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

test('Rute saran memeriksa sesi, revisi, model dan kuota sebelum mengirim', async (t) => {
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
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'https://api.dattioai.com/v1/models') return mocked({ data: [{ id: model }] })
    assert.equal(url, 'https://api.dattioai.com/v1/chat/completions')
    assert.equal(JSON.parse(init.body).model, model)
    calls++
    return mocked(response)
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
  const owner = await send('register', {
    email: 'sari@example.org',
    password: 'demo-account-local-only',
    token: server.setup,
    name: 'Sari',
    workspace: 'Roti',
    type: 'Usaha',
  })
  const space = owner.data.spaces[0]
  const userId = owner.userId
  const dates = { start: '2026-12-01', due: '2026-12-07' }
  space.projects.push({
    id: 'one',
    name: 'Adonan',
    description: '',
    manager: userId,
    members: [userId],
    status: 'Aktif',
    priority: 'Sedang',
    milestones: [],
    ...dates,
  })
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
})
