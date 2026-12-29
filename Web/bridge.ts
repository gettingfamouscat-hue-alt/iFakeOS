import type { EventData } from '../src/common'
import { iosPackages, bundledWebPage } from './packages'

type Handler = { postMessage: (payload: unknown) => Promise<string> }
const channels = (window as unknown as { webkit?: { messageHandlers?: Record<string, Handler> } }).webkit
  ?.messageHandlers
const subscribers = new Set<(e: EventData) => void>()
const emit = (event: EventData) => subscribers.forEach((fn) => fn(event))
let online = true
let frame: HTMLIFrameElement | undefined
let generation = 0
const addresses = new Map<string, string>()
function launch(url: string) {
  const u = new URL(url)
  if (!online || !/^https?:$/.test(u.protocol) || u.username || u.password)
    throw Error('Cannot open this address.')
  if (channels?.ifake) channels.ifake.postMessage({ action: 'browse', url: u.href })
  else window.open(u.href, '_blank', 'noopener,noreferrer')
}
window.device = {
  ...iosPackages,
  iphone: true,
  subscribe(fn) {
    subscribers.add(fn)
    return () => {
      subscribers.delete(fn)
    }
  },
  async online(value) {
    online = value
  },
  async window(command) {
    if (command === 'menu') emit({ type: 'key', command: 'install' })
  },
  async liftGuest() {},
  async download() {
    throw Error('Choose a saved package in Files.')
  },
  async web(action, id, payload) {
    if (!id) return
    if (action === 'close') {
      addresses.delete(id)
      return
    }
    if (action === 'load' && typeof payload === 'string') addresses.set(id, payload)
    if (action !== 'load' && action !== 'reload') return
    const url = addresses.get(id)
    if (!url) return
    launch(url)
    emit({ type: 'browser', id, url, title: new URL(url).hostname, visited: true, loading: false, error: '' })
  },
  async data(type, value) {
    if (!online || !channels?.network) throw Error('Offline')
    let url = ''
    if (type === 'certs') url = 'https://api.sideloading.net/api/certificates/list/all'
    if (type === 'city')
      url =
        'https://geocoding-api.open-meteo.com/v1/search?count=5&name=' +
        encodeURIComponent(String(value).slice(0, 90))
    if (type === 'weather') {
      const { lat, lon } = value as { lat: number; lon: number }
      if (Number.isFinite(lat) && Number.isFinite(lon))
        url =
          'https://api.open-meteo.com/v1/forecast?latitude=' +
          lat +
          '&longitude=' +
          lon +
          '&current=weather_code,temperature_2m,is_day,relative_humidity_2m,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto'
    }
    if (!url) throw Error('Invalid request')
    const data = JSON.parse(await channels.network.postMessage({ url }))
    return type === 'certs'
      ? data
          .slice(0, 500)
          .map(({ name, status, valid_to }: Record<string, string>) => ({ name, status, valid_to }))
      : data
  },
  async bundle(action, payload) {
    if (action === 'close' || action === 'open') {
      generation++
      frame?.remove()
      frame = undefined
    }
    if (action === 'open' && typeof payload === 'string') {
      const token = generation
      const markup = await bundledWebPage(payload)
      if (token !== generation) return
      const view = document.createElement('iframe')
      view.title = 'Hue'
      view.setAttribute('sandbox', 'allow-scripts')
      view.srcdoc = markup
      frame = view
    }
    if (action === 'place' && frame && !frame.isConnected)
      document.querySelector('.foreground .bundleFrame')?.append(frame)
  },
}
document.documentElement.classList.add('onPhone')
