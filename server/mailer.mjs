import nodemailer from 'nodemailer'

const templates = {
  verify: {
    subject: 'Verifikasi email Anda di TeamOur',
    body: 'Konfirmasikan alamat email ini agar Anda bisa memulihkan akun jika lupa kata sandi.',
    action: 'Verifikasi email',
  },
  change: {
    subject: 'Konfirmasi alamat email baru di TeamOur',
    body: 'Buka tautan dan masukkan kembali alamat email ini untuk menggunakannya saat masuk ke TeamOur.',
    action: 'Konfirmasi email baru',
  },
  recover: {
    subject: 'Atur ulang kata sandi TeamOur',
    body: 'Buat kata sandi baru untuk kembali masuk. Setelah kata sandi berubah, semua sesi Anda akan berakhir.',
    action: 'Buat kata sandi baru',
  },
  invite: {
    subject: 'Undangan bergabung di TeamOur',
    body: 'Anda diundang ke ruang kerja di TeamOur. Buka undangan dengan alamat email ini. Masuk jika Anda sudah punya akun, atau buat kata sandi untuk bergabung.',
    action: 'Buka undangan',
  },
}

const deadline = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
})

function mailbox(value) {
  return (
    typeof value === 'string' &&
    value.length <= 254 &&
    /^[^@]+@[^@]+\.[^@]+$/.test(value) &&
    !/[\s,;:<>()"\\[\]\p{Cc}\p{Bidi_Control}]/u.test(value)
  )
}

function sender(value) {
  if (mailbox(value)) return `TeamOur <${value}>`
  const named = /^[^@<>:,;\p{Cc}\p{Bidi_Control}]+<([^<>]+)>$/u.exec(value)
  if (named && mailbox(named[1])) return value
}

function message({ to, purpose, url, expiresAt }) {
  const link = new URL(url)
  const local = link.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(link.hostname)
  if (
    !mailbox(to) ||
    !Object.hasOwn(templates, purpose) ||
    (!local && link.protocol !== 'https:') ||
    url !== link.origin + '/' + link.hash ||
    !link.hash.startsWith('#' + purpose + '=') ||
    !/^#\w+=[\w-]+$/.test(link.hash) ||
    !Number.isFinite(expiresAt)
  )
    throw Error('Pesan tidak valid.')

  const { subject, body, action } = templates[purpose]
  const expiry = `Tautan ini hanya bisa digunakan sekali dan berlaku hingga ${deadline.format(expiresAt)} WIB.`
  const note =
    purpose === 'invite'
      ? 'Jika Anda tidak menunggu undangan, abaikan email ini.'
      : 'Jika Anda tidak meminta tautan ini, abaikan email ini.'
  const safeUrl = url
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
  const text = `${subject}\n\n${body}\n\n${action}\n${url}\n\n${expiry}\n\nJangan bagikan tautan ini. ${note}`
  const html = `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${subject}</title></head>
<body style="margin:0;background:#f3f7ff;color:#101d32;font:16px/1.55 Arial,sans-serif">
  <div style="max-width:520px;margin:24px auto;padding:28px;background:#fff;border-radius:16px">
    <strong style="color:#1d51aa;font-size:18px">TeamOur</strong>
    <h1 style="font-size:24px;line-height:1.3">${subject}</h1>
    <p>${body}</p>
    <p style="margin:24px 0"><a href="${safeUrl}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#1d51aa;color:#fff;text-decoration:none;font-weight:bold">${action}</a></p>
    <p>${expiry}</p>
    <p style="color:#2a3a50;font-size:14px">Jika tombol tidak berfungsi, salin tautan lengkap ini ke peramban Anda.<br><span style="word-break:break-all">${safeUrl}</span></p>
    <p style="border-top:1px solid #dae7f7;padding-top:16px;font-size:14px">Jangan bagikan tautan ini. ${note}</p>
  </div>
</body></html>`
  return { to, subject, html, text }
}

function provider(env, { fetch = globalThis.fetch, createTransport = nodemailer.createTransport }) {
  const from = sender(env.TEAMOUR_MAIL_FROM?.trim())
  const apiKey = env.RESEND_API_KEY?.trim()
  if (apiKey && from) {
    return async (mail, signal) => {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        redirect: 'error',
        body: JSON.stringify({ from, ...mail }),
        signal,
      })
      const result = await response.json()
      return response.ok && !!result?.id
    }
  }

  const gmailUser = env.GMAIL_USER?.trim()
  const gmailPassword = env.GMAIL_APP_PASSWORD?.replace(/\s/g, '')
  const gmail = mailbox(gmailUser) && !!gmailPassword
  const host = gmail ? 'smtp.gmail.com' : env.SMTP_HOST?.trim()
  const port = gmail ? 465 : Number(env.SMTP_PORT || 587)
  const user = gmail ? gmailUser : env.SMTP_USER?.trim()
  const pass = gmail ? gmailPassword : env.SMTP_PASSWORD
  const smtpFrom = gmail ? sender(gmailUser) : from
  if (!host || !user || !pass || !smtpFrom || !Number.isInteger(port) || port < 1 || port > 65535) return
  const transport = createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user, pass },
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  return async (mail, signal) => {
    const result = await transport.sendMail({ from: smtpFrom, ...mail, signal })
    return result.accepted?.length === 1
  }
}

export function createMailer(env = process.env, dependencies = {}) {
  const send = provider(env, dependencies)
  if (!send) return
  return async function sendMail({ signal = AbortSignal.timeout(10000), ...fields }) {
    try {
      signal.throwIfAborted()
      if (await send(message(fields), signal)) return true
    } catch {
      // Provider errors may contain the recipient, credentials or the full account link.
    }
    throw Error('Layanan email belum menerima pesan.')
  }
}
