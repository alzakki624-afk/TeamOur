import { useState } from 'react'
import {
  CalendarDays,
  ChevronRight,
  Download,
  Files,
  NotebookPen,
  PackageCheck,
  UsersRound,
  Printer,
  Timer,
} from 'lucide-react'
import { useApp } from '../app'
import { canManageProject, dateLabel, formatHours, today, uid, type Project, type Task } from '../model'
import { completion } from './engine'
import { afterSave } from '../shared'
import { Sheet } from '../ui'
import { useDraft } from '../work/Draft'
import { snapshot, difference, savePlan, repeatProject, portfolioCSV } from './planning'
import { downloadCSV, periodSummary, timestamp } from './reporting'
import { GroupSummary, Handover, Timing } from './Deliverables'
import { Meeting } from './Meeting'
import { planConflicts } from './delivery'

function scope(tasks: { parentId?: string }[]) {
  const children = tasks.filter((task) => task.parentId).length
  return children
    ? tasks.length - children + ' tugas utama dan ' + children + ' subtugas'
    : tasks.length + ' tugas'
}

function achievements(tasks: Task[]) {
  const { verified, total, subtaskTotal, subtaskVerified } = completion(tasks)
  return (
    verified +
    ' dari ' +
    total +
    ' tugas' +
    (subtaskTotal ? ' utama dan ' + subtaskVerified + ' dari ' + subtaskTotal + ' subtugas' : '') +
    ' terverifikasi'
  )
}

export function PlanPanel({
  project,
  period,
  range,
  view,
  onCSV,
  onPrint,
}: {
  project: Project
  period: number
  range: string
  view: string
  onCSV?: () => void
  onPrint: () => void
}) {
  const { db, projects, me, go, save, canManage, tasks, events, param } = useApp()
  const [tab, setTab] = useState(
    param === 'review' ? 'Evaluasi proyek' : param === 'plan' ? 'Versi rencana' : '',
  )
  const [reason, setReason] = useState('')
  const [name, setName] = useState('')
  const [start, setStart] = useState(today())
  const [members, setMembers] = useState<string[]>([])
  const [version, setVersion] = useState('')
  const reviewStamp = project.review?.at
  const latest = {
    results: project.review?.results ?? '',
    lessons: project.review?.lessons ?? '',
    next: project.review?.next ?? '',
    template: !!project.review?.template,
  }
  const review = useDraft('evaluation.' + project.id, () => latest, latest)
  const { template } = review.draft
  const close = () => {
    setTab('')
    if (param === 'review' || param === 'plan') go('reports', undefined, true)
  }
  const manages = canManage && canManageProject(me, project)
  const editable = manages && !db.archived && !['Diarsipkan', 'Ditunda'].includes(project.status)
  const versions = project.plans ?? []
  const current = snapshot(project, tasks, me.id, '')
  const last = versions.at(-1)
  const selected = version ? (versions[Number(version)] ?? current) : current
  const changes = versions.length ? difference(versions[0], selected) : []
  const changed = !last || difference(last, current).length > 0
  const since = period ? Date.parse(today(1 - period) + 'T00:00:00') : 0
  const people = [...db.users, ...(db.formerUsers ?? [])]
  const author = (id: string) => people.find((u) => u.id === id)?.name ?? 'Anggota sebelumnya'
  const projectsWithChanges = projects.filter((p) => p.plans?.some((v) => v.at >= since))
  const actions = tab === 'Evaluasi proyek' ? periodSummary(db, project, events, 0).plans : []
  const remaining = tasks.filter((t) => t.status !== 'Terverifikasi')
  const planLabel = versions.length ? 'Versi rencana' : 'Rencana awal'
  const labels = ['Portofolio', planLabel, 'Evaluasi proyek', 'Ketepatan waktu', 'Rapat tim']
  const conflicts =
    tab === planLabel && changed && !version
      ? planConflicts(
          db,
          project,
          new Set(last ? difference(last, current).map((row) => row.id) : tasks.map((t) => t.id)),
        )
      : { errors: [], result: [] }
  const reviewFields = [
    ['results', 'Hasil yang dicapai'],
    ['lessons', 'Pelajaran tim'],
    ['next', 'Tindak lanjut'],
  ] as const
  return (
    <>
      <div className="ins-report-tools">
        <details className="ins-toolbox">
          <summary>Evaluasi, ketepatan waktu dan rapat</summary>
          <div className="ins-plan-actions" role="group" aria-label="Analisis proyek">
            {labels.map((title, i) => {
              const Icon = [Files, CalendarDays, NotebookPen, Timer, UsersRound][i]
              return (
                <button className="btn" key={title} onClick={() => setTab(title)}>
                  <Icon />
                  {title}
                </button>
              )
            })}
          </div>
        </details>
        <details className="ins-toolbox">
          <summary>Ekspor dan bagikan</summary>
          <p className="small muted">
            {project.name} · Aktivitas {range} · Bagian aktif {view}. PDF memuat seluruh bagian laporan.
          </p>
          <div className="ins-plan-actions">
            <button className="btn" disabled={!onCSV} onClick={onCSV}>
              <Download /> Unduh aktivitas CSV
            </button>
            {manages && (
              <button className="btn" onClick={() => setTab('Serah terima klien')}>
                <PackageCheck />
                Serah terima klien
              </button>
            )}
            <button
              className="btn ins-print-trigger"
              aria-describedby="ins-print-help"
              onClick={onPrint}
            >
              <Printer />
              Cetak PDF internal
            </button>
          </div>
        </details>
      </div>
      {tab && (
        <Sheet title={tab} onClose={tab === 'Evaluasi proyek' ? review.guard(close) : close}>
          {tab === 'Rapat tim' ? (
            <Meeting project={project} close={close} />
          ) : tab === 'Serah terima klien' && manages ? (
            <Handover project={project} />
          ) : tab === 'Ketepatan waktu' ? (
            <Timing
              project={project}
              onPlan={
                editable && project.status !== 'Selesai'
                  ? () => {
                      setVersion('')
                      setTab(planLabel)
                    }
                  : undefined
              }
            />
          ) : tab === 'Portofolio' ? (
            <>
              <p>
                {projects.length} proyek yang dapat Anda akses · {range}
              </p>
              <button
                className="btn primary"
                disabled={!projectsWithChanges.length}
                onClick={() => downloadCSV(portfolioCSV(db, me, period), 'Portofolio', period)}
              >
                <Download />
                Unduh perubahan CSV
              </button>
              <p className="small muted">
                Ekspor membandingkan setiap versi yang dicatat selama periode ini dengan rencana pertama
                proyek tersebut. {projectsWithChanges.length} proyek memiliki catatan.
              </p>
              <GroupSummary />
              <h3>Perubahan per proyek</h3>
              {projects.map((p) => {
                const launch = p.plans?.[0]
                const rows = launch ? difference(launch, snapshot(p, db.tasks, me.id, '')) : []
                const projectTasks = db.tasks.filter((t) => t.projectId === p.id)
                return (
                  <button
                    className="ins-plan"
                    key={p.id}
                    onClick={() => {
                      setTab('')
                      go('project', p.id)
                    }}
                  >
                    <span>
                      <strong>{p.name}</strong>
                      {p.status} · {achievements(projectTasks)}
                      <br />
                      {launch
                        ? rows.length + ' perubahan sejak rencana awal'
                        : 'Belum ada rencana awal'}{' '}
                      · {dateLabel(p.due)}
                    </span>
                    <ChevronRight />
                  </button>
                )
              })}
            </>
          ) : tab === 'Evaluasi proyek' ? (
            <>
              <h3>{project.name}</h3>
              <p>
                {achievements(tasks)} · {actions.length} keputusan
              </p>
              {remaining.length > 0 && (
                <details className="ins-history-list">
                  <summary>Tersisa {scope(remaining)}</summary>
                  {remaining.map((t) => (
                    <p key={t.id}>
                      {t.parentId ? 'Subtugas · ' : ''}
                      {t.title} · {t.status}
                    </p>
                  ))}
                </details>
              )}
              {!!actions.length && (
                <details className="ins-history-list">
                  <summary>Keputusan tim</summary>
                  {actions.map((e) => (
                    <p key={e.id}>
                      {author(e.userId)} · {e.decisionText ? 'Diskusi' : 'Pemulihan'} · {e.text}
                      {e.decisionText && <strong> · {e.decisionText}</strong>}
                    </p>
                  ))}
                </details>
              )}
              {project.review && (
                <p className="small muted">
                  Terakhir dicatat oleh {author(project.review.by)} · {timestamp(project.review.at)}
                </p>
              )}
              {editable ? (
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (review.conflicted) return
                    const { results, lessons, next } = review.draft
                    if (
                      save(
                        (space) => {
                          const item = space.projects.find((p) => p.id === project.id)!
                          if (
                            space.archived ||
                            !item ||
                            ['Diarsipkan', 'Ditunda'].includes(item.status) ||
                            !canManageProject(me, item)
                          )
                            throw Error('Periksa kembali status dan akses pengelola proyek.')
                          if (!results.trim() || !lessons.trim())
                            throw Error('Isi hasil dan pelajaran tim.')
                          if (item.review?.at !== reviewStamp)
                            throw Error('Evaluasi berubah. Periksa kembali catatan terbaru.')
                          item.review = {
                            at: Date.now(),
                            by: me.id,
                            results: results.trim(),
                            lessons: lessons.trim(),
                            next: next.trim(),
                            template: template
                              ? {
                                  ...snapshot(item, space.tasks, me.id, 'Evaluasi'),
                                  milestones: [...item.milestones],
                                }
                              : undefined,
                          }
                        },
                        {
                          kind: 'Proyek',
                          projectId: project.id,
                          text: 'mencatat evaluasi ' + project.name,
                          target: 'reports/review',
                        },
                        'Evaluasi proyek disimpan.',
                      )
                    )
                      afterSave(() => {
                        review.clear()
                        close()
                      })
                  }}
                >
                  {review.banner}
                  {reviewFields.map(([key, label]) => (
                    <label className="field" key={key}>
                      {label}
                      {key === 'next' ? ' (opsional)' : ''}
                      <textarea
                        value={review.draft[key]}
                        required={key !== 'next'}
                        maxLength={1200}
                        rows={3}
                        onChange={(e) => review.patch({ [key]: e.target.value })}
                      />
                    </label>
                  ))}
                  <label className="row">
                    <input
                      type="checkbox"
                      checked={template}
                      onChange={(e) => review.patch({ template: e.target.checked })}
                    />
                    Simpan struktur yang telah ditinjau sebagai templat
                  </label>
                  <button className="btn primary" type="submit" disabled={review.conflicted}>
                    Simpan evaluasi
                  </button>
                </form>
              ) : project.review ? (
                reviewFields.map(([key, label]) => (
                  <p key={key}>
                    <strong>{label}</strong>
                    <br />
                    {project.review?.[key] || 'Belum ada catatan.'}
                  </p>
                ))
              ) : (
                <p>Belum ada evaluasi proyek.</p>
              )}
              {project.review?.template && manages && !db.archived && (
                <button className="btn" onClick={() => setTab('Gunakan templat')}>
                  Buat proyek dari templat evaluasi
                </button>
              )}
            </>
          ) : tab === 'Gunakan templat' ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                const id = uid()
                if (
                  save(
                    (space) => repeatProject(space, project.id, me, id, name, start, members),
                    {
                      kind: 'Proyek',
                      projectId: id,
                      target: 'project/' + id,
                      text: 'membuat proyek ' + name.trim() + ' dari templat evaluasi',
                    },
                    'Proyek dibuat.',
                  )
                )
                  afterSave(() => {
                    setTab('')
                    go('project', id)
                  })
              }}
            >
              <p>
                {scope(project.review?.template?.tasks ?? [])} baru, tanpa riwayat dan bukti lama. Jadwal
                disusun mengikuti prasyarat. Anda menjadi pengelola dan peninjau.
              </p>
              <label className="field">
                Nama proyek
                <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
              </label>
              <label className="field">
                Tanggal mulai
                <input type="date" value={start} required onChange={(e) => setStart(e.target.value)} />
              </label>
              <fieldset>
                <legend>Bagikan tugas bergiliran kepada</legend>
                {db.users
                  .filter((u) => !u.pending && u.id !== me.id)
                  .map((u) => (
                    <label key={u.id} className="row ins-pick">
                      <input
                        type="checkbox"
                        checked={members.includes(u.id)}
                        onChange={(e) =>
                          setMembers(
                            e.target.checked ? [...members, u.id] : members.filter((id) => id !== u.id),
                          )
                        }
                      />
                      {u.name}
                    </label>
                  ))}
              </fieldset>
              {!members.length && (
                <p className="small muted">
                  {project.review?.template?.tasks.some((t) => t.required)
                    ? 'Pilih setidaknya satu pelaksana lain karena ada tugas dengan bukti wajib.'
                    : 'Tanpa pilihan, semua tugas akan diberikan kepada Anda.'}
                </p>
              )}
              <button className="btn primary">Buat proyek</button>
            </form>
          ) : (
            <>
              <h3>{project.name}</h3>
              <p>
                {versions.length
                  ? 'Perbandingan dengan rencana awal pada ' + timestamp(versions[0].at) + '.'
                  : 'Rencana pertama akan menyimpan jadwal, tugas, estimasi, pelaksana dan prasyarat saat ini sebagai acuan.'}
              </p>
              {versions.length > 0 && (
                <>
                  <label className="field">
                    Bandingkan dengan
                    <select value={version} onChange={(e) => setVersion(e.target.value)}>
                      <option value="">Kondisi sekarang</option>
                      {versions.map((v, i) => (
                        <option key={i} value={i}>
                          Versi {i + 1} · {timestamp(v.at)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {version && (
                    <p>
                      {author(selected.by)} · {selected.reason}
                    </p>
                  )}
                  <p className="small muted">
                    {dateLabel(selected.start)} - {dateLabel(selected.due)} · {scope(selected.tasks)} ·{' '}
                    {formatHours(selected.tasks.reduce((sum, t) => sum + t.hours, 0))} jam
                  </p>
                  <details className="ins-history-list" open={changes.length > 0 && changes.length <= 4}>
                    <summary>{changes.length} perubahan dari awal</summary>
                    {changes.map((row) => {
                      const value = (x: string) => {
                        if (!x) return 'Kosong'
                        if (x === 'Belum dicatat') return x
                        if (row.field === 'Pelaksana' || row.field === 'Peninjau') return author(x)
                        if (row.field === 'Mulai' || row.field.startsWith('Tenggat')) return dateLabel(x)
                        if (row.field === 'Estimasi jam') return formatHours(Number(x)) + ' jam'
                        if (row.field === 'Prasyarat' || row.field === 'Tugas induk')
                          return x
                            .split(', ')
                            .map(
                              (id) =>
                                selected.tasks.find((t) => t.id === id)?.title ??
                                versions[0].tasks.find((t) => t.id === id)?.title ??
                                id,
                            )
                            .join(', ')
                        return x
                      }
                      return (
                        <p key={row.id + row.field}>
                          <strong>{row.title}</strong> · {row.field}
                          <br />
                          {value(row.oldValue)} ke {value(row.newValue)}
                        </p>
                      )
                    })}
                  </details>
                </>
              )}
              {editable &&
                project.status !== 'Selesai' &&
                !version &&
                (changed ? (
                  <form
                    className="stack"
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (conflicts.errors.length) return
                      if (
                        save(
                          (space) => savePlan(space, project.id, me, reason),
                          {
                            kind: 'Proyek',
                            projectId: project.id,
                            text:
                              'mencatat rencana versi ' +
                              (versions.length + 1) +
                              ' untuk ' +
                              project.name +
                              '. ' +
                              reason.trim(),
                            target: 'reports/plan',
                          },
                          'Versi rencana disimpan.',
                        )
                      )
                        afterSave(() => {
                          setReason('')
                          close()
                        })
                    }}
                  >
                    <label className="field">
                      {versions.length ? 'Alasan perubahan' : 'Dasar rencana awal'}
                      <textarea
                        rows={3}
                        maxLength={500}
                        required
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                    </label>
                    {(conflicts.errors.length > 0 || conflicts.result.length > 0) && (
                      <section className="ins-cause" role="status">
                        <h3>Periksa perubahan sebelum mencatat</h3>
                        {conflicts.errors.map((message, i) => (
                          <p className="error" key={i}>
                            {message}
                          </p>
                        ))}
                        {conflicts.result.map((message, i) => (
                          <p key={i}>{message}</p>
                        ))}
                        <p className="small muted">
                          Catatan versi mendokumentasikan jadwal saat ini. Penugasan tetap mengikuti
                          papan tugas.
                        </p>
                      </section>
                    )}
                    <button className="btn primary" disabled={!!conflicts.errors.length}>
                      {versions.length ? 'Catat versi baru' : 'Simpan rencana awal'}
                    </button>
                  </form>
                ) : (
                  <p>Tidak ada perubahan sejak versi terakhir.</p>
                ))}
            </>
          )}
        </Sheet>
      )}
      {project.review && (
        <section className="ins-print-review">
          <h2>Evaluasi proyek</h2>
          {reviewFields.map(
            ([key, label]) =>
              project.review?.[key] && (
                <p key={key}>
                  <strong>{label}</strong> · {project.review[key]}
                </p>
              ),
          )}
        </section>
      )}
    </>
  )
}
