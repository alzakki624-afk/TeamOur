import { ArrowUpRight, ListChecks } from 'lucide-react'
import { priority } from '../knowledge/answer'
import { isWritable } from '../work/workflow'
import { useApp } from '../app'
import { Conversation } from './Conversation'
import { chatScope } from './chatHistory'
import { counts } from '../dattio.mjs'
import { dateLabel } from '../model'
import { shared } from '../shared'
import { Sheet } from '../ui'
import '../styles/conversation.css'

export function Assistant() {
  const { db, me, close } = useApp()
  const scope = chatScope(me.id, db.id, shared)
  return (
    <Sheet title="Asisten TeamOur" onClose={close}>
      <Conversation
        key={scope}
        scope={scope}
        renderProject={(ask, localOnly) => <ProjectAdvice ask={ask} localOnly={localOnly} />}
      />
    </Sheet>
  )
}

function ProjectAdvice({ ask, localOnly }: { ask: () => void; localOnly: boolean }) {
  const { go, tasks, project, open, db } = useApp()
  const summary = counts(tasks)
  const next = project && isWritable(project) && !db.archived ? priority(tasks)[0] : undefined
  return (
    <div className="stack assistant-project">
      <h3>{project?.name ?? 'Belum ada proyek'}</h3>
      {tasks.length ? (
        <>
          <p>
            {summary.selesai} dari {summary.total} tugas terverifikasi · {summary.terhambat} terhambat ·{' '}
            {summary.ditinjau} ditinjau
          </p>
          {next && (
            <button className="card assistant-task" onClick={() => open('task', next.id)}>
              <ListChecks size={20} />
              <span>
                <small>Prioritas proyek</small>
                <strong>{next.title}</strong>
                <small>
                  {next.status} · {dateLabel(next.due)}
                </small>
              </span>
              <ArrowUpRight size={18} />
            </button>
          )}
          {project && !db.archived && (
            <>
              <p className="small muted">
                {localOnly
                  ? 'Mode lokal aktif. Tinjau hambatan dan prioritas melalui Smart Knowledge.'
                  : 'Kirim jumlah tugas per status ke Dattio untuk mendapatkan saran. Nama dan rincian tugas tetap di sini.'}
              </p>
              <button className="btn primary" onClick={ask}>
                {localOnly ? 'Periksa proyek' : 'Minta saran'}
              </button>
            </>
          )}
        </>
      ) : (
        <p className="muted">Pilih proyek yang sudah memiliki tugas untuk melihat prioritas.</p>
      )}
      <button className="btn ghost" onClick={() => go('projects')}>
        Lihat proyek
      </button>
    </div>
  )
}
