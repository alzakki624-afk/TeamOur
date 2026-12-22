import { useEffect, useId, useRef, type ReactNode, type TouchEvent } from 'react'
import { ChevronDown, FolderKanban, Search as SearchIcon, X } from 'lucide-react'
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
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <div className="page-sub">{subtitle}</div>}
      </div>
      {action}
    </header>
  )
}
export function Avatar({ user, size = 40 }: { user?: User; size?: number }) {
  const initials = user?.name.trim().split(/\s+/) ?? []
  const name = initials.length > 1 ? initials[0][0] + initials.at(-1)![0] : initials[0]?.slice(0, 2)
  return (
    <span
      aria-hidden="true"
      className={'avatar hue-' + ((name?.charCodeAt(0) ?? 0) % 5)}
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.36)) }}
    >
      {name?.toUpperCase() || '?'}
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
  return (
    <div className="search-control">
      <SearchIcon />
      <input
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
          onClick={() => onChange('')}
        >
          <X />
        </button>
      )}
    </div>
  )
}
export function ProjectPicker() {
  const { project, projects, selectProject } = useApp()
  const list = projects.filter((p) => p.status !== 'Diarsipkan' || p.id === project?.id)
  if (!list.length) return null
  return (
    <label className="project-picker">
      <FolderKanban />
      <select
        value={project?.id ?? ''}
        aria-label="Pilih proyek"
        onChange={(event) => selectProject(event.target.value)}
      >
        {list.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <ChevronDown size={17} />
    </label>
  )
}
export function useSwipe(onNext: () => void, onPrevious: () => void) {
  const start = useRef([0, 0])
  return {
    onTouchStart: (e: TouchEvent) => {
      start.current = [e.touches[0].clientX, e.touches[0].clientY]
    },
    onTouchEnd: (e: TouchEvent) => {
      const dx = e.changedTouches[0].clientX - start.current[0],
        dy = e.changedTouches[0].clientY - start.current[1]
      if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.4) (dx < 0 ? onNext : onPrevious)()
    },
  }
}

export function Sheet({
  title,
  children,
  footer,
  onClose,
}: {
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null),
    start = useRef(0),
    id = useId()
  useEffect(() => {
    const node = ref.current!
    const previous = document.activeElement
    node.showModal()
    node.querySelector('button')?.focus({ preventScroll: true })
    const forward = (e: Event) => {
      const toast = (e as CustomEvent).detail
      if (document.querySelector('dialog[open]:last-of-type') === node)
        node.querySelector('.sheet-feedback')!.textContent = toast || ''
    }
    document.addEventListener('teamour-notice', forward)
    return () => {
      document.removeEventListener('teamour-notice', forward)
      node.close()
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className="team-sheet"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="sheet-inner">
        <header
          onTouchStart={(e) => (start.current = e.touches[0].clientY)}
          onTouchEnd={(e) => {
            if (e.changedTouches[0].clientY - start.current > 75) onClose()
          }}
        >
          <h2 id={id}>{title}</h2>
          <button className="icon-btn" type="button" aria-label="Tutup panel" onClick={onClose}>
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
