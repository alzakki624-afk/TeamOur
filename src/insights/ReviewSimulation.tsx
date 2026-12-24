import { useRef, useState } from 'react'
import { ChevronRight, CalendarClock, UsersRound } from 'lucide-react'
import { useApp } from '../app'
import { dateLabel, formatHours, today, type Evidence } from '../model'
import { eventActors } from './reporting'
import { handoffLoad, reviewPlan, type Focus } from './reviewPlan'
import './simulation.css'

type Props = Parameters<typeof reviewPlan>[0] & { show: (item: Evidence) => void }

export function ReviewSimulation({ queue, joint, show }: Props) {
  const { db, me } = useApp()
  const name = eventActors(db)
  const [focus, setFocus] = useState<Focus>('deadline')
  const [slots, setSlots] = useState(2)
  const [excluded, setExcluded] = useState('')
  const result = useRef<HTMLDivElement>(null)
  function changeExclusion(id: string) {
    setExcluded(id)
    requestAnimationFrame(() => result.current?.focus())
  }
  const skipped = queue.find((row) => row.item.id === excluded)
  const { plans, minimum } = reviewPlan({ queue, joint }, focus, skipped?.item.id)
  const size = Math.min(slots, queue.length)
  const plan = plans[size - 1]
  const [limit, setLimit] = useState(4)
  const day = today()
  const people = new Map<string, ReturnType<typeof handoffLoad>>()
  const capacity = (id: string) => {
    if (!people.has(id)) people.set(id, handoffLoad(db, id, day))
    const load = people.get(id)
    if (!load) return 'Anggota tidak aktif. Periksa penugasan.'
    if (!load.capacity) return 'Tidak ada jam tersedia hari ini.'
    return (
      (load.overloaded ? 'Beban berlebih' : 'Jadwal hari ini') +
      ' · ' +
      formatHours(load.hours) +
      ' dari ' +
      formatHours(load.capacity) +
      ' jam'
    )
  }
  return (
    <div className="review-sim small">
      <p>Jika tim menyetujui bukti terpilih, tugas mana yang bisa dilanjutkan hari ini?</p>
      {queue.length > 1 && (
        <>
          <div role="group" aria-label="Prioritas simulasi" className="sim-options">
            <button aria-pressed={focus === 'deadline'} onClick={() => setFocus('deadline')}>
              <CalendarClock aria-hidden size={16} />
              Tenggat
            </button>
            <button aria-pressed={focus === 'count'} onClick={() => setFocus('count')}>
              <UsersRound aria-hidden size={16} />
              Jumlah tugas
            </button>
          </div>
          <div className="muted">
            {focus === 'deadline'
              ? 'Utamakan tugas yang sudah terlambat atau jatuh tempo hari ini.'
              : 'Cari kombinasi yang membuka tugas terbanyak, termasuk yang tenggatnya masih jauh.'}
          </div>
          <div role="group" aria-label="Batas bukti yang ditinjau" className="sim-options">
            {plans.slice(0, queue.length).map((choice, i) => (
              <button key={i} aria-pressed={size === i + 1} onClick={() => setSlots(i + 1)}>
                <span>Maks. {i + 1} bukti</span>
                <strong>{choice.count} siap</strong>
              </button>
            ))}
          </div>
        </>
      )}
      {skipped && (
        <div className="sim-reset">
          <span>
            Jika <b>{skipped.task.title}</b> perlu revisi
          </span>
          <button className="text-link" onClick={() => changeExclusion('')}>
            Sertakan kembali
          </button>
        </div>
      )}
      <div ref={result} tabIndex={-1} role="status" aria-atomic="true" className="sim-result">
        {plan.count ? (
          <>
            <strong>
              {plan.count} tugas siap dari {plan.reviews.length} persetujuan
            </strong>
            <span>{plan.urgent} jatuh tempo hari ini atau terlambat.</span>
          </>
        ) : Number.isFinite(minimum) ? (
          <strong>Perlu sedikitnya {minimum} persetujuan untuk membuka satu tugas.</strong>
        ) : (
          <strong>Tanpa bukti ini, tidak ada tugas tambahan yang siap hari ini.</strong>
        )}
      </div>
      {plan.reviews.map(({ item, task, reviewer, affected }) => (
        <div key={item.id} className="sim-proof">
          <button className="ins-plan" onClick={() => show(item)}>
            <span>
              <strong>{task.title}</strong>
              <small>
                {reviewer === me.id ? 'Giliran Anda' : 'Peninjau ' + name(reviewer)} · Buka versi ini
              </small>
            </span>
            <ChevronRight aria-hidden />
          </button>
          <button
            className="text-link"
            aria-label={`Uji revisi ${task.title}. Jika perlu revisi, ${affected.length} tugas tertahan. Uji alternatif`}
            onClick={() => changeExclusion(item.id)}
          >
            Jika perlu revisi, {affected.length} tugas tertahan. Uji alternatif
          </button>
        </div>
      ))}
      {plan.count > 0 && (
        <>
          <strong>Tugas lanjutan dan beban pelaksana</strong>
          <ul>
            {plan.tasks.slice(0, limit).map((task) => (
              <li key={task.id}>
                <b>{task.title}</b>
                <span>
                  {name(task.assignee)} · Tenggat {dateLabel(task.due)}
                </span>
                <span className="muted">{capacity(task.assignee)}</span>
              </li>
            ))}
          </ul>
          {plan.count > limit && (
            <button className="btn" onClick={() => setLimit(limit + 6)}>
              Lihat tugas berikutnya
            </button>
          )}
        </>
      )}
      <div className="muted">
        Simulasi tidak mengubah data. Periksa mutu setiap bukti. Beban mencakup seluruh jadwal anggota
        hari ini.
      </div>
    </div>
  )
}
