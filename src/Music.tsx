import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  Ellipsis,
  FastForward,
  Heart,
  LibraryBig,
  ListMusic,
  Music2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Rewind,
  Search,
  Shuffle,
  Trash2,
  Volume1,
  Volume2,
  X,
} from 'lucide-react'
import { Filter, useSaved } from './common'
import './music.css'

type Song = {
  id: string
  title: string
  artist: string
  album: string
  created: number
  audio: Blob
  cover?: Blob
}
type Playlist = { name: string; ids: string[] }

function library<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open('ifakeos-music', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('songs', { keyPath: 'id' })
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('songs', mode)
      const operation = run(tx.objectStore('songs'))
      tx.oncomplete = () => {
        db.close()
        resolve(operation.result)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error)
      }
    }
  })
}

// Read only common ID3v2.3 / v2.4 text and album art frames. Other formats
// fall back to their filenames and generated artwork.
function songInfo(file: File, data: ArrayBuffer) {
  const name = file.name.replace(/\.[^.]+$/, '')
  const split = name.indexOf(' - ')
  const item: Song = {
    id: crypto.randomUUID(),
    created: Date.now(),
    title: split > 0 ? name.slice(split + 3) : name,
    artist: split > 0 ? name.slice(0, split) : 'Unknown Artist',
    album: '',
    audio: new Blob([data], { type: file.type }),
  }
  const raw = new Uint8Array(data, 0, Math.min(data.byteLength, 4 * 1024 * 1024))
  const ascii = (a: number, b: number) => new TextDecoder('latin1').decode(raw.subarray(a, b))
  const syncSize = (i: number) => raw[i] * 2097152 + raw[i + 1] * 16384 + raw[i + 2] * 128 + raw[i + 3]
  if (ascii(0, 3) !== 'ID3' || ![3, 4].includes(raw[3]) || raw[5] & 192) return item
  const end = Math.min(raw.length, 10 + syncSize(6))
  for (let pos = 10, n = 0; pos + 10 <= end && n < 250; n++) {
    const tag = ascii(pos, pos + 4)
    const size = raw[3] === 4 ? syncSize(pos + 4) : new DataView(data).getUint32(pos + 4)
    if (!size || pos + 10 + size > end) break
    const frame = raw.subarray(pos + 10, pos + 10 + size)
    pos += size + 10
    if (['TIT2', 'TPE1', 'TALB'].includes(tag) && frame[0] <= 3 && size < 4096) {
      let format = ['latin1', 'utf-16le', 'utf-16be', 'utf-8'][frame[0]]
      if (frame[0] === 1 && frame[1] === 254) format = 'utf-16be'
      const text = new TextDecoder(format).decode(frame.subarray(1)).split('\0')[0].trim().slice(0, 160)
      if (text) item[tag === 'TIT2' ? 'title' : tag === 'TPE1' ? 'artist' : 'album'] = text
    }
    if (tag === 'APIC' && !item.cover) {
      const boundary = frame.indexOf(0, 1)
      if (boundary < 0 || boundary > 24) continue
      const type = new TextDecoder().decode(frame.subarray(1, boundary)).toLowerCase()
      const step = [1, 2].includes(frame[0]) ? 2 : 1
      let i = boundary + 2
      while (i < frame.length && (frame[i] || (step === 2 && frame[i + 1]))) i += step
      i += step
      if (
        (type === 'image/jpeg' && frame[i] === 255 && frame[i + 1] === 216) ||
        (type === 'image/png' && frame[i] === 137 && frame[i + 1] === 80)
      ) {
        item.cover = new Blob([frame.slice(i)], { type })
      }
    }
  }
  return item
}

export function useMusic(volume: number, setVolume?: (next: number) => void) {
  const [audio] = useState(() => new Audio())
  const [songs, setSongs] = useState<Song[]>([])
  const [id, select] = useSaved('music-track', '')
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(true)
  const [message, report] = useState('')
  const [lists, setLists] = useSaved<Playlist[]>('music-playlists', [])
  const [favorites, setFavorites] = useSaved<string[]>('music-likes', [])
  const [queue, setQueue] = useState<string[]>([])
  const [repeat, cycle] = useState(0)
  const resume = useRef(false)
  const song = songs.find((s) => s.id === id) || songs[0]
  const activeQueue = queue.length
    ? queue.filter((key) => songs.some((s) => s.id === key))
    : songs.map((s) => s.id)
  useEffect(() => {
    let active = true
    library('readonly', (db) => db.getAll())
      .then((items) => {
        if (active) setSongs(items.sort((a, b) => b.created - a.created))
      })
      .catch(() => report('Couldn’t load the music library.'))
      .finally(() => setLoading(false))
    return () => {
      active = false
    }
  }, [])
  useEffect(() => {
    audio.volume = Math.min(1, Math.max(0, volume))
  }, [volume, audio])
  function play() {
    audio.play().catch((error) => {
      if (error.name !== 'AbortError') report('This audio file can’t be played.')
    })
  }
  useEffect(() => {
    if (!song) return
    const url = URL.createObjectURL(song.audio)
    audio.src = url
    audio.onplay = () => setPlaying(true)
    audio.onpause = () => setPlaying(false)
    audio.onerror = () => {
      setPlaying(false)
      report('This audio file can’t be played.')
    }
    if (resume.current) play()
    resume.current = false
    return () => {
      audio.onplay = audio.onpause = audio.onerror = null
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(url)
      setPlaying(false)
    }
  }, [audio, song])
  function start(key: string, ids?: string[]) {
    if (ids) setQueue(ids)
    select(key)
    if (key === song?.id) {
      audio.currentTime = 0
      play()
    } else resume.current = true
  }
  function skip(by: number, auto = false) {
    if (!song || !activeQueue.length) return
    const index = activeQueue.indexOf(song.id)
    if (auto && repeat === 2) return start(song.id)
    if (auto && index === activeQueue.length - 1 && repeat === 0) {
      audio.currentTime = 0
      setPlaying(false)
      return
    }
    start(activeQueue[(index + by + activeQueue.length) % activeQueue.length])
  }
  useEffect(() => {
    audio.onended = () => skip(1, true)
    return () => {
      audio.onended = null
    }
  })
  async function add(files: File[]) {
    if (!files.length || loading) return
    setLoading(true)
    let added = 0
    try {
      for (const file of files) {
        if (
          !file.size ||
          file.size > 256 * 1024 * 1024 ||
          !/\.(mp3|m4a|aac|wav|flac|ogg|opus|webm)$/i.test(file.name)
        )
          continue
        const item = songInfo(file, await file.arrayBuffer())
        await library('readwrite', (db) => db.put(item))
        setSongs((prev) => [item, ...prev])
        added++
      }
      report(
        added === files.length
          ? added === 1
            ? 'Song added'
            : added + ' songs added'
          : added + ' of ' + files.length + ' added. Select audio files under 256 MB.',
      )
    } catch {
      report('Couldn’t save music. Check available storage.')
    } finally {
      setLoading(false)
    }
  }
  async function remove(key: string) {
    try {
      await library('readwrite', (db) => db.delete(key))
      setSongs((prev) => prev.filter((item) => item.id !== key))
      setLists((prev) => prev.map((list) => ({ ...list, ids: list.ids.filter((id) => id !== key) })))
      setFavorites((prev) => prev.filter((id) => id !== key))
      setQueue((prev) => prev.filter((id) => id !== key))
      if (song?.id === key) {
        select('')
        setQueue([])
      }
    } catch {
      report('Couldn’t delete this song.')
    }
  }
  function favorite(key: string) {
    setFavorites((prev) => (prev.includes(key) ? prev.filter((id) => id !== key) : [key, ...prev]))
  }
  function shuffle(keys: string[]) {
    const ids = [...keys]
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[ids[i], ids[j]] = [ids[j], ids[i]]
    }
    if (ids.length) start(ids[0], ids)
  }
  return {
    track: song?.title || '',
    song,
    playing,
    audio,
    volume,
    setVolume,
    repeat,
    cycle,
    toggle: () => {
      if (song) {
        select(song.id)
        if (audio.paused) play()
        else audio.pause()
      }
    },
    next: () => skip(1),
    previous: () => {
      if (audio.currentTime > 3) audio.currentTime = 0
      else skip(-1)
    },
    songs,
    add,
    remove,
    loading,
    message,
    report,
    start,
    lists,
    setLists,
    favorites,
    favorite,
    shuffle,
    activeQueue,
  }
}

type Player = ReturnType<typeof useMusic>
const theme = [
  ['#ff7367', '#ac1049', '#370d46'],
  ['#58cbf4', '#2652bb', '#201855'],
  ['#ffaa36', '#e73f61', '#701644'],
  ['#cc9bf8', '#854aca', '#372160'],
  ['#51d6c3', '#008779', '#163758'],
]
const colors = (song: Song) => theme[song.title.charCodeAt(0) % theme.length || 0]
const stamp = (seconds: number) =>
  Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
function Artwork({ song }: { song: Song }) {
  const [src, set] = useState('')
  useEffect(() => {
    if (!song.cover) {
      set('')
      return
    }
    const url = URL.createObjectURL(song.cover)
    set(url)
    return () => URL.revokeObjectURL(url)
  }, [song])
  const [a, b, c] = colors(song)
  return (
    <span className="mu-art" style={{ background: 'linear-gradient(148deg,' + [a, b, c].join(',') + ')' }}>
      <Music2 fill="currentColor" size="53%" strokeWidth={1} />
      {src && <img alt="" src={src} onError={() => set('')} />}
    </span>
  )
}
function TogglePlay({ player: p, size }: { player: Player; size: number }) {
  const Icon = p.playing ? Pause : Play
  return (
    <button onClick={p.toggle} aria-label={p.playing ? 'Pause' : 'Play'}>
      <Icon size={size} fill="currentColor" strokeWidth={1} />
    </button>
  )
}
function NowPlaying({ player: p, close }: { player: Player; close: () => void }) {
  const [queue, showQueue] = useState(false)
  const [, refresh] = useState(0)
  const song = p.song
  useEffect(() => {
    const update = () => refresh((n) => n + 1)
    p.audio.addEventListener('timeupdate', update)
    p.audio.addEventListener('durationchange', update)
    return () => {
      p.audio.removeEventListener('timeupdate', update)
      p.audio.removeEventListener('durationchange', update)
    }
  }, [p.audio])
  const elapsed = p.audio.currentTime
  const total = Number.isFinite(p.audio.duration) ? p.audio.duration : 0
  const liked = p.favorites.includes(song.id)
  const [a, b, c] = colors(song)
  return (
    <section
      className="mu-now"
      style={{ background: 'radial-gradient(circle at 20% 15%,' + a + ',' + b + ' 40%,' + c + ' 100%)' }}
    >
      <button aria-label="Close player" className="mu-dismiss" onClick={close}>
        <ChevronDown size={32} />
      </button>
      <div className="mu-stage">
        {queue ? (
          <div className="mu-queue scroll">
            <h2>Playing Next</h2>
            {p.activeQueue.map((key) => {
              const entry = p.songs.find((s) => s.id === key)
              return (
                entry && (
                  <button key={key} onClick={() => p.start(key)}>
                    <Artwork song={entry} />
                    <span>{entry.title}</span>
                    {song.id === key && <Music2 size={17} />}
                  </button>
                )
              )
            })}
          </div>
        ) : (
          <div className={p.playing ? 'mu-sleeve spinning' : 'mu-sleeve'}>
            <Artwork song={song} />
          </div>
        )}
      </div>
      <div className="mu-titles">
        <div>
          <b>{song.title}</b>
          <span>{song.artist}</span>
        </div>
        <button aria-label="Favorite" aria-pressed={liked} onClick={() => p.favorite(song.id)}>
          <Heart size={26} fill={liked ? 'currentColor' : 'none'} />
        </button>
      </div>
      <input
        aria-label="Seek"
        type="range"
        min={0}
        max={total || 1}
        step={0.1}
        disabled={!total}
        value={elapsed}
        style={{ backgroundSize: (100 * elapsed) / (total || 1) + '% 5px' }}
        onChange={(e) => {
          p.audio.currentTime = e.currentTarget.valueAsNumber
        }}
      />
      <div className="mu-time">
        <span>{stamp(elapsed)}</span>
        <span>−{stamp(Math.max(0, total - elapsed))}</span>
      </div>
      <div className="mu-transport">
        <button aria-label="Previous song" onClick={p.previous}>
          <Rewind size={37} fill="currentColor" strokeWidth={1} />
        </button>
        <TogglePlay player={p} size={52} />
        <button aria-label="Next song" onClick={p.next}>
          <FastForward size={37} fill="currentColor" strokeWidth={1} />
        </button>
      </div>
      {p.setVolume && (
        <div className="mu-volume">
          <Volume1 size={20} />
          <input
            type="range"
            aria-label="Volume"
            min={0}
            max={1}
            step={0.01}
            value={p.volume}
            style={{ backgroundSize: p.volume * 100 + '% 5px' }}
            onChange={(e) => p.setVolume?.(e.currentTarget.valueAsNumber)}
          />
          <Volume2 size={20} />
        </div>
      )}
      <div className="mu-extras">
        <button aria-label="Shuffle queue" onClick={() => p.shuffle(p.activeQueue)}>
          <Shuffle />
        </button>
        <button aria-label="Show queue" aria-pressed={queue} onClick={() => showQueue(!queue)}>
          <ListMusic />
        </button>
        <button aria-label="Repeat" aria-pressed={!!p.repeat} onClick={() => p.cycle((p.repeat + 1) % 3)}>
          {p.repeat === 2 ? <Repeat1 /> : <Repeat />}
        </button>
      </div>
    </section>
  )
}

export function Music({ player: p, notify }: { player: Player; notify: (s: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [tab, choose] = useState('Library')
  const [query, search] = useState('')
  const [full, expand] = useState(false)
  const [actions, edit] = useState<Song>()
  const [confirm, ask] = useState(false)
  const [naming, create] = useState(false)
  const [title, name] = useState('')
  const [playlist, select] = useState('')
  useEffect(() => {
    if (p.message) {
      notify(p.message)
      p.report('')
    }
  }, [p.message, notify, p.report])
  const list =
    playlist === 'Favorites' ? { name: playlist, ids: p.favorites } : p.lists.find((l) => l.name === playlist)
  const rows = list
    ? list.ids.map((id) => p.songs.find((s) => s.id === id)).filter((s): s is Song => !!s)
    : p.songs.filter((song) =>
        [song.title, song.album, song.artist].join(' ').toLowerCase().includes(query.toLowerCase()),
      )
  const keys = rows.map((s) => s.id)
  function changePage(page: string) {
    choose(page)
    search('')
    select('')
  }
  function close() {
    edit(undefined)
    ask(false)
    create(false)
    name('')
  }
  function newPlaylist() {
    if (!title.trim() || title.trim() === 'Favorites' || p.lists.some((l) => l.name === title.trim())) return
    p.setLists([...p.lists, { name: title.trim(), ids: actions ? [actions.id] : [] }])
    if (!actions) select(title.trim())
    close()
  }
  const labels = ['Library', 'Playlists', 'Search']
  const upload = () => input.current?.click()
  return (
    <div className="mu-app screen">
      <input
        type="file"
        hidden
        multiple
        ref={input}
        accept="audio/*,.m4a,.flac,.opus"
        onChange={(e) => {
          const files = Array.from(e.currentTarget.files ?? [])
          e.currentTarget.value = ''
          if (files.length) {
            changePage('Library')
            void p.add(files)
          }
        }}
      />
      <div className="mu-page scroll" key={tab + playlist}>
        <div className="mu-bar">
          {playlist && (
            <button onClick={() => select('')}>
              <ChevronLeft />
              Playlists
            </button>
          )}
          <button aria-label="Add music" onClick={upload} disabled={p.loading}>
            <CirclePlus size={27} />
          </button>
        </div>
        <h1>{playlist || tab}</h1>
        {tab === 'Search' && <Filter value={query} set={search} focus placeholder="Artists, Songs, Albums" />}
        {tab === 'Playlists' && !list ? (
          <div className="mu-playlists">
            <button onClick={() => create(true)}>
              <i>
                <Plus />
              </i>
              <span>New Playlist…</span>
            </button>
            {[{ name: 'Favorites', ids: p.favorites }, ...p.lists].map((l) => (
              <button key={l.name} onClick={() => select(l.name)}>
                <i>{l.name === 'Favorites' ? <Heart fill="currentColor" /> : <ListMusic />}</i>
                <span>
                  {l.name}
                  <small>
                    {l.ids.length} {l.ids.length === 1 ? 'song' : 'songs'}
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
            ))}
          </div>
        ) : rows.length ? (
          <div>
            <div className="mu-playall">
              <button onClick={() => p.start(keys[0], keys)}>
                <Play fill="currentColor" />
                Play
              </button>
              <button onClick={() => p.shuffle(keys)}>
                <Shuffle />
                Shuffle
              </button>
            </div>
            {tab === 'Library' && <h2>Recently Added</h2>}
            {rows.map((song) => (
              <div key={song.id} className="mu-row">
                <button onClick={() => p.start(song.id, keys)}>
                  <Artwork song={song} />
                  <div>
                    <span className={p.playing && p.song?.id === song.id ? 'mu-on' : ''}>{song.title}</span>
                    <small>
                      {song.artist}
                      {song.album ? ' — ' + song.album : ''}
                    </small>
                  </div>
                </button>
                <button aria-label={'Options for ' + song.title} onClick={() => edit(song)}>
                  <Ellipsis size={21} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="mu-empty">
            <div className="mu-stack">
              <i />
              <i />
              <span>
                <Music2 size={68} fill="currentColor" />
              </span>
            </div>
            <h2>
              {p.loading ? 'Loading music…' : query ? 'No Results' : list ? 'No Songs' : 'Add Your Music'}
            </h2>
            <p>
              {query
                ? 'Try another song or artist.'
                : list
                  ? 'Use the ••• menu next to a song to add it here.'
                  : 'Choose audio files from your PC to listen offline.'}
            </p>
            {!query && (
              <button onClick={list ? () => changePage('Library') : upload} disabled={p.loading}>
                {list ? 'Go to Library' : 'Add Music'}
              </button>
            )}
          </div>
        )}
        {list && list.name !== 'Favorites' && (
          <button className="mu-delete" onClick={() => ask(true)}>
            Delete Playlist
          </button>
        )}
      </div>
      {p.song && (
        <div className="mu-mini">
          <button onClick={() => expand(true)}>
            <Artwork song={p.song} />
            <span>{p.song.title}</span>
          </button>
          <TogglePlay player={p} size={24} />
          <button aria-label="Next song" onClick={p.next}>
            <FastForward size={25} fill="currentColor" strokeWidth={1} />
          </button>
        </div>
      )}
      <nav>
        {[LibraryBig, ListMusic, Search].map((Icon, i) => (
          <button key={i} aria-pressed={tab === labels[i]} onClick={() => changePage(labels[i])}>
            <Icon size={24} />
            {labels[i]}
          </button>
        ))}
      </nav>
      {full && p.song && <NowPlaying player={p} close={() => expand(false)} />}
      {(actions || naming || confirm) && (
        <div className="mu-shade" onClick={close}>
          <section className="scroll" onClick={(e) => e.stopPropagation()}>
            <div className="mu-bar">
              <strong>{naming ? 'New Playlist' : actions?.title || playlist}</strong>
              <button aria-label="Close" onClick={close}>
                <X size={20} />
              </button>
            </div>
            {naming ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  newPlaylist()
                }}
              >
                <input
                  autoFocus
                  value={title}
                  maxLength={64}
                  onChange={(e) => name(e.target.value)}
                  placeholder="Playlist name"
                />
                <button
                  disabled={
                    !title.trim() ||
                    title.trim() === 'Favorites' ||
                    p.lists.some((l) => l.name === title.trim())
                  }
                >
                  Create Playlist
                </button>
              </form>
            ) : confirm ? (
              <button
                className="mu-delete"
                onClick={() => {
                  if (actions) void p.remove(actions.id)
                  else {
                    p.setLists(p.lists.filter((l) => l.name !== playlist))
                    select('')
                  }
                  close()
                }}
              >
                <Trash2 /> {actions ? 'Delete Song from Library' : 'Confirm Delete Playlist'}
              </button>
            ) : (
              actions && (
                <>
                  <button
                    onClick={() => {
                      p.favorite(actions.id)
                      close()
                    }}
                  >
                    <Heart fill={p.favorites.includes(actions.id) ? 'currentColor' : 'none'} />
                    {p.favorites.includes(actions.id) ? 'Remove from Favorites' : 'Add to Favorites'}
                  </button>
                  <button onClick={() => create(true)}>
                    <Plus />
                    New Playlist…
                  </button>
                  {p.lists.length > 0 && <h3>Playlists</h3>}
                  {p.lists.map((l) => (
                    <button
                      key={l.name}
                      onClick={() => {
                        p.setLists(
                          p.lists.map((entry) =>
                            entry !== l
                              ? entry
                              : {
                                  ...l,
                                  ids: l.ids.includes(actions.id)
                                    ? l.ids.filter((k) => k !== actions.id)
                                    : [...l.ids, actions.id],
                                },
                          ),
                        )
                      }}
                    >
                      <ListMusic />
                      <span>{l.name}</span>
                      {l.ids.includes(actions.id) && <Check />}
                    </button>
                  ))}
                  <button className="mu-delete" onClick={() => ask(true)}>
                    <Trash2 />
                    Delete from Library…
                  </button>
                </>
              )
            )}
          </section>
        </div>
      )}
    </div>
  )
}
