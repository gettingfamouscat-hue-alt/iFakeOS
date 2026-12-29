import { useState, useEffect, useRef, type CSSProperties } from 'react'
import { workerSource } from '../Web/embedded'
import { PackageIcon, WebInterface } from './Packages'
import type { Manifest } from './common'
import './arm64.css'

type Layer = {
  id: number
  type: 'label' | 'button' | 'view'
  x: number
  y: number
  width: number
  height: number
  radius?: number
  bold?: boolean
  enabled?: boolean
  align?: 'left' | 'center' | 'right'
  fontSize?: number
  text?: string
  color?: string
  background: string
  imageIndex?: number
  imageMode?: number
}
type Scene = { nodes: Layer[]; width: number; height: number }
type Defaults = [string, string | boolean | number][]
function lightAt(scene: Scene, y: number) {
  for (let i = scene.nodes.length - 1; i >= 0; i--) {
    const n = scene.nodes[i]
    if (n.y > y || n.y + n.height < y || n.x > 20 || n.width < scene.width - 40) continue
    const [r, g, b, a = 1] = (n.background.match(/[0-9.]+/g) || []).map(Number)
    if (a >= 0.6) return 0.2126 * r + 0.7152 * g + 0.0722 * b > 157
  }
  return false
}
function loadDefaults(key: string): Defaults {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(data) && data.length <= 128
      ? data.filter(
          (pair) =>
            Array.isArray(pair) &&
            pair.length === 2 &&
            typeof pair[0] === 'string' &&
            pair[0].length <= 128 &&
            ((typeof pair[1] === 'string' && pair[1].length <= 1024) ||
              typeof pair[1] === 'boolean' ||
              Number.isFinite(pair[1])),
        )
      : []
  } catch {
    return []
  }
}

function style(node: Layer): CSSProperties {
  return {
    left: node.x,
    top: node.y,
    width: node.width,
    height: node.height,
    borderRadius: node.radius,
    backgroundColor: node.background,
    color: node.color,
    fontSize: node.fontSize,
    fontWeight: node.bold ? 700 : 400,
    textAlign: node.align,
    justifyContent: node.align === 'center' ? 'center' : node.align === 'right' ? 'flex-end' : 'flex-start',
  }
}

export function ArmApp({ item, active, retained }: { item: Manifest; active: boolean; retained: boolean }) {
  const [scene, show] = useState<Scene>()
  const [images, setImages] = useState<string[]>([])
  const [error, report] = useState('')
  const [web, useWeb] = useState(false)
  const [attempt, retry] = useState(0)
  const send = useRef<(id: number) => void>(() => {})
  const sha = item.sha256
  const [launched, setLaunched] = useState(active)
  useEffect(() => {
    if (active) setLaunched(true)
    else if (!retained) setLaunched(false)
  }, [active, retained])
  useEffect(() => {
    if (!launched || web) {
      setImages([])
      return
    }
    const taps: number[] = []
    const saveKey = 'ios.defaults.' + sha
    let workerURL = ''
    let disposed = false,
      timer = 0,
      worker: Worker | undefined,
      waiting = false
    function failure(message: string) {
      if (disposed) return
      window.clearTimeout(timer)
      worker?.terminate()
      report(message)
      send.current = () => {}
    }
    function watchdog() {
      waiting = true
      timer = window.setTimeout(() => failure('The app stopped responding.'), 6500)
    }
    show(undefined)
    report('')
    async function launch() {
      try {
        const { artwork, ...program } = await window.device.arm64Image(sha)
        if (disposed) return
        const catalog = new Map()
        setImages(
          artwork.map(({ name, width, height, url }, index) => {
            catalog.set(name, { width, height, index })
            catalog.set(name.toLowerCase(), { width, height, index })
            return url
          }),
        )
        workerURL = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
        worker = new Worker(workerURL)
        worker.onerror = () => failure('The ARM64 runtime couldn’t start.')
        worker.onmessage = ({ data }: { data: { scene?: Scene; message?: string; defaults?: Defaults } }) => {
          if (disposed) return
          window.clearTimeout(timer)
          waiting = false
          if (data.scene) {
            try {
              if (data.defaults?.length) localStorage.setItem(saveKey, JSON.stringify(data.defaults))
              else localStorage.removeItem(saveKey)
            } catch {
              failure('The app couldn’t save its settings. Check available storage.')
              return
            }
            show(data.scene)
            if (taps.length) send.current(taps.shift()!)
          } else failure(data.message || 'This app needs additional iOS features.')
        }
        send.current = (id) => {
          if (disposed) return
          if (waiting) {
            if (taps.length < 24) taps.push(id)
            return
          }
          watchdog()
          worker?.postMessage({ type: 'tap', id })
        }
        watchdog()
        worker.postMessage({
          type: 'start',
          program: { ...program, images: catalog },
          defaults: loadDefaults(saveKey),
        })
      } catch {
        failure('Couldn’t load this installed app. Check the original IPA and reinstall it.')
      }
    }
    void launch()
    return () => {
      disposed = true
      window.clearTimeout(timer)
      send.current = () => {}
      worker?.terminate()
      if (workerURL) URL.revokeObjectURL(workerURL)
    }
  }, [launched, sha, attempt, web])
  if (web) return <WebInterface item={item} active={active} />
  if (scene && !error)
    return (
      <div
        className="screen armApp"
        aria-label={item.name}
        data-runtime="arm64"
        data-light-top={active && lightAt(scene, 25)}
        data-light-bottom={active && lightAt(scene, 840)}
      >
        {scene.nodes.map((node) =>
          node.type === 'button' ? (
            <button
              key={node.id}
              style={style(node)}
              disabled={!node.enabled}
              onClick={() => send.current(node.id)}
            >
              {node.text}
            </button>
          ) : (
            <div key={node.id} style={style(node)}>
              {node.imageIndex !== undefined && images[node.imageIndex] && (
                <img
                  src={images[node.imageIndex]}
                  draggable={false}
                  alt=""
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit:
                      node.imageMode === 1
                        ? 'contain'
                        : node.imageMode === 2
                          ? 'cover'
                          : node.imageMode === 4
                            ? 'none'
                            : 'fill',
                  }}
                />
              )}
              {node.text}
            </div>
          ),
        )}
      </div>
    )
  return (
    <div className="screen armSplash">
      <PackageIcon item={item} size={78} />
      <h1>{item.name}</h1>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button onClick={() => retry((i) => i + 1)}>Try Again</button>
          {item.webApp && <button onClick={() => useWeb(true)}>Open bundled web app</button>}
        </>
      ) : (
        <span>Starting ARM64 app…</span>
      )}
    </div>
  )
}
