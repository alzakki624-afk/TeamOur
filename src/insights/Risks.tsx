import { afterSave } from '../shared'
import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  FileWarning,
  GitFork,
  History,
  Lightbulb,
  SlidersHorizontal,
  ListChecks,
  ShieldAlert,
  TriangleAlert,
  UserRoundSearch,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import { useDraft } from '../work/Draft'
import { useApp } from '../app'
import {
  canManageProject,
  effectiveReviewer,
  dateLabel,
  formatHours,
  today,
  type Project,
  type RiskCategory,
  type RiskState,
  type Task,
} from '../model'
import { Avatar, Badge, Empty, PageHeader, ProjectPicker, Sheet } from '../ui'
import { riskMatches, projectMargin } from './riskSummary'
import { actionDue, durationLabel, dueLabel, latestEvidence, risksFor, type Risk } from './engine'
import { applyDecision, decisionEvent, followUp, suggestions, simulate, type FollowUp } from './recovery'

const categoryIcon: Record<RiskCategory, LucideIcon> = {
  Ketergantungan: GitFork,
  Tenggat: Clock3,
  'Beban kerja': UsersRound,
  Aktivitas: History,
  Bukti: FileWarning,
  Penugasan: UserRoundSearch,
  Hambatan: Ban,
}
const statusLabel = (status: RiskState['status']) => (status === 'Diabaikan' ? 'Tinjau ulang' : status)
const stages: RiskState['status'][] = ['Terbuka', 'Dikonfirmasi', 'Tindakan direncanakan', 'Selesai']

function useDecision(risk: Risk) {
  const { me, save } = useApp()
  return (decision: Parameters<typeof decisionEvent>[1], message: string) =>
    save((draft) => applyDecision(draft, me, risk, decision), decisionEvent(risk, decision), message)
}

function Severity({ risk }: { risk: Risk }) {
  const high = risk.severity === 'Kritis' || risk.severity === 'Tinggi'
  return (
    <Badge tone={high ? 'red' : risk.severity === 'Sedang' ? 'amber' : 'blue'}>
      {high ? <TriangleAlert /> : <CircleAlert />}
      {risk.severity}
    </Badge>
  )
}

function RiskDetail({ risk, pin }: { risk: Risk; pin: () => void }) {
  const { tasks, canManage, db, go, open, project, me } = useApp()
  const [recipient, transfer] = useState('')
  const [scheduling, setScheduling] = useState(false)
  const review = useDraft('risk-review.' + risk.id, () => ({ reviewOn: today(1), reason: '' }))
  const { reviewOn, reason } = review.draft
  const [error, setError] = useState(false)
  const saveDecision = useDecision(risk)
  const decide = (...args: Parameters<typeof saveDecision>) => {
    pin()
    return saveDecision(...args)
  }
  const Category = categoryIcon[risk.category]
  const writable =
    canManage &&
    canManageProject(me, project) &&
    !db.archived &&
    project &&
    ['Aktif', 'Perencanaan'].includes(project.status)
  const names = new Map([...db.users, ...(db.formerUsers ?? [])].map((u) => [u.id, u.name]))
  const scheduled = risk.status === 'Diabaikan'
  const related = Object.entries(db.risks).filter(
    ([id, episode]) => id !== risk.id && (episode.triggerId ?? id) === (risk.triggerId ?? risk.id),
  )
  const source = tasks.find((t) => t.id === risk.source)
  const fullCause = risk.active ? risk.cause : (risk.initialCause ?? risk.cause)
  const [reasonText, ...extra] = fullCause.split(' Kekurangan waktu pada tugas lanjutan. ')
  const gaps = extra.join(' Kekurangan waktu pada tugas lanjutan. ')
  const linked = risk.related.flatMap((id) => tasks.filter((t) => t.id === id))
  const members = db.users.filter(
    (u) => linked.some((t) => t.assignee === u.id) || u.id === source?.assignee,
  )
  const plan = tasks.find((t) => t.id === risk.taskId)
  const siblings = project
    ? risksFor(db, project).filter((r) => r.active && r.id !== risk.id && r.source === risk.source)
    : []
  const reviewing = risk.category === 'Tenggat' && source?.status === 'Ditinjau'
  const assigned =
    risk.reviewOwnerId ??
    plan?.assignee ??
    (reviewing ? effectiveReviewer(source, latestEvidence(db, source.id)?.id) : source?.assignee)
  const candidates = db.users.filter(
    (u) => !u.pending && u.id !== risk.reviewOwnerId && canManageProject(u, project),
  )
  const next = candidates.find((u) => u.id === recipient)
  const closeForm = review.guard(() => {
    setScheduling(false)
    setError(false)
  })
  return (
    <article className="card stack ins-detail">
      <div className="ins-heading">
        <button className="btn ghost ins-to-list" onClick={() => go('risks')}>
          <ArrowLeft />
          Daftar risiko
        </button>
        <span className="row small muted">
          <Category /> {risk.category}
        </span>
        <Severity risk={risk} />
      </div>
      <div>
        <h2>{risk.title}</h2>
        <p className="small muted ins-time">
          Terdeteksi{' '}
          {new Date(risk.detectedAt).toLocaleString('id-ID', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
        </p>
      </div>
      <div className="ins-heading">
        <Badge tone={risk.cleared ? 'green' : 'blue'}>
          {risk.cleared ? <CircleCheck /> : <Clock3 />}
          {statusLabel(risk.status)}
        </Badge>
        {risk.active && (
          <span className="small muted">
            {risk.category === 'Ketergantungan' && linked.length + ' tugas terdampak · '}
            {risk.reviewOwnerId
              ? 'Peninjau'
              : plan
                ? 'Tindak lanjut'
                : reviewing
                  ? 'Peninjau'
                  : 'Pelaksana'}{' '}
            {names.get(assigned ?? '') ?? 'belum ditentukan'}
          </span>
        )}
      </div>
      {risk.reviewOn && scheduled && (
        <p>
          Ditinjau {dateLabel(risk.reviewOn)} oleh{' '}
          {names.get(risk.reviewOwnerId ?? risk.userId) ?? 'pengelola'}
        </p>
      )}
      {writable &&
        risk.scheduledFor &&
        candidates.length > 0 &&
        (risk.reviewOwnerId === me.id || me.role === 'Owner') && (
          <details className="ins-history-list" key={risk.reviewOwnerId}>
            <summary>Alihkan tinjauan · {dateLabel(risk.scheduledFor)}</summary>
            <div className="stack">
              <label className="field">
                Penanggung jawab baru
                <select value={next?.id ?? ''} onChange={(e) => transfer(e.target.value)}>
                  <option value="">Pilih pengelola</option>
                  {candidates.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="btn"
                disabled={!next}
                onClick={() => {
                  if (
                    next &&
                    decide(
                      { action: 'transfer', to: next.id, name: next.name },
                      'Jadwal dialihkan ke ' + next.name + '.',
                    )
                  )
                    transfer('')
                }}
              >
                Alihkan tanpa mengubah tanggal
              </button>
            </div>
          </details>
        )}
      {risk.active && risk.scheduledFor && risk.scheduledFor <= today() && (
        <div className="stack">
          <p className="error" role="status">
            Tinjauan jatuh tempo {dateLabel(risk.scheduledFor)}.
          </p>
          {writable && risk.reviewOwnerId === me.id && (
            <button
              className="btn"
              onClick={() => decide({ action: 'reviewed' }, 'Tinjauan dicatat. Risiko tetap dipantau.')}
            >
              <Check /> Tandai sudah ditinjau
            </button>
          )}
        </div>
      )}
      <section className="ins-cause">
        <h3>{risk.active ? 'Kenapa muncul' : 'Penyebab awal'}</h3>
        <p>{reasonText}</p>
        {gaps && (
          <details className="ins-history-list">
            <summary>Kekurangan waktu pada tugas lanjutan</summary>
            <p>{gaps}</p>
          </details>
        )}
        {writable && risk.active && (
          <div className="ins-decide">
            {scheduled ? (
              risk.reviewOwnerId === me.id ? (
                <button
                  className="btn"
                  onClick={() => decide({ action: 'reopen' }, 'Risiko ditinjau sekarang')}
                >
                  <History /> Tinjau sekarang
                </button>
              ) : (
                <p className="small muted">Jadwal ini dapat diubah oleh penanggung jawab tinjauan.</p>
              )
            ) : (
              <>
                {!plan && (
                  <button className="btn primary" onClick={() => go('risks', 'plan_' + risk.id)}>
                    Minta saran pemulihan <ArrowRight />
                  </button>
                )}
                {risk.status === 'Terbuka' && (
                  <button
                    className="btn"
                    onClick={() => decide({ action: 'confirm' }, 'Risiko dikonfirmasi')}
                  >
                    <Check /> Konfirmasi risiko
                  </button>
                )}
                {(!risk.scheduledFor || risk.reviewOwnerId === me.id) && (
                  <button className="btn ghost" onClick={() => setScheduling(true)}>
                    Jadwalkan tinjauan
                  </button>
                )}
                <p className="small muted">Risiko selesai otomatis saat pemicunya teratasi.</p>
              </>
            )}
          </div>
        )}
        {risk.initialCause && risk.initialCause !== risk.cause && (
          <p className="small muted">
            <strong>{risk.active ? 'Penyebab awal' : 'Catatan terakhir'}</strong>{' '}
            {risk.active ? risk.initialCause : risk.cause}
          </p>
        )}
        {risk.reason && (
          <p>
            <strong>Catatan keputusan</strong> {risk.reason}
          </p>
        )}
        {risk.cleared && (
          <p className="row small">
            <CircleCheck />
            Pemicu sudah tidak aktif.
          </p>
        )}
        {source && !risk.related.includes(source.id) && (
          <button className="btn" onClick={() => open('task', source.id)}>
            Lihat {source.title} <ChevronRight />
          </button>
        )}
      </section>
      {risk.active && siblings.length > 0 && source && (
        <section className="stack ins-linked">
          <h3>
            {siblings.length + 1} risiko terkait {source.title}
          </h3>
          <p className="small muted">
            Periksa tindakan yang sudah ada sebelum membuat rencana terpisah.
          </p>
          {siblings.map((item) => {
            const action = tasks.find((t) => t.id === item.taskId)
            const owner = names.get(item.reviewOwnerId ?? action?.assignee ?? source.assignee)
            return (
              <button type="button" className="row" key={item.id} onClick={() => go('risks', item.id)}>
                <span>
                  <strong>{item.title}</strong>
                  <br />
                  <small>
                    {statusLabel(item.status)} · {owner}
                    {action && ' · ' + action.title}
                  </small>
                </span>
                <ChevronRight />
              </button>
            )
          })}
        </section>
      )}
      {linked.length > 0 && (
        <section>
          <h3>{risk.category === 'Ketergantungan' ? 'Tugas terdampak' : 'Tugas terkait'}</h3>
          <div className="ins-actions">
            {linked.map((t) => (
              <button key={t.id} className="btn small" onClick={() => open('task', t.id)}>
                {t.title} <ChevronRight />
              </button>
            ))}
          </div>
        </section>
      )}
      {members.length > 0 && (
        <div className="ins-people">
          {members.map((user) => (
            <button key={user.id} className="row small" onClick={() => go('team', user.id)}>
              <Avatar user={user} size={30} />
              {user.name}
            </button>
          ))}
        </div>
      )}
      {plan && (
        <button className="ins-plan row" onClick={() => open('task', plan.id)}>
          <ListChecks />
          <span>
            <small>{risk.decision}</small>
            <strong>{plan.title}</strong>
            {db.users.find((u) => u.id === plan.assignee)?.name} · {plan.status} · {dateLabel(plan.due)}
          </span>
          <ChevronRight />
        </button>
      )}
      <details className="ins-history-list">
        <summary>
          <History /> Riwayat penanganan ({risk.history?.length ?? 0})
        </summary>
        <ol>
          <li>
            <strong>Terdeteksi</strong> · {new Date(risk.detectedAt).toLocaleString('id-ID')}
            {risk.initialCause && <p>{risk.initialCause}</p>}
          </li>
          {risk.history?.map((item, i) => (
            <li key={i}>
              <time className="small muted">{new Date(item.at).toLocaleString('id-ID')}</time>
              <p>
                <strong>
                  {item.userId ? (names.get(item.userId) ?? 'Anggota sebelumnya') : 'Sistem'}
                </strong>{' '}
                {item.text}
              </p>
              {item.taskId && tasks.some((t) => t.id === item.taskId) && (
                <button className="btn" onClick={() => open('task', item.taskId)}>
                  Lihat tindak lanjut <ChevronRight />
                </button>
              )}
            </li>
          ))}
        </ol>
        {related.map(([id, episode]) => (
          <button key={id} className="btn" onClick={() => go('risks', id)}>
            {episode.cleared ? 'Kejadian sebelumnya' : 'Kejadian aktif'} ·{' '}
            {new Date(episode.detectedAt ?? episode.at).toLocaleString('id-ID')}
          </button>
        ))}
      </details>
      {scheduling && (
        <Sheet
          title="Jadwalkan tinjauan"
          onClose={closeForm}
          footer={
            <>
              <button className="btn" onClick={closeForm}>
                Tutup editor
              </button>
              <button className="btn primary" form="ins-reason">
                Jadwalkan tinjauan
              </button>
            </>
          }
        >
          <h3>{risk.title}</h3>
          <p>Risiko tetap aktif. Anda bertanggung jawab meninjau ulang risiko ini.</p>
          <form
            id="ins-reason"
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              if (!reason.trim()) return setError(true)
              if (decide({ action: 'dismiss', reason, reviewOn }, 'Tinjauan sudah dijadwalkan')) {
                afterSave(() => {
                  review.clear()
                  closeForm()
                })
              }
            }}
          >
            {review.banner}
            <label className="field">
              Tanggal tinjauan
              <input
                type="date"
                min={today(1)}
                max={today(28)}
                required
                value={reviewOn}
                onChange={(e) => review.patch({ reviewOn: e.target.value })}
              />
            </label>
            <label className="field">
              Alasan menunda keputusan
              <textarea
                value={reason}
                aria-invalid={error}
                maxLength={500}
                rows={4}
                onChange={(event) => {
                  review.patch({ reason: event.target.value })
                  setError(false)
                }}
                placeholder="Contoh, menunggu konfirmasi dari mitra"
              />
              {error && (
                <span role="alert" className="error">
                  Tulis alasan keputusan Anda.
                </span>
              )}
            </label>
          </form>
        </Sheet>
      )}
    </article>
  )
}

function capacityDifference(sim: ReturnType<typeof simulate>) {
  if (!sim.owner?.capacity || !sim.after) return 'Kapasitas belum diatur'
  const delta = sim.after.rawCapacity - sim.after.rawHours
  if (sim.shortfall > 1e-6) return 'Kurang ' + durationLabel(sim.shortfall) + ' sebelum tenggat'
  return (
    (delta < -1e-6 ? 'Kurang ' : 'Sisa ') +
    durationLabel(Math.abs(delta)) +
    (sim.weeks.length > 1 ? ' di pekan terpadat' : '')
  )
}

function finishDate(sim: ReturnType<typeof simulate>) {
  if (!sim.forecast.length || sim.forecast.some((row) => !row.end)) return 'Belum pasti'
  return dateLabel(
    sim.forecast
      .map((r) => r.end!)
      .sort()
      .at(-1)!,
  )
}

function Impact({ result }: { result: ReturnType<typeof simulate> }) {
  const {
    candidate,
    duplicate,
    owner,
    reviewer,
    before,
    after,
    margin,
    downstream,
    freed,
    ready,
    problem,
    oldProgress,
    newProgress,
    weeks,
    unavailable,
  } = result
  if (problem)
    return (
      <div className="ins-next small" aria-live="polite">
        <strong>{candidate.title}</strong>
        <p className="error">{problem}</p>
        {result.decisionDue && result.decisionDue !== candidate.due && (
          <p>
            Tinjauan {dateLabel(result.decisionDue)}
            {margin < 0 && ' · Melewati tenggat sumber ' + -margin + ' hari'}
          </p>
        )}
      </div>
    )
  return (
    <div className="ins-next small" aria-live="polite">
      {before && after && (
        <>
          <div
            className="ins-load"
            data-color={after.overload || result.shortfall > 0 ? 'red' : 'primary'}
          >
            <strong>
              {owner?.name} · {capacityDifference(result)}
            </strong>
            <span>
              {formatHours(after.hours)} dari {formatHours(after.capacity)} jam
            </span>
          </div>
          <span className="muted">
            {weeks.length > 1 ? 'Pekan terpadat' : 'Jadwal'} · {dateLabel(after.start)} -{' '}
            {dateLabel(after.end)}
            <br />
            Sebelumnya {formatHours(before.hours)} jam
          </span>
          {unavailable.length > 0 && (
            <p className="error">
              {owner?.name} tidak tersedia pada hari tugas di pekan{' '}
              {dateLabel(unavailable[0].after.start)}. Ubah penanggung jawab atau jadwal.
            </p>
          )}
          {weeks.length > 1 && (
            <details className="ins-history-list">
              <summary>Beban {weeks.length} pekan</summary>
              {weeks.map((w) => (
                <p key={w.week} data-color={w.after.overload ? 'red' : 'primary'}>
                  {dateLabel(w.after.start)} · {formatHours(w.after.hours)} dari{' '}
                  {formatHours(w.after.capacity)} jam {w.unavailable ? ' · Tidak tersedia' : ''}
                </p>
              ))}
            </details>
          )}
        </>
      )}
      {result.atRisk && (
        <p className="error">
          Tindakan baru ini juga akan memicu risiko tenggat. Periksa jadwal pelaksana.
        </p>
      )}
      <strong>{candidate.title}</strong>
      <span>
        {duplicate ? 'Tautkan · ' + duplicate.status : 'Tugas baru'} · {owner?.name} ·{' '}
        {formatHours(candidate.hours)} jam
      </span>
      <span>
        Tenggat {dateLabel(candidate.due)} ·{' '}
        {result.decisionDue !== candidate.due && 'Tinjauan ' + dateLabel(result.decisionDue) + ' · '}
        Pulih {dateLabel(result.recoveryOn)} ·{' '}
        {margin > 0
          ? margin + ' hari sebelum tenggat'
          : margin === 0
            ? 'Bertepatan dengan tenggat'
            : 'Terlambat ' + -margin + ' hari'}
      </span>
      {margin <= 0 && <p className="error">Tenggat sumber perlu disepakati ulang.</p>}
      {candidate.required ? (
        <span>Bukti wajib · Ditinjau {reviewer?.name ?? 'pengelola'}</span>
      ) : (
        <p className="error">
          Tanpa tinjauan terpisah.{' '}
          {duplicate
            ? 'Bukti tidak wajib pada tugas ini.'
            : 'Untuk mewajibkan bukti, pilih pelaksana selain pengelola.'}
        </p>
      )}
      <span>
        Progres proyek · {oldProgress}% ke {newProgress}%
      </span>
      {result.forecast.length > 0 && (
        <details className="ins-history-list">
          <summary>Perkiraan selesai · {finishDate(result)}</summary>
          <p>
            Hambatan diperkirakan teratasi {dateLabel(result.recoveryOn)}. Perhitungan memakai sisa jam
            dan kalender tiap orang. Penerus mulai paling cepat esok hari setelah prasyarat selesai.
            Tugas siap diurutkan menurut tenggat terdekat, lalu prioritas tertinggi dan ID. Di luar
            jadwal tinjauan tindakan, persetujuan diasumsikan langsung.
          </p>
          {result.forecast.map(({ task, start, end }) => (
            <p key={task.id}>
              <strong>{task.title}</strong> ·{' '}
              {end && start
                ? dateLabel(start) + ' - ' + dateLabel(end)
                : 'Ada hambatan lain atau melebihi 366 hari'}
              {end && end > actionDue(task) && <span className="error"> · melewati tenggat</span>}
            </p>
          ))}
        </details>
      )}
      {downstream > 0 && (
        <span>
          Setelah sumber terverifikasi, {freed.length} dari {downstream} tugas bebas prasyarat.{' '}
          {ready.length} punya slot hari ini.
          {result.forecast
            .filter((row) => row.start && freed.some((t) => t.id === row.task.id))
            .map((row) => row.start!)
            .sort()
            .slice(0, 1)
            .map((start) => (
              <strong key={start}> Mulai paling awal {dateLabel(start)}.</strong>
            ))}
        </span>
      )}
    </div>
  )
}

function Recovery({ project, risk, task: initialTask }: { project: Project; risk: Risk; task: Task }) {
  const { db, go, tasks } = useApp()
  const needsSource = risk.category === 'Beban kerja' && risk.related.length > 1
  const [sourceId, setSourceId] = useState(needsSource ? '' : initialTask.id)
  const sourceMissing = needsSource && !risk.related.includes(sourceId)
  const task = tasks.find((t) => risk.related.includes(t.id) && t.id === sourceId) ?? initialTask
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const alterations = useDraft<{ values: Record<string, FollowUp> }>('recovery.' + risk.id, () => ({
    values: {},
  }))
  const [acknowledged, setAcknowledged] = useState(false)
  const [optionIndex, setOptionIndex] = useState<number | null>(null)
  const decide = useDecision(risk)
  const options = suggestions(risk, task)
  const draftKey = (index: number) =>
    JSON.stringify([task.id, task.updated, task.due, task.blocker, risk.cause, options[index].action])
  const getInput = (index: number) =>
    alterations.draft.values[draftKey(index)] ?? followUp(project, options[index], task, index)
  const editing = editingIndex === null ? null : { index: editingIndex, input: getInput(editingIndex) }
  const people = db.users.filter((u) => !u.pending && project.members.includes(u.id))
  const back = () => go('risks', risk.id)
  const closeEditor = alterations.guard(() => {
    setAcknowledged(false)
    setEditingIndex(null)
  })
  const simulations = options.map((_, i) => simulate(db, project, task, getInput(i)))
  const sharedBase = simulations.every(
    (s) => s.owner?.id === simulations[0].owner?.id && s.before?.start === simulations[0].before?.start,
  )
    ? simulations[0].before
    : undefined
  const first = simulations[0]
  const sameDates =
    simulations.length > 1 &&
    first.candidate.due &&
    simulations.every(
      (s) =>
        s.candidate.due === first.candidate.due &&
        finishDate(s) === finishDate(first) &&
        projectMargin(project.due, s.forecast) === projectMargin(project.due, first.forecast),
    )
  const preview = editing && simulations[editing.index]
  const stale = Object.keys(alterations.draft.values).filter(
    (key) => !options.some((_, i) => draftKey(i) === key),
  )
  function approve(index: number, input: FollowUp) {
    const sim = simulate(db, project, task, input)
    if (sim.problem || ((sim.warning || stale.length) && (!editing || !acknowledged))) {
      if (!editing) {
        setEditingIndex(index)
        setAcknowledged(false)
      }
      return
    }
    if (
      decide(
        {
          action: 'approve',
          option: options[index].title,
          sourceId: task.id,
          input,
          edited: !!alterations.draft.values[draftKey(index)],
          link: sim.duplicate?.id,
          acknowledged,
        },
        sim.duplicate ? 'Tindakan ditautkan' : 'Tugas tindak lanjut dibuat',
      )
    ) {
      afterSave(() => {
        alterations.clear()
        back()
      })
    }
  }
  function edit(value: Partial<FollowUp>) {
    setAcknowledged(false)
    if (editing)
      alterations.patch({
        values: {
          ...alterations.draft.values,
          [draftKey(editing.index)]: { ...editing.input, ...value },
        },
      })
  }
  return (
    <div className="page ins-page">
      <PageHeader
        title="Saran pemulihan"
        action={
          <button className="btn" onClick={alterations.guard(back)}>
            <ArrowLeft />
            Kembali ke risiko
          </button>
        }
      />
      <section className="card ins-facts">
        <div className="stack">
          {risk.category === 'Beban kerja' ? (
            <label className="field">
              Tugas yang akan ditangani
              <select
                value={sourceMissing ? '' : task.id}
                onChange={(e) => {
                  setSourceId(e.target.value)
                  setOptionIndex(null)
                  setAcknowledged(false)
                }}
              >
                {sourceMissing && (
                  <option disabled value="">
                    Pilih tugas yang akan ditangani
                  </option>
                )}
                {risk.related
                  .map((id) => tasks.find((t) => t.id === id))
                  .map(
                    (t) =>
                      t && (
                        <option key={t.id} value={t.id}>
                          {t.title} · {formatHours(t.hours)} jam
                        </option>
                      ),
                  )}
              </select>
            </label>
          ) : (
            <h2>{task.title}</h2>
          )}
          <p className="small muted">
            {sourceMissing
              ? 'Pilih satu tugas untuk membandingkan jadwal dan dampaknya.'
              : 'Tenggat ' + dueLabel(task) + ' · ' + dateLabel(actionDue(task))}
          </p>
        </div>
        <details className="ins-history-list">
          <summary>
            <Lightbulb /> Dasar simulasi
          </summary>
          <p>{risk.cause}</p>
          <p className="small muted">
            Estimasi awal per tindakan adalah contoh yang dapat diubah sesuai kebutuhan tim. Beban
            dihitung dari sisa jam lintas proyek untuk setiap pekan hingga tenggat tindakan. Pekerjaan
            penerus hanya terbuka setelah seluruh prasyarat diterima.
          </p>
        </details>
      </section>
      {!sourceMissing && (
        <>
          {stale.length > 0 && (
            <div className="ins-heading" role="status">
              Ada draf dari kondisi sebelumnya. Tinjau saran baru sebelum menyetujui.
              <details className="ins-history-list">
                <summary>Lihat draf sebelumnya</summary>
                {stale.map((key) => (
                  <p key={key}>
                    {alterations.draft.values[key].title} · {alterations.draft.values[key].description}
                  </p>
                ))}
              </details>
            </div>
          )}
          <section className="card ins-compare">
            <div>
              <h2>Bandingkan dampak</h2>
              <p className="muted small">
                Tenggat proyek {dateLabel(project.due)}. Pilih tindakan untuk melihat rincian.
              </p>
              {sharedBase && (
                <p className="small">
                  Awal · {simulations[0].owner?.name} · {formatHours(sharedBase.hours)} dari{' '}
                  {formatHours(sharedBase.capacity)} jam
                </p>
              )}
            </div>
            {sameDates && (
              <div className="ins-common-dates small" id="shared-dates">
                <strong>Untuk semua opsi</strong>
                <span>
                  Tenggat {dateLabel(first.candidate.due)} · Akhir jalur {finishDate(first)}
                </span>
                <span>{projectMargin(project.due, first.forecast)}</span>
              </div>
            )}
            <div className="ins-scenario-list" role="group" aria-label="Bandingkan pilihan pemulihan">
              {options.map((option, i) => {
                const sim = simulations[i]
                const rejected = risk.rejected?.includes(option.title)
                const selected = optionIndex === i
                return (
                  <div key={option.title} className="ins-scenario" data-selected={selected}>
                    <button
                      className="ins-scenario-info"
                      aria-describedby={sameDates ? 'shared-dates' : undefined}
                      aria-expanded={selected}
                      aria-controls={selected ? 'ins-option-details' : undefined}
                      aria-pressed={selected}
                      onClick={() => setOptionIndex(selected ? null : i)}
                    >
                      <span>
                        <strong>
                          {option.label ?? option.title}
                          {alterations.draft.values[draftKey(i)] ? ' (draf)' : ''}
                        </strong>
                        <small>
                          {!sharedBase && (sim.owner?.name ?? 'Belum ditugaskan') + ' · '}
                          {sim.duplicate ? 'Tautkan' : '+' + durationLabel(sim.candidate.hours)}
                        </small>
                      </span>
                      {!sameDates && (
                        <>
                          <span>
                            <small>Tenggat</small>
                            <strong>
                              {sim.candidate.due ? dateLabel(sim.candidate.due) : 'Belum ada'}
                            </strong>
                          </span>
                          <span>
                            <small>Akhir jalur</small>
                            <strong>{finishDate(sim)}</strong>
                            <small>{projectMargin(project.due, sim.forecast)}</small>
                          </span>
                        </>
                      )}
                      <span>
                        <strong data-color={sim.warning || sim.problem ? 'red' : 'primary'}>
                          {capacityDifference(sim)}
                        </strong>
                        <small
                          className={
                            rejected || sim.warning || sim.problem ? 'ins-attention' : 'ins-tradeoff'
                          }
                        >
                          {rejected
                            ? 'Ditolak'
                            : sim.problem
                              ? 'Perlu diperbaiki'
                              : sim.warning
                                ? 'Periksa jadwal'
                                : option.tradeoff}
                        </small>
                      </span>
                    </button>
                    {rejected ? (
                      <button
                        className="btn"
                        onClick={() =>
                          decide({ action: 'restore', option: option.title }, 'Opsi dipulihkan')
                        }
                      >
                        Pulihkan {option.label ?? option.title}
                      </button>
                    ) : (
                      <button
                        className={selected ? 'btn primary' : 'btn'}
                        onClick={() => {
                          setOptionIndex(i)
                          approve(i, getInput(i))
                        }}
                      >
                        {sim.warning || sim.problem || stale.length
                          ? 'Periksa opsi '
                          : sim.duplicate
                            ? 'Tautkan opsi '
                            : 'Setujui opsi '}
                        {i + 1}
                        <span className="sr-only"> · {option.label ?? option.title}</span>
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
            {optionIndex !== null && (
              <div id="ins-option-details" className="ins-choice-detail">
                <div className="stack">
                  <h3>{options[optionIndex].label ?? options[optionIndex].title}</h3>
                  <p>{options[optionIndex].why}</p>
                  <p className="small muted">
                    {options[optionIndex].needs} {options[optionIndex].tradeoff}
                  </p>
                  {!risk.rejected?.includes(options[optionIndex].title) && (
                    <div className="ins-heading">
                      <button
                        className="btn"
                        onClick={() => {
                          setEditingIndex(optionIndex)
                          setAcknowledged(false)
                        }}
                      >
                        Ubah tindakan
                      </button>
                      <button
                        className="btn ghost"
                        onClick={() =>
                          decide(
                            { action: 'reject', option: options[optionIndex].title },
                            'Opsi ditolak',
                          )
                        }
                      >
                        Tolak tindakan
                      </button>
                    </div>
                  )}
                </div>
                <Impact result={simulations[optionIndex]} />
              </div>
            )}
          </section>
          {editing && (
            <Sheet
              title="Ubah tugas tindak lanjut"
              onClose={closeEditor}
              footer={
                <>
                  <button className="btn" onClick={closeEditor}>
                    Tutup editor
                  </button>
                  <button className="btn primary" form="ins-edit" disabled={!!preview?.problem}>
                    {preview?.duplicate ? 'Tautkan tugas' : 'Setujui dan buat tugas'}
                  </button>
                </>
              }
            >
              <h3>{options[editing.index].title}</h3>
              {alterations.banner}
              <form
                className="stack"
                id="ins-edit"
                onSubmit={(event) => {
                  event.preventDefault()
                  approve(editing.index, editing.input)
                }}
              >
                <label className="field">
                  Judul tugas
                  <input
                    value={editing.input.title}
                    maxLength={100}
                    onChange={(e) => edit({ title: e.target.value, link: undefined })}
                  />
                </label>
                {preview && (preview.matches.length > 0 || editing.input.link) && (
                  <label className="field">
                    Judul serupa
                    <select
                      value={editing.input.link ?? 'choose'}
                      onChange={(e) => edit({ link: e.target.value })}
                    >
                      <option disabled value="choose">
                        Pilih tindakan
                      </option>
                      <option value="">Buat tugas terpisah</option>
                      {preview.matches.map((t) => (
                        <option key={t.id} value={t.id}>
                          Tautkan · {people.find((p) => p.id === t.assignee)?.name} · {t.status} ·{' '}
                          {dateLabel(t.due)} · {t.id.slice(0, 6)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {preview?.duplicate ? (
                  <p>Penanggung jawab, estimasi dan jadwal tetap mengikuti tugas yang ditautkan.</p>
                ) : (
                  <>
                    <label className="field">
                      Deskripsi
                      <textarea
                        rows={3}
                        maxLength={500}
                        value={editing.input.description}
                        onChange={(e) => edit({ description: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      Penanggung jawab
                      <select
                        value={editing.input.assignee}
                        onChange={(e) => edit({ assignee: e.target.value })}
                      >
                        {people.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      Estimasi jam
                      <input
                        type="number"
                        step="0.5"
                        value={editing.input.hours || ''}
                        onChange={(e) => edit({ hours: Number(e.target.value) })}
                      />
                    </label>
                    <label className="field">
                      Tenggat
                      <input
                        type="date"
                        min={preview?.start}
                        max={project.due}
                        value={editing.input.due}
                        onChange={(e) => edit({ due: e.target.value })}
                      />
                    </label>
                  </>
                )}
                <label className="field">
                  Perkiraan tanggal hambatan teratasi
                  <input
                    type="date"
                    min={preview?.start}
                    value={editing.input.recoveryOn ?? preview?.candidate.due ?? ''}
                    onChange={(e) => edit({ recoveryOn: e.target.value || undefined })}
                  />
                  <small className="muted">
                    Asumsi simulasi ini tidak mengubah jadwal tugas sumber.
                  </small>
                </label>
                {preview && <Impact result={preview} />}
                {(preview?.warning || stale.length > 0) && (
                  <label className="row">
                    <input
                      type="checkbox"
                      required
                      checked={acknowledged}
                      onChange={(e) => setAcknowledged(e.target.checked)}
                    />
                    Saya telah meninjau beban, tenggat dan aturan bukti untuk tindakan ini.
                    {stale.length > 0 && ' Saya memilih saran terbaru dan melepaskan draf sebelumnya.'}
                  </label>
                )}
              </form>
            </Sheet>
          )}
        </>
      )}
    </div>
  )
}

export function Risks() {
  const { project, db, tasks, canManage, param, go, me } = useApp()
  const [severity, setSeverity] = useState('')
  const [status, setStatus] = useState('')
  const [category, setCategory] = useState('')
  const [pinned, setPinned] = useState('')
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filterCount = [severity, status, category, search, order].filter(Boolean).length
  const all = project ? risksFor(db, project) : []
  const selected = all.find((r) => r.id === param.replace(/^plan_/, ''))
  if (param && !selected)
    return (
      <div className="page">
        <PageHeader title="Pusat risiko" action={<ProjectPicker />} />
        <Empty
          title="Risiko tidak tersedia"
          description="Periksa proyek pilihan atau buka daftar risiko yang dapat Anda akses."
          action={
            <button className="btn" onClick={() => go('risks')}>
              Daftar risiko
            </button>
          }
        />
      </div>
    )
  const source = tasks.find((t) => t.id === selected?.source)
  if (
    project &&
    canManage &&
    canManageProject(me, project) &&
    !db.archived &&
    ['Aktif', 'Perencanaan'].includes(project.status) &&
    param.startsWith('plan_') &&
    selected?.active &&
    selected.status !== 'Diabaikan' &&
    source &&
    !tasks.some((t) => t.id === selected.taskId)
  ) {
    return <Recovery key={selected.id} project={project} risk={selected} task={source} />
  }
  const matching = riskMatches(db, tasks, all, search)
  const filtered = all.filter(
    (r) =>
      (!search.trim() || matching.has(r.id)) &&
      (!severity || severity === r.severity) &&
      (!status || status === r.status) &&
      (!category || category === r.category),
  )
  if (order === 'review')
    filtered.sort(
      (a, b) =>
        (a.scheduledFor ?? 'z').localeCompare(b.scheduledFor ?? 'z') || b.detectedAt - a.detectedAt,
    )
  if (order === 'recent') filtered.sort((a, b) => b.detectedAt - a.detectedAt)
  const groups = new Map<string, Risk[]>()
  for (const risk of filtered) {
    const key = risk.active && risk.source ? 'task:' + risk.source : risk.id
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(risk)
  }
  const current =
    selected ??
    filtered.find((r) => r.id === pinned) ??
    (pinned ? all.find((r) => r.id === pinned) : undefined) ??
    filtered[0]
  const choose = (change: (s: string) => void, value: string) => {
    setPinned('')
    change(value)
    if (param) go('risks')
  }
  const options: [string, string, (s: string) => void, string[]][] = [
    ['Tingkat', severity, setSeverity, ['Kritis', 'Tinggi', 'Sedang', 'Rendah']],
    ['Status', status, setStatus, [...stages, 'Diabaikan']],
    ['Kategori', category, setCategory, Object.keys(categoryIcon)],
  ]
  return (
    <div className={'page ins-page' + (current && current === selected ? ' ins-selected' : '')}>
      <PageHeader
        title="Pusat risiko"
        action={
          <div
            onChangeCapture={() => {
              setCategory('')
              setSearch('')
              setOrder('')
              setPinned('')
              setStatus('')
              setSeverity('')
              if (param) go('risks')
            }}
          >
            <ProjectPicker />
          </div>
        }
      />
      <button
        className="btn ins-filter-toggle"
        aria-expanded={filtersOpen}
        aria-controls="risk-filters"
        onClick={() => setFiltersOpen(!filtersOpen)}
      >
        <SlidersHorizontal /> Filter risiko {filterCount ? '(' + filterCount + ')' : ''}
      </button>
      {!filtersOpen && filterCount > 0 && (
        <div className="ins-applied small">
          <span>
            {[
              order === 'review' ? 'Tinjauan terdekat' : order === 'recent' ? 'Terbaru' : 'Prioritas',
              severity,
              statusLabel(status as RiskState['status']),
              category,
              search.trim(),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <button
            className="btn ghost"
            onClick={() => {
              choose(setOrder, '')
              setCategory('')
              setSeverity('')
              setStatus('')
              setSearch('')
            }}
          >
            Kembali ke prioritas
          </button>
        </div>
      )}
      <div id="risk-filters" className={'ins-filter' + (filtersOpen ? ' expanded' : '')}>
        <label className="field">
          Cari risiko
          <input
            type="search"
            aria-label="Cari risiko dari judul, kategori, penyebab, tugas atau nama anggota"
            placeholder="Judul, tugas, orang…"
            value={search}
            onChange={(e) => choose(setSearch, e.target.value)}
          />
        </label>
        <label className="field">
          Urutkan
          <select aria-label="Urutkan" value={order} onChange={(e) => choose(setOrder, e.target.value)}>
            <option value="">Prioritas</option>
            <option value="review">Tinjauan terdekat</option>
            <option value="recent">Terbaru</option>
          </select>
        </label>
        {options.map(([name, value, change, items]) => (
          <label className="field" key={name}>
            {name}
            <select value={value} onChange={(e) => choose(change, e.target.value)}>
              <option value="">Semua {name.toLowerCase()}</option>
              {items.map((item) => (
                <option value={item} key={item}>
                  {statusLabel(item as RiskState['status'])}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {!current ? (
        <Empty
          title={all.length ? 'Tidak ada risiko yang cocok' : 'Belum ada risiko'}
          description={
            all.length
              ? 'Coba ubah pilihan filter.'
              : 'Risiko akan muncul saat pekerjaan membutuhkan perhatian.'
          }
          action={
            all.length ? (
              <button
                className="btn"
                onClick={() => {
                  setCategory('')
                  setSearch('')
                  setOrder('')
                  setPinned('')
                  setStatus('')
                  setSeverity('')
                }}
              >
                Hapus filter
              </button>
            ) : (
              <button className="btn" onClick={() => go('projects')}>
                Lihat proyek
              </button>
            )
          }
        />
      ) : (
        <div className="ins-risk-panes">
          <section className="card ins-risk-list">
            <div className="ins-heading">
              <h2>Daftar risiko</h2>
              <Badge>
                <ShieldAlert />
                {filtered.filter((r) => r.active).length} aktif
              </Badge>
            </div>
            {!filtered.includes(current) && (
              <p role="status">Pilihan saat ini berada di luar filter. Rinciannya tetap terbuka.</p>
            )}
            {[...groups].map(([key, list]) => {
              const first = list[0]
              const subject = tasks.find((t) => t.id === first.source)
              const grouped = list.length > 1 && !!subject
              const next =
                list
                  .filter((r) => r.scheduledFor && r.scheduledFor <= today())
                  .sort((a, b) => a.scheduledFor!.localeCompare(b.scheduledFor!))[0] ??
                list.find((r) => r.status === 'Terbuka') ??
                first
              return (
                <div key={key} className="ins-risk-group">
                  {grouped && (
                    <div className="ins-heading">
                      <div>
                        <h3>{subject.title}</h3>
                        <p className="small muted">
                          {list.length} risiko ·{' '}
                          {db.users.find((u) => u.id === subject.assignee)?.name ?? 'Belum ditugaskan'} ·{' '}
                          {dateLabel(actionDue(subject))}
                        </p>
                      </div>
                      <button className="btn ghost" onClick={() => go('risks', next.id)}>
                        Tinjau {next.category.toLocaleLowerCase('id-ID')} <ArrowRight />
                      </button>
                    </div>
                  )}
                  {list.map((risk) => {
                    const Icon = categoryIcon[risk.category]
                    return (
                      <button
                        className="ins-risk-row"
                        aria-pressed={risk.id === current.id}
                        key={risk.id}
                        onClick={() => go('risks', risk.id)}
                      >
                        <span className="ins-heading small">
                          <span className="row">
                            <Icon />
                            {risk.category}
                          </span>
                          <Severity risk={risk} />
                        </span>
                        {matching.has(risk.id) && (
                          <span className="small muted">{matching.get(risk.id)}</span>
                        )}
                        {grouped ? (
                          <span className="sr-only">{risk.title}</span>
                        ) : (
                          <strong>{risk.title}</strong>
                        )}
                        <span className="ins-heading small muted">
                          <span>
                            {statusLabel(risk.status)}
                            {risk.active && risk.scheduledFor
                              ? ' · Tinjau ' + dateLabel(risk.scheduledFor)
                              : grouped
                                ? risk.category === 'Ketergantungan'
                                  ? ' · ' + risk.related.length + ' tugas terdampak'
                                  : risk.category === 'Tenggat'
                                    ? ' · ' + dueLabel(subject)
                                    : risk.category === 'Beban kerja'
                                      ? ' · ' + risk.title
                                      : ''
                                : ' · ' +
                                  new Date(risk.detectedAt).toLocaleString('id-ID', {
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                  })}
                            {risk.id.includes('~') ? ' · Kejadian ' + risk.id.split('~').at(-1) : ''}
                          </span>
                          <ChevronRight />
                        </span>
                      </button>
                    )
                  })}
                </div>
              )
            })}
            <button className="btn" onClick={() => go('intelligence')}>
              <GitFork />
              Lihat analisis
            </button>
          </section>
          <RiskDetail risk={current} key={current.id} pin={() => setPinned(current.id)} />
        </div>
      )}
    </div>
  )
}
