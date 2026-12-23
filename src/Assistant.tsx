import { useEffect, useRef, useState } from 'react'
import { Conversation } from './Conversation'
import './styles/conversation.css'
import { ArrowUpRight, ListChecks, MessagesSquare } from 'lucide-react'
import { useApp } from './app'
import { canManageProject, dateLabel } from './model'
import { api, shared } from './shared'
import { catalog, counts, requestAdvice } from './dattio.mjs'
import { Sheet } from './ui'

type Model = { name: string; available: boolean }
type Result = { model: string; text: string }

function Advice({ revision, projectId }: { revision?: string; projectId: string }) {
  const { tasks } = useApp()
  const [phase, change] = useState<'ready' | 'checking' | 'sending' | 'done'>('ready')
  const [model, choose] = useState('')
  const [reply, show] = useState<Result>()
  const [error, warn] = useState('')
  const key = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController | null>(null)
  const busy = phase === 'checking' || phase === 'sending'
  useEffect(() => () => pending.current?.abort(), [])
  async function ask() {
    if (busy) return
    warn('')
    const controller = new AbortController()
    pending.current = controller
    try {
      if (!model) {
        change('checking')
        const options = revision
          ? (await api<{ models: Model[] }>('project-advice-models', { revision, projectId })).models
          : (await catalog()).models.map((m) => ({ name: m.name, available: !!m.id }))
        const next = options.find((m) => m.available)
        if (controller.signal.aborted) return
        if (next) choose(next.name)
        else warn('Belum ada model yang cocok di katalog Dattio.')
        change('ready')
        return
      }
      const token = key.current?.value.trim()
      if (key.current) key.current.value = ''
      if (!revision && !token) {
        warn('Isi kunci Dattio untuk permintaan ini.')
        key.current?.focus()
        return
      }
      change('sending')
      const answer = revision
        ? await api<Result>('project-advice', { revision, projectId, model })
        : await requestAdvice(
            'Jumlah tugas proyek saat ini per status ' + JSON.stringify(counts(tasks)),
            {
              name: model,
              token: token!,
              request: (input, init) =>
                fetch(input, {
                  ...init,
                  signal: AbortSignal.any([controller.signal, init?.signal ?? controller.signal]),
                }),
            },
          )
      show(answer)
      change('done')
    } catch (e) {
      if (controller.signal.aborted) return
      warn(
        revision && e instanceof Error && e.name === 'Error'
          ? e.message
          : model
            ? 'Saran belum diterima. Periksa koneksi, kunci, dan kuota Dattio.'
            : 'Katalog Dattio belum dapat dibuka. Periksa koneksi dan coba lagi.',
      )
      change('ready')
    }
  }
  return (
    <section className="stack" aria-busy={busy}>
      <h3>{model || 'Saran dari Dattio'}</h3>
      {reply ? (
        <p role="status">{reply.text}</p>
      ) : (
        <>
          <p className="small muted">
            {!model
              ? 'Periksa model yang tersedia tanpa mengirim data proyek.'
              : 'Hanya jumlah tugas per status yang dikirim. Permintaan menggunakan kuota Dattio.'}
          </p>
          {model && !revision && (
            <label className="field">
              Kunci Dattio pribadi
              <input
                ref={key}
                disabled={busy}
                type="password"
                autoComplete="off"
                spellCheck={false}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void ask()
                }}
                placeholder="Masukkan untuk sekali pakai"
              />
              <small className="muted">
                Dikirim langsung ke Dattio dan tidak disimpan oleh TeamOur.
              </small>
            </label>
          )}
          {!!error && (
            <>
              <p role="alert" className="error">
                {error}
              </p>
              {model && (
                <button
                  className="text-link"
                  disabled={busy}
                  onClick={() => {
                    if (key.current) key.current.value = ''
                    warn('')
                    choose('')
                  }}
                >
                  Pilih ulang dari katalog
                </button>
              )}
            </>
          )}
          <button className="btn primary" disabled={busy} onClick={ask}>
            {phase === 'checking'
              ? 'Memeriksa model…'
              : phase === 'sending'
                ? 'Menyiapkan saran…'
                : model
                  ? 'Kirim hitungan dan minta saran'
                  : 'Periksa model Dattio'}
          </button>
        </>
      )}
    </section>
  )
}

export function Assistant() {
  const { close, me, db, project } = useApp()
  const [chat, setChat] = useState(true)
  return (
    <Sheet title="Asisten TeamOur" onClose={close}>
      <div className="stack assistant" key={JSON.stringify([db.id, me.id, project?.id])}>
        <div className="tabs" role="group" aria-label="Mode asisten">
          <button aria-pressed={chat} onClick={() => setChat(true)}>
            <MessagesSquare size={16} />
            Percakapan
          </button>
          <button aria-pressed={!chat} onClick={() => setChat(false)}>
            <ListChecks size={16} />
            Proyek
          </button>
        </div>
        <div hidden={!chat}>
          <Conversation visible={chat} />
        </div>
        {!chat && <ProjectAdvice />}
      </div>
    </Sheet>
  )
}

function ProjectAdvice() {
  const { go, tasks, db, me, project, open, adviceRevision, canManage } = useApp()
  const summary = counts(tasks)
  const rank = ['Terhambat', 'Perlu revisi', 'Ditinjau']
  const priority = (status: string) => (rank.includes(status) ? rank.indexOf(status) : rank.length)
  const next = tasks
    .filter((t) => t.status !== 'Terverifikasi')
    .sort((a, b) => priority(a.status) - priority(b.status) || a.due.localeCompare(b.due))[0]
  const allowed =
    project &&
    !db.archived &&
    (!shared || (canManage && canManageProject(me, project) && adviceRevision))
  return (
    <div className="stack assistant">
      <h3>{project?.name ?? 'Belum ada proyek'}</h3>
      {tasks.length ? (
        <>
          <p className="muted">
            {summary.selesai} dari {summary.total} tugas terverifikasi · {summary.terhambat} terhambat ·{' '}
            {summary.ditinjau} ditinjau
          </p>
          {next && (
            <button className="card assistant-task" onClick={() => open('task', next.id)}>
              <ListChecks size={20} />
              <span>
                <small>Prioritas saat ini</small>
                <strong>{next.title}</strong>
                <small>
                  {next.status} · {dateLabel(next.due)}
                </small>
              </span>
              <ArrowUpRight size={18} />
            </button>
          )}
          {allowed ? (
            <Advice
              key={project.id + (adviceRevision ?? '') + JSON.stringify(summary)}
              revision={adviceRevision}
              projectId={project.id}
            />
          ) : (
            <p className="muted small">
              Saran Dattio tersedia bagi pengelola jika layanan diaktifkan pada ruang kerja aktif.
            </p>
          )}
        </>
      ) : (
        <p className="muted">
          Pilih proyek yang sudah memiliki tugas untuk melihat prioritas dan meminta saran.
        </p>
      )}
      <button className="btn ghost" onClick={() => go('projects')}>
        Lihat proyek
      </button>
    </div>
  )
}
