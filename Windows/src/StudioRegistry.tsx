import { useEffect, useState } from 'react'
import { Clock3, Grid2X2, PanelsTopLeft, Palette, SlidersHorizontal, Info } from 'lucide-react'
import { errorText, type Manifest, type CatalogItem } from './common'
import './studios.css'

export const studios = [
  {
    key: 'home',
    name: 'Home Studio',
    note: 'Layout, widgets and icon styles',
    icon: Grid2X2,
    color: '#386bff',
    end: '#52bafa',
  },
  {
    key: 'dock',
    name: 'Dock Studio',
    note: 'Glass, spacing and shortcuts',
    icon: PanelsTopLeft,
    color: '#04a076',
    end: '#39d6c0',
  },
  {
    key: 'lock',
    name: 'Lock Studio',
    note: 'Clock, date and shortcuts',
    icon: Clock3,
    color: '#8241e8',
    end: '#de81f7',
  },
  {
    key: 'control',
    name: 'Control Studio',
    note: 'Control Center tiles and actions',
    icon: SlidersHorizontal,
    color: '#e57216',
    end: '#ffb741',
  },
  {
    key: 'color',
    name: 'Color Studio',
    note: 'Wallpaper, icons and status bar',
    icon: Palette,
    color: '#ef375f',
    end: '#ff85ac',
  },
] as const
export type Studio = (typeof studios)[number]
export type StudioKey = Studio['key']
export const studioFor = (p?: Pick<Manifest, 'type' | 'id'> | null) =>
  p?.type === 'deb' ? studios.find((t) => p.id === 'app.ifakeos.' + t.key + 'studio') : undefined
export function StudioIcon({ spec, size = 30 }: { spec: Studio; size?: number }) {
  const Glyph = spec.icon
  return (
    <span
      className="studioBadge"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.23,
        background: 'linear-gradient(155deg,' + spec.end + ',' + spec.color + ')',
      }}
    >
      <Glyph size={size * 0.62} strokeWidth={2.25} />
    </span>
  )
}
export function StudioShelf({
  items,
  getPackage,
  preview,
  open,
}: {
  items: Manifest[]
  getPackage: (key: string) => void
  preview: (p: Manifest) => void
  open: (id: string) => void
}) {
  const [entries, setEntries] = useState<CatalogItem[]>([])
  const [error, fail] = useState('')
  useEffect(() => {
    let mounted = true
    window.device
      .searchPackages('', 'Bundled', 0)
      .then((r) => {
        if (mounted) setEntries(r.items)
      })
      .catch((e) => {
        if (mounted) fail(errorText(e))
      })
    return () => {
      mounted = false
    }
  }, [])
  return (
    <div className="studioShelf">
      <div className="studioHeading">
        <h2>Customize iFakeOS</h2>
        <button onClick={() => open('tweaks')}>Settings</button>
      </div>
      <div className="section">
        {studios.map((t) => {
          const installed = items.find((p) => studioFor(p) === t)
          const entry = entries.find((p) => studioFor(p) === t)
          return (
            <div className="installedRow" key={t.key}>
              <button
                className="packageRow"
                disabled={!installed && !entry?.available}
                onClick={() => (installed ? open('tweak:' + t.key) : entry && getPackage(entry.key))}
              >
                <StudioIcon spec={t} size={43} />
                <div>
                  <strong>{t.name}</strong>
                  <small>{t.note}</small>
                </div>
                <span className="getPill">{installed ? 'Settings' : entry?.available ? 'Get' : '—'}</span>
              </button>
              {installed && (
                <button
                  className="installedInfo"
                  aria-label={'Manage ' + t.name}
                  onClick={() => preview(installed)}
                >
                  <Info size={21} />
                </button>
              )}
            </div>
          )
        })}
      </div>
      <p className="foot">{error || 'Install a tweak, then open Settings → Tweaks to make it yours.'}</p>
    </div>
  )
}
