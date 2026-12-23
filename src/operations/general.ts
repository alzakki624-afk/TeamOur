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
  num,
  text,
  logs,
  requireThat,
  unique,
  answers,
  hasAnswered,
  median,
  fmt,
  clock,
  mins,
  decision,
  stop,
} from './engine'
import { today } from '../model'

export function itinerary(stops: Row[], start: number, ordered = false) {
  let best = { finish: Infinity, plan: [] as string[] }
  function visit(left: Row[], at: number, plan: string[]) {
    if (at >= best.finish) return
    if (!left.length) {
      best = { finish: at, plan }
      return
    }
    for (const next of ordered ? left.slice(0, 1) : left) {
      const arrival = Math.max(at + Number(next.travel), mins(next.open))
      const end = arrival + Number(next.stay)
      if (end <= mins(next.end))
        visit(
          left.filter((r) => r !== next),
          end,
          [...plan, clock(arrival) + ' - ' + clock(end) + ' · ' + next.name],
        )
    }
  }
  visit(stops, start, [])
  return best
}
export const general: Tool[] = [
  {
    id: 'route',
    name: 'Rencana sekali jalan',
    purpose: 'Bandingkan urutan kunjungan dengan batas jam buka.',
    fields: [
      time('start', 'Berangkat'),
      pick('mode', 'Urutan', ['Cari waktu selesai tercepat', 'Ikuti urutan saya']),
      grid(
        'list',
        'Tujuan',
        [
          t('name', 'Tempat'),
          time('open', 'Buka'),
          time('end', 'Tutup'),
          n('travel', 'Menit perjalanan', 0, 720),
          n('stay', 'Menit kegiatan', 1, 720),
        ],
        2,
        7,
      ),
    ],
    run(c) {
      const stops = rows(c.input)
      unique(stops)
      requireThat(
        stops.every((r) => r.open < r.end),
        'Gunakan jam buka sebelum jam tutup pada hari yang sama.',
      )
      const best = itinerary(stops, mins(text(c.input, 'start')), c.input.mode === 'Ikuti urutan saya')
      requireThat(
        best.plan.length,
        'Tidak semua tujuan terjangkau. Ubah jam berangkat atau pisahkan kunjungan.',
      )
      const count = logs(c.item, 'visited').length
      return result(
        'Perkiraan selesai ' + clock(best.finish),
        [
          'Waktu tempuh ke tiap tempat dianggap sama dari semua titik.',
          ...best.plan.map((s, i) => (i < count ? 'Selesai · ' + s : s)),
        ],
        ...(count < best.plan.length
          ? [step('visited', 'Tandai kunjungan ' + (count + 1), [], () => ({ stop: best.plan[count] }))]
          : []),
      )
    },
  },
  {
    id: 'shopping',
    name: 'Daftar belanja lintas kegiatan',
    purpose: 'Gabungkan bahan sejenis dan bagi pembelian ke kegiatan awal.',
    fields: [
      t('item', 'Nama dan spesifikasi barang'),
      t('unit', 'Satuan yang disepakati'),
      grid('list', 'Kegiatan', [t('name', 'Kegiatan'), n('qty', 'Jumlah')]),
    ],
    run(c) {
      const list = rows(c.input)
      unique(list)
      const bought = logs(c.item, 'buy').reduce((s, row) => s + num(row, 'count'), 0)
      let stock = bought,
        remaining = 0
      const allocations = list.map((r) => {
        const share = Math.min(stock, +r.qty)
        stock -= share
        remaining += +r.qty - share
        return r.name + ' · ' + share + ' dari ' + r.qty + ' ' + c.input.unit
      })
      return result(
        remaining ? 'Sisa belanja ' + remaining + ' ' + c.input.unit : 'Semua kebutuhan terpenuhi',
        allocations,
        ...(remaining
          ? [
              step('buy', 'Catat pembelian', [
                n('count', 'Jumlah dibeli', 1, remaining),
                t('buyer', 'Pembeli atau acuan struk'),
              ]),
            ]
          : []),
      )
    },
  },
  {
    id: 'estimate',
    name: 'Uji perkiraan bersama',
    purpose: 'Uji prediksi jumlah peserta tanpa membuat peringkat anggota.',
    fields: [t('event', 'Kegiatan'), d('date', 'Tanggal kegiatan')],
    run(c) {
      const final = logs(c.item, 'actual')[0]
      if (final)
        return result('Median selisih ' + final.error + ' peserta', [
          'Kehadiran ' + final.count,
          'Median perkiraan ' + final.median,
          text(final, 'lesson'),
        ])
      const votes = answers(c, 'predict')
      return result(
        c.manager
          ? votes.length + ' prediksi terkunci'
          : hasAnswered(c, 'predict')
            ? 'Perkiraan terkunci'
            : 'Ajukan perkiraan Anda',
        [],
        ...(hasAnswered(c, 'predict')
          ? []
          : [reply('predict', 'Kunci perkiraan', [n('estimate', 'Peserta', 0), t('why', 'Asumsi')])]),
        ...(votes.length
          ? [
              step(
                'actual',
                'Catat kehadiran',
                [n('count', 'Peserta hadir', 0), t('lesson', 'Pelajaran bersama')],
                (data) => ({
                  ...data,
                  error: fmt(
                    median(votes.map((r) => Math.abs(num(r, 'estimate') - num(data, 'count')))),
                  ),
                  median: fmt(median(votes.map((r) => num(r, 'estimate')))),
                }),
              ),
            ]
          : []),
      )
    },
  },
  {
    id: 'impact',
    name: 'Manfaat setelah proyek',
    purpose: 'Bandingkan pengukuran sebelum dan sesudah perubahan layanan.',
    fields: [
      t('metric', 'Ukuran dan satuan', 'Waktu antre dalam menit'),
      d('due', 'Rencana ukur ulang'),
      pick('direction', 'Tujuan', ['Turun', 'Naik']),
      grid('list', 'Pengukuran awal', [n('value', 'Hasil', 0)]),
    ],
    run(c) {
      const initial = median(rows(c.input).map((r) => +r.value))
      const after = logs(c.item, 'again')[0],
        final = decision(c)
      if (!after)
        return result(
          'Median awal ' + fmt(initial),
          ['Ukur kembali pada ' + c.input.due + ' dengan kondisi sebanding.'],
          step('again', 'Catat pengukuran ulang', [
            grid('list', 'Pengukuran ulang', [n('value', 'Hasil', 0)]),
            t('context', 'Perubahan volume atau kondisi'),
          ]),
        )
      const end = median(rows(after).map((r) => +r.value))
      return result(
        final ||
          (end === initial
            ? 'Belum berubah'
            : end > initial === (c.input.direction === 'Naik')
              ? 'Bergerak sesuai tujuan'
              : 'Bergerak berlawanan'),
        [
          'Median ' + fmt(initial) + ' menjadi ' + fmt(end) + ' · selisih ' + fmt(end - initial),
          text(after, 'context'),
        ],
        ...(final ? [] : [stop('Pilih tindak lanjut', ['Pertahankan', 'Ubah alur', 'Ukur ulang'])]),
      )
    },
  },
  {
    id: 'limit',
    name: 'Batas percobaan',
    purpose: 'Tetapkan syarat keberhasilan dan batas jam sebelum mencoba layanan.',
    fields: [
      n('limit', 'Batas jam kerja'),
      n('target', 'Peminat minimum'),
      d('date', 'Tanggal evaluasi'),
    ],
    run(c) {
      const entries = logs(c.item, 'update'),
        hours = entries.reduce((s, o) => s + num(o, 'hours'), 0),
        count = entries.reduce((s, o) => s + num(o, 'people'), 0)
      const due = hours >= num(c.input, 'limit') || today() >= text(c.input, 'date'),
        achieved = count >= num(c.input, 'target')
      const final = decision(c)
      return result(
        final || (due ? 'Waktunya memutuskan' : achieved ? 'Minat sudah cukup' : 'Percobaan berjalan'),
        [
          hours + ' dari ' + c.input.limit + ' jam',
          count + ' dari ' + c.input.target + ' peminat',
          due && !achieved ? 'Batas tercapai sebelum target.' : 'Evaluasi ' + c.input.date,
        ],
        ...(final
          ? []
          : [
              step(
                'update',
                'Catat perkembangan',
                [n('hours', 'Tambahan jam', 0), n('people', 'Peminat baru', 0)],
                (data) => {
                  requireThat(
                    num(data, 'hours') + num(data, 'people') > 0,
                    'Tambahkan jam kerja atau peminat baru.',
                  )
                },
              ),
              stop('Putuskan percobaan', ['Lanjutkan', 'Ubah', 'Hentikan']),
            ]),
      )
    },
  },
]
