import { FileDown, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Evidence } from '../model'
type Attachment = NonNullable<Evidence['attachment']>
export const maxFileSize = 250 * 1024
const formats = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf']

export function AttachmentPreview({ file }: { file: Attachment }) {
  const pdf = file.data.startsWith('data:application/pdf;base64,')
  if (!formats.some((type) => file.data.startsWith('data:' + type + ';base64,')))
    return <span>Berkas tidak dikenali.</span>
  return (
    <div className="wk-preview">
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

export function AttachmentInput({
  value,
  change,
  busy,
}: {
  value?: Attachment
  change: (next?: Attachment) => void
  busy: (loading: boolean) => void
}) {
  const [error, setError] = useState('')
  const reader = useRef<FileReader | null>(null)
  useEffect(() => () => reader.current?.abort(), [])
  const read = (file: File) => {
    setError('')
    reader.current?.abort()
    busy(false)
    if (!formats.includes(file.type)) return setError('Gunakan PNG, JPG, WebP, atau PDF.')
    if (!file.size || file.size > maxFileSize)
      return setError('Pilih berkas berisi hingga 250 KB atau gunakan tautan.')
    const loader = new FileReader()
    reader.current = loader
    busy(true)
    loader.onerror = () => {
      busy(false)
      setError('Berkas gagal dibaca. Coba lagi.')
    }
    loader.onload = () => {
      busy(false)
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
      change({ name: file.name, data, size: file.size })
    }
    loader.readAsDataURL(file)
  }
  return (
    <div className="wk-group">
      {value ? (
        <>
          <AttachmentPreview file={value} />
          <button type="button" className="btn" onClick={() => change()}>
            <Trash2 size={16} />
            Lepas lampiran
          </button>
        </>
      ) : (
        <label className="field">
          Lampiran lokal
          <input
            type="file"
            accept={formats.join(',')}
            onChange={(e) => {
              const selected = e.target.files?.[0]
              e.target.value = ''
              if (selected) read(selected)
            }}
          />
          <span className="muted small">
            PNG, JPG, WebP atau PDF hingga 250 KB. Tersimpan di peramban ini.
          </span>
        </label>
      )}
      {error && (
        <p className="wk-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
