import { Check, ChevronDown } from 'lucide-react'
import { Row, Toggle } from './common'
import './studio-controls.css'

type Field<T> = { label: string; value: T; change: (v: T) => void }
export function Switch({ label, value, change }: Field<boolean>) {
  return <Row title={label} detail={<Toggle label={label} on={value} change={change} />} />
}
export function Range({
  label,
  value,
  change,
  min,
  max,
  unit = '',
  step = 1,
}: Field<number> & { min: number; max: number; unit?: string; step?: number }) {
  return (
    <label className="studioRange">
      <span>
        {label}
        <output>
          {value}
          {unit}
        </output>
      </span>
      <input
        aria-label={label}
        type="range"
        style={{ '--progress': ((value - min) / (max - min)) * 100 + '%' } as React.CSSProperties}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => change(e.currentTarget.valueAsNumber)}
      />
    </label>
  )
}
export function Choice({ label, value, options, change }: Field<string> & { options: readonly string[] }) {
  return (
    <label className="studioChoice">
      <span>{label}</span>
      <select aria-label={label} value={value} onChange={(e) => change(e.currentTarget.value)}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <ChevronDown size={15} />
    </label>
  )
}
const swatches = [
  '#ffffff',
  '#202124',
  '#ff375f',
  '#ff9f0a',
  '#ffd60a',
  '#30d158',
  '#55d9f2',
  '#007aff',
  '#ac76ff',
]
export function Tint({ label, value, change }: Field<string>) {
  return (
    <div className="studioTint">
      <span>
        {label}
        <output>{value.toUpperCase()}</output>
      </span>
      <div>
        {swatches.map((color) => (
          <button
            type="button"
            aria-pressed={color === value.toLowerCase()}
            aria-label={label + ' ' + color}
            key={color}
            style={{ backgroundColor: color }}
            onClick={() => change(color)}
          >
            {color === value.toLowerCase() && (
              <Check
                size={16}
                strokeWidth={3}
                color={['#202124', '#007aff', '#ff375f', '#ac76ff'].includes(color) ? 'white' : '#111'}
              />
            )}
          </button>
        ))}
        <label className="customSwatch" style={{ color: value }}>
          <input
            type="color"
            aria-label={label}
            value={value}
            onChange={(e) => change(e.currentTarget.value)}
          />
        </label>
      </div>
    </div>
  )
}
