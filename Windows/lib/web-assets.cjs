'use strict'

const { lstat } = require('node:fs/promises')
const path = require('node:path')
const { crc32 } = require('node:zlib')
const yauzl = require('yauzl')
const { fileIndex, MAX_FILES, MAX_EXPANDED, MiB } = require('./package-files.cjs')
const { createWebDetector, isOrdinaryEntry, splitAsset } = require('./web-entry.cjs')

const MAX_FILE = 16 * MiB
const MAX_WEB = 192 * MiB
const MAX_ASSETS = 12000
const MAX_READS = 4
const MAX_QUEUE = 64
const types = new Map(
  Object.entries({
    html: 'text/html',
    htm: 'text/html',
    css: 'text/css',
    js: 'text/javascript',
    mjs: 'text/javascript',
    json: 'application/json',
    txt: 'text/plain',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    avif: 'image/avif',
    svg: 'image/svg+xml',
    webp: 'image/webp',
    gif: 'image/gif',
    ico: 'image/x-icon',
    ttf: 'font/ttf',
    otf: 'font/otf',
    woff: 'font/woff',
    woff2: 'font/woff2',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    ogg: 'audio/ogg',
    wav: 'audio/wav',
    mp4: 'video/mp4',
    webm: 'video/webm',
    vtt: 'text/vtt',
  }),
)

// Only match exact archive names. A URL never becomes a host filesystem path.
function relativeName(pathname) {
  if (typeof pathname !== 'string' || pathname.length > 8192 || !pathname.startsWith('/')) return null
  if (pathname === '/') return 'index.html'
  const parts = pathname.slice(1).split('/')
  try {
    const decoded = parts.map(decodeURIComponent)
    if (
      decoded.some(
        (part) => !part || part.startsWith('.') || /[\/\\:?#\x00-\x1f\x7f]|%[0-9a-f]{2}/i.test(part),
      )
    )
      return null
    return decoded.join('/')
  } catch {
    return null
  }
}

async function indexWeb(zip) {
  if (zip.entryCount > MAX_FILES) throw new Error('This IPA has too many files.')
  const names = fileIndex()
  const roots = new Map()
  const web = createWebDetector()
  let expanded = 0,
    metadata = 0
  for await (const entry of zip.eachEntry()) {
    const { fileName, uncompressedSize, compressedSize } = entry
    const dir = fileName.endsWith('/')
    names.add(fileName, dir)
    if (entry.isEncrypted() || !isOrdinaryEntry(entry)) {
      throw new Error('Unsupported link, special file or encrypted entry in this IPA.')
    }
    metadata += entry.fileNameLength + entry.extraFieldLength + entry.fileCommentLength
    expanded += uncompressedSize
    if (metadata > 16 * MiB || expanded > MAX_EXPANDED) throw new Error('This IPA is too large.')
    if (dir) continue
    if (uncompressedSize) web.add(fileName)
    const mime = types.get(path.posix.extname(fileName).slice(1).toLowerCase())
    if (!mime) continue
    const asset = splitAsset(fileName)
    if (!asset) continue
    const { prefix, name } = asset
    // A native package can contain large unrelated media alongside a small
    // web app. Measure each possible document root independently.
    if (!roots.has(prefix)) roots.set(prefix, { assets: new Map(), bytes: 0 })
    const root = roots.get(prefix)
    if (root.error) continue
    root.bytes += Math.max(compressedSize, uncompressedSize)
    if (
      root.assets.size >= MAX_ASSETS ||
      root.bytes > MAX_WEB ||
      uncompressedSize > MAX_FILE ||
      compressedSize > MAX_FILE + 65536
    )
      root.error = 'The web content is too large.'
    else if (![0, 8].includes(entry.compressionMethod)) root.error = 'Unsupported asset compression.'
    if (root.error) root.assets.clear()
    else root.assets.set(name, { entry, mime })
  }
  const root = roots.get(web.root())
  if (root?.error) throw new Error(root.error)
  if (!root?.assets.has('index.html')) throw new Error('This IPA has no supported web interface.')
  return root.assets
}

async function contents(zip, entry) {
  const header = await zip.readLocalFileHeaderPromise(entry)
  if (!header.fileName.equals(entry.fileNameRaw) || header.compressionMethod !== entry.compressionMethod)
    return null
  const data = Buffer.alloc(entry.uncompressedSize)
  let offset = 0
  for await (const chunk of await zip.openReadStreamPromise(entry)) {
    if (offset + chunk.length > data.length) return null
    offset += chunk.copy(data, offset)
  }
  return offset === data.length && crc32(data) === entry.crc32 ? data : null
}

// archivePath is selected by the package store. Scripts are returned as bytes only.
async function openWebAssets(archivePath) {
  if (!path.isAbsolute(archivePath)) throw new Error('Expected a local package archive.')
  const stat = await lstat(archivePath)
  if (!stat.isFile() || stat.size > 2048 * MiB) throw new Error('Invalid package archive.')
  const zip = await yauzl.openPromise(archivePath, { autoClose: false, strictFileNames: true })
  let assets
  try {
    assets = await indexWeb(zip)
  } catch (error) {
    zip.close()
    throw error
  }

  // Transfer each read slot directly to the next waiter. Closing cancels the
  // queue and defers closing the zip until all active readers have unwound.
  const queue = []
  let closed = false,
    active = 0
  function close() {
    if (closed) return
    closed = true
    assets.clear()
    for (const wake of queue.splice(0)) wake(false)
    if (!active) zip.close()
  }
  async function read(pathname) {
    const asset = assets.get(relativeName(pathname))
    if (!asset || closed || queue.length >= MAX_QUEUE) return null
    if (active === MAX_READS) {
      const granted = await new Promise((resolve) => queue.push(resolve))
      if (!granted) return null
    } else active++
    try {
      if (closed) return null
      const data = await contents(zip, asset.entry)
      return data && !closed ? { data, mime: asset.mime } : null
    } catch {
      return null
    } finally {
      if (queue.length) queue.shift()(true)
      else {
        active--
        if (!active && closed) zip.close()
      }
    }
  }
  return { read, close }
}

module.exports = { openWebAssets }
