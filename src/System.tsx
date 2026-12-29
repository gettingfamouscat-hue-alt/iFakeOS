import { useState } from 'react'
import {
  Airplay,
  Bluetooth,
  Camera,
  Check,
  ChevronLeft,
  CircleUserRound,
  Flashlight,
  Keyboard,
  Moon,
  Monitor,
  Pause,
  Plane,
  Play,
  Power,
  Radio,
  SkipBack,
  SkipForward,
  Sun,
  Volume2,
  Wallpaper,
  Wifi,
  Calculator,
  Layers,
  LockKeyhole,
  PackageOpen,
  Timer,
  BatteryMedium,
  BellOff,
  Bell,
} from 'lucide-react'
import { Filter, Row, Toggle, bytes, type AppProps, type Manifest } from './common'
import { Icon } from './Icon'
import { onPhone } from './common'
import type { useMusic } from './Music'
import './system.css'

export const defaults = {
  wifi: true,
  airplane: false,
  bluetooth: true,
  dark: false,
  focus: false,
  percent: false,
  clock24: false,
  wall: 0,
  brightness: 1,
  volume: 0.6,
  flash: false,
  name: 'iPhone',
  silent: false,
  motion: true,
  widgets: true,
}
export type Prefs = typeof defaults
export type System = { s: Prefs; patch: (v: Partial<Prefs>) => void; open: (id: string) => void }
export const colors = ['Original', 'Ocean', 'Sunset', 'Midnight', 'Photo']
export function WallpaperLayer({ wall, photo }: { wall: number; photo: string }) {
  return (
    <div
      className={'wallpaper wall' + wall}
      style={wall === 4 && photo ? { backgroundImage: 'url(' + photo + ')' } : {}}
    />
  )
}
function LabeledToggle({
  icon,
  title,
  on,
  change,
}: {
  icon?: React.ReactNode
  title: string
  on: boolean
  change: (on: boolean) => void
}) {
  return <Row icon={icon} title={title} detail={<Toggle on={on} change={change} label={title} />} />
}
function symbol(C: typeof Wifi, color: string) {
  return (
    <span className="rowIcon" style={{ background: color }}>
      <C />
    </span>
  )
}
export function Settings({
  s,
  patch,
  photo,
  open,
  items,
  notify,
  reset,
  theme,
  setTheme,
}: {
  theme: string
  setTheme: (id: string) => void
  photo: string
  items: Manifest[]
  notify: AppProps['notify']
  reset: () => void
} & System) {
  const [section, enter] = useState('')
  const [q, search] = useState('')
  const [clear, ask] = useState(false)
  const main = [
    ['General', <Icon id="settings" size={29} />],
    ['Display & Brightness', symbol(Sun, '#007aff')],
    ['Wallpaper', symbol(Wallpaper, '#20b5ed')],
    ['Home Screen', symbol(Layers, '#635ae4')],
    ['Battery', symbol(BatteryMedium, '#34c759')],
    ['Windows Controls', symbol(Monitor, '#007aff')],
    ['Keyboard Shortcuts', symbol(Keyboard, '#85858c')],
    ['Safari', <Icon id="safari" size={29} />],
  ] as const
  const group = (i: number, j: number) => (
    <div className="section">
      {main
        .slice(i, j)
        .filter(([title]) => !onPhone || !['Windows Controls', 'Keyboard Shortcuts'].includes(title))
        .filter(([title]) => title.toLowerCase().includes(q.toLowerCase()))
        .map(([title, icon]) => (
          <Row
            key={title}
            title={title}
            icon={icon}
            onClick={() => {
              enter(title)
              ask(false)
            }}
          />
        ))}
    </div>
  )
  return (
    <div className="screen scroll settingsApp" key={section}>
      {section ? (
        <>
          <div className="subnav">
            <button onClick={() => enter('')}>
              <ChevronLeft size={25} />
              Settings
            </button>
            <b>{section}</b>
          </div>
          {section === 'General' && (
            <>
              <div className="section">
                <Row
                  title="Name"
                  detail={
                    <input
                      value={s.name}
                      maxLength={27}
                      placeholder="iPhone"
                      onChange={(e) => patch({ name: e.target.value })}
                    />
                  }
                />
                <Row title="Model Name" detail="iPhone 15 Pro" />
                <Row title="Simulator" detail="iFakeOS 1.0" />
                <Row title="Interface" detail="iOS 18" />
              </div>
              <div className="section">
                <LabeledToggle title="24-Hour Time" on={s.clock24} change={(clock24) => patch({ clock24 })} />
                <Row title="Packages" detail={items.length} onClick={() => open('files')} />
                <Row title="Storage Used by Packages" detail={bytes(items.reduce((n, v) => v.size + n, 0))} />
              </div>
              <p className="foot">
                iFakeOS is a simulator. Its settings and package library stay in the app. It can’t change the
                system or launch native IPA executables.
              </p>
            </>
          )}
          {section === 'Display & Brightness' && (
            <>
              <p className="cap">Appearance</p>
              <div className="section appearance">
                {[false, true].map((v) => (
                  <button key={String(v)} onClick={() => patch({ dark: v })}>
                    <span style={{ background: v ? '#17171c' : '#fff' }}>
                      <WallpaperLayer wall={s.wall} photo={photo} />
                    </span>
                    {v ? 'Dark' : 'Light'}
                    <i className={s.dark === v ? 'marked' : ''}>
                      {s.dark === v && <Check size={14} strokeWidth={3} />}
                    </i>
                  </button>
                ))}
              </div>
              <p className="cap">Brightness</p>
              <div className="section volumeRow">
                <Sun size={17} />
                <input
                  aria-label="Brightness"
                  type="range"
                  min=".2"
                  max="1"
                  step=".01"
                  value={s.brightness}
                  onChange={(e) => patch({ brightness: +e.target.value })}
                />
                <Sun size={23} />
              </div>
              <div className="section">
                <LabeledToggle title="Reduce Motion" on={!s.motion} change={(v) => patch({ motion: !v })} />
              </div>
            </>
          )}
          {section === 'Wallpaper' && (
            <>
              <div className="wallChoices">
                {colors.map((name, i) =>
                  i !== 4 || photo ? (
                    <button
                      className={i === s.wall ? 'applied' : ''}
                      key={name}
                      onClick={() => patch({ wall: i })}
                    >
                      <div>
                        <WallpaperLayer wall={i} photo={photo} />
                        {i === s.wall && <Check size={27} />}
                      </div>
                      {name}
                    </button>
                  ) : null,
                )}
              </div>
              <div className="section">
                <Row
                  title="Choose from Photos"
                  icon={<Icon size={29} id="photos" />}
                  onClick={() => open('photos')}
                />
              </div>
              <p className="foot">Open a photo and choose Use as Wallpaper to set your own background.</p>
            </>
          )}
          {section === 'Home Screen' && (
            <>
              <div className="section">
                <LabeledToggle
                  title="Weather & Calendar Widgets"
                  on={s.widgets}
                  change={(widgets) => patch({ widgets })}
                />
                <Row title="Reset Icon Layout" onClick={reset} />
              </div>
              <p className="foot">
                Hold or right-click an icon, choose Edit Home Screen, then pick two icons to swap their
                positions.
              </p>
              <p className="cap">Icon Themes</p>
              <div className="section">
                <Row
                  title="Default"
                  onClick={() => setTheme('')}
                  detail={!theme ? <Check color="var(--blue)" size={20} /> : null}
                />
                {items
                  .filter((v) => v.themeIcons)
                  .map((v) => (
                    <Row
                      key={v.id}
                      title={v.name}
                      onClick={() => setTheme(v.sha256)}
                      detail={theme === v.sha256 ? <Check color="var(--blue)" size={20} /> : null}
                    />
                  ))}
                <Row title="Browse Packages" onClick={() => open('sileo')} />
              </div>
              <p className="foot">
                Install a .deb containing compatible IconBundles PNGs to customize app icons.
              </p>
            </>
          )}
          {section === 'Battery' && (
            <>
              <div className="section">
                <LabeledToggle
                  title="Battery Percentage"
                  on={s.percent}
                  change={(percent) => patch({ percent })}
                />
              </div>
              <p className="foot">The status bar shows the simulated phone’s battery level.</p>
            </>
          )}
          {section === 'Windows Controls' && (
            <>
              <p className="cap">Window Size</p>
              <div className="section">
                {[0.65, 0.8, 1, 1.25, 1.5].map((k) => (
                  <Row
                    title={Math.round(k * 100) + '%'}
                    key={k}
                    onClick={() => window.device.window('scale', k)}
                  />
                ))}
              </div>
              <p className="foot">The phone stays centered so you can swipe with your mouse.</p>
              <div className="section">
                <Row title="Toggle Full Screen" onClick={() => window.device.window('fullscreen')} />
                <Row title="Minimize" onClick={() => window.device.window('minimize')} />
                <Row title="Quit iFakeOS" red onClick={() => window.device.window('quit')} />
              </div>
            </>
          )}
          {section === 'Keyboard Shortcuts' && (
            <div className="section">
              {Object.entries({
                Home: 'Ctrl + H',
                'Install Package': 'Ctrl + I',
                'App Switcher': 'Ctrl + B',
                'Lock Screen': 'Ctrl + K',
                'Safari Address Bar': 'Ctrl + L',
                'New Safari Tab': 'Ctrl + T',
                'Close Safari Tab': 'Ctrl + W',
                Dismiss: 'Esc',
                'Full Screen': 'F11',
                Minimize: 'Ctrl + M',
                Quit: 'Ctrl + Q',
              }).map(([k, v]) => (
                <Row key={k} title={k} detail={v} />
              ))}
            </div>
          )}
          {section === 'Safari' && (
            <>
              <div className="section">
                <Row title="Search Engine" detail="DuckDuckGo" />
                <Row title="Browser Engine" detail={onPhone ? 'Safari' : 'Chromium'} />
                {!onPhone && (
                  <Row
                    red
                    title={clear ? 'Confirm Clear Website Data' : 'Clear Website Data'}
                    onClick={async () => {
                      if (!clear) return ask(true)
                      await window.device.window('clear')
                      ask(false)
                      notify('Website data cleared')
                    }}
                  />
                )}
              </div>
              <p className="foot">
                {onPhone
                  ? 'Links open in a separate Safari view.'
                  : 'Clears cookies and website storage. Your local bookmarks and history stay in Safari.'}
              </p>
            </>
          )}
        </>
      ) : (
        <>
          <h1>Settings</h1>
          <Filter value={q} set={search} />
          {!q && (
            <>
              <button className="section identity" onClick={() => enter('General')}>
                <span>
                  <CircleUserRound size={63} strokeWidth={1.4} />
                </span>
                <div>
                  <strong>{s.name || 'iPhone'}</strong>
                  <small>iFakeOS · {onPhone ? 'On My iPhone' : 'On This PC'}</small>
                </div>
              </button>
              <div className="section">
                <LabeledToggle
                  icon={symbol(Plane, '#ff9500')}
                  title="Airplane Mode"
                  on={s.airplane}
                  change={(airplane) => patch({ airplane, wifi: !airplane })}
                />
                <LabeledToggle
                  icon={symbol(Wifi, '#007aff')}
                  title="Wi-Fi"
                  on={s.wifi}
                  change={(wifi) => patch({ wifi })}
                />
                <LabeledToggle
                  icon={symbol(Bluetooth, '#007aff')}
                  title="Bluetooth"
                  on={s.bluetooth}
                  change={(bluetooth) => patch({ bluetooth })}
                />
                <LabeledToggle
                  icon={symbol(Moon, '#6156e6')}
                  title="Do Not Disturb"
                  on={s.focus}
                  change={(focus) => patch({ focus })}
                />
              </div>
            </>
          )}
          {group(0, 5)}
          {group(5, 8)}
          {q && !main.some(([k]) => k.toLowerCase().includes(q.toLowerCase())) && (
            <p className="foot">No settings found</p>
          )}
        </>
      )}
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
}: { player: ReturnType<typeof useMusic>; dismiss: () => void; lock: () => void } & System) {
  const [power, more] = useState(false)
  return (
    <div className="screen controlCenter" onClick={dismiss}>
      <div className="ccHead">
        <button aria-label="Lock" onClick={lock}>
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
            <label key={key} className="ccSlider">
              <span style={{ height: s[key] * 100 + '%' }} />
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
          <button
            className={'ccTile ' + (s.flash ? 'on' : '')}
            aria-label="Flashlight"
            onClick={() => patch({ flash: !s.flash })}
          >
            <Flashlight />
          </button>
          <button
            className="ccTile"
            aria-label="Timer"
            onClick={() => {
              open('clock')
              setTimeout(() => window.dispatchEvent(new Event('open-timer')), 80)
            }}
          >
            <Timer />
          </button>
          <button className="ccTile" aria-label="Calculator" onClick={() => open('calculator')}>
            <Calculator />
          </button>
          <button className="ccTile" aria-label="Camera" onClick={() => open('camera')}>
            <Camera />
          </button>
        </div>
      )}
    </div>
  )
}
export function Shortcuts({ open, pick, lock, patch, s }: { pick: () => void; lock: () => void } & System) {
  const tiles: [string, string, typeof Wifi, () => void][] = [
    ['Install Package', '#08aaa5', PackageOpen, pick],
    ['Lock Screen', '#8a71ef', LockKeyhole, lock],
    ['Toggle Dark Mode', '#3c5fd3', Moon, () => patch({ dark: !s.dark })],
    ['Take a Photo', '#ed6561', Camera, () => open('camera')],
    ['View Certificates', '#bf5add', Layers, () => open('cert')],
    ['Toggle Focus', '#74727f', Moon, () => patch({ focus: !s.focus })],
  ]
  return (
    <div className="screen settingsApp">
      <h1>Shortcuts</h1>
      <div className="shortcutsGrid">
        {tiles.map(([t, c, I, fn]) => (
          <button key={t} style={{ background: c }} onClick={fn}>
            <I />
            {t}
          </button>
        ))}
      </div>
    </div>
  )
}
