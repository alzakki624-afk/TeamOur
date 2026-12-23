import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import {
  AlarmClock,
  ArrowLeft,
  Bell,
  CalendarClock,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Mail,
  MailOpen,
  Settings,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react'
import { VisitSummary } from './VisitSummary'
import { useApp } from '../app'
import { today, dateLabel, type EventLog } from '../model'
import { Avatar, Badge, Empty, PageHeader, Search, Sheet } from '../ui'
import {
  activityContext,
  inboxItems,
  compareNotices,
  matchesNoticeDate,
  isQuiet,
  markNotices,
  noticeActor,
  noticePeriod,
  snoozeNotice,
  type Notice,
} from './inbox'
import { afterSave } from '../shared'
import { read, remember } from '../store'
import { actionDue } from '../insights/engine'
import './notifications.css'

const activityKinds = ['Semua', 'Tugas', 'Bukti', 'Risiko', 'Keputusan', 'Proyek', 'Tim']
const inboxKinds = ['Semua', 'Belum dibaca', 'Ditunda']
const inboxCategories = ['Semua', 'Butuh tindakan', 'Informasi']
type Schedule = (event: EventLog, trigger: HTMLButtonElement) => void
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

function EventItem({ item, onSnooze, term }: { term: string; item: Notice; onSnooze?: Schedule }) {
  const { db, me, save, showEvent } = useApp()
  const inbox = !!onSnooze
  const { event, action, until } = item
  const user =
    db.users.find((u) => u.id === event.userId) ?? db.formerUsers?.find((u) => u.id === event.userId)
  const project = db.projects.find((p) => p.id === event.projectId)
  const unread = inbox && !until && !event.readBy.includes(me.id)
  const virtual = event.id.startsWith('due:')
  const name = noticeActor(event, user?.name)
  const detail =
    term &&
    [...(event.changes ?? []), event.decisionText].find(
      (line) => line && line !== event.text && line.toLowerCase().includes(term),
    )
  const title = name + ' ' + event.text
  function toggleRead() {
    save(
      (draft) => markNotices(draft, new Set([event.id]), me.id, unread),
      undefined,
      unread ? 'Notifikasi ditandai dibaca.' : 'Notifikasi ditandai belum dibaca.',
    )
  }
  return (
    <li className={'cm-event' + (inbox ? ' cm-notice' : '') + (unread ? ' cm-unread' : '')}>
      <button className="cm-event-target" onClick={() => showEvent(event)}>
        {virtual ? (
          <span className="cm-icon">
            <CalendarClock />
          </span>
        ) : (
          <Avatar user={user} size={inbox ? 34 : 40} />
        )}
        <span className="cm-event-body">
          {unread && <span className="sr-only">Belum dibaca. </span>}
          {action && (
            <span className="cm-action-label">
              <Badge tone={action === 'Periksa hambatan' ? 'amber' : 'blue'}>{action}</Badge>
            </span>
          )}
          <span className="cm-event-copy">
            <strong>{name}</strong> {event.text}
          </span>
          {detail && <span className="cm-event-copy muted small">{detail}</span>}
          <span className="cm-event-meta small muted">
            {(!inbox || !action) && <span>{event.kind}</span>}
            <span>{project?.name ?? db.name}</span>
            {!virtual && (
              <time dateTime={new Date(event.at).toISOString()} title={dateFormat.format(event.at)}>
                <span className="sr-only">pukul </span>
                {until && dateFormat.format(event.at) + ' · '}
                {timeFormat.format(event.at)}
              </time>
            )}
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
            className="btn ghost"
            onClick={(e) => onSnooze(event, e.currentTarget)}
            aria-label={`${until ? 'Atur waktu' : 'Tunda'} · Atur pengingat untuk ${title}`}
            title="Atur pengingat"
          >
            <AlarmClock />
            {until ? 'Atur waktu' : 'Tunda'}
          </button>
          {!until && (
            <button
              className="btn ghost"
              onClick={toggleRead}
              aria-label={`Tandai ${unread ? 'dibaca' : 'belum dibaca'} untuk ${title}`}
              title={unread ? 'Tandai dibaca' : 'Tandai belum dibaca'}
            >
              {unread ? <MailOpen /> : <Mail />}
              {unread ? 'Tandai dibaca' : 'Tandai belum dibaca'}
            </button>
          )}
        </div>
      )}
    </li>
  )
}

function Reminder({ event, close }: { event: EventLog; close: () => void }) {
  const { db, me, save } = useApp()
  const [custom, setCustom] = useState('')
  const [warning, warn] = useState('')
  const task = db.tasks.find((t) => t.id === event.taskId)
  const deadline = task && actionDue(task)
  const quick = [
    ['Satu jam lagi', Date.now() + 3_600_000],
    ['Besok pukul 08.00', Date.parse(today(1) + 'T08:00:00')],
    ['Minggu depan pukul 08.00', Date.parse(today(7) + 'T08:00:00')],
  ] as const
  function caution(at: number) {
    const afterDeadline = deadline && at > Date.parse(deadline + 'T23:59:59.999')
    return [
      isQuiet(me, at) && 'Dalam jam tenang',
      deadline && afterDeadline && 'Melewati tenggat ' + dateLabel(deadline),
    ]
      .filter(Boolean)
      .join(' · ')
  }
  const customTime = Date.parse(custom)
  const delayed = (event.snoozed?.[me.id] ?? 0) > Date.now()
  function apply(at?: number) {
    if (at !== undefined && (!Number.isFinite(at) || at <= Date.now()))
      return warn('Pilih waktu setelah sekarang.')
    if (
      save(
        (draft) => snoozeNotice(draft, event, me.id, at),
        undefined,
        at ? 'Notifikasi dipindahkan ke Ditunda.' : 'Pengingat dibatalkan.',
      )
    )
      afterSave(close)
  }
  return (
    <>
      <button className="btn ghost cm-return-inbox" onClick={close}>
        <ArrowLeft size={18} /> Kembali ke notifikasi
      </button>
      <p>{event.text}</p>
      <p className="muted small">Pengingat muncul saat TeamOur terbuka.</p>
      {quick.map(([label, at]) => (
        <button className="btn cm-snooze-choice" key={label} onClick={() => apply(at)}>
          {label}
          {caution(at) && <span className="small muted">{caution(at)}</span>}
        </button>
      ))}
      <form
        className="stack cm-inset"
        onSubmit={(e) => {
          e.preventDefault()
          apply(customTime)
        }}
      >
        <label className="field">
          Pilih tanggal dan jam
          <input
            type="datetime-local"
            required
            value={custom}
            min={today() + 'T00:00'}
            onChange={(e) => {
              setCustom(e.target.value)
              warn('')
            }}
          />
        </label>
        {Number.isFinite(customTime) && isQuiet(me, customTime) && (
          <p role="status" className="small">
            Waktu ini berada dalam jam tenang.
          </p>
        )}
        {deadline && custom.slice(0, 10) > deadline && (
          <p role="status" className="small">
            Waktu ini melewati tenggat {dateLabel(deadline)}.
          </p>
        )}
        {warning && (
          <p role="alert" className="error small">
            {warning}
          </p>
        )}
        <button className="btn primary" disabled={!custom}>
          Jadwalkan pengingat
        </button>
      </form>
      {delayed && (
        <button className="btn ghost" onClick={() => apply()}>
          Batalkan pengingat
        </button>
      )}
    </>
  )
}

function History({
  linked,
  onSnooze,
}: {
  linked?: { day: string; projectId: string }
  onSnooze?: Schedule
}) {
  const { db, me, events, save, go, projects, param: pageParam, sheet } = useApp()
  const inbox = !!onSnooze
  const param = inbox ? (sheet?.id ?? '') : pageParam
  const [requested, daysParam, kind] = param.split('~')
  const filterId = useId()
  const [updated, refresh] = useState(0)
  const [undo, setUndo] = useState<Set<string>>()
  const [showFilters, expand] = useState(!!requested || !!noticePeriod(daysParam))
  const listRef = useRef<HTMLDivElement>(null)
  const undoRef = useRef<HTMLButtonElement>(null)
  const markRef = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  useLayoutEffect(() => {
    if (!restoreFocus.current) return
    restoreFocus.current = false
    const target = (undo ? undoRef.current : markRef.current) ?? listRef.current
    target?.focus()
  }, [undo])
  const kinds = inbox ? inboxKinds : activityKinds
  const initial = {
    query: '',
    filter: kinds.includes(kind) ? kind : 'Semua',
    category: inbox && inboxCategories.includes(kind) ? kind : 'Semua',
    day: linked?.day ?? '',
    projectId: linked?.projectId ?? (projects.some((p) => p.id === requested) ? requested : ''),
    period: noticePeriod(daysParam),
    index: 1,
  }
  const cache = 'teamour.history.' + [db.id, me.id, inbox ? 'inbox' : 'activity', param].join('.')
  const [state, setState] = useState(() => {
    try {
      if (linked) return initial
      const stored = JSON.parse(read(cache, true))
      if (
        inbox &&
        stored?.filter &&
        stored.filter !== 'Semua' &&
        inboxCategories.includes(stored.filter)
      ) {
        stored.category = stored.filter
        stored.filter = 'Semua'
      }
      if (
        stored?.filter &&
        kinds.includes(stored.filter) &&
        (!stored.category || inboxCategories.includes(stored.category)) &&
        typeof stored.query === 'string' &&
        Number.isInteger(stored.index) &&
        stored.index > 0 &&
        typeof stored.projectId === 'string' &&
        (!stored.projectId || projects.some((p) => p.id === stored.projectId)) &&
        [0, 7, 14, 30].includes(stored.period)
      )
        return { ...initial, ...stored } as typeof initial
    } catch {
      /* Start from the report filters when no history is available. */
    }
    return initial
  })
  const { query, filter, category, projectId, period, index, day } = state
  const change = (patch: Partial<typeof initial>) => {
    const next = { ...state, index: 1, ...patch }
    setState(next)
    remember(cache, JSON.stringify(next), true)
  }
  const now = Math.max(updated, Date.now())
  const all: Notice[] = inbox ? inboxItems(events, db, me, now) : events.map((event) => ({ event }))
  const until = Math.min(...all.filter((item) => item.until).map((item) => item.until!))
  useEffect(() => {
    if (!Number.isFinite(until)) return
    const timer = setTimeout(
      () => refresh(Date.now()),
      Math.min(2_147_000_000, Math.max(80, until - Date.now() + 10)),
    )
    return () => clearTimeout(timer)
  }, [until, updated])
  const term = query.trim().toLowerCase()
  const delayed = inbox && filter === 'Ditunda'
  const activePeriod = delayed ? 0 : period
  const filterCount = [activePeriod, projectId, day, category !== 'Semua'].filter(Boolean).length
  const hasFilter = !!term || filter !== 'Semua' || filterCount > 0
  const actors = new Map([...db.users, ...(db.formerUsers ?? [])].map((u) => [u.id, u.name]))
  const names = new Map(projects.map((p) => [p.id, p.name]))
  const unread = all.filter((i) => !i.until && !i.event.readBy.includes(me.id))
  const delayedCount = all.filter((i) => !!i.until).length
  const since = activePeriod ? Date.parse(today(1 - activePeriod) + 'T00:00:00') : 0
  const filtered = all
    .filter(({ event, action, until }) => {
      if (inbox) {
        if ((filter === 'Ditunda') !== !!until) return false
        if (filter === 'Belum dibaca' && event.readBy.includes(me.id)) return false
        if ((category === 'Butuh tindakan' && !action) || (category === 'Informasi' && action))
          return false
      } else if (filter !== 'Semua' && filter !== event.kind) return false
      if (
        !matchesNoticeDate({ event, until }, since, day) ||
        (projectId && event.projectId !== projectId)
      )
        return false
      return (
        !term ||
        [
          noticeActor(event, actors.get(event.userId)),
          event.text,
          ...(event.changes ?? []),
          event.decisionText,
          event.kind,
          event.projectId ? names.get(event.projectId) : db.name,
          action,
        ]
          .join(' ')
          .toLowerCase()
          .includes(term)
      )
    })
    .sort(compareNotices)
  const visibleUnread = filtered.filter((i) => !i.until && !i.event.readBy.includes(me.id))
  const bundles = new Map<string, Notice[]>()
  for (const item of filtered) {
    const key =
      inbox && me.notifications?.digest && !item.action && !item.until && item.event.taskId
        ? 'task:' + dayLabel(item.event.at) + ':' + item.event.taskId
        : 'event:' + item.event.id
    const group = bundles.get(key) ?? []
    group.push(item)
    bundles.set(key, group)
  }
  const pageCount = Math.ceil(bundles.size / pageSize)
  const page = Math.min(pageCount || 1, index)
  const days = new Map<string, Notice[][]>()
  const categorize = inbox && !delayed && category === 'Semua'
  const grouped = Array.from(bundles.values())
  if (categorize) grouped.sort((a, b) => Number(!!b[0].action) - Number(!!a[0].action))
  for (const group of grouped.slice((page - 1) * pageSize, page * pageSize)) {
    const category = categorize
      ? group[0].action
        ? 'Butuh tindakan · '
        : 'Informasi · '
      : delayed
        ? 'Pengingat · '
        : ''
    const day = category + dayLabel(group[0].until ?? group[0].event.at)
    const list = days.get(day) ?? []
    list.push(group)
    days.set(day, list)
  }
  function turn(index: number) {
    change({ index })
    listRef.current?.focus({ preventScroll: true })
    listRef.current?.scrollIntoView({ block: 'start' })
  }
  function mark(items: Notice[]) {
    const ids = new Set(items.map((i) => i.event.id))
    if (save((draft) => markNotices(draft, ids, me.id, true)))
      afterSave(() => {
        restoreFocus.current = document.activeElement === markRef.current
        setUndo(ids)
      })
  }
  function restore() {
    if (
      undo &&
      save((draft) => markNotices(draft, undo, me.id, false), undefined, 'Status baca dipulihkan.')
    )
      afterSave(() => {
        restoreFocus.current = document.activeElement === undoRef.current
        setUndo(undefined)
      })
  }
  function reset() {
    change({ query: '', filter: 'Semua', category: 'Semua', projectId: '', period: 0, day: '' })
    expand(false)
  }
  const empty = inbox
    ? filter === 'Ditunda'
      ? 'Tidak ada pengingat tertunda'
      : category === 'Butuh tindakan'
        ? 'Tidak ada tindakan tertunda'
        : filter === 'Belum dibaca'
          ? 'Tidak ada kabar yang belum dibaca'
          : category === 'Informasi'
            ? 'Tidak ada kabar informasi'
            : 'Belum ada notifikasi'
    : filter !== 'Semua'
      ? 'Tidak ada aktivitas untuk kategori ini'
      : 'Belum ada aktivitas'
  return (
    <div className={inbox ? 'cm-page cm-inbox' : 'page cm-page'}>
      {!inbox && <PageHeader title="Aktivitas" subtitle={`Riwayat kerja tim di ${db.name}.`} />}
      {!inbox && !day && me.role !== 'Member' && (
        <VisitSummary
          key={projectId + '~' + period}
          projectId={projectId}
          period={period}
          events={events.filter((e) => e.at >= since && (!projectId || e.projectId === projectId))}
        />
      )}
      <section className={inbox ? 'stack cm-inbox-content' : 'card stack'}>
        <div className="cm-history-filters">
          <div
            role="group"
            className="tabs cm-kinds"
            aria-label={inbox ? 'Status notifikasi' : 'Jenis aktivitas'}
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
          {!inbox && (
            <select
              className="cm-kind-select"
              value={filter}
              aria-label="Jenis aktivitas"
              onChange={(e) => change({ filter: e.target.value })}
            >
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          )}
          <Search
            value={query}
            onChange={(query) => change({ query })}
            placeholder={inbox ? 'Cari notifikasi' : 'Cari aktivitas'}
          />
          <button
            className="btn"
            aria-expanded={showFilters}
            aria-controls={filterId}
            onClick={() => expand(!showFilters)}
          >
            <SlidersHorizontal size={18} />
            Filter
            {filterCount ? ' (' + filterCount + ')' : ''}
          </button>
        </div>
        <div className="cm-project-filter" id={filterId} hidden={!showFilters}>
          {inbox && (
            <label className="field">
              Jenis notifikasi
              <select value={category} onChange={(e) => change({ category: e.target.value })}>
                {inboxCategories.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          )}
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
          {!delayed && (
            <label className="field">
              Periode
              <select
                value={period}
                onChange={(e) => change({ period: Number(e.target.value), day: '' })}
              >
                <option value="0">Semua waktu</option>
                {[7, 14, 30].map((n) => (
                  <option value={n} key={n}>
                    {n} hari terakhir
                  </option>
                ))}
              </select>
            </label>
          )}
          {!inbox && (
            <label className="field">
              Tanggal aktivitas
              <input
                type="date"
                value={day}
                max={today()}
                onChange={(e) => change({ day: e.target.value, period: 0 })}
              />
            </label>
          )}
        </div>
        {day && (
          <div className="cm-between">
            <strong>
              {dateLabel(day)}
              {projectId ? ' · ' + names.get(projectId) : ''}
            </strong>
            <button className="btn ghost" onClick={() => change({ day: '' })}>
              Semua tanggal
            </button>
          </div>
        )}
        {inbox && (
          <div className="cm-inbox-summary">
            <span role="status" className="muted small">
              {delayed ? (
                delayedCount + ' ditunda'
              ) : unread.length ? (
                <>
                  <Mail size={16} aria-hidden="true" /> {unread.length}
                  <span className="cm-unread-label"> belum dibaca</span>
                </>
              ) : (
                'Tidak ada kabar baru'
              )}
              {isQuiet(me) && ' · Jam tenang'}
            </span>
            {visibleUnread.length > 0 && !db.archived && (
              <button ref={markRef} className="btn ghost" onClick={() => mark(visibleUnread)}>
                <CheckCheck size={18} />
                {visibleUnread.length < unread.length
                  ? 'Tandai ' + visibleUnread.length + ' hasil dibaca'
                  : 'Tandai semua dibaca'}
              </button>
            )}
            <button
              className="icon-btn"
              onClick={() => go('settings', 'notifications')}
              aria-label="Atur notifikasi"
              title="Atur notifikasi"
            >
              <Settings size={18} />
            </button>
          </div>
        )}
        {undo && (
          <div className="cm-inset cm-draft">
            <span role="status">{undo.size} notifikasi ditandai dibaca.</span>
            <button ref={undoRef} className="btn" onClick={restore}>
              <Undo2 />
              Urungkan
            </button>
          </div>
        )}
        {(term || filterCount > 0 || (!inbox && hasFilter)) && !!filtered.length && (
          <div className="cm-draft">
            <span className="small muted">
              {filtered.length} hasil{projectId ? ' · ' + names.get(projectId) : ''}
              {category !== 'Semua' && ' · ' + category}
              {activePeriod ? ' · ' + activePeriod + ' hari' : ''}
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
              {inbox ? <h3 className="cm-date">{day}</h3> : <h2 className="cm-date">{day}</h2>}
              <ul className={inbox ? 'cm-list' : 'cm-list cm-timeline'}>
                {items.map((group) => {
                  const first = group[0].event
                  const entries = group.map((item) => (
                    <EventItem term={term} key={item.event.id} item={item} onSnooze={onSnooze} />
                  ))
                  if (group.length === 1) return entries[0]
                  const count = group.filter((i) => !i.event.readBy.includes(me.id)).length
                  return (
                    <li key={first.id}>
                      <details className="cm-rights">
                        <summary>
                          {db.tasks.find((t) => t.id === first.taskId)?.title ?? 'Tugas'} ·{' '}
                          {group.length} kabar · {count} belum dibaca
                        </summary>
                        <ul className="cm-list">{entries}</ul>
                      </details>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
          {!filtered.length && inbox && (
            <div className="cm-inbox-empty">
              <Bell aria-hidden="true" />
              <h3>{term || filterCount ? 'Tidak ada hasil yang cocok' : empty}</h3>
              {hasFilter ? (
                <button className="btn" onClick={reset}>
                  Hapus filter
                </button>
              ) : (
                <p className="muted small">Pembaruan tugas dan pengingat akan muncul di sini.</p>
              )}
            </div>
          )}
          {!filtered.length && !inbox && (
            <Empty
              title={term || projectId || activePeriod || day ? 'Tidak ada hasil yang cocok' : empty}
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
                    Buka beranda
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
    </div>
  )
}
export function Activity() {
  const { db, param, me, go, project, projects } = useApp()
  const query = location.hash.split('?')[1] ?? ''
  const linked = activityContext(param.split('~')[0], query, db.id, projects, project?.id)
  if (linked === null)
    return (
      <div className="page cm-page">
        <PageHeader title="Aktivitas" />
        <Empty
          title="Aktivitas proyek tidak tersedia"
          description="Periksa ruang kerja dan akses Anda ke proyek ini."
          action={
            <button className="btn" onClick={() => go('activity')}>
              Lihat aktivitas ruang kerja
            </button>
          }
        />
      </div>
    )
  return <History key={[db.id, me.id, param, query].join('.')} linked={linked} />
}
export function Notifications() {
  const { db, me, sheet } = useApp()
  return <InboxPanel key={[db.id, me.id, sheet?.id].join('.')} />
}

function InboxPanel() {
  const { close } = useApp()
  const [reminder, setReminder] = useState<EventLog>()
  const inbox = useRef<HTMLDivElement>(null)
  const previous = useRef<{ trigger: HTMLButtonElement; scroll: number } | null>(null)
  const schedule: Schedule = (event, trigger) => {
    previous.current = { trigger, scroll: trigger.closest('.sheet-body')?.scrollTop ?? 0 }
    history.pushState({ ...history.state, notificationReminder: event.id }, '', location.href)
    setReminder(event)
  }
  const backToInbox = () => {
    if (inbox.current && history.state?.notificationReminder === reminder?.id) history.back()
  }
  useLayoutEffect(() => {
    const parent = inbox.current?.closest('.sheet-body')
    if (!parent || !previous.current) return
    const title = parent.closest('dialog')?.querySelector<HTMLElement>('header h2')
    if (reminder) {
      parent.scrollTop = 0
      title?.focus({ preventScroll: true })
      return
    }
    const { trigger, scroll } = previous.current
    previous.current = null
    parent.scrollTop = scroll
    const target = trigger.isConnected && trigger.offsetHeight ? trigger : title
    target?.focus({ preventScroll: true })
  }, [reminder])
  useEffect(() => {
    if (!reminder) return
    function onBack(event: Event) {
      if (history.state?.panel !== 'notifications' || history.state?.notificationReminder) return
      event.preventDefault()
      setReminder(undefined)
    }
    window.addEventListener('teamour-before-back', onBack)
    return () => window.removeEventListener('teamour-before-back', onBack)
  }, [reminder])

  return (
    <Sheet title={reminder ? 'Atur pengingat' : 'Notifikasi'} onClose={reminder ? backToInbox : close}>
      <div ref={inbox} hidden={!!reminder}>
        <History onSnooze={schedule} />
      </div>
      {reminder && <Reminder event={reminder} close={backToInbox} />}
    </Sheet>
  )
}
