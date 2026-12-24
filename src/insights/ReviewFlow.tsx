import { useEffect, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { useApp } from '../app'
import { dateLabel, type Evidence, type Project } from '../model'
import { Sheet } from '../ui'
import { isWritable } from '../work/workflow'
import { actionDue } from './engine'
import { eventActors, timestamp } from './reporting'
import { elapsed, reviewTiming } from './reviewTiming'
import { ReviewSimulation } from './ReviewSimulation'

export function ReviewFlow({ project, onClose }: { project: Project; onClose: () => void }) {
  const { db, tasks, me, go } = useApp()
  const [now, setNow] = useState(Date.now)
  const [limit, setLimit] = useState(8)
  const [queueLimit, setQueueLimit] = useState(8)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const { history, median, queue, joint } = reviewTiming(project, tasks, db.evidence, !!db.archived, now)
  const [groupLimit, setGroupLimit] = useState(4)
  const [simulating, setSimulating] = useState(false)
  const pending = new Map(queue.map((row) => [row.item.id, row]))
  const name = eventActors(db)
  const writable = !db.archived && isWritable(project)
  function show(item: Evidence) {
    go('evidence', item.taskId + '~' + item.id)
  }
  return (
    <Sheet title="Waktu tinjauan" onClose={onClose}>
      <p className="small muted">
        {project.name} · {timestamp(now)}
      </p>
      <div className="ins-cause">
        <strong>
          {median === undefined ? 'Belum ada durasi keputusan' : 'Median ' + elapsed(median)}
        </strong>
        <span className="small">
          {history.length} keputusan terukur · {queue.length} kiriman menunggu
        </span>
      </div>
      {writable && (joint.length > 0 || queue.some((row) => row.next.length)) && (
        <details className="ins-history-list" onToggle={(e) => setSimulating(e.currentTarget.open)}>
          <summary>Simulasi giliran</summary>
          {simulating && <ReviewSimulation queue={queue} joint={joint} show={show} />}
        </details>
      )}
      {joint.length > 0 && (
        <details className="ins-history-list">
          <summary>Menunggu beberapa keputusan ({joint.length})</summary>
          <div className="stack">
            <p className="small muted">
              Setiap tugas di bawah ini siap dilanjutkan bila semua bukti terkait disetujui. Periksa tiap
              versi secara terpisah.
            </p>
            {joint.slice(0, groupLimit).map(({ task, items }) => (
              <section key={task.id} className="stack">
                <h3>{task.title}</h3>
                <small>
                  Tenggat {dateLabel(task.due)} · {items.length} tinjauan
                </small>
                {items.map((item) => {
                  const row = pending.get(item.id)!
                  return (
                    <button key={item.id} className="ins-plan" onClick={() => show(item)}>
                      <span>
                        <strong>{row.task.title}</strong>
                        <small>
                          {row.reviewer === me.id ? 'Giliran Anda' : 'Peninjau ' + name(row.reviewer)}
                        </small>
                      </span>
                      <ChevronRight aria-hidden />
                    </button>
                  )
                })}
              </section>
            ))}
            {joint.length > groupLimit && (
              <button className="btn" onClick={() => setGroupLimit(groupLimit + 4)}>
                Lihat tugas lainnya
              </button>
            )}
          </div>
        </details>
      )}
      {queue.length > 0 && (
        <>
          <h3>{writable ? 'Perlu ditinjau' : 'Kiriman tertunda'}</h3>
          {!writable && (
            <p className="small muted">Hanya baca. Durasi mencakup waktu proyek tidak aktif.</p>
          )}
          {writable && queue.length > 1 && (
            <p className="small muted">
              Dahulukan yang lewat tenggat, lalu yang membuka paling banyak tugas, lalu yang paling lama
              menunggu.
            </p>
          )}
          {queue.slice(0, queueLimit).map(({ task, reviewer, item, next, duration, late }) => (
            <button className="ins-plan" key={item.id} onClick={() => show(item)}>
              <span>
                <strong>{task.title}</strong>
                <span>
                  {writable && reviewer === me.id ? 'Giliran Anda' : 'Peninjau ' + name(reviewer)} ·{' '}
                  {duration === undefined ? 'Durasi belum tersedia' : 'Menunggu ' + elapsed(duration)}
                </span>
                <small>
                  {late ? 'Lewat tenggat ' : 'Tenggat '}
                  {dateLabel(actionDue(task))}
                  {writable &&
                    median !== undefined &&
                    duration !== undefined &&
                    duration - median >= 60_000 &&
                    ' · ' + elapsed(duration - median) + ' di atas median'}
                </small>
                {next.length > 0 && (
                  <small>
                    Jika diterima, {next.length} tugas siap hari ini.{' '}
                    {next
                      .slice(0, 3)
                      .map((row) => row.title + ' (' + name(row.assignee) + ')')
                      .join(', ')}
                    {next.length > 3 && ' dan ' + (next.length - 3) + ' lainnya'}.
                  </small>
                )}
                <strong className="small">Buka bukti</strong>
              </span>
              <ChevronRight />
            </button>
          ))}
          {queue.length > queueLimit && (
            <button className="btn" onClick={() => setQueueLimit(queueLimit + 8)}>
              Lihat kiriman lainnya
            </button>
          )}
        </>
      )}
      <details className="ins-history-list" open={queue.length === 0}>
        <summary>Cara menghitung dan riwayat</summary>
        <div className="stack">
          <p className="small">
            Durasi dihitung sejak tiap versi dikirim hingga keputusan pertama atau sampai sekarang jika
            masih menunggu. Waktu di luar jam kerja ikut dihitung. Median memakai nilai tengah durasi
            keputusan yang memiliki waktu valid.
          </p>
          <p className="small">
            Tugas siap bila semua prasyarat dan subtugasnya tuntas setelah persetujuan, tanggal mulai
            sudah tiba, dan tidak ada hambatan lain yang tercatat.
          </p>
          {history.slice(0, limit).map(({ task, item, end, duration }) => (
            <button className="ins-plan" key={item.id} onClick={() => show(item)}>
              <span>
                <strong>
                  {task.title} · {elapsed(duration)}
                </strong>
                <small>Dikirim {timestamp(item.at)}</small>
                <small>
                  {item.correctedAt ? 'Diterima' : item.status} · {timestamp(end)}
                </small>
                {item.correctedAt && <small>Dikoreksi {timestamp(item.correctedAt)}</small>}
              </span>
              <ChevronRight />
            </button>
          ))}
          {history.length > limit && (
            <button className="btn" onClick={() => setLimit(limit + 8)}>
              Lihat keputusan lainnya
            </button>
          )}
        </div>
      </details>
    </Sheet>
  )
}
