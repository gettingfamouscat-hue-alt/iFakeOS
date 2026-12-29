import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex } from '@noble/hashes/utils'
import type { CatalogItem, CatalogResult, Manifest } from '../src/common'
import { catalogURL, hueURL, themeURL, studioPackages } from './embedded'
import { gzipData, readDeb, readIPA } from './archives'

const MiB = 1024 * 1024
const digest = (data: Uint8Array) => bytesToHex(sha256(data))
function embedded(url: string) {
  const raw = atob(url.slice(url.indexOf(',') + 1))
  const data = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) data[i] = raw.charCodeAt(i)
  return data
}
const hue = embedded(hueURL),
  theme = embedded(themeURL)
const hueHash = digest(hue)
const examples = [
  { id: 'example.ifakeos.hue', name: 'Hue', type: 'ipa', section: 'Apps', bytes: hue },
  { id: 'com.example.theme', name: 'Sample Theme', type: 'deb', section: 'Themes', bytes: theme },
  ...studioPackages.map(({ id, name, url }) => ({
    id,
    name,
    type: 'deb' as const,
    section: 'Tweaks',
    bytes: embedded(url),
  })),
] as const

// Keep large archives separate from the manifests so listing the library
// never loads all imported files into WebView memory.
function transaction<T>(
  mode: IDBTransactionMode,
  run: (items: IDBObjectStore, files: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open('ifakeos-packages', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('items', { keyPath: 'id' })
      request.result.createObjectStore('archives')
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction(['items', 'archives'], mode)
      let result: IDBRequest<T>
      tx.onabort = () => {
        db.close()
        reject(tx.error || Error('Package storage unavailable.'))
      }
      tx.oncomplete = () => {
        db.close()
        resolve(result.result)
      }
      try {
        result = run(tx.objectStore('items'), tx.objectStore('archives'))
      } catch (error) {
        tx.abort()
        reject(error)
      }
    }
  })
}

let review: { item: Manifest; bytes: ArrayBuffer } | undefined
let selection = 0
async function inspect(file: File): Promise<Manifest> {
  const generation = ++selection
  review = undefined
  const type = file.name.toLowerCase().endsWith('.ipa')
    ? 'ipa'
    : file.name.toLowerCase().endsWith('.deb')
      ? 'deb'
      : null
  if (!type) throw Error('Choose an IPA or DEB package.')
  if (!file.size || file.size > 96 * MiB) throw Error('Choose a package up to 96 MiB.')
  const bytes = await file.arrayBuffer()
  if (bytes.byteLength !== file.size || generation !== selection) throw Error('Select the package again.')
  const data = new Uint8Array(bytes)
  const sha256 = digest(data)
  const details = type === 'ipa' ? readIPA(data, sha256 === hueHash).manifest : readDeb(data)
  const item: Manifest = {
    ...details,
    type,
    sha256,
    size: file.size,
    installedAt: null,
    fileName: file.name.replace(/[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 255),
  }
  review = { item, bytes }
  return { ...item }
}
async function install(hash: string): Promise<Manifest> {
  if (!review || review.item.sha256 !== hash) throw Error('Select the package again before installing.')
  const current = review
  const item = { ...current.item, installedAt: new Date().toISOString() }
  await transaction('readwrite', (items, files) => {
    files.put(current.bytes, item.id)
    return items.put(item)
  })
  if (review === current) review = undefined
  return item
}
async function list(): Promise<Manifest[]> {
  const rows: Manifest[] = await transaction('readonly', (items) => items.getAll())
  return rows
    .map((item) => ({ ...item, webApp: item.id === 'example.ifakeos.hue' && item.sha256 === hueHash }))
    .sort((a, b) => (b.installedAt || '').localeCompare(a.installedAt || ''))
}
async function remove(id: string): Promise<boolean> {
  const previous = await transaction('readwrite', (items, files) => {
    const found = items.count(id)
    items.delete(id)
    files.delete(id)
    return found
  })
  return !!previous
}

// The only runnable preview comes from the application's own embedded asset.
// Never use HTML or JavaScript from the user's imported archive, even if its ID matches.
export async function bundledWebPage(hash: string): Promise<string> {
  if (hash === hueHash && (await list()).some((item) => item.sha256 === hash && item.webApp)) {
    const html = readIPA(hue, true).html
    if (html) return html
  }
  throw Error('Web preview is available only for the bundled Hue example.')
}

type SnapshotRow = Pick<CatalogItem, 'source' | 'name' | 'id' | 'version' | 'size' | 'section'>
type Index = { rows: CatalogItem[]; updatedAt: string | null; sources: string[] }
let catalog: Index | undefined
function loadIndex(): Index {
  if (catalog) return catalog
  const zip = embedded(catalogURL)
  const data = zip[0] === 31 ? gzipData(zip, 12 * MiB) : zip
  const snapshot: { rows: SnapshotRow[]; updatedAt: string | null } = JSON.parse(
    new TextDecoder().decode(data),
  )
  const rows: CatalogItem[] = examples.map(({ name, id, type, section, bytes }) => ({
    key: 'Bundled:' + id,
    id,
    name,
    type,
    section,
    version: '1.0',
    size: bytes.length,
    source: 'Bundled',
    available: true,
    bundled: true,
  }))
  for (const { source, id, name, section, version, size } of snapshot.rows) {
    rows.push({
      key: source + ':' + id + ':' + version,
      source,
      id,
      name,
      section,
      version,
      size,
      type: source === 'AltStore' ? 'ipa' : 'deb',
      available: false,
      bundled: false,
    })
  }
  const sources = [...new Set(rows.map((row) => row.source))]
  rows.sort((a, b) => Number(b.bundled) - Number(a.bundled) || a.name.localeCompare(b.name))
  return (catalog = { rows, sources, updatedAt: snapshot.updatedAt })
}
async function searchPackages(query: string, filter = 'All', page = 0): Promise<CatalogResult> {
  const { rows, sources, updatedAt } = loadIndex()
  const q = query.trim().slice(0, 100).toLowerCase(),
    terms = q.split(/\s+/),
    scope = filter.toLowerCase()
  const exact: CatalogItem[] = [],
    prefix: CatalogItem[] = [],
    rest: CatalogItem[] = []
  for (const row of rows) {
    if (scope !== 'all' && scope !== row.source.toLowerCase() && scope !== row.type) continue
    if (!q) {
      rest.push(row)
      continue
    }
    const name = row.name.toLowerCase()
    if (name === q || row.id.toLowerCase() === q) exact.push(row)
    else if (name.startsWith(q)) prefix.push(row)
    else {
      const text = [name, row.id, row.source, row.section].join(' ').toLowerCase()
      if (terms.every((term) => text.includes(term))) rest.push(row)
    }
  }
  const matches = [...exact, ...prefix, ...rest]
  const pageSize = 40
  page = Number.isSafeInteger(page) && page >= 0 ? page : 0
  return {
    items: matches.slice(page * pageSize, (page + 1) * pageSize),
    total: matches.length,
    page,
    pageSize,
    sources,
    updatedAt,
  }
}
async function refreshPackages() {
  catalog = undefined
  const { rows, sources, updatedAt } = loadIndex()
  return { count: rows.length, updatedAt, sources, failed: [] as string[] }
}
async function reviewPackage(key: string) {
  const example = examples.find((item) => key === 'Bundled:' + item.id)
  if (!example) throw Error('Choose a local file to review this listing.')
  return inspect(new File([example.bytes.buffer], example.name + '.' + example.type))
}

export const iosPackages = { inspect, install, list, remove, searchPackages, refreshPackages, reviewPackage }
