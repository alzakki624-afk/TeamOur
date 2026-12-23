import {
  type Tool,
  t,
  n,
  d,
  grid,
  pick,
  step,
  reply,
  result,
  rows,
  num,
  text,
  logs,
  requireThat,
  unique,
  answers,
  hasAnswered,
  fmt,
  decision,
  stop,
} from './engine'

export function sample(list: string[], count: number, random = Math.random) {
  const pool = list.slice()
  const drawn: string[] = []
  while (drawn.length < count && pool.length)
    drawn.push(...pool.splice(Math.floor(random() * pool.length), 1))
  return drawn
}

export const quality: Tool[] = [
  {
    id: 'calibration',
    name: 'Kalibrasi peninjau',
    purpose: 'Bandingkan penilaian terpisah sebelum menyusun acuan bersama.',
    fields: [
      t('ref', 'Acuan sampel anonim'),
      grid('list', 'Kriteria penilaian', [t('name', 'Kriteria')], 1, 10),
    ],
    run(c) {
      const criteria = rows(c.input)
      unique(criteria)
      const published = logs(c.item, 'align')[0]
      if (published)
        return result(text(published, 'rate') + ' kesepakatan awal', [text(published, 'guide')])
      const votes = answers(c, 'rating')
      const differences = criteria.filter((_, i) => new Set(votes.map((v) => v['k' + i])).size > 1)
      const rate = fmt(((criteria.length - differences.length) * 100) / criteria.length) + '%'
      return result(
        votes.length < 2 ? 'Perlu dua peninjau berbeda' : rate + ' kesepakatan awal',
        votes.length < 2
          ? ['Hasil dikunci saat dikirim. Pengelola melihat perbedaan setelah dua penilaian.']
          : differences.map((r) => 'Perlu diselaraskan · ' + r.name),
        ...(hasAnswered(c, 'rating')
          ? []
          : [
              reply(
                'rating',
                'Kunci penilaian',
                criteria.map((r, i) => pick('k' + i, r.name, ['Lolos', 'Revisi'])),
              ),
            ]),
        ...(votes.length < 2
          ? []
          : [
              step('align', 'Terbitkan acuan', [t('guide', 'Contoh yang disepakati')], (data) => ({
                ...data,
                rate,
              })),
            ]),
      )
    },
  },
  {
    id: 'sample',
    name: 'Pemeriksaan sampel bertingkat',
    purpose: 'Ambil sampel tambahan per kelompok setelah pemeriksaan wajib.',
    fields: [
      n('count', 'Sampel per kelompok', 1, 12),
      grid(
        'list',
        'Kelompok produksi',
        [t('name', 'Kode kelompok'), t('codes', 'Kode unit, pisahkan dengan koma', 'A1, A2, A3')],
        1,
        10,
      ),
    ],
    run(c) {
      const groups = rows(c.input)
      unique(groups)
      const count = num(c.input, 'count')
      const pools = groups.map((g) => ({ name: g.name, ids: g.codes.split(',').map((x) => x.trim()) }))
      requireThat(
        pools.every(
          (r) => r.ids.length >= count && r.ids.every(Boolean) && new Set(r.ids).size === r.ids.length,
        ),
        'Periksa kode unit. Gunakan kode berbeda dan cukup untuk ukuran sampel.',
      )
      const rounds = logs(c.item, 'draw')
      const inspections = logs(c.item, 'inspect')
      const waiting = rounds.length > inspections.length
      const remaining = pools
        .map((p) => ({
          ...p,
          ids: p.ids.filter(
            (id) => !rounds.some((r) => rows(r).some((u) => u.name === p.name && u.id === id)),
          ),
        }))
        .filter((p) => p.ids.length)
      const latest = rounds.at(-1)
      const defects = inspections.reduce((total, i) => total + num(i, 'defects'), 0)
      const draw = step(
        'draw',
        rounds.length ? 'Perluas sampel' : 'Ambil sampel',
        rounds.length ? [t('reason', 'Alasan perluasan')] : [],
        (data) => ({
          ...data,
          list: remaining.flatMap((p) => sample(p.ids, count).map((id) => ({ name: p.name, id }))),
        }),
      )
      return result(
        rounds.length + ' putaran · ' + defects + ' cacat ditemukan',
        latest
          ? rows(latest).map((o) => o.name + ' · ' + o.id)
          : ['Acak tanpa pengulangan. Pemeriksaan wajib tetap berlaku.'],
        ...(waiting && latest
          ? [
              step('inspect', 'Catat hasil', [
                n('defects', 'Jumlah cacat', 0, rows(latest).length),
                t('notes', 'Kode unit bermasalah atau catatan'),
              ]),
            ]
          : remaining.length
            ? [draw]
            : []),
      )
    },
  },
  {
    id: 'pilot',
    name: 'Pemeriksaan lintas tahap',
    purpose: 'Pastikan hasil awal bisa dipakai tim berikutnya sebelum produksi besar.',
    fields: [
      t('input', 'Sampel yang diberikan'),
      t('unit', 'Tim penerima'),
      t('test', 'Percobaan wajib'),
      d('deadline', 'Batas percobaan'),
    ],
    run(c) {
      const feedback = answers(c, 'trial'),
        final = decision(c)
      if (final) return result(final)
      return result(
        c.manager ? feedback.length + ' hasil uji diterima' : 'Coba sampel di tahap Anda',
        feedback.map((r) => r.outcome + ' · ' + r.note),
        reply('trial', 'Kirim hasil uji', [
          pick('outcome', 'Hasil', ['Dapat dipakai', 'Perlu penyesuaian']),
          t('note', 'Hasil percobaan'),
        ]),
        stop(
          'Putuskan produksi',
          feedback.length && feedback.every((r) => r.outcome === 'Dapat dipakai')
            ? ['Teruskan', 'Ubah format', 'Tunda']
            : ['Ubah format', 'Tunda'],
        ),
      )
    },
  },
  {
    id: 'clinic',
    name: 'Klinik revisi',
    purpose: 'Buka sesi latihan untuk alasan revisi yang berulang.',
    fields: [
      t('topic', 'Alasan revisi'),
      t('example', 'Contoh anonim'),
      d('date', 'Tanggal sesi'),
      n('initial', 'Jumlah revisi sebelum sesi', 0),
    ],
    run(c) {
      const joined = answers(c, 'join'),
        lesson = logs(c.item, 'lesson')[0],
        after = logs(c.item, 'compare')[0]
      const linked = c.tasks.filter((task) => task.status === 'Perlu revisi').length
      if (after)
        return result('Perubahan jumlah revisi ' + (num(after, 'count') - num(c.input, 'initial')), [
          text(lesson, 'material'),
          text(after, 'context'),
        ])
      if (lesson)
        return result(
          'Materi sesi',
          [text(lesson, 'material')],
          step('compare', 'Bandingkan hasil', [
            n('count', 'Revisi setelah sesi', 0),
            t('context', 'Periode dan volume pembanding'),
          ]),
        )
      return result(
        c.manager ? joined.length + ' pendaftar' : 'Pilih bentuk bantuan',
        [linked + ' tugas proyek berstatus perlu revisi'],
        reply('join', 'Daftar bantuan', [
          pick('format', 'Pilihan', ['Klinik bersama', 'Tinjauan pribadi']),
        ]),
        step('lesson', 'Bagikan materi', [t('material', 'Ringkasan pembahasan anonim')]),
      )
    },
  },
  {
    id: 'capacity',
    name: 'Batas pekerjaan masuk',
    purpose: 'Batasi antrean pemeriksaan berdasarkan kapasitas dan tugas proyek.',
    fields: [
      n('max', 'Kapasitas pemeriksaan'),
      grid('list', 'Urutan permintaan', [
        t('name', 'Nomor pekerjaan'),
        t('help', 'Bantuan saat menunggu'),
      ]),
    ],
    run(c) {
      const requests = rows(c.input)
      unique(requests)
      const running = logs(c.item, 'start')
      const done = logs(c.item, 'done')
      const open = running.filter((job) => !done.some((x) => x.name === job.name))
      const pending = requests.filter((r) => !running.some((x) => x.name === r.name))
      const review = c.tasks.filter((task) => task.status === 'Ditinjau').length
      const free = num(c.input, 'max') - review - open.length
      return result(
        Math.max(0, free) + ' tempat tersedia · ' + pending.length + ' menunggu',
        [
          'Tugas ditinjau di proyek ' + review + ' · tambahan berjalan ' + open.length,
          ...pending.map((o) => o.name + ' · ' + o.help),
        ],
        ...(pending.length
          ? [
              step('start', free > 0 ? 'Ambil pekerjaan' : 'Ajukan pengecualian', [
                pick(
                  'name',
                  'Pekerjaan',
                  pending.map((r) => r.name),
                ),
                ...(free > 0 ? [] : [t('reason', 'Alasan mendesak')]),
              ]),
            ]
          : []),
        ...(open.length
          ? [
              step('done', 'Selesaikan pemeriksaan', [
                pick(
                  'name',
                  'Pekerjaan',
                  open.map((x) => text(x, 'name')),
                ),
              ]),
            ]
          : []),
      )
    },
  },
]
