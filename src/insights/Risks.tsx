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
import { dateLabel, today, type Project, type RiskCategory, type RiskState, type Task } from '../model'
import { Avatar, Badge, Empty, PageHeader, ProjectPicker, Sheet } from '../ui'
import { dueLabel, risksFor, type Risk } from './engine'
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
  const { tasks, canManage, db, go, open } = useApp()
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
  const scheduled = risk.status === 'Diabaikan'
  const related = Object.entries(db.risks).filter(
    ([id, episode]) => id !== risk.id && (episode.triggerId ?? id) === (risk.triggerId ?? risk.id),
  )
  const source = tasks.find((t) => t.id === risk.source)
  const linked = risk.related.flatMap((id) => tasks.filter((t) => t.id === id))
  const members = db.users.filter(
    (u) => linked.some((t) => t.assignee === u.id) || u.id === source?.assignee,
  )
  const plan = tasks.find((t) => t.id === risk.taskId)
  function closeForm() {
    setScheduling(false)
    setError(false)
  }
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
        {risk.active && <span className="small muted">Pemicu masih aktif</span>}
      </div>
      {risk.reviewOn && scheduled && (
        <p>
          Ditinjau {dateLabel(risk.reviewOn)} oleh{' '}
          {db.users.find((u) => u.id === risk.userId)?.name ?? 'pengelola'}
        </p>
      )}
      <section className="ins-cause">
        <h3>{risk.active ? 'Kenapa muncul' : 'Penyebab awal'}</h3>
        <p>{risk.cause}</p>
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
          </li>
          {risk.history?.map((item, i) => (
            <li key={i}>
              <time className="small muted">{new Date(item.at).toLocaleString('id-ID')}</time>
              <p>
                <strong>
                  {item.userId
                    ? (db.users.find((u) => u.id === item.userId)?.name ?? 'Anggota sebelumnya')
                    : 'Sistem'}
                </strong>{' '}
                {item.text}
              </p>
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
      {canManage && risk.active && (
        <div className="ins-decide">
          {scheduled ? (
            <button
              className="btn"
              onClick={() => decide({ action: 'reopen' }, 'Risiko ditinjau sekarang')}
            >
              <History /> Tinjau sekarang
            </button>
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
              <button className="btn ghost" onClick={() => setScheduling(true)}>
                Jadwalkan tinjauan
              </button>
              <p className="small muted">Risiko selesai otomatis saat pemicunya teratasi.</p>
            </>
          )}
        </div>
      )}
      {scheduling && (
        <Sheet
          title="Jadwalkan tinjauan"
          onClose={closeForm}
          footer={
            <>
              <button className="btn" onClick={closeForm}>
                Batal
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
                review.clear()
                closeForm()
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

function Impact({ result }: { result: ReturnType<typeof simulate> }) {
  const {
    candidate,
    duplicate,
    owner,
    before,
    after,
    oldProgress,
    newProgress,
    margin,
    downstream,
    freed,
    problem,
  } = result
  return (
    <div className="ins-next small" aria-live="polite">
      <span className="muted">
        {duplicate ? 'Tugas sudah tersedia' : 'Tindak lanjut baru (+1 tugas)'}
      </span>
      <strong>{candidate.title}</strong>
      {problem ? (
        <p className="error">{problem}</p>
      ) : (
        <>
          <span>
            {owner?.name} · {candidate.hours} jam · {dateLabel(candidate.due)}
          </span>
          <span>
            {margin > 0
              ? margin + ' hari sebelum tenggat'
              : margin === 0
                ? 'Bertepatan dengan tenggat'
                : 'Terlambat ' + -margin + ' hari'}
          </span>
          {before && after && (
            <span>
              Beban 7 hari · {before.hours} ke {after.hours} dari {after.capacity} jam
            </span>
          )}
          <span>
            Progres proyek · {oldProgress}% ke {newProgress}%
          </span>
          {downstream > 0 && (
            <span>
              {freed.length} dari {downstream} tugas lanjutan siap dimulai jika sumber terverifikasi.
            </span>
          )}
          {margin <= 0 && <p className="error">Tenggat sumber perlu disepakati ulang.</p>}
          {after?.overload && <p className="error">Kapasitas {owner?.name} terlampaui.</p>}
          {duplicate && <p>Tautkan tugas yang ada, atau ubah judul untuk tindakan berbeda.</p>}
        </>
      )}
    </div>
  )
}

function Recovery({ project, risk, task }: { project: Project; risk: Risk; task: Task }) {
  const { db, go } = useApp()
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const alterations = useDraft<{ values: Record<number, FollowUp> }>('recovery.' + risk.id, () => ({
    values: {},
  }))
  const [acknowledged, setAcknowledged] = useState(false)
  const [optionIndex, setOptionIndex] = useState(0)
  const decide = useDecision(risk)
  const options = suggestions(risk, task)
  const getInput = (index: number) =>
    alterations.draft.values[index] ?? followUp(project, options[index], task, index)
  const editing = editingIndex === null ? null : { index: editingIndex, input: getInput(editingIndex) }
  const people = db.users.filter((u) => project.members.includes(u.id))
  const back = () => go('risks', risk.id)
  const preview = editing && simulate(db, project, task, editing.input)
  function approve(index: number, input: FollowUp) {
    const sim = simulate(db, project, task, input)
    if (sim.problem || (sim.warning && (!editing || !acknowledged))) {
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
          input,
          edited: !!alterations.draft.values[index],
          link: sim.duplicate?.id,
          acknowledged,
        },
        sim.duplicate ? 'Tindakan ditautkan' : 'Tugas tindak lanjut dibuat',
      )
    ) {
      alterations.clear()
      back()
    }
  }
  function edit(value: Partial<FollowUp>) {
    setAcknowledged(false)
    if (editing)
      alterations.patch({
        values: { ...alterations.draft.values, [editing.index]: { ...editing.input, ...value } },
      })
  }
  return (
    <div className="page ins-page">
      <PageHeader
        title="Saran pemulihan"
        action={
          <button className="btn" onClick={back}>
            <ArrowLeft />
            Kembali ke risiko
          </button>
        }
      />
      <section className="card ins-facts">
        <div className="stack">
          <h2>{task.title}</h2>
          <p className="muted">
            Tenggat {dueLabel(task)} · {dateLabel(task.due)}
          </p>
        </div>
        <details className="ins-history-list">
          <summary>
            <Lightbulb /> Dasar simulasi
          </summary>
          <p>{risk.cause}</p>
          <p className="small muted">
            Estimasi dapat diubah. Beban dihitung dari sisa jam lintas proyek untuk 7 hari ke depan.
            Pekerjaan penerus hanya terbuka setelah seluruh prasyarat diterima.
          </p>
        </details>
      </section>
      <div className="ins-heading ins-comparison-heading">
        <h2>Bandingkan dampak</h2>
        <span className="small muted">Rencana disimpan setelah Anda menyetujui opsi.</span>
      </div>
      <div className="ins-option-tabs" role="group" aria-label="Bandingkan pilihan pemulihan">
        {options.map((option, i) => (
          <button aria-pressed={i === optionIndex} key={option.title} onClick={() => setOptionIndex(i)}>
            Opsi {i + 1}
          </button>
        ))}
      </div>
      <section className="ins-options">
        {options.map((option, i) => {
          const input = getInput(i)
          const sim = simulate(db, project, task, input)
          const rejected = risk.rejected?.includes(option.title)
          return (
            <article key={option.title} className="card ins-option" data-visible={optionIndex === i}>
              <h3>
                <span>{i + 1}</span>
                {option.title}
                {alterations.draft.values[i] ? ' (draf)' : ''}
              </h3>
              <div>
                <p>{option.why}</p>
                <details className="ins-history-list">
                  <summary>Langkah dan konsekuensi</summary>
                  <p>{option.needs}</p>
                  <p className="small muted">{option.tradeoff}</p>
                </details>
              </div>
              <Impact result={sim} />
              {rejected ? (
                <div className="ins-rejected">
                  <Badge tone="neutral">
                    <Ban /> Opsi ditolak
                  </Badge>
                  <button
                    className="btn"
                    onClick={() =>
                      decide({ action: 'restore', option: option.title }, 'Opsi dipulihkan')
                    }
                  >
                    Pulihkan opsi
                  </button>
                </div>
              ) : (
                <div className="ins-choice">
                  <button className="btn primary" onClick={() => approve(i, input)}>
                    {sim.warning || sim.problem
                      ? 'Periksa opsi '
                      : sim.duplicate
                        ? 'Tautkan opsi '
                        : 'Setujui opsi '}
                    {i + 1}
                  </button>
                  <button
                    className="btn"
                    aria-label={'Ubah opsi ' + (i + 1)}
                    onClick={() => {
                      setEditingIndex(i)
                      setAcknowledged(false)
                    }}
                  >
                    Ubah dulu
                  </button>
                  <button
                    className="btn ghost"
                    aria-label={'Tolak opsi ' + (i + 1)}
                    onClick={() => decide({ action: 'reject', option: option.title }, 'Opsi ditolak')}
                  >
                    Tolak
                  </button>
                </div>
              )}
            </article>
          )
        })}
      </section>
      {editing && (
        <Sheet
          title="Ubah tugas tindak lanjut"
          onClose={() => {
            setAcknowledged(false)
            setEditingIndex(null)
          }}
          footer={
            <>
              <button className="btn" onClick={() => setEditingIndex(null)}>
                Batal
              </button>
              <button className="btn primary" form="ins-edit">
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
                onChange={(e) => edit({ title: e.target.value })}
              />
            </label>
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
            {preview && <Impact result={preview} />}
            {preview?.warning && (
              <label className="row">
                <input
                  type="checkbox"
                  required
                  checked={acknowledged}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                />
                Saya sudah meninjau dampak beban dan tenggat bersama tim.
              </label>
            )}
          </form>
        </Sheet>
      )}
    </div>
  )
}

export function Risks() {
  const { project, db, tasks, canManage, param, go } = useApp()
  const [severity, setSeverity] = useState('')
  const [status, setStatus] = useState('')
  const [category, setCategory] = useState('')
  const [pinned, setPinned] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filterCount = [severity, status, category].filter(Boolean).length
  const all = project ? risksFor(db, project) : []
  const selected = all.find((r) => r.id === param.replace(/^plan_/, ''))
  const source = tasks.find((t) => t.id === selected?.source)
  if (
    project &&
    canManage &&
    param.startsWith('plan_') &&
    selected?.active &&
    selected.status !== 'Diabaikan' &&
    source &&
    !tasks.some((t) => t.id === selected.taskId)
  ) {
    return <Recovery key={selected.id} project={project} risk={selected} task={source} />
  }
  const filtered = all.filter(
    (r) =>
      (!severity || severity === r.severity) &&
      (!status || status === r.status) &&
      (!category || category === r.category),
  )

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
      <div id="risk-filters" className={'ins-filter' + (filtersOpen ? ' expanded' : '')}>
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
            {filtered.map((risk) => {
              const Icon = categoryIcon[risk.category]
              return (
                <button
                  className="ins-risk-row"
                  onClick={() => go('risks', risk.id)}
                  key={risk.id}
                  aria-pressed={risk.id === current.id}
                >
                  <span className="ins-heading small">
                    <span className="row muted">
                      <Icon />
                      {risk.category}
                    </span>
                    <Severity risk={risk} />
                  </span>
                  <strong>{risk.title}</strong>
                  <span className="ins-heading small muted">
                    {statusLabel(risk.status)}
                    <ChevronRight />
                  </span>
                </button>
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
