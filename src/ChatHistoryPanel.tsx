import { useState } from 'react'
import { Pencil, Search, Trash2, MessageSquareText } from 'lucide-react'
import type { ChatThread } from './chatHistory'

export function ChatHistoryPanel({
  children,
  retention,
  setRetention,
  startPrivate,
  threads,
  current,
  select,
  rename,
  remove,
}: {
  children?: React.ReactNode
  retention: number
  setRetention: (value: number) => void
  startPrivate: () => void
  threads: ChatThread[]
  current?: string
  select: (id: string) => void
  rename: (thread: ChatThread) => void
  remove: (id?: string) => void
}) {
  const [filter, search] = useState('')
  const [edit, setEdit] = useState('')
  const [title, change] = useState('')
  const [deleting, confirm] = useState('')
  const term = filter.trim().toLocaleLowerCase('id')
  const match = (s: string) => s.toLocaleLowerCase('id').includes(term)
  const matches = threads.filter(
    (t) =>
      !term ||
      match(t.title) ||
      t.turns.some(
        (turn) => match(turn.question) || match(turn.answer) || turn.attachments?.some(match),
      ),
  )
  return (
    <div className="chat-history">
      <div className="row">
        <h3>Riwayat</h3>
        {!!threads.length && (
          <button
            className="text-link"
            onClick={() => {
              setEdit('')
              confirm('all')
            }}
          >
            Hapus semua
          </button>
        )}
      </div>
      <p className="small muted">
        Tersimpan di peramban ini untuk akun dan ruang aktif. Maksimal 30 obrolan.
      </p>
      {children}
      <details className="sk-library">
        <summary>Penyimpanan obrolan</summary>
        <p className="small muted">
          Keluar tidak menghapus riwayat. Pilih batas umur sejak perubahan terakhir. Penghapusan berlaku
          untuk akun dan ruang ini saat asisten dibuka.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const days = Number(new FormData(e.currentTarget).get('days'))
            if (
              days === 0 ||
              window.confirm(
                'Hapus obrolan yang tidak berubah selama ' +
                  days +
                  ' hari? Tindakan ini tidak dapat dibatalkan.',
              )
            )
              setRetention(days)
          }}
        >
          <label className="field">
            Hapus otomatis
            <select name="days" defaultValue={retention}>
              <option value={0}>Tidak pernah</option>
              {[1, 7, 30, 90].map((n) => (
                <option value={n} key={n}>
                  {n} hari
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn">
            Terapkan batas
          </button>
        </form>
        <button type="button" className="btn" onClick={startPrivate}>
          Obrolan sementara
        </button>
        <p className="small muted">
          Obrolan sementara hilang saat beralih atau menutup panel. Untuk mencegah pengiriman ke Dattio,
          aktifkan Lokal.
        </p>
      </details>
      {deleting === 'all' && (
        <div className="chat-confirm">
          <p>Hapus semua obrolan di ruang ini dari peramban?</p>
          <button className="btn" onClick={() => confirm('')}>
            Batal
          </button>
          <button
            className="btn primary"
            onClick={() => {
              remove()
              confirm('')
            }}
          >
            Hapus semua obrolan
          </button>
        </div>
      )}
      {!!threads.length && (
        <label className="chat-filter">
          <Search size={17} />
          <input
            type="search"
            aria-label="Cari obrolan"
            value={filter}
            placeholder="Cari judul, pesan, atau lampiran"
            onChange={(e) => search(e.target.value)}
          />
        </label>
      )}
      {!matches.length && (
        <p className="small">
          {threads.length ? 'Obrolan tidak ditemukan.' : 'Obrolan pertama Anda akan muncul di sini.'}
        </p>
      )}
      {matches.map((t) => (
        <div key={t.id} className="chat-record" aria-current={current === t.id}>
          {edit === t.id ? (
            <form
              className="chat-confirm"
              onSubmit={(e) => {
                e.preventDefault()
                if (title.trim()) {
                  rename({ ...t, title: title.trim() })
                  setEdit('')
                }
              }}
            >
              <input
                aria-label="Judul obrolan"
                autoFocus
                value={title}
                maxLength={80}
                onChange={(e) => change(e.target.value)}
              />
              <button type="button" className="btn" onClick={() => setEdit('')}>
                Batal
              </button>
              <button type="submit" className="btn primary" disabled={!title.trim()}>
                Simpan judul
              </button>
            </form>
          ) : deleting === t.id ? (
            <div className="chat-confirm">
              <p>Hapus obrolan "{t.title}"?</p>
              <button className="btn" onClick={() => confirm('')}>
                Batal
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  remove(t.id)
                  confirm('')
                }}
              >
                Hapus
              </button>
            </div>
          ) : (
            <>
              <button className="chat-link" onClick={() => select(t.id)} aria-label={t.title}>
                <MessageSquareText size={17} />
                <span>
                  <strong>{t.title}</strong>
                  <small>
                    {new Date(t.updatedAt).toLocaleString('id-ID', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </small>
                </span>
              </button>
              <button
                className="icon-btn"
                aria-label="Ubah judul"
                title="Ubah judul"
                onClick={() => {
                  confirm('')
                  change(t.title)
                  setEdit(t.id)
                }}
              >
                <Pencil />
              </button>
              <button
                className="icon-btn"
                aria-label="Hapus obrolan"
                title="Hapus obrolan"
                onClick={() => {
                  setEdit('')
                  confirm(t.id)
                }}
              >
                <Trash2 />
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  )
}
