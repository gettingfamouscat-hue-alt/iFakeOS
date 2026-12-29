import { useEffect, useId, useRef, useState } from 'react'
import {
  Box,
  CircleCheck,
  FilePlus2,
  House,
  Info,
  LockKeyhole,
  LockKeyholeOpen,
  LogOut,
  Paintbrush,
  RefreshCw,
  Settings,
  Sparkles,
  Smile,
} from 'lucide-react'
import { onPhone } from './common'
import './modify.css'

export type ModifyPrefs = {
  booted: boolean
  grid: boolean
  labels: boolean
  square: boolean
  glass: boolean
  fifth: boolean
  clean: boolean
  date: boolean
  glow: boolean
  minimal: boolean
  edge: boolean
  drift: boolean
  mono: boolean
  dots: boolean
}
type Props = {
  active: boolean
  tweaksAvailable: boolean
  open: (id: string) => void
  close: () => void
  pick: () => void
  patch: (v: Partial<ModifyPrefs>) => void
  enabled: boolean
  manager: string
  logo: string
  count: number
  config: (v: Partial<{ enabled: boolean; manager: string; logo: string }>) => void
  prefs: ModifyPrefs
  icon: string | null
  version: string
}
type Stage = 'home' | 'progress' | 'blackout' | 'reboot' | 'panel' | 'prank' | 'reveal'
type Mod = Exclude<keyof ModifyPrefs, 'booted'>
export const sections: [string, [Mod, string, string?][]][] = [
  [
    'Home Screen',
    [
      ['grid', 'Five columns'],
      ['labels', 'Hide icon labels'],
      ['square', 'Square icons'],
      ['glass', 'Transparent dock'],
      ['fifth', 'Add Search to dock'],
      ['clean', 'Hide Search pill'],
    ],
  ],
  [
    'Lock Screen',
    [
      ['date', 'Clock seconds'],
      ['glow', 'Glowing clock'],
      ['minimal', 'Hide lock shortcuts'],
    ],
  ],
  [
    'Package Effects',
    [
      ['edge', 'Edge Light', 'Trace the Home Screen with a neon border.'],
      ['drift', 'Floating Icons', 'Float icons gently above the wallpaper.'],
      ['mono', 'Mono Type', 'Use monospaced labels on the Home Screen.'],
      ['dots', 'Dot Badges', 'Replace notification counts with red dots.'],
    ],
  ],
]
export const modifyDefaults: ModifyPrefs = {
  booted: false,
  grid: false,
  labels: false,
  square: false,
  glass: false,
  fifth: false,
  clean: false,
  date: false,
  glow: false,
  minimal: false,
  edge: false,
  drift: false,
  mono: false,
  dots: false,
}

// The original SwiftUI progress choreography, in milliseconds and percent.
const setup = [
  [700, 15],
  [1200, 32],
  [450, 47],
  [1100, 53],
  [800, 75],
  [1200, 92],
  [850, 100],
  [300, 100],
]
const restart = [
  [1450, 61],
  [350, 61],
  [1100, 100],
  [280, 100],
]
function message(percent: number) {
  if (percent < 16) return 'Checking compatibility'
  if (percent < 34) return 'Preparing environment'
  if (percent < 57) return 'Loading modules'
  if (percent < 77) return 'Preparing tweak settings'
  if (percent < 93) return 'Refreshing interface'
  return 'Restarting…'
}

function Mark({ icon }: Pick<Props, 'icon'>) {
  return icon ? (
    <img className="modify-mark" src={icon} draggable={false} alt="" />
  ) : (
    <span className="modify-mark" aria-hidden="true">
      M
    </span>
  )
}
const ticks = Array.from({ length: 96 }, (_, i) => (
  <path
    key={i}
    d={i % 8 === 0 ? 'M0 -136v10' : 'M0 -136v4'}
    transform={'rotate(' + i * 3.75 + ')'}
    stroke="white"
    opacity={i % 8 === 0 ? 0.5 : 0.21}
    strokeWidth={i % 8 === 0 ? 1.6 : 1}
  />
))

function Dial({ icon, running, percent }: Pick<Props, 'icon'> & { running: boolean; percent: number }) {
  return (
    <div className="modify-dial" aria-hidden="true">
      <svg viewBox="-148 -148 296 296">
        <circle r="145" stroke="#ffffff1a" fill="none" />
        {ticks}
        {!running &&
          ['#59f2f7', '#b385ff'].map((color, i) => (
            <circle
              key={color}
              transform={'rotate(' + (i ? 130 : -50) + ')'}
              r="145"
              pathLength="100"
              strokeDasharray="11 89"
              strokeLinecap="round"
              stroke={color}
              fill="none"
              strokeWidth="2"
              style={{ filter: 'drop-shadow(0px 0px 5px ' + color + ')' }}
            />
          ))}
      </svg>
      {running && (
        <div
          className="modify-arc"
          style={{
            background: 'conic-gradient(#b385ff, #59f2f7 50%, #b385ff 100%)',
            clipPath: 'inset(0 round 50%)',
            WebkitMaskImage:
              'radial-gradient(closest-side, transparent 97%, black 98%), conic-gradient(black ' +
              percent +
              '%, transparent 0)',
            WebkitMaskComposite: 'source-in',
          }}
        />
      )}
      <Mark icon={icon} />
    </div>
  )
}

// Adapted from the owner's 160 × 144 Grin drawing in Effects.swift.
function Grin() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const face =
    'M23 75Q7 63 6 35Q26 36 35 45Q44 30 65 25L55 14Q73 13 82 20L103 7L99 25Q119 27 128 41Q139 32 154 29Q155 57 138 73C151 112 110 131 81 136C41 141 6 110 23 75Z'
  const teeth = 'M32 82Q86 98 130 72C119 131 53 136 32 82Z'
  return (
    <svg
      viewBox="0 0 160 144"
      aria-hidden="true"
      stroke="black"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <clipPath id={uid + 'teeth'}>
          <path d={teeth} />
        </clipPath>
        <linearGradient id={uid + 'face'} x1=".25" y1="0" x2=".54" y2=".75">
          <stop stopColor="white" />
          <stop offset=".5" stopColor="currentColor" />
        </linearGradient>
      </defs>
      <path d={face} stroke="white" strokeWidth="12" />
      <path d={face} fill={'url(#' + uid + 'face)'} />
      <path d="M16 47L29 51L24 62ZM143 43L131 47L136 59Z" opacity=".65" fill="black" stroke="none" />
      <path d="M39 54Q43 83 70 62Q52 60 39 54M91 60Q118 79 121 48Q108 55 91 60" fill="white" />
      <circle cx="59" cy="63" r="2" />
      <circle cx="102" cy="60" r="2" />
      <path d="M39 43Q50 42 68 51M92 48Q104 37 119 36M73 72Q78 66 88 70" fill="none" />
      <path d={teeth} fill="white" />
      <path
        d="M36 88Q83 116 126 79M48 76L57 120M64 76L69 120M80 76V120M96 76L91 120M112 76L103 120"
        fill="none"
        strokeWidth="2.8"
        clipPath={'url(#' + uid + 'teeth)'}
      />
    </svg>
  )
}

const stickers = [
  [15, 17, 33, -18],
  [83, 79, 40, 16],
  [10, 63, 27, -10],
  [91, 30, 32, 27],
  [39, 90, 28, 7],
  [55, 10, 27, 12],
  [80, 54, 24, -15],
  [30, 40, 35, -25],
  [48, 65, 33, 11],
  [61, 34, 27, 10],
  [49, 49, 56, -9],
]
const colors = ['#59f2f7', '#b385ff', '#ff9500', '#ff2d55', '#59f2f7', '#ffcc00']

export function Modify(props: Props) {
  if (onPhone || props.tweaksAvailable) return <ActiveModify {...props} />
  return (
    <div className="modify" data-stage="inactive">
      <div className="modify-launch">
        <header>
          <span>Inactive</span>
          <button aria-label="Home Screen" onClick={props.close}>
            <House size={22} fill="currentColor" />
          </button>
        </header>
        <div className="modify-center">
          <Dial icon={props.icon} running={false} percent={0} />
          <h1>m0d1fy</h1>
          <p>iFakeOS  ·  Tweaks off</p>
        </div>
        <small>Turn on Tweaks in iFakeOS Settings to use m0d1fy.</small>
        <button className="modify-action" onClick={() => props.open('settings')}>
          Open Settings
        </button>
      </div>
    </div>
  )
}

function ActiveModify({
  active,
  open,
  close,
  pick,
  patch,
  prefs,
  icon,
  version,
  enabled,
  manager,
  logo,
  config,
  count,
}: Props) {
  const [stage, setStage] = useState<Stage>(prefs.booted ? 'panel' : 'home')
  const [percent, setPercent] = useState(0)
  const [about, setAbout] = useState(false)
  const patchRef = useRef(patch)
  patchRef.current = patch
  const running = stage === 'progress'
  const prank = stage === 'prank'

  useEffect(() => {
    if (!active) {
      setAbout(false)
      if (stage !== 'panel') {
        setStage(prefs.booted ? 'panel' : 'home')
        setPercent(0)
      }
      return
    }
    if (stage === 'blackout' || stage === 'prank') {
      const timer = window.setTimeout(
        () => setStage(stage === 'prank' ? 'reveal' : 'reboot'),
        stage === 'prank' ? 6594 : 800,
      )
      return () => window.clearTimeout(timer)
    }
    if (stage !== 'progress' && stage !== 'reboot') return
    const start = performance.now()
    const steps = stage === 'progress' ? setup : restart
    const timer = window.setInterval(() => {
      let elapsed = performance.now() - start
      let value = 0
      for (const [duration, end] of steps) {
        if (elapsed < duration) {
          setPercent(value + ((end - value) * elapsed) / duration)
          return
        }
        elapsed -= duration
        value = end
      }
      window.clearInterval(timer)
      setPercent(0)
      if (stage === 'progress') setStage('blackout')
      else {
        patchRef.current({ booted: true })
        setStage('panel')
      }
    }, 1000 / 30)
    return () => window.clearInterval(timer)
  }, [active, stage, prefs.booted])

  return (
    <div className="modify" data-stage={stage}>
      {(stage === 'home' || running) && (
        <div className="modify-launch">
          <header>
            <span>{running ? 'In progress' : 'Ready'}</span>
            {!running && (
              <button aria-label="About m0d1fy" onClick={() => setAbout(true)}>
                <Info size={22} />
              </button>
            )}
          </header>
          <div className="modify-center">
            <Dial icon={icon} running={running} percent={percent} />
            <h1>{running ? Math.floor(percent) + '%' : 'm0d1fy'}</h1>
            <p>
              {running ? message(percent) : onPhone ? 'iPhone  ·  iOS 27.2.1' : 'iPhone 11 Pro  ·  iOS 26.0.1'}
            </p>
          </div>
          <small>{onPhone ? 'Simulation inside iFakeOS' : 'Customizations apply only inside iFakeOS'}</small>
          <button
            className={'modify-action' + (running ? ' secondary' : '')}
            onClick={() => {
              setPercent(0)
              setStage(running ? 'home' : prefs.booted ? 'panel' : 'progress')
            }}
          >
            {!running && !prefs.booted &&
              (onPhone ? <LockKeyholeOpen size={18} strokeWidth={2.8} /> : <Paintbrush size={18} />)}
            {running ? 'Cancel' : prefs.booted ? 'Open m0d1fy' : onPhone ? 'Jailbreak' : 'Set Up m0d1fy'}
          </button>
        </div>
      )}
      {stage === 'reboot' && (
        <div className="modify-restart">
          {logo === 'Sparkles' ? (
            <Sparkles color="#c6a7ff" size={96} />
          ) : logo === 'Settings' ? (
            <Settings size={96} />
          ) : (
            <Mark icon={icon} />
          )}
          <div role="progressbar" aria-label="Starting m0d1fy" aria-valuenow={Math.floor(percent)}>
            <div style={{ width: percent + '%' }} />
          </div>
        </div>
      )}
      {(stage === 'panel' || prank) && (
        <div className="modify-panel" inert={prank}>
          <header>
            <button aria-label="About m0d1fy" onClick={() => setAbout(true)}>
              <Info size={22} />
            </button>
            <b>m0d1fy</b>
            <button aria-label="Home Screen" onClick={close}>
              <House size={22} fill="currentColor" />
            </button>
          </header>
          <div className="modify-scroll">
            <section>
              <div className="modify-status">
                <Mark icon={icon} />
                <div>
                  <strong>{onPhone ? 'Jailbreak active' : 'm0d1fy ready'}</strong>
                  <small>
                    iFakeOS ·{' '}
                    {enabled ? count + ' active ' + (count === 1 ? 'tweak' : 'tweaks') : 'Tweaks paused'}
                  </small>
                </div>
                <CircleCheck fill="#30d158" color="#1c1c1e" size={28} />
              </div>
              <button onClick={() => setStage('blackout')}>
                <RefreshCw />
                Respring
              </button>
            </section>
            <p>Install tweaks in {manager}, then customize them in Settings. Changes stay inside iFakeOS.</p>
            <h2>Environment</h2>
            <section>
              <button role="switch" aria-checked={enabled} onClick={() => config({ enabled: !enabled })}>
                <span>{onPhone ? 'Tweak Injection' : 'Apply Visual Tweaks'}</span>
                <i />
              </button>
              <label>
                Package Manager
                <select
                  aria-label="Package Manager"
                  value={manager}
                  onChange={(e) => config({ manager: e.target.value })}
                >
                  <option>Sileo</option>
                  <option>Zebra</option>
                </select>
              </label>
              <label>
                Boot Logo
                <select
                  aria-label="Boot Logo"
                  value={logo}
                  onChange={(e) => config({ logo: e.target.value })}
                >
                  <option>m0d1fy</option>
                  <option>Settings</option>
                  <option>Sparkles</option>
                </select>
              </label>
            </section>
            <h2>Packages</h2>
            <section>
              <button onClick={() => open('browse:' + manager.toLowerCase())}>
                <Box />
                Open {manager}
              </button>
              <button onClick={pick}>
                <FilePlus2 />
                Import IPA or DEB
              </button>
              <button onClick={() => open('tweaks')}>
                <Paintbrush />
                Tweak Settings
              </button>
              <button onClick={() => open('lock')}>
                <LockKeyhole />
                View Lock Screen
              </button>
            </section>
            <h2>Extras</h2>
            <section>
              <button onClick={() => setStage('prank')}>
                <Smile />
                Frog mode
              </button>
              <button onClick={() => setStage('home')}>
                <LogOut />
                Return to launcher
              </button>
            </section>
          </div>
        </div>
      )}
      {prank && (
        <div className="modify-storm">
          {stickers.map(([x, y, size, angle], i) => (
            <div
              key={i}
              style={{
                left: x + '%',
                top: y + '%',
                width: size + '%',
                color: colors[i % colors.length],
                transform: 'translate(-50%,-50%) rotate(' + angle + 'deg)',
                animationDelay: i * 0.48 + 's',
              }}
            >
              <Grin />
            </div>
          ))}
          <button onClick={() => setStage('reveal')}>Skip</button>
        </div>
      )}
      {stage === 'reveal' && (
        <div className="modify-reveal">
          <Grin />
          <h1>Gotcha!</h1>
          <p>Your tweaks are still here.</p>
          <button
            className="modify-action"
            onClick={() => {
              setStage('panel')
              close()
            }}
          >
            Home Screen
          </button>
        </div>
      )}
      {about && (
        <div className="modify-cover" onClick={() => setAbout(false)}>
          <div role="dialog" aria-label="About m0d1fy" onClick={(e) => e.stopPropagation()}>
            <Mark icon={icon} />
            <h2>m0d1fy</h2>
            <p>Version {version}</p>
            <p>
              This visual simulation changes only iFakeOS. Your device and its operating system stay
              unchanged.
            </p>
            <button className="modify-action" onClick={() => setAbout(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
