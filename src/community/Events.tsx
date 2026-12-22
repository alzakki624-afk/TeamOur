import { useEffect, useRef, useState } from 'react'
import {
  AlarmClock,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Mail,
  MailOpen,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react'
import { useApp } from '../app'
import { today, type EventLog } from '../model'
import { Avatar, Badge, Empty, PageHeader, Search, Sheet } from '../ui'
import { inboxItems, setRead, type Notice } from './inbox'
import { read, remember } from '../store'

const activityKinds = ['Semua', 'Tugas', 'Bukti', 'Risiko', 'Keputusan', 'Proyek', 'Tim']
const inboxKinds = ['Semua', 'Butuh tindakan', 'Informasi', 'Belum dibaca', 'Ditunda']
const pageSize = 8
const timeFormat = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
function dayLabel(at: number) {
  const date = new Date(at)
  const now = new Date()
  if (date.toDateString() === now.toDateString()) return 'Hari ini'
  now.setDate(now.getDate() - 1)
  return date.toDateString() === now.toDateString() ? 'Kemarin' : dateFormat.format(date)
}

function EventItem({
  item,
  inbox,
  onSnooze,
}: {
  item: Notice
  inbox: boolean
  onSnooze: (event: EventLog) => void
}) {
  const { db, me, save, showEvent } = useApp()
  const { event, action, until } = item
  const user =
    db.users.find((u) => u.id === event.userId) ?? db.formerUsers?.find((u) => u.id === event.userId)
  const project = db.projects.find((p) => p.id === event.projectId)
  const unread = inbox && !event.readBy.includes(me.id)
  const name = user?.name ?? 'Tim'
  const title = name + ' ' + event.text
  function toggleRead() {
    save(
      (draft) => setRead(draft.events, new Set([event.id]), me.id, unread),
      undefined,
      unread ? 'Notifikasi ditandai dibaca.' : 'Notifikasi ditandai belum dibaca.',
    )
  }
  return (
    <li className={'cm-event' + (unread ? ' cm-unread' : '')}>
      <button className="cm-event-target" onClick={() => showEvent(event)}>
        <Avatar user={user} />
        <span className="cm-event-body">
          {unread && <span className="sr-only">Belum dibaca. </span>}
          {action && (
            <span className="cm-action-label">
              <Badge tone={action === 'Periksa hambatan' ? 'amber' : 'blue'}>{action}</Badge>
            </span>
          )}
          <span>
            <strong>{name}</strong> {event.text}
          </span>
          <span className="cm-event-meta small muted">
            <span>{event.kind}</span>
            <span>{project?.name ?? db.name}</span>
            <time dateTime={new Date(event.at).toISOString()} title={dateFormat.format(event.at)}>
              {timeFormat.format(event.at)}
            </time>
          </span>
          {until && (
            <span className="cm-action-label muted small">
              Diingatkan {dateFormat.format(until)}, {timeFormat.format(until)}
            </span>
          )}
        </span>
        {!inbox && <ChevronRight className="muted" />}
      </button>
      {inbox && !db.archived && (
        <div className="cm-event-controls">
          <button
            className="icon-btn"
            onClick={() => onSnooze(event)}
            aria-label={`Atur pengingat untuk ${title}`}
            title="Atur pengingat"
          >
            <AlarmClock />
          </button>
          <button
            className="icon-btn"
            onClick={toggleRead}
            aria-label={`Tandai ${unread ? 'dibaca' : 'belum dibaca'} untuk ${title}`}
            title={unread ? 'Tandai dibaca' : 'Tandai belum dibaca'}
          >
            {unread ? <MailOpen /> : <Mail />}
          </button>
        </div>
      )}
    </li>
  )
}

function Reminder({ event, close }: { event: EventLog; close: () => void }) {
  const { me, save } = useApp()
  const delayed = (event.snoozed?.[me.id] ?? 0) > Date.now()
  function apply(at?: number) {
    if (
      save(
        (draft) => {
          const target = draft.events.find((e) => e.id === event.id)
          if (!target) throw Error('Notifikasi tidak tersedia lagi.')
          target.snoozed ??= {}
          if (at) {
            target.snoozed[me.id] = at
            setRead(draft.events, new Set([target.id]), me.id, false)
          } else delete target.snoozed[me.id]
        },
        undefined,
        at ? 'Notifikasi dipindahkan ke Ditunda.' : 'Pengingat dibatalkan.',
      )
    )
      close()
  }
  return (
    <Sheet title="Atur pengingat" onClose={close}>
      <p>{event.text}</p>
      <p className="muted small">
        Notifikasi ini akan muncul lagi di kotak masuk saat TeamOur terbuka di browser ini.
      </p>
      <button className="btn" onClick={() => apply(Date.now() + 3_600_000)}>
        Satu jam lagi
      </button>
      <button className="btn" onClick={() => apply(Date.parse(today(1) + 'T08:00:00'))}>
        Besok pukul 08.00
      </button>
      <button className="btn" onClick={() => apply(Date.parse(today(7) + 'T08:00:00'))}>
        Minggu depan pukul 08.00
      </button>
      {delayed && (
        <button className="btn ghost" onClick={() => apply()}>
          Batalkan pengingat
        </button>
      )}
    </Sheet>
  )
}

function History({ inbox }: { inbox: boolean }) {
  const { db, me, events, save, go, projects, param } = useApp()
  const [requested, daysParam, kind] = param.split('~')
  const [reminder, setReminder] = useState<EventLog>()
  const [updated, refresh] = useState(0)
  const [undo, setUndo] = useState<Set<string>>()
  const [showFilters, expand] = useState(!!requested)
  const listRef = useRef<HTMLDivElement>(null)
  const kinds = inbox ? inboxKinds : activityKinds
  const initial = {
    query: '',
    filter: kinds.includes(kind) ? kind : 'Semua',
    projectId: projects.some((p) => p.id === requested) ? requested : '',
    period: Number(daysParam) || 0,
    index: 1,
  }
  const cache = 'teamour.history.' + [db.id, me.id, inbox ? 'inbox' : 'activity', param].join('.')
  const [state, setState] = useState(() => {
    if (requested) {
      try {
        const stored = JSON.parse(read(cache, true))
        if (
          stored?.filter &&
          kinds.includes(stored.filter) &&
          typeof stored.query === 'string' &&
          typeof stored.index === 'number'
        )
          return stored as typeof initial
      } catch {
        /* Start from the report filters when no history is available. */
      }
    }
    return initial
  })
  const { query, filter, projectId, period, index } = state
  const change = (patch: Partial<typeof initial>) => {
    const next = { ...state, index: 1, ...patch }
    setState(next)
    if (requested) remember(cache, JSON.stringify(next), true)
  }
  const now = Math.max(updated, Date.now())
  const all: Notice[] = inbox ? inboxItems(events, db, me, now) : events.map((event) => ({ event }))
  const until = Math.min(...all.filter((item) => item.until).map((item) => item.until!))
  useEffect(() => {
    if (!Number.isFinite(until)) return
    const timer = setTimeout(() => refresh(Date.now()), Math.max(80, until - Date.now() + 10))
    return () => clearTimeout(timer)
  }, [until])
  const term = query.trim().toLowerCase()
  const hasFilter = !!term || filter !== 'Semua' || !!projectId || period > 0
  const actors = new Map([...db.users, ...(db.formerUsers ?? [])].map((u) => [u.id, u.name]))
  const names = new Map(projects.map((p) => [p.id, p.name]))
  const unread = all.filter((i) => !i.until && !i.event.readBy.includes(me.id))
  const since = period ? Date.parse(today(1 - period) + 'T00:00:00') : 0
  const filtered = all
    .filter(({ event, action, until }) => {
      if (inbox) {
        if ((filter === 'Ditunda') !== !!until) return false
        if (filter === 'Belum dibaca' && event.readBy.includes(me.id)) return false
        if ((filter === 'Butuh tindakan' && !action) || (filter === 'Informasi' && action)) return false
      } else if (filter !== 'Semua' && filter !== event.kind) return false
      if (event.at < since || (projectId && event.projectId !== projectId)) return false
      return (
        !term ||
        [
          actors.get(event.userId),
          event.text,
          event.kind,
          event.projectId ? names.get(event.projectId) : db.name,
          action,
        ]
          .join(' ')
          .toLowerCase()
          .includes(term)
      )
    })
    .sort((a, b) => b.event.at - a.event.at)
  const visibleUnread = filtered.filter((i) => !i.until && !i.event.readBy.includes(me.id))
  const pageCount = Math.ceil(filtered.length / pageSize)
  const page = Math.min(pageCount || 1, index)
  const days = new Map<string, Notice[]>()
  for (const item of filtered.slice((page - 1) * pageSize, page * pageSize)) {
    const day = dayLabel(item.event.at)
    const list = days.get(day) ?? []
    list.push(item)
    days.set(day, list)
  }
  function turn(index: number) {
    change({ index })
    listRef.current?.focus({ preventScroll: true })
    listRef.current?.scrollIntoView({ block: 'start' })
  }
  function mark(items: Notice[]) {
    const ids = new Set(items.map((i) => i.event.id))
    if (save((draft) => setRead(draft.events, ids, me.id, true))) setUndo(ids)
  }
  function restore() {
    if (
      undo &&
      save((draft) => setRead(draft.events, undo, me.id, false), undefined, 'Status baca dipulihkan.')
    )
      setUndo(undefined)
  }
  function reset() {
    change({ query: '', filter: 'Semua', projectId: '', period: 0 })
    expand(false)
  }
  const empty = inbox
    ? filter === 'Ditunda'
      ? 'Tidak ada pengingat tertunda'
      : filter === 'Butuh tindakan'
        ? 'Tidak ada tindakan tertunda'
        : filter === 'Belum dibaca'
          ? 'Semua notifikasi sudah dibaca'
          : 'Belum ada notifikasi'
    : 'Belum ada aktivitas'
  return (
    <div className="page cm-page">
      <PageHeader
        title={inbox ? 'Notifikasi' : 'Aktivitas'}
        subtitle={
          inbox
            ? unread.length
              ? `${unread.length} notifikasi belum dibaca`
              : 'Semua kabar sudah dibaca.'
            : `Riwayat kerja tim di ${db.name}.`
        }
        action={
          inbox &&
          unread.length > 0 &&
          !db.archived && (
            <div className="cm-dates">
              {hasFilter && visibleUnread.length > 0 && visibleUnread.length < unread.length && (
                <button className="btn primary" onClick={() => mark(visibleUnread)}>
                  <CheckCheck />
                  Tandai {visibleUnread.length} hasil dibaca
                </button>
              )}
              <button
                className={'btn' + (hasFilter && visibleUnread.length < unread.length ? '' : ' primary')}
                onClick={() => mark(unread)}
              >
                <CheckCheck />
                Tandai semua dibaca ({unread.length})
              </button>
            </div>
          )
        }
      />
      <section className="card stack">
        <div className="cm-history-filters">
          <div
            role="group"
            className="tabs cm-kinds"
            aria-label={inbox ? 'Jenis notifikasi' : 'Jenis aktivitas'}
          >
            {kinds.map((k) => (
              <button
                key={k}
                className={k === filter ? 'active' : ''}
                aria-pressed={k === filter}
                onClick={() => change({ filter: k })}
              >
                {k}
              </button>
            ))}
          </div>
          <select
            className="cm-kind-select"
            value={filter}
            aria-label={inbox ? 'Jenis notifikasi' : 'Jenis aktivitas'}
            onChange={(e) => change({ filter: e.target.value })}
          >
            {kinds.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <Search
            value={query}
            onChange={(query) => change({ query })}
            placeholder={inbox ? 'Cari notifikasi' : 'Cari aktivitas'}
          />
          <button
            className="btn"
            aria-expanded={showFilters}
            aria-controls="cm-project-filter"
            onClick={() => expand(!showFilters)}
          >
            <SlidersHorizontal size={18} />
            Filter{period || projectId ? ' (' + (Number(!!period) + Number(!!projectId)) + ')' : ''}
          </button>
        </div>
        <div className="cm-project-filter" id="cm-project-filter" hidden={!showFilters}>
          <label className="field">
            Proyek
            <select value={projectId} onChange={(e) => change({ projectId: e.target.value })}>
              <option value="">Seluruh ruang kerja</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Periode
            <select value={period} onChange={(e) => change({ period: Number(e.target.value) })}>
              <option value="0">Semua waktu</option>
              {[7, 14, 30].map((n) => (
                <option value={n} key={n}>
                  {n} hari terakhir
                </option>
              ))}
            </select>
          </label>
        </div>
        {undo && (
          <div className="cm-inset cm-draft">
            <span role="status">{undo.size} notifikasi ditandai dibaca.</span>
            <button className="btn" onClick={restore}>
              <Undo2 />
              Urungkan
            </button>
          </div>
        )}
        {hasFilter && !!filtered.length && (
          <div className="cm-draft">
            <span className="small muted">
              {filtered.length} hasil{projectId ? ' · ' + names.get(projectId) : ''}
              {period ? ' · ' + period + ' hari' : ''}
            </span>
            <button className="btn ghost" onClick={reset}>
              Hapus filter
            </button>
          </div>
        )}
        <div className="cm-feed" ref={listRef} tabIndex={-1}>
          <span className="sr-only" role="status">
            {filtered.length} hasil{pageCount > 0 && `, halaman ${page} dari ${pageCount}`}
          </span>
          {Array.from(days.entries(), ([day, items]) => (
            <section key={day}>
              <h2 className="cm-date">{day}</h2>
              <ul className={inbox ? 'cm-list' : 'cm-list cm-timeline'}>
                {items.map((item) => (
                  <EventItem key={item.event.id} item={item} inbox={inbox} onSnooze={setReminder} />
                ))}
              </ul>
            </section>
          ))}
          {!filtered.length && (
            <Empty
              title={term || projectId || period ? 'Tidak ada hasil yang cocok' : empty}
              description={
                hasFilter
                  ? 'Coba pilihan lain atau lihat semua kabar.'
                  : 'Kabar baru akan muncul di sini.'
              }
              action={
                hasFilter ? (
                  <button className="btn" onClick={reset}>
                    Hapus filter
                  </button>
                ) : (
                  <button className="btn" onClick={() => go('dashboard')}>
                    Buka dasbor
                  </button>
                )
              }
            />
          )}
        </div>
        {pageCount > 1 && (
          <nav className="cm-pagination row" aria-label="Halaman hasil">
            <span className="small muted">
              Halaman {page} dari {pageCount}
            </span>
            <button
              className="icon-btn"
              onClick={() => turn(page - 1)}
              disabled={page === 1}
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft />
            </button>
            <button
              className="icon-btn"
              onClick={() => turn(page + 1)}
              disabled={page === pageCount}
              aria-label="Halaman berikutnya"
            >
              <ChevronRight />
            </button>
          </nav>
        )}
      </section>
      {reminder && <Reminder event={reminder} close={() => setReminder(undefined)} />}
    </div>
  )
}
export function Activity() {
  const { db, param, me } = useApp()
  return <History key={db.id + me.id + param} inbox={false} />
}
export function Notifications() {
  const { db, me } = useApp()
  return <History key={db.id + me.id} inbox />
}
