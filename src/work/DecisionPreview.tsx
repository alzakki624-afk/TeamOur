import { ArrowRight, CornerDownRight } from 'lucide-react'
import { useApp } from '../app'
import { decisionImpact } from '../insights/decisionImpact'
import { dateLabel, type Project, type Task } from '../model'
import './decision.css'

export function DecisionPreview({
  project,
  task,
  version,
}: {
  project: Project
  task: Task
  version: number
}) {
  const { db } = useApp()
  const { before, after, next } = decisionImpact(project, db.tasks, task.id)
  const names = new Map(db.users.map((u) => [u.id, u.name]))
  const rows = next.map(({ task: target, ready, other, later }) => {
    const reasons = [
      target.status === 'Terhambat' && 'Ada hambatan',
      other > 0 && 'Menunggu ' + other + ' syarat lagi',
      later && 'Mulai ' + dateLabel(later),
    ].filter(Boolean)
    return (
      <li key={target.id}>
        <CornerDownRight size={15} aria-hidden />
        <div>
          <b>{target.title}</b> · {names.get(target.assignee) ?? 'Belum ditugaskan'}
          <div className={ready ? 'check-ready' : 'muted'}>
            {ready ? 'Siap hari ini' : reasons.join(' · ') || 'Belum siap'}
          </div>
        </div>
      </li>
    )
  })
  return (
    <div className="decision-preview small">
      <div role="status">
        <strong>
          Setujui {task.title} versi {version}?
        </strong>
        <div>
          Tugas akan dikunci.{' '}
          {task.parentId ? 'Subtugas ini tidak menambah persentase proyek.' : 'Progres terverifikasi'}
        </div>
        {!task.parentId && (
          <div className="decision-delta">
            {before.progress}% <ArrowRight aria-label="menjadi" size={16} /> <b>{after.progress}%</b>
            <span>
              ({after.verified} dari {after.total} tugas utama)
            </span>
          </div>
        )}
        {!!next.length && (
          <div>
            {next.filter((t) => t.ready).length} dari {next.length} tugas terkait siap hari ini.
          </div>
        )}
      </div>
      {rows.length > 0 && <ul>{rows.slice(0, 3)}</ul>}
      {rows.length > 3 && (
        <details>
          <summary>Lihat {rows.length - 3} tugas lainnya</summary>
          <ul>{rows.slice(3)}</ul>
        </details>
      )}
    </div>
  )
}
