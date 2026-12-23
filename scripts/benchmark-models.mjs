import { requestChat, modelNames } from '../src/dattio.mjs'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: { send: { type: 'boolean' }, rates: { type: 'string' }, model: { type: 'string' } },
})
const cases = [
  {
    kind: 'kapasitas',
    content: 'Tersedia 32 jam untuk tugas 11, 5, dan 9 jam. Berapa sisa jam? Jawab hanya angka bulat.',
    expected: 7,
  },
  {
    kind: 'proporsi',
    content: 'Berapa persen tugas terverifikasi? Jawab angka bulat saja tanpa tanda persen.',
    stats: { total: 25, selesai: 9, terhambat: 5, ditinjau: 3, revisi: 1 },
    expected: 36,
  },
  {
    kind: 'dokumen',
    content: 'Dari lampiran, berapa stok bersih setelah retur? Jawab hanya angka bulat.',
    attachments: [
      {
        name: 'stok.txt',
        kind: 'text',
        text: 'Stok awal 40. Pembelian 18. Retur ke pemasok 11.',
        size: 48,
      },
    ],
    expected: 47,
  },
]
const rates = values.rates ? JSON.parse(readFileSync(values.rates, 'utf8')) : {}
const names = modelNames.filter((name) => !values.model || values.model === name)
if (!names.length) throw Error('Nama model tidak cocok dengan daftar yang didukung.')
const total = names.length * cases.length
if (!values.send) {
  console.log(
    JSON.stringify({ names, cases: cases.map((c) => c.kind), maximumRequests: total, sent: 0 }),
  )
  process.exit()
}
const token = process.env.DATTIO_API_KEY
if (!token) throw Error('Jalankan dari lingkungan server yang memiliki rahasia penyedia.')
for (const name of names) {
  const rows = []
  for (const { kind, content, attachments, expected, stats } of cases) {
    const start = performance.now()
    let usage,
      ok = false,
      correct = false,
      stop = false,
      status
    const request = async (url, options) => {
      const response = await fetch(url, options)
      status = response.status
      if (status === 429 || status === 401) stop = true
      if (options.method === 'POST' && response.ok) usage = (await response.clone().json()).usage
      return response
    }
    try {
      const reply = await requestChat([{ role: 'user', content }], {
        request,
        name,
        token,
        attachments,
        stats,
      })
      ok = true
      correct = new RegExp('^' + expected + '[.]?$').test(reply.text.trim())
    } catch {
      /* Jangan mencetak data autentikasi atau isi respons. */
    }
    const tariff = rates[name]
    const cost =
      tariff &&
      [usage?.prompt_tokens, usage?.completion_tokens, tariff.input, tariff.output].every(
        (x) => Number.isFinite(x) && x >= 0,
      )
        ? (usage.prompt_tokens * tariff.input + usage.completion_tokens * tariff.output) / 1000000
        : null
    const row = {
      name,
      kind,
      ms: Math.round(performance.now() - start),
      status: status ?? null,
      ok,
      correct,
      tokens: usage?.total_tokens ?? null,
      cost,
    }
    rows.push(row)
    console.log(JSON.stringify(row))
    if (stop) process.exit(2)
  }
  console.log(
    JSON.stringify({
      name,
      n: rows.length,
      successful: rows.filter((x) => x.ok).length,
      exact: rows.filter((x) => x.correct).length,
      medianMs: rows.map((x) => x.ms).sort((a, b) => a - b)[1],
    }),
  )
}
