import { useState, type ReactNode } from 'react'
import { ChevronLeft, SlidersHorizontal, Paintbrush, RotateCcw } from 'lucide-react'
import { type Manifest, Row, useSaved, isModify, onPhone } from './common'
import { StudioIcon, studios, studioFor, type StudioKey } from './StudioRegistry'
import { controlDefaults, ControlOptions } from './ControlStudio'
import { lockDefaults, LockOptions } from './LockStudio'
import {
  homeDefaults,
  dockDefaults,
  colorDefaults,
  HomeOptions,
  DockOptions,
  ColorOptions,
} from './Appearance'
import { Switch, Choice } from './StudioControls'
import { Icon } from './Icon'
import { sections, modifyDefaults, type ModifyPrefs } from './Modify'

const defaults = {
  home: homeDefaults,
  dock: dockDefaults,
  color: colorDefaults,
  control: controlDefaults,
  lock: lockDefaults,
}
type Preferences = typeof defaults
const quickGroup: Record<Exclude<keyof ModifyPrefs, 'booted'>, StudioKey> = {
  grid: 'home',
  labels: 'home',
  square: 'home',
  glass: 'dock',
  fifth: 'dock',
  clean: 'home',
  date: 'lock',
  glow: 'lock',
  minimal: 'lock',
  edge: 'color',
  drift: 'home',
  mono: 'home',
  dots: 'home',
}
export function useStudios(
  items: Manifest[],
  mod: ModifyPrefs,
  updateMod: (v: Partial<ModifyPrefs>) => void,
  tweaksAvailable: boolean,
) {
  const [preferences, write] = useSaved('studio.values', defaults)
  const [system, save] = useSaved('studio.system', { enabled: true, manager: 'Sileo', logo: 'm0d1fy' })
  const available = onPhone || tweaksAvailable
  const installed = available ? studios.filter((t) => items.some((p) => studioFor(p) === t)) : []
  const has = (key: StudioKey) => installed.some((t) => t.key === key)
  const active = <K extends StudioKey>(key: K): Preferences[K] | undefined =>
    system.enabled && has(key) && preferences[key].enabled ? preferences[key] : undefined
  const changed =
    <K extends StudioKey>(key: K) =>
    (v: Partial<Preferences[K]>) =>
      write((prev) => ({ ...prev, [key]: { ...prev[key], ...v } }))
  function reset(key: StudioKey) {
    write((prev) => ({ ...prev, [key]: defaults[key] }))
  }
  const legacy = available && items.some(isModify) && mod.booted
  const live = { ...modifyDefaults }
  if (legacy && system.enabled) {
    live.booted = true
    for (const key of Object.keys(quickGroup) as (keyof typeof quickGroup)[]) {
      if (!active(quickGroup[key])) live[key] = mod[key]
    }
  }
  const home = active('home'),
    dock = active('dock'),
    color = active('color')
  if (home)
    Object.assign(live, { labels: !home.labels, clean: !home.search, drift: home.float, dots: home.dots })
  if (dock) live.fifth = dock.shortcut !== 'None'
  if (color) live.edge = color.edge
  return {
    tweaksAvailable: available,
    system,
    config: (v: Partial<typeof system>) => save((s) => ({ ...s, ...v })),
    active,
    preferences,
    changed,
    reset,
    installed,
    has,
    legacy,
    mod,
    updateMod,
    live,
  }
}
export type StudioState = ReturnType<typeof useStudios>
export function tweakSwitchMatches(query: string) {
  const term = query.trim().toLowerCase()
  return 'customize tweaks'.includes(term) || 'customization'.includes(term)
}
export function tweakMatches(state: StudioState, query: string) {
  if (!state.tweaksAvailable) return false
  const term = query.trim().toLowerCase()
  return (
    tweakSwitchMatches(term) ||
    state.installed.some((t) => (t.name + ' ' + t.note).toLowerCase().includes(term)) ||
    (state.legacy && 'm0d1fy quick tweaks'.includes(term))
  )
}
export function TweakEntry({
  state,
  query,
  enter,
}: {
  state: StudioState
  query: string
  enter: (title: string) => void
}) {
  if (!tweakMatches(state, query)) return null
  return (
    <div className="section tweakEntry">
      <Row
        title={onPhone ? 'Tweaks' : 'Customize Tweaks'}
        icon={
          <span className="rowIcon">
            <SlidersHorizontal />
          </span>
        }
        detail={
          !state.system.enabled
            ? 'Off'
            : state.installed.length
              ? state.installed.length + ' installed'
              : 'Browse'
        }
        onClick={() => enter('Tweaks')}
      />
      {!!query &&
        state.installed
          .filter((t) => (t.name + ' ' + t.note).toLowerCase().includes(query.toLowerCase()))
          .map((t) => (
            <Row key={t.key} title={t.name} icon={<StudioIcon spec={t} />} onClick={() => enter(t.name)} />
          ))}
    </div>
  )
}
export function TweakPage({
  state,
  section,
  enter,
  open,
  wallpaper,
  clock24,
}: {
  state: StudioState
  section: string
  enter: (title: string) => void
  open: (id: string) => void
  wallpaper: ReactNode
  clock24: boolean
}) {
  const { preferences: p, changed, installed, config, system } = state
  const [resetting, ask] = useState(false)
  if (!state.tweaksAvailable) return null
  const current = installed.find((t) => t.name === section)
  const quick = section === 'Quick Tweaks' && state.legacy
  const sub = !!current || quick
  const preview =
    current?.key === 'control' ? 'Control Center' : current?.key === 'lock' ? 'Lock Screen' : 'Home Screen'
  const browse = (manager: string) => open('browse:' + manager.toLowerCase())
  function reset() {
    if (!resetting) return ask(true)
    if (current) state.reset(current.key)
    else state.updateMod({ ...modifyDefaults, booted: true })
    ask(false)
  }
  return (
    <div className="studioPage">
      <div className="subnav">
        <button onClick={() => enter(sub ? 'Tweaks' : '')}>
          <ChevronLeft size={25} />
          {sub ? 'Tweaks' : 'Settings'}
        </button>
        <b>{sub ? section : 'Tweaks'}</b>
      </div>
      {!sub && (
        <>
          <div className="section">
            <Switch
              label={onPhone ? 'Enable Tweaks' : 'Apply Visual Tweaks'}
              value={system.enabled}
              change={(enabled) => config({ enabled })}
            />
          </div>
          <p className="foot">Turn this off to pause all visual tweaks without losing your settings.</p>
          {(installed.length > 0 || state.legacy) && (
            <>
              <p className="cap">Installed</p>
              <div className="section">
                {installed.map((t) => (
                  <Row
                    key={t.key}
                    title={t.name}
                    icon={<StudioIcon spec={t} />}
                    detail={state.active(t.key) ? 'On' : 'Off'}
                    onClick={() => enter(t.name)}
                  />
                ))}
                {state.legacy && (
                  <Row
                    title="Quick Tweaks"
                    icon={
                      <span className="rowIcon quickBadge">
                        <Paintbrush />
                      </span>
                    }
                    detail="m0d1fy"
                    onClick={() => enter('Quick Tweaks')}
                  />
                )}
              </div>
            </>
          )}
          {installed.length < studios.length && (
            <>
              <p className="cap">Available in {system.manager}</p>
              <div className="section">
                {studios
                  .filter((t) => !state.has(t.key))
                  .map((t) => (
                    <Row
                      key={t.key}
                      title={t.name}
                      icon={<StudioIcon spec={t} />}
                      detail="Get"
                      onClick={() => open('get:' + t.key)}
                    />
                  ))}
              </div>
            </>
          )}
          <p className="cap">Package managers</p>
          <div className="section">
            {['Sileo', 'Zebra'].map((m) => (
              <Row
                key={m}
                title={m}
                icon={<Icon id={m.toLowerCase()} size={30} />}
                onClick={() => browse(m)}
              />
            ))}
            <Choice
              label="Preferred manager"
              value={system.manager}
              options={['Sileo', 'Zebra']}
              change={(manager) => config({ manager })}
            />
          </div>
          <p className="foot">
            The five included tweaks run inside iFakeOS. You can manage or remove them in Sileo and Zebra.
          </p>
        </>
      )}
      {sub && !system.enabled && (
        <button className="studioPaused" onClick={() => config({ enabled: true })}>
          Tweaks paused · Tap to enable
        </button>
      )}
      {current && (
        <>
          <div className="section studioActions">
            <Switch
              label="Enabled"
              value={p[current.key].enabled}
              change={(enabled) => changed(current.key)({ enabled })}
            />
            <Row title={'View ' + preview} onClick={() => open('view:' + current.key)} />
          </div>
          {current.key === 'home' && (
            <HomeOptions prefs={p.home} patch={changed('home')} wallpaper={wallpaper} />
          )}
          {current.key === 'dock' && (
            <DockOptions prefs={p.dock} patch={changed('dock')} wallpaper={wallpaper} />
          )}
          {current.key === 'color' && (
            <ColorOptions prefs={p.color} patch={changed('color')} wallpaper={wallpaper} />
          )}
          {current.key === 'lock' && (
            <LockOptions prefs={p.lock} patch={changed('lock')} clock24={clock24} wallpaper={wallpaper} />
          )}
          {current.key === 'control' && <ControlOptions prefs={p.control} patch={changed('control')} />}
        </>
      )}
      {quick && (
        <>
          <p className="foot">
            These are your original m0d1fy settings. Each enabled Studio replaces its matching switches while
            active.
          </p>
          {sections.map(([title, mods]) => {
            const available = mods.filter(([key]) => !state.active(quickGroup[key]))
            return (
              available.length > 0 && (
                <div key={title}>
                  <p className="cap">{title}</p>
                  <div className="section">
                    {available.map(([key, label]) => (
                      <Switch
                        key={key}
                        label={label}
                        value={state.mod[key]}
                        change={(v) => state.updateMod({ [key]: v })}
                      />
                    ))}
                  </div>
                </div>
              )
            )
          })}
        </>
      )}
      {sub && (
        <div className="section">
          <Row
            icon={<RotateCcw size={20} />}
            title={resetting ? 'Confirm Reset' : 'Reset ' + section}
            red
            onClick={reset}
          />
          {resetting && <Row title="Cancel" onClick={() => ask(false)} />}
          {current && <Row title="Manage Package" onClick={() => open('manage:' + current.key)} />}
        </div>
      )}
    </div>
  )
}
