import { useState, useEffect, useRef, useLayoutEffect } from 'react'
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Globe,
  LockKeyhole,
  Plus,
  RefreshCw,
  Search,
  Share,
  ShieldHalf,
  SquarePlus,
  Trash2,
  X,
  MapPin,
  Navigation,
  Compass,
} from 'lucide-react'
import { type AppProps, type Link, type Download as SavedDownload, useSaved, Empty } from './common'
import { Icon } from './Icon'
import { onPhone } from './common'
import './safari.css'

type Tab = {
  id: string
  url: string
  title: string
  error?: string
  loading?: boolean
  back?: boolean
  forward?: boolean
}
const blank = (): Tab => ({ id: crypto.randomUUID(), url: '', title: 'Start Page' })
const domain = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}
const favorites: Link[] = [
  { name: 'Apple', url: 'https://www.apple.com/' },
  { name: 'Google', url: 'https://www.google.com/' },
  { name: 'Wikipedia', url: 'https://en.wikipedia.org/' },
  { name: 'DuckDuckGo', url: 'https://duckduckgo.com/' },
  { name: 'GitHub', url: 'https://github.com/' },
  { name: 'Sileo', url: 'https://getsileo.app/' },
  { name: 'Zebra', url: 'https://getzbra.com/' },
  { name: 'OpenStreetMap', url: 'https://www.openstreetmap.org/' },
]
const go = (action: string, id?: string, data?: string | number[]) => window.device.web(action, id, data)
function useBrowserBounds(id: string, visible: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!visible) return
    const position = () => {
      const r = ref.current?.getBoundingClientRect()
      if (r && r.width > 100) void go('show', id, [r.left, r.top, r.width, r.height])
    }
    // Wait for the opening animation so native web content never covers the shell.
    void go('foreground', id)
    const timer = setTimeout(position, 280)
    let frame = 0
    const resize = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(position)
    }
    window.addEventListener('resize', resize)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      void go('hide')
    }
  }, [id, visible])
  useEffect(
    () => () => {
      if (id === 'maps') void go('close', id)
    },
    [id],
  )
  return ref
}
export function Safari({
  active,
  notify,
  addShortcut,
  online,
  downloads,
  importDownload,
}: {
  addShortcut: (l: Link) => void
  online: boolean
  downloads: SavedDownload[]
  importDownload: (token: string) => void
} & AppProps) {
  const [tabs, set] = useState<Tab[]>(() => [blank()])
  const [which, choose] = useState('')
  const t = tabs.find((x) => x.id === which) || tabs[0]
  const [editing, edit] = useState(false)
  const [address, enter] = useState('')
  const [sheet, show] = useState('')
  const [bookmarks, save] = useSaved<Link[]>('bookmarks', [])
  const [history, record] = useSaved<Link[]>('history', [])
  const input = useRef<HTMLInputElement>(null)
  const ids = useRef<string[]>([])
  ids.current = tabs.map((v) => v.id)
  const visible = !!(active && online && t.url && !t.error && !editing && !sheet)
  const ref = useBrowserBounds(t.id, visible)
  function update(id: string, patch: Partial<Tab>) {
    set((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a)))
  }
  function finish() {
    input.current?.blur()
    edit(false)
    show('')
  }
  function focus() {
    show('')
    enter(t.url)
    edit(true)
    requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.select()
    })
  }
  function close(id: string) {
    void go('close', id)
    set((list) => (list.length === 1 ? [blank()] : list.filter((a) => a.id !== id)))
    if (id === t.id) choose('')
  }
  function newTab(url = '') {
    if (tabs.length >= 12) {
      notify('Close a tab to open another.')
      return
    }
    const n = blank()
    set((list) => [...list, n])
    choose(n.id)
    finish()
    if (url) navigate(url, n.id)
  }
  function navigate(value: string, id = t.id) {
    let url = value.trim()
    if (!url) return finish()
    if (!/^https?:\/\//i.test(url)) {
      if (/^[a-z][\w+.-]*:\/\//i.test(url) || /^(javascript|data|file|about):/i.test(url))
        return notify('Use an HTTP or HTTPS address.')
      if (!/\s/.test(url) && (/^[^/]+\.[^/]+/.test(url) || /^localhost(:|\/|$)/.test(url)))
        url = 'https://' + url
      else url = 'https://duckduckgo.com/?q=' + encodeURIComponent(url)
    }
    if (!domain(url)) return notify('Invalid address')
    finish()
    update(id, { url, loading: true, error: '', title: domain(url) })
    if (!online) {
      update(id, { error: 'Offline. Try again when connected.', loading: false })
      return
    }
    void go('load', id, url).catch(() => update(id, { error: 'Unable to open this page.', loading: false }))
  }
  useEffect(() =>
    window.device.subscribe((e) => {
      if (e.type === 'browser' && e.id && ids.current.includes(e.id)) {
        const { url, title, loading, back, forward, error } = e
        update(e.id, {
          ...(url !== undefined ? { url } : {}),
          ...(title ? { title } : {}),
          loading,
          back,
          forward,
          ...(error !== undefined ? { error } : {}),
        })
        if (url && e.visited)
          record((list) => [{ name: domain(url), url }, ...list.filter((a) => a.url !== url)].slice(0, 80))
      }
      if (e.type === 'popup' && active && e.url) newTab(e.url)
    }),
  )
  useEffect(() => {
    const receive = (e: Event) => newTab((e as CustomEvent).detail)
    const key = (e: Event) => {
      const command = (e as CustomEvent).detail
      if (command === 'location') focus()
      if (command === 'tab') newTab()
      if (command === 'closeTab') close(t.id)
    }
    window.addEventListener('safari-key', key)
    window.addEventListener('safari-link', receive)
    return () => {
      window.removeEventListener('safari-link', receive)
      window.removeEventListener('safari-key', key)
    }
  })
  useEffect(
    () => () => {
      for (const id of ids.current) void go('close', id)
    },
    [],
  )
  const isBookmarked = bookmarks.some((a) => a.url === t.url)
  const mark = () => {
    save(
      isBookmarked ? bookmarks.filter((a) => a.url !== t.url) : [{ name: t.title, url: t.url }, ...bookmarks],
    )
    show('')
    notify(isBookmarked ? 'Bookmark removed' : 'Bookmark added')
  }
  const links = sheet === 'Bookmarks' ? bookmarks : history
  const suggestions = editing && address !== t.url && address.trim()
  return (
    <div className="screen safari">
      <div className="webFrame" ref={ref}>
        {editing || !t.url ? (
          <div className="startPage scroll">
            {suggestions ? (
              <div className="section">
                <button className="webLink" onClick={() => navigate(address)}>
                  <Search />
                  {address}
                </button>
                {[...bookmarks, ...history]
                  .filter((a) => a.url.toLowerCase().includes(address.toLowerCase()))
                  .slice(0, 6)
                  .map((a, i) => (
                    <button className="webLink" key={i} onClick={() => navigate(a.url)}>
                      <Globe />
                      {a.url}
                    </button>
                  ))}
              </div>
            ) : (
              <>
                <h2>Favorites</h2>
                <div className="favorites">
                  {[...bookmarks, ...favorites].slice(0, 12).map((a, i) => (
                    <button key={i} onClick={() => navigate(a.url)}>
                      <span
                        style={{
                          background:
                            (
                              {
                                Apple: '#25272d',
                                Google: 'white',
                                Wikipedia: '#fff',
                                DuckDuckGo: '#eb6134',
                                GitHub: '#272931',
                                Sileo: '#00b4ad',
                                Zebra: '#fff',
                                OpenStreetMap: '#5ebd75',
                              } as Record<string, string>
                            )[a.name] || '#007aff',
                          color: ['Wikipedia', 'Zebra'].includes(a.name)
                            ? '#131416'
                            : a.name === 'Google'
                              ? '#4285f4'
                              : 'white',
                        }}
                      >
                        {a.name === 'Sileo' || a.name === 'Zebra' ? (
                          <Icon id={a.name.toLowerCase()} />
                        ) : a.name === 'Google' ? (
                          <svg width="33" height="33" viewBox="0 0 36 36">
                            <path
                              d="M33 18A15 15 0 0 1 28.6 28.6"
                              stroke="#4285f4"
                              strokeWidth="6"
                              fill="none"
                            />
                            <path
                              d="M28.6 28.6A15 15 0 0 1 4.9 25.3"
                              stroke="#34a853"
                              strokeWidth="6"
                              fill="none"
                            />
                            <path
                              d="M4.9 25.3A15 15 0 0 1 4.9 10.7"
                              stroke="#fbbc05"
                              strokeWidth="6"
                              fill="none"
                            />
                            <path
                              d="M4.9 10.7A15 15 0 0 1 28.6 7.4"
                              stroke="#ea4335"
                              strokeWidth="6"
                              fill="none"
                            />
                            <path fill="#4285f4" d="M18 15h17.7v6H18Z" />
                          </svg>
                        ) : a.name === 'Apple' ? (
                          <svg width="31" viewBox="0 0 32 38" fill="white">
                            <path d="M23 0c.4 5-3.6 9-8 9 0-5 4-8.6 8-9ZM30 13c-7 4-6 12 1 15-3 6-5 10-9 10-3 0-4-2-7-2s-4 2-6 2C5 38 0 28 0 21 0 12 8 7 14 11c3 2 10-6 16 2Z" />
                          </svg>
                        ) : a.name === 'OpenStreetMap' ? (
                          <MapPin size={34} />
                        ) : (
                          a.name[0]
                        )}
                      </span>
                      <small>{a.name === 'OpenStreetMap' ? 'Maps' : a.name}</small>
                    </button>
                  ))}
                </div>
                {history.length > 0 && (
                  <>
                    <h2>Recently Visited</h2>
                    <div className="section">
                      {history.slice(0, 4).map((a) => (
                        <button className="webLink" key={a.url} onClick={() => navigate(a.url)}>
                          <Clock />
                          {a.name}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <h2>Privacy</h2>
                <div className="privacy">
                  <ShieldHalf size={34} />
                  <p>
                    {onPhone
                      ? 'Websites open in Safari. Tap Done to return to iFakeOS.'
                      : 'Websites open in a separate Chromium session. Camera, microphone, and location requests are blocked.'}
                  </p>
                </div>
              </>
            )}
          </div>
        ) : !online || t.error ? (
          <div className="webError">
            <Empty
              icon={<Globe size={45} />}
              title={online ? 'Safari Can’t Open the Page' : 'You’re Offline'}
              body={online ? t.error : 'Enable Wi-Fi in Control Center.'}
            />
            <button onClick={() => navigate(t.url)}>Try Again</button>
          </div>
        ) : onPhone ? (
          <div className="webError">
            <Empty icon={<Globe size={44} />} title={domain(t.url)} body="This site opens in Safari." />
            <button onClick={() => navigate(t.url)}>Open in Safari</button>
          </div>
        ) : null}
      </div>
      <div className="webControls">
        <div className="address">
          <form
            className="urlForm"
            onSubmit={(e) => {
              e.preventDefault()
              navigate(address)
            }}
          >
            {editing ? (
              <Search size={17} />
            ) : (
              <button
                type="button"
                aria-label="Downloads"
                onClick={() => (onPhone ? window.device.window('menu') : show('Downloads'))}
              >
                <Download size={19} />
              </button>
            )}
            {editing ? (
              <input
                ref={input}
                value={address}
                placeholder="Search or enter website name"
                onChange={(e) => enter(e.target.value)}
                spellCheck={false}
                autoFocus
              />
            ) : (
              <button type="button" className="urlText" onClick={focus}>
                {t.url ? t.url.startsWith('https:') ? <LockKeyhole size={12} /> : null : <Search size={16} />}
                <span>{domain(t.url) || 'Search or enter website name'}</span>
              </button>
            )}
            {editing ? (
              <button
                type="button"
                onClick={() => {
                  enter('')
                  input.current?.focus()
                }}
              >
                <X size={17} />
              </button>
            ) : t.url ? (
              <button
                type="button"
                aria-label={t.loading ? 'Stop' : 'Reload'}
                onClick={() => (t.loading ? go('stop', t.id) : navigate(t.url))}
              >
                {t.loading ? <X size={18} /> : <RefreshCw size={18} />}
              </button>
            ) : (
              <span style={{ width: 19 }} />
            )}
            {t.loading && online && !editing && <i />}
          </form>
          {editing && <button onClick={finish}>Cancel</button>}
        </div>
        <nav>
          <button
            aria-label="Back"
            disabled={!t.url}
            onClick={() => {
              finish()
              if (t.back) void go('back', t.id)
              else {
                void go('close', t.id)
                update(t.id, { url: '', error: '', loading: false, title: 'Start Page', forward: false })
              }
            }}
          >
            <ChevronLeft />
          </button>
          <button aria-label="Forward" disabled={!t.forward} onClick={() => go('forward', t.id)}>
            <ChevronRight />
          </button>
          <button aria-label="Share" disabled={!t.url} onClick={() => show('Share')}>
            <Share size={23} />
          </button>
          <button aria-label="Bookmarks" onClick={() => show('Bookmarks')}>
            <BookOpen size={24} />
          </button>
          <button aria-label="Tabs" onClick={() => show('Tabs')}>
            <span className="tabsGlyph">{tabs.length}</span>
          </button>
        </nav>
      </div>
      {sheet && (
        <div className="shade" onClick={finish}>
          <div className="sheet safariSheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheetBar">
              <button onClick={() => newTab()} aria-label="New Tab">
                <Plus />
              </button>
              <b>{sheet === 'Tabs' ? tabs.length + ' ' + (tabs.length === 1 ? 'Tab' : 'Tabs') : sheet}</b>
              <button onClick={finish}>Done</button>
            </div>
            {sheet === 'Tabs' ? (
              <div className="tabsView">
                {tabs.map((tab) => (
                  <div key={tab.id} className={tab.id === t.id ? 'currentTab' : ''}>
                    <button
                      onClick={() => {
                        choose(tab.id)
                        finish()
                      }}
                    >
                      <Compass color="var(--blue)" size={39} />
                      <strong>{domain(tab.url) || 'Start Page'}</strong>
                      <small>{tab.title}</small>
                    </button>
                    <button onClick={() => close(tab.id)} aria-label="Close Tab">
                      <X size={17} />
                    </button>
                  </div>
                ))}
              </div>
            ) : sheet === 'Share' ? (
              <>
                <p className="foot">{domain(t.url)}</p>
                <div className="section">
                  <button
                    className="webLink"
                    onClick={() => {
                      void navigator.clipboard.writeText(t.url)
                      finish()
                      notify('Link copied')
                    }}
                  >
                    <Copy />
                    Copy Link
                  </button>
                  <button className="webLink" onClick={mark}>
                    <BookOpen />
                    {isBookmarked ? 'Remove Bookmark' : 'Add Bookmark'}
                  </button>
                  <button
                    className="webLink"
                    onClick={() => {
                      addShortcut({ name: domain(t.url).split('.')[0], url: t.url })
                      finish()
                    }}
                  >
                    <SquarePlus />
                    Add to Home Screen
                  </button>
                </div>
              </>
            ) : sheet === 'Downloads' ? (
              downloads.length ? (
                <div className="section">
                  {downloads.map((d, i) => (
                    <button
                      key={i}
                      className="webLink"
                      data-package-download={d.token ?? undefined}
                      disabled={!d.token}
                      onClick={() => {
                        finish()
                        importDownload(d.token!)
                      }}
                    >
                      <Download />
                      {d.name}
                      {d.token ? ' · Install' : ' · Saved'}
                    </button>
                  ))}
                </div>
              ) : (
                <Empty
                  icon={<Download size={44} />}
                  title="No Downloads"
                  body="Files downloaded in this session will appear here."
                />
              )
            ) : (
              <>
                <div className="segments">
                  {['Bookmarks', 'History'].map((v) => (
                    <button key={v} className={v === sheet ? 'chosen' : ''} onClick={() => show(v)}>
                      {v}
                    </button>
                  ))}
                </div>
                {links.length ? (
                  <div className="section">
                    {links.map((a) => (
                      <div key={a.url} className="webSaved">
                        <button className="webLink" onClick={() => navigate(a.url)}>
                          <Globe />
                          {a.name}
                        </button>
                        <button
                          aria-label="Delete"
                          onClick={() => {
                            ;(sheet === 'History' ? record : save)(links.filter((l) => l.url !== a.url))
                          }}
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Empty icon={<BookOpen />} title={'No ' + sheet} />
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
export function Maps({ active, online }: AppProps & { online: boolean }) {
  const [q, change] = useState('')
  const [url, set] = useState('https://www.openstreetmap.org/#map=14/37.333/-122.012')
  const [error, report] = useState(false)
  const ref = useBrowserBounds('maps', active && online && !error)
  useEffect(
    () =>
      window.device.subscribe((e) => {
        if (e.type === 'browser' && e.id === 'maps' && e.error !== undefined) report(!!e.error)
      }),
    [],
  )
  useEffect(() => {
    if (online && (!onPhone || active)) {
      report(false)
      void go('load', 'maps', url)
    }
  }, [url, online])
  return (
    <div className="screen safari">
      <div className="webFrame" ref={ref}>
        {onPhone && online && !error && (
          <div className="webError">
            <Empty icon={<MapPin size={44} />} title="OpenStreetMap" />
            <button onClick={() => void go('load', 'maps', url)}>View Map</button>
          </div>
        )}
        {(!online || error) && (
          <Empty icon={<MapPin />} title="Map Unavailable" body="Check your connection." />
        )}
      </div>
      <form
        className="mapSearch"
        onSubmit={(e) => {
          e.preventDefault()
          if (q.trim()) set('https://www.openstreetmap.org/search?query=' + encodeURIComponent(q))
        }}
      >
        <Search size={21} />
        <input placeholder="Search Maps" value={q} onChange={(e) => change(e.target.value)} />
        <button aria-label="Go">
          <Navigation size={21} />
        </button>
      </form>
      <small className="mapCredit">© OpenStreetMap contributors</small>
    </div>
  )
}
