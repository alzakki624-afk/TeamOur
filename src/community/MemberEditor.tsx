import { useState, type FormEvent } from 'react'
import { CalendarMinus, Check, Clock3, ShieldCheck, UserMinus, X } from 'lucide-react'
import { useApp } from '../app'
import { dateLabel, today, uid, type Role, type User } from '../model'
import { readData } from '../store'
import { shared } from '../shared'
import { usePending } from '../SharedAccess'
import { Avatar, Sheet } from '../ui'
import { mergeMember, removeMember, responsibilities, transferOwner } from './members'
import { useDraft } from './useDraft'

const roles = ['Member', 'Project Manager'] as const
function editable(user?: User) {
  return {
    name: user?.name ?? '',
    email: user?.email ?? '',
    role: user?.role ?? ('Member' as Role),
    capacity: String(user?.capacity ?? 20),
    unavailable: user?.unavailable ?? [],
  }
}

function Changes({
  user,
  close,
  cancel,
  transfer,
}: {
  user: User
  close: () => void
  cancel: () => void
  transfer: boolean
}) {
  const { db, me, save } = useApp()
  const { projects, tasks } = responsibilities(db, user.id)
  const blocked = !transfer && (projects.length > 0 || tasks.length > 0)
  const commit = () => {
    if (blocked || db.archived || me.role !== 'Owner' || user.id === me.id) return
    const text = transfer
      ? 'mengalihkan kepemilikan ruang kerja kepada ' + user.name
      : 'melepas ' + user.name + ' dari ruang kerja'
    if (
      save(
        (draft) => {
          if (transfer) transferOwner(draft, me.id, user.id)
          else removeMember(draft, user.id)
        },
        { kind: 'Tim', text },
        transfer ? 'Kepemilikan dialihkan.' : 'Anggota dilepas.',
      )
    )
      close()
  }
  return (
    <Sheet
      title={transfer ? 'Alihkan kepemilikan?' : 'Lepas anggota?'}
      onClose={cancel}
      footer={
        <>
          <button className="btn" onClick={cancel}>
            Kembali
          </button>
          {!blocked && (
            <button className={transfer ? 'btn primary' : 'btn danger'} onClick={commit}>
              {transfer ? 'Alihkan kepemilikan' : 'Lepas anggota'}
            </button>
          )}
        </>
      }
    >
      <div className="row">
        <Avatar user={user} />
        <div>
          <h3>{user.name}</h3>
          <p className="muted small">{user.email}</p>
        </div>
      </div>
      {transfer ? (
        <p>
          {user.name} akan mengelola seluruh proyek dan anggota di {db.name}. Anda menjadi Project
          Manager dan hanya dapat mengelola proyek yang diikuti. Hanya pemilik baru yang dapat
          mengalihkan kembali kepemilikan.
        </p>
      ) : blocked ? (
        <>
          <p>Alihkan tanggung jawab berikut sebelum melepas {user.name}.</p>
          {projects.map((p) => (
            <div className="cm-inset" key={p.id}>
              <b>{p.name}</b>
              <p className="muted small">Pengelola proyek</p>
            </div>
          ))}
          {tasks.map((t) => (
            <div key={t.id} className="cm-inset">
              <b>{t.title}</b>
              <p className="muted small">
                {t.assignee === user.id ? 'Pelaksana' : 'Peninjau'} ·{' '}
                {db.projects.find((p) => p.id === t.projectId)?.name}
              </p>
            </div>
          ))}
        </>
      ) : (
        <p>
          {user.name} tidak lagi dapat mengakses ruang kerja ini. Riwayat pekerjaan dan hasil yang sudah
          disetujui tetap tersimpan. Anda dapat mengundang kembali anggota dengan email yang sama.
        </p>
      )}
    </Sheet>
  )
}

export function MemberEditor({ user, close }: { user?: User; close: () => void }) {
  const { db, me, save, spaces } = useApp()
  const pending = usePending()
  const [mode, setMode] = useState<'transfer' | 'remove'>()
  const [error, setError] = useState<{ field: string; message: string }>()
  const [day, setDay] = useState('')
  const draft = useDraft('member.' + (user?.id ?? 'new'), editable(user))
  const { value, base, change } = draft
  const lockRole = user && responsibilities(db, user.id).lockRole
  const finish = () => {
    draft.clear()
    close()
  }
  function message(field: string) {
    return error?.field === field ? (
      <span id="cm-error" role="alert" className="error small">
        {error.message}
      </span>
    ) : null
  }
  function props(field: string) {
    return {
      'aria-invalid': error?.field === field,
      'aria-describedby': error?.field === field ? 'cm-error' : undefined,
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    if (me.role !== 'Owner' || db.archived) return
    const reject = (field: string, message: string) => {
      setError({ field, message })
      if (field === 'conflict') form.scrollIntoView({ block: 'start' })
      else form.querySelector<HTMLInputElement>('[name="' + field + '"]')?.focus()
    }
    const name = value.name.trim()
    const email = value.email.trim().toLowerCase()
    const capacity = Number(value.capacity)
    if (!name) return reject('name', 'Masukkan nama anggota.')
    if (
      !user &&
      (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !form.querySelector<HTMLInputElement>('[name=email]')?.validity.valid)
    )
      return reject('email', 'Masukkan alamat email yang lengkap.')
    if (!Number.isFinite(capacity) || capacity <= 0 || capacity > 168)
      return reject('capacity', 'Isi kapasitas mingguan lebih dari 0 hingga 168 jam.')
    const values = { role: value.role, capacity, unavailable: value.unavailable }
    let member: User
    if (user) {
      const { result, conflicts } = mergeMember(
        { ...user, ...base, capacity: Number(base.capacity) },
        values,
        user,
      )
      if (conflicts.length)
        return reject(
          'conflict',
          'Perubahan di tab lain memengaruhi ' +
            conflicts.join(' dan ') +
            '. Muat data terbaru sebelum menyunting ulang.',
        )
      if (
        (result.role === 'Owner' && user.role !== 'Owner') ||
        (result.role !== 'Owner' && user.role === 'Owner')
      )
        return reject('conflict', 'Kepemilikan ruang kerja sudah berubah.')
      if (result.role === 'Member' && user.role !== 'Member' && lockRole)
        return reject(
          'conflict',
          'Alihkan tanggung jawab proyek dan tinjauan aktif sebelum mengubah peran.',
        )
      member = result
    } else {
      if (value.role === 'Owner') return reject('conflict', 'Pilih Member atau Project Manager.')
      if (db.users.some((item) => item.email.toLowerCase() === email))
        return reject('email', 'Email ini sudah terdaftar di ruang kerja ini.')
      const existing = [
        ...(db.formerUsers ?? []),
        ...(shared ? [] : readData().spaces)
          .filter((space) => spaces.some((s) => s.id === space.id))
          .flatMap((space) => space.users),
      ].find((item) => item.email.toLowerCase() === email)
      if (existing && existing.name.toLowerCase() !== name.toLowerCase())
        return reject(
          'name',
          'Email ini digunakan oleh ' + existing.name + '. Periksa kembali nama atau emailnya.',
        )
      member = { id: existing?.id ?? uid(), name: existing?.name ?? name, email, ...values }
    }
    const changes: string[] = []
    if (user) {
      if (member.role !== user.role) changes.push('peran menjadi ' + member.role)
      if (member.capacity !== user.capacity)
        changes.push('kapasitas menjadi ' + member.capacity.toLocaleString('id-ID') + ' jam per minggu')
      if ((user.unavailable ?? []).join() !== (member.unavailable ?? []).join())
        changes.push('jadwal ketersediaan')
      if (!changes.length) return finish()
    }
    const text = user
      ? 'memperbarui ' + name + ' (' + changes.join(', ') + ')'
      : 'menambahkan ' + member.name + ' sebagai ' + member.role
    if (
      save(
        (d) => {
          if (user) d.users = d.users.map((u) => (u.id === user.id ? member : u))
          else {
            d.users.push(member)
            if (d.formerUsers) d.formerUsers = d.formerUsers.filter((u) => u.id !== member.id)
          }
        },
        { kind: 'Tim', text },
        user
          ? 'Perubahan anggota disimpan.'
          : shared
            ? 'Buat tautan di bagian Undangan akun pada halaman Ruang kerja.'
            : member.name + ' bergabung di ruang kerja.',
      )
    )
      finish()
  }
  const changedInOtherTab =
    user &&
    (user.role !== base.role ||
      user.capacity !== Number(base.capacity) ||
      (user.unavailable ?? []).join() !== base.unavailable.join())
  if (user && mode)
    return (
      <Changes
        user={user}
        close={finish}
        cancel={() => setMode(undefined)}
        transfer={mode === 'transfer'}
      />
    )
  return (
    <Sheet
      title={user ? 'Atur anggota' : 'Undang anggota'}
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={finish}>
            Batal
          </button>
          <button className="btn primary" form="cm-manage-member" type="submit">
            <Check size={18} />
            {user ? 'Simpan perubahan' : 'Tambah anggota'}
          </button>
        </>
      }
    >
      <form
        id="cm-manage-member"
        className="stack"
        onSubmit={submit}
        noValidate
        onInput={() => setError(undefined)}
      >
        {user ? (
          <div className="row">
            <Avatar user={user} size={48} />
            <div>
              <h3>{user.name}</h3>
              <p className="muted small">{user.email}</p>
            </div>
          </div>
        ) : (
          <>
            <p className="cm-inset small">
              {shared
                ? 'Setelah menambahkan anggota, buat tautan pribadi di bagian Undangan akun pada halaman Ruang kerja. Bagikan langsung kepada penerima.'
                : 'Akun demo tersedia langsung di browser ini tanpa mengirim email. Pilih Ganti akun demo pada profil untuk mencobanya.'}
            </p>
            <label className="field">
              Nama anggota
              <input
                required
                name="name"
                placeholder="Sari Putri"
                maxLength={60}
                autoComplete="off"
                value={value.name}
                onChange={(e) => change({ name: e.target.value })}
                {...props('name')}
              />
              {message('name')}
            </label>
            <label className="field">
              Email
              <input
                required
                name="email"
                type="email"
                placeholder="sari@contoh.id"
                autoComplete="off"
                maxLength={254}
                value={value.email}
                onChange={(e) => change({ email: e.target.value })}
                {...props('email')}
              />
              {message('email')}
            </label>
          </>
        )}
        {changedInOtherTab && (
          <div className="cm-inset small" role="status">
            <b>Data berubah di tab lain</b>
            <p>
              Terbaru · {user.role} · {user.capacity} jam per minggu · {user.unavailable?.length ?? 0}{' '}
              hari tidak tersedia
            </p>
            <p>Hanya kolom yang Anda edit akan disimpan.</p>
            <button
              type="button"
              className="btn"
              onClick={() => {
                draft.clear()
                setError(undefined)
              }}
            >
              Muat data terbaru
            </button>
          </div>
        )}
        {message('conflict')}
        {user?.role !== 'Owner' && (
          <fieldset className="cm-roles">
            <legend>Peran di ruang kerja</legend>
            {roles.map((role) => (
              <label key={role} className="cm-role">
                <input
                  type="radio"
                  name="role"
                  value={role}
                  checked={value.role === role}
                  disabled={!!lockRole && role === 'Member'}
                  onChange={() => change({ role })}
                />
                <span>
                  <strong>{role}</strong>
                  <span className="muted small">
                    {role === 'Member'
                      ? 'Mengerjakan tugas dan mengirim bukti.'
                      : 'Mengelola proyek yang diikuti, membagi tugas dan meninjau bukti.'}
                  </span>
                </span>
              </label>
            ))}
            {lockRole && (
              <p className="muted small">
                Alihkan tanggung jawab pengelola dan peninjau yang masih aktif sebelum memilih Member.
              </p>
            )}
          </fieldset>
        )}
        <label className="field">
          Kapasitas per minggu (jam)
          <input
            required
            name="capacity"
            type="number"
            min="0"
            max="168"
            step="any"
            inputMode="decimal"
            value={value.capacity}
            onChange={(e) => change({ capacity: e.target.value })}
            {...props('capacity')}
          />
          {message('capacity')}
        </label>
        <div className="cm-availability">
          <label className="field">
            Hari tidak tersedia (opsional)
            <input type="date" value={day} min={today()} onChange={(e) => setDay(e.target.value)} />
          </label>
          <button
            className="btn"
            type="button"
            disabled={!day || day < today() || value.unavailable.includes(day)}
            onClick={() => {
              change({ unavailable: [...value.unavailable, day].sort() })
              setDay('')
            }}
          >
            <CalendarMinus size={18} />
            Tambahkan hari
          </button>
        </div>
        <p className="small muted">
          Kapasitas dibagi rata selama tujuh hari di seluruh proyek. Satu hari tidak tersedia mengurangi
          sepertujuh kapasitas minggu itu.
        </p>
        {value.unavailable.length > 0 && (
          <div className="cm-dates">
            {value.unavailable.map((item) => (
              <button
                className="btn"
                key={item}
                type="button"
                aria-label={'Hapus tanggal ' + dateLabel(item)}
                onClick={() => change({ unavailable: value.unavailable.filter((d) => d !== item) })}
              >
                <Clock3 size={16} />
                {dateLabel(item)}
                <X size={16} />
              </button>
            ))}
          </div>
        )}
        {draft.note}
        {user && user.role !== 'Owner' && (
          <>
            <hr />
            <h3>Keanggotaan</h3>
            <p className="small muted">
              {draft.dirty
                ? 'Simpan atau buang draf sebelum mengubah keanggotaan.'
                : 'Perubahan ini berlaku untuk seluruh ruang kerja.'}
            </p>
            <div className="cm-session">
              {pending.includes(user.id) ? (
                <p className="small muted">Tunggu aktivasi akun sebelum mengalihkan kepemilikan.</p>
              ) : (
                <button
                  type="button"
                  className="btn"
                  disabled={draft.dirty}
                  onClick={() => setMode('transfer')}
                >
                  <ShieldCheck />
                  Alihkan kepemilikan
                </button>
              )}
              <button
                type="button"
                className="btn ghost cm-danger"
                disabled={draft.dirty}
                onClick={() => setMode('remove')}
              >
                <UserMinus />
                Lepas anggota
              </button>
            </div>
          </>
        )}
      </form>
    </Sheet>
  )
}
