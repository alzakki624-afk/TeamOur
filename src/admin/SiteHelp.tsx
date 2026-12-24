import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { useApp } from '../app'
import { api } from '../shared'

type Ticket = {
  id: string
  category: string
  message: string
  at: number
  reply?: string
  closedAt?: number
  reference: string
}

export const siteTime = (stamp: number) =>
  new Date(stamp).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
export const siteError = (error: unknown) =>
  error instanceof Error && error.name === 'Error' ? error.message : 'Periksa koneksi dan coba lagi.'

type ListSource =
  | { path: 'site-accounts/list'; query: string }
  | { path: 'site-inbox/list'; closed: boolean }
  | { path: 'site-support/list' }

const pageSize = 20

export function SiteList<T>({
  source,
  version,
  busy,
  empty,
  children,
}: {
  source: ListSource
  version: number
  busy: boolean
  empty: string
  children: (item: T) => ReactNode
}) {
  const { me } = useApp()
  const [offset, setOffset] = useState(0)
  const [page, setPage] = useState<{ total: number; rows: T[] }>()
  const [error, setError] = useState('')
  const [refresh, reload] = useState(0)
  const { path } = source
  const query = 'query' in source ? source.query : undefined
  const closed = 'closed' in source ? source.closed : undefined
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setError('')
    setPage(undefined)
    // Keep account searches and ticket filters out of URLs.
    api<{ total: number; rows: T[] }>(path, { userId: me.id, offset, query, closed }, signal)
      .then((result) => {
        if (signal.aborted) return
        if (offset && offset >= result.total)
          setOffset(Math.max(0, Math.ceil(result.total / pageSize) - 1) * pageSize)
        else setPage(result)
      })
      .catch((err) => {
        if (!signal.aborted) setError(siteError(err))
      })
    return () => controller.abort()
  }, [path, me.id, offset, query, closed, version, refresh])

  const loading = !page && !error
  return (
    <>
      <div className="cm-team-tools">
        <span role="status" className="small muted">
          {loading
            ? 'Memuat...'
            : page &&
              (page.total ? `${offset + 1}–${offset + page.rows.length} dari ${page.total}` : empty)}
        </span>
        <button
          type="button"
          className="btn ghost"
          disabled={busy || loading}
          onClick={() => reload((n) => n + 1)}
        >
          <RefreshCw />
          Perbarui
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {page && page.total > pageSize && (
        <div className="cm-session">
          <button
            type="button"
            className="btn"
            disabled={busy || !offset}
            onClick={() => setOffset(offset - pageSize)}
          >
            Sebelumnya
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy || offset + pageSize >= page.total}
            onClick={() => setOffset(offset + pageSize)}
          >
            Berikutnya
          </button>
        </div>
      )}
      {page?.rows.map(children)}
    </>
  )
}

function MessageForm({
  ticket,
  busy,
  setBusy,
  sent,
}: {
  ticket?: Ticket
  busy: boolean
  setBusy: (busy: boolean) => void
  sent: () => void
}) {
  const { me } = useApp()
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const values = new FormData(form)
    const text = String(values.get(ticket ? 'reply' : 'message') ?? '').trim()
    if ([...text].length < 5 || text.length > 500) return setError('Tulis 5 sampai 500 karakter.')
    setError('')
    setBusy(true)
    try {
      if (ticket) await api('site-inbox', { userId: me.id, id: ticket.id, reply: text })
      else await api('site-support', { userId: me.id, category: values.get('category'), message: text })
      form.reset()
      sent()
    } catch (err) {
      setError(siteError(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      {!ticket && (
        <label className="field">
          Kategori laporan
          <select name="category" disabled={busy}>
            {['Akun', 'Sinkronisasi', 'Notifikasi', 'Asisten', 'Lainnya'].map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        {ticket ? 'Jawaban untuk pelapor' : 'Pesan untuk admin situs'}
        <textarea
          name={ticket ? 'reply' : 'message'}
          placeholder={ticket ? 'Jelaskan cara menyelesaikan masalah.' : 'Apa yang terjadi dan kapan?'}
          minLength={5}
          maxLength={500}
          required
          disabled={busy}
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="btn primary" type="submit" disabled={busy}>
        {busy ? 'Mengirim...' : ticket ? 'Kirim jawaban dan tutup' : 'Kirim laporan ke admin situs'}
      </button>
    </form>
  )
}

export function SiteHelp({ admin }: { admin: boolean }) {
  const { me } = useApp()
  const [closed, setClosed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [version, reload] = useState(0)
  const [notice, notify] = useState('')
  const form = {
    busy,
    setBusy(value: boolean) {
      if (value) notify('')
      setBusy(value)
    },
    sent() {
      notify(
        admin ? 'Jawaban dikirim dan laporan ditutup.' : 'Laporan terkirim. Periksa jawaban di bawah.',
      )
      reload((n) => n + 1)
    },
  }
  return (
    <section className="stack">
      <h3>{admin ? 'Kotak masuk admin situs' : 'Bantuan admin situs'}</h3>
      <p className="small muted">
        {admin
          ? 'Hanya laporan yang dikirim langsung ke admin situs yang muncul di sini. Jangan meminta kata sandi atau isi percakapan pribadi.'
          : 'Admin situs menerima pesan yang Anda kirim di sini beserta kategori dan referensi akun. Isi proyek dan percakapan pribadi tidak ikut terkirim. Jangan sertakan kata sandi atau tautan undangan.'}
      </p>
      {admin ? (
        <label className="field">
          Status laporan
          <select
            value={closed ? 'closed' : 'open'}
            disabled={busy}
            onChange={(event) => {
              notify('')
              setClosed(event.target.value === 'closed')
            }}
          >
            <option value="open">Menunggu jawaban</option>
            <option value="closed">Sudah dijawab</option>
          </select>
        </label>
      ) : (
        <>
          <MessageForm key={me.id} {...form} />
          <h3>Laporan saya ke admin situs</h3>
        </>
      )}
      {notice && (
        <p role="status" className="small">
          {notice}
        </p>
      )}
      <SiteList<Ticket>
        key={me.id + (admin ? String(closed) : 'mine' + version)}
        source={admin ? { path: 'site-inbox/list', closed } : { path: 'site-support/list' }}
        version={version}
        busy={busy}
        empty={
          admin
            ? closed
              ? 'Belum ada laporan terjawab.'
              : 'Semua laporan sudah ditangani.'
            : 'Belum ada laporan.'
        }
      >
        {(ticket) => (
          <article className="cm-inset stack" key={ticket.id}>
            <strong>
              {ticket.category} · {siteTime(ticket.at)}
            </strong>
            {admin && (
              <p className="muted small">
                Referensi akun ·{' '}
                <code style={{ userSelect: 'all', overflowWrap: 'anywhere' }}>{ticket.reference}</code>
              </p>
            )}
            <p style={{ whiteSpace: 'pre-wrap' }}>{ticket.message}</p>
            {ticket.closedAt ? (
              <>
                <strong>Jawaban admin situs · {siteTime(ticket.closedAt)}</strong>
                <p style={{ whiteSpace: 'pre-wrap' }}>{ticket.reply}</p>
              </>
            ) : admin ? (
              <details className="cm-rights">
                <summary>Jawab laporan</summary>
                <MessageForm ticket={ticket} {...form} />
              </details>
            ) : (
              <span className="small muted">Menunggu jawaban</span>
            )}
          </article>
        )}
      </SiteList>
    </section>
  )
}
