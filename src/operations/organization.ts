import {
  type Tool,
  type Row,
  d,
  t,
  n,
  time,
  grid,
  pick,
  step,
  reply,
  result,
  rows,
  sum,
  num,
  text,
  logs,
  norm,
  rp,
  requireThat,
  unique,
  answers,
  clock,
  mins,
  hasAnswered,
  decision,
  stop,
} from './engine'
import { today } from '../model'

export function agenda(sessions: Row[], start: number, end: number, late: number) {
  let cursor = start + late
  const shortfall = Math.max(0, cursor + sum(sessions, 'minutes') - end)
  let remaining = shortfall
  const lines = sessions.map((session) => {
    const cut = Math.min(remaining, Number(session.reducible))
    remaining -= cut
    const when = clock(cursor)
    cursor += Number(session.minutes) - cut
    return (
      when + ' - ' + clock(cursor) + ' · ' + session.name + (cut ? ' · dipangkas ' + cut + ' menit' : '')
    )
  })
  return { lines, remaining, shortfall }
}

export function affordable(items: Row[], cap: number, ballots: string[][]) {
  const weights = items.map((r) => ballots.filter((v) => v.includes(r.name)).length)
  let best = { score: 0, cost: 0, selected: [] as string[] }
  for (let mask = 1; mask < 2 ** items.length; mask++) {
    let cost = 0,
      score = 0
    const selected: string[] = []
    for (const [i, r] of items.entries()) {
      if (!(mask & (1 << i))) continue
      cost += Number(r.cost)
      score += weights[i]
      selected.push(r.name)
    }
    if (cost <= cap && (score > best.score || (score === best.score && cost < best.cost)))
      best = { cost, score, selected }
  }
  return best
}

export const organization: Tool[] = [
  {
    id: 'quorum',
    name: 'Syarat kegiatan dimulai',
    purpose: 'Tentukan kebutuhan minimum sebelum membiayai acara.',
    fields: [
      d('date', 'Batas keputusan'),
      grid('list', 'Kebutuhan', [t('name', 'Peran atau sarana'), n('target', 'Minimal')]),
    ],
    run(c) {
      const needs = rows(c.input)
      unique(needs)
      const pledges = answers(c, 'pledge'),
        summary = needs.map((r) => ({
          name: r.name,
          want: +r.target,
          got: pledges.filter((p) => p.type === r.name).reduce((s, p) => s + num(p, 'units'), 0),
        }))
      const done = decision(c),
        short = summary.filter((r) => r.got < r.want)
      if (done) return result(done)
      return result(
        !c.manager
          ? 'Konfirmasi kesediaan'
          : short.length
            ? short.length + ' syarat belum cukup'
            : 'Semua kebutuhan tersedia',
        summary.map((r) => r.name + ' · ' + (c.manager ? r.got + ' dari ' : 'minimal ') + r.want),
        ...(today() <= text(c.input, 'date')
          ? [
              reply('pledge', 'Nyatakan kesediaan', [
                pick(
                  'type',
                  'Kesediaan',
                  needs.map((r) => r.name),
                ),
                n('units', 'Jumlah tersedia'),
              ]),
            ]
          : []),
        stop(
          'Putuskan kegiatan',
          short.length ? ['Tunda', 'Batalkan'] : ['Lanjutkan', 'Tunda', 'Batalkan'],
        ),
      )
    },
  },
  {
    id: 'agenda',
    name: 'Susunan acara langsung',
    purpose: 'Atur ulang jadwal ketika sesi terlambat dan waktu tutup tetap.',
    fields: [
      time('start', 'Mulai acara'),
      time('end', 'Batas akhir'),
      n('late', 'Mundur dalam menit', 0, 720),
      grid('list', 'Urutan sesi', [
        t('name', 'Nama sesi'),
        n('minutes', 'Durasi menit', 1, 720),
        n('reducible', 'Boleh dipangkas', 0, 720),
      ]),
    ],
    run(c) {
      const a = c.input,
        sessions = rows(a)
      unique(sessions)
      requireThat(
        sessions.every((r) => +r.reducible < +r.minutes),
        'Sisakan sedikitnya satu menit untuk setiap sesi.',
      )
      const start = mins(text(a, 'start')),
        end = mins(text(a, 'end')),
        late = num(a, 'late')
      requireThat(start + late < end, 'Jam mulai aktual harus sebelum batas akhir.')
      const approval = logs(c.item, 'approve')[0]
      const order = approval
        ? [
            sessions.find((s) => s.name === approval.first)!,
            ...sessions.filter((s) => s.name !== approval.first),
          ]
        : sessions
      const plan = agenda(order, start, end, late)
      requireThat(
        plan.remaining === 0,
        'Masih kurang ' + plan.remaining + ' menit. Ubah sesi atau jam tutup.',
      )
      return result(
        approval ? 'Jadwal disetujui' : 'Perlu memangkas ' + plan.shortfall + ' menit',
        [
          ...plan.lines,
          ...(approval
            ? [c.manager ? answers(c, 'ack').length + ' konfirmasi petugas' : 'Periksa jadwal baru.']
            : []),
        ],
        ...(approval
          ? [reply('ack', 'Konfirmasi jadwal', [t('desk', 'Pos petugas')])]
          : [
              step('approve', 'Tetapkan urutan', [
                pick(
                  'first',
                  'Sesi pembuka',
                  sessions.map((s) => s.name),
                ),
              ]),
            ]),
      )
    },
  },
  {
    id: 'funding',
    name: 'Dana sesuai tujuan',
    purpose: 'Bagi nilai kuitansi dengan mematuhi batas masing-masing sumber dana.',
    fields: [
      t('receipt', 'Nomor kuitansi'),
      n('total', 'Nilai kuitansi dalam rupiah'),
      grid('list', 'Sumber dana', [
        t('name', 'Kode sumber'),
        t('use', 'Tujuan yang diizinkan'),
        n('available', 'Pagu'),
        n('share', 'Alokasi'),
      ]),
    ],
    run(c) {
      const a = c.input,
        list = rows(a),
        committed = logs(c.item, 'post').length
      unique(list)
      const posted = c.other.filter((o) => o.kind === 'funding' && logs(o, 'post').length)
      requireThat(
        !posted.some((o) => norm(text(o.input, 'receipt')) === norm(text(a, 'receipt'))),
        'Nomor kuitansi ini sudah dibukukan.',
      )
      requireThat(sum(list, 'share') <= num(a, 'total'), 'Jumlah alokasi melebihi nilai kuitansi.')
      const notes = list.map((r) => {
        const prior = posted.flatMap((o) => rows(o.input)).filter((x) => norm(x.name) === norm(r.name))
        requireThat(
          prior.every((x) => +x.available === +r.available && norm(x.use) === norm(r.use)),
          'Samakan pagu dan tujuan dengan pencatatan awal ' + r.name + '.',
        )
        const left = +r.available - +r.share - sum(prior, 'share')
        requireThat(left >= 0, 'Alokasi melebihi pagu tersisa untuk ' + r.name + '.')
        return r.name + ' · ' + r.use + ' · sisa ' + rp(left)
      })
      return result(
        (committed ? 'Dibukukan. ' : '') +
          'Belum teralokasi ' +
          rp(num(a, 'total') - sum(list, 'share')),
        notes,
        ...(committed
          ? []
          : [step('post', 'Konfirmasi pembukuan', [t('proof', 'Dasar kesesuaian tujuan')])]),
      )
    },
  },
  {
    id: 'loan',
    name: 'Pinjam antarunit',
    purpose: 'Bandingkan reservasi barang, kondisi kembali dan ongkos sewa.',
    fields: [
      t('code', 'Kode alat'),
      t('source', 'Unit asal'),
      t('target', 'Unit peminjam'),
      d('from', 'Mulai'),
      d('to', 'Sampai'),
      n('rent', 'Sewa pembanding'),
      n('transport', 'Biaya angkut', 0),
    ],
    run(c) {
      const a = c.input
      requireThat(text(a, 'to') >= text(a, 'from'), 'Tanggal kembali tidak boleh mendahului peminjaman.')
      requireThat(norm(text(a, 'source')) !== norm(text(a, 'target')), 'Pilih dua unit berbeda.')
      const returned = logs(c.item, 'return')[0],
        sent = logs(c.item, 'send')[0]
      const conflict = c.other.find(
        (o) =>
          o.kind === 'loan' &&
          norm(text(o.input, 'code')) === norm(text(a, 'code')) &&
          text(o.input, 'from') <= text(a, 'to') &&
          text(o.input, 'to') >= text(a, 'from') &&
          logs(o, 'send').length &&
          !logs(o, 'return').length,
      )
      const inspect = [t('state', 'Kondisi alat'), t('ref', 'Acuan serah terima')]
      return result(
        returned
          ? 'Alat sudah kembali'
          : sent
            ? 'Alat dipinjam'
            : conflict
              ? 'Bentrok dengan ' + conflict.title
              : 'Alat tersedia',
        [
          'Selisih sewa dan angkut ' + rp(num(a, 'rent') - num(a, 'transport')),
          ...(sent ? ['Awal · ' + sent.state] : []),
          ...(returned ? ['Kembali · ' + returned.state] : []),
        ],
        ...(returned || conflict
          ? []
          : [
              sent
                ? step('return', 'Terima kembali', inspect)
                : step('send', 'Setujui peminjaman', inspect),
            ]),
      )
    },
  },
  {
    id: 'budget',
    name: 'Anggaran partisipatif',
    purpose: 'Bandingkan paket pilihan anggota di bawah pagu yang sama.',
    fields: [
      n('cap', 'Pagu dalam rupiah'),
      grid('list', 'Usulan', [t('name', 'Nama'), n('cost', 'Biaya')], 2, 12),
    ],
    run(c) {
      const items = rows(c.input),
        cap = num(c.input, 'cap')
      unique(items)
      const allowed = items.filter((r) => +r.cost <= cap)
      requireThat(allowed.length, 'Belum ada usulan yang sesuai pagu.')
      const final = logs(c.item, 'publish')[0]
      if (final)
        return result('Paket terpilih', [
          text(final, 'package'),
          rp(num(final, 'cost')),
          text(final, 'reason'),
        ])
      const ballots = answers(c, 'ballot').map((x) => rows(x).map((r) => r.name))
      const best = affordable(items, cap, ballots)
      return result(
        c.manager
          ? ballots.length + ' suara masuk'
          : hasAnswered(c, 'ballot')
            ? 'Suara tercatat'
            : 'Susun paket pilihan',
        best.score
          ? [
              'Paket dengan dukungan terbanyak · ' + best.selected.join(', '),
              rp(best.cost) + ' · ' + best.score + ' pilihan terkumpul',
            ]
          : [],
        reply(
          'ballot',
          'Kirim pilihan',
          [
            grid(
              'list',
              'Paket',
              [
                pick(
                  'name',
                  'Usulan',
                  allowed.map((r) => r.name),
                ),
              ],
              1,
              allowed.length,
            ),
          ],
          (data) => {
            const chosen = rows(data)
            unique(chosen)
            requireThat(
              sum(
                items.filter((r) => chosen.some((i) => i.name === r.name)),
                'cost',
              ) <= cap,
              'Paket melebihi pagu. Kurangi usulan.',
            )
          },
        ),
        ...(best.score
          ? [
              step('publish', 'Tetapkan paket', [t('reason', 'Alasan keputusan')], (data) => ({
                ...data,
                package: best.selected.join(', '),
                cost: String(best.cost),
              })),
            ]
          : []),
      )
    },
  },
]
