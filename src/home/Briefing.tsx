import { useState, type ReactNode } from 'react'
import { ArrowUpRight, Plus, FolderKanban, Users, ShieldAlert, PanelsTopLeft } from 'lucide-react'
import { useApp } from '../app'
import { ActivityGraph, chartMemory } from './ActivityGraph'
import { activityTarget } from '../community/inbox'
import { ProjectPicker } from '../ui'
import { useGlassSelection } from '../display/useGlassSelection'
import '../styles/briefing.css'

type View = 'work' | 'summary' | 'activity'
export function Briefing({
  name,
  title,
  cta,
  act,
  create,
  queue,
  summary,
  activity,
  progress,
  total,
  done,
  plan,
  blocked,
  changeView,
}: {
  name: string
  title: string
  cta: string
  act: () => void
  changeView: () => void
  create: boolean
  queue: ReactNode
  summary: ReactNode
  activity: ReactNode
  progress: number
  total: number
  done: number
  plan: number
  blocked: number
}) {
  const [view, show] = useState<View>('work')
  const selection = useGlassSelection(view)
  const { db, me, project, open, go, events } = useApp()
  if (!project) return null
  const chartKey = chartMemory(db.id, me.id, project.id)
  const choices = [
    ['work', 'Tindakan'],
    ['summary', 'Ringkasan'],
    ['activity', 'Aktivitas'],
  ] as const
  return (
    <>
      <div className="phone-project">
        <ProjectPicker />
        {create && (
          <button className="btn" onClick={() => go('board', project.id)}>
            <FolderKanban size={16} /> Papan
          </button>
        )}
      </div>
      <div className="brief-lead glass">
        <button onClick={() => go('board', project.id)}>
          <span className="stat-icon">
            <FolderKanban size={21} />
          </span>
          <span>
            <strong>{total}</strong>Tugas
          </span>
        </button>
        <button onClick={() => go('members', project.id)}>
          <span className="stat-icon">
            <Users size={21} />
          </span>
          <span>
            <strong>{project.members.length}</strong>Anggota
          </span>
        </button>
        <button onClick={() => open('search', 'blocked')}>
          <span className="stat-icon">
            <ShieldAlert size={21} />
          </span>
          <span>
            <strong>{blocked}</strong>Terhambat
          </span>
        </button>
      </div>
      <aside className="brief-panel glass" aria-label="Progres proyek">
        <div className="progress-top">
          <h1>Halo, {name}</h1>
          <button
            className="text-link switch-brief"
            onClick={changeView}
            title="Beralih ke beranda lengkap"
          >
            <PanelsTopLeft size={16} /> Lengkap
          </button>
        </div>
        <div className="progress-hero">
          <button className="score-link" title="Buka laporan" onClick={() => go('reports', project.id)}>
            <strong>{total ? progress + '%' : '0'}</strong>
            <span>{total ? done + ' dari ' + total + ' tugas selesai' : 'Belum ada tugas'}</span>
            <span className="sr-only">Buka laporan</span>
          </button>
          <img aria-hidden="true" alt="" width="126" height="99" src="./checklist.svg" />
        </div>
        {!!total && (
          <div className="progress-pair">
            <div>
              <span>
                {progress === plan
                  ? 'Sesuai target'
                  : progress > plan
                    ? 'Di atas target'
                    : 'Di bawah target'}
                {progress !== plan && <b>Target {plan}%</b>}
              </span>
              <i className="plan-track" aria-hidden="true">
                <i style={{ width: Math.max(0, Math.min(100, progress)) + '%' }} />
                <em style={{ left: 'clamp(0px, ' + plan + '%, 100% - 2px)' }} />
              </i>
            </div>
          </div>
        )}
        <div className="brief-priority">
          <span>{title}</span>
          <button className="text-link" onClick={act}>
            {cta}
            <ArrowUpRight size={15} />
          </button>
        </div>
        {create ? (
          <button className="btn primary" onClick={() => open('create-task', project.id)}>
            <Plus size={18} />
            Buat tugas
          </button>
        ) : (
          <button className="btn primary" onClick={() => go('board', project.id)}>
            Papan proyek <ArrowUpRight size={17} />
          </button>
        )}
      </aside>
      <ActivityGraph
        key={chartKey}
        memory={chartKey}
        events={events}
        projectId={project.id}
        onDate={(date) => go('activity', activityTarget(date, db.id, project.id))}
      />
      <section className="brief-table glass">
        <div className="brief-nav" role="group" aria-label="Bagian beranda">
          {choices.map(([id, label]) => (
            <button
              type="button"
              key={id}
              aria-pressed={view === id}
              aria-controls="brief-content"
              onClick={() => show(id)}
            >
              {view === id && <span className="glass-lens" aria-hidden="true" ref={selection} />}
              {label}
            </button>
          ))}
        </div>
        <div id="brief-content" data-panel={view}>
          {view === 'work' ? queue : view === 'summary' ? summary : activity}
        </div>
      </section>
    </>
  )
}
