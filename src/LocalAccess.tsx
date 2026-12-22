import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, Play } from 'lucide-react'
import { AccessError, authenticate, enterAccount, type Registration } from './localAccounts'
import { startPage } from './StartPreference'
import { spaceNameLimit, ThemeButton } from './Welcome'
import { Brand } from './ui'
import { AccessPreview } from './AccessPreview'
import { RecoverAccount } from './LocalSecurity'
import './styles/access.css'

type Props = { register: boolean; navigate: (path: string) => void }
type Problem = { field?: string; message: string }

export function LocalAccess({ register, navigate }: Props) {
  const [visible, show] = useState(false)
  const [busy, wait] = useState(false)
  const [error, fail] = useState<Problem>()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    document.title = (register ? 'Daftar' : 'Masuk') + ' | TeamOur'
    heading.current?.focus({ preventScroll: true })
  }, [register])

  const invalid = (field: string) =>
    error?.field === field ? ({ 'aria-invalid': true, 'aria-describedby': 'access-error' } as const) : {}

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const read = (field: string) => String(fields.get(field) ?? '').trim()
    const reject = (field: string, message: string) => {
      fail({ field, message })
      form.querySelector<HTMLInputElement>('[name="' + field + '"]')?.focus()
    }
    const email = read('email').toLowerCase()
    const password = String(fields.get('password') ?? '')
    const name = read('name')
    if (register && !name) return reject('name', 'Tulis nama Anda.')
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !form.querySelector<HTMLInputElement>('[name=email]')?.validity.valid
    )
      return reject('email', 'Tulis alamat email lengkap.')
    if (!password.trim()) return reject('password', 'Masukkan kata sandi Anda.')
    if (register && password.length < 12) return reject('password', 'Gunakan minimal 12 karakter.')
    const details = register
      ? {
          name,
          workspace: read('workspace') || ('Ruang ' + name).slice(0, spaceNameLimit),
          type: read('type') as Registration['type'],
        }
      : undefined
    wait(true)
    fail(undefined)
    try {
      const account = await authenticate(email, password, details)
      if (!form.isConnected) return
      enterAccount(account, register ? 'workspace' : startPage(account.space, account.user, 'Owner'))
    } catch (error) {
      wait(false)
      fail({
        message:
          error instanceof AccessError
            ? error.message
            : 'Akun belum bisa dibuka. Periksa izin dan ruang penyimpanan peramban Anda.',
      })
    }
  }
  return (
    <main className="welcome access-screen" data-register={register}>
      <AccessPreview key={String(register)} register={register} onTour={() => navigate('panduan')} />
      <section className="local-entry">
        <header>
          <button type="button" onClick={() => navigate('beranda')} aria-label="Beranda TeamOur">
            <Brand />
          </button>
          <ThemeButton />
        </header>
        <form
          className="access-form"
          onSubmit={submit}
          onInput={() => fail(undefined)}
          noValidate
          aria-busy={busy}
        >
          <div className="access-heading">
            <h1 ref={heading} tabIndex={-1}>
              {register ? 'Daftar akun' : 'Masuk ke TeamOur'}
            </h1>
            <p className="muted small">
              {register
                ? 'Akun dan data hanya tersimpan di peramban ini. Gunakan kata sandi khusus.'
                : 'Gunakan akun terdaftar di peramban ini.'}
            </p>
          </div>
          {register && (
            <label className="field">
              Nama Anda
              <input
                name="name"
                placeholder="Nama lengkap"
                autoComplete="name"
                maxLength={spaceNameLimit}
                required
                {...invalid('name')}
              />
            </label>
          )}
          <label className="field">
            Email
            <span className="auth-control">
              <Mail size={18} aria-hidden />
              <input
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                placeholder="nama@contoh.id"
                maxLength={254}
                required
                {...invalid('email')}
              />
            </span>
          </label>
          <div className="field">
            <div className="password-label">
              <label htmlFor="access-password">Kata sandi</label>
              {!register && <RecoverAccount />}
            </div>
            <div className="auth-control">
              <LockKeyhole size={18} aria-hidden />
              <input
                name="password"
                id="access-password"
                type={visible ? 'text' : 'password'}
                autoComplete={register ? 'new-password' : 'current-password'}
                placeholder={register ? 'Minimal 12 karakter' : 'Kata sandi Anda'}
                minLength={register ? 12 : undefined}
                maxLength={256}
                required
                {...invalid('password')}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                onClick={() => show(!visible)}
              >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
          {register && (
            <>
              <label className="field">
                Nama ruang kerja (opsional)
                <input
                  name="workspace"
                  autoComplete="organization"
                  placeholder="Otomatis dari nama Anda"
                  maxLength={spaceNameLimit}
                />
              </label>
              <label className="field">
                Jenis ruang kerja
                <select name="type" defaultValue="Umum">
                  <option>Umum</option>
                  <option>Usaha</option>
                  <option>Organisasi</option>
                  <option>Pendidikan</option>
                </select>
              </label>
            </>
          )}
          {error && (
            <p id="access-error" role="alert" className="error">
              {error.message}
            </p>
          )}
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? 'Memeriksa akun...' : register ? 'Buat akun dan masuk' : 'Masuk'}
            {!busy && <ArrowRight size={17} />}
          </button>
          <div className="access-actions">
            <p className="muted">
              {register ? 'Sudah punya akun?' : 'Belum punya akun?'}
              <button
                type="button"
                disabled={busy}
                onClick={() => navigate(register ? 'login' : 'daftar')}
              >
                {register ? 'Masuk' : 'Daftar'}
              </button>
            </p>
            {!register && (
              <button type="button" disabled={busy} onClick={() => navigate('demo')}>
                <Play size={14} aria-hidden /> Buka demo
              </button>
            )}
          </div>
        </form>
      </section>
    </main>
  )
}
