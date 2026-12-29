import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import {
  Calculator,
  Calendar,
  Camera,
  Clock,
  Compass,
  FileText,
  Flashlight,
  Folder,
  Images,
  ListChecks,
  Lock,
  LockOpen,
  Music,
  Settings,
  Sun,
  X,
} from 'lucide-react'
import { clockTime } from './common'
import { Choice, Range, Switch, Tint } from './StudioControls'
import './lock-studio.css'

export const lockDefaults = {
  enabled: true,
  seconds: false,
  glow: false,
  minimal: false,
  font: 'System',
  style: 'Solid',
  size: 100,
  weight: 630,
  color: '#ffffff',
  dateColor: '#ffffff',
  glowColor: '#90caff',
  format: 'System',
  date: 'Long',
  dateBelow: false,
  align: 'Center',
  offset: 0,
  message: '',
  left: 'Flashlight',
  right: 'Camera',
  buttonColor: '#ffffff',
  dim: 0,
  showLock: true,
}
export type LockPrefs = typeof lockDefaults

const fonts: Record<string, string> = {
  System: 'Inter, -apple-system, "Segoe UI", sans-serif',
  Rounded: 'ui-rounded, "Arial Rounded MT Bold", "Trebuchet MS", sans-serif',
  Serif: 'Georgia, "Times New Roman", serif',
  Mono: 'ui-monospace, "SFMono-Regular", Consolas, monospace',
  Condensed: '"Bahnschrift Condensed", "Avenir Next Condensed", "Arial Narrow", Impact, sans-serif',
}
const shortcuts: Record<string, typeof Camera> = {
  Flashlight,
  Camera,
  Calculator,
  Clock,
  Safari: Compass,
  Notes: FileText,
  Music,
  Photos: Images,
  Calendar,
  Reminders: ListChecks,
  Weather: Sun,
  Files: Folder,
  Settings,
}
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

type FaceProps = {
  prefs?: LockPrefs
  now: Date
  clock24: boolean
  notifications: boolean
  seconds?: boolean
}

function formatDate(now: Date, style: string) {
  if (style === 'Hidden') return ''
  if (style === 'Short')
    return now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  if (style === 'Numeric')
    return now.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
  if (style === 'Weekday') return now.toLocaleDateString('en-US', { weekday: 'long' })
  return now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
}

function ClockFace({
  prefs: p,
  now,
  clock24,
  notifications,
  seconds,
  preview = false,
}: FaceProps & { prefs: LockPrefs; preview?: boolean }) {
  const digits = useRef<HTMLSpanElement>(null)
  // Fit the widest combination of 24-hour time, seconds and wide fonts without
  // moving notifications. Use layout widths so this also works in the scaled preview.
  useLayoutEffect(() => {
    const text = digits.current
    const box = text?.parentElement
    if (!text || !box) return
    const fit = () => {
      const ratio = box.clientWidth / Math.max(1, text.offsetWidth)
      text.style.transform = ratio > 0 && ratio < 1 ? 'scaleX(' + ratio + ')' : ''
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(text)
    observer.observe(box)
    return () => observer.disconnect()
  }, [])
  const date = formatDate(now, p.date)
  const hour12 = p.format === 'System' ? !clock24 : p.format === '12-Hour'
  const hour = hour12 ? now.getHours() % 12 || 12 : String(now.getHours()).padStart(2, '0')
  const time = hour + ':' + String(now.getMinutes()).padStart(2, '0')
  const suffix = p.seconds || seconds ? ':' + String(now.getSeconds()).padStart(2, '0') : ''
  const label = date && <div className="ls-date">{date}</div>
  const effect: CSSProperties = {
    fontFamily: fonts[p.font],
    fontSize: clamp(p.size, 58, 116),
    fontWeight: clamp(p.weight, 200, 900),
    color: p.color,
    ...(p.glow && { textShadow: '0 0 13px ' + p.glowColor + ', 0 0 30px ' + p.glowColor }),
  }
  return (
    <>
      {p.dim > 0 && <div className="ls-dimmer" style={{ opacity: clamp(p.dim, 0, 80) / 100 }} />}
      <div
        className="ls-face"
        data-align={p.align}
        style={{ color: p.dateColor, paddingTop: clamp(p.offset, 0, 45) }}
      >
        {p.showLock && (
          <div className="ls-lock">
            {notifications ? <LockOpen size={19} /> : <Lock size={19} fill="currentColor" />}
          </div>
        )}
        {!p.dateBelow && label}
        <div className="ls-clock-line">
          <span
            ref={digits}
            className={preview ? 'ls-digits' : 'ls-digits lockTime'}
            data-finish={p.style}
            style={effect}
          >
            {time}
            {suffix && <small>{suffix}</small>}
          </span>
        </div>
        {p.dateBelow && label}
        {p.message.trim() && (
          <div className="ls-message" dir="auto">
            {p.message.trim()}
          </div>
        )}
      </div>
    </>
  )
}

export function LockFace(props: FaceProps) {
  const { prefs, now, clock24, notifications, seconds } = props
  if (!prefs?.enabled)
    return (
      <>
        {notifications ? <LockOpen size={19} /> : <Lock size={19} fill="white" />}
        <p>{formatDate(now, 'Long')}</p>
        <div className="lockTime">
          {clockTime(now, !clock24)}
          {seconds && <small>{':' + String(now.getSeconds()).padStart(2, '0')}</small>}
        </div>
      </>
    )
  return <ClockFace {...props} prefs={{ ...lockDefaults, ...prefs }} />
}

type ToolProps = {
  prefs?: LockPrefs
  flash: boolean
  toggleFlash: () => void
  open: (id: string) => void
}
function shortcutGlyph(name: string) {
  const Glyph = shortcuts[name]
  if (!Glyph) return null
  return name === 'Camera' ? <Camera fill="currentColor" stroke="#3e3c51" /> : <Glyph />
}

export function LockTools({ prefs, flash, toggleFlash, open }: ToolProps) {
  const p = prefs?.enabled ? { ...lockDefaults, ...prefs } : lockDefaults
  if (p.minimal || (p.left === 'None' && p.right === 'None')) return null
  return (
    <div className="lockTools" style={{ color: p.buttonColor }}>
      {[p.left, p.right].map((name, index) => {
        if (!shortcuts[name]) return <span key={index} />
        const light = name === 'Flashlight'
        return (
          <button
            key={index}
            aria-label={name}
            className={light && flash ? 'lit' : ''}
            aria-pressed={light ? flash : undefined}
            onClick={light ? toggleFlash : () => open(name.toLowerCase())}
          >
            {shortcutGlyph(name)}
          </button>
        )
      })}
    </div>
  )
}

type OptionsProps = {
  prefs: LockPrefs
  patch: (v: Partial<LockPrefs>) => void
  wallpaper?: ReactNode
  clock24?: boolean
}
function LivePreview({ prefs, wallpaper, clock24 = false }: Omit<OptionsProps, 'patch'>) {
  const [now, update] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => update(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <div className="ls-preview" aria-hidden="true">
      {wallpaper ?? <div className="wallpaper wall0" />}
      {prefs.dim > 0 && <div className="ls-dimmer" style={{ opacity: clamp(prefs.dim, 0, 80) / 100 }} />}
      <div className="ls-canvas">
        <ClockFace prefs={{ ...prefs, dim: 0 }} preview clock24={clock24} now={now} notifications={false} />
        {!prefs.minimal && (
          <div className="ls-sample-tools" style={{ color: prefs.buttonColor }}>
            {[prefs.left, prefs.right].map((name, i) => (
              <span key={i}>{shortcutGlyph(name)}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export function LockOptions({ prefs, patch, wallpaper, clock24 }: OptionsProps) {
  const p = { ...lockDefaults, ...prefs }
  const actions = ['None', ...Object.keys(shortcuts)]
  const [tab, select] = useState('Clock')
  return (
    <div className="ls-options">
      <LivePreview prefs={p} wallpaper={wallpaper} clock24={clock24} />
      <div className="segments" role="group" aria-label="Lock Screen options">
        {['Clock', 'Style', 'Date', 'Controls'].map((name) => (
          <button
            key={name}
            type="button"
            className={tab === name ? 'chosen' : ''}
            aria-pressed={tab === name}
            onClick={() => select(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {tab === 'Clock' && (
        <div className="section">
          <div className="ls-fonts" role="group" aria-label="Clock font">
            {Object.entries(fonts).map(([name, family]) => (
              <button
                key={name}
                aria-label={name}
                title={name}
                aria-pressed={p.font === name}
                onClick={() => patch({ font: name })}
                style={{ fontFamily: family, fontWeight: p.weight }}
              >
                12
              </button>
            ))}
          </div>
          <Tint label="Clock Color" value={p.color} change={(color) => patch({ color })} />
          <Range
            label="Size"
            value={p.size}
            min={58}
            max={116}
            unit=" pt"
            change={(size) => patch({ size })}
          />
          <Switch label="Show Seconds" value={p.seconds} change={(seconds) => patch({ seconds })} />
          <Choice
            label="Time Format"
            value={p.format}
            options={['System', '12-Hour', '24-Hour']}
            change={(format) => patch({ format })}
          />
        </div>
      )}
      {tab === 'Style' && (
        <div className="section">
          <Choice
            label="Finish"
            value={p.style}
            options={['Solid', 'Outline', 'Glass']}
            change={(style) => patch({ style })}
          />
          <Switch label="Glow" value={p.glow} change={(glow) => patch({ glow })} />
          {p.glow && (
            <Tint label="Glow Color" value={p.glowColor} change={(glowColor) => patch({ glowColor })} />
          )}
          <Range
            label="Weight"
            value={p.weight}
            min={200}
            max={900}
            step={10}
            change={(weight) => patch({ weight })}
          />
          <Choice
            label="Alignment"
            value={p.align}
            options={['Left', 'Center', 'Right']}
            change={(align) => patch({ align })}
          />
          <Range
            label="Move Down"
            value={p.offset}
            min={0}
            max={45}
            unit=" pt"
            change={(offset) => patch({ offset })}
          />
        </div>
      )}
      {tab === 'Date' && (
        <div className="section">
          <Choice
            label="Date Style"
            value={p.date}
            options={['Long', 'Short', 'Numeric', 'Weekday', 'Hidden']}
            change={(date) => patch({ date })}
          />
          {p.date !== 'Hidden' && (
            <Switch
              label="Date Below Time"
              value={p.dateBelow}
              change={(dateBelow) => patch({ dateBelow })}
            />
          )}
          <Switch label="Show Lock Icon" value={p.showLock} change={(showLock) => patch({ showLock })} />
          <div className="ls-caption">
            <input
              type="text"
              aria-label="Personal message"
              value={p.message}
              placeholder="Personal message"
              maxLength={48}
              onChange={(e) => patch({ message: e.target.value })}
            />
            {p.message && (
              <button aria-label="Clear message" onClick={() => patch({ message: '' })}>
                <X size={12} strokeWidth={3} />
              </button>
            )}
          </div>
          <Tint label="Date & Message" value={p.dateColor} change={(dateColor) => patch({ dateColor })} />
        </div>
      )}
      {tab === 'Controls' && (
        <div className="section">
          <Switch label="Hide Shortcuts" value={p.minimal} change={(minimal) => patch({ minimal })} />
          {!p.minimal && (
            <>
              <Choice
                label="Left Shortcut"
                value={p.left}
                options={actions}
                change={(left) => patch({ left })}
              />
              <Choice
                label="Right Shortcut"
                value={p.right}
                options={actions}
                change={(right) => patch({ right })}
              />
              <Tint
                label="Shortcut Color"
                value={p.buttonColor}
                change={(buttonColor) => patch({ buttonColor })}
              />
            </>
          )}
          <Range
            label="Dim Wallpaper"
            min={0}
            max={80}
            value={p.dim}
            unit="%"
            change={(dim) => patch({ dim })}
          />
        </div>
      )}
    </div>
  )
}
