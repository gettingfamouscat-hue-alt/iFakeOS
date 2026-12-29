import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Aperture,
  Camera,
  ChevronLeft,
  Grid3X3,
  Heart,
  ImagePlus,
  Images,
  Info,
  Plus,
  Search,
  SwitchCamera,
  Timer,
  Trash2,
  Wallpaper,
  X,
} from 'lucide-react'
import { Icon } from './Icon'
import type { AppProps } from './common'
import './gallery.css'

type GalleryProps = AppProps & {
  setWallpaper: (url: string) => void
}
type Photo = {
  id: number
  name: string
  taken: number
  thumbnail: string
  width: number
  height: number
  favorite: boolean
  original: Blob
}
type Tab = 'Library' | 'Favorites' | 'Search'
type Panel = 'delete' | 'details' | 'wallpaper'

const changed = 'ifakeos-photos'
const refreshLibrary = () => window.dispatchEvent(new Event(changed))
const libraryError = 'Couldn’t access the local photo library.'
const photoDate = (ms: number) =>
  new Date(ms).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
const photoTime = (ms: number) =>
  new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

// Blobs stay in IndexedDB. Only the current image gets a full-size object URL.
function library<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const db = indexedDB.open('ifakeos-photos', 1)
    db.onupgradeneeded = () => db.result.createObjectStore('photos', { keyPath: 'id', autoIncrement: true })
    db.onerror = () => reject(db.error)
    db.onsuccess = () => {
      const tx = db.result.transaction('photos', mode)
      db.result.close()
      tx.onabort = () => reject(tx.error)
      try {
        const req = action(tx.objectStore('photos'))
        tx.oncomplete = () => resolve(req.result)
      } catch (error) {
        reject(error)
      }
    }
  })
}
async function latestThumbnail(): Promise<string | undefined> {
  const cursor = await library('readonly', (store) => store.openCursor(undefined, 'prev'))
  return cursor?.value.thumbnail
}

// Thumbnail, portrait wallpaper and camera captures all use the same centered crop.
function crop(
  source: ImageBitmap | HTMLVideoElement,
  width: number,
  height: number,
  zoom = 1,
  mirror = false,
) {
  const w = source instanceof HTMLVideoElement ? source.videoWidth : source.width
  const h = source instanceof HTMLVideoElement ? source.videoHeight : source.height
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })!
  ctx.imageSmoothingQuality = 'high'
  const scale = Math.max(width / w, height / h) * zoom
  if (mirror) {
    ctx.translate(width, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(source, (width - w * scale) / 2, (height - h * scale) / 2, w * scale, h * scale)
  return canvas
}

async function savePhoto(original: Blob, name: string, taken: number) {
  if (!/^image\/(jpeg|png|webp|gif|avif|bmp)$/.test(original.type) || original.size > 50 * 1024 * 1024) {
    throw new Error('Choose a supported image under 50 MB.')
  }
  const image = await createImageBitmap(original)
  try {
    const { width, height } = image
    const thumbnail = crop(image, 320, 320).toDataURL('image/jpeg', 0.83)
    await library('readwrite', (store) =>
      store.add({ name, taken, original, thumbnail, width, height, favorite: false }),
    )
  } finally {
    image.close()
  }
}

async function wallpaperURL(photo: Photo) {
  const image = await createImageBitmap(photo.original)
  try {
    const canvas = crop(image, 786, 1704)
    for (const quality of [0.91, 0.81, 0.68, 0.52, 0.36]) {
      const url = canvas.toDataURL('image/jpeg', quality)
      if (url.length < 975_000) return url
    }
    return crop(image, 393, 852).toDataURL('image/jpeg', 0.76)
  } finally {
    image.close()
  }
}

export function Gallery(props: GalleryProps) {
  return props.id === 'camera' ? <CameraApp {...props} /> : <PhotosApp {...props} />
}

function PhotosApp({ active, open, notify, setWallpaper }: GalleryProps) {
  const [photos, setPhotos] = useState<Photo[]>([])
  const [tab, setTab] = useState<Tab>('Library')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<number>()
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const input = useRef<HTMLInputElement>(null)
  const query = search.toLowerCase().trim()
  const visible = photos.filter((p) =>
    tab === 'Favorites'
      ? p.favorite
      : tab !== 'Search' || [p.name, photoDate(p.taken)].join(' ').toLowerCase().includes(query),
  )
  const current = photos.find((p) => p.id === selected)
  const tabIcons = { Library: Images, Favorites: Heart, Search }
  const notifications = useRef(notify)
  notifications.current = notify

  useEffect(() => {
    if (!active) return
    let live = true
    const load = async () => {
      try {
        const all: Photo[] = await library('readonly', (store) => store.getAll())
        if (live) setPhotos(all.reverse())
      } catch {
        if (live) notifications.current(libraryError)
      } finally {
        if (live) setLoading(false)
      }
    }
    void load()
    window.addEventListener(changed, load)
    return () => {
      live = false
      window.removeEventListener(changed, load)
    }
  }, [active])

  async function importImages(files: File[]) {
    if (!files.length || busy) return
    setBusy(true)
    let saved = 0
    for (const file of files) {
      try {
        await savePhoto(file, file.name, file.lastModified || Date.now())
        saved++
      } catch {
        /* A malformed image should not prevent importing the rest. */
      }
    }
    setBusy(false)
    if (saved) {
      setTab('Library')
      refreshLibrary()
    }
    notify(
      saved === files.length
        ? `Imported ${saved} photo${saved === 1 ? '' : 's'}`
        : saved
          ? `Imported ${saved} of ${files.length} photos.`
          : 'Couldn’t import. Choose JPEG, PNG, WebP, GIF, BMP or AVIF files under 50 MB.',
    )
  }
  const choose = () => input.current?.click()
  const emptyTitle =
    tab === 'Favorites' ? 'No Favorites' : tab === 'Search' && photos.length ? 'No Results' : 'No Photos'

  return (
    <div className="ig-photos">
      <input
        hidden
        ref={input}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp"
        onChange={(e) => {
          void importImages(Array.from(e.target.files || []))
          e.target.value = ''
        }}
      />
      <header className="ig-heading">
        <h1>{tab}</h1>
        <button aria-label="Open Camera" onClick={() => open('camera')}>
          <Camera size={24} />
        </button>
        <button aria-label="Import photos" onClick={choose} disabled={busy}>
          <Plus size={27} />
        </button>
      </header>
      {tab === 'Search' && (
        <div className="ig-search">
          <Search size={18} />
          <input
            aria-label="Search photos"
            placeholder="File name or date"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button aria-label="Clear" onClick={() => setSearch('')}>
              <X size={17} />
            </button>
          )}
        </div>
      )}
      {visible.length ? (
        <div className="ig-scroll" key={tab}>
          <div className="ig-grid">
            {visible.map((p) => (
              <button key={p.id} aria-label={p.name} onClick={() => setSelected(p.id)}>
                <img src={p.thumbnail} alt="" loading="lazy" />
                {p.favorite && <Heart size={15} fill="white" color="white" />}
              </button>
            ))}
          </div>
          <div className="ig-count">
            {busy ? 'Importing…' : `${visible.length} Photo${visible.length === 1 ? '' : 's'}`}
          </div>
        </div>
      ) : (
        <div className="ig-empty">
          {tab === 'Favorites' ? <Heart size={58} /> : <Icon id="photos" size={89} />}
          <h2>{busy ? 'Importing…' : loading ? 'Loading…' : emptyTitle}</h2>
          {tab === 'Favorites' ? (
            <p>Tap the heart on a photo to see it here.</p>
          ) : tab === 'Search' && photos.length ? (
            <p>Try a different file name or date.</p>
          ) : (
            <>
              <p>Take a photo or import pictures from your computer.</p>
              <button className="ig-action" onClick={choose} disabled={busy}>
                <ImagePlus size={19} />
                Import Photos
              </button>
            </>
          )}
        </div>
      )}
      <nav>
        {(Object.keys(tabIcons) as Tab[]).map((key) => {
          const Glyph = tabIcons[key]
          return (
            <button key={key} aria-pressed={key === tab} onClick={() => setTab(key)}>
              <Glyph
                size={25}
                strokeWidth={key === tab ? 2.5 : 1.9}
                fill={key === 'Favorites' && key === tab ? 'currentColor' : 'none'}
              />
              {key}
            </button>
          )
        })}
      </nav>
      {current && (
        <PhotoViewer
          key={current.id}
          photo={current}
          list={visible}
          select={setSelected}
          notify={notify}
          setWallpaper={setWallpaper}
        />
      )}
    </div>
  )
}

type ViewerProps = Pick<GalleryProps, 'notify' | 'setWallpaper'> & {
  photo: Photo
  list: Photo[]
  select: (id?: number) => void
}
function PhotoViewer({ photo, list, select, setWallpaper, notify }: ViewerProps) {
  const [url, setURL] = useState('')
  const [panel, setPanel] = useState<Panel>()
  const start = useRef(0)
  const thumb = useRef<HTMLButtonElement>(null)
  const index = list.findIndex((p) => p.id === photo.id)
  useEffect(() => {
    const url = URL.createObjectURL(photo.original)
    setURL(url)
    thumb.current?.scrollIntoView({ block: 'nearest', inline: 'center' })
    return () => URL.revokeObjectURL(url)
  }, [photo.id])
  async function remove() {
    try {
      await library('readwrite', (store) => store.delete(photo.id))
      refreshLibrary()
      select(list[index + 1]?.id ?? list[index - 1]?.id)
    } catch {
      notify(libraryError)
    }
  }
  async function favorite() {
    try {
      await library('readwrite', (store) => store.put({ ...photo, favorite: !photo.favorite }))
      refreshLibrary()
    } catch {
      notify(libraryError)
    }
  }
  async function apply() {
    try {
      setWallpaper(await wallpaperURL(photo))
      setPanel(undefined)
      notify('Wallpaper set')
    } catch {
      notify('Couldn’t set this wallpaper.')
    }
  }
  return (
    <section className="ig-viewer">
      <header>
        <button aria-label="Back to photos" onClick={() => select()}>
          <ChevronLeft size={31} />
        </button>
        <div>
          {photoDate(photo.taken)}
          <small>{photoTime(photo.taken)}</small>
        </div>
      </header>
      <div
        className="ig-preview"
        onPointerDown={(e) => {
          start.current = e.clientX
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerUp={(e) => {
          const dx = e.clientX - start.current
          const next = list[index + (dx < 0 ? 1 : -1)]
          if (Math.abs(dx) > 35 && next) select(next.id)
        }}
      >
        {url && <img alt={photo.name} src={url} draggable={false} />}
      </div>
      <div className="ig-strip">
        {list.map((p) => (
          <button
            key={p.id}
            ref={p.id === photo.id ? thumb : null}
            aria-label={p.name}
            aria-pressed={p.id === photo.id}
            onClick={() => select(p.id)}
          >
            <img src={p.thumbnail} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      <div className="ig-tools">
        <button aria-label="Use as Wallpaper" title="Use as Wallpaper" onClick={() => setPanel('wallpaper')}>
          <Wallpaper />
        </button>
        <button aria-label="Favorite" aria-pressed={photo.favorite} onClick={favorite}>
          <Heart fill={photo.favorite ? 'currentColor' : 'none'} />
        </button>
        <button aria-label="Photo Info" onClick={() => setPanel('details')}>
          <Info />
        </button>
        <button aria-label="Delete" onClick={() => setPanel('delete')}>
          <Trash2 />
        </button>
      </div>
      {panel && (
        <div className="ig-dialog" onClick={() => setPanel(undefined)}>
          {panel === 'wallpaper' && url && (
            <img src={url} className="ig-wall-preview" alt="Wallpaper preview" />
          )}
          <div onClick={(e) => e.stopPropagation()}>
            {panel === 'delete' ? (
              <>
                <p>
                  This will permanently delete the copy in Photos. The original file on your computer won’t
                  change.
                </p>
                <button className="ig-delete" onClick={remove}>
                  Delete Photo
                </button>
              </>
            ) : panel === 'details' ? (
              <>
                <strong>{photo.name}</strong>
                <p>
                  {photo.width} × {photo.height} pixels · {(photo.original.size / 1048576).toFixed(2)} MB
                  <br />
                  {photoDate(photo.taken)} at {photoTime(photo.taken)}
                </p>
              </>
            ) : (
              <button onClick={apply}>Set as Wallpaper</button>
            )}
          </div>
          <button onClick={() => setPanel(undefined)}>{panel === 'details' ? 'Done' : 'Cancel'}</button>
        </div>
      )}
    </section>
  )
}

function CameraApp({ active, open, notify }: GalleryProps) {
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const generation = useRef(0)
  const [state, setState] = useState<'off' | 'starting' | 'ready' | 'error'>('off')
  const [thumbnail, setThumbnail] = useState<string>()
  const [zoom, setZoom] = useState(1)
  const [mirror, setMirror] = useState(true)
  const [grid, setGrid] = useState(false)
  const [delay, setDelay] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [flash, setFlash] = useState(false)
  const [square, setSquare] = useState(false)
  const locked = seconds > 0 || flash
  const stop = useCallback(() => {
    generation.current++
    for (const track of stream.current?.getTracks() || []) track.stop()
    stream.current = null
    if (video.current) video.current.srcObject = null
    setSeconds(0)
    setState('off')
  }, [])

  useEffect(() => {
    if (!active) return
    const refresh = () => {
      void latestThumbnail()
        .then(setThumbnail)
        .catch(() => setThumbnail(undefined))
    }
    const visibility = () => {
      if (document.hidden) stop()
    }
    refresh()
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener(changed, refresh)
    return () => {
      stop()
      window.removeEventListener(changed, refresh)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [active, stop])

  async function start() {
    if (!active || state === 'starting' || state === 'ready') return
    const token = ++generation.current
    setState('starting')
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      if (!video.current || token !== generation.current) {
        next.getTracks().forEach((track) => track.stop())
        return
      }
      stream.current = next
      next.getVideoTracks()[0].onended = () => {
        if (token === generation.current) stop()
      }
      video.current.srcObject = next
      await video.current.play()
      if (token === generation.current) setState('ready')
    } catch {
      if (token === generation.current) {
        stop()
        setState('error')
      }
    }
  }
  async function shoot() {
    const source = video.current
    if (!source || !stream.current || !source.videoWidth) return
    setFlash(true)
    try {
      const ratio = square ? 1 : 3 / 4
      const h = Math.min(source.videoHeight, Math.floor(source.videoWidth / ratio))
      const canvas = crop(source, Math.round(h * ratio), h, zoom, mirror)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94))
      if (!blob) throw Error()
      const stamp = Date.now()
      await savePhoto(blob, `IMG_${stamp}.jpg`, stamp)
      refreshLibrary()
    } catch {
      notify('Couldn’t save this photo.')
    } finally {
      window.setTimeout(() => setFlash(false), 120)
    }
  }
  useEffect(() => {
    if (!seconds || !active) return
    const timer = window.setTimeout(() => {
      setSeconds(seconds - 1)
      if (seconds === 1) void shoot()
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [seconds, active])

  return (
    <section className="ig-camera">
      <div className="ig-camera-bar">
        <button aria-label="Grid" aria-pressed={grid} onClick={() => setGrid(!grid)}>
          <Grid3X3 size={21} />
        </button>
        <button
          aria-label="Self-timer"
          disabled={locked}
          aria-pressed={!!delay}
          onClick={() => setDelay(delay === 0 ? 3 : delay === 3 ? 10 : 0)}
        >
          <Timer size={22} />
          {delay > 0 && `${delay}s`}
        </button>
        {state === 'ready' || state === 'starting' ? (
          <button aria-label="Turn off Camera" onClick={stop}>
            <X />
          </button>
        ) : (
          <Aperture size={23} />
        )}
      </div>
      <div className={'ig-finder' + (square ? ' ig-square' : '')}>
        <video
          ref={video}
          muted
          playsInline
          style={{ transform: `scale(${mirror ? -zoom : zoom},${zoom})` }}
        />
        {state !== 'ready' ? (
          <div className="ig-prompt">
            <Camera size={47} strokeWidth={1.4} />
            <h2>{state === 'error' ? 'Camera Unavailable' : 'Camera'}</h2>
            <p>
              {state === 'error'
                ? 'Check your device’s camera privacy settings.'
                : 'Use your camera to take pictures. Photos stay on this device.'}
            </p>
            <button disabled={state === 'starting'} className="ig-action" onClick={start}>
              {state === 'starting' ? 'Connecting…' : state === 'error' ? 'Try Again' : 'Turn On Camera'}
            </button>
          </div>
        ) : (
          <>
            {grid && <div className="ig-guides" />}
            {!!seconds && <strong className="ig-countdown">{seconds}</strong>}
            {flash && <div className="ig-flash" />}
            <div className="ig-zoom">
              {[1, 2, 3].map((m) => (
                <button key={m} disabled={locked} aria-pressed={zoom === m} onClick={() => setZoom(m)}>
                  {m}
                  {zoom === m ? '×' : ''}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="ig-modes">
        <button disabled={locked} aria-pressed={!square} onClick={() => setSquare(false)}>
          PHOTO
        </button>
        <button disabled={locked} aria-pressed={square} onClick={() => setSquare(true)}>
          SQUARE
        </button>
      </div>
      <div className="ig-shutter-bar">
        <button aria-label="Open Photos" onClick={() => open('photos')}>
          {thumbnail ? <img alt="" src={thumbnail} /> : <Images size={25} />}
        </button>
        <button
          className="ig-shutter"
          aria-label={seconds ? 'Cancel timer' : 'Take Photo'}
          disabled={state !== 'ready' || flash}
          onClick={() => (seconds ? setSeconds(0) : delay ? setSeconds(delay) : void shoot())}
        />
        <button
          aria-label="Mirror Camera"
          title="Mirror Camera"
          disabled={locked}
          aria-pressed={mirror}
          onClick={() => setMirror(!mirror)}
        >
          <SwitchCamera size={25} />
        </button>
      </div>
    </section>
  )
}
