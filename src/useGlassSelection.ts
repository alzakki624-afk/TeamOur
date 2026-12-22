import { useLayoutEffect, useRef } from 'react'

// Animate only the lens. Labels, icons and touch targets stay fixed.
export function useGlassSelection(selected: string | number | boolean) {
  const lens = useRef<HTMLSpanElement>(null)
  const last = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const spot = lens.current
    const previous = last.current
    const next = spot?.parentElement ?? null
    last.current = next
    if (
      !spot ||
      !previous?.isConnected ||
      !next ||
      previous === next ||
      !previous.offsetWidth ||
      !next.offsetWidth ||
      document.documentElement.dataset.motion === 'reduced' ||
      matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !spot.animate
    )
      return
    const x = previous.offsetLeft - next.offsetLeft + (previous.offsetWidth - next.offsetWidth) / 2
    const y = previous.offsetTop - next.offsetTop
    if (Math.abs(y) > 4) return
    const animation = spot.animate(
      [
        { transform: 'translateX(' + x + 'px) scaleX(' + previous.offsetWidth / next.offsetWidth + ')' },
        { transform: 'translateX(' + x * 0.32 + 'px) scale(1.09,0.96)', offset: 0.4 },
        { transform: 'none' },
      ],
      { duration: 280, easing: 'cubic-bezier(.2,.65,.25,1)' },
    )
    return () => animation.cancel()
  }, [selected])
  return lens
}
