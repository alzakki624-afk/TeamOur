import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  ChartNoAxesCombined,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  ClipboardCheck,
  Copy,
  Gauge,
  Inbox,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react'
import { useApp } from '../app'
import { dateLabel, today } from '../model'
import { shared } from '../shared'
import { AssistantActions } from '../chat/AssistantActions'
import {
  category,
  area,
  checks,
  findingAction,
  normalize,
  progress,
  totals,
  type KnowledgeAction,
} from './answer'
import { diagnose } from './diagnostics'
import { featureGuides, findGuides } from './guides'
import { HealthCheck } from './HealthCheck'
import { LibraryPanel } from './LibraryPanel'
import './knowledge.css'

export type Focus = Extract<KnowledgeAction, { type: 'learn' }>
const tabs = [
  ['analysis', 'Proyek', ChartNoAxesCombined],
  ['guides', 'Panduan', BookOpen],
  ['system', 'Sistem', Gauge],
] as const
const signs = { risk: CircleAlert, gap: Inbox, strength: CheckCircle2, check: ClipboardCheck }

function Link({ label, action }: { label: string; action: string | KnowledgeAction }) {
  const [open, show] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="text-link sk-link"
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        {label} <ArrowUpRight size={16} />
      </button>
      {open && (
        <AssistantActions
          action={action}
          clear={() => {
            show(false)
            btn.current?.focus()
          }}
        />
      )}
    </>
  )
}

function KnowledgeGuides() {
  const session = useApp()
  const [query, search] = useState('')
  const items = query.trim() ? findGuides(query, session, shared) : featureGuides(session, shared)
  return (
    <>
      <div className="sk-filter">
        <Search size={17} />
        <input
          aria-label="Cari panduan"
          type="search"
          value={query}
          onChange={(e) => search(e.target.value)}
          placeholder="Cari fitur atau kendala"
        />
      </div>
      <small role="status" className="muted">
        {items.length
          ? items.length + ' panduan'
          : 'Coba kata seperti bukti, revisi, akses atau jadwal.'}
      </small>
      <LibraryPanel query={query} />
      {items.map((item) => (
        <details key={item.id} name="sk-guide" className="sk-item">
          <summary>
            <BookOpen size={17} />
            <span>{item.title}</span>
            <ChevronDown size={17} />
          </summary>
          <p>{item.purpose}</p>
          <ol>
            {item.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {item.note && <p className="small muted">{item.note}</p>}
          {item.action && <Link label="Tinjau langkah" action={item.action} />}
        </details>
      ))}
    </>
  )
}
function SystemCheck({ localOnly }: { localOnly: boolean }) {
  const session = useApp()
  const [online, update] = useState(navigator.onLine)
  useEffect(() => {
    const refresh = () => update(navigator.onLine)
    window.addEventListener('online', refresh)
    window.addEventListener('offline', refresh)
    return () => {
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', refresh)
    }
  }, [])
  const rows = checks(session, shared, online)
  return (
    <>
      <p className="muted small">
        Kondisi akun dan perangkat saat ini. Pemeriksaan ini tidak menguji jaringan server atau validitas
        dokumen.
      </p>
      <HealthCheck localOnly={localOnly} />
      {rows.map((row) => (
        <div key={row.title} className="sk-status">
          {row.attention ? (
            <CircleAlert aria-label="Perlu perhatian" color="var(--amber)" size={18} />
          ) : (
            <CheckCircle2 size={18} color="var(--green)" />
          )}
          <div>
            <strong>{row.title}</strong>
            <p>{row.detail}</p>
            {'action' in row && row.action && <Link label={row.next} action={row.action} />}
          </div>
        </div>
      ))}
    </>
  )
}
function ProjectCheck({
  scope,
  setScope,
  prepare,
}: {
  scope?: string
  setScope: (id?: string) => void
  prepare?: (msg: string) => void
}) {
  const session = useApp()
  const { projects, db, me } = session
  const [filter, choose] = useState('')
  const [query, search] = useState('')
  const [count, limit] = useState(8)
  const [showAll, expand] = useState(false)
  const [feedback, notify] = useState('')
  const [copyText, fallback] = useState('')
  const [preview, show] = useState(false)
  const date = today()
  const d = useMemo(() => diagnose(session, scope), [db, me, projects, scope, date])
  const findings = d.findings.filter(
    (f) =>
      (!filter || f.kind === filter) &&
      (!query.trim() ||
        normalize([f.projectName, f.title, f.detail, f.next, area[f.area]].join(' ')).includes(
          normalize(query),
        )),
  )
  const name = scope ? d.summaries[0]?.name : 'Semua proyek'
  const risk = d.findings.filter((f) => f.kind !== 'strength').length
  const request =
    'Dari ringkasan berikut, susun tiga langkah perbaikan berurutan. Jelaskan alasan dan cara mengukur hasilnya. Jangan menebak nama atau data yang tidak tersedia.\n' +
    d.projects +
    ' proyek. ' +
    totals(d) +
    '\n' +
    Object.entries(area)
      .map(
        ([key, label]) =>
          label +
          ' ' +
          d.findings.filter((f) => f.area === key && f.kind !== 'strength').length +
          ' temuan',
      )
      .join(', ') +
    '.'
  async function copy() {
    const summary = [
      name + ' · ' + dateLabel(date),
      totals(d),
      ...findings
        .slice(0, 10)
        .map(
          (f, i) =>
            i +
            1 +
            '. ' +
            [f.projectName, category[f.kind], f.title].filter(Boolean).join(' · ') +
            '\n' +
            f.detail +
            '\n' +
            f.next,
        ),
    ].join('\n\n')
    try {
      await navigator.clipboard.writeText(summary)
      notify('Ringkasan disalin.')
    } catch {
      fallback(summary)
      notify('Pilih dan salin ringkasan di bawah ini.')
    }
  }
  return (
    <>
      <label className="sk-scope">
        Cakupan pemeriksaan
        <select value={scope ?? ''} onChange={(e) => setScope(e.target.value || undefined)}>
          <option value="">Semua proyek ({projects.length})</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {d.projects > 0 && (
        <>
          <div className="sk-stats">
            <div className="sk-lead">
              <span>{dateLabel(date)}</span>
              <span>{risk} perlu diperiksa</span>
            </div>
            <strong>{progress(d)}</strong>
            {d.tasks > 0 && (
              <progress aria-label="Tugas utama terverifikasi" value={d.verified} max={d.tasks} />
            )}
            <div className="sk-metrics">
              {[
                [d.overdue, 'Terlambat'],
                [d.blocked, 'Terhambat'],
                [d.waiting, 'Ditinjau'],
                [d.overload, 'Kelebihan beban'],
              ].map(([n, label]) => (
                <span key={label}>
                  <b>{n}</b>
                  {label}
                </span>
              ))}
            </div>
            <details>
              <summary>Cara membaca angka</summary>
              <p>
                Progres dihitung dari status tugas utama.{' '}
                {d.subtasks > 0
                  ? d.subtaskVerified + ' dari ' + d.subtasks + ' subtugas terverifikasi. '
                  : ''}
                Tenggat, hambatan, dan tinjauan mencakup subtugas pada proyek berjalan. Satu tugas bisa
                masuk beberapa kategori.
              </p>
              <p>
                Beban menghitung orang yang melampaui kapasitas tujuh hari lintas proyek. Temuan
                menunjukkan kesesuaian catatan. Mutu hasil tetap perlu ditinjau.
              </p>
            </details>
          </div>
          {!scope && d.projects > 1 && (
            <details className="sk-item">
              <summary>
                <ChartNoAxesCombined size={17} />
                <span>Bandingkan {d.projects} proyek</span>
                <ChevronDown size={17} />
              </summary>
              {d.summaries.slice(0, showAll ? undefined : 6).map((p) => (
                <button type="button" className="sk-compare" key={p.id} onClick={() => setScope(p.id)}>
                  <span>
                    <strong>{p.name}</strong>
                    <small>{progress(p)}</small>
                  </span>
                  <ArrowUpRight size={16} />
                </button>
              ))}
              {!showAll && d.summaries.length > 6 && (
                <button type="button" className="text-link" onClick={() => expand(true)}>
                  Tampilkan semua
                </button>
              )}
            </details>
          )}
        </>
      )}
      {d.findings.length > 0 && (
        <>
          <div className="sk-filters">
            <div className="sk-filter">
              <Search size={17} />
              <input
                type="search"
                aria-label="Cari temuan"
                placeholder="Cari temuan"
                value={query}
                onChange={(e) => {
                  search(e.target.value)
                  limit(8)
                  notify('')
                  fallback('')
                }}
              />
            </div>
            <select
              aria-label="Jenis temuan"
              value={filter}
              onChange={(e) => {
                choose(e.target.value)
                limit(8)
                notify('')
                fallback('')
              }}
            >
              <option value="">Semua</option>
              {Object.entries(category).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div className="sk-options" role="group" aria-label="Jenis temuan">
            {[['', 'Semua'], ...Object.entries(category)].map(([k, label]) => (
              <button
                type="button"
                className="text-link"
                key={k}
                aria-pressed={filter === k}
                onClick={() => {
                  choose(k)
                  limit(8)
                  notify('')
                  fallback('')
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      )}
      <div role="status" className="sk-count">
        {findings.length
          ? findings.length + ' temuan'
          : d.findings.length
            ? 'Tidak ada yang cocok.'
            : 'Belum ada temuan yang bisa ditampilkan.'}
        {(query || filter) && (
          <button
            className="text-link"
            onClick={() => {
              choose('')
              search('')
              fallback('')
              notify('')
            }}
          >
            <X size={14} /> Hapus filter
          </button>
        )}
      </div>
      {findings.slice(0, count).map((f, i) => {
        const Icon = signs[f.kind]
        return (
          <details key={JSON.stringify([f.id, query, filter])} className="sk-item" open={i === 0}>
            <summary>
              <Icon className={'sk-' + f.kind} size={18} />
              <span>
                <small>
                  {[category[f.kind], area[f.area], !scope && f.projectName].filter(Boolean).join(' · ')}
                </small>
                {f.title}
              </span>
              <ChevronDown size={16} />
            </summary>
            <p>{f.detail}</p>
            <p>
              <b>Langkah berikutnya</b>
              <br />
              {f.next}
            </p>
            <Link label="Tinjau tindakan" action={findingAction(f, scope)} />
          </details>
        )
      })}
      {findings.length > count && (
        <button className="text-link" onClick={() => limit(count + 8)}>
          Tampilkan lagi ({findings.length - count})
        </button>
      )}
      {d.projects > 0 && (
        <div className="sk-tools">
          <button type="button" onClick={copy} className="btn">
            <Copy size={16} />
            Salin ringkasan
          </button>
          {prepare && (
            <button
              type="button"
              className="btn primary"
              aria-expanded={preview}
              onClick={() => show(!preview)}
            >
              Susun rencana
            </button>
          )}
        </div>
      )}
      {feedback && (
        <small role="status">
          {feedback} {findings.length > 10 ? 'Hanya 10 temuan pertama yang disertakan.' : ''}
        </small>
      )}
      {copyText && (
        <textarea
          aria-label="Ringkasan terpilih"
          readOnly
          value={copyText}
          onFocus={(e) => e.target.select()}
        />
      )}
      {prepare && preview && (
        <section className="sk-export">
          <strong>Periksa draf sebelum dikirim</strong>
          <p>{request}</p>
          <p className="small muted">
            Hanya angka ringkasan. Anda bisa menyuntingnya. Dattio baru menerima pesan setelah Anda
            menekan Kirim.
          </p>
          <button type="button" className="btn primary" onClick={() => prepare(request)}>
            Gunakan draf di obrolan baru
          </button>
        </section>
      )}
    </>
  )
}
export function KnowledgePanel({
  initial,
  prepare,
}: {
  initial: Focus
  prepare?: (msg: string) => void
}) {
  const { projects } = useApp()
  const [tab, select] = useState(initial.tab)
  const [scope, change] = useState(initial.scope)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0
  }, [tab, scope])
  return (
    <div className="sk-panel">
      <div className="sk-heading">
        <ShieldCheck size={21} />
        <h3>Smart Knowledge</h3>
        <small>Di perangkat</small>
      </div>
      <div className="sk-tabs" role="group" aria-label="Smart Knowledge">
        {tabs.map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            className="text-link"
            aria-pressed={key === tab}
            onClick={() => select(key)}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>
      <div
        ref={list}
        className="sk-content"
        key={tab}
        role="region"
        aria-label="Hasil Smart Knowledge"
        tabIndex={0}
      >
        {tab === 'guides' ? (
          <KnowledgeGuides />
        ) : tab === 'system' ? (
          <SystemCheck localOnly={!prepare} />
        ) : (
          <ProjectCheck
            key={scope ?? ''}
            scope={scope && projects.some((p) => p.id === scope) ? scope : undefined}
            setScope={change}
            prepare={prepare}
          />
        )}
      </div>
    </div>
  )
}
