import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Headphones, RefreshCw, UserCog } from 'lucide-react'
import { useApp } from '../app'
import { roleLabel } from '../labels'
import { useServiceAccount } from '../access/SharedAccess'
import { api, cloud } from '../shared'
import { Sheet } from '../ui'

type Ticket = {
  id: string
  name?: string
  at: number
  topic: string
  message: string
  reply?: string
  closedAt?: number
}
type Usage = {
  siteReference?: string
  used: number
  maxPerAccount: number
  resetsAt: number
  tickets: Ticket[]
}
type Personal = Usage & { enabled: boolean }
type Overview = Usage & {
  backupAt: number | null
  maxTotal: number
  users: {
    id: string
    name: string
    role: string
    pending: boolean
    verified: boolean
    used: number
    suspendedAt?: number
  }[]
  decisions: { at: number; name: string; target: string; reason: string; suspended: boolean }[]
  work: { at: number; name: string; changes: number; reviews: number }[]
}
const stamp = (value: number) =>
  new Date(value).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
const feedback = (error: unknown) =>
  error instanceof Error && error.name === 'Error' ? error.message : 'Periksa koneksi dan coba lagi.'
const serviceTitle = (admin: boolean) => (admin ? 'Kelola akses tim' : 'Bantuan tim')

function Records<T>({ items, render }: { items: T[]; render: (item: T, index: number) => ReactNode }) {
  const [limit, setLimit] = useState(12)
  return (
    <>
      {items.slice(0, limit).map(render)}
      {items.length > limit && (
        <button className="btn ghost" onClick={() => setLimit(limit + 12)}>
          Lihat lainnya ({items.length - limit})
        </button>
      )}
    </>
  )
}

function ServiceView({ admin, close }: { admin: boolean; close: () => void }) {
  const { me, db } = useApp()
  const [data, setData] = useState<Personal | Overview>()
  const [reload, refresh] = useState(0)
  const [busy, saving] = useState(false)
  const [loading, load] = useState(true)
  const [status, notify] = useState('')
  const [error, fail] = useState('')
  const [filter, search] = useState('')
  const [resolved, showResolved] = useState(false)
  const path = admin ? 'admin' : 'support'
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    load(true)
    fail('')
    api<Personal | Overview>(path, undefined, signal)
      .then((result) => {
        if (!signal.aborted) setData(result)
      })
      .catch((err) => {
        if (!signal.aborted) {
          setData(undefined)
          fail(feedback(err))
        }
      })
      .finally(() => {
        if (!signal.aborted) load(false)
      })
    return () => controller.abort()
  }, [path, reload])
  async function submit(event: FormEvent<HTMLFormElement>, id?: string, suspend?: boolean) {
    event.preventDefault()
    if (busy || loading) return
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    saving(true)
    notify('')
    fail('')
    try {
      await api(suspend !== undefined ? 'admin/access' : admin ? 'admin/resolve' : 'support', {
        ...fields,
        userId: me.id,
        id,
        suspend,
      })
      form.reset()
      notify(
        suspend !== undefined
          ? suspend
            ? 'Akses ditangguhkan. Anggota keluar dari semua perangkat.'
            : 'Akses dipulihkan. Anggota dapat masuk kembali.'
          : admin
            ? 'Jawaban tersimpan dan laporan ditutup.'
            : 'Laporan dikirim ke pengelola ruang. Pilih Sudah dijawab untuk melihat balasan.',
      )
      refresh((n) => n + 1)
    } catch (err) {
      fail(feedback(err))
    } finally {
      saving(false)
    }
  }
  const tickets = data?.tickets.filter((t) => Boolean(t.closedAt) === resolved) ?? []
  const overview = data && 'users' in data ? data : undefined
  return (
    <Sheet title={serviceTitle(admin)} onClose={close}>
      <div className="stack">
        <p className="small muted">
          {admin
            ? 'Atur siapa yang bisa masuk dan jawab laporan anggota di ruang kerja '
            : 'Periksa pemakaian AI Anda dan minta bantuan pengelola ruang kerja '}
          <strong>{db.name}</strong>.
        </p>
        <button
          className="btn ghost"
          disabled={busy || loading}
          onClick={() => {
            notify('')
            refresh((n) => n + 1)
          }}
        >
          <RefreshCw />
          {loading ? 'Memuat...' : 'Perbarui data'}
        </button>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {status && (
          <p role="status" className="small">
            {status}
          </p>
        )}
        {data && (
          <>
            <div className="cm-inset stack">
              <strong>
                {admin ? 'Pemakaian AI oleh tim' : 'Pemakaian AI Anda'} · {data.used} dari{' '}
                {overview?.maxTotal ?? data.maxPerAccount} permintaan hari ini
              </strong>
              <progress
                aria-label="Pemakaian AI hari ini"
                max={overview?.maxTotal ?? data.maxPerAccount}
                value={data.used}
              />
              <p className="muted small">
                {admin && cloud && 'Batas harian ini berlaku untuk semua tim di situs ini. '}
                Hitungan dimulai lagi pada {stamp(data.resetsAt)}. Analisis lokal tetap tersedia.
              </p>
              {overview && (
                <p className="small">
                  Cadangan terakhir di server ·{' '}
                  {overview.backupAt ? stamp(overview.backupAt) : 'Belum tersedia'}
                </p>
              )}
            </div>
            {data.siteReference && (
              <details className="cm-rights">
                <summary>Kode akun untuk admin situs</summary>
                <p className="small muted">
                  Pengelola situs memakai kode ini untuk menunjuk admin situs. Kode ini sendiri tidak
                  memberi hak akses. Bagikan hanya kepada pengelola situs secara pribadi.
                </p>
                <code
                  style={{
                    display: 'block',
                    marginBlock: '0.75rem',
                    overflowWrap: 'anywhere',
                    userSelect: 'all',
                  }}
                >
                  {data.siteReference}
                </code>
              </details>
            )}
            {overview && (
              <>
                <details className="cm-rights">
                  <summary>Akses anggota ({overview.users.length})</summary>
                  <label className="field">
                    Cari nama
                    <input
                      type="search"
                      value={filter}
                      onChange={(e) => search(e.target.value)}
                      placeholder="Nama anggota"
                    />
                  </label>
                  <Records
                    items={overview.users.filter((u) =>
                      u.name.toLowerCase().includes(filter.toLowerCase().trim()),
                    )}
                    render={(u) => (
                      <div className="cm-inset small" key={u.id + String(u.suspendedAt)}>
                        <strong>
                          {u.name} · {roleLabel(u.role)}
                        </strong>
                        <p>
                          {u.pending
                            ? 'Menunggu aktivasi'
                            : u.verified
                              ? 'Email terverifikasi'
                              : 'Email belum terverifikasi'}{' '}
                          · {u.used} dari {overview.maxPerAccount} permintaan AI
                        </p>
                        {u.suspendedAt && <p>Ditangguhkan sejak {stamp(u.suspendedAt)}</p>}
                        {!u.pending && u.id !== me.id && u.role !== 'Owner' && (
                          <details>
                            <summary>{u.suspendedAt ? 'Pulihkan akses' : 'Tangguhkan akses'}</summary>
                            <form className="stack" onSubmit={(e) => submit(e, u.id, !u.suspendedAt)}>
                              <p>
                                {u.suspendedAt
                                  ? 'Anggota dapat masuk kembali.'
                                  : 'Anggota akan keluar dari semua perangkat dan tidak bisa masuk sampai akses dipulihkan. Data kerja tetap tersimpan.'}
                              </p>
                              <label className="field">
                                Alasan perubahan akses
                                <textarea name="reason" minLength={5} maxLength={500} required />
                              </label>
                              <label className="field">
                                Ketik nama lengkap {u.name} untuk konfirmasi
                                <input name="confirm" autoComplete="off" required />
                              </label>
                              <button className="btn" disabled={busy || loading}>
                                {u.suspendedAt ? 'Pulihkan akses anggota' : 'Tangguhkan akses anggota'}
                              </button>
                            </form>
                          </details>
                        )}
                      </div>
                    )}
                  />
                </details>
                <details className="cm-rights">
                  <summary>Riwayat akses anggota ({overview.decisions.length})</summary>
                  {!overview.decisions.length && <p className="muted">Belum ada perubahan akses.</p>}
                  <Records
                    items={overview.decisions}
                    render={(entry, i) => (
                      <div className="cm-inset small" key={i}>
                        <strong>
                          {entry.target} · {entry.suspended ? 'Ditangguhkan' : 'Dipulihkan'}
                        </strong>
                        <p>{entry.reason}</p>
                        <p>
                          {entry.name} · {stamp(entry.at)}
                        </p>
                      </div>
                    )}
                  />
                </details>
                <details className="cm-rights">
                  <summary>Riwayat perubahan tim ({overview.work.length})</summary>
                  {!overview.work.length && <p className="muted">Belum ada perubahan tersimpan.</p>}
                  <Records
                    items={overview.work}
                    render={(entry, i) => (
                      <div className="cm-inset small" key={i}>
                        <strong>
                          {entry.name} · {stamp(entry.at)}
                        </strong>
                        <p>
                          {entry.changes} perubahan anggota atau peran · {entry.reviews} verifikasi tugas
                        </p>
                      </div>
                    )}
                  />
                </details>
              </>
            )}
            {'enabled' in data &&
              (data.enabled ? (
                <form className="stack" onSubmit={(event) => submit(event)}>
                  <label className="field">
                    Jenis bantuan
                    <select name="topic">
                      {['Akun', 'Undangan', 'Sinkronisasi', 'Tampilan', 'Asisten', 'Lainnya'].map(
                        (topic) => (
                          <option key={topic}>{topic}</option>
                        ),
                      )}
                    </select>
                  </label>
                  <label className="field">
                    Pesan untuk pengelola ruang
                    <textarea
                      name="message"
                      placeholder="Apa yang terjadi dan kapan?"
                      minLength={5}
                      maxLength={500}
                      required
                    />
                  </label>
                  <p className="small muted">
                    Hanya Anda dan pengelola ruang yang bisa membaca laporan ini. Jangan sertakan kata
                    sandi, isi proyek atau tautan undangan.
                  </p>
                  <button className="btn primary" disabled={busy || loading}>
                    Kirim laporan
                  </button>
                </form>
              ) : (
                <p className="muted">
                  Bantuan tim belum aktif. Hubungi pengelola ruang secara langsung.
                </p>
              ))}
            <h3>{admin ? 'Laporan anggota' : 'Laporan saya'}</h3>
            <label className="field">
              Status laporan
              <select
                value={resolved ? 'closed' : 'open'}
                onChange={(e) => showResolved(e.target.value === 'closed')}
              >
                <option value="open">Menunggu jawaban</option>
                <option value="closed">Sudah dijawab</option>
              </select>
            </label>
            {!tickets.length && <p className="muted">Belum ada laporan dalam kategori ini.</p>}
            <Records
              items={tickets}
              render={(ticket) => (
                <article key={ticket.id} className="cm-inset stack" style={{ overflowWrap: 'anywhere' }}>
                  <strong>
                    {ticket.name && ticket.name + ' · '}
                    {ticket.topic} · {stamp(ticket.at)}
                  </strong>
                  <p>{ticket.message}</p>
                  {ticket.closedAt ? (
                    <>
                      <strong>Jawaban · {stamp(ticket.closedAt)}</strong>
                      <p>{ticket.reply}</p>
                    </>
                  ) : (
                    admin && (
                      <form className="stack" onSubmit={(e) => submit(e, ticket.id)}>
                        <label className="field">
                          Jawaban untuk {ticket.name}
                          <textarea
                            name="reply"
                            minLength={5}
                            maxLength={500}
                            required
                            placeholder="Tulis langkah penyelesaian"
                          />
                        </label>
                        <button className="btn" disabled={busy || loading}>
                          Kirim jawaban dan tutup
                        </button>
                      </form>
                    )
                  )}
                </article>
              )}
            />
          </>
        )}
      </div>
    </Sheet>
  )
}

function ServiceEntry({ admin }: { admin: boolean }) {
  const account = useServiceAccount()
  const [open, show] = useState(false)
  if (!account || (admin && !account.operator)) return null
  return (
    <>
      <div className="cm-reset">
        <div className="small">
          {admin
            ? 'Atur akses anggota, lihat pemakaian AI tim dan jawab laporan di ruang ini.'
            : 'Tanyakan soal undangan atau akses proyek secara pribadi kepada pengelola ruang. Periksa juga pemakaian AI Anda.'}
        </div>
        <button className="btn" aria-haspopup="dialog" onClick={() => show(true)}>
          {admin ? <UserCog /> : <Headphones />}
          {serviceTitle(admin)}
        </button>
      </div>
      {open && <ServiceView admin={admin} close={() => show(false)} />}
    </>
  )
}
export function AdminPanel() {
  return <ServiceEntry admin />
}
export function SupportPanel() {
  return <ServiceEntry admin={false} />
}
