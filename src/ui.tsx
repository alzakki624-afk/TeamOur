import { useEffect, useId, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import {
  FileCheck2,
  ShieldAlert,
  UsersRound,
  ChevronDown,
  FolderKanban,
  Search as SearchIcon,
  X,
} from 'lucide-react'
import { useApp } from './app'
import type { User } from './model'

export function Brand() {
  return (
    <span className="brand">
      <img src="./mark.svg" width="40" height="40" alt="" />
      TeamOur
    </span>
  )
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle?: ReactNode
  action?: ReactNode
}) {
  const { page } = useApp()
  const Icon =
    page === 'risks'
      ? ShieldAlert
      : page === 'team'
        ? UsersRound
        : page === 'evidence'
          ? FileCheck2
          : null
  return (
    <header className="page-header">
      <div>
        <h1 className={Icon ? 'section-heading' : undefined}>
          {Icon && <Icon size={23} />}
          {title}
        </h1>
        {subtitle && <div className="page-sub">{subtitle}</div>}
      </div>
      {action}
    </header>
  )
}
export function Avatar({ user, size = 40 }: { user?: User; size?: number }) {
  const [failed, setFailed] = useState<string>()
  const photo = user?.photo
  const initials = user?.name.trim().split(/\s+/) ?? []
  const name = initials.length > 1 ? initials[0][0] + initials.at(-1)![0] : initials[0]?.slice(0, 2)
  return (
    <span
      aria-hidden="true"
      className={'avatar hue-' + ((name?.charCodeAt(0) ?? 0) % 5)}
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.36)) }}
    >
      {photo && photo !== failed && photo.startsWith('data:image/jpeg;base64,') ? (
        <img
          src={photo}
          alt=""
          width={size}
          height={size}
          style={{ borderRadius: 'inherit', objectFit: 'cover' }}
          onError={() => setFailed(photo)}
        />
      ) : (
        name?.toUpperCase() || '?'
      )}
    </span>
  )
}
export function Badge({
  tone = 'blue',
  children,
}: {
  tone?: 'blue' | 'green' | 'red' | 'amber' | 'neutral'
  children: ReactNode
}) {
  return <span className={'badge badge-' + tone}>{children}</span>
}
export function Empty({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <span className="empty-art">
        <FolderKanban size={34} />
      </span>
      <h2>{title}</h2>
      {description && <p className="muted">{description}</p>}
      {action}
    </div>
  )
}
export function Search({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (s: string) => void
  placeholder: string
}) {
  const field = useRef<HTMLInputElement>(null)
  return (
    <div className="search-control">
      <SearchIcon />
      <input
        ref={field}
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          className="icon-btn"
          aria-label="Hapus pencarian"
          onClick={() => {
            onChange('')
            field.current?.focus({ preventScroll: true })
          }}
        >
          <X />
        </button>
      )}
    </div>
  )
}
export function ProjectPicker() {
  const { project, projects, selectProject, page } = useApp()
  const list = projects.filter(
    (p) => p.status !== 'Diarsipkan' || p.id === project?.id || page === 'reports',
  )
  const [choosing, show] = useState(false)
  const [query, filter] = useState('')
  if (!list.length) return null
  if (list.length > 8 || list.some((p) => p.name.length > 28)) {
    const matches = list.filter((p) =>
      p.name.toLocaleLowerCase('id').includes(query.trim().toLocaleLowerCase('id')),
    )
    return (
      <>
        <button
          type="button"
          className="project-picker project-chooser"
          aria-haspopup="dialog"
          aria-label={'Pilih proyek, saat ini ' + project?.name}
          title={project?.name}
          onClick={() => {
            filter('')
            show(true)
          }}
        >
          <FolderKanban />
          <span>{project?.name ?? 'Pilih proyek'}</span>
          <ChevronDown size={17} />
        </button>
        {choosing && (
          <Sheet title="Pilih proyek" onClose={() => show(false)}>
            <div className="stack">
              {list.length > 4 && (
                <Search value={query} onChange={filter} placeholder="Cari nama proyek" />
              )}
              {matches.map((p) => (
                <button
                  key={p.id}
                  className="project-choice"
                  aria-current={p.id === project?.id ? 'true' : undefined}
                  onClick={() => {
                    show(false)
                    selectProject(p.id)
                  }}
                >
                  <strong>{p.name}</strong>
                  <span className="small muted">
                    {p.status}
                    {p.id === project?.id ? ' · Terpilih' : ''}
                  </span>
                </button>
              ))}
              {!matches.length && <p role="status">Nama proyek tidak ditemukan. Coba kata lain.</p>}
            </div>
          </Sheet>
        )}
      </>
    )
  }
  return (
    <label className="project-picker">
      <FolderKanban />
      <select
        value={project?.id ?? ''}
        aria-label="Pilih proyek"
        title={project?.name}
        onChange={(event) => selectProject(event.target.value)}
      >
        {list.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.status === 'Diarsipkan' ? ' (arsip)' : ''}
          </option>
        ))}
      </select>
      <ChevronDown size={17} />
    </label>
  )
}
export function useSwipe(onNext: () => void, onPrevious: () => void) {
  const start = useRef<number[]>([])
  return {
    onTouchStart: (e: TouchEvent) => {
      start.current = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : []
    },
    onTouchCancel: () => {
      start.current = []
    },
    onTouchEnd: (e: TouchEvent) => {
      if (!start.current.length || e.touches.length || e.changedTouches.length !== 1) return
      const dx = e.changedTouches[0].clientX - start.current[0],
        dy = e.changedTouches[0].clientY - start.current[1]
      if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.4) (dx < 0 ? onNext : onPrevious)()
    },
  }
}

function reduceMotion() {
  return (
    document.documentElement.dataset.motion === 'reduced' ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export function Sheet({
  title,
  children,
  footer,
  onClose,
  island = false,
  menu = false,
  accountHeader,
}: {
  title: ReactNode
  island?: boolean
  menu?: boolean
  accountHeader?: ReactNode
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null),
    start = useRef<number[]>([]),
    id = useId()
  const exit = useRef(onClose)
  exit.current = onClose
  function direction() {
    if (!menu || !matchMedia('(max-width:767px),(max-width:1023px) and (max-height:510px)').matches)
      return 0
    const side = document.documentElement.dataset.mobileMenu
    return side === 'left' ? -1 : side === 'right' ? 1 : 0
  }
  function resetDrag() {
    start.current = []
    const node = ref.current
    if (!node) return
    node.style.removeProperty('transform')
    node.removeAttribute('data-dragging')
  }
  function dismiss() {
    const node = ref.current
    if (!node || node.dataset.closing) return
    if (reduceMotion()) {
      onClose()
      return
    }
    node.dataset.closing = '1'
    const mobile = matchMedia('(max-width:767px),(max-width:1023px) and (max-height:510px)').matches
    const destination = direction()
      ? 'translateX(' + direction() * 100 + '%)'
      : mobile
        ? 'translateY(100%)'
        : island
          ? 'translateY(-10px) scale(.68, .18)'
          : accountHeader
            ? 'translateY(-6px) scale(.96)'
            : 'translateX(100%)'
    node
      .animate(
        [
          { transform: node.style.transform || 'translate(0)', opacity: 1 },
          { transform: destination, opacity: 0 },
        ],
        { duration: 155, easing: 'ease-in' },
      )
      .finished.then(() => {
        if (node.isConnected) {
          delete node.dataset.closing
          exit.current()
        }
      })
      .catch(() => {})
  }
  useEffect(() => {
    const node = ref.current!
    const previous = document.activeElement
    const ownHistory =
      !history.state?.panel &&
      !history.state?.localSheet &&
      !/^#\/app\/(team|workspace|risks|evidence)\/.+/.test(location.hash)
    if (ownHistory) history.pushState({ localSheet: id }, '', location.href)
    function onBack() {
      if (ownHistory && history.state?.localSheet !== id) exit.current()
    }
    window.addEventListener('popstate', onBack)
    node.showModal()
    const viewport = window.visualViewport
    function fitKeyboard() {
      if (!viewport) return
      const inset = window.innerHeight - viewport.height
      if (viewport.scale === 1 && inset > 100 && matchMedia('(pointer:coarse)').matches) {
        node.style.setProperty('--visible-height', viewport.height + 'px')
        node.style.setProperty('--keyboard-bottom', Math.max(0, inset - viewport.offsetTop) + 'px')
        node.dataset.keyboard = 'open'
      } else {
        delete node.dataset.keyboard
      }
    }
    fitKeyboard()
    viewport?.addEventListener('resize', fitKeyboard)
    viewport?.addEventListener('scroll', fitKeyboard)
    const first = node.querySelector<HTMLElement>(
      '[data-initial-focus], input:not([hidden],[type=hidden],[type=radio],[type=checkbox],[disabled]),textarea:not([disabled])',
    )
    const title = node.querySelector<HTMLElement>('header h2')
    const target =
      !matchMedia('(pointer: coarse)').matches &&
      first &&
      first.offsetWidth &&
      first.getBoundingClientRect().top < node.getBoundingClientRect().bottom - 100
        ? first
        : title
    target?.focus({ preventScroll: true })
    const forward = (e: Event) => {
      const toast = (e as CustomEvent).detail
      if (document.querySelector('dialog[open]:last-of-type') === node)
        node.querySelector('.sheet-feedback')!.textContent = toast || ''
    }
    document.addEventListener('teamour-notice', forward)
    return () => {
      window.removeEventListener('popstate', onBack)
      if (ownHistory && history.state?.localSheet === id) history.back()
      document.removeEventListener('teamour-notice', forward)
      viewport?.removeEventListener('resize', fitKeyboard)
      viewport?.removeEventListener('scroll', fitKeyboard)
      node.close()
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={
        accountHeader
          ? 'team-sheet account-sheet'
          : island
            ? 'team-sheet island-results'
            : menu
              ? 'team-sheet menu-sheet'
              : 'team-sheet'
      }
      aria-labelledby={id}
      onKeyDown={(event) => {
        if (
          island &&
          event.key === 'Escape' &&
          !event.nativeEvent.isComposing &&
          event.target instanceof HTMLInputElement &&
          event.target.type === 'search'
        ) {
          event.preventDefault()
          dismiss()
        }
      }}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss()
      }}
    >
      <div className="sheet-inner">
        <header>
          <span
            aria-hidden="true"
            className="drag-grip"
            onTouchStart={(e) => {
              start.current = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : []
            }}
            onTouchMove={(e) => {
              const node = ref.current
              if (
                !node ||
                node.dataset.closing ||
                start.current.length !== 2 ||
                e.touches.length !== 1 ||
                reduceMotion()
              )
                return
              const dy = Math.max(0, e.touches[0].clientY - start.current[1])
              node.dataset.dragging = 'true'
              const side = direction()
              const dx = Math.max(0, (e.touches[0].clientX - start.current[0]) * side)
              node.style.transform = side
                ? 'translateX(' + side * Math.min(dx, node.clientWidth) + 'px)'
                : 'translateY(' + Math.min(dy, node.clientHeight) + 'px)'
            }}
            onTouchCancel={resetDrag}
            onTouchEnd={(e) => {
              if (start.current.length !== 2 || e.touches.length || e.changedTouches.length !== 1)
                return resetDrag()
              const dx = e.changedTouches[0].clientX - start.current[0],
                dy = e.changedTouches[0].clientY - start.current[1]
              const threshold = Math.max(48, Math.min(112, (ref.current?.clientHeight ?? 500) * 0.15))
              const side = direction()
              if (
                side
                  ? dx * side > Math.max(46, Math.abs(dy) * 1.4)
                  : dy > threshold && dy > Math.abs(dx) * 1.4
              )
                dismiss()
              else resetDrag()
              start.current = []
            }}
          />
          <h2 className={accountHeader ? 'sr-only' : undefined} id={id} tabIndex={-1}>
            {title}
          </h2>
          {accountHeader}
          <button className="icon-btn" type="button" aria-label="Tutup panel" onClick={dismiss}>
            <X />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
        <div className="sheet-feedback" role="status" />
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  )
}
