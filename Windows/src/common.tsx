import { useState, useEffect } from 'react'
import { Search, X, ChevronRight } from 'lucide-react'
export type Manifest = {
  name: string
  id: string
  type: 'ipa' | 'deb'
  version: string
  description: string
  author: string
  architecture: string
  minOS: string
  arm64?: { status: 'candidate' | 'unsupported'; reason?: string; frameworks: string[] }
  native?: {
    cpu: string
    minOS: string
    status: 'legacy' | 'modern' | 'protected' | 'unsupported'
  }
  fileName: string
  size: number
  fileCount: number
  files: string[]
  themeIcons?: Record<string, string>
  webApp?: boolean
  installedAt: string | null
  icon: string | null
  sha256: string
}
export type LegacyState = {
  cached: boolean
  phase: 'idle' | 'preparing' | 'running' | 'failed'
  message?: string
}
export type Download = { name: string; token: string | null }
export type CatalogItem = {
  key: string
  id: string
  name: string
  type: 'ipa' | 'deb'
  version: string
  source: string
  section: string
  size: number
  available: boolean
  bundled: boolean
}
export type CatalogResult = {
  items: CatalogItem[]
  total: number
  page: number
  pageSize: number
  updatedAt: string | null
  sources: string[]
}
export type Link = { name: string; url: string }
export type EventData = {
  type: string
  command?: string
  url?: string
  name?: string
  token?: string | null
  id?: string
  title?: string
  loading?: boolean
  error?: string
  back?: boolean
  forward?: boolean
  visited?: boolean
}
declare global {
  interface Window {
    device: {
      iphone?: boolean
      tweakMode: (enabled: boolean) => Promise<void>
      arm64Image: (
        sha: string,
      ) => Promise<{
        binary: Uint8Array
        image: unknown
        artwork: { name: string; width: number; height: number; url: string }[]
      }>
      legacy: (
        action: 'status' | 'start' | 'place' | 'stop',
        sha: string,
        bounds?: number[],
      ) => Promise<LegacyState>
      bundle: (op: string, payload?: string | number[]) => Promise<void>
      liftGuest: (progress: number) => Promise<void>
      web: (action: string, id?: string, payload?: string | number[]) => Promise<void>
      window: (command: string, value?: number | string) => Promise<void>
      data: (type: string, value?: unknown) => Promise<any>
      subscribe: (cb: (data: EventData) => void) => () => void
      online: (value: boolean) => Promise<void>
      inspect: (f: File) => Promise<Manifest>
      searchPackages: (query: string, filter: string, page: number) => Promise<CatalogResult>
      refreshPackages: () => Promise<{
        count: number
        updatedAt: string | null
        sources: string[]
        failed: string[]
      }>
      reviewPackage: (key: string) => Promise<Manifest>
      download: (token: string) => Promise<Manifest>
      list: () => Promise<Manifest[]>
      install: (hash: string) => Promise<Manifest>
      remove: (id: string) => Promise<boolean>
    }
  }
}
export const onPhone = window.device?.iphone === true
export const isModify = (p: Manifest | undefined) =>
  p?.type === 'ipa' && p.id === 'app.m0d1fy.ios' && /^1\.[01](?:\.|$)/.test(p.version)
export const isLegacy = (p: Manifest | undefined) =>
  !onPhone && !!window.device?.legacy && p?.type === 'ipa' && p.native?.status === 'legacy' && !isModify(p)
export const isArm64 = (p: Manifest | undefined) =>
  !onPhone &&
  !!window.device?.arm64Image &&
  p?.type === 'ipa' &&
  p?.native?.status === 'modern' &&
  p.arm64?.status === 'candidate' &&
  !isModify(p)
export const canOpen = (p: Manifest | undefined) => isModify(p) || isLegacy(p) || isArm64(p) || !!p?.webApp
export function webVersion(item: Manifest) {
  if (onPhone || item.type !== 'ipa' || canOpen(item)) return ''
  try {
    const raw = localStorage.getItem('site.' + item.sha256)
    if (!raw) return ''
    const url = new URL(raw)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
  } catch {
    return ''
  }
}
export const labels: Record<string, string> = {
  appstore: 'App Store',
  tips: 'Tips',
  sileo: 'Sileo',
  zebra: 'Zebra',
  cert: 'Cert Hub',
  safari: 'Safari',
  settings: 'Settings',
  photos: 'Photos',
  camera: 'Camera',
  clock: 'Clock',
  calendar: 'Calendar',
  notes: 'Notes',
  reminders: 'Reminders',
  calculator: 'Calculator',
  files: 'Files',
  music: 'Music',
  messages: 'Messages',
  phone: 'Phone',
  contacts: 'Contacts',
  maps: 'Maps',
  weather: 'Weather',
  shortcuts: 'Shortcuts',
}
export const initialOrder = [
  'sileo',
  'zebra',
  'cert',
  'files',
  'photos',
  'camera',
  'clock',
  'maps',
  'notes',
  'reminders',
  'calculator',
  'settings',
  'calendar',
  'weather',
  'contacts',
  'shortcuts',
]
export const dock = ['phone', 'safari', 'messages', 'music']
export type AppProps = {
  id: string
  active: boolean
  notify: (message: string) => void
  open: (id: string) => void
}
export type Packages = {
  items: Manifest[]
  pick: () => void
  preview: (item: Manifest) => void
  downloads: Download[]
  importDownload: (token: string) => void
}
export function useSaved<T>(key: string, initial: T) {
  const [value, set] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw ? JSON.parse(raw) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      console.error('Cannot save ' + key)
    }
  }, [value, key])
  return [value, set] as const
}
export const bytes = (n: number) =>
  n < 1024 ? n + ' B' : n < 1048576 ? Math.ceil(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
export const clockTime = (d: Date, am = false) =>
  d
    .toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: am,
    })
    .replace(/ (AM|PM)/, '')
export function Filter({
  value,
  set,
  placeholder = 'Search',
  focus = false,
}: {
  value: string
  set: (s: string) => void
  placeholder?: string
  focus?: boolean
}) {
  return (
    <label className="filter">
      <Search size={18} />
      <input
        autoFocus={focus}
        placeholder={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      {value && (
        <button aria-label="Clear" onClick={() => set('')}>
          <X size={13} strokeWidth={3} />
        </button>
      )}
    </label>
  )
}
export function Toggle({ on, change, label }: { on: boolean; change: (on: boolean) => void; label: string }) {
  return (
    <button
      aria-label={label}
      role="switch"
      aria-checked={on}
      onClick={() => change(!on)}
      className={'toggle ' + (on ? 'checked' : '')}
    />
  )
}
export function Row({
  icon,
  title,
  detail,
  onClick,
  downloadToken,
  red = false,
}: {
  icon?: React.ReactNode
  title: string
  detail?: React.ReactNode
  onClick?: () => void
  downloadToken?: string
  red?: boolean
}) {
  const El = onClick ? 'button' : 'div'
  return (
    <El className={'row ' + (red ? 'red' : '')} onClick={onClick} data-package-download={downloadToken}>
      {icon}
      <div className="rowContent">
        <span>{title}</span>
        {detail !== undefined && <div className="detail">{detail}</div>}
        {onClick && <ChevronRight size={17} strokeWidth={2.5} />}
      </div>
    </El>
  )
}
export function Empty({ icon, title, body }: { icon: React.ReactNode; title: string; body?: string }) {
  return (
    <div className="empty">
      {icon}
      <h3>{title}</h3>
      {body && <p>{body}</p>}
    </div>
  )
}
export const errorText = (e: unknown) =>
  String(e)
    .split(/Error: /)
    .pop()!
    .slice(0, 230)
