import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/inter'
import './styles/base.css'
import { Application } from './Application'
import { shared } from './shared'
import { SharedAccess } from './SharedAccess'
import { GlassLens } from './GlassLens'
import './styles/lens.css'
import { trackGlass } from './reflection'
import { installDropdowns } from './dropdowns'
import './styles/dropdowns.css'
import './styles/perceptual.css'

function RegistrationCue() {
  const [hint, show] = useState<{ left: number; bottom: number; label: string }>()
  useEffect(() => {
    let frame = 0
    const refresh = () => {
      frame = 0
      const page = document.querySelector<HTMLElement>('.access-screen[data-register="true"]')
      const entry = page?.querySelector<HTMLElement>('.local-entry')
      const form = entry?.querySelector<HTMLFormElement>('.access-form')
      if (!page || !entry || !form || document.querySelector('dialog[open]')) return show(undefined)
      const box = getComputedStyle(entry).display === 'contents' ? page : entry
      const rect = box.getBoundingClientRect()
      const bottom = Math.min(
        rect.bottom,
        (visualViewport?.height ?? innerHeight) + (visualViewport?.offsetTop ?? 0),
      )
      const submit = form.querySelector<HTMLButtonElement>('button[type=submit]')
      if (
        !submit ||
        submit.getBoundingClientRect().bottom <= bottom + 1 ||
        box.scrollHeight <= box.clientHeight + 1
      )
        return show(undefined)
      if (
        form.contains(document.activeElement) &&
        (document.activeElement?.getBoundingClientRect().bottom ?? 0) > bottom - 36
      )
        return show(undefined)
      const remaining = Array.from(form.querySelectorAll('input,select')).filter(
        (field) => field.getBoundingClientRect().bottom > bottom,
      ).length
      show({
        left: rect.left + rect.width / 2,
        bottom: Math.max(4, innerHeight - bottom + 4),
        label: remaining ? remaining + ' kolom lagi' : 'Lanjut ke tombol daftar',
      })
    }
    const queue = () => {
      if (!frame) frame = requestAnimationFrame(refresh)
    }
    const observer = new MutationObserver(() => {
      if (location.hash.includes('daftar') || document.querySelector('.registration-cue')) queue()
    })
    observer.observe(document.getElementById('root')!, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-register', 'open', 'data-text', 'data-face'],
    })
    window.addEventListener('resize', queue)
    document.addEventListener('scroll', queue, true)
    document.addEventListener('focusin', queue, true)
    visualViewport?.addEventListener('resize', queue)
    queue()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', queue)
      document.removeEventListener('scroll', queue, true)
      document.removeEventListener('focusin', queue, true)
      visualViewport?.removeEventListener('resize', queue)
      cancelAnimationFrame(frame)
    }
  }, [])
  return hint ? (
    <span
      className="registration-cue"
      style={{ left: hint.left, bottom: hint.bottom }}
      aria-hidden="true"
    >
      ↓ {hint.label}
    </span>
  ) : null
}
const releaseReflection = trackGlass()
const releaseDropdowns = installDropdowns()
if (import.meta.hot) import.meta.hot.dispose(releaseReflection)
if (import.meta.hot) import.meta.hot.dispose(releaseDropdowns)
createRoot(document.getElementById('root')!).render(
  <>
    <GlassLens />
    <RegistrationCue />
    {shared ? (
      <SharedAccess>{(s) => <Application key={s.userId} remote={s} />}</SharedAccess>
    ) : (
      <Application />
    )}
  </>,
)
