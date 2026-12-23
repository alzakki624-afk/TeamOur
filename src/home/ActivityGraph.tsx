import { useMemo, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ArrowUpRight } from 'lucide-react'
import { read, remember } from '../store'
import { today, type EventLog } from '../model'

export function dailyActivity(events: EventLog[], days: number, now = today()) {
  const start = new Date(now + 'T12:00:00')
  start.setDate(start.getDate() - days + 1)
  const bins = Array.from({ length: days }, (_, index) => {
    const d = new Date(start)
    d.setDate(start.getDate() + index)
    return { date: d, count: 0 }
  })
  const byDate = new Map(bins.map((day) => [day.date.toDateString(), day]))
  for (const event of events) {
    const day = byDate.get(new Date(event.at).toDateString())
    if (day) day.count++
  }
  return bins
}

export function chartMemory(spaceId: string, userId: string, projectId: string) {
  return ['teamour.chart', spaceId, userId, projectId].join('.')
}

export function ActivityGraph({
  events,
  projectId,
  memory,
  onDate,
}: {
  events: EventLog[]
  projectId: string
  memory: string
  onDate: (date: string) => void
}) {
  const [days, setDays] = useState(() => {
    const n = Number(read(memory, true))
    return [7, 14, 30].includes(n) ? n : 7
  })
  const [selected, setSelected] = useState(() => read(memory + '.day', true))
  const [hover, setHover] = useState<number>()
  const clearPreview = () => setHover(undefined)
  const id = (d: Date) =>
    [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-')
  const now = today()
  const bins = useMemo(
    () =>
      dailyActivity(
        events.filter((e) => e.projectId === projectId),
        days,
        now,
      ),
    [events, days, projectId, now],
  )
  const peak = Math.max(3, ...bins.map((point) => point.count))
  const step = Math.ceil(peak / 3)
  const highest = step * 3
  const active = bins.findIndex((b) => id(b.date) === selected)
  const current = active < 0 ? days - 1 : active
  function choose(i: number) {
    clearPreview()
    const date = id(bins[i].date)
    setSelected(date)
    remember(memory + '.day', date, true)
  }
  const points = bins.map((b, i) => ({ x: (i / (days - 1)) * 100, y: 100 - (100 * b.count) / highest }))
  const path = points
    .map(({ x, y }, i) => {
      if (!i) return 'M0 ' + y
      const prev = points[i - 1],
        mid = (x - prev.x) * 0.5
      return 'C' + (prev.x + mid) + ' ' + prev.y + ' ' + (x - mid) + ' ' + y + ' ' + x + ' ' + y
    })
    .join(' ')
  const fmt = (date: Date) => date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
  const label = (i: number) => fmt(bins[i].date) + ', ' + bins[i].count + ' aktivitas'
  const preview = hover ?? current
  const cur = points[preview]
  return (
    <section className="trend glass" aria-label="Grafik aktivitas tim">
      <div className="trend-header">
        <h2>Aktivitas tim</h2>
        {bins.some((b) => b.count) && (
          <div className="plot-controls">
            <button
              className="icon-btn"
              aria-label="Hari sebelumnya"
              disabled={current === 0}
              onClick={() => choose(current - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="text-link"
              onClick={() => {
                choose(current)
                onDate(id(bins[current].date))
              }}
              title={'Buka aktivitas ' + label(current)}
            >
              {current === days - 1 ? 'Hari ini' : fmt(bins[current].date)} <ArrowUpRight size={14} />
            </button>
            <button
              className="icon-btn"
              aria-label="Hari berikutnya"
              disabled={current === days - 1}
              onClick={() => choose(current + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
        <label className="period-select">
          <select
            value={days}
            aria-label="Periode aktivitas tim"
            onChange={(e) => {
              clearPreview()
              setSelected('')
              remember(memory + '.day', '', true)
              remember(memory, e.target.value, true)
              setDays(+e.target.value)
            }}
          >
            <option value={7}>7 hari</option>
            <option value={14}>14 hari</option>
            <option value={30}>30 hari</option>
          </select>
          <ChevronDown size={15} />
        </label>
      </div>
      {!bins.some((b) => b.count) ? (
        <p className="muted trend-empty">Belum ada aktivitas proyek dalam {days} hari terakhir.</p>
      ) : (
        <div className="plot" style={{ marginInlineStart: String(highest).length + 1.4 + 'ch' }}>
          {[0, 1, 2, 3].map((level) => (
            <div key={level} className="grid-line" style={{ bottom: (level / 3) * 100 + '%' }}>
              <span>{step * level}</span>
            </div>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path
              d={path}
              stroke="currentColor"
              fill="none"
              strokeWidth="2.6"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {bins.map(({ date }, i) =>
            days === 7 || i === days - 1 || (i % Math.ceil(days / 6) === 0 && i < days - 3) ? (
              <span key={i} className="plot-day" style={{ left: points[i].x + '%' }}>
                {fmt(date)}
              </span>
            ) : null,
          )}
          <div aria-hidden className="trace" style={{ left: cur.x + '%', top: cur.y + '%' }}>
            <span
              className={
                'plot-hint ' +
                (cur.y < 28 ? 'below ' : '') +
                (cur.x < 24 ? 'first' : cur.x > 76 ? 'last' : '')
              }
            >
              {preview === current ? (
                <>
                  <b>{bins[current].count}</b> aktivitas
                </>
              ) : (
                <span>
                  {fmt(bins[preview].date)}
                  <br />
                  <b>{bins[preview].count}</b> aktivitas
                </span>
              )}
            </span>
          </div>
          <input
            type="range"
            min="0"
            max={days - 1}
            step="1"
            value={current}
            aria-label="Aktivitas per hari"
            aria-valuetext={label(current)}
            onChange={(e) => choose(+e.target.value)}
            onPointerDown={clearPreview}
            onPointerLeave={clearPreview}
            onPointerCancel={clearPreview}
            onFocus={clearPreview}
            onKeyDown={clearPreview}
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse' && !e.buttons) {
                const r = e.currentTarget.getBoundingClientRect()
                const index = Math.min(
                  days - 1,
                  Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (days - 1))),
                )
                setHover(index)
              }
            }}
          />
        </div>
      )}
    </section>
  )
}
