'use strict'
const { session, WebContentsView, protocol } = require('electron')
const path = require('node:path')
const { openWebAssets } = require('./web-assets.cjs')

const scheme = 'ifake-bundle'
protocol.registerSchemesAsPrivileged([
  { scheme, privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

// This view never shares the browser session or the trusted window's preload.
function createWebPreview(win, store, directory, input, menu) {
  const isolated = session.fromPartition('ifake-preview', { cache: false })
  let active,
    generation = 0
  const allowed = (url) => !!active && url.startsWith(active.base)
  isolated.setPermissionCheckHandler(() => false)
  isolated.setPermissionRequestHandler((_, p, cb) => cb(false))
  isolated.setDevicePermissionHandler(() => false)
  isolated.on('will-download', (e) => e.preventDefault())
  isolated.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !allowed(d.url) }))
  isolated.protocol.handle(scheme, async (req) => {
    if (!allowed(req.url) || req.method !== 'GET') return new Response(null, { status: 403 })
    const source = active
    const file = await source.assets.read(new URL(req.url).pathname)
    if (!file || active !== source) return new Response(null, { status: 404 })
    return new Response(file.data, {
      headers: {
        'Content-Type': file.mime,
        'Content-Security-Policy':
          "default-src 'none'; sandbox allow-scripts allow-same-origin; script-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'; form-action 'none'; base-uri 'self'; object-src 'none'",
        'X-Content-Type-Options': 'nosniff',
        'X-DNS-Prefetch-Control': 'off',
        'Cache-Control': 'no-store',
      },
    })
  })
  function close() {
    generation++
    const old = active
    active = null
    if (!old) return
    win.contentView.removeChildView(old.view)
    if (!old.view.webContents.isDestroyed()) old.view.webContents.close()
    old.assets.close()
  }
  async function open(hash) {
    close()
    const version = generation
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid package')
    const item = (await store.list()).find((v) => v.sha256 === hash && v.type === 'ipa' && v.webApp)
    if (!item) throw Error('Install a compatible IPA first.')
    const assets = await openWebAssets(path.join(directory, hash + '.archive'))
    if (generation !== version) {
      assets.close()
      return
    }
    const view = new WebContentsView({
      webPreferences: {
        session: isolated,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        disableDialogs: true,
        webviewTag: false,
        navigateOnDragDrop: false,
      },
    })
    const base = scheme + '://' + hash + '/'
    active = { view, assets, base }
    const wc = view.webContents
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    wc.on('will-navigate', (e, url) => {
      if (!allowed(url)) e.preventDefault()
    })
    wc.on('before-input-event', input)
    wc.on('context-menu', () => {
      if (view.getVisible()) menu()
    })
    view.setVisible(false)
    win.contentView.addChildView(view)
    try {
      await wc.loadURL(base + 'index.html')
    } catch {
      if (generation === version) {
        close()
        throw Error('The embedded page could not be loaded.')
      }
    }
  }
  function place(bounds) {
    if (!active) return
    const [x, y, width, height] = bounds.map(Math.round)
    const [w, h] = win.getContentSize()
    if (!(x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= w + 1 && y + height <= h + 1)) return
    active.view.setBounds({ x, y, width, height })
    active.view.webContents.setZoomFactor(Math.min(2, Math.max(0.5, width / 393)))
    active.view.setVisible(true)
  }
  win.on('close', close)
  return (op, data) => {
    if (op === 'open') return open(data)
    if (op === 'place') place(data)
    if (op === 'close') close()
  }
}
module.exports = { createWebPreview }
