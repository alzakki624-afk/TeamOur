// Limit the moving edge reflection to the surface under the pointer.
export function trackGlass() {
  const media = matchMedia(
    '(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference) and (forced-colors:none)',
  )
  let active: HTMLElement | null = null
  let frame = 0
  let point: PointerEvent
  function clear() {
    if (!active) return
    active.removeAttribute('data-reflection')
    active.style.removeProperty('--light-x')
    active.style.removeProperty('--light-y')
    active = null
  }
  function draw() {
    frame = 0
    const root = document.documentElement.dataset
    if (
      !media.matches ||
      root.glass === 'solid' ||
      root.motion === 'reduced' ||
      !(point.target instanceof Element)
    )
      return clear()
    const next = point.target.closest<HTMLElement>(
      '.glass, .card, .island, .mobile-links, .mobile-search, .login-method, .sheet-inner, .roles, .desk-bar, .mobile-header',
    )
    if (active !== next) clear()
    if (!next || !next.isConnected) return
    active = next
    const rect = next.getBoundingClientRect()
    const ratio = next.offsetWidth / rect.width || 1
    next.style.setProperty('--light-x', Math.round((point.clientX - rect.left) * ratio) + 'px')
    next.style.setProperty('--light-y', Math.round((point.clientY - rect.top) * ratio) + 'px')
    next.setAttribute('data-reflection', '')
  }
  function move(e: PointerEvent) {
    if (e.pointerType !== 'mouse') return
    point = e
    frame ||= requestAnimationFrame(draw)
  }
  function reset() {
    cancelAnimationFrame(frame)
    frame = 0
    clear()
  }
  document.addEventListener('pointermove', move, { passive: true })
  document.addEventListener('pointerleave', reset)
  window.addEventListener('blur', reset)
  return () => {
    reset()
    document.removeEventListener('pointermove', move)
    document.removeEventListener('pointerleave', reset)
    window.removeEventListener('blur', reset)
  }
}
