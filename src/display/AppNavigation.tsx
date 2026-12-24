import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Menu, Search, PanelLeftOpen, PanelLeftClose, type LucideIcon } from 'lucide-react'
import { ThemeButton } from '../access/Welcome'
import { Brand } from '../ui'
import { useAdaptive, updateAdaptive } from './adaptive'
import { useGlassSelection } from './useGlassSelection'

function useCompactHeader() {
  const [small, setSmall] = useState(false)
  useEffect(() => {
    const area = document.getElementById('konten')
    let last = false
    const update = () => {
      const offset = Math.max(window.scrollY, area?.scrollTop ?? 0)
      const next = last ? offset > 40 : offset > 96
      if (next !== last) {
        last = next
        setSmall(next)
      }
    }
    update()
    area?.addEventListener('scroll', update, { passive: true })
    window.addEventListener('scroll', update, { passive: true })
    return () => {
      area?.removeEventListener('scroll', update)
      window.removeEventListener('scroll', update)
    }
  }, [])
  return small
}

type HeaderProps = {
  active: string
  shortcuts: { key: string; label: string; Icon: LucideIcon; onClick: () => void }[]
  sidebar: ReactNode
  profile: ReactNode
  actions: ReactNode
  location: string
  context?: ReactNode
  menuOpen: boolean
  searchOpen: boolean
  menuLabel: string
  searchLabel: string
  homeLabel: string
  onHome: () => void
  onSearch: () => void
  onMenu: () => void
}

export function AppNavigation({
  active,
  shortcuts,
  sidebar,
  profile,
  actions,
  location,
  context,
  menuOpen,
  searchOpen,
  menuLabel,
  searchLabel,
  homeLabel,
  onHome,
  onSearch,
  onMenu,
}: HeaderProps) {
  const small = useCompactHeader()
  const header = useRef<HTMLElement>(null)
  const dock = useRef<HTMLElement>(null)
  const selection = useGlassSelection(active)
  useLayoutEffect(() => {
    const style = document.documentElement.style
    const measure = () => {
      style.setProperty('--header-height', (header.current?.offsetHeight ?? 0) + 'px')
      style.setProperty('--dock-height', (dock.current?.offsetHeight ?? 0) + 'px')
    }
    const observer = new ResizeObserver(measure)
    if (header.current) observer.observe(header.current)
    if (dock.current) observer.observe(dock.current)
    measure()
    return () => {
      observer.disconnect()
      style.removeProperty('--header-height')
      style.removeProperty('--dock-height')
    }
  }, [])
  const { rail } = useAdaptive()
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 1149px)').matches)
  useEffect(() => {
    const query = matchMedia('(max-width: 1149px)')
    const sync = () => setNarrow(query.matches)
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])
  const compact = rail === 'icons' || (rail === 'auto' && narrow)
  const toggle = () => updateAdaptive({ rail: compact ? 'expanded' : 'icons' })
  return (
    <>
      <header className="desk-bar" data-compact={small}>
        <div className="bar-leading">
          <div className="desk-mark">
            <button onClick={onHome} aria-label={homeLabel}>
              <Brand />
            </button>
            <button
              className="icon-btn rail-toggle"
              onClick={toggle}
              aria-label="Ubah lebar sidebar"
              aria-expanded={!compact}
              title={compact ? 'Perluas sidebar' : 'Ringkas sidebar'}
            >
              {compact ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
            </button>
          </div>
          {context ??
            (compact ? (
              <span className="bar-location" title={location}>
                {location}
              </span>
            ) : null)}
        </div>
        <div className="island" data-compact={small}>
          <button
            className="desk-search"
            aria-label={searchLabel}
            aria-keyshortcuts="Control+k Meta+k"
            aria-haspopup="dialog"
            title={searchLabel}
            onClick={onSearch}
          >
            <Search size={18} />
            <span>
              Cari<span className="island-detail">{searchLabel.slice(4)}</span>
            </span>
            <kbd aria-hidden="true" data-keys={navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'} />
          </button>
          {actions}
        </div>
        <div className="bar-trailing">
          <ThemeButton compact />
          {profile}
        </div>
      </header>
      <aside className="app-sidebar glass">{sidebar}</aside>
      <header ref={header} className="mobile-header" data-compact={small}>
        <button onClick={onHome} aria-label={homeLabel}>
          <Brand />
        </button>
        <div className="row">
          <div className="island" data-compact={small}>
            {actions}
          </div>
          <ThemeButton compact />
          <button
            className="icon-btn menu-trigger"
            aria-label={menuLabel}
            title={menuLabel}
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            data-current={!shortcuts.some(({ key }) => key === active)}
            onClick={onMenu}
          >
            <Menu size={21} />
          </button>
        </div>
      </header>
      <nav ref={dock} className="mobile-nav" data-compact={small} aria-label="Menu ponsel">
        <div className="mobile-links">
          {shortcuts.map(({ key, label, Icon, onClick }) => (
            <button
              key={key}
              title={label}
              aria-current={key === active ? 'page' : undefined}
              onClick={onClick}
            >
              {key === active && <span className="glass-lens" aria-hidden="true" ref={selection} />}
              <Icon size={19} />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <button
          className="mobile-search"
          aria-expanded={searchOpen}
          aria-label={searchLabel}
          aria-haspopup="dialog"
          onClick={onSearch}
        >
          <Search size={21} />
        </button>
      </nav>
    </>
  )
}
