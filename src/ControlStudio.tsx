import { useState, type CSSProperties } from 'react'
import {
  Airplay,
  BatteryMedium,
  Bell,
  BellOff,
  Bluetooth,
  Box,
  Calculator,
  CalendarDays,
  Camera,
  Clock3,
  CloudSun,
  Compass,
  Flashlight,
  Folder,
  Image,
  ListChecks,
  LockKeyhole,
  Map,
  MessageCircle,
  Moon,
  Music,
  NotebookPen,
  Pause,
  Phone,
  Plane,
  Play,
  Power,
  Radio,
  Settings,
  SkipBack,
  SkipForward,
  Sun,
  Timer,
  Volume2,
  Wifi,
  type LucideIcon,
} from 'lucide-react'
import { onPhone } from './common'
import { Icon } from './Icon'
import { Choice, Range, Switch, Tint } from './StudioControls'
import type { System } from './System'
import type { useMusic } from './Music'
import './control-studio.css'

export type ControlPrefs = {
  enabled: boolean
  tint: string
  radius: number
  opacity: number
  blur: number
  shade: number
  gap: number
  outline: boolean
  swap: boolean
  slidersLeft: boolean
  tintSliders: boolean
  percentages: boolean
  matchRadios: boolean
  labels: boolean
  shortcuts: string[]
}

export const controlDefaults: ControlPrefs = {
  enabled: true,
  tint: '#007aff',
  radius: 34,
  opacity: 60,
  blur: 32,
  shade: 40,
  gap: 14,
  outline: false,
  swap: false,
  slidersLeft: false,
  tintSliders: false,
  percentages: false,
  matchRadios: false,
  labels: false,
  shortcuts: ['Flashlight', 'Timer', 'Calculator', 'Camera'],
}

type Shortcut = {
  icon: LucideIcon
  app?: string
  flag?: 'flash' | 'percent' | 'clock24'
  caption?: string
}
const actions: Record<string, Shortcut> = {
  Flashlight: { icon: Flashlight, flag: 'flash' },
  Timer: { icon: Timer },
  Calculator: { icon: Calculator, app: 'calculator' },
  Camera: { icon: Camera, app: 'camera' },
  'Lock Screen': { icon: LockKeyhole, caption: 'Lock' },
  'Battery Percentage': { icon: BatteryMedium, flag: 'percent', caption: 'Battery' },
  '24-Hour Time': { icon: Clock3, flag: 'clock24', caption: '24-hour' },
  Notes: { icon: NotebookPen, app: 'notes' },
  Reminders: { icon: ListChecks, app: 'reminders' },
  Photos: { icon: Image, app: 'photos' },
  Music: { icon: Music, app: 'music' },
  Messages: { icon: MessageCircle, app: 'messages' },
  Phone: { icon: Phone, app: 'phone' },
  Calendar: { icon: CalendarDays, app: 'calendar' },
  Weather: { icon: CloudSun, app: 'weather' },
  Maps: { icon: Map, app: 'maps' },
  Safari: { icon: Compass, app: 'safari' },
  Files: { icon: Folder, app: 'files' },
  Sileo: { icon: Box, app: 'sileo' },
  Settings: { icon: Settings, app: 'settings' },
}
const choices = Object.keys(actions)

function slots(prefs: ControlPrefs) {
  const names: string[] = []
  for (let i = 0; i < 4; i++) {
    const name = prefs.shortcuts?.[i]
    names.push(
      choices.includes(name) && !names.includes(name) ? name : choices.find((n) => !names.includes(n))!,
    )
  }
  return names
}

function appearance(prefs: ControlPrefs) {
  const { tint, radius, opacity, blur, shade, gap } = prefs
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(tint.slice(index, index + 2), 16) / 255)
  const luminance = 0.2126 * r ** 2.2 + 0.7152 * g ** 2.2 + 0.0722 * b ** 2.2
  const classes = [
    'cs-custom',
    prefs.swap && 'cs-swap',
    prefs.slidersLeft && 'cs-left',
    prefs.tintSliders && 'cs-tinted',
    prefs.matchRadios && 'cs-unified',
    prefs.outline && 'cs-outline',
  ]
    .filter(Boolean)
    .join(' ')
  const style = {
    '--cs-tint': tint,
    '--cs-ink': luminance > 0.2 ? '#101116' : '#fff',
    '--cs-radius': radius + 'px',
    '--cs-panel': 'rgba(28, 29, 48, ' + opacity / 100 + ')',
    '--cs-blur': blur + 'px',
    '--cs-shade': shade / 100,
    '--cs-gap': gap + 'px',
    '--cs-size': Math.round((333 - 3 * gap) / 4) + 'px',
  } as CSSProperties
  return { classes, style }
}

function ShortcutFace({ name, label }: { name: string; label: boolean }) {
  const { icon: Symbol, caption } = actions[name]
  return (
    <>
      <Symbol />
      {label && <small>{caption || name}</small>}
    </>
  )
}

function Preview({ prefs }: { prefs: ControlPrefs }) {
  const { classes, style } = appearance(prefs)
  return (
    <div className={'cs-preview ' + classes} style={style} aria-hidden="true" inert>
      <div className="cs-example">
        <div className="ccGrid">
          <div className="ccPanel connections">
            <span>
              <Plane style={{ transform: 'rotate(45deg)' }} fill="currentColor" />
            </span>
            <span className="green">
              <Radio />
            </span>
            <span className="blue">
              <Wifi />
            </span>
            <span className="blue">
              <Bluetooth />
            </span>
          </div>
          <div className="ccPanel player">
            <div>
              <Icon id="music" size={38} />
              <Airplay size={18} />
            </div>
            <span className="trackName">Not Playing</span>
            <div>
              <SkipBack />
              <Play />
              <SkipForward />
            </div>
          </div>
          <div className="ccTile">
            <Bell />
          </div>
          <div className="ccTile">
            <span className="contrast" />
          </div>
          {[75, 42].map((value, i) => (
            <div className="ccSlider" data-slider={i ? 'volume' : 'brightness'} key={i}>
              <span style={{ height: value + '%' }} />
              {prefs.percentages && <b>{value}%</b>}
              {i ? <Volume2 /> : <Sun />}
            </div>
          ))}
          <div className="ccFocus">
            <Moon fill="currentColor" />
            Focus
          </div>
          {slots(prefs).map((name) => (
            <div className="ccTile cs-action" key={name}>
              <ShortcutFace name={name} label={prefs.labels} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function ControlOptions({
  prefs,
  patch,
}: {
  prefs: ControlPrefs
  patch: (v: Partial<ControlPrefs>) => void
}) {
  const shortcuts = slots(prefs)
  function choose(index: number, name: string) {
    const next = [...shortcuts]
    const previous = next.indexOf(name)
    if (previous !== -1) next[previous] = next[index]
    next[index] = name
    patch({ shortcuts: next })
  }
  return (
    <div className="cs-options">
      <Preview prefs={prefs} />
      <p className="cap">Appearance</p>
      <div className="section">
        <Tint label="Active tint" value={prefs.tint} change={(tint) => patch({ tint })} />
        <Switch
          label="Match radio colors"
          value={prefs.matchRadios}
          change={(matchRadios) => patch({ matchRadios })}
        />
        <Switch
          label="Tint sliders"
          value={prefs.tintSliders}
          change={(tintSliders) => patch({ tintSliders })}
        />
        <Switch label="Tile outlines" value={prefs.outline} change={(outline) => patch({ outline })} />
        <Range
          label="Corner radius"
          min={0}
          max={40}
          unit="px"
          value={prefs.radius}
          change={(radius) => patch({ radius })}
        />
        <Range
          label="Tile opacity"
          min={20}
          max={100}
          unit="%"
          value={prefs.opacity}
          change={(opacity) => patch({ opacity })}
        />
        <Range
          label="Background blur"
          min={0}
          max={50}
          unit="px"
          value={prefs.blur}
          change={(blur) => patch({ blur })}
        />
        <Range
          label="Background shade"
          min={15}
          max={85}
          unit="%"
          value={prefs.shade}
          change={(shade) => patch({ shade })}
        />
      </div>
      <p className="cap">Layout</p>
      <div className="section">
        <Range
          label="Tile spacing"
          min={6}
          max={20}
          unit="px"
          value={prefs.gap}
          change={(gap) => patch({ gap })}
        />
        <Switch label="Swap top panels" value={prefs.swap} change={(swap) => patch({ swap })} />
        <Switch
          label="Sliders on left"
          value={prefs.slidersLeft}
          change={(slidersLeft) => patch({ slidersLeft })}
        />
        <Switch
          label="Show percentages"
          value={prefs.percentages}
          change={(percentages) => patch({ percentages })}
        />
      </div>
      <p className="cap">Bottom shortcuts</p>
      <div className="section">
        <Switch label="Shortcut labels" value={prefs.labels} change={(labels) => patch({ labels })} />
        {shortcuts.map((name, i) => (
          <Choice
            label={'Shortcut ' + (i + 1)}
            value={name}
            key={i}
            options={choices}
            change={(value) => choose(i, value)}
          />
        ))}
      </div>
      <p className="foot">Choosing a shortcut that’s already on the bottom row swaps the two positions.</p>
    </div>
  )
}

export function ControlCenter({
  s,
  patch,
  player,
  open,
  dismiss,
  lock,
  prefs,
}: {
  prefs?: ControlPrefs
  player: ReturnType<typeof useMusic>
  dismiss: () => void
  lock: () => void
} & System) {
  const [power, more] = useState(false)
  const custom = prefs?.enabled ? prefs : undefined
  const theme = custom && appearance(custom)
  const shortcuts = custom ? slots(custom) : controlDefaults.shortcuts
  function perform(name: string) {
    const { flag, app } = actions[name]
    if (flag) patch({ [flag]: !s[flag] })
    else if (app) open(app)
    else if (name === 'Lock Screen') lock()
    else if (name === 'Timer') {
      open('clock')
      window.setTimeout(() => window.dispatchEvent(new Event('open-timer')), 80)
    }
  }
  return (
    <div
      className={'screen controlCenter' + (theme ? ' ' + theme.classes : '')}
      style={theme?.style}
      onClick={dismiss}
    >
      <div className="ccHead">
        <button
          aria-label="Lock"
          onClick={(e) => {
            e.stopPropagation()
            lock()
          }}
        >
          <LockKeyhole size={19} />
        </button>
        <span>{s.airplane ? 'Airplane Mode' : s.name || 'iPhone'}</span>
        <button
          aria-label="Power"
          onClick={(e) => {
            e.stopPropagation()
            more(!power)
          }}
        >
          <Power size={19} />
        </button>
      </div>
      {power ? (
        <div className="powerMenu" onClick={(e) => e.stopPropagation()}>
          {[
            ['Lock Screen', lock],
            ['Minimize', () => window.device.window('minimize')],
            ['Full Screen', () => window.device.window('fullscreen')],
            ['Quit iFakeOS', () => window.device.window('quit')],
            ['Cancel', () => more(false)],
          ]
            .filter(([t]) => !onPhone || t === 'Lock Screen' || t === 'Cancel')
            .map(([t, fn]) => (
              <button onClick={fn as () => void} key={String(t)}>
                {String(t)}
              </button>
            ))}
        </div>
      ) : (
        <div className="ccGrid" onClick={(e) => e.stopPropagation()}>
          <div className="ccPanel connections">
            <button
              aria-label="Airplane Mode"
              className={s.airplane ? 'orange' : ''}
              onClick={() => patch({ airplane: !s.airplane, wifi: s.airplane })}
            >
              <Plane style={{ transform: 'rotate(45deg)' }} fill="currentColor" />
            </button>
            <button
              aria-label="Mobile data"
              className={!s.airplane ? 'green' : ''}
              onClick={() => patch({ airplane: !s.airplane })}
            >
              <Radio />
            </button>
            <button
              aria-label="Wi-Fi"
              className={s.wifi ? 'blue' : ''}
              onClick={() => patch({ wifi: !s.wifi })}
            >
              <Wifi />
            </button>
            <button
              aria-label="Bluetooth"
              className={s.bluetooth ? 'blue' : ''}
              onClick={() => patch({ bluetooth: !s.bluetooth })}
            >
              <Bluetooth />
            </button>
          </div>
          <div className="ccPanel player">
            <button aria-label="Music" onClick={() => open('music')}>
              <Icon id="music" size={38} />
              <Airplay size={18} />
            </button>
            <button className="trackName" onClick={() => open('music')}>
              {player.track || 'Not Playing'}
            </button>
            <div>
              <button aria-label="Previous" disabled={!player.track} onClick={player.previous}>
                <SkipBack />
              </button>
              <button aria-label="Play or pause" onClick={player.track ? player.toggle : () => open('music')}>
                {player.playing ? <Pause /> : <Play />}
              </button>
              <button aria-label="Next" disabled={!player.track} onClick={player.next}>
                <SkipForward />
              </button>
            </div>
          </div>
          <button
            className={'ccTile ' + (s.silent ? 'on red' : '')}
            aria-label="Silent Mode"
            onClick={() => patch({ silent: !s.silent })}
          >
            {s.silent ? <BellOff /> : <Bell />}
          </button>
          <button
            className={'ccTile ' + (s.dark ? 'on' : '')}
            aria-label="Dark Mode"
            onClick={() => patch({ dark: !s.dark })}
          >
            <span className="contrast" />
          </button>
          {(['brightness', 'volume'] as const).map((key) => (
            <label key={key} className="ccSlider" data-slider={key} data-low={s[key] < 0.28}>
              <span style={{ height: s[key] * 100 + '%' }} />
              {custom?.percentages && <b>{Math.round(s[key] * 100)}%</b>}
              {key === 'brightness' ? <Sun /> : <Volume2 />}
              <input
                type="range"
                aria-label={key}
                min={key === 'brightness' ? 0.2 : 0}
                max={1}
                step={0.01}
                value={s[key]}
                onChange={(e) => patch({ [key]: +e.target.value })}
              />
            </label>
          ))}
          <button className={'ccFocus ' + (s.focus ? 'on' : '')} onClick={() => patch({ focus: !s.focus })}>
            <Moon fill="currentColor" />
            {s.focus ? 'Do Not Disturb' : 'Focus'}
          </button>
          {shortcuts.map((name) => {
            const flag = actions[name].flag
            return (
              <button
                key={name}
                className={'ccTile' + (custom ? ' cs-action' : '') + (flag && s[flag] ? ' on' : '')}
                aria-label={name}
                aria-pressed={flag ? s[flag] : undefined}
                onClick={() => perform(name)}
              >
                <ShortcutFace name={name} label={!!custom?.labels} />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
