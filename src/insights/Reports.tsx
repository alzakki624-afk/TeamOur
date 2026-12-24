import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Clock3,
  CircleCheck,
  Ban,
  FileClock,
  ListChecks,
  Printer,
  ShieldAlert,
} from 'lucide-react'
import { useApp } from '../app'
import { flushSync } from 'react-dom'
import { PlanPanel } from './PlanPanel'
import { ReviewFlow } from './ReviewFlow'
import { StatusBadge } from '../work/Controls'
import { dateLabel, formatHours, today, type Status } from '../model'
import { Avatar, Empty, PageHeader, ProjectPicker, Sheet } from '../ui'
import { actionDue, load, pendingRevision, risksFor, stats } from './engine'
import { downloadActivity, eventActors, periodSummary, timestamp, followUpStatus } from './reporting'

const statuses: Status[] = [
  'Belum mulai',
  'Dikerjakan',
  'Terhambat',
  'Ditinjau',
  'Perlu revisi',
  'Terverifikasi',
]

export function Reports() {
  const { project, tasks, db, events, go, open, showEvent, me, param } = useApp()
  const periodKey = ['teamour.period', db.id, me.id].join('.')
  const [previous, setPrevious] = useState(false)
  const [period, setPeriod] = useState(() => {
    try {
      const d = Number(sessionStorage.getItem(periodKey) ?? '7')
      return [0, 7, 14, 30].includes(d) ? d : 7
    } catch {
      return 7
    }
  })
  const [panel, setPanel] = useState('')
  const [showReviews, setShowReviews] = useState(false)
  const reportKey = [db.id, me.id, project?.id].join('.')
  const restored = window.history.state?.reportKey === reportKey ? window.history.state : undefined
  const [view, setView] = useState(() => restored?.reportView ?? 'Ringkasan')
  const [showSubtasks, setShowSubtasks] = useState(() => restored?.reportSubtasks === true)
  useEffect(() => {
    const position = restored?.reportScroll
    if (!position) return
    const id = requestAnimationFrame(() => {
      document.querySelector('.app-main')?.scrollTo(0, position.main)
      window.scrollTo(0, position.window)
    })
    return () => cancelAnimationFrame(id)
  }, [])
  function rememberPosition() {
    window.history.replaceState(
      {
        ...window.history.state,
        reportKey,
        reportSubtasks: showSubtasks,
        reportView: view,
        reportScroll: {
          main: document.querySelector('.app-main')?.scrollTop ?? 0,
          window: window.scrollY,
        },
      },
      '',
    )
  }
  const [printedAt, setPrintedAt] = useState(Date.now)
  const [printing, setPrinting] = useState(false)
  const [printPreview, showPrintPreview] = useState(false)
  useEffect(() => {
    const update = () =>
      flushSync(() => {
        setPrintedAt(Date.now())
        setPrinting(true)
      })
    const reset = () => setPrinting(false)
    window.addEventListener('beforeprint', update)
    window.addEventListener('afterprint', reset)
    return () => {
      window.removeEventListener('beforeprint', update)
      window.removeEventListener('afterprint', reset)
    }
  }, [])
  const [selected, setSelected] = useState<{ status: Status; scope: 'main' | 'sub' | 'all' }>()
  const header = (
    <PageHeader
      title="Laporan"
      action={
        project && (
          <button className="btn" onClick={() => open('outcomes')}>
            Evaluasi proyek
          </button>
        )
      }
    />
  )
  if (!project)
    return (
      <div className="page">
        {header}
        <Empty
          title="Belum ada laporan"
          description="Pilih proyek untuk melihat laporan."
          action={
            <button className="btn" onClick={() => go('projects')}>
              Lihat proyek
            </button>
          }
        />
      </div>
    )
  const people = db.users.filter((u) => project.members.includes(u.id))
  const taskIds = new Set(tasks.map((task) => task.id))
  const hasEvidence = db.evidence.some((item) => taskIds.has(item.taskId))
  const nextReview = tasks
    .filter((t) => t.status === 'Ditinjau')
    .sort((a, b) => actionDue(a).localeCompare(actionDue(b)))[0]
  const {
    progress,
    plan,
    verified,
    total,
    subtaskTotal,
    subtaskVerified,
    mainHours,
    subtaskHours,
    pending,
    revision,
    risks,
    blocked,
    health,
    healthLabel,
    stalled,
    asOf,
  } = stats(db, project)
  const allRisks = risksFor(db, project)
  const {
    history,
    plans,
    done,
    subtasksDone,
    approvals,
    prior,
    label: range,
    comparison,
  } = periodSummary(db, project, events, period)
  const subView = showSubtasks && subtaskTotal > 0 && !printing
  const statusTasks = tasks.filter((t) => Boolean(t.parentId) === subView)
  const list = tasks.filter(
    (t) =>
      t.status === selected?.status &&
      (selected?.scope === 'all' || Boolean(t.parentId) === (selected?.scope === 'sub')),
  )
  const shownRisks = allRisks.filter((r) => (panel === 'Risiko selesai' ? r.cleared : r.active))
  const completed = allRisks.filter((r) => r.cleared).length
  const changes: [string, number, number][] = [
    ['Aktivitas', history.length, prior.history.length],
    ['Keputusan', plans.length, prior.plans.length],
    ['Tugas tuntas', done.length, prior.done.length],
  ]
  if (subtaskTotal) changes.push(['Subtugas tuntas', subtasksDone.length, prior.subtasksDone.length])
  const displayed = previous && period ? prior : { history, plans, done, subtasksDone, approvals }
  const completedTasks = panel === 'Subtugas tuntas' ? displayed.subtasksDone : displayed.done
  const timeline = panel === 'Keputusan' ? displayed.plans : displayed.history
  const actorName = eventActors(db)
  const contributors = new Map(
    [...db.users, ...(db.formerUsers ?? [])].map((person) => [person.id, person]),
  )
  const activity = (entries: typeof history, limit: number) => (
    <div className="ins-history">
      {entries.slice(0, limit).map((entry) => {
        const person = contributors.get(entry.userId)
        const state = followUpStatus(db, entry)
        return (
          <button
            className="row small"
            key={entry.id}
            onClick={() => {
              setPanel('')
              setPrevious(false)
              showEvent(entry)
            }}
          >
            {person ? <Avatar user={person} size={36} /> : <ShieldAlert />}
            <span>
              <strong>{actorName(entry.userId)}</strong> {entry.text}
              {entry.decisionText && <strong> · {entry.decisionText}</strong>}
              {state && <span className="ins-event-state">Saat ini · {state}</span>}
              <time className="muted" dateTime={new Date(entry.at).toISOString()}>
                {timestamp(entry.at)}
              </time>
            </span>
            <ChevronRight />
          </button>
        )
      })}
    </div>
  )
  return (
    <div className="page ins-page ins-report" onClickCapture={rememberPosition}>
      {header}
      <span className="sr-only" id="ins-print-help">
        Periksa lingkup lalu pilih simpan sebagai PDF pada jendela cetak.
      </span>
      {printPreview && (
        <Sheet title="Pratinjau cetak" onClose={() => showPrintPreview(false)}>
          <h3>
            {db.name} · {project.name}
          </h3>
          <p>
            {project.status} · {verified} dari {total} tugas utama terverifikasi · {risks} risiko aktif.
          </p>
          <p>
            Cetak seluruh ringkasan proyek, status tugas utama, beban tim, risiko dan evaluasi yang sudah
            dicatat.
          </p>
          <p>
            Lampiran aktivitas · {range} · {history.length} catatan.
          </p>
          <p className="small muted">
            Laporan internal memuat nama anggota dan keputusan tim. Pilih Simpan sebagai PDF di jendela
            cetak. Untuk hasil pilihan, gunakan alat Serah terima klien jika Anda pengelola.
          </p>
          <button
            className="btn primary"
            onClick={() => {
              flushSync(() => {
                showPrintPreview(false)
                setPrintedAt(Date.now())
              })
              requestAnimationFrame(() => window.print())
            }}
          >
            <Printer /> Lanjutkan ke cetak
          </button>
        </Sheet>
      )}
      <div className="ins-heading ins-controls" data-view={view}>
        <ProjectPicker />
      </div>
      <div className="ins-mobile-tabs" role="group" aria-label="Bagian laporan">
        {['Ringkasan', 'Tim dan risiko', 'Riwayat'].map((label) => (
          <button key={label} aria-pressed={label === view} onClick={() => setView(label)}>
            {label}
          </button>
        ))}
      </div>
      <div className="ins-print-name">
        <h1>TeamOur - Laporan proyek</h1>
        <p>
          {db.name} / {project.name} / Dicetak {timestamp(printedAt)}
        </p>
      </div>
      <div className="ins-report-grid" data-view={view}>
        <section className="card stack ins-project">
          <div className="ins-heading">
            <h2>{project.name}</h2>
            <StatusBadge status={project.status} />
          </div>
          <div className="row small muted">
            <CalendarDays />
            {dateLabel(project.start)} - {dateLabel(project.due)}
          </div>
          <p className="small muted">
            {risks} risiko aktif · {project.status === 'Diarsipkan' ? 'Data arsip' : 'Diukur'}{' '}
            {dateLabel(asOf)}
          </p>
          {total ? (
            <div className="ins-progress">
              <span
                className="ins-arc"
                style={{ backgroundImage: `conic-gradient(var(--primary) ${progress}%, var(--line) 0)` }}
              >
                {progress}%
              </span>
              <div>
                <h3>Progres terverifikasi</h3>
                <p>
                  {verified} dari {total} tugas{subtaskTotal ? ' utama' : ''}
                </p>
                <p className="small muted">Target sesuai tenggat {plan}%</p>
                {subtaskTotal > 0 && (
                  <p className="small">
                    {subtaskVerified} dari {subtaskTotal} subtugas terverifikasi
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="muted">Belum ada tugas sebagai dasar perhitungan progres.</p>
          )}
          {subtaskTotal > 0 && (
            <p className="small muted">
              Progres hanya menghitung tugas utama. Estimasi {formatHours(mainHours + subtaskHours)} jam
              terdiri dari {formatHours(mainHours)} jam pekerjaan utama di luar subtugas dan{' '}
              {formatHours(subtaskHours)} jam subtugas.
            </p>
          )}
          {stalled && (
            <button className="btn" onClick={() => go('risks')}>
              Tidak ada pekerjaan siap. Lihat hambatan <ChevronRight />
            </button>
          )}
          <button className="ins-plan row" onClick={() => go('project', project.id)}>
            <span>
              <strong>Kesehatan proyek</strong>
              {healthLabel}
            </span>
            {tasks.length > 0 && <strong>{health}/100</strong>}
            <ChevronRight />
          </button>
          {hasEvidence && !printing && (
            <button className="ins-plan row" onClick={() => setShowReviews(true)}>
              <span>
                <strong>Waktu tinjauan</strong>
                <small>{pending ? pending + ' kiriman menunggu' : 'Riwayat keputusan'}</small>
              </span>
              <Clock3 aria-hidden />
              <ChevronRight aria-hidden />
            </button>
          )}
        </section>
        <section className="card stack ins-status">
          <div className="ins-heading">
            <h2>{subView ? 'Status subtugas' : subtaskTotal ? 'Status tugas utama' : 'Status tugas'}</h2>
            <span className="small muted">
              {statusTasks.length} {subView ? 'subtugas' : 'tugas'}
            </span>
          </div>
          {subtaskTotal > 0 && (
            <div className="tabs ins-status-tabs" role="group" aria-label="Lingkup status">
              {['Tugas utama', 'Subtugas'].map((label, i) => (
                <button
                  key={label}
                  className={subView === !!i ? 'active' : ''}
                  aria-pressed={subView === !!i}
                  onClick={() => setShowSubtasks(!!i)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <div className="ins-bars">
            {statuses.map((status) => {
              const count = statusTasks.filter((t) => t.status === status).length
              return (
                <button
                  className="small"
                  key={status}
                  onClick={() => setSelected({ status, scope: subView ? 'sub' : 'main' })}
                  disabled={!count}
                >
                  <span>{status}</span>
                  <span className="ins-track">
                    <span style={{ width: (count / (statusTasks.length || 1)) * 100 + '%' }} />
                  </span>
                  <strong>{count}</strong>
                </button>
              )
            })}
          </div>
        </section>
        <PlanPanel
          key={[project.id, param].join('.')}
          project={project}
          period={period}
          range={range}
          view={view}
          onCSV={history.length ? () => downloadActivity(db, project, history, period) : undefined}
          onPrint={() => showPrintPreview(true)}
        />
        <section className="card stack ins-capacity">
          <button className="ins-report-link" onClick={() => go('team')}>
            <h2>Beban tim</h2>
            <ArrowUpRight />
          </button>
          <p className="small muted">
            Lintas proyek · {dateLabel(today())} - {dateLabel(today(6))}
          </p>
          <div className="ins-crew">
            {people.map((person) => {
              const { hours, percent, capacity, label } = load(db, person, project)
              return (
                <button className="row small" key={person.id} onClick={() => go('team', person.id)}>
                  <Avatar user={person} size={32} />
                  <span>
                    <strong>{person.name}</strong>{' '}
                    <span className="muted">
                      {capacity > 0
                        ? formatHours(hours) + ' dari ' + formatHours(capacity) + ' jam'
                        : label}
                    </span>
                  </span>
                  {capacity > 0 && (
                    <strong data-color={percent > 100 ? 'red' : 'primary'}>{percent}%</strong>
                  )}
                </button>
              )
            })}
          </div>
        </section>
        <section className="card stack ins-summary">
          <h2>Risiko dan bukti</h2>
          <div className="ins-counts">
            <button className="row" disabled={!risks} onClick={() => setPanel('Risiko terbuka')}>
              <ShieldAlert />
              <span>Risiko terbuka</span>
              <strong>{risks}</strong>
              <ChevronRight />
            </button>
            <button className="row" disabled={!completed} onClick={() => setPanel('Risiko selesai')}>
              <CircleCheck />
              <span>Risiko selesai</span>
              <strong>{completed}</strong>
              <ChevronRight />
            </button>
            <button
              className="row"
              disabled={!blocked}
              onClick={() => setSelected({ status: 'Terhambat', scope: 'all' })}
            >
              <Ban />
              <span>{subtaskTotal ? 'Hambatan tugas dan subtugas' : 'Tugas terhambat'}</span>
              <strong>{blocked}</strong>
              <ChevronRight />
            </button>
            <button className="row" disabled={!nextReview} onClick={() => go('evidence', nextReview.id)}>
              <FileClock />
              <span>Bukti menunggu</span>
              <strong>{pending}</strong>
              <ChevronRight />
            </button>
            <button
              className="row"
              disabled={!revision}
              onClick={() => go('evidence', tasks.find((t) => pendingRevision(db, t))?.id)}
            >
              <ListChecks />
              <span>Perlu revisi</span>
              <strong>{revision}</strong>
              <ChevronRight />
            </button>
          </div>
        </section>
        <div className="ins-heading ins-history-head">
          <h2>Riwayat proyek</h2>
          <label className="row small ins-period-select">
            Periode aktivitas
            <select
              value={period}
              onChange={(event) => {
                setPeriod(Number(event.target.value))
                setPrevious(false)
                try {
                  sessionStorage.setItem(periodKey, event.target.value)
                } catch {
                  /* Periode tetap berlaku pada tampilan ini. */
                }
              }}
            >
              {[7, 14, 30].map((days) => (
                <option key={days} value={days}>
                  {days} hari terakhir
                </option>
              ))}
              <option value={0}>Semua waktu</option>
            </select>
          </label>

          <span className="row small muted">
            <CalendarDays />
            {range}
          </span>
        </div>
        <section className="card stack ins-deltas">
          <div className="ins-heading">
            <h3>Perubahan selama periode ini</h3>
            {period > 0 && <span className="small muted">Pembanding · {comparison}</span>}
          </div>
          <p className="small muted">
            Tugas tuntas menghitung tugas yang pernah diverifikasi pada periode ini. Koreksi setelah
            verifikasi tetap dicatat pada rincian.
          </p>
          <div className="ins-comparison">
            {changes.map(([title, count, priorCount]) => (
              <button
                key={title}
                onClick={() => {
                  setPrevious(false)
                  setPanel(title)
                }}
                disabled={!count && !priorCount}
              >
                <span className="small">{title}</span>
                <strong>{count}</strong>
                {period > 0 && (
                  <span className="small muted">
                    Sebelumnya {priorCount} ·{' '}
                    {count === priorCount
                      ? 'Tetap'
                      : count > priorCount
                        ? 'Naik ' + (count - priorCount)
                        : 'Turun ' + (priorCount - count)}
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
        <section className="card stack ins-report-events">
          <button
            className="ins-report-link"
            disabled={!history.length}
            onClick={() => setPanel('Aktivitas')}
          >
            <h3>
              Aktivitas ({Math.min(history.length, 4)} dari {history.length})
            </h3>
            <ArrowUpRight />
          </button>
          {history.length ? (
            activity(history, 4)
          ) : (
            <p className="muted">Belum ada aktivitas pada periode ini.</p>
          )}
        </section>
        <section className="card stack ins-report-events">
          <button
            className="ins-report-link"
            disabled={!plans.length}
            onClick={() => setPanel('Keputusan')}
          >
            <h3>
              Keputusan ({Math.min(plans.length, 4)} dari {plans.length})
            </h3>
            <ArrowUpRight />
          </button>
          {plans.length ? (
            activity(plans, 4)
          ) : (
            <div className="ins-no-plan">
              <ListChecks />
              <h3>Belum ada keputusan</h3>
              <p className="muted small">Keputusan pemulihan pada periode ini akan muncul di sini.</p>
              {risks > 0 && (
                <button className="btn" onClick={() => go('risks')}>
                  Tinjau risiko <ChevronRight />
                </button>
              )}
            </div>
          )}
        </section>
      </div>
      {risks > 0 && (
        <section className="ins-print-risks">
          <h2>Risiko terbuka ({risks})</h2>
          {allRisks
            .filter((risk) => risk.active)
            .map((risk) => {
              const followUp = tasks.find((task) => task.id === risk.taskId)
              const actor = contributors.get(followUp?.assignee ?? risk.userId)
              const action = risk.reviewOn
                ? 'Tinjau ulang ' + dateLabel(risk.reviewOn)
                : followUp
                  ? [followUp.title, followUp.status, dateLabel(followUp.due)].join(' · ')
                  : risk.status
              return (
                <div key={risk.id}>
                  <strong>
                    {risk.severity} · {risk.title}
                  </strong>
                  <span>{[actor?.name, action].filter(Boolean).join(' · ')}</span>
                </div>
              )
            })}
        </section>
      )}
      {printing && history.length > 0 && (
        <section className="ins-appendix">
          <h2>Lampiran aktivitas ({history.length})</h2>
          <p>
            {project.name} · {range}
          </p>
          <ol>
            {history.map((entry) => (
              <li key={entry.id}>
                <strong>
                  {timestamp(entry.at)} · {entry.kind}
                </strong>
                <p>
                  {actorName(entry.userId)} {entry.text}
                  {entry.decisionText && <strong> · {entry.decisionText}</strong>}
                </p>
                {followUpStatus(db, entry) && <p>Saat ini · {followUpStatus(db, entry)}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
      {showReviews && !printing && (
        <ReviewFlow key={reportKey} project={project} onClose={() => setShowReviews(false)} />
      )}
      {panel && (
        <Sheet
          title={panel}
          onClose={() => {
            setPrevious(false)
            setPanel('')
          }}
        >
          {!panel.startsWith('Risiko') && period > 0 && (
            <div className="ins-periods" role="group" aria-label="Bandingkan periode">
              {['Periode ini', 'Sebelumnya'].map((title, i) => (
                <button
                  key={title}
                  aria-pressed={previous === !!i}
                  className={previous === !!i ? 'active' : ''}
                  onClick={() => setPrevious(!!i)}
                >
                  {title} ({changes.find(([name]) => name === panel)?.[i + 1]})
                  <small>{i ? comparison : range}</small>
                </button>
              ))}
            </div>
          )}
          <p className="small muted">
            {project.name} ·{' '}
            {panel.startsWith('Risiko') ? 'Kondisi terkini' : previous && period ? comparison : range}
          </p>
          {panel.startsWith('Risiko') ? (
            shownRisks.map((r) => (
              <button key={r.id} className="ins-plan" onClick={() => go('risks', r.id)}>
                <span>
                  <strong>{r.title}</strong>
                  {r.status === 'Diabaikan' ? 'Tinjau ulang' : r.status} · {timestamp(r.at)}
                </span>
                <ChevronRight />
              </button>
            ))
          ) : panel === 'Tugas tuntas' || panel === 'Subtugas tuntas' ? (
            completedTasks.length === 0 ? (
              <p>Belum ada {panel.toLowerCase()} pada periode ini.</p>
            ) : (
              completedTasks.map((t) => (
                <button
                  className="ins-plan"
                  key={t.id}
                  onClick={() => {
                    setPanel('')
                    setPrevious(false)
                    open('task', t.id)
                  }}
                >
                  <span>
                    {t.title}
                    {displayed.approvals
                      .filter((row) => row.taskId === t.id)
                      .map((row) => (
                        <small key={row.at}>
                          Diterima {timestamp(row.at)}
                          {row.correctedAt ? ' · Dikoreksi ' + timestamp(row.correctedAt) : ''}
                        </small>
                      ))}
                    {t.parentId && (
                      <small>Induk · {tasks.find((item) => item.id === t.parentId)?.title}</small>
                    )}
                  </span>
                  <ChevronRight />
                </button>
              ))
            )
          ) : (
            <>
              <p>{timeline.length} catatan</p>
              {panel === 'Keputusan' ? (
                ['Diskusi tugas', 'Pemulihan risiko'].map((heading, index) => {
                  const rows = timeline.filter((e) => Boolean(e.decisionText) === (index === 0))
                  return rows.length ? (
                    <div className="ins-page" key={heading}>
                      <h3>
                        {heading} ({rows.length})
                      </h3>
                      {activity(rows, rows.length)}
                    </div>
                  ) : null
                })
              ) : (
                <div className="ins-page">{activity(timeline, timeline.length)}</div>
              )}
            </>
          )}
        </Sheet>
      )}
      {selected && (
        <Sheet title={selected.status} onClose={() => setSelected(undefined)}>
          {list.length ? (
            list.map((task) => (
              <button
                className="ins-plan row"
                key={task.id}
                onClick={() => {
                  setSelected(undefined)
                  open('task', task.id)
                }}
              >
                <span>
                  <strong>{task.title}</strong>
                  {task.parentId && (
                    <small>Induk · {tasks.find((item) => item.id === task.parentId)?.title}</small>
                  )}
                  {dateLabel(task.due)}
                </span>
                <ChevronRight />
              </button>
            ))
          ) : (
            <p>Belum ada tugas dengan status ini.</p>
          )}
        </Sheet>
      )}
    </div>
  )
}
