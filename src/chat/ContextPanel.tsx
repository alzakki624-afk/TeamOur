import { useState } from 'react'
import type { ChatThread } from '../chatHistory'
import type { ChatFile } from '../chatFiles'
export function ContextPanel({
  thread,
  access,
  persist,
}: {
  thread: ChatThread
  access: string
  persist: (row: ChatThread) => void
}) {
  const current = thread.pin?.key === access ? thread.pin.text : ''
  const [note, write] = useState(current)
  const [feedback, warn] = useState('')
  const sample = thread.turns
    .filter((t) => t.model !== 'TeamOur' && !t.withCounts)
    .slice(-3)
    .map((t) => t.question.slice(0, 130) + '\n' + t.answer.slice(0, 150))
    .join('\n\n')
    .slice(0, 900)
  return (
    <details className="sk-library">
      <summary>Ringkasan obrolan aktif</summary>
      <p className="small muted">
        Hanya ringkasan yang Anda periksa dan aktifkan pada pesan berikutnya akan disertakan. Jika akses
        berubah, ringkasan lama tidak dipakai.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (/\bsk-[a-z\d_-]{18,}/i.test(note)) return warn('Hapus kunci akses dari ringkasan.')
          if (!note.trim()) return warn('Isi ringkasan terlebih dahulu.')
          persist({ ...thread, pin: { key: access, text: note.trim() }, updatedAt: Date.now() })
          warn('Ringkasan disematkan. Aktifkan di kolom pesan jika ingin mengirimnya.')
        }}
      >
        <label className="field">
          Catatan keputusan
          <textarea rows={4} maxLength={900} value={note} onChange={(e) => write(e.target.value)} />
        </label>
        {sample && !note && (
          <button type="button" className="btn" onClick={() => write(sample)}>
            Ambil cuplikan percakapan
          </button>
        )}
        <button type="submit" className="btn primary">
          Sematkan ringkasan
        </button>
        {thread.pin && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              persist({ ...thread, pin: undefined })
              write('')
              warn('Ringkasan dilepas.')
            }}
          >
            Lepas ringkasan
          </button>
        )}
      </form>
      {feedback && <p role="status">{feedback}</p>}
    </details>
  )
}

export function FilePreview({
  files,
  ocr,
  busy,
}: {
  files: ChatFile[]
  ocr: () => void
  busy: boolean
}) {
  return (
    <details className="sk-library chat-extract">
      <summary>Periksa isi yang akan dikirim</summary>
      <p className="small muted">
        Dokumen hanya menyertakan teks terbaca. Tabel, tanda tangan atau gambar bisa terlewat. Lampirkan
        gambar halaman untuk meminta pembacaan visual.
      </p>
      {files.map((f, i) => (
        <section key={i}>
          <strong>{f.name}</strong>
          {f.kind === 'text' ? (
            <p className="sk-preserve">{f.text}</p>
          ) : (
            <img src={f.dataUrl} alt={'Pratinjau ' + f.name} />
          )}
        </section>
      ))}
      {files.some((f) => f.kind === 'image') && (
        <button className="btn" type="button" disabled={busy} onClick={ocr}>
          Siapkan permintaan baca teks gambar
        </button>
      )}
    </details>
  )
}
