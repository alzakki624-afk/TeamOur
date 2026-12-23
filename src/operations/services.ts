import {
  type Tool,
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
  norm,
  unique,
  answers,
  hasAnswered,
} from './engine'
import { today } from '../model'

export const services: Tool[] = [
  {
    id: 'room',
    name: 'Pemesanan ruang mandiri',
    purpose: 'Cocokkan kapasitas, fasilitas dan waktu yang tersedia.',
    fields: [
      d('date', 'Tanggal'),
      time('start', 'Mulai'),
      time('end', 'Selesai'),
      grid('list', 'Ruang tersedia', [
        t('name', 'Kode ruang'),
        n('capacity', 'Kursi'),
        pick('access', 'Akses kursi roda', ['Ya', 'Tidak']),
        pick('screen', 'Proyektor', ['Ya', 'Tidak']),
      ]),
    ],
    run(c) {
      const a = c.input,
        list = rows(a)
      unique(list)
      requireThat(text(a, 'start') < text(a, 'end'), 'Waktu selesai harus sesudah waktu mulai.')
      const reserved = logs(c.item, 'reserve')
      const busy = [
        ...c.other
          .filter(
            (o) =>
              o.kind === 'room' &&
              o.input.date === a.date &&
              text(o.input, 'start') < text(a, 'end') &&
              text(o.input, 'end') > text(a, 'start'),
          )
          .flatMap((o) => logs(o, 'reserve')),
        ...reserved,
      ]
      const rooms = list.filter((room) => !busy.some((x) => norm(text(x, 'room')) === norm(room.name)))
      const requests = c.replies.filter(
        (r) => r.value.key === 'booking' && !reserved.some((x) => x.id === r.id),
      )
      const combinations = requests.flatMap((r, i) =>
        rooms
          .filter((room) => {
            const request = r.value.data
            return (
              +room.capacity >= num(request, 'people') &&
              (request.access === 'Tidak' || room.access === 'Ya') &&
              (request.screen === 'Tidak' || room.screen === 'Ya')
            )
          })
          .map((room) => ({ name: room.name + ' · permintaan ' + (i + 1), room: room.name, id: r.id })),
      )
      const mine = c.replies.find((r) => r.by === c.actor && r.value.key === 'booking')
      const confirmed = reserved.find((x) => x.id === mine?.id)
      return result(
        confirmed ? 'Ruang Anda · ' + confirmed.room : rooms.length + ' ruang tersedia',
        [
          ...rooms.map((r) => r.name + ' · ' + r.capacity + ' kursi'),
          ...requests.map(
            (r, i) =>
              'Permintaan ' +
              (i + 1) +
              ' · ' +
              r.value.data.people +
              ' kursi · ' +
              combinations
                .filter((x) => x.id === r.id)
                .map((x) => x.room)
                .join(', '),
          ),
        ],
        ...(rooms.length && !confirmed
          ? [
              reply('booking', 'Ajukan pemesanan', [
                n('people', 'Peserta'),
                pick('access', 'Perlu akses kursi roda', ['Ya', 'Tidak']),
                pick('screen', 'Perlu proyektor', ['Ya', 'Tidak']),
              ]),
            ]
          : []),
        ...(combinations.length
          ? [
              step(
                'reserve',
                'Setujui dan siapkan ruang',
                [
                  pick(
                    'choice',
                    'Ruang yang cocok',
                    combinations.map((x) => x.name),
                  ),
                  t('prep', 'Persiapan petugas'),
                ],
                (data) => {
                  const match = combinations.find((x) => x.name === data.choice)!
                  return { room: match.room, id: match.id, prep: data.prep }
                },
              ),
            ]
          : []),
      )
    },
  },
  {
    id: 'intake',
    name: 'Permintaan terpandu',
    purpose: 'Arahkan pemohon ke unit yang sesuai dengan tujuan layanan.',
    fields: [
      grid('list', 'Pilihan layanan', [
        t('name', 'Tujuan'),
        t('unit', 'Unit penerima'),
        t('need', 'Bahan yang dibutuhkan'),
      ]),
    ],
    run(c) {
      const services = rows(c.input)
      unique(services)
      const received = logs(c.item, 'route')
      const pending = c.replies.filter(
        (r) => r.value.key === 'form' && !received.some((x) => x.id === r.id),
      )
      const own = c.replies.find((r) => r.by === c.actor && r.value.key === 'form')
      const receipt = received.find((x) => x.id === own?.id)
      const names = pending.map((r, i) => i + 1 + ' · ' + r.value.data.unit)
      return result(
        receipt ? 'Diteruskan ke ' + receipt.unit : pending.length + ' permintaan menunggu',
        [...pending.map((r, i) => names[i] + ' · ' + r.value.data.detail + ' · ' + r.value.data.date)],
        ...(!receipt
          ? services.map((r, i) =>
              reply(
                'form',
                'Ajukan ' + r.name,
                [t('detail', r.need), d('date', 'Dibutuhkan pada')],
                (data) => ({ ...data, unit: r.unit, choice: String(i + 1), goal: r.name }),
              ),
            )
          : []),
        ...(pending.length
          ? [
              step(
                'route',
                'Catat penerusan',
                [pick('order', 'Permintaan', names), t('reference', 'Nomor pekerjaan')],
                (data) => {
                  const r = pending[names.indexOf(text(data, 'order'))]
                  return { id: r.id, unit: r.value.data.unit, reference: data.reference }
                },
              ),
            ]
          : []),
      )
    },
  },
  {
    id: 'ticket',
    name: 'Tiket perkembangan pribadi',
    purpose: 'Periksa perkembangan permintaan sendiri melalui akun anggota.',
    fields: [t('service', 'Nama layanan'), d('until', 'Penerimaan sampai')],
    run(c) {
      const updates = logs(c.item, 'status')
      const sent = c.replies.filter((r) => r.value.key === 'ticket')
      const own = sent.find((r) => r.by === c.actor)
      const status = (id: string) =>
        text(updates.filter((x) => x.id === id).at(-1) ?? {}, 'stage') || 'Menunggu'
      const cancelled = (by: string) => c.replies.some((r) => r.by === by && r.value.key === 'cancel')
      const active = sent.filter((r) => !cancelled(r.by) && status(r.id) !== 'Selesai')
      const options = active.map((r, i) => i + 1 + ' · ' + r.id.slice(-6))
      const stage = own ? (cancelled(c.actor) ? 'Dibatalkan' : status(own.id)) : ''
      return result(
        own ? 'Tiket ' + own.id.slice(-6) + ' · ' + stage : 'Ajukan tiket layanan',
        c.manager
          ? active.map((r, i) => options[i] + ' · ' + status(r.id) + ' · ' + r.value.data.request)
          : [],
        ...((!own && today() <= text(c.input, 'until')) || stage === 'Perlu bahan'
          ? [
              reply('ticket', own ? 'Lengkapi bahan' : 'Ambil tiket', [
                t('request', 'Keterangan atau acuan berkas'),
              ]),
            ]
          : []),
        ...(['Perlu bahan', 'Menunggu'].includes(stage)
          ? [reply('cancel', 'Batalkan tiket', [t('why', 'Alasan')])]
          : []),
        ...(active.length
          ? [
              step(
                'status',
                'Perbarui tahap',
                [
                  pick('ticket', 'Tiket', options),
                  pick('stage', 'Tahap', ['Perlu bahan', 'Diproses', 'Selesai']),
                ],
                (data) => ({ id: active[options.indexOf(text(data, 'ticket'))].id, stage: data.stage }),
              ),
            ]
          : []),
      )
    },
  },
  {
    id: 'reports',
    name: 'Peta kebutuhan bersama',
    purpose: 'Gabungkan laporan tentang fasilitas yang sama untuk satu kunjungan.',
    fields: [grid('list', 'Fasilitas', [t('name', 'Nama atau kode fasilitas')])],
    run(c) {
      const list = rows(c.input)
      unique(list)
      const incoming = answers(c, 'report')
      const visits = logs(c.item, 'visit'),
        survey = answers(c, 'rating')
      const grouped = list.map((r) => ({
        name: r.name,
        count: incoming.filter((x) => x.name === r.name).length,
      }))
      return result(
        visits.length + ' kunjungan · ' + survey.length + ' tanggapan',
        [
          ...grouped.map((r) => r.name + ' · ' + r.count + ' laporan'),
          ...incoming.map((x) => x.name + ' · ' + x.detail),
          ...survey.map((x) => x.visit + ' · ' + x.outcome),
        ],
        reply('report', 'Laporkan kebutuhan', [
          pick(
            'name',
            'Fasilitas',
            list.map((r) => r.name),
          ),
          t('detail', 'Kondisi fasilitas'),
        ]),
        ...(incoming.length
          ? [
              step('visit', 'Catat kunjungan', [
                pick(
                  'name',
                  'Fasilitas',
                  grouped.filter((g) => g.count).map((r) => r.name),
                ),
                t('work', 'Hasil perbaikan'),
              ]),
            ]
          : []),
        ...(visits.length
          ? [
              reply('rating', hasAnswered(c, 'rating') ? 'Nilai ulang' : 'Nilai perbaikan', [
                pick(
                  'visit',
                  'Kunjungan',
                  visits.map((v, i) => i + 1 + ' · ' + v.name),
                ),
                pick('outcome', 'Penilaian', ['Berfungsi', 'Perlu kunjungan lain']),
              ]),
            ]
          : []),
      )
    },
  },
]
