import { useEffect, useRef, useState } from 'react'
import { useApp } from '../app'
import {
  formatHours,
  type Space,
  dateLabel,
  canManageProject,
  today,
  uid,
  type TeamRequest,
} from '../model'
import { afterSave } from '../shared'
import { useSaving } from '../access/SharedAccess'
import { displayName as identify } from '../labels'
import { useDraft } from './useDraft'
import { useView } from './useView'
import { actionDue, remaining, available } from '../insights/engine'
import {
  daysOf,
  lastLeaveDay,
  overlapDays,
  requestDue,
  leaveConflicts,
  type Leave,
  handoverTasks,
  handoverRisks,
  impacted,
  leavePreview,
  leaveReplacements,
  delegatedLeave,
  requestChange,
  signature,
} from './requests'

function name(db: Space, id: string) {
  const people = [...db.users, ...(db.formerUsers ?? [])]
  const person = people.find((u) => u.id === id)
  return person ? identify(person, people) : 'Mantan anggota'
}
function summary(db: Space, r: TeamRequest) {
  return r.type === 'Serah terima'
    ? (db.projects.find((p) => p.id === r.projectId)?.name ?? 'Serah terima') +
        ' · ' +
        name(db, r.from) +
        ' ke ' +
        name(db, r.to)
    : name(db, r.by) + ' · ' + (r.hours ? formatHours(r.hours) + ' jam per hari' : 'Cuti')
}
const weekdays = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
function jump(id: string) {
  const target = document.getElementById('cm-request-' + id)
  if (!target) return
  const parent = target.closest('details')
  if (parent) parent.open = true
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'start' })
}

export function TeamRequests() {
  const { db, me, save, projects, param, go } = useApp()
  const saving = useSaving()
  const [start, setStart] = useState(today())
  const [end, setEnd] = useState(today())
  const [hours, setHours] = useState('0')
  const [policy, setPolicy] = useState('work')
  const [selectedDays, setSelectedDays] = useState([1, 2, 3, 4, 5])
  const endLimit = lastLeaveDay(start)
  const validDates = start && end && start <= end && end <= endLimit
  const proposed: Leave = { id: '', by: me.id, type: 'Cuti', start, end, hours: Number(hours) }
  const span = validDates ? daysOf({ ...proposed, hours: 0 }) : []
  const exclusions = span.filter((day) =>
    policy === 'work'
      ? !available(me, day, day)
      : policy === 'pick' && !selectedDays.includes(new Date(day).getUTCDay()),
  )
  if (exclusions.length) proposed.excludedDates = exclusions
  const count = span.length - exclusions.length
  const changedDaysOff = span.filter(
    (day) => !exclusions.includes(day) && !available(me, day, day) && proposed.hours > 0,
  )

  const owned = projects.filter(
    (p) => ['Aktif', 'Perencanaan'].includes(p.status) && (p.manager === me.id || me.role === 'Owner'),
  )
  const returnTo = param.startsWith('handover-') ? param.slice('handover-'.length) : ''
  const canResume = !db.archived && owned.some((p) => p.id === returnTo)
  const [handover, rememberHandover] = useView('handover', { projectId: '', day: '' })
  const [projectId, pick] = useState(returnTo)
  const [to, select] = useState('')
  const [day, choose] = useState(
    returnTo && handover.projectId === returnTo && handover.day >= today() ? handover.day : today(),
  )
  const project = owned.find((p) => p.id === projectId) ?? owned[0]
  const recipients = project
    ? db.users.filter(
        (u) =>
          !u.pending &&
          project.members.includes(u.id) &&
          u.id !== project.manager &&
          canManageProject(u, project),
      )
    : []
  const list = (db.requests ?? []).filter((r) =>
    r.type === 'Cuti'
      ? me.role === 'Owner' || r.by === me.id
      : projects.some((p) => p.id === r.projectId),
  )
  const active = list.filter((r) => !r.result)
  const id = param.startsWith('req-') ? param.slice(4) : ''
  const selected = list.find((r) => r.id === id)
  const needs = active.filter((r) => requestDue(r, me))
  const scheduled = active.filter((r) => r.type === 'Serah terima' && r.start > today())
  const pending = active.filter((r) => !requestDue(r, me) && r.by === me.id)
  const others = active.filter((r) => r.by !== me.id && !requestDue(r, me))
  const [query, find] = useState('')
  const [status, filter] = useState('')
  const [from, setFrom] = useState('')
  const [until, setUntil] = useState('')
  const [opened, toggle] = useState(id)
  const [filtered, filters] = useState(false)
  const hasFilter = !!(status || query || from || until)
  const matches = (r: TeamRequest) =>
    (!status ||
      status ===
        (r.result ?? (r.type === 'Serah terima' && r.start > today() ? 'Terjadwal' : 'Menunggu'))) &&
    (!from || (r.type === 'Cuti' ? r.end : r.start) >= from) &&
    (!until || r.start <= until) &&
    [summary(db, r), name(db, r.by), r.reason, r.decidedBy && name(db, r.decidedBy), r.type]
      .join(' ')
      .toLocaleLowerCase('id')
      .includes(query.trim().toLocaleLowerCase('id'))
  const ordered = [
    ...(selected ? [selected] : []),
    ...[...needs, ...pending, ...others].filter((r) => r.id !== id),
  ].filter(matches)
  const history = list
    .filter((r) => r.result && r.id !== id && matches(r))
    .sort((a, b) => b.decidedAt! - a.decidedAt!)
  const [limit, more] = useState(5)
  function resetFilters() {
    find('')
    filter('')
    setFrom('')
    setUntil('')
    more(5)
  }
  const [form, show] = useState<TeamRequest['type']>()
  const [feedback, notify] = useState('')
  const root = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (!returnTo) return
    if (!canResume) {
      if (root.current) root.current.open = true
      show(undefined)
      return
    }
    pick(returnTo)
    show('Serah terima')
    if (root.current) root.current.open = true
    const frame = requestAnimationFrame(() => {
      root.current?.querySelector<HTMLSelectElement>('form select')?.focus({ preventScroll: true })
      root.current?.scrollIntoView({ block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [returnTo, canResume])
  const overlap = active.find(
    (r) => r.type === 'Cuti' && r.by === me.id && count > 0 && overlapDays(r, proposed),
  )
  const duplicate = active.find((r) => r.type === 'Serah terima' && r.projectId === project?.id)
  useEffect(() => {
    if (id || needs.length) {
      if (root.current) root.current.open = true
      if (id) {
        toggle(id)
        resetFilters()
        const frame = requestAnimationFrame(() => jump(id))
        return () => cancelAnimationFrame(frame)
      }
    }
  }, [id, needs.length])
  const card = (r: TeamRequest) => (
    <div key={r.id} id={'cm-request-' + r.id} tabIndex={-1} className="cm-inset cm-request">
      <button
        className="cm-between cm-request-button"
        aria-expanded={opened === r.id}
        onClick={() => toggle(opened === r.id ? '' : r.id)}
      >
        <span>
          <strong>{summary(db, r)}</strong>
          <span className="small muted">
            {dateLabel(r.start)}
            {r.type === 'Cuti' && r.start !== r.end && ' sampai ' + dateLabel(r.end)}
          </span>
        </span>
        <span className="small">
          {r.result ??
            (r.type === 'Serah terima' && r.start > today()
              ? 'Terjadwal'
              : requestDue(r, me)
                ? 'Tinjau'
                : 'Menunggu')}
        </span>
      </button>
      {opened === r.id && <RequestCard r={r} send={send} />}
    </div>
  )
  const prior = (r: TeamRequest) => (
    <div className="cm-dates">
      <span>Masih ada pengajuan yang sama.</span>
      <button
        type="button"
        className="btn"
        onClick={() => {
          resetFilters()
          toggle(r.id)
          requestAnimationFrame(() => jump(r.id))
        }}
      >
        Buka pengajuan
      </button>
    </div>
  )
  function send(r: TeamRequest, saved?: () => void, acknowledgedRisks = '[]') {
    const handover = r.type === 'Serah terima'
    const description = handover
      ? 'serah terima dari ' + name(db, r.from) + ' ke ' + name(db, r.to)
      : 'jadwal ' + name(db, r.by)
    const text =
      (r.result === 'Ditarik'
        ? 'menarik pengajuan '
        : r.result
          ? r.result === 'Disetujui'
            ? 'menyetujui '
            : 'menolak '
          : 'mengajukan ') +
      description +
      ' mulai ' +
      dateLabel(r.start)
    if (
      save(
        (d) => {
          requestChange(d, me, r)
          if (
            r.type === 'Cuti' &&
            r.result === 'Disetujui' &&
            JSON.stringify(leaveConflicts(d, r)) !== acknowledgedRisks
          )
            throw Error('Beban kerja berubah. Periksa kembali jadwal sebelum menyetujui.')
        },
        {
          text,
          kind: handover ? 'Proyek' : 'Tim',
          projectId: handover ? r.projectId : undefined,
          target: 'workspace/req-' + r.id,
          requestId: r.id,
          mentions: handover ? [r.from, r.to] : [r.by],
          changes: r.result ? [text] : undefined,
        },
        'Pengajuan dicatat.',
      )
    )
      afterSave(() => {
        saved?.()
        notify(text)
        show(undefined)
      })
  }
  return (
    <details className="card cm-requests" ref={root}>
      <summary>
        Jadwal pribadi{me.role !== 'Member' || owned.length ? ' dan serah terima' : ''}
        {needs.length > 0 && ' · ' + needs.length + ' perlu ditinjau'}
        {scheduled.length > 0 && ' · ' + scheduled.length + ' terjadwal'}
        {pending.length > 0 && ' · ' + pending.length + ' pengajuan saya'}
      </summary>
      <div className="stack">
        {returnTo && !canResume && (
          <p role="status">Serah terima tidak tersedia. Periksa status proyek dan hak kelola Anda.</p>
        )}
        {id && !selected && <p role="status">Pengajuan ini tidak tersedia untuk akun Anda.</p>}
        {feedback && <p role="status">Berhasil {feedback}.</p>}
        {!db.archived && (
          <div className="cm-dates">
            {me.role !== 'Owner' ? (
              <button
                className="btn"
                aria-expanded={form === 'Cuti'}
                onClick={() => show(form === 'Cuti' ? undefined : 'Cuti')}
              >
                Ajukan cuti atau jam khusus
              </button>
            ) : (
              <button className="btn" onClick={() => go('workspace', me.id)}>
                Atur jam saya
              </button>
            )}
            {project && (
              <button
                className="btn"
                aria-expanded={form === 'Serah terima'}
                onClick={() => show(form === 'Serah terima' ? undefined : 'Serah terima')}
              >
                Serah terima koordinator
              </button>
            )}
          </div>
        )}
        {!db.archived && form === 'Cuti' && me.role !== 'Owner' && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              if (count && !overlap) send({ ...proposed, id: uid() })
            }}
          >
            <h3>Ajukan cuti atau jam khusus</h3>
            <div className="cm-project-filter">
              <label className="field">
                Dari
                <input
                  type="date"
                  min={today()}
                  required
                  value={start}
                  onChange={(e) => {
                    setStart(e.target.value)
                    if (e.target.value > end) setEnd(e.target.value)
                  }}
                />
              </label>
              <label className="field">
                Sampai
                <input
                  type="date"
                  min={start}
                  max={endLimit}
                  aria-invalid={!!start && !!end && (end > endLimit || end < start)}
                  aria-describedby={start ? 'cm-leave-limit' : undefined}
                  required
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
                {start && (
                  <span id="cm-leave-limit" className="small muted">
                    Maksimal 366 hari, sampai {dateLabel(endLimit)}.
                  </span>
                )}
                {end > endLimit && start && (
                  <span className="error small" role="alert">
                    Tanggal akhir melewati batas 366 hari.
                  </span>
                )}
                {end && end < start && (
                  <span className="error small" role="alert">
                    Tanggal akhir lebih awal dari tanggal mulai.
                  </span>
                )}
              </label>
              <label className="field">
                Jam tersedia per hari
                <input
                  type="number"
                  required
                  step="0.1"
                  min="0"
                  max="24"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                />
              </label>
            </div>
            <p className="small muted">Isi 0 untuk cuti. Kapasitas berubah setelah disetujui pemilik.</p>
            <label className="field">
              Terapkan pada
              <select value={policy} onChange={(e) => setPolicy(e.target.value)}>
                <option value="work">Hari kerja sesuai jadwal</option>
                <option value="all">Semua tanggal</option>
                <option value="pick">Pilih hari</option>
              </select>
            </label>
            {policy === 'pick' && (
              <fieldset className="cm-week-picks">
                <legend>Hari yang diajukan</legend>
                {[1, 2, 3, 4, 5, 6, 0].map((i) => (
                  <label key={i}>
                    <input
                      type="checkbox"
                      checked={selectedDays.includes(i)}
                      onChange={(e) =>
                        setSelectedDays(
                          e.target.checked ? [...selectedDays, i] : selectedDays.filter((x) => x !== i),
                        )
                      }
                    />
                    {weekdays[i]}
                  </label>
                ))}
              </fieldset>
            )}
            {validDates && (
              <p role="status" className="small">
                {count
                  ? count + ' hari · ' + formatHours(count * proposed.hours) + ' jam diajukan'
                  : 'Tidak ada hari yang sesuai. Pilih hari atau rentang lain.'}
                {changedDaysOff.length > 0 &&
                  ' · Termasuk ' +
                    changedDaysOff.length +
                    ' hari libur (' +
                    changedDaysOff
                      .slice(0, 3)
                      .map((d) => dateLabel(d))
                      .join(', ') +
                    (changedDaysOff.length > 3 ? ', dll.' : '') +
                    ')'}
              </p>
            )}
            {overlap && prior(overlap)}
            <button className="btn primary" disabled={saving || !!overlap || !count}>
              Ajukan jadwal
            </button>
          </form>
        )}
        {!db.archived && form === 'Serah terima' && project && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              send({
                id: uid(),
                by: me.id,
                type: 'Serah terima',
                projectId: project.id,
                from: project.manager,
                to,
                start: day,
                work: signature(db, project.id, project.manager),
              })
            }}
          >
            <h3>Serah terima koordinator</h3>
            <div className="cm-project-filter">
              <label className="field">
                Proyek
                <select
                  value={project.id}
                  onChange={(e) => {
                    pick(e.target.value)
                    select('')
                  }}
                >
                  {owned.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Koordinator baru
                <select required value={to} onChange={(e) => select(e.target.value)}>
                  <option value="">Pilih pengelola aktif</option>
                  {recipients.map((u) => (
                    <option key={u.id} value={u.id}>
                      {identify(u, db.users)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Tanggal efektif
                <input
                  type="date"
                  required
                  min={today()}
                  value={day}
                  onChange={(e) => choose(e.target.value)}
                />
              </label>
            </div>
            <p className="small muted">
              Pengganti {name(db, project.manager)} meninjau pembagian pekerjaan dan janji risiko sebelum
              menyetujui.
            </p>
            {handoverTasks(db, project.id, project.manager).map((t) => (
              <p key={t.id}>
                {t.title} · {t.status} · {dateLabel(actionDue(t))}
              </p>
            ))}
            {handoverRisks(db, project.id, project.manager).map(([key, r]) => (
              <p key={key}>
                Risiko · {r.title} · {dateLabel(r.scheduledFor!)}
              </p>
            ))}
            {duplicate && prior(duplicate)}
            {!recipients.length ? (
              <div className="cm-dates">
                <p>
                  Proyek ini belum memiliki pengelola aktif lain.{' '}
                  {me.role === 'Owner'
                    ? 'Tambahkan pengelola atau ubah peran anggota.'
                    : 'Minta pemilik menambahkan pengelola.'}
                </p>
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    rememberHandover({ projectId: project.id, day })
                    go('members', project.id + '?from=handover')
                  }}
                >
                  Lihat anggota proyek
                </button>
              </div>
            ) : (
              !to && <p className="small muted">Pilih koordinator baru untuk melanjutkan.</p>
            )}
            <button
              className="btn primary"
              disabled={saving || !recipients.some((u) => u.id === to) || !!duplicate}
            >
              Ajukan serah terima
            </button>
          </form>
        )}
        {list.length > 0 && (
          <button className="btn" aria-expanded={filtered} onClick={() => filters(!filtered)}>
            {hasFilter ? 'Filter pengajuan aktif' : 'Cari dan filter pengajuan'}
          </button>
        )}
        {filtered && (
          <>
            <div className="cm-project-filter">
              <label className="field">
                Cari pengajuan
                <input
                  type="search"
                  placeholder="Nama, proyek, atau alasan"
                  value={query}
                  onChange={(e) => {
                    find(e.target.value)
                    more(5)
                  }}
                />
              </label>
              <label className="field">
                Status
                <select
                  value={status}
                  onChange={(e) => {
                    filter(e.target.value)
                    more(5)
                  }}
                >
                  <option value="">Semua status</option>
                  {['Terjadwal', 'Menunggu', 'Disetujui', 'Ditolak', 'Ditarik'].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                Mulai
                <input type="date" value={from} max={until} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label className="field">
                Hingga
                <input type="date" value={until} min={from} onChange={(e) => setUntil(e.target.value)} />
              </label>
            </div>
          </>
        )}
        {hasFilter && (
          <div className="cm-between">
            <p role="status">{ordered.length + history.length} hasil</p>
            <button className="btn" onClick={resetFilters}>
              Hapus filter pengajuan
            </button>
          </div>
        )}
        {ordered.map(card)}
        {history.length > 0 && (
          <details className="cm-rights" key={String(hasFilter)} open={hasFilter || undefined}>
            <summary>Riwayat keputusan ({history.length})</summary>
            <div className="stack">
              {history.slice(0, limit).map(card)}
              {limit < history.length && (
                <button className="btn" onClick={() => more(limit + 5)}>
                  Tampilkan {Math.min(5, history.length - limit)} lagi
                </button>
              )}
            </div>
          </details>
        )}
        {!list.length && !form && <p className="small muted">Belum ada pengajuan.</p>}
      </div>
    </details>
  )
}

function RequestCard({
  r,
  send,
}: {
  r: TeamRequest
  send: (r: TeamRequest, saved?: () => void, acknowledgedRisks?: string) => void
}) {
  const { db, me, open } = useApp()
  const saving = useSaving()
  const hand = r.type === 'Serah terima'
  const from = hand ? r.from : r.by
  const person = db.users.find((u) => u.id === from)
  const pending = !db.archived && !r.result
  const accept = pending && requestDue(r, me)
  const reject = pending && (accept || me.role === 'Owner' || (hand && me.id === r.to))
  const withdraw = pending && r.by === me.id
  const draft = useDraft('decision.' + r.id, {
    reason: '',
    assignments: [] as NonNullable<TeamRequest['assignments']>,
    retainRiskIds: [] as string[],
    confirm: '' as '' | 'Ditolak' | 'Ditarik',
  })
  const { reason, assignments, retainRiskIds, confirm } = draft.value
  const choose = (value: typeof confirm = '') => draft.change({ confirm: value })
  const set = (value: typeof assignments) => draft.change({ assignments: value })
  const retain = (value: string[]) => draft.change({ retainRiskIds: value })
  const [acknowledged, acknowledge] = useState('')
  const [confirmed, confirmChanges] = useState('')
  const tasks = pending ? impacted(db, r) : []
  const risks = hand && pending ? handoverRisks(db, r.projectId, r.from) : []
  const dates =
    !hand && person && pending
      ? leavePreview(person, r).filter((d) => d.skip && d.skip !== 'Tidak diajukan')
      : []
  const replacements = !hand && person && pending ? leaveReplacements(db, person, r) : []
  const replacementKey = JSON.stringify(replacements.map(({ day, old }) => [day, old.id]))
  const confirmedReplacement = replacements.length > 0 && replacementKey === confirmed
  const replaced = (db.requests ?? []).filter(
    (item) =>
      item.by === r.by &&
      item.type === 'Cuti' &&
      Array.isArray(r.replaces) &&
      r.replaces.includes(item.id),
  )
  const decide = (result: NonNullable<TeamRequest['result']>): TeamRequest => ({
    ...r,
    result,
    decidedAt: Date.now(),
    decidedBy: me.id,
    ...(result === 'Disetujui'
      ? {
          ...(assignments.length ? { assignments } : {}),
          ...(confirmedReplacement
            ? { replaces: [...new Set(replacements.map(({ old }) => old.id))] }
            : {}),
          ...(hand && retainRiskIds.length ? { retainRiskIds } : {}),
        }
      : reason.trim()
        ? { reason: reason.trim() }
        : {}),
  })
  let problem = ''
  let conflicts: ReturnType<typeof leaveConflicts> = []
  if (accept) {
    try {
      const preview = structuredClone({
        users: db.users,
        requests: db.requests,
        projects: db.projects,
        risks: db.risks,
      })
      const next = { ...db, ...preview }
      const decision = decide('Disetujui')
      requestChange(next, me, decision)
      if (decision.type === 'Cuti') conflicts = leaveConflicts(next, decision)
    } catch (error) {
      problem = error instanceof Error ? error.message : 'Periksa pembagian tugas.'
    }
  }
  const riskKey = JSON.stringify(conflicts)
  const needsAck = conflicts.length > 0 && acknowledged !== riskKey
  return (
    <section className="stack cm-decision">
      <div>
        <p className="small muted">
          {r.result ??
            (hand && r.start > today()
              ? 'Persetujuan dibuka ' + dateLabel(r.start)
              : 'Menunggu persetujuan')}
          {r.decidedBy && ' · ' + name(db, r.decidedBy)}
          {r.decidedAt &&
            ' · ' +
              new Date(r.decidedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
        </p>
      </div>
      {r.reason && <p>{r.reason}</p>}
      {pending && draft.note}
      {!hand && !!r.excludedDates?.length && (
        <details>
          <summary>
            {daysOf(r).length - r.excludedDates.length} hari diajukan · {r.excludedDates.length} tidak
            dipilih
          </summary>
          <p className="small">
            Tanggal yang tidak diajukan · {r.excludedDates.map((day) => dateLabel(day)).join(', ')}
          </p>
        </details>
      )}
      {replaced.length > 0 && (
        <details>
          <summary>Keputusan jadwal yang digantikan ({replaced.length})</summary>
          {replaced.map(
            (old) =>
              old.type === 'Cuti' && (
                <p key={old.id}>
                  {dateLabel(old.start)} sampai {dateLabel(old.end)} · {formatHours(old.hours)} jam per
                  hari · {name(db, old.decidedBy!)}
                </p>
              ),
          )}
        </details>
      )}
      {replacements.length > 0 && (
        <div className="cm-warning">
          <details open={replacements.length <= 3}>
            <summary>{replacements.length} hari menggantikan jadwal yang disetujui</summary>
            {replacements.map(({ day, current, old }) => (
              <p key={day}>
                {dateLabel(day)} · {formatHours(current)} menjadi{' '}
                {formatHours(r.type === 'Cuti' ? r.hours : 0)} jam. Sebelumnya disetujui{' '}
                {name(db, old.decidedBy!)}.
              </p>
            ))}
          </details>
          {accept && (
            <label className="row cm-option">
              <input
                type="checkbox"
                checked={confirmedReplacement}
                onChange={(e) => confirmChanges(e.target.checked ? replacementKey : '')}
              />
              Ganti jadwal lama untuk tanggal di atas
            </label>
          )}
        </div>
      )}
      {!!r.skippedDates?.length && (
        <details>
          <summary>{r.skippedDates.length} tanggal dilewati</summary>
          {r.skippedDates.map((d) => dateLabel(d)).join(', ')}
        </details>
      )}
      {!!r.assignments?.length && (
        <details>
          <summary>{r.assignments.length} tugas dengan pengaturan khusus</summary>
          {r.assignments.map((a) => (
            <p key={a.taskId}>
              {db.tasks.find((t) => t.id === a.taskId)?.title ?? 'Tugas terdahulu'}
              {a.assignee && ' · Pelaksana ' + name(db, a.assignee)}
              {a.reviewer && ' · Peninjau ' + name(db, a.reviewer)}
            </p>
          ))}
        </details>
      )}
      {dates.length > 0 && (
        <details open={dates.length <= 3}>
          <summary>{dates.length} tanggal akan dilewati</summary>
          {dates.map((d) => (
            <p key={d.day}>
              {dateLabel(d.day)} · {d.skip}
              {d.skip === 'Jadwal berubah' &&
                ' dari ' + formatHours(d.before!) + ' ke ' + formatHours(d.current) + ' jam'}
            </p>
          ))}
        </details>
      )}
      {pending && (
        <div className="stack">
          <p className="small muted">
            {tasks.length} tugas terkait · {tasks.filter((t) => t.status === 'Ditinjau').length} bukti
            menunggu{hand && ' · ' + risks.length + ' janji risiko'}
          </p>
          {!!tasks.length && accept && (
            <p className="small">
              {hand
                ? 'Sesuaikan penerima untuk tiap tugas.'
                : 'Ganti penanggung jawab jika diperlukan. Penggantian berlaku sampai tugas selesai.'}
            </p>
          )}
          {tasks.map((t) => {
            const p = db.projects.find((p) => p.id === t.projectId)!
            const edit = assignments.find((a) => a.taskId === t.id)
            return (
              <div key={t.id} className="cm-impact">
                <button type="button" className="btn ghost" onClick={() => open('task', t.id)}>
                  {t.title} · {t.status} · {formatHours(remaining(t))} jam · {dateLabel(actionDue(t))}
                </button>
                {(['assignee', 'reviewer'] as const).map((field) => {
                  if (t[field] !== from) return null
                  const label = field === 'reviewer' ? 'Peninjau' : 'Pelaksana'
                  const initial = hand ? r.to : from
                  if (!accept)
                    return (
                      <span key={field}>
                        {label} · {name(db, initial)}
                      </span>
                    )
                  return (
                    <label className="field" key={field}>
                      {label}
                      <select
                        value={edit?.[field] ?? initial}
                        onChange={(e) => {
                          const changed = { ...edit, taskId: t.id, [field]: e.target.value }
                          const others = assignments.filter((a) => a.taskId !== t.id)
                          set([...others, changed])
                        }}
                      >
                        {db.users
                          .filter(
                            (u) =>
                              !u.pending &&
                              p.members.includes(u.id) &&
                              (field === 'assignee' || canManageProject(u, p)),
                          )
                          .map((u) => (
                            <option key={u.id} value={u.id}>
                              {identify(u, db.users)}
                              {u.id === from ? ' (tetap)' : ''}
                            </option>
                          ))}
                      </select>
                    </label>
                  )
                })}
                {t.delegation && t.delegation.until >= today() && (
                  <p>
                    Delegasi kepada {name(db, t.delegation.to)} sampai {dateLabel(t.delegation.until)}
                  </p>
                )}
                {accept && person && delegatedLeave(t, r, person) && (
                  <label className="row cm-option">
                    <input
                      type="checkbox"
                      checked={edit?.reviewer === t.reviewer}
                      onChange={(e) => {
                        const other = assignments.filter((a) => a.taskId !== t.id)
                        set(
                          e.target.checked ? [...other, { taskId: t.id, reviewer: t.reviewer }] : other,
                        )
                      }}
                    />
                    Kembalikan tinjauan kepada {name(db, t.reviewer)} saat cuti disetujui
                  </label>
                )}
              </div>
            )
          })}
          {hand &&
            risks.map(([key, risk]) => (
              <div className="cm-impact" key={key}>
                <p>
                  {risk.title} · {dateLabel(risk.scheduledFor!)} ·{' '}
                  {name(db, retainRiskIds.includes(key) ? from : r.to)}
                </p>
                {accept && (
                  <label className="row cm-option">
                    <input
                      type="checkbox"
                      checked={retainRiskIds.includes(key)}
                      onChange={(e) =>
                        retain(
                          e.target.checked
                            ? [...retainRiskIds, key]
                            : retainRiskIds.filter((k) => k !== key),
                        )
                      }
                    />
                    Tetap ditinjau {name(db, from)}
                  </label>
                )}
              </div>
            ))}
        </div>
      )}
      {!!conflicts.length && !confirm && (
        <div className="cm-warning stack">
          <strong>Periksa kembali jadwal sebelum menyetujui cuti</strong>
          <ul>
            {conflicts.map((c) => (
              <li key={c.taskId}>
                {c.title} ·{' '}
                {c.unestimated
                  ? 'Jam revisi belum diperkirakan'
                  : c.review
                    ? 'Tidak ada waktu untuk meninjau'
                    : 'Kurang ' + formatHours(c.shortfall) + ' jam dalam rentang tugas'}
              </li>
            ))}
          </ul>
          <p>Pilih pengganti di atas atau buka tugas untuk menyesuaikan tenggat.</p>
          <label className="row cm-option">
            <input
              type="checkbox"
              checked={!needsAck}
              onChange={(e) => acknowledge(e.target.checked ? riskKey : '')}
            />
            Saya akan menindaklanjuti kekurangan waktu ini.
          </label>
        </div>
      )}
      {problem && !confirm && (
        <p role="status" className="error">
          {problem}
        </p>
      )}
      {pending && confirm ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            send(decide(confirm), draft.clear)
          }}
        >
          <label className="field">
            {confirm === 'Ditolak' ? 'Alasan penolakan' : 'Alasan penarikan (opsional)'}
            <textarea
              required={confirm === 'Ditolak'}
              value={reason}
              maxLength={400}
              onChange={(e) => draft.change({ reason: e.target.value })}
            />
          </label>
          <div className="cm-dates">
            <button
              className="btn danger"
              disabled={saving || (confirm === 'Ditolak' && !reason.trim())}
            >
              {confirm === 'Ditolak' ? 'Tolak pengajuan' : 'Tarik pengajuan'}
            </button>
            <button type="button" className="btn" onClick={() => choose(undefined)}>
              Kembali
            </button>
          </div>
        </form>
      ) : (
        (accept || reject || withdraw) && (
          <div className="cm-dates">
            {accept && (
              <button
                className="btn primary"
                disabled={saving || !!problem || needsAck}
                onClick={() =>
                  send(
                    {
                      ...decide('Disetujui'),
                      ...(conflicts.length
                        ? {
                            reason:
                              'Pemilik akan menindaklanjuti kekurangan waktu pada ' +
                              conflicts.length +
                              ' tugas.',
                          }
                        : {}),
                    },
                    draft.clear,
                    riskKey,
                  )
                }
              >
                Setujui {hand ? 'serah terima' : 'jadwal'}
              </button>
            )}
            {reject && (
              <button className="btn" disabled={saving} onClick={() => choose('Ditolak')}>
                Tolak
              </button>
            )}
            {withdraw && (
              <button className="btn" disabled={saving} onClick={() => choose('Ditarik')}>
                Tarik pengajuan
              </button>
            )}
          </div>
        )
      )}
    </section>
  )
}
