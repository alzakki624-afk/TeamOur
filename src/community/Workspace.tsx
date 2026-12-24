import { useState, type FormEvent } from 'react'
import {
  Archive,
  ArchiveRestore,
  Building2,
  Check,
  CirclePlus,
  Clock3,
  GraduationCap,
  MailOpen,
  Landmark,
  PencilLine,
  Settings2,
  UserPlus,
  UsersRound,
} from 'lucide-react'
import { useApp } from '../app'
import { afterSave, shared } from '../shared'
import { localMemberLabel } from '../access/localAccounts'
import { RecoveryReminder } from '../access/LocalSecurity'
import { BackupReminder } from '../BackupTools'
import { roleLabel } from '../labels'
import { suggestedHours } from './requests'
import { TeamRequests } from './TeamRequests'
import {
  SharedInvites,
  useActiveInviteCount,
  usePending,
  useSaving,
  useServiceAccount,
} from '../access/SharedAccess'
import { formatHours, type WorkspaceType } from '../model'
import { Avatar, Empty, PageHeader, Search, Sheet } from '../ui'
import { MemberEditor } from './MemberEditor'
import { useDraft } from './useDraft'
import { useView } from './useView'
import { accountLabel, matchesMember, validHours } from './members'
import './workspace-frame.css'

const contexts = {
  Usaha: {
    icon: Building2,
    name: 'Studio Sagara',
    first: 'Tambahkan orang yang menangani pesanan dan tentukan kapasitas kerjanya.',
    next: 'Buat proyek untuk satu pesanan. Tentukan hasil yang perlu diserahkan dan tanggal penyerahan.',
    purpose: 'Produk, layanan, dan operasional perusahaan.',
  },
  Organisasi: {
    icon: Landmark,
    name: 'Komunitas Cakrawala',
    first: 'Tambahkan panitia, isi divisi dan tandai hari ketika mereka tidak tersedia.',
    next: 'Buat proyek untuk satu acara. Tentukan tanggal kegiatan serta koordinatornya.',
    purpose: 'Program kerja, acara, atau kegiatan komunitas.',
  },
  Pendidikan: {
    icon: GraduationCap,
    name: 'Kelompok Riset Sains',
    first: 'Tambahkan teman kelompok dan atur waktu belajar bersama.',
    next: 'Buat proyek untuk tugas kelompok dan tetapkan tenggat pengumpulan.',
    purpose: 'Tugas kelompok, kelas, atau penelitian bersama.',
  },
  Umum: {
    icon: UsersRound,
    name: 'Tim kolaborasi',
    first: 'Tambahkan rekan kerja dan atur waktu yang tersedia.',
    next: 'Tentukan hasil pertama yang ingin dicapai bersama dan buat proyeknya.',
    purpose: 'Ruang fleksibel untuk berbagai kegiatan tim.',
  },
}

function SpaceEditor({ editing, close }: { editing: boolean; close: () => void }) {
  const { db, me, spaces, save, createSpace, go } = useApp()
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const saving = useSaving()
  const invitationCount = useActiveInviteCount()
  const initial = editing
    ? {
        name: db.name,
        type: db.type ?? 'Umum',
        description: db.description,
        capacity: null as string | null,
      }
    : { name: '', type: 'Umum' as WorkspaceType, description: '', capacity: null as string | null }
  const draft = useDraft(editing ? 'space.edit' : 'space.new', initial)
  const { value, base, change } = draft
  const capacity = Number(value.capacity ?? suggestedHours(value.type))
  const invalidCapacity = !editing && !validHours(capacity)
  const finish = () => draft.finish(close)
  const context = contexts[value.type] ?? contexts.Umum
  const fields = { name: 'Nama', description: 'Deskripsi', type: 'Jenis', capacity: 'Jam tersedia' }
  const conflicts = (Object.keys(initial) as (keyof typeof initial)[]).filter(
    (key) => initial[key] !== base[key] && value[key] !== base[key] && value[key] !== initial[key],
  )
  const conflict = editing && conflicts.length > 0
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (me.role !== 'Owner' || conflict) return
    if (invalidCapacity) {
      event.currentTarget.querySelector<HTMLInputElement>('[name="capacity"]')?.focus()
      return
    }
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
      if (name === initial.name && type === initial.type && description === initial.description)
        return finish()
      if (
        save(
          (d) => Object.assign(d, { name, type, description }),
          { kind: 'Tim', text: 'memperbarui ruang kerja ' + name },
          'Ruang kerja diperbarui.',
        )
      )
        afterSave(finish)
    } else if (createSpace(name, description, type, capacity)) draft.clear()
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
      afterSave(finish)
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
        {!db.archived && invitationCount > 0 && (
          <p className="cm-warning">
            {invitationCount} tautan undangan masih berlaku. Cabut melalui Undangan akun jika perlu.
          </p>
        )}
        <p>
          {db.archived
            ? 'Tim akan dapat mengubah proyek dan tugas seperti semula.'
            : 'Semua proyek dan tugas akan tersedia hanya untuk dibaca. Pemilik dapat memulihkan ruang kerja dari halaman ini. Periksa dan cabut undangan aktif jika tidak diperlukan lagi.'}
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
          <button className="btn" onClick={close}>
            Tutup
          </button>
          <button
            className="btn primary"
            form="cm-new-space"
            type="submit"
            disabled={conflict || saving}
          >
            <Check size={18} />
            {editing ? 'Simpan perubahan' : 'Buat ruang kerja'}
          </button>
        </>
      }
    >
      <form inert={saving} id="cm-new-space" className="stack" onSubmit={submit} noValidate>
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
        {!editing && (
          <>
            <label className="field">
              Jam tersedia per minggu
              <input
                type="number"
                name="capacity"
                required
                min="0.1"
                max="168"
                step="0.1"
                aria-invalid={invalidCapacity}
                value={value.capacity ?? suggestedHours(value.type)}
                onChange={(e) => change({ capacity: e.target.value })}
              />
              <span className="small muted">Kapasitas ini hanya berlaku untuk ruang baru.</span>
              {invalidCapacity && (
                <span role="alert" className="small error">
                  Isi 0,1 sampai 168 jam dengan maksimal satu angka desimal.
                </span>
              )}
            </label>
            {value.capacity !== null && Number(value.capacity) !== suggestedHours(value.type) && (
              <button type="button" className="text-link" onClick={() => change({ capacity: null })}>
                Gunakan saran {suggestedHours(value.type)} jam
              </button>
            )}
          </>
        )}
        {conflict && (
          <div className="stack">
            <p role="alert" className="error small">
              Data ruang kerja berubah di tab lain.
            </p>
            {conflicts.map((key) => (
              <div className="cm-inset small" key={key}>
                <b>{fields[key]}</b>
                <p>Awal · {base[key] || 'Kosong'}</p>
                <p>Draf Anda · {value[key] || 'Kosong'}</p>
                <p>Terbaru · {initial[key] || 'Kosong'}</p>
              </div>
            ))}
            <p className="small muted">Kolom lain yang Anda isi tetap disimpan dalam draf.</p>
            <button className="btn" type="button" onClick={() => draft.rebase()}>
              Muat data terbaru
            </button>
          </div>
        )}
        {draft.note}
        {editing ? (
          <>
            <hr />
            {!shared && !db.projects.length && (
              <button type="button" className="btn" onClick={() => go('workspace', '~create', true)}>
                <CirclePlus size={16} />
                Buat ruang kerja lain
              </button>
            )}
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
            Anda menjadi pemilik. Tambahkan anggota, lalu pilih proyek yang mereka ikuti.
          </p>
        )}
      </form>
    </Sheet>
  )
}

export function Workspace() {
  const { db, me, go, param, spaces, switchSpace, sheet, open, project } = useApp()
  const panel = ['~edit', '~create', '~invite'].includes(param) ? param.slice(1) : ''
  const setPanel = (name: string) => go('workspace', '~' + name)
  const [{ query, skipped }, setView] = useView('workspace', { query: '', skipped: false })
  const setQuery = (query: string) => setView({ query })
  const owner = me.role === 'Owner'
  const allowed = owner && !db.archived
  const multiWorkspace = useServiceAccount()?.multiWorkspace
  const [recipient, setRecipient] = useState<{ id: string; existing?: boolean }>()
  const addLabel = shared ? 'Tambah anggota' : localMemberLabel
  const member = db.users.find((u) => u.id === param)
  const users = db.users
    .filter((u) => matchesMember(u, query))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
  const type = db.type ?? 'Umum'
  const Icon = contexts[type]?.icon ?? Building2
  const pending = usePending().filter((id) => shared && db.users.some((user) => user.id === id))
  const first = allowed && !db.projects.length
  const guide = first && !skipped
  const alone = db.users.length === 1
  const projectMembers = new Set(
    db.projects.filter((p) => ['Aktif', 'Perencanaan'].includes(p.status)).flatMap((p) => p.members),
  )
  function onAdded(id: string, existing: boolean) {
    setRecipient({ id, existing })
    go('workspace', undefined, true)
  }
  const displayName = (user: typeof me) =>
    db.users.some((u) => u.id !== user.id && u.name === user.name)
      ? user.name + ' ' + accountLabel(user)
      : user.name
  function close() {
    if (history.state?.from === 'app/workspace' || history.state?.from?.startsWith('app/team/'))
      history.back()
    else if (param) go('workspace', undefined, true)
  }
  return (
    <div className="page cm-page cm-workspace">
      <PageHeader
        title="Ruang kerja"
        subtitle={
          allowed
            ? 'Kelola peran dan ketersediaan.'
            : db.archived
              ? 'Arsip · Daftar anggota hanya dapat dibaca.'
              : 'Perubahan peran melalui ' + db.users.find((u) => u.role === 'Owner')?.name + '.'
        }
        action={
          multiWorkspace ? (
            <button className="btn" onClick={() => open('memberships')}>
              <MailOpen /> Ruang &amp; undangan
            </button>
          ) : (
            owner &&
            !first &&
            !shared && (
              <button className="btn" onClick={() => setPanel('create')}>
                <CirclePlus />
                Buat ruang kerja
              </button>
            )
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
      {!shared && owner && (
        <>
          <RecoveryReminder actor={me.id} />
          <BackupReminder key={db.id} />
        </>
      )}
      {(!db.archived || db.requests?.length !== undefined || param.startsWith('handover-')) && (
        <TeamRequests />
      )}
      {guide && (
        <section className="card stack cm-guide">
          <div className="cm-between">
            <h2>{alone ? 'Siapkan tim' : pending.length ? 'Undang anggota' : 'Mulai proyek pertama'}</h2>
            <span className="small muted">Langkah {alone || pending.length ? 1 : 2} dari 2</span>
          </div>
          <p>
            {alone
              ? multiWorkspace
                ? 'Undang pengguna TeamOur atau daftarkan anggota baru dengan email mereka.'
                : contexts[type].first
              : pending.length
                ? 'Kirim undangan sebelum menambahkan anggota ke proyek. Anda tetap bisa membuat proyek sekarang.'
                : contexts[type].next}
          </p>
          <div className="cm-dates">
            {alone && (
              <button className="btn primary" onClick={() => setPanel('invite')}>
                <UserPlus />
                {addLabel}
              </button>
            )}
            {pending.length > 0 && (
              <button className="btn primary" onClick={() => setRecipient({ id: pending[0] })}>
                Kelola undangan ({pending.length})
              </button>
            )}
            <button
              className={alone || pending.length ? 'btn' : 'btn primary'}
              onClick={() => open('create-project')}
            >
              <CirclePlus />
              {alone ? 'Buat proyek sendiri' : 'Buat proyek'}
            </button>
            <button className="btn ghost" onClick={() => setView({ skipped: true })}>
              Lanjut nanti
            </button>
          </div>
        </section>
      )}
      {first && skipped && (
        <button className="btn" onClick={() => setView({ skipped: false })}>
          Lanjutkan panduan awal
        </button>
      )}
      {shared && owner && (
        <SharedInvites recipient={recipient} manage={setRecipient} showSummary={!guide} />
      )}
      <section className="card stack cm-members-card">
        <div className="cm-roster-head">
          <h2 className="row">
            <UsersRound />
            <span role="status">
              Anggota ({query.trim() ? users.length + ' dari ' : ''}
              {db.users.length})
            </span>
          </h2>
          <Search value={query} onChange={setQuery} placeholder="Cari anggota" />
          {allowed && !(guide && alone) && (
            <button className="btn primary" onClick={() => setPanel('invite')}>
              <UserPlus />
              {addLabel}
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
                      {user.pending && ' · Belum aktif'}
                    </strong>
                    <p className="muted small">{accountLabel(user)}</p>
                    {allowed && user.pending && shared && (
                      <button
                        className="text-link"
                        onClick={() => setRecipient({ id: user.id })}
                        aria-label={'Kelola undangan untuk ' + displayName(user)}
                      >
                        Kelola undangan
                      </button>
                    )}
                    {allowed &&
                      !user.pending &&
                      user.role !== 'Owner' &&
                      !projectMembers.has(user.id) && (
                        <div className="small muted">
                          {shared ? 'Akun aktif' : 'Profil lokal'} · Belum masuk proyek aktif
                          {project && ['Aktif', 'Perencanaan'].includes(project.status) && (
                            <button className="text-link" onClick={() => go('members', project.id)}>
                              Atur akses ke {project.name}
                            </button>
                          )}
                        </div>
                      )}
                    {user.division || user.skills?.length ? (
                      <p className="muted small">
                        {[user.division, ...(user.skills ?? [])].filter(Boolean).join(' · ')}
                      </p>
                    ) : null}
                  </div>
                </div>
                <span className="small">{roleLabel(user.role)}</span>
                <span className="row small muted">
                  <Clock3 size={16} />
                  {formatHours(user.capacity)} jam per minggu
                </span>
                {allowed ? (
                  <button
                    className="btn ghost"
                    onClick={() => go('workspace', user.id)}
                    aria-label={'Atur anggota ' + displayName(user)}
                  >
                    <PencilLine size={16} />
                    Atur
                  </button>
                ) : (
                  <button
                    className="btn ghost"
                    aria-label={'Lihat profil ' + displayName(user)}
                    onClick={() => go('team', user.id)}
                  >
                    Lihat profil
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title="Anggota tidak ditemukan"
            description="Coba nama, peran, divisi, keterampilan atau email lain."
            action={
              <button className="btn" onClick={() => setQuery('')}>
                Hapus pencarian
              </button>
            }
          />
        )}
        <button className="btn" onClick={() => go('team')}>
          Beban tim
        </button>
        <details className="cm-rights">
          <summary>Hak akses tiap peran</summary>
          <dl>
            {[
              ['Owner', 'Mengelola seluruh anggota, proyek dan pengaturan ruang kerja.'],
              [
                'Project Manager',
                'Membuat proyek dan mengelola proyek sesuai akses yang diberikan. Pemilik dapat membatasi kewenangan lewat profil di Beban tim.',
              ],
              [
                'Member',
                'Membuat dan mengelola proyek sendiri. Pada proyek lain, anggota dapat memperbarui tugasnya dan mengirim bukti.',
              ],
            ].map(([role, rights]) => (
              <div key={role}>
                <dt>{roleLabel(role)}</dt>
                <dd>{rights}</dd>
              </div>
            ))}
          </dl>
        </details>
      </section>
      {owner && !sheet && ((panel === 'create' && !shared) || panel === 'edit') && (
        <SpaceEditor key={db.id + panel} editing={panel === 'edit'} close={close} />
      )}
      {allowed && !sheet && (panel === 'invite' || member) && (
        <MemberEditor
          key={db.id + (member?.id ?? 'new')}
          user={member}
          close={close}
          onAdded={shared ? onAdded : undefined}
        />
      )}
      {param &&
        !param.startsWith('req-') &&
        !param.startsWith('handover-') &&
        !sheet &&
        (panel
          ? !owner || (panel === 'invite' && !allowed) || (panel === 'create' && shared)
          : !member || !allowed) && (
          <Sheet title="Keanggotaan" onClose={close}>
            <p>
              {!panel && !member
                ? 'Anggota tidak lagi terdaftar di ruang kerja ini.'
                : !owner
                  ? 'Hanya pemilik yang dapat mengelola ruang kerja dan anggotanya.'
                  : panel === 'create' && shared
                    ? 'Server privat ini hanya memuat satu ruang kerja.'
                    : 'Pulihkan ruang kerja sebelum mengubah keanggotaan.'}
            </p>
            <button className="btn" onClick={close}>
              Kembali ke daftar
            </button>
          </Sheet>
        )}
    </div>
  )
}
