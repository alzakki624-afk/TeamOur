export type ChatFile = { name: string; size: number } & (
  { kind: 'image'; dataUrl: string } | { kind: 'text'; text: string }
)

export const MAX_CHAT_FILES = 3
const textTypes = ['txt', 'md', 'csv', 'tsv', 'json', 'log']
export const CHAT_ACCEPT = [
  ...textTypes.map((extension) => '.' + extension),
  '.pdf',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  'image/png',
  'image/jpeg',
  'image/webp',
].join(',')

const MiB = 1024 * 1024
const textLimit = 12000
const tooLong = 'Teks lampiran melebihi 12.000 karakter. Kirim bagian yang diperlukan saja.'
const invalidImage = 'Gambar tidak terbaca. Pilih PNG, JPG, atau WebP yang valid.'
const unsupported = 'Pilih gambar PNG, JPG, WebP atau dokumen PDF, DOCX, TXT, MD, CSV, TSV, JSON, LOG.'
const binary = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
const secret = /\bsk-[a-z\d-]{18,}|-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/i

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  const value = bytes < MiB ? bytes / 1024 : bytes / MiB
  return value.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + (bytes < MiB ? ' KB' : ' MB')
}

function decode(bytes: Uint8Array) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw Error('Teks tidak terbaca. Simpan berkas dengan pengodean UTF-8.')
  }
}

async function readDocx(bytes: Uint8Array) {
  const { unzipSync } = await import('fflate')
  const key = 'word/document.xml'
  const invalid = 'Dokumen Word tidak terbaca. Simpan ulang sebagai DOCX tanpa kata sandi.'
  let xml: Uint8Array
  try {
    let found = false
    const parts = unzipSync(bytes, {
      filter(entry) {
        if (entry.name !== key) return false
        if (found || entry.originalSize > 2 * MiB || entry.size > 2 * MiB) throw Error(invalid)
        found = true
        return true
      },
    })
    xml = parts[key]
    if (!xml?.length || xml.length > 2 * MiB) throw Error(invalid)
  } catch {
    throw Error(invalid)
  }
  const data = decode(xml)
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(data)) throw Error(invalid)
  const doc = new DOMParser().parseFromString(data, 'application/xml')
  const root = doc.documentElement
  if (root.localName !== 'document' || !root.namespaceURI || doc.querySelector('parsererror'))
    throw Error(invalid)
  let text = ''
  for (const node of root.getElementsByTagNameNS(root.namespaceURI, '*')) {
    if (node.localName === 't') text += node.textContent
    else if (node.localName === 'tab') text += '\t'
    else if (['br', 'cr', 'p'].includes(node.localName) && text) text += '\n'
    if (text.length > textLimit) throw Error(tooLong)
  }
  return text
}

async function readPdf(bytes: Uint8Array) {
  const invalid = 'PDF tidak terbaca. Pilih PDF berisi teks tanpa kata sandi.'
  if (decode(bytes.slice(0, 5)) !== '%PDF-') throw Error(invalid)
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?worker&url'),
  ]).catch(() => {
    throw Error('Pembaca PDF belum tersedia. Periksa jaringan atau lampirkan teksnya.')
  })
  pdf.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdf.getDocument({
    data: bytes,
    useWasm: false,
    useWorkerFetch: false,
    disableFontFace: true,
    useSystemFonts: false,
    stopAtErrors: true,
    verbosity: 0,
  })
  const tooMany = 'PDF melebihi 40 halaman. Pilih bagian yang diperlukan saja.'
  const timeout = setTimeout(() => void task.destroy().catch(() => {}), 20000)
  try {
    const document = await task.promise
    if (document.numPages > 40) throw Error(tooMany)
    let text = ''
    for (let n = 1; n <= document.numPages; n++) {
      const page = await document.getPage(n)
      const content = await page.getTextContent()
      const start = text.length
      for (const item of content.items) {
        if (!('str' in item)) continue
        text += item.str + (item.hasEOL ? '\n' : '')
        if (text.length > textLimit) throw Error(tooLong)
      }
      const section = text.slice(start).trim()
      text = text.slice(0, start) + '[Halaman ' + n + '] ' + (section || '[Teks tidak terbaca]') + '\n'
      page.cleanup()
    }
    if (!text.replace(/\[Halaman \d+\]|\[Teks tidak terbaca\]/g, '').trim()) return ''
    return text
  } catch (error) {
    if (error instanceof Error && [tooLong, tooMany].includes(error.message)) throw error
    throw Error(invalid)
  } finally {
    clearTimeout(timeout)
    await task.destroy().catch(() => {})
  }
}

async function readImage(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const magic = String.fromCharCode(...bytes)
  if (
    !magic.startsWith('\x89PNG\r\n\x1a\n') &&
    !magic.startsWith('\xff\xd8\xff') &&
    !(magic.startsWith('RIFF') && magic.slice(8) === 'WEBP')
  )
    throw Error(invalidImage)
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error(invalidImage)
  })
  try {
    const { width, height } = bitmap
    if (!width || !height || width * height > 40_000_000)
      throw Error('Resolusi gambar tidak didukung. Pilih gambar hingga 40 megapiksel.')
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw Error(invalidImage)
    for (const [edge, quality] of [
      [1800, 0.91],
      [1600, 0.8],
      [1280, 0.74],
      [960, 0.68],
    ]) {
      const scale = Math.min(1, edge / Math.max(width, height))
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      context.fillStyle = 'white'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const url = canvas.toDataURL('image/jpeg', quality)
      if (url.startsWith('data:image/jpeg;base64,/9j/') && url.length <= 600000) return url
    }
    throw Error('Ukuran gambar masih terlalu besar. Pilih tangkapan layar yang lebih kecil.')
  } finally {
    bitmap.close()
  }
}

export async function readChatFile(file: File): Promise<ChatFile> {
  const name = file.name.trim()
  const size = file.size
  if (!name || name.length > 255 || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069/\\]/.test(name))
    throw Error('Ubah nama lampiran menjadi nama yang lebih singkat dan sederhana.')
  if (!size) throw Error('Berkas kosong. Pilih lampiran lain.')
  if (size > 8 * MiB) throw Error('Ukuran maksimum setiap lampiran 8 MB.')
  if (secret.test(name)) throw Error('Hapus kunci akses dari nama berkas.')
  const ext = name.split('.').at(-1)!.toLowerCase()
  if (['png', 'jpeg', 'jpg', 'webp'].includes(ext) || /^image\/(?:png|jpeg|webp)$/.test(file.type))
    return { name, size, kind: 'image', dataUrl: await readImage(file) }
  if (!textTypes.includes(ext) && ext !== 'pdf' && ext !== 'docx') throw Error(unsupported)
  if (textTypes.includes(ext) && size > textLimit * 4) throw Error(tooLong)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const raw =
    ext === 'docx' ? await readDocx(bytes) : ext === 'pdf' ? await readPdf(bytes) : decode(bytes)
  const text = raw.replace(/\r\n?/g, '\n').trim()
  if (binary.test(raw)) throw Error('Isi lampiran bukan teks biasa. Pilih berkas lain.')
  if (!text) throw Error('Teks tidak ditemukan. Jika dokumen berupa pindaian, kirim tangkapan layar.')
  if (text.length > textLimit) throw Error(tooLong)
  if (secret.test(text)) throw Error('Lampiran memuat kunci akses. Hapus kunci sebelum mengirim.')
  return { name, size, kind: 'text', text }
}
