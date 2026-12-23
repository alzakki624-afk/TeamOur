import {
  type Tool,
  t,
  n,
  d,
  qty,
  grid,
  pick,
  step,
  reply,
  result,
  rows,
  num,
  text,
  logs,
  norm,
  fmt,
  requireThat,
  unique,
  answers,
  hasAnswered,
} from './engine'

export const education: Tool[] = [
  {
    id: 'pairs',
    name: 'Pasangan belajar',
    purpose: 'Cari pertukaran keterampilan dua arah dengan persetujuan peserta.',
    fields: [
      grid('list', 'Keterampilan', [t('name', 'Bidang latihan')], 2),
      d('until', 'Batas latihan'),
    ],
    run(c) {
      const list = rows(c.input)
      unique(list)
      const skills = list.map((s) => s.name)
      const offers = answers(c, 'skill')
      const pairs = offers.flatMap((p, i) =>
        offers
          .slice(i + 1)
          .filter((q) => p.offer === q.need && p.need === q.offer && p.code !== q.code)
          .map((q) => p.code + ' + ' + q.code + ' · ' + p.offer + ' / ' + q.offer),
      )
      const pair = logs(c.item, 'pair')[0],
        first = logs(c.item, 'first')[0],
        second = logs(c.item, 'second')[0]
      if (pair)
        return result(
          second ? 'Kedua sesi selesai' : first ? 'Sesi kedua siap' : 'Pasangan disepakati',
          [
            text(pair, 'name'),
            ...(first ? ['Latihan pertama · ' + first.work] : []),
            ...(second ? ['Latihan kedua · ' + second.work] : []),
          ],
          ...(second
            ? []
            : [
                step(first ? 'second' : 'first', 'Catat hasil latihan', [
                  t('work', 'Hasil latihan mandiri'),
                ]),
              ]),
        )
      return result(
        c.manager ? pairs.length + ' pasangan cocok' : 'Tawarkan pertukaran',
        pairs,
        reply(
          'skill',
          'Ajukan pertukaran',
          [
            t('code', 'Nama panggilan'),
            pick('offer', 'Bisa mengajar', skills),
            pick('need', 'Ingin belajar', skills),
          ],
          (data) => {
            requireThat(data.offer !== data.need, 'Pilih dua keterampilan berbeda.')
          },
        ),
        ...(pairs.length
          ? [
              step('pair', 'Catat kesediaan kedua pihak', [
                pick('name', 'Pasangan', pairs),
                t('agreement', 'Kesepakatan dua sesi'),
              ]),
            ]
          : []),
      )
    },
  },
  {
    id: 'repeat',
    name: 'Uji ulang mandiri',
    purpose: 'Bandingkan dua hasil tanpa menampilkan nilai awal sebelum pengujian.',
    fields: [t('steps', 'Acuan prosedur'), t('unit', 'Satuan hasil'), qty('margin', 'Toleransi mutlak')],
    run(c) {
      const final = logs(c.item, 'show')[0]
      if (final)
        return result(
          num(final, 'gap') <= num(c.input, 'margin') ? 'Dalam toleransi' : 'Periksa perbedaan',
          ['Selisih ' + fmt(num(final, 'gap')) + ' ' + text(c.input, 'unit'), text(final, 'why')],
        )
      const results = c.replies
        .filter((r) => r.value.key === 'measure')
        .sort((a, b) => a.updatedAt - b.updatedAt)
      const gap =
        results.length >= 2
          ? Math.abs(num(results[0].value.data, 'value') - num(results[1].value.data, 'value'))
          : 0
      return result(
        c.manager ? results.length + ' pengukuran terkunci' : 'Uji dengan prosedur yang sama',
        results.length >= 2
          ? [
              'Dua hasil pertama berselisih ' + fmt(gap),
              ...results.slice(0, 2).map((x) => text(x.value.data, 'conditions')),
            ]
          : ['Gunakan dua akun berbeda. Nilai dikunci saat dikirim.'],
        ...(!hasAnswered(c, 'measure')
          ? [
              reply('measure', 'Kunci hasil', [
                qty('value', 'Hasil pengukuran'),
                t('conditions', 'Kondisi pengujian'),
              ]),
            ]
          : []),
        ...(results.length >= 2
          ? [
              step('show', 'Terbitkan kesimpulan', [t('why', 'Catatan kondisi')], (data) => ({
                ...data,
                gap: String(gap),
              })),
            ]
          : []),
      )
    },
  },
  {
    id: 'skills',
    name: 'Peta kompetensi kelas',
    purpose: 'Temukan keterampilan yang perlu dilatih lagi dengan membedakan data kosong.',
    fields: [
      n('total', 'Jumlah peserta'),
      grid(
        'list',
        'Hasil per keterampilan',
        [t('name', 'Keterampilan'), n('assessed', 'Dinilai', 0), n('passed', 'Menguasai', 0)],
        1,
      ),
    ],
    run(c) {
      const list = rows(c.input),
        total = num(c.input, 'total')
      unique(list)
      const records = logs(c.item, 'clinic')
      const notes = list.map((r) => {
        requireThat(
          +r.passed <= +r.assessed && +r.assessed <= total,
          'Periksa jumlah peserta untuk ' + r.name + '.',
        )
        const follow = records.find((x) => x.name === r.name)
        if (!follow)
          return (
            r.name +
            ' · ' +
            (+r.assessed - +r.passed) +
            ' perlu latihan · ' +
            (total - +r.assessed) +
            ' belum dinilai'
          )
        return (
          r.name +
          ' · sebelum ' +
          r.passed +
          ' dari ' +
          r.assessed +
          ' · sesudah ' +
          follow.count +
          ' dari ' +
          r.assessed
        )
      })
      const targets = list.filter(
        (r) => +r.passed < +r.assessed && !records.some((x) => x.name === r.name),
      )
      return result(
        targets.length + ' bidang perlu latihan',
        notes,
        ...(targets.length
          ? [
              step(
                'clinic',
                'Catat latihan lanjutan',
                [
                  pick(
                    'name',
                    'Bidang',
                    targets.map((r) => r.name),
                  ),
                  t('exercise', 'Bentuk latihan'),
                  n('count', 'Menguasai sesudah latihan', 0, total),
                ],
                (data) => {
                  requireThat(
                    num(data, 'count') <= Number(targets.find((r) => r.name === data.name)?.assessed),
                    'Gunakan kelompok peserta yang sama.',
                  )
                },
              ),
            ]
          : []),
      )
    },
  },
  {
    id: 'critique',
    name: 'Pertukaran kritik antarkelas',
    purpose: 'Tukar masukan tanpa nama dan hubungkan saran ke revisi.',
    fields: [
      t('a', 'Kode kelas penyusun'),
      t('b', 'Kode kelas peninjau'),
      t('work', 'Rancangan tanpa identitas'),
      t('focus', 'Aspek yang perlu ditinjau'),
    ],
    run(c) {
      requireThat(
        norm(text(c.input, 'a')) !== norm(text(c.input, 'b')),
        'Masukkan dua kode kelas berbeda.',
      )
      const suggestions = answers(c, 'feedback'),
        reviewed = logs(c.item, 'publish')
      const decisions = logs(c.item, 'revise')
      const pending = reviewed.filter((o) => !decisions.some((x) => x.ref === o.ref))
      const available = suggestions
        .map((_, i) => String(i + 1))
        .filter((i) => !reviewed.some((x) => x.ref === i))
      return result(
        pending.length + ' masukan menunggu tanggapan',
        [
          ...reviewed.map((x) => 'Masukan ' + x.ref + ' · ' + x.content),
          ...decisions.map((x) => 'Masukan ' + x.ref + ' · ' + x.reason),
          ...(c.manager ? suggestions.map((x, i) => 'Untuk pengajar ' + (i + 1) + ' · ' + x.note) : []),
        ],
        reply('feedback', 'Kirim ke pengajar', [t('note', 'Saran spesifik tanpa identitas')]),
        ...(available.length
          ? [
              step('publish', 'Bagikan setelah ditinjau', [
                pick('ref', 'Nomor masukan', available),
                t('content', 'Isi yang aman dibagikan'),
              ]),
            ]
          : []),
        ...(pending.length
          ? [
              step('revise', 'Catat tanggapan', [
                pick(
                  'ref',
                  'Nomor masukan',
                  pending.map((x) => text(x, 'ref')),
                ),
                pick('choice', 'Pilihan', ['Revisi', 'Pertahankan', 'Laporkan']),
                t('reason', 'Acuan revisi atau alasan'),
              ]),
            ]
          : []),
      )
    },
  },
  {
    id: 'defense',
    name: 'Sidang keputusan',
    purpose: 'Uji pemahaman anggota atas konsekuensi pilihan kelompok.',
    fields: [
      t('why', 'Keputusan awal'),
      t('criteria', 'Rubrik penilaian'),
      grid('list', 'Skenario', [t('name', 'Perubahan keadaan')], 2),
    ],
    run(c) {
      const list = rows(c.input)
      unique(list)
      const scenario =
        list[Array.from(c.actor).reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % list.length].name
      const closed = logs(c.item, 'publish')[0]
      if (closed)
        return result(closed.passed + ' dari ' + closed.total + ' memenuhi rubrik', [
          text(closed, 'lesson'),
        ])
      const submissions = answers(c, 'response')
      return result(
        'Skenario Anda · ' + scenario,
        c.manager
          ? submissions.map((r) => r.scenario + ' · ' + r.answer)
          : ['Jawaban tersedia untuk pengajar.'],
        ...(hasAnswered(c, 'response')
          ? []
          : [
              reply(
                'response',
                'Kunci jawaban',
                [
                  pick('method', 'Bentuk jawaban', ['Tertulis', 'Catatan lisan']),
                  t('answer', 'Pilihan alternatif dan konsekuensinya'),
                ],
                (data) => ({ ...data, scenario }),
              ),
            ]),
        ...(submissions.length
          ? [
              step(
                'publish',
                'Terbitkan hasil kelompok',
                [
                  n('passed', 'Memenuhi rubrik', 0, submissions.length),
                  t('lesson', 'Umpan balik bersama'),
                ],
                (data) => ({ ...data, total: String(submissions.length) }),
              ),
            ]
          : []),
      )
    },
  },
]
