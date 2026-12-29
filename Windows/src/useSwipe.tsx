import { useEffect, useRef, useState } from 'react'

type Crossing = { from: number; to: number; phase: 'dragging' | 'settling' }

// Today is at -1 and the App Library follows the last Home Screen. Only mount
// the neighboring page when needed. Pointer motion updates the compositor
// without rendering every background app on each movement.
export function useSwipe(
  pane: string,
  page: number,
  last: number,
  home: boolean,
  motion: boolean,
  next: (direction: number) => void,
) {
  const display = useRef<HTMLDivElement>(null)
  const [crossing, setCrossing] = useState<Crossing | null>(null)
  const library = last + 1
  const center = pane === 'today' ? -1 : pane === 'library' ? library : page
  const enabled = home || pane === 'today' || pane === 'library'
  const active = enabled && motion ? crossing : null
  const width = display.current?.clientWidth || 393
  const side = center < 0 || center > last
  const includes = (index: number) => active?.from === index || active?.to === index
  const pages = [page]
  if (active) {
    for (const index of [active.from, active.to]) {
      if (index >= 0 && index <= last && !pages.includes(index)) pages.push(index)
    }
    pages.sort((a, b) => a - b)
  }
  useEffect(() => {
    if (!enabled || !motion) setCrossing(null)
    else if (crossing?.phase === 'settling') {
      const timer = setTimeout(() => setCrossing(null), 310)
      return () => clearTimeout(timer)
    }
  }, [crossing, enabled, motion])

  function destination(dx: number) {
    return Math.min(library, Math.max(-1, center - Math.sign(dx)))
  }
  function track(dx: number) {
    const el = display.current
    if (!enabled || !motion || !el) return
    const to = destination(dx)
    const pixels = to === center ? dx / (3 + Math.abs(dx) / 48) : Math.min(width, Math.max(-width, dx))
    const progress = Math.abs(pixels) / width
    const blur = side ? (to === center ? 1 : 1 - progress) : to < 0 || to > last ? progress : 0
    el.style.setProperty('--drag-x', pixels + 'px')
    el.style.setProperty('--drag-blur', String(blur))
    if (active?.phase !== 'dragging' || active.to !== to) {
      setCrossing({ from: center, to, phase: 'dragging' })
    }
  }
  function release(dx: number, cancel = false) {
    const to = destination(dx)
    const commit = !cancel && enabled && Math.abs(dx) >= 35 && to !== center
    if (motion && enabled) {
      setCrossing({ from: center, to: commit ? to : (active?.to ?? to), phase: 'settling' })
    }
    if (commit) next(to - center)
  }
  function position(index: number) {
    const base = (index - center) * width
    return { transform: 'translate3d(calc(' + base + 'px + var(--page-x, 0px)), 0, 0)' }
  }
  return {
    display,
    enabled,
    pages,
    position,
    track,
    release,
    phase: active?.phase,
    side,
    interrupt: () => setCrossing(null),
    today: pane === 'today' || includes(-1),
    library: pane === 'library' || includes(library),
  }
}
