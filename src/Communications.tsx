import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  Clock3,
  Copy,
  Delete,
  Grip,
  MessageCircle,
  Plus,
  SquarePen,
  Star,
  Trash2,
  UserRound,
} from 'lucide-react'
import { useSaved, type AppProps } from './common'
import { SearchBox, Sheet } from './Utilities'
import './communications.css'

type Props = Omit<AppProps, 'open'> & Partial<Pick<AppProps, 'open'>> & { clock24?: boolean }
type Contact = { id: string; first: string; last: string; number: string; email: string; favorite: boolean }
type Entry = { id: string; to: string; text: string; at: number }
type Recent = { number: string; at: number }
const contactKey = 'phone.contacts'
const blankContact = (number = ''): Contact => ({
  id: crypto.randomUUID(),
  first: '',
  last: '',
  number,
  email: '',
  favorite: false,
})
const fullName = (c: Contact) => (c.first + ' ' + c.last).trim() || c.number || c.email
const address = (c: Contact) => c.number || c.email || fullName(c)
const searchContact = (c: Contact, query: string) =>
  [fullName(c), c.number, c.email].some((item) => item.toLowerCase().includes(query.toLowerCase().trim()))
const stamp = (at: number, clock24: boolean) => {
  const d = new Date(at)
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hourCycle: clock24 ? 'h23' : 'h12',
      })
    : d.toLocaleDateString('en-US')
}
function readContacts(): Contact[] {
  try {
    return JSON.parse(localStorage.getItem(contactKey) || '[]')
  } catch {
    return []
  }
}
function Avatar({ name }: { name: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
  return (
    <span className="com-avatar">
      {/^\p{L}/u.test(initials) ? initials : <UserRound size="67%" fill="currentColor" strokeWidth={1.2} />}
    </span>
  )
}

const tabs = [
  { name: 'Favorites', icon: Star },
  { name: 'Recents', icon: Clock3 },
  { name: 'Contacts', icon: CircleUserRound },
  { name: 'Keypad', icon: Grip },
]
const keypad = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#']
const legends = ['', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ', '', '+', '']
// A contact can open one local thread, even if Messages wasn't mounted yet.
let pendingThread: string | undefined

function Messages({ active, contacts, clock24 }: { active: boolean; contacts: Contact[]; clock24: boolean }) {
  const [messages, setMessages] = useSaved<Entry[]>('phone.messages', [])
  const [query, setQuery] = useState('')
  const [to, setTo] = useState('')
  const [compose, setCompose] = useState(false)
  const [draft, setDraft] = useState('')
  const [edit, setEdit] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const name = (target: string) => {
    const found = contacts.find((c) => address(c) === target)
    return found ? fullName(found) : target
  }
  const openThread = (target: string) => {
    setTo(target)
    setCompose(false)
    setDraft('')
    setEdit(false)
  }
  useLayoutEffect(() => {
    if (active && pendingThread) {
      openThread(pendingThread)
      pendingThread = undefined
    }
  }, [active])
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [to, messages.length, active, compose])
  const thread = messages.filter((m) => m.to === to)
  const latest = new Map<string, Entry>()
  for (const m of messages) {
    if ((name(m.to) + ' ' + m.text).toLowerCase().includes(query.trim().toLowerCase())) latest.set(m.to, m)
  }
  function addMessage() {
    if (!draft.trim() || !to.trim()) return
    setMessages([...messages, { id: crypto.randomUUID(), to: to.trim(), text: draft.trim(), at: Date.now() }])
    openThread(to.trim())
    input.current?.focus()
  }
  if (to || compose)
    return (
      <div className="u-app com-app com-chat">
        {compose ? (
          <>
            <div className="u-bar">
              <strong>New Message</strong>
              <button className="u-push" onClick={() => openThread('')}>
                Cancel
              </button>
            </div>
            <label className="com-to">
              To:
              <input
                autoFocus
                value={to}
                onChange={(e) => setTo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && to.trim()) input.current?.focus()
                }}
              />
            </label>
            <div className="u-scroll com-results">
              {contacts
                .filter((c) => searchContact(c, to))
                .map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      openThread(address(c))
                      input.current?.focus()
                    }}
                  >
                    <Avatar name={fullName(c)} />
                    <div>
                      {fullName(c)}
                      <small>{address(c)}</small>
                    </div>
                  </button>
                ))}
            </div>
          </>
        ) : (
          <>
            <div className="com-heading">
              <button aria-label="Back to Messages" onClick={() => openThread('')}>
                <ChevronLeft size={32} />
              </button>
              <Avatar name={name(to)} />
              <b>{name(to)}</b>
              <button onClick={() => setEdit(!edit)}>{edit ? 'Done' : 'Edit'}</button>
            </div>
            <div className="u-scroll com-thread" ref={scroll}>
              {thread.map((msg, i) => (
                <div key={msg.id}>
                  {(!i || msg.at - thread[i - 1].at > 300000) && <time>{stamp(msg.at, clock24)}</time>}
                  <div>
                    {edit && (
                      <button
                        aria-label="Delete Message"
                        className="u-danger"
                        onClick={() => setMessages(messages.filter((m) => m.id !== msg.id))}
                      >
                        <Trash2 size={19} />
                      </button>
                    )}
                    <div className="com-bubble">{msg.text}</div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        <div className="com-local">On this device</div>
        <form
          className="com-send"
          onSubmit={(e) => {
            e.preventDefault()
            addMessage()
          }}
        >
          <input ref={input} placeholder="Message" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <button disabled={!to.trim() || !draft.trim()} aria-label="Save Message">
            <ArrowUp size={22} strokeWidth={3.2} />
          </button>
        </form>
      </div>
    )
  return (
    <div className="u-app com-app">
      <div className="u-bar">
        <button onClick={() => setEdit(!edit)} disabled={!messages.length}>
          {edit ? 'Done' : 'Edit'}
        </button>
        <button
          aria-label="New Message"
          onClick={() => {
            setCompose(true)
            setEdit(false)
          }}
        >
          <SquarePen />
        </button>
      </div>
      <h1>Messages</h1>
      <SearchBox query={query} change={setQuery} />
      <div className="u-scroll com-conversations">
        {!latest.size && <div className="u-empty">{query ? 'No Results' : 'No Messages'}</div>}
        {Array.from(latest.values())
          .reverse()
          .map((msg) => (
            <div key={msg.to}>
              {edit && (
                <button
                  aria-label="Delete Conversation"
                  className="u-danger"
                  onClick={() => {
                    const next = messages.filter((m) => m.to !== msg.to)
                    setMessages(next)
                    if (!next.length) setEdit(false)
                  }}
                >
                  <Trash2 size={20} />
                </button>
              )}
              <button onClick={() => openThread(msg.to)}>
                <Avatar name={name(msg.to)} />
                <div>
                  <div>
                    <b>{name(msg.to)}</b>
                    <time>{stamp(msg.at, clock24)}</time>
                    <ChevronRight size={16} />
                  </div>
                  <small>{msg.text}</small>
                </div>
              </button>
            </div>
          ))}
      </div>
      <div className="com-local">On this device</div>
    </div>
  )
}

export function Communications({ id, active, open, notify, clock24 = false }: Props) {
  const phone = id === 'phone'
  const [tab, setTab] = useState(phone ? 3 : 2)
  const [contacts, setContacts] = useState<Contact[]>(readContacts)
  const [query, setQuery] = useState('')
  const [number, setNumber] = useState('')
  const [recent, setRecent] = useSaved<Recent[]>('phone.recent', [])
  const [selected, setSelected] = useState('')
  const [editing, setEditing] = useState<Contact | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [addFavorite, setAddFavorite] = useState(false)
  const zeroTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(zeroTimer.current), [tab, active])
  const current = contacts.find((c) => c.id === selected)
  const dialed = contacts.find((c) => number && c.number === number)
  const visible = contacts.filter(
    (c) => searchContact(c, query) && (tab !== 0 || (addFavorite ? !c.favorite : c.favorite)),
  )
  const first = (contact: Contact) => fullName(contact)[0].toUpperCase()
  const record = (next: Contact[]) => {
    const sorted = next.sort((a, b) => fullName(a).localeCompare(fullName(b)))
    try {
      localStorage.setItem(contactKey, JSON.stringify(sorted))
      setContacts(sorted)
    } catch {
      notify('Could not save contacts')
    }
  }
  function save(c: Contact) {
    record([...contacts.filter((entry) => entry.id !== c.id), c])
  }
  useEffect(() => {
    if (active) setContacts(readContacts())
  }, [active])
  useEffect(() => {
    if (!active || tab !== 3 || editing || current) return
    const keydown = (event: KeyboardEvent) => {
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.defaultPrevented ||
        event.target instanceof HTMLInputElement
      )
        return
      if (keypad.includes(event.key) || event.key === '+') setNumber((n) => (n + event.key).slice(0, 30))
      else if (event.key === 'Backspace') setNumber((n) => n.slice(0, -1))
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [tab, active, editing, current])
  async function copy(text: string, isNumber: boolean) {
    try {
      await navigator.clipboard.writeText(text)
      if (isNumber)
        setRecent(
          [{ number: text, at: Date.now() }, ...recent.filter((row) => row.number !== text)].slice(0, 30),
        )
      notify(isNumber ? 'Number copied' : 'Email copied')
    } catch {
      notify('Clipboard unavailable')
    }
  }
  function chooseTab(next: number) {
    setTab(next)
    setQuery('')
    setSelected('')
    setAddFavorite(false)
  }
  function closeEditor() {
    setEditing(null)
    setConfirm(false)
  }
  function contactDetails(c: Contact) {
    return (
      <div className="com-detail u-scroll">
        <div className="u-bar">
          <button onClick={() => setSelected('')}>
            <ChevronLeft size={27} />
            {tabs[tab].name}
          </button>
          <button onClick={() => setEditing(c)}>Edit</button>
        </div>
        <Avatar name={fullName(c)} />
        <h2>{fullName(c)}</h2>
        <div className="u-group">
          {c.number && (
            <button onClick={() => copy(c.number, true)}>
              <div>
                mobile<span>{c.number}</span>
              </div>
              <Copy size={19} />
            </button>
          )}
          {c.email && (
            <button onClick={() => copy(c.email, false)}>
              <div>
                email<span>{c.email}</span>
              </div>
              <Copy size={19} />
            </button>
          )}
        </div>
        <div className="u-group">
          {open && (
            <button
              onClick={() => {
                pendingThread = address(c)
                open('messages')
              }}
            >
              Message on This Device
              <MessageCircle size={20} />
            </button>
          )}
          <button onClick={() => save({ ...c, favorite: !c.favorite })}>
            {c.favorite ? 'Remove from Favorites' : 'Add to Favorites'}
            <Star fill={c.favorite ? 'currentColor' : 'none'} size={20} />
          </button>
        </div>
      </div>
    )
  }
  function dialer() {
    return (
      <div className="com-dial">
        <div className="com-number">
          <output style={{ fontSize: Math.min(37, 500 / Math.max(1, number.length)) }}>{number}</output>
          {number && (
            <button onClick={() => (dialed ? setSelected(dialed.id) : setEditing(blankContact(number)))}>
              {dialed ? fullName(dialed) : 'Add Number'}
            </button>
          )}
        </div>
        <div className="com-grid">
          {keypad.map((key, i) => (
            <button
              key={key}
              aria-label={key}
              onPointerDown={() => {
                if (key === '0')
                  zeroTimer.current = window.setTimeout(() => {
                    setNumber((n) => (n + '+').slice(0, 30))
                    zeroTimer.current = undefined
                  }, 550)
              }}
              onPointerLeave={() => window.clearTimeout(zeroTimer.current)}
              onPointerCancel={() => window.clearTimeout(zeroTimer.current)}
              onClick={(e) => {
                if (key === '0' && e.detail > 0 && !zeroTimer.current) return
                window.clearTimeout(zeroTimer.current)
                setNumber((n) => (n + key).slice(0, 30))
              }}
            >
              {key}
              <small>{legends[i]}</small>
            </button>
          ))}
          <button
            className="com-copy"
            disabled={!number && !recent.length}
            aria-label="Copy Number"
            onClick={() => {
              if (!number) setNumber(recent[0].number)
              else copy(number, true)
            }}
          >
            <Copy size={31} />
          </button>
          {number && (
            <button
              aria-label="Backspace"
              className="com-delete"
              onClick={() => setNumber(number.slice(0, -1))}
            >
              <Delete size={27} fill="currentColor" stroke="var(--com-base)" />
            </button>
          )}
        </div>
        <span className="com-local">{number || !recent.length ? 'Copy Number' : 'Last Number'}</span>
      </div>
    )
  }
  if (id === 'messages') return <Messages active={active} contacts={contacts} clock24={clock24} />
  return (
    <div className="u-app com-app">
      {current ? (
        contactDetails(current)
      ) : tab === 3 ? (
        dialer()
      ) : (
        <>
          <div className="u-bar">
            {tab === 1 ? (
              <button disabled={!recent.length} onClick={() => setRecent([])}>
                Clear
              </button>
            ) : tab === 0 ? (
              <button
                className="u-push"
                aria-label={addFavorite ? 'Cancel' : 'Add Favorite'}
                onClick={() => {
                  setAddFavorite(!addFavorite)
                  setQuery('')
                }}
              >
                {addFavorite ? 'Cancel' : <Plus size={28} />}
              </button>
            ) : (
              <button className="u-push" aria-label="New Contact" onClick={() => setEditing(blankContact())}>
                <Plus size={28} />
              </button>
            )}
          </div>
          <h1>{addFavorite ? 'Add Favorite' : tabs[tab].name}</h1>
          {tab === 1 ? (
            <div className="u-scroll com-results">
              {!recent.length ? (
                <div className="u-empty">No Recent Numbers</div>
              ) : (
                <div className="com-local">Copied Numbers</div>
              )}
              {recent.map((row) => (
                <button
                  key={row.number}
                  onClick={() => {
                    chooseTab(3)
                    setNumber(row.number)
                  }}
                >
                  <Copy size={18} />
                  <b>{row.number}</b>
                  <small>{stamp(row.at, clock24)}</small>
                </button>
              ))}
            </div>
          ) : (
            <>
              <SearchBox query={query} change={setQuery} />
              <div className="u-scroll com-directory">
                {!visible.length && (
                  <div className="u-empty">
                    {query ? 'No Results' : tab === 0 && !addFavorite ? 'No Favorites' : 'No Contacts'}
                  </div>
                )}
                {visible.map((c, i) => (
                  <div key={c.id}>
                    {(!i || first(c) !== first(visible[i - 1])) && <small>{first(c)}</small>}
                    <button
                      onClick={() => {
                        if (addFavorite) {
                          save({ ...c, favorite: true })
                          chooseTab(0)
                        } else setSelected(c.id)
                      }}
                    >
                      {tab === 0 && <Avatar name={fullName(c)} />}
                      <b>{fullName(c)}</b>
                    </button>
                  </div>
                ))}
                {visible.length > 0 && (
                  <div className="com-local">
                    {visible.length} {visible.length === 1 ? 'Contact' : 'Contacts'}
                  </div>
                )}
              </div>
            </>
          )}
        </>
      )}
      {phone && (
        <div className="com-tabs">
          {tabs.map(({ name, icon: Icon }, i) => (
            <button key={i} onClick={() => chooseTab(i)} aria-pressed={tab === i}>
              <Icon size={26} strokeWidth={i === 3 ? 3.5 : 2.2} fill={i === 0 ? 'currentColor' : 'none'} />
              {name}
            </button>
          ))}
        </div>
      )}
      {editing && (
        <Sheet
          title={current ? 'Edit Contact' : 'New Contact'}
          close={closeEditor}
          disabled={
            ![editing.first, editing.last, editing.number, editing.email].some((value) => value.trim())
          }
          confirm="Done"
          save={() => {
            save({
              ...editing,
              first: editing.first.trim(),
              last: editing.last.trim(),
              number: editing.number.trim(),
              email: editing.email.trim(),
            })
            setQuery('')
            setSelected(editing.id)
            closeEditor()
          }}
        >
          <div className="com-edit">
            <Avatar name={fullName(editing)} />
          </div>
          <div className="u-group">
            <input
              autoFocus
              placeholder="First name"
              value={editing.first}
              onChange={(e) => setEditing({ ...editing, first: e.target.value })}
            />
            <input
              placeholder="Last name"
              value={editing.last}
              onChange={(e) => setEditing({ ...editing, last: e.target.value })}
            />
          </div>
          <div className="u-group">
            <input
              placeholder="Phone"
              type="tel"
              value={editing.number}
              onChange={(e) => setEditing({ ...editing, number: e.target.value })}
            />
            <input
              placeholder="Email"
              type="email"
              value={editing.email}
              onChange={(e) => setEditing({ ...editing, email: e.target.value })}
            />
          </div>
          {current && (
            <div className="u-group">
              <button
                className="u-danger"
                onClick={() => {
                  if (!confirm) {
                    setConfirm(true)
                    return
                  }
                  record(contacts.filter((c) => c.id !== editing.id))
                  setSelected('')
                  closeEditor()
                }}
              >
                {confirm ? 'Confirm Delete' : 'Delete Contact'}
              </button>
            </div>
          )}
        </Sheet>
      )}
    </div>
  )
}
