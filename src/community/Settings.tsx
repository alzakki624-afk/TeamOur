import { useId, useState } from 'react'
import { ArrowLeftRight, LogOut, Monitor, Moon, RotateCcw, Sun } from 'lucide-react'
import { useApp } from '../app'
import { Avatar, PageHeader, Sheet } from '../ui'
import { BackupTools } from '../BackupTools'
import { shared } from '../shared'

const options = [
  { value: 'system', title: 'Ikuti perangkat', icon: Monitor },
  { value: 'clear', title: 'Clear', icon: Sun },
  { value: 'tinted', title: 'Tinted', icon: Moon },
] as const

function Preview({ dark }: { dark: boolean }) {
  return (
    <span className={`cm-frame${dark ? ' cm-frame-dark' : ''}`} aria-hidden="true">
      <span className="cm-frame-nav">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span className="cm-frame-main">
        <span />
        <i />
        <i />
        <span className="cm-frame-tiles">
          <i />
          <i />
          <i />
        </span>
      </span>
      <span className="cm-frame-feed">
        <i />
        <i />
        <i />
      </span>
    </span>
  )
}

export function ModePicker() {
  const { mode, setMode } = useApp()
  const group = useId()
  return (
    <fieldset className="cm-modes">
      <legend className="sr-only">Tema aplikasi</legend>
      {options.map(({ value, title, icon: Icon }) => (
        <label key={value} className={`cm-mode cm-mode-${value}`}>
          <span className="cm-preview">
            <Preview dark={value === 'tinted'} />
            {value === 'system' && <Preview dark />}
          </span>
          <span className="row cm-mode-name">
            <Icon size={18} />
            {title}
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

export function Settings() {
  const { db, me, open, reset, logout, mode, theme } = useApp()
  const [confirm, setConfirm] = useState(false)
  const owner = me.role === 'Owner'
  const canReset = !shared && db.id === 'lab' && owner
  return (
    <div className="page cm-page">
      <PageHeader title="Pengaturan" subtitle="Sesuaikan tampilan dan kelola sesi Anda." />
      <section className="card stack">
        <h2>Tampilan</h2>
        <ModePicker />
        <p className="small muted" role="status">
          {mode === 'system' ? 'Mengikuti tema perangkat. ' : ''}
          {theme === 'clear' ? 'Clear' : 'Tinted'} aktif di semua halaman.
        </p>
      </section>
      <div className="cm-settings">
        <section className="card stack">
          <h2>Profil</h2>
          <div className="row">
            <Avatar user={me} size={52} />
            <div>
              <h3>{me.name}</h3>
              <p className="small muted">{me.email}</p>
            </div>
          </div>
          <p className="muted">
            {me.role} di {db.name}
          </p>
          <div className="cm-session">
            {!shared && (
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
          </section>
        ) : owner ? (
          <BackupTools />
        ) : (
          <section className="card stack">
            <h2>Penyimpanan data</h2>
            <p className="muted">
              Perubahan disimpan di browser ini. Hubungi pemilik ruang kerja untuk membuat cadangan atau
              memulihkan salinan.
            </p>
            <p className="small muted">
              Pemilik ruang kerja · {db.users.find((u) => u.role === 'Owner')?.name}
            </p>
          </section>
        )}
      </div>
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
