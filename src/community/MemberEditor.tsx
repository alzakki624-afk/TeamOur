import { useState, type FormEvent } from 'react'
import {
  CalendarMinus,
  Check,
  Clock3,
  ShieldCheck,
  UserMinus,
  UserPlus,
  UserRoundCheck,
  X,
} from 'lucide-react'
import { useApp } from '../app'
import { dateLabel, today, uid, formatHours, type Role, type User } from '../model'
import { readData } from '../store'
import { afterSave, shared } from '../shared'
import { localMemberLabel } from '../access/localAccounts'
import { suggestedHours } from './requests'
import { roleLabel } from '../labels'
import { usePending, useSaving, useServiceAccount } from '../access/SharedAccess'
import { Avatar, Sheet } from '../ui'
import {
  accountLabel,
  setException,
  mergeMember,
  reassignClosedProjects,
  removeMember,
  responsibilities,
  transferOwner,
  validHours,
  spreadHours,
} from './members'
import { useDraft } from './useDraft'
import './invitation.css'

const roles = ['Member', 'Project Manager'] as const
const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
const skillsList = (s: string) =>
  Array.from(
    new Set(
      s
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  )
const totalHours = (values: string[]) =>
  Math.round(values.reduce((sum, h) => sum + Number(h), 0) * 10) / 10
function editable(user: User | undefined, defaults?: number[], type?: string) {
  return {
    name: user?.name ?? '',
    existing: true,
    email: user?.email ?? '',
    role: user?.role ?? ('Member' as Role),
    capacity: String(user?.capacity ?? suggestedHours(type)),
    daily: (user ? user.dailyHours : defaults)?.map(String) ?? [],
    template: false,
    division: user?.division ?? '',
    skills: (user?.skills ?? []).join(', '),
    day: '',
    exceptionHours: '',
    hoursByDate: user?.hoursByDate ?? {},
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
  const { db, me, save, go, open } = useApp()
  const { projects, tasks, risks } = responsibilities(db, user.id)
  const closed = db.projects.filter(
    (p) => p.manager === user.id && ['Diarsipkan', 'Selesai'].includes(p.status),
  )
  const blocked = !transfer && (projects.length > 0 || tasks.length > 0 || risks.length > 0)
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
      afterSave(close)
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
          <p className="muted small">{accountLabel(user)}</p>
        </div>
      </div>
      {transfer ? (
        <p>
          {user.name} akan mengelola seluruh proyek dan anggota di {db.name}. Anda menjadi pengelola
          proyek dan hanya dapat mengelola proyek yang diikuti. Hanya pemilik baru yang dapat mengalihkan
          kembali kepemilikan.
        </p>
      ) : blocked ? (
        <>
          <p>Alihkan tanggung jawab berikut sebelum melepas {user.name}.</p>
          {projects.map((p) => (
            <div className="cm-inset" key={p.id}>
              <b>{p.name}</b>
              <p className="muted small">Pengelola proyek · {p.status}</p>
              <button className="btn" onClick={() => go('project', p.id)}>
                Atur pengelola proyek
              </button>
            </div>
          ))}
          {risks.map((r) => (
            <div key={r.projectId + r.title} className="cm-inset">
              <b>{r.title}</b>
              <p className="muted small">Tinjauan risiko · {dateLabel(r.scheduledFor!)}</p>
              <button
                className="btn"
                onClick={() =>
                  go(
                    'risks',
                    Object.keys(db.risks).find((id) => db.risks[id] === r),
                  )
                }
              >
                Alihkan tinjauan risiko
              </button>
            </div>
          ))}
          {tasks.map((t) => {
            const project = db.projects.find((p) => p.id === t.projectId)
            const locked = project && !['Aktif', 'Perencanaan'].includes(project.status)
            return (
              <div key={t.id} className="cm-inset">
                <b>{t.title}</b>
                <p className="muted small">
                  {t.assignee === user.id
                    ? 'Pelaksana'
                    : t.reviewer === user.id
                      ? 'Peninjau'
                      : 'Peninjau pengganti'}{' '}
                  · {project?.name} · {project?.status}
                </p>
                {locked ? (
                  <>
                    <p className="small">
                      Pulihkan atau aktifkan kembali proyek sebelum mengubah penugasan.
                    </p>
                    <button className="btn" onClick={() => go('projects')}>
                      Kelola proyek {project.status.toLocaleLowerCase('id')}
                    </button>
                  </>
                ) : (
                  <button className="btn" onClick={() => open('task', t.id)}>
                    Buka tugas
                  </button>
                )}
              </div>
            )
          })}
        </>
      ) : (
        <p>
          {user.name} tidak lagi dapat mengakses ruang kerja ini. Pengajuan yang masih menunggu akan
          ditutup. Riwayat pekerjaan dan hasil yang sudah disetujui tetap tersimpan. Anda dapat
          mengundang kembali anggota dengan email yang sama.
          {closed.length > 0 && (
            <span className="cm-warning">
              {' '}
              Anda akan mengelola {closed.map((p) => p.name).join(', ')}. Pengelola saat penutupan tetap
              tercatat.
            </span>
          )}
        </p>
      )}
    </Sheet>
  )
}

export function MemberEditor({
  user,
  close,
  onAdded,
}: {
  user?: User
  close: () => void
  onAdded?: (id: string, existing: boolean) => void
}) {
  const { db, me, save, spaces } = useApp()
  const pending = usePending()
  const saving = useSaving()
  const account = useServiceAccount()
  const chooseAccount = !user && !!onAdded && !!account?.multiWorkspace
  const [mode, setMode] = useState<'transfer' | 'remove'>()
  const [error, setError] = useState<{ field: string; message: string }>()
  const draft = useDraft('member.' + (user?.id ?? 'new'), editable(user, db.defaultDailyHours, db.type))
  const { value, base, change } = draft
  const { day, daily } = value
  const existingAccount = chooseAccount && value.existing
  const duplicate =
    !user && shared
      ? db.users.find((item) => item.email.toLowerCase() === value.email.trim().toLowerCase())
      : undefined
  const hours = Number(value.exceptionHours)
  const custom = daily.length === 7
  const latest = editable(user, db.defaultDailyHours, db.type)
  const lockRole = user && responsibilities(db, user.id).lockRole
  const finish = () => draft.finish(close)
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
      else {
        const input = form.querySelector<HTMLInputElement>('[name="' + field + '"]')
        const details = input?.closest('details')
        if (details) details.open = true
        input?.focus()
      }
    }
    const email = value.email.trim().toLowerCase()
    const name = existingAccount ? email.split('@')[0].slice(0, 60) : value.name.trim()
    const capacity = custom ? totalHours(daily) : Number(value.capacity)
    if (!existingAccount && !name) return reject('name', 'Masukkan nama anggota.')
    if (
      !user &&
      (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !form.querySelector<HTMLInputElement>('[name=email]')?.validity.valid)
    )
      return reject('email', 'Masukkan alamat email yang lengkap.')
    const invalidDay = daily.findIndex((h) => !h || !validHours(Number(h), true))
    if (custom && invalidDay >= 0)
      return reject('hours' + invalidDay, 'Isi 0 sampai 24 jam dengan maksimal satu angka desimal.')
    if (!validHours(capacity))
      return reject('capacity', 'Isi 0,1 sampai 168 jam per minggu dengan maksimal satu angka desimal.')
    if (day && day < today()) return reject('day', 'Pilih hari ini atau tanggal berikutnya.')
    if (day && !validHours(hours, true))
      return reject('exceptionHours', 'Isi 0 sampai 24 jam dengan maksimal satu angka desimal.')
    const skills = skillsList(value.skills)
    if (skills.length > 12 || skills.some((s) => s.length > 40))
      return reject('skills', 'Isi hingga 12 keterampilan, masing-masing maksimal 40 karakter.')
    const values = {
      role: value.role,
      capacity,
      ...setException(value, day, hours),
      dailyHours: custom ? daily.map(Number) : undefined,
      division: value.division.trim() || undefined,
      skills: skills.length ? skills : undefined,
    }
    let member: User
    if (user) {
      const { result, conflicts } = mergeMember(
        {
          ...user,
          name: base.name,
          role: base.role,
          unavailable: base.unavailable,
          hoursByDate: base.hoursByDate,
          capacity: Number(base.capacity),
          dailyHours: base.daily.length ? base.daily.map(Number) : undefined,
          division: base.division || undefined,
          skills: base.skills ? skillsList(base.skills) : undefined,
        },
        { ...values, name },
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
      if (value.role === 'Owner') return reject('conflict', 'Pilih Anggota atau Pengelola proyek.')
      if (db.users.some((item) => item.email.toLowerCase() === email))
        return reject('email', 'Email ini sudah terdaftar di ruang kerja ini.')
      const existing = [
        ...(db.formerUsers ?? []),
        ...(shared ? [] : readData().spaces)
          .filter((space) => spaces.some((s) => s.id === space.id))
          .flatMap((space) => space.users),
      ].find((item) => item.email.toLowerCase() === email)
      if (existing && !existingAccount && existing.name.toLowerCase() !== name.toLowerCase())
        return reject(
          'name',
          'Email ini digunakan oleh ' + existing.name + '. Periksa kembali nama atau emailnya.',
        )
      member = { id: existing?.id ?? uid(), name: existing?.name ?? name, email, ...values }
    }
    const changes: string[] = []
    const template =
      custom && value.template && String(db.defaultDailyHours) !== String(member.dailyHours)
    if (template) changes.push('pola jam kerja anggota baru')
    if (user) {
      if (member.name !== user.name) changes.push('nama dari ' + user.name + ' menjadi ' + member.name)
      if (member.division !== user.division) changes.push('divisi')
      if (String(member.skills) !== String(user.skills)) changes.push('keterampilan')
      if (String(member.dailyHours) !== String(user.dailyHours)) changes.push('jam kerja harian')
      if (member.role !== user.role) changes.push('peran menjadi ' + roleLabel(member.role))
      if (member.capacity !== user.capacity)
        changes.push('kapasitas menjadi ' + formatHours(member.capacity) + ' jam per minggu')
      if (
        (user.unavailable ?? []).join() !== (member.unavailable ?? []).join() ||
        JSON.stringify(user.hoursByDate ?? {}) !== JSON.stringify(member.hoursByDate ?? {})
      )
        changes.push('jadwal ketersediaan')
      if (!changes.length) return finish()
    }
    const text = user
      ? 'memperbarui ' + member.name + ' (' + changes.join(', ') + ')'
      : 'menambahkan ' + member.name + ' sebagai ' + roleLabel(member.role)
    if (
      save(
        (d) => {
          if (template) d.defaultDailyHours = [...member.dailyHours!]
          if (user) {
            d.users = d.users.map((u) => (u.id === user.id ? member : u))
            if (user.role === 'Project Manager' && member.role === 'Member')
              reassignClosedProjects(d, user.id)
          } else {
            d.users.push(member)
            if (d.formerUsers) d.formerUsers = d.formerUsers.filter((u) => u.id !== member.id)
          }
        },
        { kind: 'Tim', text },
        user
          ? 'Perubahan anggota disimpan.'
          : shared
            ? 'Data anggota disimpan. Lanjutkan dengan mengirim undangan.'
            : member.name + ' bergabung di ruang kerja.',
      )
    )
      afterSave(() =>
        draft.finish(() => {
          if (!user && onAdded) onAdded(member.id, existingAccount)
          else close()
        }),
      )
  }
  const changedInOtherTab =
    user &&
    (user.role !== base.role ||
      latest.name !== base.name ||
      latest.division !== base.division ||
      latest.skills !== base.skills ||
      JSON.stringify(latest.hoursByDate) !== JSON.stringify(base.hoursByDate) ||
      String(latest.daily) !== String(base.daily) ||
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
      title={user ? 'Atur anggota' : shared ? 'Tambah anggota' : localMemberLabel}
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            Tutup
          </button>
          <button className="btn primary" form="cm-manage-member" disabled={saving} type="submit">
            <Check size={18} />
            {user ? 'Simpan perubahan' : shared ? 'Lanjut ke undangan' : localMemberLabel}
          </button>
        </>
      }
    >
      <form
        id="cm-manage-member"
        inert={saving}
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
              <p className="muted small">{accountLabel(user)}</p>
            </div>
          </div>
        ) : chooseAccount ? (
          <fieldset className="cm-roles cm-join-options">
            <legend>Siapa yang akan bergabung?</legend>
            <label className="cm-role">
              <input
                type="radio"
                name="join-method"
                checked={existingAccount}
                onChange={() => change({ existing: true })}
              />
              <UserRoundCheck aria-hidden="true" />
              <span>
                <strong>Undang pengguna TeamOur</strong>
                <span className="small muted">
                  Gunakan email akun mereka. Ruang kerja sebelumnya tetap tersedia.
                </span>
              </span>
            </label>
            <label className="cm-role">
              <input
                type="radio"
                name="join-method"
                checked={!existingAccount}
                onChange={() => change({ existing: false })}
              />
              <UserPlus aria-hidden="true" />
              <span>
                <strong>Daftarkan anggota baru</strong>
                <span className="small muted">
                  Isi nama dan email. Anggota membuat kata sandi sendiri melalui undangan.
                </span>
              </span>
            </label>
          </fieldset>
        ) : (
          <p className="cm-inset small">
            {shared
              ? 'Setelah menyimpan, kirim undangan pribadi kepada anggota.'
              : 'Profil hanya tersedia di akun ini melalui Akun saya. Tidak ada undangan email.'}
          </p>
        )}
        {!existingAccount && (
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
        )}
        {!user && (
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
        )}
        {duplicate && onAdded && (
          <div className="cm-inset small" role="status">
            {pending.includes(duplicate.id) ? (
              <>
                <p>Undangan untuk email ini sudah disiapkan.</p>
                <button
                  className="text-link"
                  type="button"
                  onClick={() => draft.finish(() => onAdded(duplicate.id, existingAccount))}
                >
                  Kelola undangan
                </button>
              </>
            ) : (
              'Pengguna ini sudah menjadi anggota ruang kerja.'
            )}
          </div>
        )}
        <details className="cm-add-extras" open={!chooseAccount}>
          <summary>Divisi dan keterampilan</summary>
          <label className="field">
            Divisi (opsional)
            <input
              name="division"
              value={value.division}
              maxLength={60}
              placeholder={db.type === 'Organisasi' ? 'Contoh Acara' : 'Contoh Operasional'}
              onChange={(e) => change({ division: e.target.value })}
            />
          </label>
          <label className="field">
            Keterampilan (opsional)
            <input
              name="skills"
              value={value.skills}
              maxLength={504}
              placeholder="Contoh desain, koordinasi, keuangan"
              onChange={(e) => change({ skills: e.target.value })}
              {...props('skills')}
            />
            <span className="small muted">Pisahkan dengan koma.</span>
            {message('skills')}
          </label>
        </details>
        {changedInOtherTab && (
          <div className="cm-inset small" role="status">
            <b>Data berubah di tab lain</b>
            <p>
              Terbaru · {user.name} · {roleLabel(user.role)} · {formatHours(user.capacity)} jam per
              minggu · {user.unavailable?.length ?? 0} hari tidak tersedia
            </p>
            {(['name', 'division', 'skills', 'capacity', 'role', 'daily'] as const).map((k, i) =>
              latest[k].toString() !== base[k].toString() ? (
                <p key={k}>
                  {['Nama', 'Divisi', 'Keterampilan', 'Kapasitas', 'Peran', 'Jam harian'][i]} · awal{' '}
                  {String(base[k]) || 'kosong'} · draf {String(value[k]) || 'kosong'} · terbaru{' '}
                  {String(latest[k]) || 'kosong'}
                </p>
              ) : null,
            )}
            {[
              ...new Set([
                ...base.unavailable,
                ...latest.unavailable,
                ...Object.keys(base.hoursByDate),
                ...Object.keys(latest.hoursByDate),
              ]),
            ].map((date) => {
              const at = (schedule: Pick<typeof base, 'hoursByDate' | 'unavailable'>) =>
                schedule.unavailable.includes(date) ? 0 : schedule.hoursByDate[date]
              const before = at(base),
                fresh = at(latest),
                local = at(setException(value, day, hours))
              if (before === fresh) return null
              const label = (n?: number) =>
                n === undefined ? 'Pola biasa' : n ? formatHours(n) + ' jam' : 'Libur'
              const choose = (n?: number) =>
                draft.resolve(setException(base, date, fresh), {
                  ...setException(value, date, n),
                  ...(day === date ? { day: '', exceptionHours: '' } : {}),
                })
              return (
                <div key={date} className="stack">
                  <p>
                    {dateLabel(date)} · Awal {label(before)} · Draf {label(local)} · Terbaru{' '}
                    {label(fresh)}
                  </p>
                  {local !== fresh && local !== before && (
                    <div className="cm-dates">
                      <button type="button" className="btn" onClick={() => choose(local)}>
                        Pakai draf {label(local)}
                      </button>
                      <button type="button" className="btn" onClick={() => choose(fresh)}>
                        Pakai terbaru {label(fresh)}
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
            <p>Muat data terbaru mengganti kolom yang bentrok dan mempertahankan perubahan lain.</p>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const { result } = mergeMember(
                  { ...user, unavailable: base.unavailable, hoursByDate: base.hoursByDate },
                  { ...user, ...setException(value, day, hours) },
                  user,
                )
                const scheduleChanged =
                  latest.capacity !== base.capacity || latest.daily.join() !== base.daily.join()
                draft.rebase({
                  unavailable: result.unavailable ?? [],
                  hoursByDate: result.hoursByDate ?? {},
                  day: '',
                  exceptionHours: '',
                  ...(scheduleChanged ? { capacity: latest.capacity, daily: latest.daily } : {}),
                })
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
                  <strong>{roleLabel(role)}</strong>
                  <span className="muted small">
                    {role === 'Member'
                      ? 'Membuat proyek sendiri, mengerjakan tugas dan mengirim bukti.'
                      : 'Membagi tugas dan meninjau bukti di proyeknya.'}
                  </span>
                </span>
              </label>
            ))}
            {lockRole && (
              <p className="muted small">
                Alihkan proyek, peninjauan tugas dan janji risiko terlebih dulu.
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
            min="0.1"
            max="168"
            step="0.1"
            inputMode="decimal"
            readOnly={custom}
            value={custom ? totalHours(daily) : value.capacity}
            onChange={(e) => change({ capacity: e.target.value })}
            {...props('capacity')}
          />
          {message('capacity')}
        </label>
        <label className="row cm-option">
          <input
            type="checkbox"
            checked={custom}
            onChange={(e) => {
              if (e.target.checked)
                change({
                  daily: spreadHours(
                    validHours(Number(value.capacity)) ? Number(value.capacity) : 20,
                  ).map(String),
                })
              else change({ capacity: String(totalHours(daily)), daily: [], template: false })
            }}
          />
          Atur jam kerja tiap hari
        </label>
        {custom && (
          <>
            <div className="cm-dates">
              <button
                type="button"
                className="btn"
                onClick={() => change({ daily: [0, 8, 8, 8, 8, 8, 0].map(String) })}
              >
                Senin - Jumat · 40 jam
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => change({ daily: [4, 0, 0, 0, 0, 0, 4].map(String) })}
              >
                Akhir pekan · 8 jam
              </button>
              {db.defaultDailyHours && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => change({ daily: db.defaultDailyHours!.map(String) })}
                >
                  Pola tim
                </button>
              )}
            </div>
            <fieldset className="cm-day-grid">
              <legend>Jam kerja per hari</legend>
              <p className="small muted">Isi 0 pada hari libur. Total jam mingguan dihitung otomatis.</p>
              {[1, 2, 3, 4, 5, 6, 0].map((index) => (
                <label key={index} className="field">
                  {days[index]}
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="24"
                    step="0.1"
                    name={'hours' + index}
                    value={daily[index]}
                    onChange={(e) =>
                      change({ daily: daily.map((h, i) => (i === index ? e.target.value : h)) })
                    }
                    {...props('hours' + index)}
                  />
                  {message('hours' + index)}
                </label>
              ))}
            </fieldset>
            <label className="row cm-option">
              <input
                type="checkbox"
                checked={!!value.template}
                onChange={(e) => change({ template: e.target.checked })}
              />
              Gunakan pola ini untuk anggota baru
            </label>
            <p className="small muted">
              Hari libur dan jam khusus tetap pribadi. Jadwal anggota lain tidak berubah.
            </p>
          </>
        )}
        <div className="cm-availability">
          <label className="field">
            Hari libur atau jam khusus (opsional)
            <input
              type="date"
              name="day"
              value={day}
              min={today()}
              onChange={(e) =>
                change({
                  day: e.target.value,
                  exceptionHours: String(value.hoursByDate[e.target.value] ?? ''),
                })
              }
              {...props('day')}
            />
            {message('day')}
          </label>
          {day && (
            <label className="field">
              Jam tersedia pada tanggal ini
              <input
                type="number"
                inputMode="decimal"
                name="exceptionHours"
                min="0"
                max="24"
                step="0.1"
                placeholder="0 untuk libur"
                value={value.exceptionHours}
                onChange={(e) => change({ exceptionHours: e.target.value })}
                {...props('exceptionHours')}
              />
              {message('exceptionHours')}
            </label>
          )}
          <button
            className="btn"
            type="button"
            disabled={!day || day < today() || !validHours(hours, true)}
            onClick={() => {
              change({ ...setException(value, day, hours), day: '', exceptionHours: '' })
            }}
          >
            <CalendarMinus size={18} />
            Tambahkan hari
          </button>
        </div>
        <p className="small muted">
          {custom
            ? 'Jam khusus menggantikan pola kerja harian.'
            : 'Kapasitas dibagi rata selama tujuh hari. Tambahkan tanggal untuk menyesuaikan jamnya.'}
          {day && ' Kosongkan jam untuk libur penuh. Tanggal ikut disimpan.'}
        </p>
        {Object.keys(value.hoursByDate).length > 0 && (
          <div className="cm-dates">
            {Object.entries(value.hoursByDate)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([date, h]) => (
                <button
                  key={date}
                  type="button"
                  className="btn"
                  aria-label={'Hapus jam khusus ' + dateLabel(date) + ' · ' + formatHours(h) + ' jam'}
                  onClick={() =>
                    change({
                      ...setException(value, date),
                      ...(day === date ? { day: '', exceptionHours: '' } : {}),
                    })
                  }
                >
                  {dateLabel(date)} · {formatHours(h)} jam <X size={16} />
                </button>
              ))}
          </div>
        )}
        {value.unavailable.length > 0 && (
          <div className="cm-dates">
            {value.unavailable.map((item) => (
              <button
                className="btn"
                key={item}
                type="button"
                aria-label={'Hapus tanggal ' + dateLabel(item)}
                onClick={() =>
                  change({
                    ...setException(value, item),
                    ...(day === item ? { day: '', exceptionHours: '' } : {}),
                  })
                }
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
