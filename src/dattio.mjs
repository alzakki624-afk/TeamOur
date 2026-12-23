const base = 'https://api.dattioai.com/v1'
export const modelNames = Object.freeze(['DeepSeek V4 Pro', 'GLM 5.3', 'Kimi K2.8'])

export async function catalog(request = fetch) {
  const response = await request(base + '/models', {
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw Error('Katalog Dattio belum dapat diakses.')
  const { data } = await response.json()
  if (!Array.isArray(data) || !data.every((m) => typeof m?.id === 'string'))
    throw Error('Katalog Dattio tidak terbaca.')
  const ids = data.map((m) => m.id)
  return {
    checkedAt: new Date().toISOString(),
    count: ids.length,
    models: modelNames.map((name) => {
      const slug = name.toLowerCase().replaceAll(' ', '-')
      const matches = ids.filter((id) => id === name || id === slug)
      return { name, id: matches.length === 1 ? matches[0] : null }
    }),
  }
}

export function counts(tasks) {
  const count = (state) => tasks.filter((t) => t.status === state).length
  return {
    total: tasks.length,
    selesai: count('Terverifikasi'),
    terhambat: count('Terhambat'),
    ditinjau: count('Ditinjau'),
    revisi: count('Perlu revisi'),
  }
}

async function complete(messages, { name, token, request = fetch, beforeSend }, limit) {
  if (!modelNames.includes(name)) throw Error('Pilih model yang diizinkan.')
  if (!token?.trim()) throw Error('Kunci server belum diatur.')
  const { models } = await catalog(request)
  const model = models.find((entry) => entry.name === name)?.id
  if (!model) throw Error('Model tidak tersedia.')
  beforeSend?.()
  const response = await request(base + '/chat/completions', {
    method: 'POST',
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(32000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      max_tokens: 1400,
      messages,
    }),
  })
  if (!response.ok) throw Error('Layanan Dattio belum dapat menjawab.')
  const result = await response.json()
  const text = result?.choices?.[0]?.message?.content
  if (
    result?.model !== model ||
    typeof text !== 'string' ||
    !text.trim() ||
    text.includes(token) ||
    text.length > limit ||
    result.choices[0].finish_reason === 'length'
  )
    throw Error('Respons tidak sesuai permintaan.')
  return { model: name, text: text.trim() }
}

export async function requestAdvice(input, options = {}) {
  const { model, text } = await complete(
    [
      {
        role: 'system',
        content:
          'Anda membantu pengelola tim. Jawab dalam bahasa Indonesia, 2 atau 3 kalimat singkat. Tentukan satu prioritas beserta alasan dan satu langkah berikutnya. Gunakan hanya data yang diberikan. Hindari mengarang nama, tanggal, statistik atau hasil pengujian. Jangan gunakan markdown.',
      },
      { role: 'user', content: input },
    ],
    options,
    1600,
  )
  return { model, text: text.replace(/\u2014/g, '-') }
}

const destinations = {
  dashboard: 'Dasbor, ringkasan proyek',
  projects: 'Proyek, daftar dan rincian proyek',
  'my-tasks': 'Tugas saya, pekerjaan pribadi dan tenggat',
  team: 'Beban tim, kapasitas anggota',
  reports: 'Laporan, kemajuan dan waktu tinjauan',
  risks: 'Risiko, hambatan dan tindak lanjut',
  evidence: 'Bukti, tinjau kiriman atau minta revisi',
  activity: 'Aktivitas, riwayat perubahan',
  workspace: 'Ruang kerja, anggota dan jadwal',
  settings: 'Pengaturan akun dan tampilan adaptif',
  profile: 'Profil saya, data pribadi',
  notifications: 'Notifikasi',
  search: 'Pencarian ruang kerja',
  'create-task': 'Formulir tugas baru',
  'create-project': 'Formulir proyek baru',
}
const guide = [
  'Anda asisten TeamOur. Jawab pertanyaan umum dan pertanyaan penggunaan TeamOur secara ringkas dalam bahasa Indonesia, teks biasa tanpa tanda pisah panjang.',
  'Jangan mengarang data proyek. Anda hanya mengetahui percakapan ini dan hitungan yang disertakan. Jangan meminta kata sandi atau kunci akses.',
  'Anda tidak bisa menjalankan tindakan. Bila relevan, sarankan satu pintasan opsional di baris terakhir dengan format persis [AKSI:projects]. Pengguna menentukan apakah akan membukanya.',
  ...Object.entries(destinations).map(([id, label]) => id + ' = ' + label),
].join('\n')

export function validChatMessages(messages) {
  return (
    Array.isArray(messages) &&
    messages.length <= 9 &&
    messages.at(-1)?.role === 'user' &&
    messages.every(
      (message) =>
        (message?.role === 'user' || message?.role === 'assistant') &&
        typeof message.content === 'string' &&
        message.content.length <= (message.role === 'user' ? 2000 : 6000) &&
        !!message.content.trim(),
    )
  )
}

export async function requestChat(messages, options = {}) {
  const turns = Array.isArray(messages) ? messages.slice(-9) : []
  if (!validChatMessages(turns)) throw Error('Isi percakapan tidak valid.')
  let content = guide
  if (options.stats !== undefined) {
    const { total, selesai, terhambat, ditinjau, revisi } = options.stats ?? {}
    const stats = { total, selesai, terhambat, ditinjau, revisi }
    if (!Object.values(stats).every((value) => Number.isSafeInteger(value) && value >= 0))
      throw Error('Hitungan proyek tidak valid.')
    content += '\nJumlah tugas proyek saat ini per status ' + JSON.stringify(stats)
  }
  const { model, text } = await complete(
    [
      { role: 'system', content },
      ...turns.map(({ role, content }) => ({ role, content: content.trim() })),
    ],
    options,
    6040,
  )
  const marker = text.match(/(?:^|\n)\[AKSI:([^\]\r\n]*)\]$/)
  const answer = marker ? text.slice(0, marker.index).trimEnd() : text
  if (!answer || answer.length > 6000) throw Error('Respons tidak sesuai permintaan.')
  const result = { model, text: answer.replace(/\u2014/g, '-') }
  if (marker && Object.hasOwn(destinations, marker[1])) result.action = marker[1]
  return result
}
