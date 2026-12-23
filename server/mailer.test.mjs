import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accountLinks, deliver } from './account-links.mjs'
import { createMailer } from './mailer.mjs'

const resend = { RESEND_API_KEY: 're_test', TEAMOUR_MAIL_FROM: 'mailer@example.org' }
const gmail = { GMAIL_USER: 'tester@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' }
const smtp = {
  SMTP_HOST: 'smtp.example.org',
  SMTP_USER: 'username',
  SMTP_PASSWORD: 'password',
  TEAMOUR_MAIL_FROM: 'TeamOur <mailer@example.org>',
}
const origin = 'https://team.example.org'
const message = (purpose = 'verify') => ({
  purpose,
  to: 'rani+tim@example.org',
  url: `${origin}/#${purpose}=${'a'.repeat(40)}0_-`,
  expiresAt: Date.parse('2030-12-23T18:12:00Z'),
})

test('Email nonaktif bila konfigurasi tidak lengkap atau pengirim tidak valid', () => {
  for (const env of [
    {},
    { RESEND_API_KEY: 'key' },
    { ...resend, TEAMOUR_MAIL_FROM: 'Tim\r\nBcc: extra@example.org <mailer@example.org>' },
    { ...gmail, GMAIL_APP_PASSWORD: ' ' },
    { ...smtp, SMTP_PORT: 'abc' },
    { ...smtp, SMTP_PASSWORD: '' },
  ])
    assert.equal(createMailer(env), undefined)
})

test('Resend menerima keempat jenis pesan dalam HTML dan teks dengan tautan utuh', async () => {
  const calls = []
  const send = createMailer(
    { ...gmail, ...resend },
    {
      fetch: async (endpoint, options) => {
        calls.push({ endpoint, options })
        return Response.json({ id: 'sent' })
      },
      createTransport: () => assert.fail('Resend sudah dikonfigurasi'),
    },
  )
  const subjects = new Set()
  for (const purpose of ['verify', 'change', 'recover', 'invite']) {
    const mail = message(purpose)
    const signal = new AbortController().signal
    assert.equal(await send({ ...mail, signal, ignored: 'private-data' }), true)
    const { endpoint, options } = calls.shift()
    assert.equal(endpoint, 'https://api.resend.com/emails')
    assert.equal(options.method, 'POST')
    assert.equal(options.headers.Authorization, 'Bearer re_test')
    assert.equal(options.redirect, 'error')
    assert.equal(options.signal, signal)
    assert.doesNotMatch(options.body, /re_test|private-data/)
    const body = JSON.parse(options.body)
    assert.equal(body.from, smtp.TEAMOUR_MAIL_FROM)
    assert.equal(body.to, mail.to)
    assert.match(body.subject, /TeamOur/)
    subjects.add(body.subject)
    assert.match(body.html, /<html lang="id">/)
    assert.ok(body.html.includes(`href="${mail.url}"`))
    assert.ok(body.text.includes(mail.url))
    for (const content of [body.html, body.text]) {
      assert.match(content, /24 Desember 2030.*01[.:]12 WIB/)
      assert.ok(!content.includes(mail.to))
    }
  }
  assert.equal(subjects.size, 4)
})

test('Gmail memakai TLS, sandi aplikasi tanpa spasi dan alamat akun sebagai pengirim', async () => {
  let settings, sent
  const send = createMailer(gmail, {
    createTransport(options) {
      settings = options
      return {
        async sendMail(mail) {
          sent = mail
          return { accepted: [mail.to] }
        },
      }
    },
  })
  const invitation = message('invite')
  assert.equal(await deliver(send, invitation), true)
  assert.equal(settings.host, 'smtp.gmail.com')
  assert.equal(settings.port, 465)
  assert.equal(settings.secure, true)
  assert.deepEqual(settings.auth, { user: gmail.GMAIL_USER, pass: 'abcdefghijklmnop' })
  assert.equal(sent.from, 'TeamOur <tester@gmail.com>')
  assert.ok(sent.signal instanceof AbortSignal)
  assert.equal(sent.to, invitation.to)
  assert.ok(sent.html.includes(invitation.url))
})

test('SMTP mewajibkan STARTTLS pada port 587 dan menolak status tanpa penerima', async () => {
  let settings
  const send = createMailer(smtp, {
    createTransport(options) {
      settings = options
      return { sendMail: async () => ({ accepted: [], rejected: [message().to] }) }
    },
  })
  assert.equal(settings.host, smtp.SMTP_HOST)
  assert.equal(settings.port, 587)
  assert.equal(settings.secure, false)
  assert.equal(settings.requireTLS, true)
  assert.equal(await deliver(send, message()), false)
})

test('Tautan pemulihan hanya aktif sekali setelah layanan menerima pesan', async () => {
  const account = { id: 'ri', email: message().to }
  let token,
    accepted = false
  const links = accountLinks(
    createMailer(resend, {
      fetch: async (_, { body }) => {
        token = JSON.parse(body).text.match(/#recover=([\w-]+)/)[1]
        return accepted ? Response.json({ id: 'accepted' }) : Response.json({}, { status: 429 })
      },
    }),
  )
  assert.equal(await links.request(account, 'recover', origin), false)
  assert.ok(token)
  assert.equal(links.claim(token, 'recover', [account]), undefined)
  accepted = true
  assert.equal(await links.request(account, 'recover', origin), true)
  assert.equal(links.claim(token, 'recover', [account]), account)
  assert.equal(links.claim(token, 'recover', [account]), undefined)
})

test('Pembatalan, alamat ganda, injeksi header dan tautan palsu dicegah sebelum pengiriman', async () => {
  let count = 0
  const send = createMailer(resend, {
    fetch: async () => {
      count++
      return Response.json({ id: 'sent' })
    },
  })
  for (const invalid of [
    { signal: AbortSignal.abort() },
    { to: 'rani@example.org,adi@example.org' },
    { to: 'rani@example.org\r\nBcc: adi@example.org' },
    { to: 'Rani <rani@example.org>' },
    { purpose: 'constructor' },
    { url: 'javascript:alert(1)' },
    { url: 'http://example.org/#verify=test' },
    { url: message('invite').url },
    { url: message().url + '"><img src=x>' },
    { expiresAt: NaN },
  ])
    await assert.rejects(send({ ...message(), ...invalid }))
  assert.equal(count, 0)
  assert.equal(await send({ ...message(), url: 'http://127.0.0.1:8080/#verify=test' }), true)
})

test('Galat layanan tidak membocorkan alamat, rahasia, atau tautan', async () => {
  const failure = async () => {
    throw Error([message().url, message().to, resend.RESEND_API_KEY].join(' '))
  }
  const providers = [
    createMailer(resend, { fetch: failure }),
    createMailer(gmail, { createTransport: () => ({ sendMail: failure }) }),
    createMailer(resend, { fetch: async () => Response.json({}) }),
  ]
  for (const send of providers)
    await assert.rejects(send(message()), { message: 'Layanan email belum menerima pesan.' })
})
