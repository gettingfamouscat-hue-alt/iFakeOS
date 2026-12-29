import { useState, type CSSProperties, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { Choice, Range, Switch, Tint } from './StudioControls'
import { Icon } from './Icon'
import { initialOrder, labels, dock } from './common'

export const homeDefaults = {
  enabled: true,
  columns: 4,
  size: 60,
  gap: 98,
  shape: 'Original',
  radius: 14,
  labels: true,
  fontSize: 12,
  font: 'System',
  labelColor: '#ffffff',
  search: true,
  widgets: 'System',
  shadows: true,
  float: false,
  dots: false,
  aliases: {} as Record<string, string>,
  icons: {} as Record<string, string>,
}
export const dockDefaults = {
  enabled: true,
  style: 'Glass',
  tint: '#ffffff',
  opacity: 30,
  blur: 30,
  radius: 37,
  height: 98,
  size: 60,
  shortcut: 'None',
  outline: false,
  slots: [...dock],
}
export const colorDefaults = {
  enabled: true,
  accent: '#007aff',
  customAccent: false,
  wallpaper: 'System',
  top: '#3824a8',
  bottom: '#fd567f',
  angle: 150,
  dim: 0,
  blur: 0,
  icons: 'Original',
  hue: 0,
  saturation: 100,
  status: '#ffffff',
  customStatus: false,
  edge: false,
}
type HomePrefs = typeof homeDefaults
type DockPrefs = typeof dockDefaults
type ColorPrefs = typeof colorDefaults
type Props<T> = { prefs: T; patch: (v: Partial<T>) => void; wallpaper: ReactNode }
const fonts: Record<string, string> = {
  System: 'inherit',
  Serif: 'Georgia,serif',
  Mono: 'ui-monospace,Consolas,monospace',
  Rounded: 'ui-rounded,"Arial Rounded MT Bold",system-ui',
}
export const homeSize = (home: HomePrefs) => Math.min(home.size, Math.floor(360 / home.columns) - 4)
export const dockSize = (dock: DockPrefs) =>
  Math.min(dock.size, dock.height - 10, dock.shortcut === 'None' ? 70 : 66)
export const iconRadius = (home: HomePrefs) =>
  home.shape === 'Circle' ? '50%' : home.shape === 'Square' ? '0px' : home.radius + 'px'
export const iconFilter = (color: ColorPrefs) =>
  color.icons === 'Mono'
    ? 'grayscale(1)'
    : color.icons === 'Noir'
      ? 'grayscale(1) invert(1)'
      : color.icons === 'Custom'
        ? 'hue-rotate(' + color.hue + 'deg) saturate(' + color.saturation + '%)'
        : 'none'
export function customWallpaper(color: ColorPrefs): CSSProperties {
  const gradient =
    color.wallpaper === 'Gradient'
      ? 'linear-gradient(' + color.angle + 'deg,' + color.top + ',' + color.bottom + ')'
      : color.wallpaper === 'Solid'
        ? color.top
        : undefined
  return {
    ...(gradient ? { background: gradient } : {}),
    ...(!gradient && (color.blur || color.dim)
      ? {
          backdropFilter: 'brightness(' + (100 - color.dim) + '%) blur(' + color.blur + 'px)',
          WebkitBackdropFilter: 'brightness(' + (100 - color.dim) + '%) blur(' + color.blur + 'px)',
        }
      : {}),
    ...(gradient ? { filter: 'brightness(' + (100 - color.dim) + '%)' } : {}),
  }
}
export function dockStyle(p: DockPrefs): CSSProperties {
  const bg =
    p.style === 'Clear'
      ? 'transparent'
      : p.tint +
        Math.round(p.opacity * 2.55)
          .toString(16)
          .padStart(2, '0')
  const blur = p.style === 'Glass' ? 'blur(' + p.blur + 'px) saturate(155%)' : 'none'
  return {
    background: bg,
    backdropFilter: blur,
    WebkitBackdropFilter: blur,
    borderRadius: p.radius,
    height: p.height,
    boxShadow: p.outline ? 'inset 0 0 0 1.5px ' + p.tint : p.style === 'Clear' ? 'none' : undefined,
    gridTemplateColumns: p.shortcut !== 'None' ? 'repeat(5, 1fr)' : 'repeat(4,1fr)',
  }
}
export function appearanceVars(home?: HomePrefs, color?: ColorPrefs): CSSProperties {
  return {
    ...(home
      ? {
          '--columns': home.columns,
          '--shape': iconRadius(home),
          '--pitch': home.gap + 'px',
          '--label-size': home.fontSize + 'px',
          '--label-font': fonts[home.font],
          '--label-color': home.labelColor,
        }
      : {}),
    ...(color
      ? {
          '--icon-filter': iconFilter(color),
          ...(color.customAccent ? { '--blue': color.accent, '--accent': color.accent } : {}),
        }
      : {}),
  } as CSSProperties
}
function Sample({
  children,
  wallpaper,
  color,
}: {
  children: ReactNode
  wallpaper: ReactNode
  color?: ColorPrefs
}) {
  return (
    <div className="studioSample" aria-hidden="true">
      {wallpaper}
      {color && <div className="wallOverlay" style={customWallpaper(color)} />}
      {children}
    </div>
  )
}
const iconNames = Object.values(labels).sort()
const iconId = (v: string) => Object.keys(labels).find((key) => labels[key] === v) || 'settings'
export function HomeOptions({ prefs: p, patch, wallpaper }: Props<HomePrefs>) {
  const [edit, choose] = useState('settings')
  function mapChange(field: 'aliases' | 'icons', value: string) {
    const next = { ...p[field] }
    if (value) next[edit] = value
    else delete next[edit]
    patch({ [field]: next })
  }
  const sample = [edit, ...initialOrder.filter((i) => i !== edit)].slice(0, p.columns)
  const size = homeSize(p)
  return (
    <>
      <Sample wallpaper={wallpaper}>
        {sample.map((id) => (
          <div
            key={id}
            className="studioTile"
            style={{
              width: 100 / p.columns + '%',
              fontSize: p.fontSize,
              fontFamily: fonts[p.font],
              color: p.labelColor,
            }}
          >
            <div
              className={p.shape === 'Original' ? '' : 'studioClip'}
              style={{ borderRadius: p.shape === 'Original' ? undefined : iconRadius(p) }}
            >
              <Icon id={p.icons[id] || id} size={size * 0.86} />
            </div>
            {p.labels && <span>{p.aliases[id] || labels[id]}</span>}
          </div>
        ))}
      </Sample>
      <p className="cap">Layout</p>
      <div className="section">
        <Range label="Columns" value={p.columns} min={4} max={6} change={(columns) => patch({ columns })} />
        <Range
          label="Icon size"
          value={size}
          min={38}
          max={Math.min(70, Math.floor(360 / p.columns) - 4)}
          unit=" pt"
          change={(size) => patch({ size })}
        />
        <Range
          label="Row spacing"
          value={p.gap}
          min={91}
          max={100}
          unit=" pt"
          change={(gap) => patch({ gap })}
        />
        <Choice
          label="Widgets"
          value={p.widgets}
          options={['System', 'Hidden', 'Reversed', 'Visible']}
          change={(widgets) => patch({ widgets })}
        />
        <Switch label="Show Search" value={p.search} change={(search) => patch({ search })} />
      </div>
      <p className="cap">Icons and labels</p>
      <div className="section">
        <Choice
          label="Shape"
          value={p.shape}
          options={['Original', 'Circle', 'Square', 'Custom']}
          change={(shape) => patch({ shape })}
        />
        {p.shape === 'Custom' && (
          <Range
            label="Icon corners"
            min={0}
            max={Math.floor(size / 2)}
            value={Math.min(p.radius, Math.floor(size / 2))}
            unit=" pt"
            change={(radius) => patch({ radius })}
          />
        )}
        <Switch label="Show labels" value={p.labels} change={(labels) => patch({ labels })} />
        {p.labels && (
          <>
            <Range
              label="Label size"
              value={p.fontSize}
              min={9}
              max={15}
              unit=" pt"
              change={(fontSize) => patch({ fontSize })}
            />
            <Choice
              label="Label font"
              value={p.font}
              options={Object.keys(fonts)}
              change={(font) => patch({ font })}
            />
            <Tint label="Label color" value={p.labelColor} change={(labelColor) => patch({ labelColor })} />
            <Switch label="Label shadow" value={p.shadows} change={(shadows) => patch({ shadows })} />
          </>
        )}
        <Switch label="Floating icons" value={p.float} change={(float) => patch({ float })} />
        <Switch label="Dot badges" value={p.dots} change={(dots) => patch({ dots })} />
      </div>
      <p className="cap">Individual apps</p>
      <div className="section">
        <Choice label="Edit app" value={labels[edit]} options={iconNames} change={(v) => choose(iconId(v))} />
        <label className="studioChoice">
          Display name
          <input
            key={edit}
            aria-label="Display name"
            placeholder={labels[edit]}
            maxLength={20}
            value={p.aliases[edit] || ''}
            onChange={(e) => mapChange('aliases', e.target.value)}
          />
        </label>
        <Choice
          label="Use icon"
          value={p.icons[edit] ? labels[p.icons[edit]] : 'Original'}
          options={['Original', ...iconNames]}
          change={(v) => mapChange('icons', v === 'Original' ? '' : iconId(v))}
        />
      </div>
      <p className="foot">
        The original app name still works in Search. Leave the display name empty to restore it.
      </p>
    </>
  )
}
export function DockOptions({ prefs: p, patch, wallpaper }: Props<DockPrefs>) {
  const size = dockSize(p)
  function replace(index: number, name: string) {
    const slots = [...p.slots]
    const target = iconId(name)
    const duplicate = slots.indexOf(target)
    if (duplicate >= 0) slots[duplicate] = slots[index]
    slots[index] = target
    patch({ slots })
  }
  return (
    <>
      <Sample wallpaper={wallpaper}>
        <div className="studioDock" style={dockStyle(p)}>
          {p.slots.map((id, i) => (
            <div key={id} style={{ gridColumn: i >= 2 && p.shortcut !== 'None' ? i + 2 : i + 1, gridRow: 1 }}>
              <Icon id={id} size={size * 0.84} />
            </div>
          ))}
          {p.shortcut !== 'None' && (
            <div style={{ gridColumn: 3, gridRow: 1 }}>
              {p.shortcut === 'Search' ? (
                <Search color="white" size={32} />
              ) : (
                <Icon id={iconId(p.shortcut)} size={size * 0.84} />
              )}
            </div>
          )}
        </div>
      </Sample>
      <p className="cap">Material</p>
      <div className="section">
        <Choice
          label="Dock style"
          value={p.style}
          options={['Glass', 'Tinted', 'Clear']}
          change={(style) => patch({ style })}
        />
        {(p.style !== 'Clear' || p.outline) && (
          <Tint label="Dock tint" value={p.tint} change={(tint) => patch({ tint })} />
        )}
        {p.style !== 'Clear' && (
          <Range
            label="Opacity"
            min={0}
            max={100}
            unit="%"
            value={p.opacity}
            change={(opacity) => patch({ opacity })}
          />
        )}
        {p.style === 'Glass' && (
          <Range label="Blur" min={0} max={45} unit=" pt" value={p.blur} change={(blur) => patch({ blur })} />
        )}
        <Switch label="Outline" value={p.outline} change={(outline) => patch({ outline })} />
        <Range
          label="Dock corners"
          min={0}
          max={50}
          value={p.radius}
          unit=" pt"
          change={(radius) => patch({ radius })}
        />
        <Range
          label="Dock height"
          min={70}
          max={104}
          value={p.height}
          unit=" pt"
          change={(height) => patch({ height })}
        />
        <Range
          label="Icon size"
          value={size}
          min={34}
          max={Math.min(p.height - 10, p.shortcut === 'None' ? 70 : 66)}
          unit=" pt"
          change={(size) => patch({ size })}
        />
      </div>
      <p className="cap">Shortcuts</p>
      <div className="section">
        {p.slots.map((id, i) => (
          <Choice
            key={i}
            label={'App ' + (i + 1)}
            value={labels[id]}
            options={iconNames}
            change={(v) => replace(i, v)}
          />
        ))}
        <Choice
          label="Center shortcut"
          value={p.shortcut}
          options={['None', 'Search', ...iconNames]}
          change={(shortcut) => patch({ shortcut })}
        />
      </div>
      <p className="foot">
        Picking an app already in the dock swaps the two positions. All your apps stay available in Search.
      </p>
    </>
  )
}
export const shortcutId = iconId
export function ColorOptions({ prefs: p, patch, wallpaper }: Props<ColorPrefs>) {
  return (
    <>
      <Sample wallpaper={wallpaper} color={p}>
        {['sileo', 'photos', 'clock', 'settings'].map((id) => (
          <div key={id} style={{ filter: iconFilter(p), zIndex: 1 }}>
            <Icon id={id} size={55} />
          </div>
        ))}
      </Sample>
      <p className="cap">System colors</p>
      <div className="section">
        <Switch
          label="Custom accent"
          value={p.customAccent}
          change={(customAccent) => patch({ customAccent })}
        />
        {p.customAccent && <Tint label="Accent" value={p.accent} change={(accent) => patch({ accent })} />}
        <Switch
          label="Tint Home status bar"
          value={p.customStatus}
          change={(customStatus) => patch({ customStatus })}
        />
        {p.customStatus && (
          <Tint label="Status bar" value={p.status} change={(status) => patch({ status })} />
        )}
        <Switch label="Edge light" value={p.edge} change={(edge) => patch({ edge })} />
      </div>
      <p className="cap">Wallpaper</p>
      <div className="section">
        <Choice
          label="Background"
          value={p.wallpaper}
          options={['System', 'Gradient', 'Solid']}
          change={(wallpaper) => patch({ wallpaper })}
        />
        {p.wallpaper !== 'System' && (
          <Tint label="Base color" value={p.top} change={(top) => patch({ top })} />
        )}
        {p.wallpaper === 'Gradient' && (
          <>
            <Tint label="End color" value={p.bottom} change={(bottom) => patch({ bottom })} />
            <Range
              label="Direction"
              min={0}
              max={360}
              unit="°"
              value={p.angle}
              change={(angle) => patch({ angle })}
            />
          </>
        )}
        {p.wallpaper === 'System' && (
          <Range
            label="Wallpaper blur"
            min={0}
            max={36}
            unit=" pt"
            value={p.blur}
            change={(blur) => patch({ blur })}
          />
        )}
        <Range
          label="Dim wallpaper"
          min={0}
          max={80}
          unit="%"
          value={p.dim}
          change={(dim) => patch({ dim })}
        />
      </div>
      <p className="cap">Home Screen icons</p>
      <div className="section">
        <Choice
          label="Color filter"
          options={['Original', 'Mono', 'Noir', 'Custom']}
          value={p.icons}
          change={(icons) => patch({ icons })}
        />
        {p.icons === 'Custom' && (
          <>
            <Range
              label="Hue rotation"
              min={0}
              max={360}
              unit="°"
              value={p.hue}
              change={(hue) => patch({ hue })}
            />
            <Range
              label="Saturation"
              min={0}
              max={200}
              unit="%"
              value={p.saturation}
              change={(saturation) => patch({ saturation })}
            />
          </>
        )}
      </div>
    </>
  )
}
