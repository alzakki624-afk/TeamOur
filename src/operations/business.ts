import {
  type Tool,
  d,
  t,
  n,
  time,
  grid,
  qty,
  pick,
  step,
  result,
  rows,
  sum,
  num,
  text,
  logs,
  norm,
  rp,
  fmt,
  requireThat,
  unique,
} from './engine'

export const business: Tool[] = [
  {
    id: 'change',
    name: 'Perubahan pesanan',
    purpose: 'Bandingkan biaya dan waktu kirim sebelum menyetujui tambahan.',
    fields: [
      t('request', 'Tambahan yang diminta', 'Tiga desain sampul'),
      n('base', 'Harga awal dalam rupiah', 0),
      n('extra', 'Biaya tambahan dalam rupiah', 0),
      d('before', 'Kirim awal'),
      d('after', 'Kirim baru'),
    ],
    run(c) {
      const a = c.input,
        confirmation = logs(c.item, 'approval')[0]
      const notes = [
        rp(num(a, 'base')) + ' menjadi ' + rp(num(a, 'base') + num(a, 'extra')),
        text(a, 'before') + ' menjadi ' + text(a, 'after'),
      ]
      if (confirmation)
        return result(text(confirmation, 'decision'), [
          ...notes,
          'Acuan persetujuan ' + text(confirmation, 'ref'),
        ])
      return result(
        'Menunggu keputusan pelanggan',
        notes,
        step('approval', 'Catat keputusan', [
          pick('decision', 'Keputusan', ['Tambahan disetujui', 'Tetap pada pesanan awal']),
          t('ref', 'Acuan persetujuan', 'Nomor surat atau catatan pesanan'),
        ]),
      )
    },
  },
  {
    id: 'batch',
    name: 'Produksi gabungan',
    purpose: 'Gabungkan pesanan berbahan sama dan hitung sisa lembar.',
    fields: [
      t('stock', 'Jenis dan ukuran bahan'),
      d('day', 'Tanggal produksi'),
      n('size', 'Unit per lembar'),
      grid('list', 'Pesanan', [t('name', 'Kode'), n('units', 'Unit'), d('due', 'Batas kirim')], 2),
    ],
    run(c) {
      const orders = rows(c.input),
        size = num(c.input, 'size'),
        day = text(c.input, 'day')
      unique(orders)
      const late = orders.filter((row) => row.due < day)
      requireThat(
        !late.length,
        'Produksi melewati batas kirim ' +
          late.map((o) => o.name).join(', ') +
          '. Ubah tanggal atau pisahkan pesanan.',
      )
      const total = sum(orders, 'units'),
        sheets = Math.ceil(total / size)
      const saved = orders.reduce((s, row) => s + Math.ceil(+row.units / size), 0) - sheets
      const delivery = logs(c.item, 'split')[0]
      let left = delivery ? num(delivery, 'ready') : 0
      const allocation = orders
        .slice()
        .sort((a, b) => a.due.localeCompare(b.due))
        .map((o) => {
          const allocated = Math.min(left, +o.units)
          left -= allocated
          return o.name + ' · ' + (delivery ? allocated + ' dari ' : '') + o.units + ' unit'
        })
      return result(
        sheets + ' lembar, hemat ' + saved + ' lembar',
        [
          'Sisa ruang untuk ' + (sheets * size - total) + ' unit. Dahulukan tenggat terdekat.',
          ...allocation,
        ],
        ...(delivery
          ? []
          : [step('split', 'Bagi hasil produksi', [n('ready', 'Unit lolos pemeriksaan', 0, total)])]),
      )
    },
  },
  {
    id: 'stock',
    name: 'Cadangan bahan',
    purpose: 'Uji kebutuhan per porsi terhadap stok dan alokasi pesanan lain.',
    fields: [
      t('material', 'Nama bahan'),
      t('unit', 'Satuan', 'kg'),
      qty('stock', 'Stok fisik'),
      grid('list', 'Pesanan', [
        t('name', 'Kode'),
        n('count', 'Porsi'),
        qty('portion', 'Bahan per porsi', 0.001),
      ]),
    ],
    run(c) {
      const a = c.input,
        orders = rows(a),
        unit = ' ' + text(a, 'unit')
      unique(orders)
      const related = c.other.filter(
        (o) =>
          o.kind === 'stock' &&
          norm(text(o.input, 'material')) === norm(text(a, 'material')) &&
          norm(text(o.input, 'unit')) === norm(text(a, 'unit')) &&
          logs(o, 'hold').length &&
          !logs(o, 'release').length,
      )
      const needed = (data: typeof a) =>
        rows(data).reduce((s, r) => s + Number(r.count) * Number(r.portion), 0)
      const held = related.reduce((s, o) => s + needed(o.input), 0)
      const demand = needed(a),
        stock = num(a, 'stock')
      const balance = Math.round((stock - held - demand) * 1000) / 1000
      const reserved = logs(c.item, 'hold').length,
        released = logs(c.item, 'release').length
      const summary = released
        ? 'Cadangan dilepas'
        : balance < 0
          ? 'Perlu tambahan ' + fmt(-balance) + unit
          : reserved
            ? 'Dicadangkan ' + fmt(demand) + unit
            : 'Sisa setelah alokasi ' + fmt(balance) + unit
      return result(
        summary,
        [
          'Sudah dialokasikan ke pesanan lain ' + fmt(held) + unit,
          ...orders.map((o) => o.name + ' · ' + fmt(+o.count * +o.portion) + unit),
        ],
        ...(released
          ? []
          : reserved
            ? [step('release', 'Lepas cadangan', [t('reason', 'Alasan pelepasan')])]
            : balance >= 0
              ? [step('hold', 'Cadangkan bahan')]
              : []),
      )
    },
  },
  {
    id: 'lot',
    name: 'Jejak kelompok produksi',
    purpose: 'Temukan pesanan yang menggunakan bahan dari kelompok yang sama.',
    fields: [
      t('code', 'Kode bahan'),
      grid('list', 'Hasil produksi', [t('name', 'Kode pesanan'), n('count', 'Jumlah produk')]),
    ],
    run(c) {
      const code = norm(text(c.input, 'code'))
      const items = [
        c.item,
        ...c.other.filter((o) => o.kind === 'lot' && norm(text(o.input, 'code')) === code),
      ].flatMap((o) => rows(o.input))
      unique(rows(c.input))
      const checked = logs(c.item, 'check')
      const remaining = [...new Set(items.map((r) => r.name))].filter(
        (name) => !checked.some((x) => x.order === name),
      )
      return result(
        remaining.length + ' pesanan belum diperiksa',
        [
          'Hanya pesanan dengan kode bahan ini yang tercakup.',
          ...items.map(
            (o) =>
              o.name +
              ' · ' +
              o.count +
              ' produk · ' +
              (checked.find((x) => x.order === o.name)?.state ?? 'Perlu ditelusuri'),
          ),
        ],
        ...(remaining.length
          ? [
              step('check', 'Catat pemeriksaan', [
                pick('order', 'Pesanan', remaining),
                pick('state', 'Hasil', ['Lolos', 'Tahan produk', 'Kerjakan ulang']),
              ]),
            ]
          : []),
      )
    },
  },
  {
    id: 'warranty',
    name: 'Tindak lanjut garansi',
    purpose: 'Hubungkan keluhan berulang dengan servis dan komponen awal.',
    fields: [
      t('code', 'Nomor servis'),
      t('part', 'Komponen'),
      t('issue', 'Keluhan'),
      d('cutoff', 'Akhir garansi'),
      d('date', 'Tanggal keluhan'),
    ],
    run(c) {
      const a = c.input
      const same = c.other.filter(
        (o) => o.kind === 'warranty' && norm(text(o.input, 'part')) === norm(text(a, 'part')),
      )
      const previous = same.filter(
        (o) =>
          norm(text(o.input, 'code')) === norm(text(a, 'code')) &&
          text(o.input, 'date') <= text(a, 'date'),
      )
      const review = logs(c.item, 'review')[0]
      return result(
        review
          ? text(review, 'outcome')
          : text(a, 'date') <= text(a, 'cutoff')
            ? 'Masih dalam masa garansi'
            : 'Melewati masa garansi',
        [
          same.length + ' keluhan lain untuk komponen ini',
          previous.length + ' terkait nomor servis yang sama',
          ...previous.map((r) => text(r.input, 'date') + ' · ' + text(r.input, 'issue')),
        ],
        ...(review
          ? []
          : [
              step('review', 'Catat hasil pemeriksaan', [
                pick('cause', 'Penyebab', ['Berulang', 'Berbeda', 'Belum diketahui']),
                t('outcome', 'Tindakan petugas'),
              ]),
            ]),
      )
    },
  },
  {
    id: 'wait',
    name: 'Daftar tunggu sukarela',
    purpose: 'Tawarkan jadwal yang kosong tanpa menggeser jadwal awal.',
    fields: [
      d('date', 'Tanggal layanan'),
      time('slot', 'Jam yang kosong'),
      grid('list', 'Urutan peminat', [
        t('name', 'Kode pemesan'),
        time('start', 'Mulai tersedia'),
        time('end', 'Akhir tersedia'),
        t('old', 'Jadwal semula'),
      ]),
    ],
    run(c) {
      const options = rows(c.input),
        slot = text(c.input, 'slot')
      unique(options)
      requireThat(
        options.every((r) => r.start < r.end),
        'Jam akhir harus sesudah jam mulai.',
      )
      const matches = options.filter((o) => o.start <= slot && slot < o.end)
      const responses = logs(c.item, 'offer')
      const accepted = responses.find((r) => r.answer === 'Terima')
      const next = matches[responses.length]
      const notes = matches.map(
        (o, i) => o.name + ' · ' + (responses[i]?.answer === 'Terima' ? slot : 'Tetap ' + o.old),
      )
      return result(
        accepted
          ? 'Jadwal diberikan ke ' + accepted.name
          : next
            ? 'Tawarkan ke ' + next.name
            : 'Tidak ada peminat lain',
        notes,
        ...(accepted || !next
          ? []
          : [
              step(
                'offer',
                'Catat jawaban ' + next.name,
                [pick('answer', 'Jawaban', ['Terima', 'Lewati', 'Waktu habis'])],
                (data) => ({ ...data, name: next.name }),
              ),
            ]),
      )
    },
  },
]
