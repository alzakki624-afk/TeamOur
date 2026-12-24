import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  CircleAlert,
  RefreshCw,
  Star,
  UserRound,
  Inbox,
  Reply,
  ChevronLeft,
  ChevronRight,
  Search,
} from 'lucide-react'
import { useApp } from '../app'
import { api, ApiError } from '../shared'
import './directory.css'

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
  refreshVersion,
  headers,
  busy,
  empty,
  children,
}: {
  source: ListSource
  version: number
  refreshVersion?: number
  headers?: ReactNode
  busy: boolean
  empty: string
  children: (item: T) => ReactNode
}) {
  const { me } = useApp()
  const [offset, setOffset] = useState(0)
  const [loading, load] = useState(true)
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
    load(true)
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
        else {
          setPage(result)
          load(false)
        }
      })
      .catch((err) => {
        if (signal.aborted) return
        if (err instanceof ApiError && [401, 403].includes(err.status)) setPage(undefined)
        setError(siteError(err))
        load(false)
      })
    return () => controller.abort()
  }, [path, me.id, offset, query, closed, blockedOnly, version, refresh, refreshVersion])

  const disabled = loading || busy
  const accounts = path === 'site-accounts/list'
  function move(delta: number) {
    setPage(undefined)
    load(true)
    setOffset(offset + delta)
  }
  return (
    <div className="dir-list">
      <div className="dir-tools">
        <span role="status" className="small muted">
          {loading
            ? 'Memuat...'
            : page && page.total > 0
              ? `${offset + 1}–${offset + page.rows.length} dari ${page.total.toLocaleString('id-ID')} ${accounts ? 'akun' : 'laporan'}`
              : ''}
        </span>
        <div className="dir-actions">
          {page && page.total > pageSize && (
            <>
              <button
                className="btn"
                aria-label="Sebelumnya"
                disabled={disabled || !offset}
                onClick={() => move(-pageSize)}
              >
                <ChevronLeft />
              </button>
              <button
                className="btn"
                aria-label="Berikutnya"
                disabled={disabled || offset + pageSize >= page.total}
                onClick={() => move(pageSize)}
              >
                <ChevronRight />
              </button>
            </>
          )}
          {(refreshVersion === undefined || error) && (
            <button
              type="button"
              className="btn ghost"
              disabled={disabled}
              onClick={() => reload((n) => n + 1)}
            >
              <RefreshCw />
              {error ? 'Coba lagi' : 'Perbarui'}
            </button>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="error">
          {error} {page && 'Data sebelumnya masih ditampilkan.'}
        </p>
      )}
      {page && !page.rows.length && !error && (
        <div className="dir-empty" role="status">
          {accounts ? <Search aria-hidden="true" /> : <Inbox aria-hidden="true" />}
          <strong>{empty}</strong>
          {accounts && query && (
            <p className="muted small">Coba sebagian nama atau periksa ejaan email.</p>
          )}
        </div>
      )}
      {page && page.rows.length > 0 && (
        <div className="dir-items">
          {headers}
          {page.rows.map(children)}
        </div>
      )}
    </div>
  )
}

function MessageForm({
  ticket,
  drafts,
  busy,
  setBusy,
  sent,
}: {
  ticket?: Ticket
  drafts: Map<string, string>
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
      if (ticket) drafts.delete(ticket.id)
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
          defaultValue={ticket ? drafts.get(ticket.id) : undefined}
          onChange={(e) => {
            if (ticket) drafts.set(ticket.id, e.target.value)
          }}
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

type HelpProps = {
  admin: boolean
  draftStore?: Map<string, string>
  initialBlocked?: boolean
  selection?: number
  initialClosed?: boolean
  refreshVersion?: number
  onAccount?: (id: string) => void
  onChanged?: () => void
}

export function SiteHelp(props: HelpProps) {
  const { me, db } = useApp()
  return <HelpInbox key={JSON.stringify([me.id, db.id, props.admin])} {...props} />
}

function HelpInbox({
  admin,
  draftStore,
  initialBlocked = false,
  selection,
  initialClosed = false,
  refreshVersion,
  onAccount,
  onChanged,
}: HelpProps) {
  const localDrafts = useRef(new Map<string, string>()).current
  const drafts = draftStore ?? localDrafts
  const [active, answer] = useState('')
  const [closed, setClosed] = useState(initialClosed)
  const [blockedOnly, setBlockedOnly] = useState(initialBlocked)
  const [busy, setBusy] = useState(false)
  const [version, reload] = useState(0)
  const [notice, notify] = useState('')
  useEffect(() => {
    setClosed(initialClosed)
    setBlockedOnly(initialBlocked)
    notify('')
  }, [selection, initialClosed, initialBlocked])
  const form = {
    drafts,
    busy,
    setBusy(value: boolean) {
      if (value) notify('')
      setBusy(value)
    },
    sent() {
      answer('')
      notify(
        admin ? 'Jawaban dikirim dan laporan ditutup.' : 'Laporan terkirim. Periksa jawaban di bawah.',
      )
      reload((n) => n + 1)
      onChanged?.()
    },
  }
  const empty = !admin
    ? 'Belum ada laporan.'
    : blockedOnly
      ? 'Tidak ada laporan yang cocok dengan filter ini.'
      : closed
        ? 'Belum ada laporan terjawab.'
        : 'Semua laporan sudah ditangani.'
  return (
    <section className={admin ? 'card dir-panel' : 'dir-panel dir-personal'}>
      {admin ? (
        <>
          <h2>Kotak masuk admin situs</h2>
          <div className="dir-filters">
            <label className="field">
              <span className="sr-only">Status laporan</span>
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
            <label className="row small">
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
          <MessageForm {...form} />
          <h3>Laporan saya ke admin situs</h3>
        </>
      )}
      {notice && (
        <p role="status" className="small">
          {notice}
        </p>
      )}
      <SiteList<Ticket>
        key={admin ? String(closed) + String(blockedOnly) : 'mine' + version}
        source={admin ? { path: 'site-inbox/list', closed, blockedOnly } : { path: 'site-support/list' }}
        version={version}
        refreshVersion={refreshVersion}
        busy={busy}
        empty={empty}
      >
        {(ticket) => (
          <article className="dir-ticket" key={ticket.id}>
            <div className="dir-ticket-body">
              <div className="dir-meta">
                <strong>{ticket.category}</strong>
                {admin && ticket.blocked && ticket.sender && <span>{ticket.sender}</span>}
                {ticket.blocked && (
                  <span className="badge badge-amber">
                    <CircleAlert aria-hidden="true" /> Pekerjaan terhambat
                  </span>
                )}
                <span className="muted small">{siteTime(ticket.at)}</span>
              </div>
              <p className="dir-message">{ticket.message}</p>
            </div>
            {admin && (
              <div className="dir-actions">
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
                {!ticket.closedAt && (
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    aria-expanded={active === ticket.id}
                    onClick={() => answer(active === ticket.id ? '' : ticket.id)}
                  >
                    <Reply aria-hidden="true" />
                    {active === ticket.id
                      ? 'Tutup editor'
                      : drafts.get(ticket.id)
                        ? 'Lanjutkan jawaban'
                        : 'Jawab laporan'}
                  </button>
                )}
              </div>
            )}
            {ticket.closedAt ? (
              <div className="dir-reply">
                <div className="dir-meta">
                  <strong className="small">Jawaban admin situs</strong>
                  <span className="muted small">{siteTime(ticket.closedAt)}</span>
                </div>
                <p className="dir-message">{ticket.reply}</p>
                {ticket.reply && (
                  <AnswerRating ticket={ticket} admin={admin} busy={busy} setBusy={form.setBusy} />
                )}
              </div>
            ) : !admin ? (
              <span className="small muted">Menunggu jawaban</span>
            ) : (
              active === ticket.id && (
                <div className="dir-reply">
                  <MessageForm ticket={ticket} {...form} />
                </div>
              )
            )}
          </article>
        )}
      </SiteList>
    </section>
  )
}
