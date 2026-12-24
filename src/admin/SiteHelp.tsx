import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { CircleAlert, RefreshCw, Star, UserRound } from 'lucide-react'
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
  sender?: string
  blocked: boolean
  rating: number | null
}

export const siteTime = (stamp: number) =>
  new Date(stamp).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
export const siteError = (error: unknown) =>
  error instanceof Error && error.name === 'Error' ? error.message : 'Periksa koneksi dan coba lagi.'

type ListSource =
  | { path: 'site-accounts/list'; query: string }
  | { path: 'site-inbox/list'; closed: boolean; blockedOnly?: boolean }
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
  const blockedOnly = 'blockedOnly' in source ? source.blockedOnly : undefined
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setError('')
    setPage(undefined)
    // Keep account searches and ticket filters out of URLs.
    api<{ total: number; rows: T[] }>(
      path,
      { userId: me.id, offset, query, closed, blockedOnly },
      signal,
    )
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
  }, [path, me.id, offset, query, closed, blockedOnly, version, refresh])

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
      {page && page.rows.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 23rem), 1fr))',
            gap: '1rem',
            alignItems: 'start',
          }}
        >
          {page.rows.map(children)}
        </div>
      )}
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
  const [sending, setSending] = useState(false)
  const disclosure = useId()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const values = new FormData(form)
    const text = String(values.get(ticket ? 'reply' : 'message') ?? '').trim()
    if ([...text].length < 5 || text.length > 500) return setError('Tulis 5 sampai 500 karakter.')
    setError('')
    setBusy(true)
    setSending(true)
    try {
      if (ticket) await api('site-inbox', { userId: me.id, id: ticket.id, reply: text })
      else
        await api('site-support', {
          userId: me.id,
          category: values.get('category'),
          message: text,
          blocked: values.has('blocked'),
        })
      form.reset()
      sent()
    } catch (err) {
      setError(siteError(err))
    } finally {
      setSending(false)
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={submit} style={{ gap: '0.75rem' }}>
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
      {!ticket && (
        <>
          <label className="row small">
            <input type="checkbox" name="blocked" disabled={busy} aria-describedby={disclosure} />
            Saya tidak bisa melanjutkan pekerjaan
          </label>
          <p className="muted small" id={disclosure}>
            Hanya admin situs yang menerima rincian masalah dan referensi akun Anda. Jika dicentang, nama
            profil Anda juga disertakan. Isi proyek dan percakapan pribadi tidak ikut terkirim. Jangan
            sertakan email, kata sandi atau tautan undangan.
          </p>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="btn primary" type="submit" disabled={busy}>
        {sending ? 'Mengirim...' : ticket ? 'Kirim jawaban dan tutup' : 'Kirim laporan ke admin situs'}
      </button>
    </form>
  )
}

const ratings = ['Sangat buruk', 'Buruk', 'Cukup', 'Baik', 'Sangat baik']

function AnswerRating({
  ticket,
  admin,
  busy,
  setBusy,
}: {
  ticket: Ticket
  admin: boolean
  busy: boolean
  setBusy: (value: boolean) => void
}) {
  const { me } = useApp()
  const [selected, select] = useState(0)
  const [saved, save] = useState<number | null>(null)
  const [error, setError] = useState('')
  const rating = ticket.rating ?? saved
  if (rating != null)
    return (
      <p role="status" className="small row">
        <span className="badge">
          <Star aria-hidden="true" />
          {rating}/5
        </span>
        {admin ? 'Penilaian pelapor' : 'Penilaian Anda'} · {ratings[rating - 1]}
      </p>
    )
  if (admin) return <p className="muted small">Belum dinilai</p>

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !selected || rating != null || !ticket.closedAt || !ticket.reply) return
    setBusy(true)
    setError('')
    try {
      await api('site-support', { userId: me.id, id: ticket.id, rating: selected })
      save(selected)
    } catch (err) {
      setError(siteError(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={submit} style={{ gap: '0.5rem' }}>
      <div className="cm-availability">
        <label className="field">
          Nilai jawaban admin
          <select
            name="rating"
            required
            disabled={busy}
            value={selected || ''}
            onChange={(event) => select(Number(event.target.value))}
          >
            <option value="">Pilih nilai</option>
            {ratings.map((label, index) => (
              <option value={index + 1} key={label}>
                {index + 1} · {label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn" disabled={busy || !selected}>
          Kirim nilai
        </button>
      </div>
      <p className="muted small">
        Penilaian hanya dapat dikirim sekali. Admin situs dapat melihat nilai Anda.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </form>
  )
}

export function SiteHelp({
  admin,
  initialBlocked = false,
  onAccount,
  onChanged,
}: {
  admin: boolean
  initialBlocked?: boolean
  onAccount?: (id: string) => void
  onChanged?: () => void
}) {
  const { me } = useApp()
  const [closed, setClosed] = useState(false)
  const [blockedOnly, setBlockedOnly] = useState(initialBlocked)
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
      onChanged?.()
      notify(
        admin ? 'Jawaban dikirim dan laporan ditutup.' : 'Laporan terkirim. Periksa jawaban di bawah.',
      )
      reload((n) => n + 1)
    },
  }
  return (
    <section className="stack">
      <h3>{admin ? 'Kotak masuk admin situs' : 'Bantuan admin situs'}</h3>
      {admin ? (
        <>
          <p className="small muted">
            Hanya laporan yang dikirim langsung ke admin situs yang muncul di sini. Jangan meminta kata
            sandi atau isi percakapan pribadi.
          </p>
          <div className="cm-availability">
            <label className="field" style={{ maxWidth: '21rem' }}>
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
            <label className="row small" style={{ minHeight: 46 }}>
              <input
                type="checkbox"
                checked={blockedOnly}
                disabled={busy}
                onChange={(event) => {
                  notify('')
                  setBlockedOnly(event.target.checked)
                }}
              />
              Hanya laporan yang menghambat pekerjaan
            </label>
          </div>
        </>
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
        key={me.id + (admin ? String(closed) + String(blockedOnly) : 'mine' + version)}
        source={admin ? { path: 'site-inbox/list', closed, blockedOnly } : { path: 'site-support/list' }}
        version={version}
        busy={busy}
        empty={
          admin && blockedOnly
            ? 'Tidak ada laporan yang cocok dengan filter ini.'
            : admin
              ? closed
                ? 'Belum ada laporan terjawab.'
                : 'Semua laporan sudah ditangani.'
              : 'Belum ada laporan.'
        }
      >
        {(ticket) => (
          <article className="cm-inset stack" key={ticket.id} style={{ gap: '0.75rem' }}>
            <div className="cm-team-tools">
              <strong>{ticket.category}</strong>
              <span className="muted small">{siteTime(ticket.at)}</span>
            </div>
            {ticket.blocked && (
              <span className="badge badge-amber">
                <CircleAlert aria-hidden="true" /> Pekerjaan terhambat
              </span>
            )}
            {admin && (
              <div>
                <div className="cm-team-tools">
                  <strong className="small">{ticket.sender || 'Pelapor'}</strong>
                  {onAccount && ticket.reference && (
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={busy}
                      onClick={() => onAccount(ticket.reference)}
                    >
                      <UserRound aria-hidden="true" />
                      Lihat akun
                    </button>
                  )}
                </div>
                <p className="muted small">
                  Referensi akun ·{' '}
                  <code style={{ userSelect: 'all', overflowWrap: 'anywhere' }}>{ticket.reference}</code>
                </p>
              </div>
            )}
            <p style={{ whiteSpace: 'pre-wrap' }}>{ticket.message}</p>
            {ticket.closedAt ? (
              <>
                <div className="cm-team-tools">
                  <strong className="small">Jawaban admin situs</strong>
                  <span className="muted small">{siteTime(ticket.closedAt)}</span>
                </div>
                <p style={{ whiteSpace: 'pre-wrap' }}>{ticket.reply}</p>
                {ticket.reply && (
                  <AnswerRating ticket={ticket} admin={admin} busy={busy} setBusy={form.setBusy} />
                )}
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
