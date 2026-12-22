import { useState, type FormEvent } from 'react'
import {
  Archive,
  ArchiveRestore,
  Building2,
  Check,
  CirclePlus,
  Clock3,
  GraduationCap,
  Landmark,
  PencilLine,
  Settings2,
  UserPlus,
  UsersRound,
} from 'lucide-react'
import { useApp } from '../app'
import { shared } from '../shared'
import { SharedInvites } from '../SharedAccess'
import type { WorkspaceType } from '../model'
import { Avatar, Empty, PageHeader, Search, Sheet } from '../ui'
import { MemberEditor } from './MemberEditor'
import { useDraft } from './useDraft'

const contexts = {
  Usaha: {
    icon: Building2,
    name: 'Studio Sagara',
    purpose: 'Produk, layanan, dan operasional perusahaan.',
  },
  Organisasi: {
    icon: Landmark,
    name: 'Komunitas Cakrawala',
    purpose: 'Program kerja, acara, atau kegiatan komunitas.',
  },
  Pendidikan: {
    icon: GraduationCap,
    name: 'Kelompok Riset Sains',
    purpose: 'Tugas kelompok, kelas, atau penelitian bersama.',
  },
  Umum: {
    icon: UsersRound,
    name: 'Tim kolaborasi',
    purpose: 'Ruang fleksibel untuk berbagai kegiatan tim.',
  },
}

function SpaceEditor({ editing, close }: { editing: boolean; close: () => void }) {
  const { db, me, spaces, save, createSpace } = useApp()
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const initial = editing
    ? { name: db.name, type: db.type ?? 'Umum', description: db.description }
    : { name: '', type: 'Umum' as WorkspaceType, description: '' }
  const draft = useDraft(editing ? 'space.edit' : 'space.new', initial)
  const { value, base, change } = draft
  const finish = () => {
    draft.clear()
    close()
  }
  const context = contexts[value.type] ?? contexts.Umum
  const conflict =
    editing &&
    Object.keys(initial).some((key) => {
      const prop = key as keyof typeof initial
      return initial[prop] !== base[prop] && value[prop] !== base[prop] && value[prop] !== initial[prop]
    })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (me.role !== 'Owner' || conflict) return
    const name = (value.name === base.name ? initial.name : value.name).trim()
    const type = value.type === base.type ? initial.type : value.type
    const description = (
      value.description === base.description ? initial.description : value.description
    ).trim()
    if (
      !name ||
      spaces.some((s) => (!editing || s.id !== db.id) && s.name.toLowerCase() === name.toLowerCase())
    ) {
      setError(!name ? 'Isi nama ruang kerja.' : 'Nama sudah digunakan. Pilih nama lain.')
      event.currentTarget.querySelector('input')?.focus()
      return
    }
    if (editing) {
      if (db.archived) return
      if (
        save(
          (d) => Object.assign(d, { name, type, description }),
          { kind: 'Tim', text: 'memperbarui ruang kerja ' + name },
          'Ruang kerja diperbarui.',
        )
      )
        finish()
    } else if (createSpace(name, description, type)) finish()
  }
  function archive() {
    if (me.role !== 'Owner') return
    const text = (db.archived ? 'memulihkan ' : 'mengarsipkan ') + db.name
    if (
      save(
        (d) => {
          d.archived = !db.archived
        },
        { kind: 'Tim', text },
        db.archived ? 'Ruang kerja dipulihkan.' : 'Ruang kerja diarsipkan.',
      )
    )
      finish()
  }
  if (confirm || (editing && db.archived))
    return (
      <Sheet
        title={db.archived ? 'Pulihkan ruang kerja?' : 'Arsipkan ruang kerja?'}
        onClose={close}
        footer={
          <>
            <button className="btn" onClick={close}>
              Batal
            </button>
            <button className={db.archived ? 'btn primary' : 'btn danger'} onClick={archive}>
              {db.archived ? 'Pulihkan' : 'Arsipkan'}
            </button>
          </>
        }
      >
        <h3>{db.name}</h3>
        <p>
          {db.archived
            ? 'Tim akan dapat mengubah proyek dan tugas seperti semula.'
            : 'Semua proyek dan tugas akan tersedia hanya untuk dibaca. Pemilik dapat memulihkan ruang kerja dari halaman ini.'}
        </p>
        <p className="muted">
          {db.projects.length} proyek · {db.tasks.filter((t) => t.status !== 'Terverifikasi').length}{' '}
          tugas aktif · {db.users.length} anggota
        </p>
      </Sheet>
    )
  return (
    <Sheet
      title={editing ? 'Pengaturan ruang kerja' : 'Buat ruang kerja'}
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={finish}>
            Batal
          </button>
          <button className="btn primary" form="cm-new-space" type="submit" disabled={conflict}>
            <Check size={18} />
            {editing ? 'Simpan perubahan' : 'Buat ruang kerja'}
          </button>
        </>
      }
    >
      <form id="cm-new-space" className="stack" onSubmit={submit} noValidate>
        <label className="field">
          Nama ruang kerja
          <input
            name="name"
            required
            maxLength={60}
            value={value.name}
            placeholder={context.name}
            aria-invalid={!!error}
            aria-describedby={error ? 'cm-name-error' : undefined}
            onChange={(e) => {
              change({ name: e.target.value })
              setError('')
            }}
          />
        </label>
        {error && (
          <p role="alert" id="cm-name-error" className="error small">
            {error}
          </p>
        )}
        <label className="field">
          Jenis ruang kerja
          <select value={value.type} onChange={(e) => change({ type: e.target.value as WorkspaceType })}>
            {Object.keys(contexts).map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>
        </label>
        <p className="cm-inset small row">
          <context.icon size={20} />
          {context.purpose}
        </p>
        <label className="field">
          Deskripsi (opsional)
          <textarea
            rows={3}
            maxLength={400}
            value={value.description}
            onChange={(e) => change({ description: e.target.value })}
            placeholder="Apa yang akan tim Anda kerjakan di sini?"
          />
        </label>
        {conflict && (
          <div className="stack">
            <p role="alert" className="error small">
              Data ruang kerja berubah di tab lain.
            </p>
            <button className="btn" type="button" onClick={draft.clear}>
              Muat data terbaru
            </button>
          </div>
        )}
        {draft.note}
        {editing ? (
          <>
            <hr />
            <button
              type="button"
              disabled={draft.dirty}
              className="btn ghost cm-danger"
              onClick={() => setConfirm(true)}
            >
              <Archive />
              Arsipkan ruang kerja
            </button>
          </>
        ) : (
          <p className="muted small">
            Anda menjadi pemilik. Setelah membuat ruang kerja, undang anggota dan tentukan proyek yang
            mereka ikuti.
          </p>
        )}
      </form>
    </Sheet>
  )
}

export function Workspace() {
  const { db, me, go, param, spaces, switchSpace, sheet } = useApp()
  const [panel, setPanel] = useState<'create' | 'edit' | 'invite'>()
  const [query, setQuery] = useState('')
  const owner = me.role === 'Owner'
  const allowed = owner && !db.archived
  const member = db.users.find((u) => u.id === param)
  const users = db.users
    .filter((u) =>
      [u.name, u.email, u.role].some((field) =>
        field.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
  const type = db.type ?? 'Umum'
  const Icon = contexts[type]?.icon ?? Building2
  function close() {
    setPanel(undefined)
    if (param) go('workspace', undefined, true)
  }
  return (
    <div className="page cm-page">
      <PageHeader
        title="Ruang kerja"
        subtitle="Kelola keanggotaan, peran dan ketersediaan tim."
        action={
          owner &&
          !shared && (
            <button className="btn" onClick={() => setPanel('create')}>
              <CirclePlus />
              Buat ruang kerja
            </button>
          )
        }
      />
      <section className="card cm-space-info">
        <span className="cm-icon">
          <Icon />
        </span>
        <div>
          <span className="small muted">
            {type}
            {db.archived ? ' · Diarsipkan' : ''}
          </span>
          <h2>{db.name}</h2>
          {db.description && <p className="muted">{db.description}</p>}
        </div>
        <div className="cm-space-controls">
          {spaces.length > 1 && (
            <select
              aria-label="Ganti ruang kerja"
              value={db.id}
              onChange={(e) => {
                setQuery('')
                switchSpace(e.target.value)
              }}
            >
              {spaces.map((space) => (
                <option key={space.id} value={space.id}>
                  {space.name}
                </option>
              ))}
            </select>
          )}
          {owner && (
            <button className="btn" onClick={() => setPanel('edit')}>
              {db.archived ? (
                <>
                  <ArchiveRestore />
                  Pulihkan ruang kerja
                </>
              ) : (
                <>
                  <Settings2 />
                  Atur ruang kerja
                </>
              )}
            </button>
          )}
        </div>
      </section>
      {shared && <SharedInvites />}
      <section className="card stack">
        <div className="cm-roster-head">
          <h2 className="row">
            <UsersRound />
            Anggota ({db.users.length})
          </h2>
          <Search value={query} onChange={setQuery} placeholder="Cari anggota" />
          {allowed && (
            <button className="btn primary" onClick={() => setPanel('invite')}>
              <UserPlus />
              Undang anggota
            </button>
          )}
        </div>
        {users.length ? (
          <ul className="cm-roster">
            {users.map((user) => (
              <li key={user.id}>
                <div className="row">
                  <Avatar user={user} size={44} />
                  <div>
                    <strong>
                      {user.name}
                      {me.id === user.id && ' (Anda)'}
                    </strong>
                    <p className="muted small">{user.email}</p>
                  </div>
                </div>
                <span className="small">{user.role}</span>
                <span className="row small muted">
                  <Clock3 size={16} />
                  {user.capacity.toLocaleString('id-ID')} jam per minggu
                </span>
                {allowed ? (
                  <button
                    className="btn ghost"
                    onClick={() => go('workspace', user.id, true)}
                    aria-label={'Atur anggota ' + user.name}
                  >
                    <PencilLine size={16} />
                    Atur
                  </button>
                ) : (
                  <button className="btn ghost" onClick={() => go('team', user.id)}>
                    Lihat profil
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title="Anggota tidak ditemukan"
            description="Coba nama, peran atau email lain."
            action={
              <button className="btn" onClick={() => setQuery('')}>
                Hapus pencarian
              </button>
            }
          />
        )}
        <details className="cm-rights">
          <summary>Hak akses tiap peran</summary>
          <dl>
            {[
              ['Owner', 'Mengelola seluruh anggota, proyek dan pengaturan ruang kerja.'],
              [
                'Project Manager',
                'Membuat proyek dan mengelola proyek yang diikuti, termasuk penugasan dan pemeriksaan bukti.',
              ],
              ['Member', 'Melihat proyek yang diikuti, memperbarui tugas sendiri dan mengirim bukti.'],
            ].map(([role, rights]) => (
              <div key={role}>
                <dt>{role}</dt>
                <dd>{rights}</dd>
              </div>
            ))}
          </dl>
        </details>
      </section>
      {owner && !sheet && (panel === 'create' || panel === 'edit') && (
        <SpaceEditor key={db.id + panel} editing={panel === 'edit'} close={close} />
      )}
      {allowed && !sheet && (panel === 'invite' || member) && (
        <MemberEditor key={db.id + (member?.id ?? 'new')} user={member} close={close} />
      )}
      {param && !sheet && (!member || !allowed) && (
        <Sheet title="Keanggotaan" onClose={close}>
          <p>
            {!member
              ? 'Anggota tidak lagi terdaftar di ruang kerja ini.'
              : 'Hanya pemilik di ruang kerja aktif yang dapat memperbarui anggota.'}
          </p>
          <button className="btn" onClick={close}>
            Kembali ke daftar
          </button>
        </Sheet>
      )}
    </div>
  )
}
