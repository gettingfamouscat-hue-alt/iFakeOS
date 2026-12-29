import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  AlarmClock,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleCheck,
  CircleEllipsis,
  CircleMinus,
  CirclePlus,
  Copy,
  Earth,
  List,
  ListChecks,
  LayoutGrid,
  Pin,
  PinOff,
  Plus,
  Search,
  SquarePen,
  Timer,
  TimerReset,
  Trash2,
  X,
} from 'lucide-react'
import './utilities.css'
import { useSaved } from './common'

type UtilityProps = { id: string; notify: (message: string) => void; active: boolean; clock24?: boolean }
type Notify = Pick<UtilityProps, 'notify'>
const TimeFormat = createContext(false)
const pad = (n: number) => String(n).padStart(2, '0')
const dateKey = (date: Date) => [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
const today = () => dateKey(new Date())
const asDate = (key: string) => new Date(key + 'T12:00:00')
const dayLabel = (key: string) =>
  asDate(key).toLocaleDateString('en-US', { month: 'long', day: 'numeric', weekday: 'long' })
const clockTime = (date: Date, clock24: boolean) =>
  date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hourCycle: clock24 ? 'h23' : 'h12' })
const timeLabel = (hhmm: string, clock24: boolean) =>
  clock24 ? hhmm : clockTime(new Date('2000-01-01T' + hhmm), false)
const dayClock = (date: Date) => pad(date.getHours()) + ':' + pad(date.getMinutes())
const newId = () => crypto.randomUUID()

function useStored<T>(key: string, initial: T) {
  return useSaved<T>('utilities.' + key, initial)
}

export function SearchBox({
  query,
  change,
  placeholder = 'Search',
}: {
  query: string
  change: (s: string) => void
  placeholder?: string
}) {
  return (
    <label className="u-search">
      <Search size={19} strokeWidth={2.4} />
      <input
        placeholder={placeholder}
        aria-label={placeholder}
        value={query}
        onChange={(e) => change(e.target.value)}
      />
      {query && (
        <button aria-label="Clear search" onClick={() => change('')}>
          <X size={14} strokeWidth={3} />
        </button>
      )}
    </label>
  )
}

export function Sheet({
  title,
  close,
  save,
  confirm = 'Save',
  children,
  disabled,
}: {
  title: string
  close: () => void
  save?: () => void
  confirm?: string
  children: ReactNode
  disabled?: boolean
}) {
  return (
    <div
      className="u-curtain"
      onClick={(e) => {
        if (e.currentTarget === e.target) close()
      }}
    >
      <section role="dialog" aria-label={title} className="u-sheet">
        <div className="u-bar">
          <button onClick={close}>{save ? 'Cancel' : 'Done'}</button>
          <strong>{title}</strong>
          {save && (
            <button disabled={disabled} className="u-confirm" onClick={save}>
              {confirm}
            </button>
          )}
        </div>
        <div className="u-scroll">{children}</div>
      </section>
    </div>
  )
}

function Toggle({
  checked,
  change,
  label,
}: {
  checked: boolean
  change: (v: boolean) => void
  label: string
}) {
  return (
    <button
      aria-label={label}
      role="switch"
      aria-checked={checked}
      className="u-toggle"
      onClick={() => change(!checked)}
    >
      <span />
    </button>
  )
}

// Calculator
const operators = ['÷', '×', '−', '+']
const keys = [
  'AC',
  '+/−',
  '%',
  '÷',
  '7',
  '8',
  '9',
  '×',
  '4',
  '5',
  '6',
  '−',
  '1',
  '2',
  '3',
  '+',
  '0',
  '.',
  '=',
]
type CalcState = {
  raw: string
  replace: boolean
  pending?: string
  lhs?: number
  last?: { op: string; rhs: number }
}
const initialCalc: CalcState = { raw: '0', replace: false }

function calculate(a: number, op: string, b: number) {
  const n = op === '+' ? a + b : op === '−' ? a - b : op === '×' ? a * b : a / b
  return Number.isFinite(n) ? String(Number(n.toPrecision(12))) : 'Error'
}

function calcKey(state: CalcState, key: string): CalcState {
  if (key === 'AC') return initialCalc
  if (key === 'C') return { ...state, raw: '0', replace: false, last: undefined }
  if (state.raw === 'Error') state = initialCalc
  const { raw, replace, pending, lhs, last } = state
  if (/^[.0-9]$/.test(key)) {
    const prev = replace || raw.includes('e') ? '0' : raw
    if ((key === '.' && prev.includes('.')) || prev.replace(/\D/g, '').length >= 9) return state
    const value = key === '.' ? prev + '.' : prev === '0' ? key : prev === '-0' ? '-' + key : prev + key
    return { ...state, raw: value, replace: false, last: undefined }
  }
  if (key === 'Backspace') {
    if (replace || raw.includes('e')) return state
    return { ...state, raw: raw.slice(0, -1).replace(/^-?$/, '0') }
  }
  if (key === '+/−') {
    const prev = pending && replace ? '0' : raw
    return { ...state, raw: prev.startsWith('-') ? prev.slice(1) : '-' + prev, replace: false }
  }
  if (key === '%') {
    const base = (pending === '+' || pending === '−') && lhs !== undefined ? lhs : 1
    return { ...state, raw: calculate(Number(raw) / 100, '×', base), replace: false }
  }
  if (key === '=') {
    const action = pending ? { op: pending, rhs: Number(raw) } : last
    if (!action) return { raw, replace: true }
    return { raw: calculate(lhs ?? Number(raw), action.op, action.rhs), last: action, replace: true }
  }
  if (operators.includes(key)) {
    const next = pending && !replace && lhs !== undefined ? calculate(lhs, pending, Number(raw)) : raw
    return { raw: next, lhs: Number(next), pending: key, replace: true }
  }
  return state
}

function displayNumber(raw: string) {
  if (raw === 'Error') return raw
  const n = Number(raw)
  if (Math.abs(n) >= 1e9 || (n !== 0 && Math.abs(n) < 1e-8))
    return Number(n.toPrecision(5)).toExponential().replace('e+', 'e')
  const [whole, part] = raw.split('.')
  if (!raw.includes('e') && raw.replace(/\D/g, '').length <= 9) {
    return Number(whole).toLocaleString('en-US') + (part === undefined ? '' : '.' + part)
  }
  return n.toLocaleString('en-US', { maximumSignificantDigits: 9 })
}

function Calculator({ active }: { active: boolean }) {
  const [calc, setCalc] = useStored('calculator', initialCalc)
  const startX = useRef(0)
  const value = displayNumber(calc.raw)
  const clear = calc.raw === '0' || (calc.pending && calc.replace) ? 'AC' : 'C'
  useEffect(() => {
    if (!active) return
    const listener = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented) return
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      const convert: Record<string, string> = {
        '/': '÷',
        '*': '×',
        '-': '−',
        Enter: '=',
        Delete: 'AC',
        c: 'AC',
        ',': '.',
      }
      const key = convert[event.key] || event.key
      if (keys.includes(key) || key === 'Backspace') {
        event.preventDefault()
        setCalc((prev) => calcKey(prev, key))
      }
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [active, setCalc])
  return (
    <div className="u-app u-calc">
      <output
        style={{ fontSize: Math.min(91, 560 / value.length) }}
        onPointerDown={(e) => {
          startX.current = e.clientX
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerUp={(e) => {
          if (Math.abs(e.clientX - startX.current) > 35) setCalc(calcKey(calc, 'Backspace'))
        }}
      >
        {value.replace(/-/g, '−')}
      </output>
      <div className="u-keys">
        {keys.map((k, i) => {
          const key = i === 0 ? clear : k
          return (
            <button
              key={k}
              className={
                i < 3 ? 'u-function' : operators.includes(k) || k === '=' ? 'u-op' : k === '0' ? 'u-zero' : ''
              }
              aria-pressed={operators.includes(k) ? calc.pending === k && calc.replace : undefined}
              onClick={() => setCalc(calcKey(calc, key))}
            >
              {key === '+/−' ? '±' : key}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// Notes
type Note = { id: string; text: string; updated: number; pinned: boolean }
const noteTitle = (note: Note) => note.text.trim().split('\n')[0] || 'New Note'
function noteSection(note: Note) {
  const date = new Date(note.updated)
  const age = (Date.parse(today()) - Date.parse(dateKey(date))) / 86400000
  if (age <= 0) return 'Today'
  if (age === 1) return 'Yesterday'
  if (age <= 7) return 'Previous 7 Days'
  if (age <= 30) return 'Previous 30 Days'
  return date.getFullYear() === new Date().getFullYear() ? monthName(date) : String(date.getFullYear())
}
function Notes({ notify }: Notify) {
  const clock24 = useContext(TimeFormat)
  const [items, setItems] = useStored<Note[]>('notes', [])
  const [editing, setEditing] = useState<Note | null>(null)
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [deleted, setDeleted] = useState<Note | null>(null)
  const [sortTitle, setSortTitle] = useStored('notesByTitle', false)
  const matches = items
    .filter((n) => n.text.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => (sortTitle ? noteTitle(a).localeCompare(noteTitle(b)) : b.updated - a.updated))
  const create = () => {
    setEditing({ id: newId(), text: '', updated: Date.now(), pinned: false })
    setQuery('')
    setMenu(false)
  }
  function change(note: Note) {
    setEditing(note)
    const rest = items.filter((n) => n.id !== note.id)
    setItems(note.text.trim() ? [note, ...rest] : rest)
  }
  function back() {
    setEditing(null)
    setMenu(false)
  }
  function remove(note: Note) {
    setItems(items.filter((n) => n.id !== note.id))
    if (note.text.trim()) setDeleted(note)
    back()
  }
  function rows(group: Note[]) {
    return (
      <div className="u-group u-note-group">
        {group.map((note) => (
          <button
            key={note.id}
            onClick={() => {
              setEditing(note)
              setDeleted(null)
            }}
          >
            <b>{noteTitle(note)}</b>
            <small>
              <time>
                {dateKey(new Date(note.updated)) === today()
                  ? clockTime(new Date(note.updated), clock24)
                  : new Date(note.updated).toLocaleDateString('en-US')}
              </time>
              {note.text.trim().split('\n').slice(1).join(' ').trim() || 'No additional text'}
            </small>
          </button>
        ))}
      </div>
    )
  }
  if (editing)
    return (
      <div className="u-app u-notes u-editor">
        <div className="u-bar">
          <button onClick={back}>
            <ChevronLeft size={27} />
            Notes
          </button>
          <button aria-label="More" className="u-push" onClick={() => setMenu(true)}>
            <CircleEllipsis size={24} />
          </button>
          <button onClick={back}>
            <b>Done</b>
          </button>
        </div>
        <div className="u-timestamp">
          {new Date(editing.updated).toLocaleString('en-US', {
            dateStyle: 'long',
            timeStyle: 'short',
            hourCycle: clock24 ? 'h23' : 'h12',
          })}
        </div>
        <textarea
          key={editing.id}
          autoFocus={!editing.text}
          aria-label="Note"
          value={editing.text}
          onChange={(e) => change({ ...editing, text: e.target.value, updated: Date.now() })}
        />
        <div className="u-bar">
          <button aria-label="Delete Note" onClick={() => remove(editing)}>
            <Trash2 size={23} />
          </button>
          <button
            aria-label={editing.pinned ? 'Unpin Note' : 'Pin Note'}
            onClick={() => change({ ...editing, pinned: !editing.pinned })}
          >
            <Pin size={23} fill={editing.pinned ? 'currentColor' : 'none'} />
          </button>
          <button aria-label="New Note" onClick={create}>
            <SquarePen size={24} />
          </button>
        </div>
        {menu && (
          <div className="u-curtain" onClick={() => setMenu(false)}>
            <div className="u-group u-menu">
              <button onClick={() => change({ ...editing, pinned: !editing.pinned })}>
                {editing.pinned ? (
                  <>
                    Unpin
                    <PinOff />
                  </>
                ) : (
                  <>
                    Pin
                    <Pin />
                  </>
                )}
              </button>
              <button
                onClick={() => {
                  change({ ...editing, id: newId(), updated: Date.now() })
                  notify('Note duplicated')
                }}
              >
                Duplicate
                <Copy />
              </button>
              <button className="u-danger" onClick={() => remove(editing)}>
                Delete
                <Trash2 />
              </button>
            </div>
          </div>
        )}
      </div>
    )
  const pinned = matches.filter((n) => n.pinned)
  const others = matches.filter((n) => !n.pinned)
  const sections = new Map<string, Note[]>()
  for (const note of others) {
    const name = sortTitle ? noteTitle(note)[0].toUpperCase() : noteSection(note)
    if (!sections.has(name)) sections.set(name, [])
    sections.get(name)!.push(note)
  }
  return (
    <div className="u-app u-notes">
      <div className="u-bar">
        <button className="u-push" aria-label="Sort Notes" onClick={() => setMenu(true)}>
          <CircleEllipsis size={24} />
        </button>
      </div>
      <div className="u-scroll">
        <h1>Notes</h1>
        <SearchBox query={query} change={setQuery} />
        {pinned.length > 0 && (
          <>
            <button className="u-section-title" onClick={() => setCollapsed(!collapsed)}>
              Pinned{collapsed ? <ChevronRight /> : <ChevronDown />}
            </button>
            {!collapsed && rows(pinned)}
          </>
        )}
        {Array.from(sections, ([name, group]) => (
          <div key={name}>
            <h2>{name}</h2>
            {rows(group)}
          </div>
        ))}
        {matches.length === 0 && <div className="u-empty">{query ? 'No Results' : 'No Notes'}</div>}
      </div>
      <div className="u-bar u-notes-footer">
        {deleted && (
          <button
            onClick={() => {
              setItems([deleted, ...items])
              setDeleted(null)
            }}
          >
            Undo Delete
          </button>
        )}
        <strong>
          {items.length} {items.length === 1 ? 'Note' : 'Notes'}
        </strong>
        <button className="u-push" aria-label="New Note" onClick={create}>
          <SquarePen size={25} />
        </button>
      </div>
      {menu && (
        <div className="u-curtain" onClick={() => setMenu(false)}>
          <div className="u-group u-menu">
            <button onClick={() => setSortTitle(false)}>Date Edited{!sortTitle && <Check />}</button>
            <button onClick={() => setSortTitle(true)}>Title{sortTitle && <Check />}</button>
          </div>
        </div>
      )}
    </div>
  )
}

// Calendar
type CalendarEvent = {
  id: string
  title: string
  date: string
  start: string
  allDay: boolean
  notes: string
}
const eventColors = ['#007aff', '#ff9500', '#34c759', '#af52de', '#ff2d55']
const monthName = (date: Date) => date.toLocaleDateString('en-US', { month: 'long' })

function YearView({
  year,
  select,
  move,
}: {
  year: number
  select: (month: number) => void
  move: (amount: number) => void
}) {
  const now = new Date()
  return (
    <>
      <div className="u-month">
        <h1>{year}</h1>
        <button className="u-push" aria-label="Previous Year" onClick={() => move(-12)}>
          <ChevronLeft />
        </button>
        <button aria-label="Next Year" onClick={() => move(12)}>
          <ChevronRight />
        </button>
      </div>
      <div className="u-scroll u-year">
        {Array.from({ length: 12 }, (_, month) => {
          const first = new Date(year, month, 1)
          const days = new Date(year, month + 1, 0).getDate()
          const current = now.getFullYear() === year && now.getMonth() === month
          return (
            <button key={month} aria-label={monthName(first)} onClick={() => select(month)}>
              <b className={current ? 'u-danger' : ''}>
                {first.toLocaleDateString('en-US', { month: 'short' })}
              </b>
              {Array.from({ length: days }, (_, i) => (
                <span
                  key={i}
                  style={i === 0 ? { gridColumnStart: first.getDay() + 1 } : undefined}
                  className={current && i + 1 === now.getDate() ? 'u-current' : ''}
                >
                  {i + 1}
                </span>
              ))}
            </button>
          )
        })}
      </div>
    </>
  )
}

function Calendar() {
  const clock24 = useContext(TimeFormat)
  const [events, setEvents] = useStored<CalendarEvent[]>('events', [])
  const [selected, setSelected] = useState(today)
  const [zoomedOut, setZoomedOut] = useState(false)
  const [agenda, setAgenda] = useState(false)
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<CalendarEvent | null>(null)
  const dt = asDate(selected)
  const year = dt.getFullYear(),
    month = dt.getMonth()
  const first = new Date(year, month, 1).getDay()
  const days = new Date(year, month + 1, 0).getDate()
  const count = Math.ceil((first + days) / 7) * 7
  const existing = events.some((ev) => ev.id === editing?.id)
  const all = [...events].sort(
    (a, b) =>
      a.date.localeCompare(b.date) || Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start),
  )
  const shown = all.filter((ev) =>
    searching
      ? (ev.title + ' ' + ev.notes).toLowerCase().includes(query.trim().toLowerCase())
      : agenda
        ? ev.date >= selected
        : ev.date === selected,
  )
  function move(amount: number) {
    const max = new Date(year, month + amount + 1, 0).getDate()
    const next = new Date(year, month + amount, Math.min(dt.getDate(), max))
    if (next.getFullYear() >= 1000 && next.getFullYear() < 10000) setSelected(dateKey(next))
  }
  function save(event: CalendarEvent) {
    setEvents([...events.filter((ev) => ev.id !== event.id), { ...event, title: event.title.trim() }])
    setSelected(event.date)
    setSearching(false)
    setZoomedOut(false)
    setEditing(null)
  }
  return (
    <div className="u-app u-calendar">
      <div className="u-bar">
        {!zoomedOut && (
          <button
            aria-label="Year"
            onClick={() => {
              setSearching(false)
              setAgenda(false)
              setZoomedOut(true)
            }}
          >
            <ChevronLeft size={25} />
            {year}
          </button>
        )}
        <button
          className="u-push"
          aria-label={agenda ? 'Month' : 'Agenda'}
          onClick={() => {
            setAgenda(!agenda)
            setSearching(false)
            setZoomedOut(false)
          }}
        >
          {agenda ? <LayoutGrid /> : <List />}
        </button>
        <button
          aria-label="Search Events"
          onClick={() => {
            setSearching(!searching)
            setZoomedOut(false)
            setQuery('')
          }}
        >
          <Search />
        </button>
        <button
          aria-label="New Event"
          onClick={() =>
            setEditing({ id: newId(), title: '', date: selected, start: '09:00', allDay: false, notes: '' })
          }
        >
          <Plus size={28} />
        </button>
      </div>
      {zoomedOut ? (
        <YearView
          year={year}
          select={(next) => {
            move(next - month)
            setZoomedOut(false)
          }}
          move={move}
        />
      ) : searching ? (
        <SearchBox query={query} change={setQuery} placeholder="Search events" />
      ) : (
        <>
          <div className="u-month">
            <h1>{monthName(dt)}</h1>
            <button className="u-push" aria-label="Previous Month" onClick={() => move(-1)}>
              <ChevronLeft />
            </button>
            <button aria-label="Next Month" onClick={() => move(1)}>
              <ChevronRight />
            </button>
          </div>
          {!agenda && (
            <div className="u-dates">
              {Array.from('SMTWTFS', (day, i) => (
                <b key={i}>{day}</b>
              ))}
              {Array.from({ length: count }, (_, i) => {
                const day = i + 1 - first
                if (day < 1 || day > days) return <span key={i} />
                const key = dateKey(new Date(year, month, day))
                return (
                  <button
                    key={i}
                    aria-label={dayLabel(key)}
                    aria-pressed={key === selected}
                    className={key === today() ? 'u-today' : ''}
                    onClick={() => setSelected(key)}
                  >
                    <span>{day}</span>
                    {events.some((ev) => ev.date === key) && <i />}
                  </button>
                )
              })}
            </div>
          )}
        </>
      )}
      {!zoomedOut && (
        <div className="u-scroll u-agenda">
          {!agenda && !searching && <strong>{dayLabel(selected)}</strong>}
          {!shown.length && <div className="u-empty">{searching && query ? 'No Results' : 'No Events'}</div>}
          {shown.map((ev, i) => (
            <div key={ev.id}>
              {(agenda || searching) && shown[i - 1]?.date !== ev.date && (
                <strong>
                  {dayLabel(ev.date)}, {asDate(ev.date).getFullYear()}
                </strong>
              )}
              <button onClick={() => setEditing(ev)}>
                <time>{ev.allDay ? 'all-day' : timeLabel(ev.start, clock24)}</time>
                <div>
                  <b>{ev.title}</b>
                  {ev.notes && <small>{ev.notes}</small>}
                </div>
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="u-bar u-calendar-footer">
        <button
          onClick={() => {
            setSelected(today())
            setSearching(false)
            setAgenda(false)
            setZoomedOut(false)
          }}
        >
          Today
        </button>
        <button
          onClick={() => {
            setAgenda(!agenda)
            setSearching(false)
            setZoomedOut(false)
          }}
        >
          {agenda ? 'Month' : 'Upcoming'}
        </button>
      </div>
      {editing && (
        <Sheet
          title={existing ? 'Edit Event' : 'New Event'}
          close={() => setEditing(null)}
          confirm={existing ? 'Done' : 'Add'}
          disabled={
            !editing.title.trim() ||
            !/^\d{4}-\d{2}-\d{2}$/.test(editing.date) ||
            (!editing.allDay && !editing.start)
          }
          save={() => save(editing)}
        >
          <div className="u-group">
            <input
              autoFocus
              placeholder="Title"
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            />
          </div>
          <div className="u-group">
            <div>
              All-day
              <Toggle
                label="All-day"
                checked={editing.allDay}
                change={(allDay) => setEditing({ ...editing, allDay })}
              />
            </div>
            <label>
              Date
              <input
                type="date"
                min="1000-01-01"
                max="9999-12-31"
                value={editing.date}
                onChange={(e) => setEditing({ ...editing, date: e.target.value })}
              />
            </label>
            {!editing.allDay && (
              <label>
                Starts
                <input
                  type="time"
                  value={editing.start}
                  onChange={(e) => setEditing({ ...editing, start: e.target.value })}
                />
              </label>
            )}
          </div>
          <div className="u-group">
            <textarea
              placeholder="Notes"
              value={editing.notes}
              onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
            />
          </div>
          {existing && (
            <div className="u-group">
              <button
                className="u-danger"
                onClick={() => {
                  setEvents(events.filter((ev) => ev.id !== editing.id))
                  setEditing(null)
                }}
              >
                Delete Event
              </button>
            </div>
          )}
        </Sheet>
      )}
    </div>
  )
}

// Reminders
type Reminder = { id: string; title: string; notes: string; list: string; date: string; done: boolean }
type TaskList = { id: string; title: string; color: string }
const smartLists = [
  { id: 'today', title: 'Today', color: '#007aff', icon: CalendarDays },
  { id: 'scheduled', title: 'Scheduled', color: '#ff3b30', icon: CalendarRange },
  { id: 'all', title: 'All', color: '#5b626a', icon: List },
  { id: 'completed', title: 'Completed', color: '#85858b', icon: ListChecks },
]
function Reminders() {
  const [items, setItems] = useStored<Reminder[]>('reminders', [])
  const [lists, setLists] = useStored<TaskList[]>('lists', [
    { id: 'personal', title: 'Reminders', color: '#007aff' },
  ])
  const [selected, setSelected] = useState('')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Reminder | null>(null)
  const [list, setList] = useState<TaskList | null>(null)
  const [manage, setManage] = useState(false)
  const current = [...smartLists, ...lists].find((entry) => entry.id === selected)
  const inList = (id: string) =>
    items.filter((item) => {
      if (id === 'completed') return item.done
      if (item.done) return false
      if (id === 'today') return !!item.date && item.date <= today()
      if (id === 'scheduled') return !!item.date
      return id === 'all' || item.list === id
    })
  const shown = current
    ? inList(selected).sort((a, b) => (a.date || 'z').localeCompare(b.date || 'z'))
    : items.filter((item) => (item.title + ' ' + item.notes).toLowerCase().includes(query.toLowerCase()))
  const existing = items.some((item) => item.id === editing?.id)
  const realList = lists.find((entry) => entry.id === selected)
  const editingList = lists.some((entry) => entry.id === list?.id)
  const save = (item: Reminder) => {
    setItems([...items.filter((r) => r.id !== item.id), { ...item, title: item.title.trim() }])
    setEditing(null)
  }
  const create = () => {
    setEditing({
      id: newId(),
      title: '',
      notes: '',
      done: false,
      list: realList?.id || lists[0].id,
      date: selected === 'today' || selected === 'scheduled' ? today() : '',
    })
  }
  return (
    <div className="u-app u-reminders">
      <div className="u-bar">
        {current && (
          <button onClick={() => setSelected('')}>
            <ChevronLeft size={26} />
            Lists
          </button>
        )}
        {realList && (
          <button className="u-push" aria-label="Edit List" onClick={() => setList(realList)}>
            <CircleEllipsis />
          </button>
        )}
        {!current && !query && (
          <button className="u-push" onClick={() => setManage(!manage)}>
            {manage ? 'Done' : 'Edit'}
          </button>
        )}
      </div>
      {!current && !manage && <SearchBox change={setQuery} query={query} />}
      <div className="u-scroll">
        {current || query ? (
          <>
            <h1 style={{ color: current?.color }}>{current?.title || 'Results'}</h1>
            {shown.length === 0 && <div className="u-empty">{query ? 'No Results' : 'No Reminders'}</div>}
            {shown.map((item) => {
              const source = lists.find((entry) => entry.id === item.list)
              return (
                <div className="u-reminder-row" key={item.id}>
                  <button
                    aria-label={item.done ? 'Mark Incomplete' : 'Mark Complete'}
                    onClick={() => save({ ...item, done: !item.done })}
                  >
                    {item.done ? <CircleCheck color={source?.color} /> : <Circle strokeWidth={1.3} />}
                  </button>
                  <button onClick={() => setEditing(item)}>
                    <span style={item.done ? { textDecoration: 'line-through' } : {}}>{item.title}</span>
                    {item.notes && <small>{item.notes}</small>}
                    <small>
                      {item.date && (
                        <time className={!item.done && item.date < today() ? 'u-danger' : ''}>
                          {item.date === today() ? 'Today' : asDate(item.date).toLocaleDateString('en-US')}
                        </time>
                      )}
                      {!realList && (item.date ? ' • ' : '') + source?.title}
                    </small>
                  </button>
                </div>
              )
            })}
          </>
        ) : (
          <>
            {!manage && (
              <div className="u-smart">
                {smartLists.map(({ id, color, title, icon: Icon }) => (
                  <button key={id} onClick={() => setSelected(id)}>
                    <span style={{ background: color }}>
                      <Icon size={19} strokeWidth={2.5} />
                    </span>
                    <b>{inList(id).length}</b>
                    <small>{title}</small>
                  </button>
                ))}
              </div>
            )}
            <h2>My Lists</h2>
            <div className="u-group u-lists">
              {lists.map((entry) => (
                <button key={entry.id} onClick={() => (manage ? setList(entry) : setSelected(entry.id))}>
                  <span style={{ background: entry.color }}>
                    <List size={21} strokeWidth={2.5} />
                  </span>
                  <b>{entry.title}</b>
                  {manage ? (
                    <CircleEllipsis size={22} />
                  ) : (
                    <>
                      <small>{inList(entry.id).length}</small>
                      <ChevronRight size={19} />
                    </>
                  )}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="u-bar">
        {selected !== 'completed' && (
          <button onClick={create}>
            <CirclePlus size={23} strokeWidth={2.5} />
            <b>New Reminder</b>
          </button>
        )}
        {!current && (
          <button onClick={() => setList({ id: newId(), title: '', color: eventColors[1] })}>Add List</button>
        )}
      </div>
      {list && (
        <Sheet
          title={editingList ? 'List Info' : 'New List'}
          close={() => setList(null)}
          disabled={!list.title.trim()}
          save={() => {
            const updated = { ...list, title: list.title.trim() }
            setLists(
              editingList
                ? lists.map((entry) => (entry.id === list.id ? updated : entry))
                : [...lists, updated],
            )
            setList(null)
          }}
          confirm={editingList ? 'Done' : 'Add'}
        >
          <div className="u-group">
            <input
              autoFocus
              placeholder="List Name"
              value={list.title}
              onChange={(e) => setList({ ...list, title: e.target.value })}
            />
            <div className="u-swatches">
              {eventColors.map((color) => (
                <button
                  key={color}
                  aria-label={'Color ' + color}
                  style={{ background: color }}
                  onClick={() => setList({ ...list, color })}
                >
                  {list.color === color && <Check />}
                </button>
              ))}
            </div>
          </div>
          {editingList && lists.length > 1 && (
            <>
              <div className="u-group">
                <button
                  className="u-danger"
                  onClick={() => {
                    const next = lists.filter((entry) => entry.id !== list.id)
                    setLists(next)
                    setItems(
                      items.map((item) => (item.list === list.id ? { ...item, list: next[0].id } : item)),
                    )
                    setSelected('')
                    setList(null)
                  }}
                >
                  Delete List
                </button>
              </div>
              <p>Reminders in this list will move to {lists.find((entry) => entry.id !== list.id)?.title}.</p>
            </>
          )}
        </Sheet>
      )}
      {editing && (
        <Sheet
          title={existing ? 'Details' : 'New Reminder'}
          close={() => setEditing(null)}
          disabled={!editing.title.trim()}
          confirm={existing ? 'Done' : 'Add'}
          save={() => save(editing)}
        >
          <div className="u-group">
            <input
              autoFocus
              placeholder="Title"
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            />
            <textarea
              placeholder="Notes"
              value={editing.notes}
              onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
            />
          </div>
          <div className="u-group">
            <label>
              List
              <select value={editing.list} onChange={(e) => setEditing({ ...editing, list: e.target.value })}>
                {lists.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.title}
                  </option>
                ))}
              </select>
            </label>
            <div>
              Date
              <Toggle
                label="Date"
                checked={!!editing.date}
                change={(on) => setEditing({ ...editing, date: on ? today() : '' })}
              />
            </div>
            {editing.date && (
              <label>
                Due
                <input
                  type="date"
                  value={editing.date}
                  onChange={(e) => setEditing({ ...editing, date: e.target.value })}
                />
              </label>
            )}
          </div>
          {existing && (
            <div className="u-group">
              <button
                className="u-danger"
                onClick={() => {
                  setItems(items.filter((item) => item.id !== editing.id))
                  setEditing(null)
                }}
              >
                Delete Reminder
              </button>
            </div>
          )}
        </Sheet>
      )}
    </div>
  )
}

// Clock
const clockTabs = [
  { name: 'World Clock', icon: Earth },
  { name: 'Alarms', icon: AlarmClock },
  { name: 'Stopwatch', icon: TimerReset },
  { name: 'Timers', icon: Timer },
]
type Alarm = { id: string; label: string; time: string; daily: boolean; at: number }
type Countdown = { seconds: number; label: string; end: number; paused: number }
type Watch = { since: number; elapsed: number; laps: number[] }
const zeroWatch: Watch = { since: 0, elapsed: 0, laps: [] }
const shortCity = (zone: string) => zone.split('/').at(-1)!.replaceAll('_', ' ')
const allZones = Intl.supportedValuesOf('timeZone').sort((a, b) => shortCity(a).localeCompare(shortCity(b)))

function nextTime(time: string) {
  const at = new Date(today() + 'T' + time)
  if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1)
  return at.getTime()
}

function duration(ms: number, fractions = false) {
  const seconds = Math.max(0, fractions ? Math.floor(ms / 1000) : Math.ceil(ms / 1000))
  const hour = Math.floor(seconds / 3600)
  return (
    (hour ? pad(hour) + ':' : '') +
    pad(Math.floor(seconds / 60) % 60) +
    ':' +
    pad(seconds % 60) +
    (fractions ? '.' + pad(Math.floor(ms / 10) % 100) : '')
  )
}

function CityClock({ zone, now, remove }: { zone: string; now: number; remove?: () => void }) {
  const clock24 = useContext(TimeFormat)
  const local = new Date(now)
  const parts = useMemo(
    () =>
      new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hourCycle: 'h23',
        hour: 'numeric',
        minute: 'numeric',
      }),
    [zone],
  ).formatToParts(local)
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  const day =
    Date.UTC(get('year'), get('month') - 1, get('day')) -
    Date.UTC(local.getFullYear(), local.getMonth(), local.getDate())
  const diff = day / 3600000 + get('hour') - local.getHours() + (get('minute') - local.getMinutes()) / 60
  const totalMinutes = Math.round(Math.abs(diff) * 60)
  return (
    <div className="u-city">
      {remove && (
        <button aria-label={'Delete ' + shortCity(zone)} className="u-danger" onClick={remove}>
          <CircleMinus />
        </button>
      )}
      <div>
        <small>
          {day > 0 ? 'Tomorrow' : day < 0 ? 'Yesterday' : 'Today'}, {diff >= 0 ? '+' : '−'}
          {Math.floor(totalMinutes / 60)}
          {totalMinutes % 60 ? ':' + pad(totalMinutes % 60) : ''} HRS
        </small>
        <div>{shortCity(zone)}</div>
      </div>
      {!remove && (
        <time>
          {clock24 ? pad(get('hour')) : get('hour') % 12 || 12}:{pad(get('minute'))}
          {!clock24 && <span>{get('hour') < 12 ? 'AM' : 'PM'}</span>}
        </time>
      )}
    </div>
  )
}

function Dial({
  value,
  change,
  count,
  label,
  names,
  unit,
}: {
  value: number
  change: (v: number) => void
  count: number
  label: string
  names?: string[]
  unit?: string
}) {
  const drag = useRef<{ y: number; start: number; moved: boolean } | null>(null)
  const wheel = useRef(0)
  const move = (n: number) => change(Math.max(0, Math.min(n, count - 1)))
  return (
    <div
      className="u-dial"
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuenow={value}
      aria-valuetext={names?.[value]}
      aria-valuemin={0}
      aria-valuemax={count - 1}
      onWheel={(e) => {
        wheel.current += e.deltaY
        if (Math.abs(wheel.current) >= 24) {
          move(value + Math.sign(wheel.current))
          wheel.current = 0
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          move(value + (e.key === 'ArrowUp' ? 1 : -1))
        }
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { y: e.clientY, start: value, moved: false }
      }}
      onPointerMove={(e) => {
        if (!drag.current) return
        const rows = Math.round(
          ((drag.current.y - e.clientY) * 5) / e.currentTarget.getBoundingClientRect().height,
        )
        if (rows) drag.current.moved = true
        if (drag.current.moved) move(drag.current.start + rows)
      }}
      onPointerUp={(e) => {
        if (!drag.current?.moved) {
          const rect = e.currentTarget.getBoundingClientRect()
          move(value + Math.floor(((e.clientY - rect.top) * 5) / rect.height) - 2)
        }
        drag.current = null
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
    >
      <div>
        {[-2, -1, 0, 1, 2].map((offset) => {
          const n = value + offset
          return <span key={offset}>{n >= 0 && n < count && (names?.[n] ?? n)}</span>
        })}
      </div>
      {unit && <b>{unit}</b>}
    </div>
  )
}

function AlarmForm({
  alarm,
  save,
  close,
  remove,
}: {
  alarm: Alarm
  save: (a: Alarm) => void
  close: () => void
  remove?: () => void
}) {
  const clock24 = useContext(TimeFormat)
  const [label, setLabel] = useState(alarm.label)
  const [daily, setDaily] = useState(alarm.daily)
  const [hour, setHour] = useState(Number(alarm.time.slice(0, 2)))
  const [minutes, setMinutes] = useState(Number(alarm.time.slice(3)))
  return (
    <Sheet
      title={remove ? 'Edit Alarm' : 'Add Alarm'}
      close={close}
      save={() => {
        const time = pad(hour) + ':' + pad(minutes)
        save({ ...alarm, label: label.trim() || 'Alarm', time, daily, at: nextTime(time) })
      }}
    >
      <div className="u-picker u-alarm-picker">
        {clock24 ? (
          <Dial
            count={24}
            value={hour}
            label="Hour"
            names={Array.from({ length: 24 }, (_, i) => pad(i))}
            change={setHour}
          />
        ) : (
          <Dial
            count={12}
            value={(hour + 11) % 12}
            label="Hour"
            names={Array.from({ length: 12 }, (_, i) => String(i + 1))}
            change={(v) => setHour(((v + 1) % 12) + (hour >= 12 ? 12 : 0))}
          />
        )}
        <Dial
          count={60}
          value={minutes}
          label="Minute"
          change={setMinutes}
          names={Array.from({ length: 60 }, (_, i) => pad(i))}
        />
        {!clock24 && (
          <Dial
            count={2}
            value={hour >= 12 ? 1 : 0}
            label="AM or PM"
            names={['AM', 'PM']}
            change={(v) => setHour((hour % 12) + v * 12)}
          />
        )}
      </div>
      <div className="u-group">
        <div>
          Repeat Daily
          <Toggle label="Repeat Daily" checked={daily} change={setDaily} />
        </div>
        <label>
          Label
          <input placeholder="Alarm" value={label} onChange={(e) => setLabel(e.target.value)} />
        </label>
      </div>
      {remove && (
        <div className="u-group">
          <button className="u-danger" onClick={remove}>
            Delete Alarm
          </button>
        </div>
      )}
    </Sheet>
  )
}

function Stopwatch({ active }: { active: boolean }) {
  const [watch, setWatch] = useStored<Watch>('watch', zeroWatch)
  const [now, setNow] = useState(Date.now)
  const running = watch.since > 0
  useEffect(() => {
    if (!active || !running) return
    const tick = window.setInterval(() => setNow(Date.now()), 30)
    return () => window.clearInterval(tick)
  }, [active, running])
  const elapsed = (current: number) => watch.elapsed + (running ? Math.max(0, current - watch.since) : 0)
  const laps = [elapsed(now), ...watch.laps].map((time, i) => time - (watch.laps[i] || 0))
  const best = Math.min(...laps.slice(1)),
    worst = Math.max(...laps.slice(1))
  return (
    <>
      <div className="u-stop-time" style={{ fontSize: elapsed(now) >= 3600000 ? 54 : 75 }}>
        {duration(elapsed(now), true)}
      </div>
      <div className="u-control-pair">
        <button
          disabled={!running && watch.elapsed === 0}
          onClick={() => {
            const at = Date.now()
            setNow(at)
            setWatch(running ? { ...watch, laps: [elapsed(at), ...watch.laps] } : zeroWatch)
          }}
        >
          {running || watch.elapsed === 0 ? 'Lap' : 'Reset'}
        </button>
        <button
          className={running ? 'u-stop' : 'u-start'}
          onClick={() => {
            const at = Date.now()
            setNow(at)
            setWatch({ ...watch, since: running ? 0 : at, elapsed: elapsed(at) })
          }}
        >
          {running ? 'Stop' : 'Start'}
        </button>
      </div>
      <div className="u-scroll u-laps">
        {laps.map(
          (lap, i) =>
            (elapsed(now) > 0 || running) && (
              <div
                key={laps.length - i}
                className={
                  i && best !== worst ? (lap === best ? 'u-fast' : lap === worst ? 'u-danger' : '') : ''
                }
              >
                <span>Lap {laps.length - i}</span>
                <time>{duration(lap, true)}</time>
              </div>
            ),
        )}
      </div>
    </>
  )
}

function TimerView({
  timer,
  setTimer,
  now,
}: {
  timer: Countdown
  setTimer: (v: Countdown) => void
  now: number
}) {
  const clock24 = useContext(TimeFormat)
  const { seconds, label, end, paused } = timer
  const running = end > 0,
    started = running || paused > 0
  const remaining = end ? Math.max(0, end - now) : paused
  return (
    <div className="u-scroll">
      {started ? (
        <div className="u-countdown">
          <svg viewBox="0 0 320 320">
            <circle cx="160" cy="160" r="152" stroke="#2c2c2e" />
            <circle
              cx="160"
              cy="160"
              r="152"
              stroke="currentColor"
              pathLength="1"
              strokeDasharray="1"
              strokeDashoffset={1 - Math.min(1, remaining / (seconds * 1000))}
            />
          </svg>
          <time style={{ fontSize: seconds >= 3600 ? 57 : 75 }}>{duration(remaining)}</time>
          <small>{running ? clockTime(new Date(end), clock24) : 'Paused'}</small>
        </div>
      ) : (
        <div className="u-picker">
          <Dial
            label="Hours"
            count={24}
            unit={Math.floor(seconds / 3600) === 1 ? 'hour' : 'hours'}
            value={Math.floor(seconds / 3600)}
            change={(v) => setTimer({ ...timer, seconds: v * 3600 + (seconds % 3600) })}
          />
          <Dial
            label="Minutes"
            count={60}
            unit="min"
            value={Math.floor(seconds / 60) % 60}
            change={(v) =>
              setTimer({ ...timer, seconds: seconds + (v - (Math.floor(seconds / 60) % 60)) * 60 })
            }
          />
          <Dial
            label="Seconds"
            count={60}
            unit="sec"
            value={seconds % 60}
            change={(v) => setTimer({ ...timer, seconds: seconds - (seconds % 60) + v })}
          />
        </div>
      )}
      <div className="u-control-pair">
        <button disabled={!started} onClick={() => setTimer({ ...timer, paused: 0, end: 0 })}>
          Cancel
        </button>
        <button
          className={running ? 'u-pause' : 'u-start'}
          disabled={!seconds}
          onClick={() => {
            const at = Date.now()
            setTimer({
              ...timer,
              paused: running ? Math.max(0, end - at) : 0,
              end: running ? 0 : at + (paused || seconds * 1000),
            })
          }}
        >
          {running ? 'Pause' : started ? 'Resume' : 'Start'}
        </button>
      </div>
      <div className="u-group">
        <label>
          Label
          <input
            value={label}
            placeholder="Timer"
            onChange={(e) => setTimer({ ...timer, label: e.target.value })}
          />
        </label>
      </div>
    </div>
  )
}

function Clock({ notify, active }: Notify & { active: boolean }) {
  const clock24 = useContext(TimeFormat)
  const [tab, setTab] = useStored('clockTab', 0)
  const [zones, setZones] = useStored<string[]>('cities', ['America/New_York', 'Europe/London', 'Asia/Tokyo'])
  const [alarms, setAlarms] = useStored<Alarm[]>('alarms', [])
  const [timer, setTimer] = useStored<Countdown>('timer', { seconds: 300, label: '', end: 0, paused: 0 })
  const [now, setNow] = useState(Date.now)
  const [reorder, setReorder] = useState(false)
  const [city, setCity] = useState(false)
  const [query, setQuery] = useState('')
  const [alarm, setAlarm] = useState<Alarm | null>(null)
  function switchTo(next: number) {
    setTab(next)
    setReorder(false)
    setCity(false)
    setAlarm(null)
  }
  useLayoutEffect(() => {
    const onOpen = () => switchTo(3)
    window.addEventListener('open-timer', onOpen)
    return () => window.removeEventListener('open-timer', onOpen)
  }, [])
  useEffect(() => {
    if (!active && !timer.end && !alarms.some((a) => a.at)) return
    setNow(Date.now())
    const tick = window.setInterval(() => setNow(Date.now()), timer.end && tab === 3 && active ? 100 : 1000)
    return () => window.clearInterval(tick)
  }, [timer.end, alarms, tab, active])
  useEffect(() => {
    if (timer.end && now >= timer.end) {
      setTimer({ ...timer, end: 0, paused: 0 })
      notify((timer.label.trim() || 'Timer') + ' finished')
    }
    if (alarms.some((a) => a.at && a.at <= now)) {
      setAlarms(
        alarms.map((a) => {
          if (!a.at || a.at > now) return a
          notify(a.label + ' · ' + timeLabel(a.time, clock24))
          return { ...a, at: a.daily ? nextTime(a.time) : 0 }
        }),
      )
    }
  }, [now, notify, timer, alarms, setAlarms, setTimer, clock24])
  const removeAlarm = (id: string) => {
    setAlarms(alarms.filter((a) => a.id !== id))
    setAlarm(null)
  }
  return (
    <div className="u-app u-clock">
      {tab < 2 && (
        <div className="u-bar">
          <button onClick={() => setReorder(!reorder)}>{reorder ? 'Done' : 'Edit'}</button>
          <button
            aria-label={tab === 0 ? 'Add City' : 'Add Alarm'}
            onClick={() => {
              setReorder(false)
              if (tab === 0) {
                setQuery('')
                setCity(true)
              } else
                setAlarm({
                  id: newId(),
                  label: '',
                  time: dayClock(new Date(Date.now() + 60000)),
                  daily: false,
                  at: 0,
                })
            }}
          >
            <Plus size={28} />
          </button>
        </div>
      )}
      {tab !== 2 && <h1>{clockTabs[tab].name}</h1>}
      {tab === 0 && (
        <div className="u-scroll u-city-list">
          {!zones.length && <div className="u-empty">No Cities</div>}
          {zones.map((zone) => (
            <CityClock
              key={zone}
              zone={zone}
              now={now}
              remove={reorder ? () => setZones(zones.filter((z) => z !== zone)) : undefined}
            />
          ))}
        </div>
      )}
      {tab === 1 && (
        <div className="u-scroll u-city-list">
          {!alarms.length && <div className="u-empty">No Alarms</div>}
          {alarms.map((item) => {
            const time = timeLabel(item.time, clock24)
            return (
              <div className="u-city" key={item.id}>
                {reorder && (
                  <button className="u-danger" aria-label="Delete Alarm" onClick={() => removeAlarm(item.id)}>
                    <CircleMinus />
                  </button>
                )}
                <button
                  className="u-alarm"
                  style={{ opacity: item.at ? 1 : 0.5 }}
                  onClick={() => setAlarm(item)}
                >
                  <time>
                    {clock24 ? (
                      time
                    ) : (
                      <>
                        {time.slice(0, -3)}
                        <span>{time.slice(-2)}</span>
                      </>
                    )}
                  </time>
                  <small>
                    {item.label}
                    {item.daily && ', Every day'}
                  </small>
                </button>
                <Toggle
                  label={item.label}
                  checked={!!item.at}
                  change={(v) =>
                    setAlarms(
                      alarms.map((a) => (a.id === item.id ? { ...a, at: v ? nextTime(a.time) : 0 } : a)),
                    )
                  }
                />
              </div>
            )
          })}
        </div>
      )}
      {tab === 2 && <Stopwatch active={active} />}
      {tab === 3 && <TimerView timer={timer} setTimer={setTimer} now={now} />}
      <div className="u-clock-tabs">
        {clockTabs.map(({ name, icon: Icon }, i) => (
          <button key={name} aria-pressed={tab === i} onClick={() => switchTo(i)}>
            <Icon size={25} strokeWidth={2.4} />
            {name}
          </button>
        ))}
      </div>
      {city && (
        <Sheet title="Choose a City" close={() => setCity(false)}>
          <SearchBox query={query} change={setQuery} />
          <div className="u-group">
            {allZones
              .filter((zone) => shortCity(zone).toLowerCase().includes(query.trim().toLowerCase()))
              .map((zone) => (
                <button
                  key={zone}
                  disabled={zones.includes(zone)}
                  onClick={() => {
                    setZones([...zones, zone])
                    setCity(false)
                  }}
                >
                  {shortCity(zone)}
                  {zones.includes(zone) && <Check />}
                </button>
              ))}
          </div>
        </Sheet>
      )}
      {alarm && (
        <AlarmForm
          alarm={alarm}
          close={() => setAlarm(null)}
          remove={alarms.some((a) => a.id === alarm.id) ? () => removeAlarm(alarm.id) : undefined}
          save={(a) => {
            setAlarms(
              [...alarms.filter((entry) => entry.id !== a.id), a].sort((x, y) =>
                x.time.localeCompare(y.time),
              ),
            )
            setAlarm(null)
          }}
        />
      )}
    </div>
  )
}

export function Utility({ id, active, notify, clock24 = false }: UtilityProps) {
  return (
    <TimeFormat.Provider value={clock24}>
      {id === 'calculator' && <Calculator active={active} />}
      {id === 'clock' && <Clock active={active} notify={notify} />}
      {id === 'notes' && <Notes notify={notify} />}
      {id === 'calendar' && <Calendar />}
      {id === 'reminders' && <Reminders />}
    </TimeFormat.Provider>
  )
}
