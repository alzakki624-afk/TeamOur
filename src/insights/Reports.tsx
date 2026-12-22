import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  Clock3,
  FileClock,
  ListChecks,
  Printer,
  Download,
  ShieldAlert,
} from 'lucide-react'
import { useApp } from '../app'
import { dateLabel, today, type Status } from '../model'
import { Avatar, Badge, Empty, PageHeader, ProjectPicker, Sheet } from '../ui'
import { load, pendingRevision, risksFor, stats } from './engine'
import { downloadActivity, periodSummary, timestamp, followUpStatus } from './reporting'

const statuses: Status[] = [
  'Belum mulai',
  'Dikerjakan',
  'Terhambat',
  'Ditinjau',
  'Perlu revisi',
  'Terverifikasi',
]

export function Reports() {
  const { project, tasks, db, events, go, open, showEvent } = useApp()
  const periodKey = 'teamour.period.' + db.id
  const [period, setPeriod] = useState(() => {
    try {
      const d = Number(sessionStorage.getItem(periodKey) ?? '7')
      return [0, 7, 14, 30].includes(d) ? d : 7
    } catch {
      return 7
    }
  })
  const [panel, setPanel] = useState('')
  const [view, setView] = useState(() => window.history.state?.reportView ?? 'Ringkasan')
  useEffect(() => {
    const position = window.history.state?.reportScroll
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
  const [selected, setSelected] = useState<Status>()
  const header = (
    <PageHeader
      title="Laporan"
      action={
        project && (
          <button
            className="btn primary ins-print-trigger"
            aria-label="Cetak atau simpan PDF"
            onClick={() => {
              setPrintedAt(Date.now())
              requestAnimationFrame(() => window.print())
            }}
          >
            <Printer />
            <span className="ins-long">Cetak atau simpan PDF</span>
            <span className="ins-short">Cetak PDF</span>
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
  const { progress, plan, verified, pending, revision, risks, blocked, health, healthLabel } = stats(
    db,
    project,
  )
  const allRisks = risksFor(db, project)
  const {
    history,
    plans,
    done,
    prior,
    label: range,
    comparison,
  } = periodSummary(db, project, events, period)
  const list = tasks.filter((t) => t.status === selected)
  const shownRisks = allRisks.filter((r) => (panel === 'Risiko selesai' ? r.cleared : r.active))
  const completed = allRisks.filter((r) => r.cleared).length
  const changes = [
    ['Aktivitas', history.length, prior.history.length],
    ['Keputusan', plans.length, prior.plans.length],
    ['Tugas tuntas', done.length, prior.done.length],
  ] as const
  const timeline = panel === 'Keputusan' ? plans : history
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
              showEvent(entry)
            }}
          >
            {person ? <Avatar user={person} size={36} /> : <ShieldAlert />}
            <span>
              <strong>{entry.userId ? (person?.name ?? 'Anggota sebelumnya') : 'Sistem'}</strong>{' '}
              {entry.text}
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
      <div className="ins-heading ins-controls" data-view={view}>
        <ProjectPicker />
        <label className="row small">
          Periode aktivitas
          <select
            value={period}
            onChange={(event) => {
              setPeriod(Number(event.target.value))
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
        <button
          className="btn"
          disabled={!history.length}
          onClick={() => downloadActivity(db, project, history, period)}
        >
          <Download /> Unduh aktivitas CSV
        </button>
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
            <Badge>
              <Clock3 />
              {project.status}
            </Badge>
          </div>
          <div className="row small muted">
            <CalendarDays />
            {dateLabel(project.start)} - {dateLabel(project.due)}
          </div>
          {tasks.length ? (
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
                  {verified} dari {tasks.length} tugas
                </p>
                <p className="small muted">Target sesuai tenggat {plan}%</p>
              </div>
            </div>
          ) : (
            <p className="muted">Belum ada tugas sebagai dasar perhitungan progres.</p>
          )}
          <button className="ins-plan row" onClick={() => go('project', project.id)}>
            <span>
              <strong>Kesehatan proyek</strong>
              {healthLabel}
            </span>
            {tasks.length > 0 && <strong>{health}/100</strong>}
            <ChevronRight />
          </button>
        </section>
        <section className="card stack ins-status">
          <div className="ins-heading">
            <h2>Status tugas</h2>
            <span className="small muted">{tasks.length} tugas</span>
          </div>
          <div className="ins-bars">
            {statuses.map((status, i) => {
              const count = tasks.filter((t) => t.status === status).length
              return (
                <button
                  className="small"
                  key={status}
                  onClick={() => setSelected(status)}
                  disabled={!count}
                >
                  <span>{status}</span>
                  <span className="ins-track">
                    <span
                      style={{ width: (count / (tasks.length || 1)) * 100 + '%', opacity: 1 - i * 0.07 }}
                    />
                  </span>
                  <strong>{count}</strong>
                </button>
              )
            })}
          </div>
        </section>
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
                      {capacity > 0 ? hours + ' dari ' + capacity + ' jam' : label}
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
            <button className="row" disabled={!blocked} onClick={() => setSelected('Terhambat')}>
              <Clock3 />
              <span>Tugas terhambat</span>
              <strong>{blocked}</strong>
              <ChevronRight />
            </button>
            <button className="row" disabled={!pending} onClick={() => go('evidence')}>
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
          <div className="ins-comparison">
            {changes.map(([title, count, priorCount]) => (
              <button key={title} onClick={() => setPanel(title)} disabled={!count}>
                <span className="small">{title}</span>
                <strong>{count}</strong>
                {period > 0 && (
                  <span className="small muted">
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
      {history.length > 0 && (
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
                  {entry.userId
                    ? (contributors.get(entry.userId)?.name ?? 'Anggota sebelumnya')
                    : 'Sistem'}{' '}
                  {entry.text}
                </p>
                {followUpStatus(db, entry) && <p>Saat ini · {followUpStatus(db, entry)}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
      {panel && (
        <Sheet title={panel} onClose={() => setPanel('')}>
          <p className="small muted">
            {project.name} · {panel.startsWith('Risiko') ? 'Kondisi terkini' : range}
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
          ) : panel === 'Tugas tuntas' ? (
            done.map((t) => (
              <button
                className="ins-plan"
                key={t.id}
                onClick={() => {
                  setPanel('')
                  open('task', t.id)
                }}
              >
                {t.title}
                <ChevronRight />
              </button>
            ))
          ) : (
            <>
              <p>{timeline.length} catatan</p>
              <div className="ins-page">{activity(timeline, timeline.length)}</div>
            </>
          )}
        </Sheet>
      )}
      {selected && (
        <Sheet title={selected} onClose={() => setSelected(undefined)}>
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
