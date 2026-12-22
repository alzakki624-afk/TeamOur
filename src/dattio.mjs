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

export async function requestAdvice(input, { name, token, request = fetch, beforeSend } = {}) {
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
      messages: [
        {
          role: 'system',
          content:
            'Anda membantu pengelola tim. Jawab dalam bahasa Indonesia, 2 atau 3 kalimat singkat. Tentukan satu prioritas beserta alasan dan satu langkah berikutnya. Gunakan hanya data yang diberikan. Hindari mengarang nama, tanggal, statistik atau hasil pengujian. Jangan gunakan markdown.',
        },
        { role: 'user', content: input },
      ],
    }),
  })
  if (!response.ok) throw Error('Layanan Dattio belum dapat menjawab.')
  const result = await response.json()
  const text = result.choices?.[0]?.message?.content
  if (
    result.model !== model ||
    typeof text !== 'string' ||
    !text.trim() ||
    text.includes(token) ||
    text.length > 1600 ||
    result.choices[0].finish_reason === 'length'
  )
    throw Error('Respons tidak sesuai permintaan.')
  return { model: name, text: text.trim().replaceAll(String.fromCharCode(8212), '-') }
}
