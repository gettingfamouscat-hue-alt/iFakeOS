import { createRoot } from 'react-dom/client'
import { useRef, useState, useEffect, type PointerEvent as Touch } from 'react'
import './base.css'
import {
  BellOff,
  ChevronRight,
  Grid2X2,
  Moon,
  Plane,
  Search,
  X,
  Trash2,
  SquarePen,
  AudioLines,
  ArrowUp,
  DownloadCloud,
  PackageOpen,
} from 'lucide-react'
import { Icon } from './Icon'
import {
  clockTime,
  dock,
  errorText,
  initialOrder,
  labels,
  useSaved,
  type Download,
  type Link,
  type Manifest,
} from './common'
import { useStudios } from './Studios'
import { studios, studioFor } from './StudioRegistry'
import { ControlCenter } from './ControlStudio'
import { LockFace, LockTools } from './LockStudio'
import { appearanceVars, homeSize, dockSize, customWallpaper, dockStyle, shortcutId } from './Appearance'
import { Settings, Shortcuts, WallpaperLayer, defaults, type Prefs } from './System'
import { Month, WeatherApp, WeatherWidget, useWeather } from './Weather'
import { AppStore, Manager, PackageIcon, PackageSheet, CertHub, WebInterface, type Preview } from './Packages'
import { Safari, Maps } from './Safari'
import { Utility } from './Utilities'
import { useSwipe } from './useSwipe'
import { Modify, modifyDefaults as originalLook, type ModifyPrefs } from './Modify'
import { onPhone, isArm64, isLegacy, isModify, canOpen, webVersion } from './common'
import { ArmApp } from './ArmApp'
import { LegacyApp } from './LegacyApp'
import { Tips } from './Tips'
import './effects.css'
import { Gallery } from './Gallery'
import { Communications } from './Communications'
import { Music, useMusic } from './Music'
import './home.css'

type Pane = 'home' | 'search' | 'center' | 'lock' | 'switcher' | 'library' | 'notifications' | 'today'
type Notice = { text: string; time: number }
type Swipe = {
  pointer: number
  started: number
  x: number
  y: number
  edge: 'home' | 'status' | ''
  scroller: HTMLElement | null
  startTop: number
  mode?: 'page' | 'lift' | 'held'
  pauseY?: number
  quickAction?: string
  guest?: boolean
}

// Touch screens already scroll lists natively. Give primary-button drags the
// same behavior without stealing sliders, native text selection, or editors.
function scrollTarget(start: Element, display: Element) {
  for (let el: Element | null = start; el && el !== display; el = el.parentElement) {
    if (
      el instanceof HTMLElement &&
      el.scrollHeight > el.clientHeight + 1 &&
      ['scroll', 'auto'].includes(getComputedStyle(el).overflowY)
    )
      return el
  }
  return null
}
const device = window.device
const dimensions = () =>
  onPhone ? Math.min(innerWidth / 393, innerHeight / 852) : Math.min(innerWidth / 426, innerHeight / 880)
function useDeviceScale() {
  const [scale, setScale] = useState(dimensions)
  useEffect(() => {
    const resize = () => setScale(dimensions())
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  return scale
}
function Status({
  s,
  now,
  color,
  showTime,
  clickTime,
  center,
  playing,
}: {
  s: Prefs
  now: Date
  color: string
  showTime: boolean
  clickTime: () => void
  center: () => void
  playing: boolean
}) {
  return (
    <div className="status" style={{ color }}>
      <button className="statusTime" aria-label="Notification Center" onClick={clickTime}>
        {showTime && clockTime(now, !s.clock24)}
        {s.focus ? <Moon size={12} fill="currentColor" /> : s.silent ? <BellOff size={12} /> : null}
      </button>
      <div className="island">
        {playing && (
          <>
            <Icon id="music" size={23} />
            <AudioLines size={19} color="#fe345e" />
          </>
        )}
      </div>
      <button className="statusIcons" aria-label="Control Center" onClick={center}>
        {s.airplane ? (
          <Plane fill="currentColor" size={17} style={{ transform: 'rotate(45deg)' }} />
        ) : (
          <svg width="19" height="13" fill="currentColor" viewBox="0 0 19 13">
            {[4.4, 7, 9.7, 12.5].map((h, i) => (
              <rect key={i} x={i * 4.7} y={12.7 - h} rx=".85" width="3.5" height={h} />
            ))}
          </svg>
        )}
        {s.wifi && (
          <svg width="17" height="14" viewBox="0 0 18 14" fill="currentColor">
            <path d="M.25 3.5Q9-3.9 17.75 3.5L15.6 5.8Q9 .25 2.4 5.8ZM3.5 7Q9 2.35 14.5 7L12.35 9.25Q9 6.45 5.65 9.25ZM6.8 10.5Q9 8.6 11.2 10.5L9.5 12.55Q9 13.1 8.5 12.55Z" />
          </svg>
        )}
        <span className="battery">
          <b>{s.percent && '100'}</b>
        </span>
      </button>
    </div>
  )
}
function App() {
  const [s, setPrefs] = useSaved<Prefs>('prefs', defaults)
  const patch = (v: Partial<Prefs>) => setPrefs((old) => ({ ...old, ...v }))
  const [photo, savePhoto] = useSaved('customWallpaper', '')
  const [theme, setTheme] = useSaved('theme', '')
  const [enabled, setEnabled] = useSaved('guest.tweaks', false)
  const tweaksAvailable = onPhone || enabled === true
  const [layout, saveOrder] = useSaved('order', initialOrder)
  // Keep stable slots in saved layouts, including layouts from older releases.
  const substitutions: Record<string, string> = tweaksAvailable ? {} : { sileo: 'appstore', zebra: 'tips' }
  const order = layout.map((id) => substitutions[id] || id)
  const reorder = (next: string[]) =>
    saveOrder(next.map((id) => Object.keys(substitutions).find((k) => substitutions[k] === id) || id))
  useEffect(() => {
    if (!onPhone) void device.tweakMode(tweaksAvailable)
  }, [tweaksAvailable])
  const [links, saveLinks] = useSaved<(Link & { id: string })[]>('webClips', [])
  const [now, time] = useState(new Date())
  const [pane, panel] = useState<Pane>('home')
  const [app, select] = useState('')
  const [leaving, exitApp] = useState('')
  const [recents, stack] = useState<string[]>([])
  const [popup, menu] = useState('')
  const [editing, edit] = useState(false)
  const [swap, setSwap] = useState('')
  const [toast, announce] = useState('')
  const [notices, saveNotices] = useSaved<Notice[]>('notifications', [])
  const [page, go] = useState(0)
  const [term, type] = useState('')
  const [libraryList, showLibraryList] = useState(false)
  const [items, update] = useState<Manifest[]>([])
  const [mod, setMod] = useSaved<ModifyPrefs>('modify.appearance', originalLook)
  const studio = useStudios(items, mod, (changes) => setMod((v) => ({ ...v, ...changes })), tweaksAvailable)
  const applied = studio.live
  const homePrefs = studio.active('home'),
    dockPrefs = studio.active('dock'),
    colorPrefs = studio.active('color'),
    lockPrefs = studio.active('lock')
  const [settingsTarget, showSettings] = useState({ section: '', key: 0 })
  const [managerKey, refreshManager] = useState({ sileo: 0, zebra: 0 })
  const showWidgets = homePrefs && homePrefs.widgets !== 'System' ? homePrefs.widgets !== 'Hidden' : s.widgets
  const dockApps = dockPrefs?.slots || dock
  const wallpaper = (
    <>
      <WallpaperLayer wall={s.wall} photo={photo} />
      {colorPrefs && <div className="wallOverlay" style={customWallpaper(colorPrefs)} />}
    </>
  )
  const effects = Object.entries(applied)
    .filter(([, on]) => on)
    .map(([key]) => 'mod-' + key)
    .join(' ')
  const [downloads, saveDownloads] = useState<Download[]>([])
  const [preview, review] = useState<Preview>(null)
  const [drag, over] = useState(false)
  const [origin, zoom] = useState('50% 50%')
  const [index, focusCard] = useState(0)
  const scale = useDeviceScale()
  const upload = useRef<HTMLInputElement>(null)
  const messageTimer = useRef<number>(0)
  const delay = useRef<number>(0)
  const noClick = useRef(false)
  const serial = useRef(0)
  const gesture = useRef<Swipe | null>(null)
  const wheel = useRef(0)
  const player = useMusic(s.volume, (v) => patch({ volume: v }))
  const weather = useWeather(s.wifi)
  const locked = pane === 'lock' || pane === 'notifications'
  const visible = pane === 'home' && !preview && !drag
  const home = !app && visible
  const visibleItems = tweaksAvailable ? items : items.filter((p) => p.type === 'ipa')
  const apps = visibleItems.filter((p) => !studioFor(p)).map((v) => 'package:' + v.id)
  // Keep the store beside sideloaded apps without creating an otherwise empty page.
  const hasApps = items.some((v) => v.type === 'ipa')
  const extras = [...(hasApps && tweaksAvailable ? ['appstore'] : []), ...apps, ...links.map((l) => l.id)]
  const all = Array.from(new Set([...order, ...dock, 'appstore', 'shortcuts', ...extras]))
  const extraPages = Math.ceil(extras.length / 24)
  const pager = useSwipe(pane, page, extraPages, home, s.motion, next)
  const overrides = tweaksAvailable ? items.find((i) => i.sha256 === theme)?.themeIcons : undefined
  const byId = (id: string) => items.find((x) => 'package:' + x.id === id)
  const webLink = (id: string) => links.find((x) => x.id === id)
  const originalTitle = (id: string) => labels[id] || byId(id)?.name || webLink(id)?.name || id
  const title = (id: string) => homePrefs?.aliases[id]?.trim() || originalTitle(id)
  function notify(message: string, save = true) {
    if (save) saveNotices((list) => [{ text: message, time: Date.now() }, ...list].slice(0, 14))
    if (s.focus && save) return
    announce(message)
    clearTimeout(messageTimer.current)
    messageTimer.current = window.setTimeout(() => announce(''), 2550)
  }
  function dismiss() {
    menu('')
    showLibraryList(false)
    type('')
    panel('home')
    edit(false)
    setSwap('')
    noClick.current = false
  }
  function closeSheet() {
    serial.current++
    review(null)
  }
  function homeScreen() {
    if (preview) {
      closeSheet()
      return
    }
    if (popup) {
      menu('')
      return
    }
    if (pane !== 'home' || editing) {
      dismiss()
      return
    }
    if (!app) go(0)
    if (app && s.motion) {
      exitApp(app)
      setTimeout(() => exitApp(''), 200)
    }
    announce('')
    select('')
    dismiss()
  }
  function open(id: string, source?: HTMLElement): void {
    if (
      !tweaksAvailable &&
      (['sileo', 'zebra', 'tweaks'].includes(id) ||
        /^(browse|tweak|get|manage):/.test(id) ||
        byId(id)?.type === 'deb')
    )
      return open('settings')
    if (id === 'settings' && !tweaksAvailable && app !== 'settings') {
      showSettings((prev) => ({ section: '', key: prev.key + 1 }))
    }
    if (id === 'tweaks' || id.startsWith('tweak:')) {
      const t = studio.installed.find((t) => id === 'tweak:' + t.key)
      showSettings((prev) => ({
        section: t?.name || 'Tweaks',
        key: prev.key + 1,
      }))
      return open('settings')
    }
    if (id.startsWith('view:')) {
      if (id === 'view:lock') return lock()
      if (id === 'view:control') return panel('center')
      homeScreen()
      go(0)
      return
    }
    if (id === 'browse:sileo' || id === 'browse:zebra') {
      const manager = id === 'browse:sileo' ? 'sileo' : 'zebra'
      refreshManager((keys) => ({ ...keys, [manager]: keys[manager] + 1 }))
      return open(manager)
    }
    if (id.startsWith('get:')) {
      const spec = studios.find((t) => id === 'get:' + t.key)
      const manager = studio.system.manager.toLowerCase()
      open('browse:' + manager)
      const request = ++serial.current
      window.device
        .searchPackages('', 'Bundled', 0)
        .then((data) => {
          if (request !== serial.current) return
          const item = data.items.find((p) => spec && studioFor(p) === spec)
          if (item?.available) void inspect({ key: item.key })
          else notify('This tweak is unavailable.')
        })
        .catch((e) => notify(errorText(e)))
      return
    }
    if (id.startsWith('manage:')) {
      const p = items.find((item) => 'manage:' + studioFor(item)?.key === id)
      if (p) review(p)
      return
    }
    const p = byId(id),
      l = webLink(id)
    dismiss()
    const tweak = studioFor(p)
    if (tweak) return open('tweak:' + tweak.key)
    const website = p ? webVersion(p) : l?.url
    if (website) {
      open('safari')
      setTimeout(() => window.dispatchEvent(new CustomEvent('safari-link', { detail: website })), 90)
      return
    }
    if (p && !canOpen(p)) {
      review(p.type === 'ipa' ? { unsupported: p } : p)
      return
    }
    if (!labels[id] && !canOpen(p)) return
    exitApp('')
    const rect = source?.getBoundingClientRect(),
      screen = document.querySelector('.display')?.getBoundingClientRect()
    zoom(
      rect && screen
        ? (rect.left + rect.width / 2 - screen.left) / scale +
            'px ' +
            (rect.top + rect.height / 2 - screen.top) / scale +
            'px'
        : '50% 50%',
    )
    stack((a) => [id, ...a.filter((x) => x !== id)])
    select(id)
    announce('')
  }
  function lock() {
    closeSheet()
    dismiss()
    panel('lock')
    announce('')
  }
  function switcher() {
    dismiss()
    focusCard(0)
    panel('switcher')
  }
  function kill(id: string) {
    const others = recents.filter((x) => x !== id)
    stack(others)
    focusCard((i) => Math.max(0, Math.min(i, others.length - 1)))
    if (app === id) select('')
    if (!others.length) dismiss()
  }
  function next(delta: number) {
    if (pane === 'switcher') {
      focusCard((i) => Math.max(0, Math.min(i + delta, recents.length - 1)))
      return
    }
    if ((pane === 'library' && delta < 0) || (pane === 'today' && delta > 0)) {
      dismiss()
      return
    }
    if (home && page === 0 && delta < 0) {
      panel('today')
      return
    }
    if (home) {
      if (page + delta > extraPages) panel('library')
      else go(Math.max(0, page + delta))
    }
  }
  async function inspect(file: File | string | { key: string }) {
    if (pane === 'lock') return
    const request = ++serial.current
    dismiss()
    review(typeof file === 'object' && 'key' in file ? 'fetching' : 'checking')
    try {
      const result = await (typeof file === 'string'
        ? device.download(file)
        : 'key' in file
          ? device.reviewPackage(file.key)
          : device.inspect(file))
      if (request === serial.current) review(result)
    } catch (e) {
      if (request === serial.current) review({ error: errorText(e) })
    }
  }
  useEffect(() => {
    void device
      .list()
      .then(update)
      .catch((e) => notify(errorText(e)))
    const timer = setInterval(() => time(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (page > extraPages) go(extraPages)
  }, [extraPages])
  useEffect(() => {
    void device.online(s.wifi)
  }, [s.wifi])
  function shortcut(command?: string) {
    if (command === 'install' && !locked && !preview) {
      dismiss()
      pick()
    }
    if (command === 'home') {
      closeSheet()
      dismiss()
      select('')
    }
    if (command === 'escape') homeScreen()
    if (command === 'lock') locked ? dismiss() : lock()
    if (command === 'switcher' && !locked && !preview) {
      if (pane === 'switcher') dismiss()
      else switcher()
    }
    if (command === 'location' && !locked && !preview && app !== 'safari') {
      open('safari')
      setTimeout(() => window.dispatchEvent(new CustomEvent('safari-key', { detail: 'location' })), 90)
    } else if (['location', 'tab', 'closeTab'].includes(command || '') && app === 'safari' && visible) {
      window.dispatchEvent(new CustomEvent('safari-key', { detail: command }))
    }
  }
  useEffect(() =>
    device.subscribe((e) => {
      if (e.type === 'download' && e.name) {
        saveDownloads((a) => [{ name: e.name!, token: e.token || null }, ...a].slice(0, 32))
        notify(e.name + ' saved. Open Safari Downloads to view.')
      }
      if (e.type === 'key') shortcut(e.command)
      if (e.type === 'install-download' && e.token && !locked && !preview) void inspect(e.token)
    }),
  )
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const commands: Record<string, string> = {
        h: 'home',
        l: 'location',
        m: 'minimize',
        q: 'quit',
        t: 'tab',
        w: 'closeTab',
        k: 'lock',
        b: 'switcher',
        i: 'install',
      }
      const cmd =
        e.ctrlKey && !e.altKey
          ? commands[e.key.toLowerCase()]
          : e.key === 'F11'
            ? 'fullscreen'
            : e.key === 'Escape'
              ? 'escape'
              : ''
      if (cmd) {
        e.preventDefault()
        if (!e.repeat) {
          if (['fullscreen', 'minimize', 'quit'].includes(cmd)) void device.window(cmd)
          else shortcut(cmd)
        }
        return
      }
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement ||
        preview
      )
        return
      if (locked && (e.key === 'Enter' || e.key === ' ')) dismiss()
      if (e.key === 'ArrowRight') next(1)
      if (e.key === 'ArrowLeft') next(-1)
      if (home && e.key === 'ArrowDown') panel('search')
      if (pane === 'switcher' && e.key === 'ArrowUp' && recents[index]) kill(recents[index])
      if ((pane === 'search' || (pane === 'library' && libraryList)) && e.key === 'Enter' && matches[0])
        open(matches[0])
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function press(e: Touch) {
    if (e.button !== 0 || !e.isPrimary) return
    if (pager.phase) pager.interrupt()
    delete (e.currentTarget as HTMLElement).dataset.lift
    clearTimeout(delay.current)
    noClick.current = false
    gesture.current = null
    const el = e.target as HTMLElement
    if (el.closest('input, textarea, select, [contenteditable=true], [role=slider]')) return
    const icon = el.closest<HTMLElement>('[data-app]')?.dataset.app || ''
    const edge = el.closest('[data-edge="home"]') ? 'home' : el.closest('.status') ? 'status' : ''
    const scroller = e.pointerType === 'mouse' && !edge ? scrollTarget(el, e.currentTarget) : null
    gesture.current = {
      pointer: e.pointerId,
      started: e.timeStamp,
      x: e.clientX,
      y: e.clientY,
      edge,
      scroller,
      startTop: scroller?.scrollTop ?? 0,
    }
    // Keep a swipe alive past the edge of the phone. Capture on the pressed
    // element so a simple release still clicks the original button.
    if (edge || home || pane !== 'home') el.setPointerCapture(e.pointerId)
    if (preview) return
    if ((home || pane === 'library') && icon && !editing && !popup) {
      const original = gesture.current
      delay.current = window.setTimeout(() => {
        if (gesture.current !== original || original.mode) return
        original.quickAction = icon
        menu(icon)
        noClick.current = true
      }, 525)
    } else if (home && !popup && !el.closest('button')) {
      delay.current = window.setTimeout(() => {
        edit(true)
        noClick.current = true
      }, 610)
    }
  }
  function move(e: Touch) {
    const g = gesture.current
    if (!g || g.pointer !== e.pointerId || g.mode === 'held') return
    const dx = (e.clientX - g.x) / scale
    const dy = (e.clientY - g.y) / scale
    if (g.mode === 'page') {
      pager.track(dx)
      return
    }
    if (!g.mode && Math.hypot(dx, dy) < (e.pointerType === 'mouse' ? 4 : 8)) return
    // Windows can deliver the first drag after the long-press timer on a
    // cold launch. Keep following the original pointer if it starts a swipe.
    if (
      (g.quickAction || (!popup && !noClick.current)) &&
      !preview &&
      !g.edge &&
      pager.enabled &&
      Math.abs(dx) > Math.abs(dy)
    ) {
      clearTimeout(delay.current)
      if (g.quickAction) {
        menu('')
        g.quickAction = undefined
        noClick.current = false
      }
      g.mode = 'page'
      e.currentTarget.setPointerCapture(e.pointerId)
      pager.track(dx)
      return
    }
    if (
      g.mode === 'lift' ||
      (app && visible && !noClick.current && g.edge === 'home' && dy < -8 && -dy > Math.abs(dx))
    ) {
      const display = e.currentTarget as HTMLElement
      g.mode = 'lift'
      if (s.motion) {
        const progress = Math.max(0, Math.min(1, -dy / 365))
        if (app === 'maps' || app === 'safari' || app.startsWith('package:')) {
          g.guest = true
          void device.liftGuest(progress)
        }
        display.dataset.lift = 'dragging'
        display.style.setProperty('--lift-scale', String(1 - progress * 0.33))
        display.style.setProperty('--lift-radius', progress * 53 + 'px')
        display.style.setProperty('--lift-y', -progress * 27 + 'px')
      }
      // Pause partway up the display to open the switcher. Keep small amounts of
      // mouse jitter from restarting the hold delay.
      if (g.pauseY !== undefined && Math.abs(dy - g.pauseY) < 8) return
      clearTimeout(delay.current)
      g.pauseY = dy
      // Reserve the bottom third for quick Home swipes even if rendering stalls.
      if (dy < -284) {
        delay.current = window.setTimeout(() => {
          if (gesture.current !== g) return
          g.mode = 'held'
          if (g.guest) void device.liftGuest(0)
          delete display.dataset.lift
          switcher()
          noClick.current = true
        }, 270)
      }
      return
    }
    clearTimeout(delay.current)
    if (g.scroller && Math.abs(dy) > Math.abs(dx)) {
      e.currentTarget.setPointerCapture(e.pointerId)
      g.scroller.scrollTop = g.startTop - dy
      noClick.current = true
    }
  }
  function lift(e: Touch) {
    const g = gesture.current
    if (!g || g.pointer !== e.pointerId) return
    clearTimeout(delay.current)
    gesture.current = null
    const dy = (e.clientY - g.y) / scale,
      dx = (e.clientX - g.x) / scale
    if (g.mode === 'page') {
      pager.release(dx)
      noClick.current = true
      return
    }
    if (g.mode === 'lift') {
      if (g.guest) void device.liftGuest(0)
      const display = e.currentTarget as HTMLElement
      if (dy < -35) {
        if (display.dataset.lift) display.dataset.lift = 'leaving'
        homeScreen()
      } else delete display.dataset.lift
      noClick.current = true
      return
    }
    if (popup || noClick.current) return
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 35) {
      // Decide a stationary hold on release. A delayed first move must
      // still be able to start a swipe from the indicator.
      if (g.edge === 'home' && visible && !editing && e.timeStamp - g.started >= 465) {
        switcher()
        noClick.current = true
      }
      return
    }
    if (g.edge === 'home' && dy < -35 && Math.abs(dy) > Math.abs(dx)) {
      if (home) switcher()
      else homeScreen()
    } else if (preview) return
    else if (Math.abs(dx) > Math.abs(dy)) {
      if (locked && dx < -50) open('camera')
      else if (!app || pane === 'switcher') next(dx < 0 ? 1 : -1)
      else return
    } else if (dy < 0) {
      if (pane === 'switcher' && g.edge !== 'home' && recents[index]) kill(recents[index])
      else if (pane !== 'home') dismiss()
      else if (home) switcher()
      else return
    } else {
      const r = e.currentTarget.getBoundingClientRect()
      if (g.y < r.top + 56 * scale) panel(g.x > r.left + r.width * 0.62 ? 'center' : 'notifications')
      else if (home) panel('search')
      else return
    }
    noClick.current = true
  }
  function icon(id: string, size = 60) {
    if (homePrefs?.icons[id] && labels[homePrefs.icons[id]])
      return <Icon id={homePrefs.icons[id]} size={size} date={now} />
    const p = byId(id),
      l = webLink(id)
    if (overrides?.[id])
      return <img className="themeIcon" width={size} height={size} draggable={false} src={overrides[id]} />
    if (p) return <PackageIcon item={p} size={size} />
    if (l)
      return (
        <span className="webIcon" style={{ width: size, height: size, fontSize: size * 0.53 }}>
          {l.name[0]?.toUpperCase()}
        </span>
      )
    return <Icon id={id} size={size} date={now} />
  }
  function tile(id: string, inDock = false, customKey?: string) {
    const size = inDock ? (dockPrefs ? dockSize(dockPrefs) : 60) : homePrefs ? homeSize(homePrefs) : 60
    return (
      <button
        key={customKey || id}
        aria-label={title(id)}
        data-app={id}
        className={'appTile ' + (swap === id ? 'swap' : '')}
        onClick={(e) => {
          if (!editing) return open(id, e.currentTarget)
          if (extras.includes(id) || inDock) {
            menu(id)
            return
          }
          if (!swap) setSwap(id)
          else {
            reorder(order.map((v) => (v === swap ? id : v === id ? swap : v)))
            setSwap('')
          }
        }}
      >
        {icon(id, size)}
        {!inDock && <span className="appName">{title(id)}</span>}
      </button>
    )
  }
  const pick = () => upload.current?.click()
  const sys = { s, patch, open }
  const pkg = {
    items: visibleItems,
    pick,
    preview: (p: Manifest) => review(p),
    downloads,
    importDownload: (token: string) => inspect(token),
  }
  function renderApp(id: string) {
    const props = {
      id,
      open,
      notify,
      active: id === app && visible,
      clock24: s.clock24,
    }
    const bundle = byId(id)
    if (bundle && isModify(bundle))
      return (
        <Modify
          key={bundle.sha256}
          active={props.active}
          open={(target) => (target === 'lock' ? lock() : open(target))}
          close={homeScreen}
          pick={pick}
          patch={(changes) => setMod((v) => ({ ...v, ...changes }))}
          prefs={mod}
          enabled={studio.system.enabled}
          tweaksAvailable={tweaksAvailable}
          config={studio.config}
          count={studio.installed.filter((t) => studio.active(t.key)).length}
          logo={studio.system.logo}
          manager={studio.system.manager}
          icon={bundle.icon}
          version={bundle.version}
        />
      )
    if (bundle && isArm64(bundle))
      return (
        <ArmApp
          key={bundle.sha256}
          item={bundle}
          active={props.active}
          retained={recents
            .filter((k) => isArm64(byId(k)))
            .slice(0, 2)
            .includes(id)}
        />
      )
    if (bundle && isLegacy(bundle))
      return <LegacyApp key={bundle.sha256} item={bundle} active={props.active} />
    if (bundle?.webApp) return <WebInterface key={bundle.sha256} item={bundle} active={props.active} />
    switch (id) {
      case 'tips':
        return <Tips open={open} pick={pick} />
      case 'appstore':
        return <AppStore {...props} {...pkg} online={s.wifi} getPackage={(key) => inspect({ key })} />
      case 'sileo':
      case 'zebra':
      case 'files':
        return (
          <Manager
            key={id === 'files' ? 0 : managerKey[id]}
            {...props}
            {...pkg}
            online={s.wifi}
            getPackage={(key) => inspect({ key })}
          />
        )
      case 'cert':
        return <CertHub {...props} {...pkg} online={s.wifi} />
      case 'safari':
        return (
          <Safari
            {...props}
            {...pkg}
            online={s.wifi}
            addShortcut={(link) => {
              if (links.some((a) => a.url === link.url)) return notify('Already on the Home Screen')
              saveLinks((a) => [...a, { ...link, id: 'link:' + crypto.randomUUID() }])
              notify('Added to Home Screen')
            }}
          />
        )
      case 'maps':
        return <Maps {...props} online={s.wifi} />
      case 'settings':
        return (
          <Settings
            key={settingsTarget.key}
            startAt={settingsTarget.section}
            studio={studio}
            setTweaksAvailable={(next) => {
              setEnabled(next)
              go(0)
              if (!next) {
                stack((current) =>
                  current.filter((id) => id !== 'sileo' && id !== 'zebra' && byId(id)?.type !== 'deb'),
                )
                exitApp('')
              }
              notify(next ? 'Sileo and Zebra added to Home' : 'Tweaks off · Preferences saved', false)
            }}
            background={wallpaper}
            {...sys}
            theme={theme}
            setTheme={setTheme}
            photo={photo}
            items={visibleItems}
            notify={notify}
            reset={() => {
              saveOrder(initialOrder)
              notify('Icon layout reset')
            }}
          />
        )
      case 'weather':
        return <WeatherApp weather={weather} />
      case 'shortcuts':
        return <Shortcuts {...sys} pick={pick} lock={lock} />
      case 'music':
        return <Music player={player} notify={notify} />
      case 'photos':
      case 'camera':
        return (
          <Gallery
            {...props}
            setWallpaper={(v) => {
              savePhoto(v)
              patch({ wall: 4 })
            }}
          />
        )
      case 'messages':
      case 'phone':
      case 'contacts':
        return <Communications {...props} />
      default:
        return <Utility {...props} />
    }
  }
  const matches = all
    .filter((id) =>
      [title(id), originalTitle(id)].some((name) => name.toLowerCase().includes(term.trim().toLowerCase())),
    )
    .sort((a, b) => title(a).localeCompare(title(b)))
  const groups: [string, string[]][] = [
    ['Suggestions', Array.from(new Set([...recents, 'appstore', 'safari', 'camera', 'clock'])).slice(0, 4)],
    ...(extras.length ? [['Recently Added', extras.slice(0, 4)] as [string, string[]]] : []),
    [
      'Packages',
      tweaksAvailable ? ['sileo', 'zebra', 'cert', 'files'] : ['tips', 'appstore', 'cert', 'files'],
    ],
    ['Social', ['phone', 'messages', 'contacts', 'safari']],
    ['Productivity', ['calendar', 'notes', 'reminders', 'shortcuts']],
    ['Utilities', ['settings', 'clock', 'calculator', 'weather']],
    ['Media & Travel', ['camera', 'photos', 'music', 'maps']],
    ...Array.from(
      { length: Math.max(0, Math.ceil(extras.length / 4) - 1) },
      (_, i) => ['More', extras.slice(i * 4 + 4, i * 4 + 8)] as [string, string[]],
    ),
  ]
  const darkUI =
    s.dark ||
    isLegacy(byId(app)) ||
    isArm64(byId(app)) ||
    isModify(byId(app)) ||
    ['camera', 'calculator', 'clock', 'weather'].includes(app)
  const white = !app || pane !== 'home' || darkUI
  const changeVolume = (n: number) => {
    const volume = Math.min(1, Math.max(0, s.volume + n))
    patch({ volume })
    notify('Volume ' + Math.round(volume * 100) + '%', false)
  }
  const base = order.slice(0, 16)
  return (
    <div className={'desktop ' + (innerWidth / innerHeight > 0.55 ? 'wide' : '')}>
      <div
        className={
          'chassis ' +
          (onPhone ? '' : 'eleven ') +
          (homePrefs ? 'studioLayout ' : '') +
          (homePrefs?.shape && homePrefs.shape !== 'Original' ? 'studioShape ' : '') +
          (homePrefs?.widgets === 'Reversed' ? 'swapWidgets ' : '') +
          (homePrefs && !homePrefs.shadows ? 'flatLabels ' : '') +
          (colorPrefs?.icons && colorPrefs.icons !== 'Original' ? 'studioFilter ' : '') +
          effects +
          ' ' +
          (s.dark ? 'dark ' : '') +
          (!s.motion ? 'reduced ' : '') +
          (s.flash ? 'flash' : '')
        }
        style={{
          ...appearanceVars(homePrefs, colorPrefs),
          transform: 'translate(-50%, -50%) scale(' + scale + ')',
        }}
      >
        <div className="metal" />
        <div className="earpiece" />
        <button
          aria-label="Action Button"
          className="hardware action"
          title="Silent Mode"
          onClick={() => {
            patch({ silent: !s.silent })
            notify(s.silent ? 'Silent Mode Off' : 'Silent Mode On', false)
          }}
        />
        <button aria-label="Volume Up" className="hardware volUp" onClick={() => changeVolume(0.1)} />
        <button aria-label="Volume Down" className="hardware volDown" onClick={() => changeVolume(-0.1)} />
        <button
          aria-label="Side Button"
          title="Lock or unlock"
          className="hardware side"
          onClick={() => (locked ? dismiss() : lock())}
        />
        <div
          className="display"
          ref={pager.display}
          data-paging={pager.phase}
          data-side={pager.side || undefined}
          onPointerDown={press}
          onPointerUp={lift}
          onPointerMove={move}
          onPointerCancel={(e) => {
            if (e.pointerId !== gesture.current?.pointer) return
            if (gesture.current.mode === 'page') pager.release(0, true)
            if (gesture.current.guest) void device.liftGuest(0)
            delete e.currentTarget.dataset.lift
            gesture.current = null
            clearTimeout(delay.current)
          }}
          onClickCapture={(e) => {
            if (noClick.current) {
              e.preventDefault()
              e.stopPropagation()
              noClick.current = false
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault()
            const id = (e.target as HTMLElement).closest<HTMLElement>('[data-app]')?.dataset.app
            const token = (e.target as HTMLElement).closest<HTMLElement>('[data-package-download]')?.dataset
              .packageDownload
            if ((home || pane === 'library' || pane === 'search') && id) menu(id)
            else void device.window('menu', token)
          }}
          onWheel={(e) => {
            if ((home || pane === 'switcher') && !popup && Date.now() - wheel.current > 370) {
              next(Math.sign(e.deltaY || e.deltaX))
              wheel.current = Date.now()
            }
          }}
          onDragOver={(e) => {
            e.preventDefault()
            if (e.dataTransfer.types.includes('Files') && !locked) over(true)
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) over(false)
          }}
          onDrop={(e) => {
            e.preventDefault()
            over(false)
            const file = e.dataTransfer.files[0]
            if (file && !locked) void inspect(file)
          }}
        >
          {wallpaper}
          {(pager.today || pager.library) && <div className="pageBlur" aria-hidden="true" />}
          <div
            className={
              'springboard ' + (editing ? 'wiggle' : '') + (app && pane === 'home' ? ' covered' : '')
            }
            aria-hidden={!home}
            inert={!home || !!popup}
          >
            {editing && (
              <button className="editDone" onClick={dismiss}>
                Done
              </button>
            )}
            {pager.pages.map((index) => (
              <div
                className="homeGrid"
                key={index}
                style={pager.position(index)}
                inert={index !== page}
                aria-hidden={index !== page}
              >
                {index === 0 && showWidgets && (
                  <div className="widgets">
                    <button onClick={(e) => open('weather', e.currentTarget)}>
                      <WeatherWidget weather={weather} />
                      <span className="appName">Weather</span>
                    </button>
                    <button onClick={(e) => open('calendar', e.currentTarget)}>
                      <Month now={now} />
                      <span className="appName">Calendar</span>
                    </button>
                  </div>
                )}
                {(index === 0 ? base : extras.slice((index - 1) * 24, index * 24)).map((id) => tile(id))}
              </div>
            ))}
            <div className="pageTools">
              {extraPages > 0 && (
                <div className="pagingDots" aria-hidden="true">
                  {Array.from({ length: Math.min(9, extraPages + 1) }, (_, n) => {
                    const p = n + Math.max(0, Math.min(page - 4, extraPages - 8))
                    return <i key={p} className={p === page ? 'currentDot' : ''} />
                  })}
                </div>
              )}
              {extraPages > 0 && (
                <button aria-label="Previous Page" onClick={() => next(-1)}>
                  <ChevronRight size={14} style={{ transform: 'rotate(180deg)' }} />
                </button>
              )}
              <button aria-label="Search" className="searchPill" onClick={() => panel('search')}>
                <Search size={13} strokeWidth={2.8} />
                Search
              </button>
              {extraPages > 0 && (
                <button aria-label="Next Page" onClick={() => next(1)}>
                  <ChevronRight size={14} />
                </button>
              )}
            </div>
            <div className="dock" style={dockPrefs ? dockStyle(dockPrefs) : undefined}>
              {dockApps.slice(0, 2).map((id) => tile(id, true))}
              {applied.fifth &&
                (dockPrefs && dockPrefs.shortcut !== 'Search' ? (
                  tile(shortcutId(dockPrefs.shortcut), true, 'centerSlot')
                ) : (
                  <button
                    className="appTile modSearch"
                    aria-label="Dock Search"
                    onClick={() => panel('search')}
                  >
                    <Search size={32} />
                  </button>
                ))}
              {dockApps.slice(2).map((id) => tile(id, true))}
            </div>
          </div>
          {pane === 'switcher' && (
            <div className="screen switchBlur" onClick={dismiss}>
              {!recents.length && <p>No Open Apps</p>}
            </div>
          )}
          <div className={'running ' + (pane === 'switcher' ? 'stack' : '')}>
            {recents.map((id, i) => {
              const showing = pane === 'switcher',
                selected = id === app,
                closing = !app && id === leaving && !showing
              return (
                <div
                  className={'task ' + (!showing && selected ? 'foreground' : closing ? 'leaving' : '')}
                  key={id}
                  inert={!selected && !showing}
                  style={{
                    display: showing || selected || closing ? 'block' : 'none',
                    transformOrigin: showing ? '50% 50%' : origin,
                    ...(showing
                      ? {
                          transform: 'translateX(' + (index - i) * 276 + 'px) scale(.67)',
                          zIndex: 50 - Math.abs(index - i),
                        }
                      : {}),
                  }}
                >
                  {showing && (
                    <div className="cardName">
                      {icon(id, 38)}
                      {title(id)}
                      <button aria-label={'Close ' + title(id)} onClick={() => kill(id)}>
                        <X size={24} />
                      </button>
                    </div>
                  )}
                  <div className="appInner" inert={showing || !visible}>
                    {renderApp(id)}
                  </div>
                  {showing && (
                    <button
                      className="selectCard"
                      aria-label={'Switch to ' + title(id)}
                      onClick={() => open(id)}
                    />
                  )}
                </div>
              )
            })}
          </div>
          {pane === 'switcher' && recents.length > 1 && (
            <div className="cardControls">
              <button aria-label="Older App" disabled={index >= recents.length - 1} onClick={() => next(1)}>
                ‹
              </button>
              {index + 1} / {recents.length}
              <button aria-label="Newer App" disabled={index === 0} onClick={() => next(-1)}>
                ›
              </button>
            </div>
          )}
          {pager.today && (
            <div
              className="screen spotlight sidePage todayView"
              style={pager.position(-1)}
              inert={pane !== 'today'}
              aria-hidden={pane !== 'today'}
              onClick={dismiss}
            >
              <div className="todayGrid">
                <button onClick={() => open('weather')}>
                  <WeatherWidget weather={weather} />
                </button>
                <button onClick={() => open('calendar')}>
                  <Month now={now} />
                </button>
                <button className="widget batteryWidget" onClick={() => open('settings')}>
                  <span>
                    <span />
                  </span>
                  <b>100%</b>
                  <small>{s.name || 'iPhone'}</small>
                </button>
                <button className="widget timeWidget" onClick={() => open('clock')}>
                  <Icon id="clock" size={141} date={now} />
                </button>
                <button
                  className="libraryWidget"
                  onClick={() => open(tweaksAvailable ? 'sileo' : 'appstore')}
                >
                  <div>
                    <strong>{tweaksAvailable ? 'Packages' : 'Apps'}</strong>
                    <ChevronRight size={22} />
                  </div>
                  {visibleItems.length > 0 ? (
                    <div>
                      {visibleItems.slice(0, 5).map((p) => (
                        <PackageIcon key={p.id} size={47} item={p} />
                      ))}
                    </div>
                  ) : (
                    <div>
                      <Icon id={tweaksAvailable ? 'sileo' : 'appstore'} size={45} />
                      <span>{tweaksAvailable ? 'Install with Sileo' : 'Open App Store'}</span>
                    </div>
                  )}
                </button>
                <button className="libraryWidget" onClick={() => open('music')}>
                  <div>
                    <strong>Music</strong>
                    <ChevronRight size={22} />
                  </div>
                  <div>
                    <Icon id="music" size={45} />
                    <span>{player.track || 'Not Playing'}</span>
                  </div>
                </button>
              </div>
            </div>
          )}
          {(pane === 'search' || pager.library) && (
            <div
              className={'screen spotlight' + (pager.library ? ' sidePage' : '')}
              style={pager.library ? pager.position(extraPages + 1) : undefined}
              inert={pager.library && pane !== 'library'}
              aria-hidden={pager.library && pane !== 'library'}
              onClick={dismiss}
            >
              <div onClick={(e) => e.stopPropagation()}>
                <div className="spotBar">
                  <Search size={20} />
                  <input
                    autoFocus={pane === 'search'}
                    onFocus={() => {
                      if (pane === 'library') showLibraryList(true)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && matches[0]) open(matches[0])
                    }}
                    value={term}
                    onChange={(e) => type(e.target.value)}
                    placeholder={pager.library ? 'App Library' : 'Search'}
                  />
                  <button
                    aria-label="Cancel search"
                    onClick={() => {
                      if (pane === 'library' && (libraryList || term)) {
                        showLibraryList(false)
                        type('')
                      } else dismiss()
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
                {!term && pane === 'search' && (
                  <>
                    <h3>Siri Suggestions</h3>
                    <div className="suggested">
                      {Array.from(new Set([...recents, ...order]))
                        .slice(0, 4)
                        .map((id) => tile(id))}
                    </div>
                  </>
                )}
                {pager.library && !term && !libraryList ? (
                  <div className="scroll libraryFolders">
                    {groups.map(([group, entries], i) => (
                      <div key={i}>
                        <div>
                          {entries.map((k) => (
                            <button key={k} data-app={k} aria-label={title(k)} onClick={() => open(k)}>
                              {icon(k, 60)}
                            </button>
                          ))}
                        </div>
                        <p>{group}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                    <h3>{term ? 'Top Hits' : 'Apps'}</h3>
                    <div className="matches scroll">
                      {matches.map((id) => (
                        <button key={id} data-app={id} onClick={() => open(id)}>
                          {icon(id, 39)}
                          {title(id)}
                        </button>
                      ))}
                      {!matches.length && <p>No Results</p>}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
          {popup && (
            <div className="screen context" onClick={() => menu('')}>
              <div onClick={(e) => e.stopPropagation()}>
                {icon(popup, 72)}
                <div className="contextList">
                  <button onClick={() => open(popup)}>
                    Open {title(popup)}
                    <ArrowUp size={18} />
                  </button>
                  <button onClick={() => shortcut('install')}>
                    Install Package…
                    <DownloadCloud size={19} />
                  </button>
                  {order.includes(popup) && (
                    <button
                      onClick={() => {
                        edit(true)
                        menu('')
                        notify('Select two icons to swap them', false)
                      }}
                    >
                      Edit Home Screen
                      <Grid2X2 size={19} />
                    </button>
                  )}
                  {byId(popup) && (
                    <button
                      onClick={() => {
                        const p = byId(popup)
                        dismiss()
                        if (p) review(p)
                      }}
                    >
                      Manage Package
                      <PackageOpen size={18} />
                    </button>
                  )}
                  {webLink(popup) && (
                    <button
                      className="red"
                      onClick={() => {
                        saveLinks((a) => a.filter((v) => v.id !== popup))
                        menu('')
                      }}
                    >
                      Remove Bookmark
                      <Trash2 size={18} />
                    </button>
                  )}
                  <button onClick={switcher}>
                    App Switcher
                    <SquarePen size={18} />
                  </button>
                </div>
              </div>
            </div>
          )}
          {locked && (
            <div className="screen lock">
              {wallpaper}
              <div className="lockBody" onClick={dismiss}>
                <LockFace
                  prefs={lockPrefs}
                  now={now}
                  clock24={s.clock24}
                  notifications={pane === 'notifications'}
                  seconds={applied.date}
                />
                <div className="notices scroll" onClick={(e) => e.stopPropagation()}>
                  {notices.length > 0 && (
                    <div className="noticesTop">
                      Notification Center
                      <button aria-label="Clear Notifications" onClick={() => saveNotices([])}>
                        <X size={15} />
                      </button>
                    </div>
                  )}
                  {!notices.length && pane === 'notifications' && <p>No Older Notifications</p>}
                  {notices.map((n, i) => (
                    <button key={i} onClick={dismiss}>
                      <Icon id="settings" size={36} />
                      <div>
                        <strong>iFakeOS</strong>
                        <small>{clockTime(new Date(n.time), !s.clock24)}</small>
                        <p>{n.text}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
              <LockTools
                prefs={lockPrefs}
                flash={s.flash}
                toggleFlash={() => patch({ flash: !s.flash })}
                open={open}
              />
              <button className="unlock" onClick={dismiss}>
                {pane === 'lock' ? 'Swipe up to unlock' : 'Swipe up to close'}
              </button>
            </div>
          )}
          {pane === 'center' && (
            <ControlCenter
              prefs={studio.active('control')}
              {...sys}
              player={player}
              dismiss={dismiss}
              lock={lock}
            />
          )}
          <Status
            s={s}
            now={now}
            color={
              colorPrefs?.customStatus && (home || locked) ? colorPrefs.status : white ? 'white' : '#111'
            }
            showTime={!locked}
            clickTime={() => (locked ? dismiss() : panel('notifications'))}
            center={() => (pane === 'center' ? dismiss() : panel('center'))}
            playing={player.playing}
          />
          <input
            hidden
            type="file"
            aria-label="Package File"
            ref={upload}
            accept=".ipa,.deb"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void inspect(file)
              e.target.value = ''
            }}
          />
          {preview && (
            <PackageSheet
              tweaksAvailable={tweaksAvailable}
              openSettings={() => {
                closeSheet()
                showSettings((prev) => ({ section: '', key: prev.key + 1 }))
                open('settings')
              }}
              key={typeof preview === 'object' && 'id' in preview ? preview.sha256 : 'checking'}
              theme={theme}
              setTheme={setTheme}
              state={preview}
              close={closeSheet}
              showDetails={review}
              launchApp={(p) => {
                closeSheet()
                open('package:' + p.id)
              }}
              percent={s.percent}
              setPercent={(percent) => patch({ percent })}
              items={items}
              update={(v) => {
                for (const previous of items)
                  if (!v.some((p) => p.sha256 === previous.sha256)) {
                    localStorage.removeItem('site.' + previous.sha256)
                    localStorage.removeItem('ios.defaults.' + previous.sha256)
                  }
                update(v)
                stack((current) =>
                  current.filter(
                    (id) =>
                      !id.startsWith('package:') || v.some((p) => canOpen(p) && 'package:' + p.id === id),
                  ),
                )
                if (app.startsWith('package:') && !v.some((p) => canOpen(p) && 'package:' + p.id === app))
                  select('')
                if (items.some(isModify) && !v.some(isModify)) setMod(originalLook)
                for (const t of studio.installed) if (!v.some((p) => studioFor(p) === t)) studio.reset(t.key)
                if (v.some((p) => !studioFor(p) && !items.some((prev) => prev.id === p.id))) go(1)
              }}
              notify={notify}
            />
          )}
          {drag && (
            <div className="screen dropTarget">
              <PackageOpen size={57} />
              <b>Drop to review</b>
              <small>.deb or .ipa</small>
            </div>
          )}
          {toast && (
            <button className="toast" onClick={() => announce('')}>
              {toast}
            </button>
          )}
          <button
            aria-label="Home"
            title="Home · Hold for App Switcher"
            data-edge="home"
            className={
              'indicator ' + ((white && !preview) || s.dark ? 'white' : '') + (home ? ' subtle' : '')
            }
            onClick={homeScreen}
            onDoubleClick={switcher}
          >
            <i />
          </button>
          <div className="brightness" style={{ opacity: s.flash ? 0 : 1 - s.brightness }} />
        </div>
      </div>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
