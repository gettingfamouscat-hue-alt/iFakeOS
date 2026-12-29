'use strict'

const fs = require('node:fs/promises')
const { createReadStream } = require('node:fs')
const { createHash, randomUUID } = require('node:crypto')
const { gzip, gunzip } = require('node:zlib')
const { promisify } = require('node:util')
const { join } = require('node:path')
const { label, MiB } = require('./package-files.cjs')

const compress = promisify(gzip)
const expand = promisify(gunzip)
const maxIndex = 20 * MiB
const maxPackage = 128 * MiB
const snapshot = 'catalog.json.gz'
const pageSize = 40
const hashPattern = /^[a-f0-9]{64}$/
const feeds = new Map([
  ['BigBoss', ['https://cydia.olsro.fr/bigboss/Packages.gz', /^debs\/[\w.+~-]+\.deb$/]],
  ['Chariz', ['https://repo.chariz.com/Packages', /^debs\/(?:[\w-]+\/)?[\w.+~-]+\.deb$/]],
  ['Havoc', ['https://havoc.app/Packages', /^api\/download\/package\/[a-f0-9]{24}\/[\w.+~-]+\.deb$/]],
  ['Sileo', ['https://repo.getsileo.app/Packages', /^pool\/[\w.+~-]+\.deb$/]],
  ['Zebra', ['https://getzbra.com/repo/Packages', /^pool\/[\w.+~-]+\.deb$/]],
  [
    'AltStore',
    ['https://cdn.altstore.io/file/altstore/apps.json', /^apps\/(?:altstore|delta|clip)\/[\d_]+\.ipa$/],
  ],
])
// These data-only packages enable features implemented by iFakeOS itself.
const studioPackages = [
  ['Home', 'Choose a Home Screen grid, resize and reshape icons, and customize labels and widgets.'],
  ['Dock', 'Adjust the Dock style, tint, size and blur, and choose a fifth action.'],
  ['Lock', 'Choose a clock style, date, colors and shortcuts for the Lock Screen.'],
  ['Control', 'Customize Control Center colors, button shapes and shortcuts.'],
  ['Color', 'Change the accent, wallpaper, status bar colors and icon colors.'],
].map(([area, description]) => ({
  id: 'app.ifakeos.' + area.toLowerCase() + 'studio',
  name: area + ' Studio',
  description,
}))
const examples = [
  ['example.ifakeos.hue', 'Hue', 'ipa', 'Apps'],
  ['app.ifakeos.counter', 'Counter', 'ipa', 'Apps'],
  ['app.ifakeos.rally', 'Rally', 'ipa', 'Apps'],
  ['com.example.theme', 'Sample Theme', 'deb', 'Themes'],
  ...studioPackages.map(({ id, name }) => [id, name, 'deb', 'Tweaks']),
]
const versions = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
// The same checks run on incoming feeds and stored listings. Include names,
// IDs and filenames because some older repositories omit the description.
const restricted = [
  /porn|xxx|nsfw|\bsex\b|sex(?:y|ual|ting)|adult.only|18\+|18plus|xvideos|xhamster|xnxx|redtube|onlyfans|chaturbate|hentai|playboy|erotic|nud(?:e|ity)|fetish|babes\b|\bhot(?:ness)?\b/i,
  /grindr|tinder|okcupid|bumble.?dat|badoo|dating.app|hook.?up.app/i,
  /gambl|casino|black.?jack|poker|slot.?machine|roulette|sports.?bet|betting|lottery|lotto\b|sportsbook|jackpot|wager|betfair|scratch.?card|winforlife|baccarat/i,
  /alcohol|beer|liquor|cocktail|vodka|whisk(?:e)?y|tequila|jack.?daniels|drunk|tobacco|cigar|smok(?:eshop|ing)|vap(?:e|ing|orizer)|nicotine|hookah|cannabis|marijuana|weed\b|cocaine/i,
  /parental|screen.?time|bypass|passcode|key.?log|ikeyguard|crack|phish|brute.?force|spyware|ownspy|mspy\b|\bspy(?:key|cam)|steal(?:er|ing)|password|exploit|malware|credential|hijack|0day|wifi.?key|\bi?wpa\b|万能钥匙|群控|spoof|caller.?id.?faker|(?:location|gps).?faker|find.my.friends|piratebay|\bhacks?\b/i,
]
function excluded(...fields) {
  const text = fields.join(' ').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
  return restricted.some((pattern) => pattern.test(text))
}

// Only relative paths matching this specific repository's package layout
// survive. Never fetch a URL passed by the renderer, a depiction, or a redirect.
function downloadURL(item) {
  const feed = feeds.get(item.source)
  if (!feed || !hashPattern.test(item.sha256) || !item.size || item.size > maxPackage) return
  if (typeof item.filename !== 'string' || item.filename.length > 400 || !feed[1].test(item.filename)) return
  return new URL(item.filename, feed[0]).href
}

async function request(url, max, timeout) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(timeout) })
  if (
    response.status !== 200 ||
    response.redirected ||
    !response.body ||
    Number(response.headers.get('content-length')) > max
  ) {
    await response.body?.cancel()
    throw Error('The source is unavailable or exceeded the download limit.')
  }
  return response.body
}

async function fetchFeed([source, [url]]) {
  const chunks = []
  let size = 0
  for await (const chunk of await request(url, maxIndex, 20000)) {
    if ((size += chunk.length) > maxIndex) throw Error('Index exceeds the size limit.')
    chunks.push(chunk)
  }
  let data = Buffer.concat(chunks)
  if (data[0] === 31 && data[1] === 139) data = await expand(data, { maxOutputLength: maxIndex })
  const text = data.toString('utf8')
  const rows = new Map()
  function add(fields) {
    const item = normalize({ ...fields, source })
    if (!item) return
    const prior = rows.get(item.id)
    if (!prior || versions.compare(item.version, prior.version) > 0) rows.set(item.id, item)
  }
  if (source === 'AltStore') {
    const base = new URL('.', url).href
    for (const app of JSON.parse(text).apps) {
      if (
        app.beta ||
        app.patreon ||
        app.price ||
        !/^com\.rileytestut\.(AltStore|Delta|Clip)$/.test(app.bundleIdentifier)
      )
        continue
      const stable = app.versions.filter(
        (v) => !v.beta && !v.patreon && !v.price && /^[\d.]+$/.test(v.version),
      )
      const release =
        stable.find((v) => hashPattern.test(v.sha256) && v.downloadURL?.startsWith(base)) || stable[0]
      if (!release) continue
      add({
        id: app.bundleIdentifier,
        name: app.name,
        section: 'Apps',
        version: release.version,
        size: release.size,
        filename: release.downloadURL?.startsWith(base) ? release.downloadURL.slice(base.length) : '',
        sha256: release.sha256,
      })
    }
  } else {
    for (const stanza of text.split(/\r?\n\r?\n/)) {
      const f = Object.create(null)
      for (const field of stanza.replace(/\r?\n[ \t]+/g, ' ').matchAll(/^([\w-]+):[ \t]*(.*)$/gm))
        f[field[1].toLowerCase()] = field[2].trim()
      if (!f.package || excluded(f.package, f.name, f.description, f.section, f.tag, f.filename))
        continue
      const paid =
        /commercial|paid|purchase/i.test(f.tag) || (f.price && !/^(free|0(?:\.0+)?)$/i.test(f.price))
      add({
        id: f.package,
        name: f.name || f.package,
        section: f.section || 'Other',
        version: f.version,
        size: Number(f.size),
        filename: !paid && f.filename?.replace(/^\.\//, ''),
        sha256: f.sha256?.toLowerCase(),
      })
    }
  }
  if (!rows.size || rows.size > 20000) throw Error('Invalid index.')
  return [...rows.values()]
}

// Revalidate both the bundled snapshot and the writable cache. Keep facts
// only, excluding descriptions, user-generated HTML and author addresses.
function normalize(row) {
  const { source, id, size, filename, sha256 } = row
  if (!feeds.has(source) || typeof id !== 'string' || !/^[\w][\w.+-]{0,254}$/.test(id)) return
  const name = label(row.name, 120),
    section = label(row.section, 64),
    version = label(row.version, 96)
  if (!name || !version || excluded(name, id, section, filename)) return
  const item = { source, id, name, version, section, size: Number.isSafeInteger(size) && size > 0 ? size : 0 }
  if (typeof sha256 === 'string' && downloadURL({ ...item, filename, sha256 }))
    Object.assign(item, { filename, sha256 })
  return item
}

async function readIndex(file) {
  try {
    if ((await fs.stat(file)).size > maxIndex) return
    const index = JSON.parse(await expand(await fs.readFile(file), { maxOutputLength: maxIndex }))
    if (
      !Array.isArray(index.rows) ||
      index.rows.length > 50000 ||
      !Number.isFinite(Date.parse(index.updatedAt))
    )
      return
    const rows = index.rows.map(normalize).filter(Boolean)
    if (rows.length) return { rows, updatedAt: index.updatedAt }
  } catch {
    /* A missing or damaged cache falls back to the bundled snapshot. */
  }
}

async function update(destination, old = { rows: [], updatedAt: null }) {
  const results = await Promise.allSettled([...feeds].map(fetchFeed))
  const failed = [...feeds.keys()].filter((_, i) => results[i].status === 'rejected')
  const rows = old.rows.filter((row) => failed.includes(row.source))
  for (const result of results) if (result.status === 'fulfilled') rows.push(...result.value)
  if (!rows.length) throw Error('No package sources responded. Check your connection.')
  const index = { rows, updatedAt: failed.length === feeds.size ? old.updatedAt : new Date().toISOString() }
  if (failed.length < feeds.size) {
    const tmp = destination + '.' + randomUUID() + '.tmp'
    try {
      await fs.writeFile(tmp, await compress(JSON.stringify(index)), { flag: 'wx' })
      await fs.rename(tmp, destination)
    } finally {
      await fs.rm(tmp, { force: true })
    }
  }
  return {
    index,
    summary: {
      count: rows.length,
      updatedAt: index.updatedAt,
      failed,
      sources: [...new Set(rows.map((r) => r.source))],
    },
  }
}

async function generateSnapshot(destination) {
  return (await update(destination)).summary
}

async function cached(file, item) {
  try {
    if ((await fs.stat(file)).size !== item.size) return false
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(file, { end: item.size - 1 })) hash.update(chunk)
    return hash.digest('hex') === item.sha256
  } catch {
    return false
  }
}

async function download(item, url, file) {
  const tmp = file + '.' + randomUUID() + '.tmp'
  try {
    const body = await request(url, item.size, 60000)
    const hash = createHash('sha256')
    let size = 0
    const output = await fs.open(tmp, 'wx', 0o600)
    try {
      for await (const chunk of body) {
        if ((size += chunk.length) > item.size) throw Error('Unexpected package size.')
        hash.update(chunk)
        await output.writeFile(chunk)
      }
    } finally {
      await output.close()
    }
    if (size !== item.size || hash.digest('hex') !== item.sha256)
      throw Error('Package integrity check failed.')
    await fs.rename(tmp, file)
  } catch {
    throw Error('Could not verify this download. Refresh the sources and try again.')
  } finally {
    await fs.rm(tmp, { force: true })
  }
}

function createCatalog({ cacheDir, examplesDir, isOnline }) {
  const file = join(cacheDir, snapshot)
  const entries = new Map(),
    pending = new Map()
  let index, loading, refreshing
  async function populate(data) {
    const local = []
    for (const [id, name, type, section] of examples) {
      const filePath = join(examplesDir, name + '.' + type)
      const stat = await fs.stat(filePath).catch(() => null)
      if (stat?.isFile())
        local.push({ id, name, section, source: 'Bundled', version: '1.0', size: stat.size, type, filePath })
    }
    index = data
    entries.clear()
    for (const row of [...local, ...data.rows]) {
      const { id, name, source, version, section, size } = row
      const key = [source, id, version].join(':')
      const type = row.type || (source === 'AltStore' ? 'ipa' : 'deb')
      const bundled = source === 'Bundled'
      const item = {
        key,
        id,
        name,
        source,
        version,
        section,
        size,
        type,
        bundled,
        available: bundled || !!downloadURL(row),
      }
      entries.set(key, { row, item, text: [name, id, source, section].join(' ').toLowerCase() })
    }
  }
  async function load() {
    const data = (await readIndex(file)) || (await readIndex(join(__dirname, '..', 'assets', snapshot)))
    await populate(data || { rows: [], updatedAt: null })
  }
  function ready() {
    return (loading ||= load())
  }
  async function search(query, filter = 'All', page = 0) {
    await ready()
    const q = label(query, 100).toLowerCase()
    const terms = q.split(/\s+/)
    const subset = label(filter, 50).toLowerCase()
    page = Number.isSafeInteger(page) && page >= 0 ? page : 0
    const hits = []
    for (const { item, text } of entries.values()) {
      if (subset !== 'all' && subset !== item.type && subset !== item.source.toLowerCase()) continue
      if (q && !terms.every((term) => text.includes(term))) continue
      const name = item.name.toLowerCase()
      const rank = !q
        ? item.bundled
          ? 0
          : item.available
            ? 1
            : 2
        : name === q || item.id.toLowerCase() === q
          ? 0
          : name.startsWith(q)
            ? 1
            : 2
      hits.push({ rank, item })
    }
    hits.sort((a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name))
    const items = hits.slice(page * pageSize, (page + 1) * pageSize).map((hit) => ({ ...hit.item }))
    return {
      items,
      total: hits.length,
      page,
      pageSize,
      updatedAt: index.updatedAt,
      sources: [...new Set([...entries.values()].map((e) => e.item.source))],
    }
  }
  async function refresh() {
    await ready()
    if (!isOnline()) throw Error('Connect to refresh package sources.')
    if (!refreshing)
      refreshing = (async () => {
        await fs.mkdir(cacheDir, { recursive: true })
        const result = await update(file, index)
        await populate(result.index)
        return result.summary
      })().finally(() => {
        refreshing = null
      })
    return refreshing
  }
  async function prepare(key) {
    await ready()
    const found = entries.get(key)
    if (!found || typeof key !== 'string') throw Error('Choose a current catalog entry.')
    const { row, item } = found
    const { id, sha256 } = row
    if (item.bundled) {
      if (!(await fs.stat(row.filePath).catch(() => null))?.isFile()) throw Error('This example is missing.')
      return { filePath: row.filePath, id }
    }
    const url = downloadURL(row)
    if (!url) throw Error('This listing is for reference only.')
    const filePath = join(cacheDir, sha256 + '.' + item.type)
    if (!(await cached(filePath, row))) {
      if (!isOnline()) throw Error('Connect to download this package.')
      await fs.mkdir(cacheDir, { recursive: true })
      if (!pending.has(sha256))
        pending.set(
          sha256,
          download(row, url, filePath).finally(() => pending.delete(sha256)),
        )
      await pending.get(sha256)
    }
    return { filePath, id, sha256 }
  }
  return { search, refresh, prepare }
}

module.exports = { createCatalog, generateSnapshot, studioPackages }
