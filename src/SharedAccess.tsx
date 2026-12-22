import {
  useEffect,
  useRef,
  useState,
  createContext,
  useContext,
  type ReactNode,
  type FormEvent,
} from 'react'
import { Check, Copy, Link2, LogOut, Eye, EyeOff, Sun, Moon, Monitor } from 'lucide-react'
import { api, type SharedSession, type Snapshot } from './shared'
import { useApp } from './app'
import { Brand, Sheet } from './ui'
import { read, remember } from './store'

export type { SharedSession }
const Pending = createContext<string[]>([])
export function usePending() {
  return useContext(Pending)
}
const describe = (error: unknown) =>
  error instanceof Error && error.name === 'Error'
    ? error.message
    : 'Koneksi terputus. Periksa server dan coba lagi.'

function AccessTheme() {
  const [mode, set] = useState(() => read('teamour.mode') || 'system')
  useEffect(() => {
    const scheme = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      document.documentElement.dataset.theme =
        mode === 'tinted' || (mode === 'system' && scheme.matches) ? 'tinted' : 'clear'
    }
    apply()
    scheme.addEventListener('change', apply)
    return () => scheme.removeEventListener('change', apply)
  }, [mode])
  const Icon = mode === 'system' ? Monitor : mode === 'tinted' ? Moon : Sun
  return (
    <label className="access-theme">
      <Icon size={18} />
      <select
        aria-label="Tampilan"
        value={mode}
        onChange={(e) => {
          set(e.target.value)
          remember('teamour.mode', e.target.value)
        }}
      >
        <option value="system">Otomatis</option>
        <option value="clear">Clear</option>
        <option value="tinted">Tinted</option>
      </select>
    </label>
  )
}

function AccessForm({ onLogin }: { onLogin: (data: Snapshot) => void }) {
  const [mode, setMode] = useState(() =>
    /^(setup|invite)=/.test(location.hash.slice(1)) ? location.hash.slice(1).split('=') : [],
  )
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const [visible, show] = useState(false)
  const [flow, token] = mode
  const register = !!token
  const owner = flow === 'setup'
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    fail('')
    try {
      const snapshot = await api<Snapshot>(register ? 'register' : 'login', { ...fields, token })
      history.replaceState(null, '', '#/app/dashboard')
      onLogin(snapshot)
    } catch (err) {
      fail(describe(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="atmosphere private-entry">
      <aside aria-hidden="true">
        <div>
          <strong>Kerja tim lebih terarah.</strong>
          <p>Bagikan tugas, periksa hasil, dan tangani hambatan bersama.</p>
        </div>
      </aside>
      <form className="stack" onSubmit={submit}>
        <header>
          <Brand />
          <AccessTheme />
        </header>
        <h1>{owner ? 'Siapkan ruang kerja' : register ? 'Aktifkan akun' : 'Masuk ke ruang kerja'}</h1>
        <p className="muted">
          {owner
            ? 'Buat akun pemilik untuk server ini.'
            : register
              ? 'Gunakan email yang didaftarkan pemilik ruang kerja.'
              : 'Gunakan akun yang sudah Anda aktifkan melalui undangan.'}
        </p>
        {owner && (
          <>
            <label className="field">
              Nama Anda
              <input autoComplete="name" name="name" maxLength={60} required />
            </label>
            <label className="field">
              Nama ruang kerja
              <input name="workspace" maxLength={60} required />
            </label>
            <label className="field">
              Jenis ruang kerja
              <select name="type">
                <option>Usaha</option>
                <option>Organisasi</option>
                <option>Pendidikan</option>
                <option>Umum</option>
              </select>
            </label>
          </>
        )}
        <label className="field">
          Email
          <input type="email" name="email" autoComplete="username" maxLength={254} required />
        </label>
        <div className="field">
          <label htmlFor="team-password">Kata sandi</label>
          <div className="auth-control">
            <input
              id="team-password"
              type={visible ? 'text' : 'password'}
              name="password"
              autoComplete={register ? 'new-password' : 'current-password'}
              placeholder="Minimal 12 karakter"
              minLength={12}
              maxLength={256}
              required
            />
            <button
              type="button"
              className="icon-btn"
              aria-label={visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
              onClick={() => show(!visible)}
            >
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button disabled={busy} className="btn primary" type="submit">
          {busy ? 'Memeriksa akun' : owner ? 'Buat ruang kerja' : register ? 'Aktifkan akun' : 'Masuk'}
        </button>
        {register && (
          <button
            className="btn ghost"
            type="button"
            disabled={busy}
            onClick={() => {
              history.replaceState(null, '', '#/login')
              setMode([])
              fail('')
            }}
          >
            Sudah punya akun? Masuk
          </button>
        )}
      </form>
    </main>
  )
}

export function SharedInvites() {
  const { db, me } = useApp()
  const pending = usePending()
  const users = db.users.filter((u) => pending.includes(u.id))
  const [id, select] = useState('')
  const [link, setLink] = useState('')
  const [error, fail] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  if (me.role !== 'Owner' || db.archived || !users.length) return null
  const target = users.find((u) => u.id === id) ?? users[0]
  async function issue(cancel = false) {
    setBusy(true)
    fail('')
    try {
      const response = await api<{ url: string } | null>('invite', { id: target.id, cancel })
      setLink(response?.url ?? '')
      setCopied(false)
    } catch (err) {
      fail(describe(err))
    } finally {
      setBusy(false)
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      fail('Pilih dan salin tautan secara manual.')
    }
  }
  return (
    <section className="card stack">
      <h2>Undangan akun ({users.length})</h2>
      <p className="muted">
        Pilih anggota yang belum mengaktifkan akun, lalu kirim sendiri tautan pribadi ini kepada
        penerima.
      </p>
      <div className="cm-availability">
        <label className="field">
          Penerima undangan
          <select
            value={target.id}
            onChange={(e) => {
              select(e.target.value)
              fail('')
            }}
          >
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} · {u.email}
              </option>
            ))}
          </select>
        </label>
        <button className="btn primary" disabled={busy} onClick={() => issue()}>
          <Link2 />
          Buat tautan
        </button>
      </div>
      {!link && error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {link && (
        <Sheet title="Undangan pribadi" onClose={() => setLink('')}>
          <p>
            Tautan untuk {target.name} ({target.email}) berlaku satu kali selama 24 jam. Membuat tautan
            baru membatalkan tautan sebelumnya.
          </p>
          <label className="field">
            Tautan undangan
            <input readOnly value={link} onFocus={(e) => e.target.select()} />
          </label>
          <button className="btn primary" onClick={copy}>
            {copied ? (
              <>
                <Check />
                Tautan tersalin
              </>
            ) : (
              <>
                <Copy />
                Salin tautan
              </>
            )}
          </button>
          <button className="btn" disabled={busy} onClick={() => issue(true)}>
            Cabut tautan
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </Sheet>
      )}
    </section>
  )
}

export function SharedAccess({ children }: { children: (session: SharedSession) => ReactNode }) {
  const [session, set] = useState<Snapshot | null>()
  const [error, fail] = useState('')
  const [saving, pending] = useState(false)
  const [rejected, retain] = useState<SharedSession['data']>()
  const version = useRef(0)
  const live = useRef<Snapshot | null>(null)
  const busy = useRef(false)
  function apply(next: Snapshot | null) {
    version.current++
    live.current = next
    set(next)
  }
  async function pull() {
    if (busy.current || document.hidden) return
    const stamp = version.current
    const current = live.current
    const query = current
      ? '?' + new URLSearchParams({ revision: current.data.revision, user: current.userId })
      : ''
    try {
      const next = await api<Snapshot | { unchanged: true } | null>('session' + query)
      if (version.current !== stamp || busy.current || (next && 'unchanged' in next)) return
      if (!next || next.userId !== current?.userId) retain(undefined)
      apply(next)
    } catch (err) {
      if (version.current === stamp) fail(describe(err))
    }
  }
  useEffect(() => {
    pull()
    const interval = setInterval(pull, 4000)
    window.addEventListener('focus', pull)
    return () => {
      version.current++
      clearInterval(interval)
      window.removeEventListener('focus', pull)
    }
  }, [])
  function commit(next: SharedSession['data']) {
    const current = live.current
    if (!current || busy.current || current !== session || next.spaces.length !== 1) return false
    busy.current = true
    pending(true)
    fail('')
    apply({ ...current, data: next })
    api<Snapshot>('workspace', {
      space: next.spaces[0],
      userId: current.userId,
      revision: current.data.revision,
    })
      .then((confirmed) => {
        apply(confirmed)
        pending(false)
        busy.current = false
      })
      .catch((err) => {
        apply(current)
        retain(next)
        pending(false)
        busy.current = false
        fail('Perubahan belum disimpan. ' + describe(err))
        pull()
      })
    return true
  }
  async function logout() {
    if (busy.current) return
    busy.current = true
    version.current++
    try {
      await api('logout', {})
      apply(null)
      fail('')
      retain(undefined)
      history.replaceState(null, '', '#/login')
    } catch (err) {
      fail(describe(err))
    } finally {
      busy.current = false
    }
  }
  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(rejected)], { type: 'application/json' }))
    link.download = 'perubahan-belum-tersimpan.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 2000)
  }
  const invite = location.hash.startsWith('#invite=')
  return (
    <>
      {session === undefined ? (
        <main className="splash">
          <p role="status">Menghubungkan ke ruang kerja...</p>
        </main>
      ) : session === null ? (
        <AccessForm onLogin={apply} />
      ) : invite ? (
        <main className="splash">
          <div className="card stack">
            <p>Keluar dari akun aktif sebelum membuka undangan.</p>
            <button
              className="btn"
              onClick={async () => {
                const hash = location.hash
                await logout()
                if (!live.current) location.replace(hash)
                location.reload()
              }}
            >
              <LogOut />
              Keluar dan lanjutkan
            </button>
          </div>
        </main>
      ) : (
        <Pending.Provider value={session.pending}>
          {children({ userId: session.userId, data: session.data, commit, logout })}
        </Pending.Provider>
      )}
      {saving && (
        <div role="status" className="toast">
          Menyimpan ke server...
        </div>
      )}
      {error && (
        <Sheet title="Periksa sinkronisasi" onClose={() => fail('')}>
          <p role="alert">{error}</p>
          {rejected && (
            <>
              <p>
                Data server tetap dipertahankan. Unduh salinan perubahan Anda sebagai rujukan sebelum
                mencoba lagi.
              </p>
              <button className="btn" onClick={download}>
                Unduh perubahan
              </button>
            </>
          )}
          <button
            className="btn primary"
            onClick={() => {
              fail('')
              pull()
            }}
          >
            Periksa data terbaru
          </button>
        </Sheet>
      )}
    </>
  )
}
