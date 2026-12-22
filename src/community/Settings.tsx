import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { localAccount } from '../localAccounts'
import { AccountSecurity } from '../LocalSecurity'
import { formatHours } from '../model'
import { PrivateBackup } from './PrivateBackup'
import {
  ArrowLeftRight,
  LogOut,
  RotateCcw,
  SunMoon,
  Bell,
  Database,
  Monitor,
  Sun,
  Moon,
} from 'lucide-react'
import { useApp } from '../app'
import { PageHeader, Sheet } from '../ui'
import { BackupTools } from '../BackupTools'
import { afterSave, shared } from '../shared'
import { StartPreference } from '../StartPreference'
import { ReadingPreferences } from '../ReadingPreferences'
import { EmailVerification } from '../SharedAccess'
import { DraftCenter } from './DraftCenter'
import { Profile } from './Profile'
import { DeviceAlerts } from './DeviceAlerts'

const kinds = ['Tugas', 'Bukti', 'Risiko', 'Proyek', 'Tim', 'Keputusan']
function NoticeSettings() {
  const { me, db, save } = useApp()
  const [editing, edit] = useState(false)
  const [base, initial] = useState(me.notifications ?? {})
  const fields = ['muted', 'quietStart', 'quietEnd', 'digest'] as const
  const [draft, set] = useState(me.notifications ?? {})
  const quiet = draft.quietStart !== undefined
  const active = me.notifications
  const timeChanged = base.quietStart !== draft.quietStart || base.quietEnd !== draft.quietEnd
  const changed = fields.filter((k) =>
    k === 'quietStart' || k === 'quietEnd'
      ? timeChanged
      : JSON.stringify(draft[k]) !== JSON.stringify(base[k]),
  )
  const conflicts = changed.filter(
    (k) =>
      JSON.stringify(base[k]) !== JSON.stringify(active?.[k]) &&
      JSON.stringify(draft[k]) !== JSON.stringify(active?.[k]),
  )
  const hours = Array.from({ length: 24 }, (_, hour) => hour)
  const label = (hour: number) => String(hour).padStart(2, '0') + '.00'
  return (
    <section
      id="cm-settings-notifications"
      aria-label="Notifikasi"
      tabIndex={-1}
      className="card cm-reset cm-notification-settings"
    >
      <div>
        <h2>Notifikasi</h2>
        <p className="muted">
          {active?.digest ? 'Ringkasan informasi per tugas per hari' : 'Setiap pembaruan'}
          {active?.quietStart !== undefined && active.quietEnd !== undefined
            ? ' · Jam tenang ' + label(active.quietStart) + ' sampai ' + label(active.quietEnd)
            : ''}
          {active?.muted?.length ? ' · ' + active.muted.length + ' jenis dibisukan' : ''}
        </p>
      </div>
      <button
        className="btn"
        aria-haspopup="dialog"
        onClick={() => {
          initial(active ?? {})
          set(active ?? {})
          edit(true)
        }}
      >
        Atur notifikasi
      </button>
      {editing && (
        <Sheet
          title="Atur notifikasi"
          onClose={() => edit(false)}
          footer={
            <>
              <button className="btn" onClick={() => edit(false)}>
                Batal
              </button>
              <button
                className="btn primary"
                disabled={
                  !changed.length || !!conflicts.length || (quiet && draft.quietStart === draft.quietEnd)
                }
                onClick={() => {
                  if (
                    save(
                      (space) => {
                        const user = space.users.find((u) => u.id === me.id)!
                        user.notifications ??= {}
                        for (const key of changed)
                          Object.assign(user.notifications, { [key]: draft[key] })
                      },
                      undefined,
                      'Pengaturan notifikasi disimpan.',
                    )
                  )
                    afterSave(() => edit(false))
                }}
              >
                Simpan pengaturan
              </button>
            </>
          }
        >
          {conflicts.length > 0 && (
            <div role="alert" className="stack">
              <p>Pengaturan yang sama berubah di tab lain. Pilih versi yang akan disimpan.</p>
              <button
                className="btn"
                onClick={() => {
                  set({
                    ...active,
                    ...Object.fromEntries(
                      changed.filter((k) => !conflicts.includes(k)).map((k) => [k, draft[k]]),
                    ),
                  })
                  initial(active ?? {})
                }}
              >
                Pakai perubahan terbaru
              </button>
              <button
                className="btn"
                onClick={() => {
                  const merged = { ...active, ...Object.fromEntries(changed.map((k) => [k, draft[k]])) }
                  set(merged)
                  initial(active ?? {})
                }}
              >
                Pertahankan pilihan saya
              </button>
            </div>
          )}
          <p className="cm-inset small">
            Berlaku untuk Anda di {db.name}. Sebutan langsung dan kabar yang memerlukan tindakan tetap
            tampil. Seluruh aktivitas tersimpan di Riwayat aktivitas.
          </p>
          {shared && <DeviceAlerts key={me.id} />}
          <fieldset className="cm-choice-grid">
            <legend>Jenis informasi di kotak masuk</legend>
            {kinds.map((kind) => (
              <label className="row" key={kind}>
                <input
                  type="checkbox"
                  checked={!draft.muted?.includes(kind)}
                  onChange={({ target }) =>
                    set({
                      ...draft,
                      muted: target.checked
                        ? draft.muted?.filter((k) => k !== kind)
                        : [...(draft.muted ?? []), kind],
                    })
                  }
                />
                {kind}
              </label>
            ))}
          </fieldset>
          <label className="field">
            Susunan informasi
            <select
              value={draft.digest ? 'digest' : 'instant'}
              onChange={(e) => set({ ...draft, digest: e.target.value === 'digest' })}
            >
              <option value="instant">Setiap pembaruan</option>
              <option value="digest">Ringkasan harian per tugas</option>
            </select>
          </label>
          <label className="row cm-option">
            <input
              type="checkbox"
              checked={quiet}
              onChange={(e) =>
                set({
                  ...draft,
                  quietStart: e.target.checked ? 21 : undefined,
                  quietEnd: e.target.checked ? 7 : undefined,
                })
              }
            />
            Aktifkan jam tenang
          </label>
          <p className="muted small">
            Selama jam tenang, informasi biasa tetap ada di kotak masuk tanpa menambah angka pada ikon
            notifikasi. Jam mengikuti waktu perangkat.
          </p>
          {quiet && (
            <>
              {(['quietStart', 'quietEnd'] as const).map((k) => (
                <label className="field" key={k}>
                  {k === 'quietStart' ? 'Mulai' : 'Selesai'}
                  <select
                    value={draft[k]}
                    onChange={(e) => set({ ...draft, [k]: Number(e.target.value) })}
                  >
                    {hours.map((hour) => (
                      <option key={hour} value={hour}>
                        {label(hour)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              {draft.quietStart === draft.quietEnd && (
                <p role="alert" className="error">
                  Pilih dua jam yang berbeda.
                </p>
              )}
            </>
          )}
        </Sheet>
      )}
    </section>
  )
}

const options = [
  { value: 'system', title: 'Ikuti perangkat' },
  { value: 'clear', title: 'Clear' },
  { value: 'tinted', title: 'Tinted' },
] as const

export function ModePicker() {
  const { mode, setMode } = useApp()
  const group = useId()
  return (
    <fieldset className="cm-modes">
      <legend className="sr-only">Tema aplikasi</legend>
      {options.map(({ value, title }) => (
        <label key={value} className={`cm-mode cm-mode-${value}`}>
          <span className="row cm-mode-name">
            {value === 'system' ? (
              <Monitor size={17} />
            ) : value === 'clear' ? (
              <Sun size={17} />
            ) : (
              <Moon size={17} />
            )}
            <span>
              <span>{title}</span>
              {value !== 'system' && (
                <span className="small muted"> {value === 'clear' ? '(Terang)' : '(Gelap)'}</span>
              )}
            </span>
            <input
              type="radio"
              name={group}
              checked={mode === value}
              value={value}
              onChange={() => setMode(value)}
            />
          </span>
        </label>
      ))}
    </fieldset>
  )
}

const sections = ['appearance', 'notifications', 'data']
function useSettingsSection(param: string) {
  const [panel, selectPanel] = useState('appearance')
  const destination = useRef<number | null>(null)
  const jumpTo = useCallback((id: string) => {
    const target = document.getElementById('cm-settings-' + id)
    if (!target) return
    selectPanel(id)
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'start' })
    destination.current = window.scrollY + (target.closest('.app-main')?.scrollTop ?? 0)
  }, [])
  useEffect(() => {
    const main = document.querySelector<HTMLElement>('.app-main')
    if (!main) return
    let frame = 0
    function followLink() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => jumpTo(param || 'appearance'))
    }
    if (sections.includes(param)) followLink()
    function track() {
      if (!main || destination.current === main.scrollTop + window.scrollY) return
      destination.current = null
      const scroller = main
      const y = main.getBoundingClientRect().top + Math.min(100, scroller.clientHeight * 0.2)
      const atEnd =
        scroller.scrollTop > 0 && scroller.scrollHeight - scroller.clientHeight <= scroller.scrollTop + 1
      const active = sections.filter(
        (id) =>
          (document.getElementById('cm-settings-' + id)?.getBoundingClientRect().top ?? Infinity) <= y,
      )
      selectPanel(atEnd ? 'data' : (active.at(-1) ?? 'appearance'))
    }
    window.addEventListener('scroll', track)
    window.addEventListener('teamour-settings-jump', followLink)
    main.addEventListener('scroll', track)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', track)
      window.removeEventListener('teamour-settings-jump', followLink)
      main.removeEventListener('scroll', track)
    }
  }, [jumpTo, param])
  return { panel, jumpTo }
}

export function Settings() {
  const { db, me, reset, mode, theme, param } = useApp()
  const [confirm, setConfirm] = useState(false)
  const owner = me.role === 'Owner'
  const canReset = !shared && db.id === 'lab' && owner
  const { panel, jumpTo } = useSettingsSection(param)
  const options = [
    [
      'appearance',
      'Tampilan',
      mode === 'system' ? 'Otomatis' : theme === 'clear' ? 'Clear' : 'Tinted',
      SunMoon,
    ],
    ['notifications', 'Notifikasi', me.notifications?.digest ? 'Ringkasan' : 'Per kabar', Bell],
    ['data', 'Data', shared ? 'Server tim' : 'Peramban', Database],
  ] as const
  return (
    <div className="page cm-page cm-settings-page" data-panel={panel}>
      <PageHeader title="Pengaturan" />
      <div className="cm-settings-menu" role="group" aria-label="Bagian pengaturan">
        {options.map(([id, label, detail, Icon]) => (
          <button
            className="btn"
            key={id}
            aria-controls={'cm-settings-' + id}
            aria-current={panel === id ? 'location' : undefined}
            onClick={() => jumpTo(id)}
          >
            <Icon size={18} />
            <span>
              <strong>{label}</strong>
              <span className="small muted">{detail}</span>
            </span>
          </button>
        ))}
      </div>
      <section
        className="card stack cm-appearance"
        id="cm-settings-appearance"
        tabIndex={-1}
        aria-label="Tampilan"
      >
        <h2>Tampilan</h2>
        <ModePicker />
        <p className="small muted" role="status">
          {mode === 'system' ? 'Mengikuti perangkat. ' : ''}
          {theme === 'clear' ? 'Clear' : 'Tinted'} aktif.
        </p>
        <ReadingPreferences />
        <StartPreference />
        <article className="card cm-reading-sample">
          <span className="small muted">Contoh tampilan tugas</span>
          <h3>Siapkan bahan rapat</h3>
          <p>Besok · 2 jam · Sedang dikerjakan</p>
        </article>
        <button
          className="btn ghost"
          onClick={() => window.dispatchEvent(new Event('teamour-shortcuts'))}
        >
          Pintasan keyboard
        </button>
      </section>
      <NoticeSettings />
      <section className="cm-data-panels stack" id="cm-settings-data" tabIndex={-1} aria-label="Data">
        {owner ? (
          shared ? (
            <PrivateBackup />
          ) : (
            <BackupTools />
          )
        ) : (
          <section className="card stack">
            <h2>Penyimpanan data</h2>
            <p className="muted">
              {shared ? 'Perubahan disimpan di server tim.' : 'Perubahan disimpan di peramban ini.'}{' '}
              Hubungi pemilik ruang kerja untuk membuat cadangan atau memulihkan salinan.
            </p>
            <p className="small muted">
              Pemilik ruang kerja · {db.users.find((u) => u.role === 'Owner')?.name}
            </p>
          </section>
        )}
        <DraftCenter />
        {canReset && (
          <section className="card cm-reset">
            <div>
              <h2>Data contoh</h2>
              <p className="muted">
                Kembalikan {db.name} ke kondisi awal. Ruang kerja lain tetap tersimpan.
              </p>
            </div>
            <button className="btn cm-danger" onClick={() => setConfirm(true)}>
              <RotateCcw size={18} />
              Atur ulang data demo
            </button>
          </section>
        )}
      </section>
      {confirm && canReset && (
        <Sheet
          title="Atur ulang data demo?"
          onClose={() => setConfirm(false)}
          footer={
            <>
              <button className="btn" onClick={() => setConfirm(false)}>
                Jangan atur ulang
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  setConfirm(false)
                  reset()
                }}
              >
                Ya, atur ulang
              </button>
            </>
          }
        >
          <p>
            Seluruh perubahan di {db.name}, termasuk proyek, tugas, anggota dan bukti yang Anda
            tambahkan, akan diganti dengan data contoh Aurora. Ruang kerja lain tidak berubah.
          </p>
          <p className="muted">
            Tindakan ini tidak bisa dibatalkan. Unduh cadangan lebih dulu bila Anda ingin menyimpan data
            saat ini.
          </p>
        </Sheet>
      )}
    </div>
  )
}

export function ProfilePage() {
  const { me, db, logout, open, projects, go } = useApp()
  const assigned = new Set(
    projects.filter((p) => p.members.includes(me.id) && p.status !== 'Diarsipkan').map((p) => p.id),
  )
  const remaining = db.tasks.filter(
    (t) => assigned.has(t.projectId) && t.assignee === me.id && t.status !== 'Terverifikasi',
  )
  return (
    <div className="page cm-page">
      <PageHeader title="Profil saya" />
      <section className="cm-personal" id="cm-settings-profile" tabIndex={-1} aria-label="Akun">
        <section className="card stack cm-profile">
          <Profile />
          <div className="cm-session">
            {!shared && localAccount && <AccountSecurity actor={me.id} />}
            {!shared && !localAccount && (
              <button className="btn" onClick={() => open('account')}>
                <ArrowLeftRight size={18} />
                Ganti akun demo
              </button>
            )}
            <button className="btn ghost" onClick={logout}>
              <LogOut size={18} />
              Keluar
            </button>
          </div>
        </section>
        {shared ? (
          <section className="card stack">
            <h2>Ruang bersama</h2>
            <p className="muted">
              Perubahan disimpan di server tim. Buka halaman ini saat terhubung agar pembaruan anggota
              lain muncul otomatis.
            </p>
            <p className="small muted">
              Sesi berlaku selama 8 jam. Keluar setelah selesai menggunakan perangkat bersama.
            </p>
            <EmailVerification />
          </section>
        ) : (
          <section className="card stack cm-account-info">
            <h2>Pekerjaan saya</h2>
            <dl>
              <div>
                <dt>Kapasitas mingguan</dt>
                <dd>{formatHours(me.capacity)} jam</dd>
              </div>
              <div>
                <dt>Proyek yang diikuti</dt>
                <dd>{assigned.size}</dd>
              </div>
              <div>
                <dt>Tugas belum selesai</dt>
                <dd>{remaining.length}</dd>
              </div>
            </dl>
            <button className="btn" onClick={() => go(remaining.length ? 'my-tasks' : 'projects')}>
              {remaining.length ? 'Lihat tugas saya' : 'Lihat proyek'}
            </button>
            <p className="small muted">
              {localAccount
                ? 'Akun dan data tersimpan di peramban ini. Simpan cadangan sebelum menghapus data situs.'
                : 'Anda menggunakan data contoh di peramban ini.'}
            </p>
          </section>
        )}
      </section>
    </div>
  )
}
