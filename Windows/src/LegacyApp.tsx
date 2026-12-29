import { useEffect, useRef, useState } from 'react'
import { Cpu, LoaderCircle, Play, Square } from 'lucide-react'
import type { LegacyState, Manifest } from './common'
import { PackageIcon } from './Packages'
import './legacy.css'

function bounds(view: HTMLDivElement | null) {
  if (!view) return
  const { x, y, width, height } = view.getBoundingClientRect()
  return [x, y, width, height]
}

export function LegacyApp({ item, active }: { item: Manifest; active: boolean }) {
  const sha = item.sha256
  const viewport = useRef<HTMLDivElement>(null)
  const serial = useRef(0)
  const [state, set] = useState<LegacyState>()
  const { phase, cached, message } = state || {}
  const busy = phase === 'preparing'
  const live = phase === 'running'

  useEffect(() => {
    if (!active) return
    let timer = 0
    const poll = async () => {
      const request = serial.current
      try {
        const result = await window.device.legacy('status', sha)
        if (request === serial.current) set(result)
      } finally {
        if (!disposed) timer = window.setTimeout(poll, 450)
      }
    }
    let disposed = false
    void poll()
    const place = () => void window.device.legacy('place', sha, bounds(viewport.current))
    window.addEventListener('resize', place)
    const observer = new ResizeObserver(place)
    observer.observe(viewport.current!)
    const afterLaunch = window.setTimeout(place, 500)
    return () => {
      disposed = true
      serial.current++
      window.clearTimeout(timer)
      window.clearTimeout(afterLaunch)
      observer.disconnect()
      window.removeEventListener('resize', place)
      void window.device.legacy('stop', sha)
      set(undefined)
    }
  }, [active, sha])
  async function command(action: 'start' | 'stop') {
    const request = ++serial.current
    const next = await window.device.legacy(action, sha, bounds(viewport.current))
    if (request === serial.current) set(next)
  }
  return (
    <div className="screen legacyApp">
      <header>
        <Cpu size={19} />
        touchHLE<span>{item.native?.cpu.toUpperCase()}</span>
      </header>
      <div className="legacyViewport" ref={viewport} data-phase={phase}>
        {phase !== 'running' && (
          <div className="legacyIntro">
            <PackageIcon item={item} size={83} />
            <h1>{item.name}</h1>
            <small>
              {item.native?.minOS ? 'iPhone OS ' + item.native.minOS + ' · ' : ''}
              32-bit app
            </small>
            {busy || !state ? (
              <>
                <LoaderCircle className="legacySpinner" size={28} />
                <p>{!state ? 'Checking runtime…' : cached ? 'Starting app…' : 'Downloading touchHLE…'}</p>
              </>
            ) : (
              <>
                <p>{message || 'Run this app’s original iPhone code locally. Only open IPAs you trust.'}</p>
                <button className="legacyRun" onClick={() => command('start')}>
                  <Play size={16} fill="currentColor" />
                  {cached ? 'Run App' : 'Download & Run'}
                </button>
                <small>{cached ? 'touchHLE 0.3.0 · Offline' : 'One-time download from GitHub · 17 MB'}</small>
              </>
            )}
          </div>
        )}
      </div>
      <footer>
        {live || busy ? (
          <>
            <strong>{item.name}</strong>
            <button className="legacyStop" onClick={() => command('stop')}>
              <Square size={12} fill="currentColor" />
              {busy ? 'Cancel' : 'Stop'}
            </button>
          </>
        ) : (
          <span>Early iPhone apps only. Compatibility varies.</span>
        )}
      </footer>
    </div>
  )
}
