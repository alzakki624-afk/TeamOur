import { useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  ClipboardList,
  History,
  Search,
  Plus,
  Check,
  ClipboardCopy,
  LockKeyhole,
  Wrench,
} from 'lucide-react'
import { useApp } from '../app'
import { uid, canCreateProject, canManageProject, type Project } from '../model'
import { useWorkspaceRecords } from '../useWorkspaceRecords'
import { business } from './business'
import { organization } from './organization'
import { education } from './education'
import { quality } from './quality'
import { services } from './services'
import { general } from './general'
import { Fields, Facts } from './fields'
import { FollowUp } from './FollowUp'
import {
  type Action,
  type Answer,
  type Case,
  type Context,
  type Data,
  type Entry,
  type Outcome,
  type Tool,
  apply,
  defaults,
  norm,
  run,
  managerOnly,
  validAnswer,
  validCase,
  canStartFollowUp,
} from './engine'
import './operations.css'

export const groups = [
  { name: 'Usaha', tools: business },
  { name: 'Organisasi', tools: organization },
  { name: 'Pendidikan', tools: education },
  { name: 'Mutu dan beban', tools: quality },
  { name: 'Layanan', tools: services },
  { name: 'Umum', tools: general },
]
export const operations = groups.flatMap((group) => group.tools)
const displayDate = (at: number) =>
  new Date(at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
function explain(error: unknown) {
  return error instanceof Error && error.name === 'Error'
    ? error.message
    : 'Periksa kembali isi catatan. Ada data yang belum dapat dibaca.'
}
function evaluate(tool: Tool, context: Context): { result?: Outcome; error?: string } {
  try {
    return { result: run(tool, context) }
  } catch (error) {
    return { error: explain(error) }
  }
}

export function OperationsPanel() {
  const { project, projects, open, me, db } = useApp()
  const list = projects.filter((p) => p.status !== 'Diarsipkan')
  const [selected, setSelected] = useState(project?.id)
  const chosen = list.find((p) => p.id === selected) ?? list[0]
  if (!chosen)
    return (
      <div className="op-panel">
        <h3>Siapkan proyek terlebih dahulu</h3>
        <p>Catatan operasional disimpan di proyek agar hanya anggota terkait yang dapat membukanya.</p>
        {canCreateProject(me, db) && (
          <button type="button" className="btn primary" onClick={() => open('create-project')}>
            <Plus size={16} />
            Buat proyek
          </button>
        )}
      </div>
    )
  return (
    <section aria-label="Operasional proyek" className="op-panel">
      <label className="op-field">
        <span>Proyek</span>
        <select value={chosen.id} onChange={(e) => setSelected(e.target.value)}>
          {list.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <Workspace project={chosen} key={chosen.id} />
    </section>
  )
}

function Workspace({ project }: { project: Project }) {
  const { me, db, toast } = useApp()
  const store = useWorkspaceRecords<Case>('operations', project.id)
  const manager = canManageProject(me, project)
  const [tab, setTab] = useState(manager ? 'Alat' : 'Catatan')
  const [group, setGroup] = useState<string>(manager ? (db.type ?? 'Umum') : 'Semua')
  const [query, setQuery] = useState('')
  const [view, setView] = useState<{ kind: string; id?: string }>()
  const [limit, setLimit] = useState(8)
  const heading = useRef<HTMLButtonElement>(null)
  const tool = operations.find((t) => t.id === view?.kind)
  const records = useMemo(() => store.records.filter((r) => validCase(r.value)), [store.records])
  const current = records.find((r) => r.id === view?.id)
  const search = norm(query)
  function navigate(next?: typeof view) {
    setView(next)
    requestAnimationFrame(() => heading.current?.focus())
  }
  if (tool && (!view?.id || current)) {
    return (
      <>
        <button
          type="button"
          ref={heading}
          className="op-back"
          onClick={() => {
            if (current) {
              setTab('Catatan')
              setQuery('')
              setGroup('Semua')
            }
            navigate()
          }}
        >
          <ArrowLeft size={16} />
          {current ? 'Catatan' : tab}
        </button>
        <Editor
          key={view?.id ?? tool.id}
          project={project}
          tool={tool}
          current={current}
          others={records.filter((r) => r.id !== current?.id)}
          manager={manager}
          editable={store.canEdit}
          persist={(item, id) => {
            if (JSON.stringify(item).length > 32768) {
              toast('Catatan terlalu panjang. Kurangi isi sebelum menyimpan.', true)
              return false
            }
            const next = id ?? uid()
            if (!store.put(item, next)) return false
            if (!id) navigate({ kind: tool.id, id: next })
            toast('Catatan operasional tersimpan.')
            return true
          }}
          create={() => navigate({ kind: tool.id })}
        />
      </>
    )
  }
  const match = (value: string) => norm(value).includes(search)
  const enabled = groups.filter((g) => g.name === group || group === 'Semua').flatMap((g) => g.tools)
  const tools = enabled.filter((t) => match(t.name + ' ' + t.purpose))
  const list = records
    .filter((r) => enabled.some((t) => t.id === r.value.kind && match(t.name + ' ' + r.value.title)))
    .sort((a, b) => b.updatedAt - a.updatedAt)
  const count = tab === 'Alat' ? tools.length : list.length
  return (
    <>
      <div className="tabs op-tabs">
        {['Alat', 'Catatan'].map((label, i) => (
          <button
            key={label}
            ref={tab === label ? heading : undefined}
            type="button"
            aria-pressed={tab === label}
            onClick={() => {
              setTab(label)
              setLimit(8)
              setGroup('Semua')
              setQuery('')
            }}
          >
            {i ? <History size={16} /> : <Wrench size={16} />}
            {label}
            {i ? ' (' + store.records.length + ')' : ''}
          </button>
        ))}
      </div>
      <div className="op-grid">
        <label className="op-field">
          <span>Kebutuhan</span>
          <select
            value={group}
            onChange={(e) => {
              setGroup(e.target.value)
              setLimit(8)
            }}
          >
            {['Semua', ...groups.map((g) => g.name)].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="op-field">
          <span>
            <Search size={14} /> Pencarian
          </span>
          <input
            type="search"
            value={query}
            placeholder={tab === 'Alat' ? 'Cari alat di semua kategori' : 'Cari catatan'}
            onChange={(e) => {
              setQuery(e.target.value)
              setGroup('Semua')
              setLimit(8)
            }}
          />
        </label>
      </div>
      {!manager && <p>Pengelola memulai kegiatan. Buka catatan untuk mengirim tanggapan Anda.</p>}
      <div className="op-list">
        {tab === 'Alat'
          ? tools.slice(0, limit).map((t) => (
              <button key={t.id} type="button" onClick={() => navigate({ kind: t.id })}>
                <span>
                  <strong>{t.name}</strong>
                  <small>{t.purpose}</small>
                </span>
                <ChevronRight size={17} />
              </button>
            ))
          : list.slice(0, limit).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => navigate({ kind: r.value.kind, id: r.id })}
              >
                <span>
                  <strong>{r.value.title}</strong>
                  <small>
                    {operations.find((t) => t.id === r.value.kind)?.name} · {displayDate(r.updatedAt)}
                  </small>
                </span>
                <ChevronRight size={17} />
              </button>
            ))}
        {!count && (
          <div className="op-empty">
            <strong>
              {query || group !== 'Semua' ? 'Tidak ada hasil yang cocok' : 'Belum ada catatan'}
            </strong>
            {query || group !== 'Semua' ? (
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  setQuery('')
                  setGroup('Semua')
                }}
              >
                Hapus filter
              </button>
            ) : (
              <button type="button" className="btn ghost" onClick={() => setTab('Alat')}>
                Lihat alat
              </button>
            )}
          </div>
        )}
      </div>
      {count > limit && (
        <button type="button" className="btn" onClick={() => setLimit((n) => n + 8)}>
          Lihat lainnya ({count - limit})
        </button>
      )}
    </>
  )
}

interface Props {
  project: Project
  tool: Tool
  current?: Entry
  others: Entry[]
  manager: boolean
  editable: boolean
  persist: (data: Case, id?: string) => boolean
  create: () => void
}
function Editor({ project, tool, current, others, manager, editable, persist, create }: Props) {
  const { me, db, toast, open } = useApp()
  const responses = useWorkspaceRecords<Answer>('operations-response', project.id)
  const [draft, setDraft] = useState<Case>(() => ({
    kind: tool.id,
    input: defaults(tool.fields),
    title: '',
    log: [],
    ...(managerOnly.has(tool.id) ? { audience: 'managers' as const } : {}),
  }))
  const [active, setActive] = useState<Action>()
  const revisionAtOpen = useRef('')
  const [issue, setIssue] = useState('')
  const [checked, check] = useState(false)

  const replies = useMemo(() => {
    const seen = new Set<string>()
    return responses.records
      .filter((r) => validAnswer(r.value) && r.value.caseId === current?.id)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .filter((r) => {
        const token = JSON.stringify([r.by, r.value.key])
        if (seen.has(token)) return false
        seen.add(token)
        return true
      })
  }, [responses.records, current?.id])
  const item = current?.value ?? draft
  const tasks = db.tasks.filter((t) => t.projectId === project.id)
  const context: Context = {
    id: current?.id ?? '',
    input: item.input,
    item,
    log: item.log,
    other: others.map((o) => o.value),
    replies,
    actor: me.id,
    manager,
    tasks,
  }
  const outcome = evaluate(tool, context)
  const available = (outcome.result?.actions ?? []).filter((a) =>
    a.private ? responses.canEdit : editable,
  )
  const action = available.find((a) => a.key === active?.key && a.label === active.label)
  const revision = JSON.stringify([item.log.length, replies.map((r) => [r.id, r.updatedAt])])
  const ownReplies = replies.filter((r) => r.by === me.id)
  const mine = action && ownReplies.find((r) => r.value.key === action.key)
  const linked = tasks.find((t) => t.id === item.taskId)
  const canStart = editable && project.status !== 'Selesai' && canStartFollowUp(item)
  const applyStep = (action: Action, data: Data) => {
    try {
      setIssue('')
      if (revisionAtOpen.current !== revision) {
        setIssue('Ada tanggapan baru. Tutup tindakan dan periksa lagi pilihan Anda.')
        return
      }
      const result = apply(action, data)
      if (action.private) {
        if (!current) return
        if (
          responses.put(
            { caseId: current.id, key: action.key, label: action.label, data: result },
            mine?.id,
          )
        ) {
          toast('Tanggapan Anda tersimpan.')
          setActive(undefined)
        }
      } else {
        const next = {
          ...item,
          log: [...item.log, { at: Date.now(), key: action.key, title: action.label, data: result }],
        }
        if (persist(next, current?.id)) setActive(undefined)
      }
    } catch (error) {
      setIssue(explain(error))
    }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    check(true)
    if (!outcome.result || !draft.title.trim() || !editable) return
    persist({ ...draft, title: draft.title.trim() })
  }
  const copy = async () => {
    try {
      const lines = [item.title, tool.name, outcome.result?.headline, ...(outcome.result?.notes ?? [])]
      await navigator.clipboard.writeText(lines.join('\n'))
      toast('Ringkasan disalin.')
    } catch {
      toast('Salin teks ringkasan secara manual.', true)
    }
  }
  return (
    <>
      <div className="op-heading">
        <h3>{current ? item.title : tool.name}</h3>
        <p>{current ? tool.name : tool.purpose}</p>
      </div>
      {!current && (
        <form className="op-stack" onSubmit={submit}>
          <label className="op-field">
            <span>Nama catatan</span>
            <input
              value={draft.title}
              maxLength={90}
              placeholder={'Misalnya ' + project.name + ' - ' + tool.name.toLocaleLowerCase('id-ID')}
              required
              pattern=".*\S.*"
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </label>
          <Fields
            fields={tool.fields}
            data={draft.input}
            change={(input) => {
              check(false)
              setDraft({ ...draft, input })
            }}
          />
          {!!tasks.length && (
            <label className="op-field">
              <span>Tugas terkait (opsional)</span>
              <select
                value={draft.taskId ?? ''}
                onChange={(e) => setDraft({ ...draft, taskId: e.target.value })}
              >
                <option value="">Tanpa tautan</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {outcome.result && <Summary outcome={outcome.result} />}
          {checked && outcome.error && <p role="alert">{outcome.error}</p>}
          {editable ? (
            <>
              <p>
                {item.audience === 'managers'
                  ? 'Hanya pemilik dan pengelola proyek yang dapat melihat catatan ini.'
                  : 'Terlihat oleh anggota proyek.'}{' '}
                Gunakan kode pengganti nama pelanggan dan hanya cantumkan data yang boleh dibagikan.
              </p>
              <button className="btn primary" type="submit">
                <Check size={16} />
                Simpan dan lanjutkan
              </button>
            </>
          ) : (
            <>
              <p>Hanya pengelola yang dapat menyimpan catatan baru.</p>
              <button className="btn primary" type="submit">
                Periksa masukan
              </button>
            </>
          )}
        </form>
      )}
      {current && (
        <>
          {outcome.result ? <Summary outcome={outcome.result} /> : <p role="alert">{outcome.error}</p>}
          {available.length > 0 && (
            <section className="op-stack">
              <h4>Tindak lanjut</h4>
              <div className="op-actions">
                {available.map((a, i) => (
                  <button
                    key={a.key + a.label}
                    type="button"
                    aria-expanded={action === a}
                    className={'btn ' + (action === a || (!action && !i) ? 'primary' : '')}
                    onClick={() => {
                      setIssue('')
                      revisionAtOpen.current = revision
                      setActive(action === a ? undefined : a)
                    }}
                  >
                    {a.private && <LockKeyhole size={14} />}
                    {a.label}
                  </button>
                ))}
              </div>
              {action && (
                <ActionForm
                  key={action.key + action.label}
                  action={action}
                  mine={mine?.value.data}
                  issue={issue}
                  submit={(data) => applyStep(action, data)}
                  onWithdraw={
                    mine && action.key === 'pledge'
                      ? () => {
                          if (responses.remove(mine.id)) {
                            setActive(undefined)
                            toast('Kesediaan ditarik.')
                          }
                        }
                      : undefined
                  }
                />
              )}
            </section>
          )}
          {!!ownReplies.length && (
            <details className="op-details">
              <summary>Tanggapan saya ({ownReplies.length})</summary>
              {ownReplies.map(({ value, updatedAt, id }) => (
                <div className="op-event" key={id}>
                  <strong>{typeof value.label === 'string' ? value.label : 'Tanggapan Anda'}</strong>
                  <small>{displayDate(updatedAt)}</small>
                  <p>
                    {Object.values(value.data)
                      .map((v) =>
                        typeof v === 'string' ? v : v.flatMap((row) => Object.values(row)).join(', '),
                      )
                      .join(' · ')}
                  </p>
                </div>
              ))}
            </details>
          )}
          <details className="op-details">
            <summary>Data awal dan riwayat ({item.log.length})</summary>
            <Facts data={item.input} fields={tool.fields} />
            {item.log.map((entry, i) => (
              <div className="op-event" key={i}>
                <strong>{entry.title}</strong>
                <small>{displayDate(entry.at)}</small>
                <p>
                  {Object.entries(entry.data)
                    .filter(([key]) => key !== 'id')
                    .map(([, value]) =>
                      typeof value === 'string'
                        ? value
                        : value.map((r) => Object.values(r).join(' ')).join(', '),
                    )
                    .join(' · ')}
                </p>
              </div>
            ))}
          </details>
          {linked ? (
            <button className="btn" type="button" onClick={() => open('task', linked.id)}>
              <ClipboardList size={15} />
              {linked.title}
            </button>
          ) : (
            canStart && <FollowUp project={project} entry={current} tool={tool} />
          )}
          <div className="op-actions">
            {outcome.result && !replies.length && (
              <button className="btn ghost" type="button" onClick={copy}>
                <ClipboardCopy size={15} />
                Salin ringkasan
              </button>
            )}
            {editable && (
              <button type="button" className="btn ghost" onClick={create}>
                <Plus size={15} />
                Catatan baru
              </button>
            )}
          </div>
        </>
      )}
    </>
  )
}

function Summary({ outcome }: { outcome: Outcome }) {
  return (
    <div className="op-result">
      <strong>{outcome.headline}</strong>
      {!!outcome.notes.length && (
        <ul>
          {outcome.notes.map((note, i) => (
            <li key={i}>{note}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ActionForm({
  action,
  mine,
  issue,
  submit,
  onWithdraw,
}: {
  action: Action
  mine?: Data
  issue: string
  submit: (data: Data) => void
  onWithdraw?: () => void
}) {
  const [data, change] = useState(() => mine ?? defaults(action.fields))
  return (
    <form
      className="op-step op-stack"
      onSubmit={(e) => {
        e.preventDefault()
        submit(data)
      }}
    >
      <strong>{action.label}</strong>
      {action.private && (
        <p>
          {mine ? 'Ini akan memperbarui jawaban Anda. ' : ''}Hanya Anda dan pengelola yang dapat membuka
          jawaban asli.
        </p>
      )}
      <Fields fields={action.fields} data={data} change={change} />
      {issue && <p role="alert">{issue}</p>}
      <div className="op-actions">
        <button className="btn primary" type="submit">
          {action.private ? 'Kirim tanggapan' : 'Konfirmasi'}
        </button>
        {onWithdraw && (
          <button type="button" className="btn ghost" onClick={onWithdraw}>
            Tarik kesediaan
          </button>
        )}
      </div>
    </form>
  )
}
