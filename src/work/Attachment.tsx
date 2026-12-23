import { useMemo, useEffect, useRef, useState } from 'react'
import { useApp } from '../app'
import { workspaceSize, spaceLimit } from '../access/syncPreview'
import { requestLimitMB, shared } from '../shared'
import { FileDown, Trash2 } from 'lucide-react'
import type { Evidence } from '../model'
type Attachment = NonNullable<Evidence['attachment']>
import { localAttachmentLimit, privateAttachmentLimit } from '../limits'
export const maxFileSize = shared ? privateAttachmentLimit : localAttachmentLimit
const formats = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf']

function PdfPreview({ file }: { file: Attachment }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const data = Uint8Array.from(atob(file.data.split(',')[1]), (c) => c.charCodeAt(0))
    const local = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }))
    setUrl(local)
    return () => URL.revokeObjectURL(local)
  }, [file.data])
  return (
    <details className="wk-extra">
      <summary>Pratinjau PDF</summary>
      {url && (
        <object
          className="wk-pdf"
          data={url}
          type="application/pdf"
          aria-label={'Pratinjau ' + file.name}
        >
          Pratinjau tidak tersedia. Gunakan tombol unduh di bawah.
        </object>
      )}
    </details>
  )
}
export function AttachmentPreview({ file }: { file: Attachment }) {
  const pdf = file.data.startsWith('data:application/pdf;base64,')
  if (!formats.some((type) => file.data.startsWith('data:' + type + ';base64,')))
    return <span>Berkas tidak dikenali.</span>
  return (
    <div className="wk-preview">
      {pdf && <PdfPreview file={file} />}
      {!pdf && <img src={file.data} alt={'Pratinjau ' + file.name} />}
      <a className="wk-file" download={file.name} href={file.data}>
        <FileDown size={20} />
        <span>
          Unduh {file.name}
          <small>{Math.ceil(file.size / 1024)} KB</small>
        </span>
      </a>
    </div>
  )
}

async function compactImage(file: File, limit: number) {
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error()
    for (const edge of [1800, 1400, 1100, 850, 640]) {
      const ratio = Math.min(1, edge / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/webp', 0.82),
      )
      if (blob && blob.size <= limit)
        return new File(
          [blob],
          file.name.replace(/\.[^.]+$/, '') +
            '-ringkas.' +
            (blob.type === 'image/webp' ? 'webp' : 'png'),
          { type: blob.type },
        )
    }
    throw Error()
  } finally {
    bitmap.close()
  }
}

function SpaceUsage({ files }: { files: Attachment[] }) {
  const { db } = useApp()
  const bytes = useMemo(() => workspaceSize(db), [db])
  const size = bytes + new Blob([JSON.stringify(files)]).size
  const near = size > spaceLimit * 0.9
  return (
    <p className={near ? 'error' : 'muted small'} role={near ? 'alert' : undefined}>
      Perkiraan data ruang beserta lampiran ini{' '}
      {(size / 1024 / 1024).toLocaleString('id-ID', { maximumFractionDigits: 2 })} MB dari batas kirim{' '}
      {requestLimitMB} MB.
      {size > spaceLimit
        ? ' Data terlalu besar. Hapus lampiran dan gunakan tautan.'
        : near
          ? ' Ruang hampir penuh. Sebaiknya gunakan tautan.'
          : ''}
    </p>
  )
}

export function AttachmentInput({
  value,
  additional = [],
  onLink,
  change,
  busy,
}: {
  value?: Attachment
  additional?: Attachment[]
  onLink: () => void
  change: (next?: Attachment, extra?: Attachment[]) => void
  busy: (loading: boolean) => void
}) {
  const [large, setLarge] = useState<File>()
  const [error, setError] = useState('')
  const files = [...(value ? [value] : []), ...additional]
  const used = files.reduce((sum, f) => sum + f.size, 0)
  const remaining = maxFileSize - used
  const [loading, setLoading] = useState(false)
  const loadingState = (v: boolean) => {
    setLoading(v)
    busy(v)
  }
  const reader = useRef<FileReader | null>(null)
  useEffect(() => () => reader.current?.abort(), [])
  const read = (file: File) => {
    setError('')
    setLarge(undefined)
    reader.current?.abort()
    loadingState(false)
    if (!formats.includes(file.type)) return setError('Gunakan PNG, JPG, WebP, atau PDF.')
    if (
      file.size > remaining &&
      file.type.startsWith('image/') &&
      file.size <= 12 * 1024 * 1024 &&
      typeof createImageBitmap === 'function'
    ) {
      setLarge(file)
      return
    }
    if (!file.size || file.size > remaining)
      return setError('Berkas kosong atau melebihi sisa kuota. Kurangi ukuran atau gunakan tautan.')
    const loader = new FileReader()
    reader.current = loader
    loadingState(true)
    loader.onerror = () => {
      loadingState(false)
      setError('Berkas gagal dibaca. Coba lagi.')
    }
    loader.onload = () => {
      loadingState(false)
      const data = String(loader.result)
      const start = atob(data.split(',')[1].slice(0, 24))
      const valid =
        file.type === 'application/pdf'
          ? start.startsWith('%PDF-')
          : file.type === 'image/jpeg'
            ? start.startsWith('\xff\xd8\xff')
            : file.type === 'image/png'
              ? start.startsWith('\x89PNG\r\n\x1a\n')
              : start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP'
      if (!valid) return setError('Format berkas tidak sesuai isinya.')
      const [first, ...others] = [...files, { name: file.name, data, size: file.size }]
      change(first, others)
    }
    loader.readAsDataURL(file)
  }
  return (
    <div className="wk-group">
      <span className="small muted" role="status">
        {files.length}/3 lampiran · Sisa{' '}
        {remaining > 0 && remaining < 1024 ? '<1' : Math.floor(remaining / 1024)} dari{' '}
        {maxFileSize / 1024} KB
      </span>
      {shared && <SpaceUsage files={files} />}
      {files.map((file, index) => (
        <div key={index} className="wk-group">
          <AttachmentPreview file={file} />
          <button
            type="button"
            className="btn"
            disabled={loading}
            onClick={() => {
              const [first, ...others] = files.filter((_, i) => i !== index)
              change(first, others)
              setError('')
            }}
          >
            <Trash2 size={16} /> Lepas lampiran {index + 1}
          </button>
        </div>
      ))}
      {files.length < 3 && remaining > 0 && (
        <label className="field">
          Lampiran bukti
          <input
            type="file"
            disabled={loading}
            accept={formats.join(',')}
            onChange={(e) => {
              const selected = e.target.files?.[0]
              e.target.value = ''
              if (selected) read(selected)
            }}
          />
          <span className="muted small">
            PNG, JPG, WebP atau PDF. {shared ? 'Tersimpan di server tim.' : 'Tersimpan di peramban ini.'}{' '}
            Anggota dengan akses proyek dapat membuka berkas setelah dikirim.
          </span>
        </label>
      )}
      {large && !loading && large.size <= remaining && (
        <div className="wk-note">
          Kuota cukup untuk {large.name} ({Math.ceil(large.size / 1024)} KB).
          <button className="btn" type="button" onClick={() => read(large)}>
            Gunakan gambar asli
          </button>
          <button className="btn ghost" type="button" onClick={() => setLarge(undefined)}>
            Lewati
          </button>
        </div>
      )}
      {large && !loading && large.size > remaining && (
        <div className="wk-note">
          {large.name} ({Math.ceil(large.size / 1024)} KB) melebihi sisa kuota. Buat salinan lebih kecil
          untuk diperiksa sebelum dikirim.
          <button
            className="btn"
            type="button"
            onClick={async () => {
              loadingState(true)
              try {
                read(await compactImage(large, remaining))
              } catch {
                loadingState(false)
                setError('Ukuran masih terlalu besar. Coba tautan atau pilih berkas lain.')
              }
            }}
          >
            Kompres gambar
          </button>
          <button className="btn ghost" type="button" onClick={() => setLarge(undefined)}>
            Lewati
          </button>
        </div>
      )}
      {!loading && (large || error || files.length === 3 || remaining === 0) && (
        <button
          className="text-link"
          type="button"
          onClick={() => {
            setLarge(undefined)
            setError('')
            onLink()
          }}
        >
          Gunakan tautan bukti
        </button>
      )}
      {loading && <span role="status">Membaca lampiran…</span>}
      {error && (
        <p className="wk-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
