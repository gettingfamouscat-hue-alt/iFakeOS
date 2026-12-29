const { app, BrowserWindow, ipcMain, session, screen, WebContentsView, Menu } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { randomUUID } = require('node:crypto')
const { createPackageStore } = require('./lib/packages.cjs')
const { createCatalog } = require('./lib/catalog.cjs')
const { createWebPreview } = require('./lib/preview.cjs')
const { createLegacyRuntime } = require('./lib/legacy-runtime.cjs')
const entry = pathToFileURL(path.join(__dirname, 'dist/index.html')).href
const views = new Map(),
  downloads = new Map()
let win,
  store,
  pending,
  online = true,
  webSession,
  foreground
const send = (event) => {
  if (win && !win.isDestroyed()) win.webContents.send('device-event', event)
}
function handle(name, callback) {
  ipcMain.handle(name, (e, ...args) => {
    if (
      e.sender !== win.webContents ||
      e.senderFrame !== win.webContents.mainFrame ||
      e.senderFrame.url !== entry
    )
      throw Error('Invalid origin')
    return callback(...args)
  })
}
function input(event, key) {
  if (key.type !== 'keyDown') return
  const letter = key.key.toLowerCase()
  const command =
    key.control && !key.alt
      ? {
          h: 'home',
          l: 'location',
          m: 'minimize',
          q: 'quit',
          t: 'tab',
          w: 'closeTab',
          k: 'lock',
          b: 'switcher',
          i: 'install',
        }[letter]
      : { f11: 'fullscreen', escape: 'escape' }[letter]
  if (!command) return
  event.preventDefault()
  if (['quit', 'minimize', 'fullscreen'].includes(command)) control(command)
  else {
    win.webContents.focus()
    send({ type: 'key', command })
  }
}
function size(factor = 1) {
  const area = (win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay()).workArea
  const k = Math.min((area.height - 16) / 880, (area.width - 16) / 426, factor)
  return { width: Math.ceil(k * 426), height: Math.ceil(k * 880) }
}
// A frameless transparent window on Windows can fill a display without
// isFullScreen() being true. Remember its original rectangle ourselves.
let restoredBounds
function placeWindow(bounds) {
  if (win.isMaximized()) win.unmaximize()
  win.setBounds(bounds)
}
function control(cmd, amount) {
  if (cmd === 'quit') win.close()
  if (cmd === 'minimize') win.minimize()
  if (cmd === 'fullscreen') {
    if (restoredBounds) {
      placeWindow(restoredBounds)
      restoredBounds = undefined
    } else {
      restoredBounds = win.getBounds()
      placeWindow(screen.getDisplayMatching(restoredBounds).bounds)
    }
  }
  if (cmd === 'scale' && [0.65, 0.8, 1, 1.25, 1.5].includes(amount)) {
    restoredBounds = undefined
    const area = screen.getDisplayMatching(win.getBounds()).workArea
    const { width, height } = size(amount)
    placeWindow({
      width,
      height,
      x: Math.round(area.x + (area.width - width) / 2),
      y: Math.round(area.y + (area.height - height) / 2),
    })
  }
  if (cmd === 'clear') return Promise.all([webSession.clearStorageData(), webSession.clearCache()])
  if (cmd === 'menu')
    Menu.buildFromTemplate([
      ...(downloads.has(amount)
        ? [
            {
              label: 'Install',
              click: () => send({ type: 'install-download', token: amount }),
            },
          ]
        : []),
      {
        label: 'Install Package…',
        accelerator: 'Ctrl+I',
        click: () => send({ type: 'key', command: 'install' }),
      },
      { type: 'separator' },
      {
        label: 'Home',
        accelerator: 'Ctrl+H',
        click: () => send({ type: 'key', command: 'home' }),
      },
      {
        label: 'App Switcher',
        accelerator: 'Ctrl+B',
        click: () => send({ type: 'key', command: 'switcher' }),
      },
      {
        label: 'Lock Screen',
        accelerator: 'Ctrl+K',
        click: () => send({ type: 'key', command: 'lock' }),
      },
      { type: 'separator' },
      {
        label: 'Full Screen',
        accelerator: 'F11',
        click: () => control('fullscreen'),
      },
      {
        label: 'Minimize',
        accelerator: 'Ctrl+M',
        click: () => control('minimize'),
      },
      {
        label: 'Close iFakeOS',
        accelerator: 'Ctrl+Q',
        click: () => control('quit'),
      },
    ]).popup({ window: win })
}
const validWeb = (url) => {
  try {
    const u = new URL(url)
    return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password
  } catch {
    return false
  }
}
function initBrowser() {
  webSession = session.fromPartition('persist:browsing')
  webSession.setPermissionRequestHandler((wc, p, cb) => cb(false))
  webSession.setPermissionCheckHandler(() => false)
  webSession.setDevicePermissionHandler(() => false)
  webSession.webRequest.onBeforeRequest((d, cb) => {
    const network = /^(https?|wss?):/i.test(d.url)
    cb({
      cancel: (network && !online) || /^(file|chrome|devtools|filesystem):/i.test(d.url),
    })
  })
  webSession.on('will-download', (e, item, source) => {
    if (
      !source ||
      source !== views.get(foreground)?.webContents ||
      !online ||
      !/^(blob:|https?:)/i.test(item.getURL())
    )
      return e.preventDefault()
    item.setSaveDialogOptions({
      title: 'Save download from Safari',
      defaultPath: path.join(app.getPath('downloads'), path.basename(item.getFilename())),
    })
    item.once('done', (_, state) => {
      if (state !== 'completed') return
      const saved = item.getSavePath()
      const token = randomUUID()
      if (/\.(ipa|deb)$/i.test(saved)) downloads.set(token, saved)
      send({
        type: 'download',
        name: path.basename(saved),
        token: downloads.has(token) ? token : null,
      })
    })
  })
}
function newView(id) {
  if (typeof id !== 'string' || id.length > 64 || views.size >= 14) throw Error('Close a tab first.')
  const view = new WebContentsView({
    webPreferences: {
      session: webSession,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      disableDialogs: true,
      navigateOnDragDrop: false,
    },
  })
  views.set(id, view)
  const wc = view.webContents
  wc.setUserAgent(wc.getUserAgent().replace(/ (iFakeOS|Electron)\/[^ ]+/gi, ''))
  wc.setWindowOpenHandler(({ url }) => {
    if (validWeb(url) && view.getVisible()) send({ type: 'popup', url })
    return { action: 'deny' }
  })
  for (const event of ['will-navigate', 'will-redirect'])
    wc.on(event, (e, url) => {
      if (!validWeb(url)) e.preventDefault()
    })
  wc.on('before-input-event', input)
  wc.on('context-menu', () => {
    if (view.getVisible()) control('menu')
  })
  const changed = (data) => {
    if (wc.isDestroyed()) return
    send({
      type: 'browser',
      id,
      title: wc.getTitle(),
      loading: wc.isLoadingMainFrame(),
      back: wc.navigationHistory.canGoBack(),
      forward: wc.navigationHistory.canGoForward(),
      ...data,
    })
  }
  wc.on('did-start-navigation', (_, url, inPage, main) => {
    if (main && validWeb(url)) changed({ url, loading: true, error: '' })
  })
  for (const name of ['did-stop-loading', 'page-title-updated', 'did-navigate-in-page'])
    wc.on(name, () => changed({}))
  wc.on('did-navigate', (_, url) => {
    if (validWeb(url)) changed({ url, visited: true, error: '' })
  })
  wc.on('did-fail-load', (_, code, msg, url, main) => {
    if (main && code !== -3)
      changed({
        error: msg || 'Unable to load page',
        loading: false,
        url: validWeb(url) ? url : undefined,
      })
  })
  wc.on('render-process-gone', () => changed({ error: 'This page stopped responding.', loading: false }))
  wc.setAudioMuted(true)
  view.setVisible(false)
  win.contentView.addChildView(view)
  return view
}
// Chromium draws websites and installed web apps above the React view.
// Keep the visible guest aligned with its app card during a Home swipe.
let lifting
function liftGuest(progress) {
  if (!Number.isFinite(progress) || progress < 0 || progress > 1) return
  const view = win.contentView.children.find((child) => child.webContents && child.getVisible())
  if (lifting && (!progress || view !== lifting.view)) {
    const last = lifting
    lifting = undefined
    if (!last.view.webContents.isDestroyed()) {
      last.view.setBounds(last.bounds)
      last.view.webContents.setZoomFactor(last.zoom)
    }
  }
  if (!progress || !view) return
  lifting ??= {
    view,
    bounds: view.getBounds(),
    zoom: view.webContents.getZoomFactor(),
  }
  const { bounds, zoom } = lifting
  const [w, h] = win.getContentSize()
  const factor = 1 - progress * 0.33
  view.setBounds({
    x: Math.round(w / 2 + (bounds.x - w / 2) * factor),
    y: Math.round(h / 2 + (bounds.y - h / 2) * factor - progress * 27 * Math.min(w / 426, h / 880)),
    width: Math.round(bounds.width * factor),
    height: Math.round(bounds.height * factor),
  })
  view.webContents.setZoomFactor(zoom * factor)
}
function dispose(id) {
  const view = views.get(id)
  if (!view) return
  views.delete(id)
  win.contentView.removeChildView(view)
  if (!view.webContents.isDestroyed()) view.webContents.close()
}
function web(action, id, payload) {
  if (action === 'close') return dispose(id)
  if (action === 'hide') {
    foreground = undefined
    for (const view of views.values()) {
      view.setVisible(false)
      view.webContents.setAudioMuted(true)
    }
    return
  }
  if (action === 'foreground') {
    foreground = id
    return
  }
  if (action === 'load') {
    if (!validWeb(payload)) throw Error('Enter a valid web address.')
    const view = views.get(id) || newView(id)
    foreground = id
    const wc = view.webContents
    wc.loadURL(payload).catch((e) => {
      if (!wc.isDestroyed() && e.code === 'ERR_ABORTED' && !wc.isLoadingMainFrame()) {
        const current = wc.getURL()
        send({
          type: 'browser',
          id,
          url: validWeb(current) ? current : '',
          title: wc.getTitle() || 'Start Page',
          error: '',
          loading: false,
          back: wc.navigationHistory.canGoBack(),
          forward: wc.navigationHistory.canGoForward(),
        })
      }
    })
    return
  }
  const view = views.get(id)
  if (!view) return
  const wc = view.webContents
  if (action === 'show') {
    const [x, y, w, h] = payload.map(Math.round)
    const [width, height] = win.getContentSize()
    if (!(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= width + 1 && y + h <= height + 1)) return
    for (const v of views.values())
      if (v !== view) {
        v.setVisible(false)
        v.webContents.setAudioMuted(true)
      }
    wc.setAudioMuted(false)
    view.setBounds({ x, y, width: w, height: h })
    wc.setZoomFactor(Math.max(0.5, Math.min(2, w / 393)))
    view.setVisible(true)
  }
  if (action === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack()
  if (action === 'forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward()
  if (action === 'reload') wc.reload()
  if (action === 'stop') wc.stop()
}
async function data(source, value) {
  if (!online) throw Error('Offline')
  let url
  if (source === 'certs') url = 'https://api.sideloading.net/api/certificates/list/all'
  if (source === 'city')
    url =
      'https://geocoding-api.open-meteo.com/v1/search?count=5&name=' +
      encodeURIComponent(String(value).slice(0, 90))
  if (source === 'weather' && Number.isFinite(value.lat) && Number.isFinite(value.lon))
    url =
      'https://api.open-meteo.com/v1/forecast?latitude=' +
      value.lat +
      '&longitude=' +
      value.lon +
      '&current=weather_code,temperature_2m,is_day,relative_humidity_2m,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto'
  if (!url) throw Error('Invalid data source')
  const r = await fetch(url, {
    signal: AbortSignal.timeout(9000),
    redirect: 'error',
  })
  if (!r.ok) throw Error('Data unavailable')
  const result = await r.json()
  if (source === 'certs')
    return result.slice(0, 500).map(({ name, status, valid_to }) => ({ name, status, valid_to }))
  return result
}
let inspection = 0
async function inspect(filePath, expected, request = ++inspection) {
  if (!filePath || !/\.(ipa|deb)$/i.test(filePath)) throw Error('Choose a local .deb or .ipa file.')
  const manifest = await store.inspect(filePath)
  if (expected && (manifest.id !== expected.id || (expected.sha256 && expected.sha256 !== manifest.sha256)))
    throw Error('This file does not match its catalog entry.')
  if (request === inspection) pending = { filePath, manifest }
  return manifest
}
app.whenReady().then(() => {
  app.setAppUserModelId('local.ifakeos.desktop')
  Menu.setApplicationMenu(null)
  store = createPackageStore(path.join(app.getPath('userData'), 'Packages'))
  const catalog = createCatalog({
    cacheDir: path.join(app.getPath('userData'), 'Catalog'),
    examplesDir: app.isPackaged
      ? path.join(path.dirname(app.getPath('exe')), 'Examples')
      : path.join(__dirname, 'release', 'iFakeOS', 'Examples'),
    isOnline: () => online,
  })
  initBrowser()
  win = new BrowserWindow({
    ...size(),
    title: 'iFakeOS',
    frame: false,
    transparent: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    show: false,
    movable: false,
    resizable: false,
    maximizable: false,
    fullscreenable: true,
    icon: path.join(__dirname, 'assets/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      sandbox: true,
      contextIsolation: true,
      webSecurity: true,
      navigateOnDragDrop: false,
    },
  })
  const wc = win.webContents
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-navigate', (e) => e.preventDefault())
  session.defaultSession.setPermissionCheckHandler((contents, p) => contents === wc && p === 'media')
  session.defaultSession.setPermissionRequestHandler((contents, p, cb, details) =>
    cb(
      contents === wc &&
        p === 'media' &&
        details.mediaTypes?.length === 1 &&
        details.mediaTypes[0] === 'video',
    ),
  )
  handle(
    'bundle',
    createWebPreview(win, store, path.join(app.getPath('userData'), 'Packages'), input, () =>
      control('menu'),
    ),
  )
  handle('guest-lift', liftGuest)
  handle('window', control)
  handle('web', web)
  handle('data', data)
  handle('online', (v) => {
    online = !!v
    if (!online) webSession.closeAllConnections()
  })
  handle('inspect', (filePath) => inspect(filePath))
  handle('catalog-search', (query, filter, page) => catalog.search(query, filter, page))
  handle('catalog-refresh', () => catalog.refresh())
  handle('catalog-review', async (key) => {
    const request = ++inspection
    const expected = await catalog.prepare(key)
    return inspect(expected.filePath, expected, request)
  })
  handle('download', (token) => inspect(downloads.get(token)))
  handle('list', () => store.list())
  const legacy = createLegacyRuntime({
    win,
    screen,
    store,
    online: () => online,
    base: app.getPath('userData'),
    framePath: path.join(
      app.isPackaged ? process.resourcesPath : path.join(__dirname, 'tmp'),
      'EmulatorFrame.exe',
    ),
  })
  handle('legacy', legacy.request)
  handle('arm64-image', store.arm64Image)
  let tweaksAllowed = false
  handle('tweak-mode', (enabled) => {
    tweaksAllowed = enabled === true
  })
  handle('remove', legacy.remove)
  wc.on('render-process-gone', () => legacy.stop())
  wc.on('did-start-loading', () => legacy.stop())
  handle('install', (hash) => {
    if (!pending || hash !== pending.manifest.sha256) throw Error('Select the package again.')
    if (pending.manifest.type === 'deb' && !tweaksAllowed)
      throw Error('Turn on Tweaks in Settings to install Debian packages in iFakeOS.')
    const { filePath } = pending
    pending = null
    return store.install(filePath, hash)
  })
  let closing = false
  win.on('close', (event) => {
    if (closing) return
    event.preventDefault()
    closing = true
    for (const id of views.keys()) dispose(id)
    legacy.stop().finally(() => {
      if (!win.isDestroyed()) win.destroy()
    })
  })
  win.once('ready-to-show', () => win.show())
  win.loadURL(entry)
})
app.on('window-all-closed', () => app.quit())
