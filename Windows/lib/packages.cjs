'use strict'

const path = require('node:path')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const { pipeline } = require('node:stream/promises')
const { createHash, randomUUID } = require('node:crypto')
const inspectIPA = require('./package-ipa.cjs')
const inspectDeb = require('./package-deb.cjs')
const { validTheme } = require('./package-theme.cjs')
const { label, MiB } = require('./package-files.cjs')
const { hasWebEntry } = require('./web-entry.cjs')

const MAX_ARCHIVE = 2048 * MiB
const digestPattern = /^[a-f0-9]{64}$/

async function readPackage(filePath, staging, expected) {
  const type = path.extname(filePath).toLowerCase().slice(1)
  if (type !== 'deb' && type !== 'ipa') throw new Error('Choose an .ipa or .deb file.')
  const stat = await fsp.stat(filePath)
  if (!stat.isFile() || !stat.size || stat.size > MAX_ARCHIVE) {
    throw new Error('Choose a nonempty local package file up to 2 GiB.')
  }
  const hash = createHash('sha256')
  const input = fs.createReadStream(filePath, { end: stat.size - 1 })
  if (staging) {
    input.on('data', (chunk) => hash.update(chunk))
    await pipeline(input, fs.createWriteStream(staging, { flags: 'wx', mode: 0o600 }))
  } else {
    for await (const chunk of input) hash.update(chunk)
  }
  const sha256 = hash.digest('hex')
  if (input.bytesRead !== stat.size || (expected !== undefined && sha256 !== expected)) {
    throw new Error('This file changed. Preview it again before installing.')
  }
  let metadata
  try {
    metadata = await (type === 'ipa' ? inspectIPA : inspectDeb)(staging || filePath)
  } catch (error) {
    throw new Error('Cannot read this ' + type.toUpperCase() + '. ' + label(error.message, 200))
  }
  return {
    ...metadata,
    type,
    fileName: label(path.basename(filePath), 255),
    size: stat.size,
    sha256,
    installedAt: null,
  }
}

// Each install keeps the original archive inert. No package-provided path, link,
// executable, installer script or certificate is passed to the operating system.
function createPackageStore(dataDir) {
  if (!path.isAbsolute(dataDir)) throw new Error('Package storage needs an absolute directory.')
  const key = (id) => createHash('sha256').update(id).digest('hex')
  const descriptor = (hash) => path.join(dataDir, hash + '.json')
  const archive = (sha) => path.join(dataDir, sha + '.archive')
  const temporary = () => path.join(dataDir, randomUUID() + '.tmp')
  const discard = (file) => fsp.rm(file, { force: true })
  // Cache an absent executable too. Older installed manifests did not record
  // this optional field. Inspect each legacy archive at most once per session.
  const nativeCache = new Map()

  async function load(hash) {
    const file = descriptor(hash)
    try {
      if ((await fsp.stat(file)).size > 16 * MiB) return null
      const item = JSON.parse(await fsp.readFile(file, 'utf8'))
      if (
        !item ||
        typeof item.id !== 'string' ||
        key(item.id) !== hash ||
        !digestPattern.test(item.sha256) ||
        typeof item.sha256 !== 'string' ||
        !['ipa', 'deb'].includes(item.type) ||
        !Array.isArray(item.files) ||
        !Number.isSafeInteger(item.size) ||
        typeof item.installedAt !== 'string'
      )
        return null
      if ((await fsp.stat(archive(item.sha256))).size !== item.size) return null
      if (item.type !== 'deb' || !validTheme(item.themeIcons)) delete item.themeIcons
      return item
    } catch (error) {
      if (error.code === 'ENOENT' || error instanceof SyntaxError) return null
      throw error
    }
  }

  async function list() {
    const items = []
    for (const name of await fsp.readdir(dataDir)) {
      if (!/^[a-f0-9]{64}\.json$/.test(name)) continue
      const item = await load(name.slice(0, -5))
      if (
        item?.type === 'ipa' &&
        (!item.native || (item.native.status === 'modern' && item.native.cpu === 'arm64' && !item.arm64))
      ) {
        if (!nativeCache.has(item.sha256)) {
          const metadata = await inspectIPA(archive(item.sha256)).catch(() => null)
          nativeCache.set(
            item.sha256,
            metadata?.id === item.id ? { native: metadata.native, arm64: metadata.arm64 } : undefined,
          )
        }
        const details = nativeCache.get(item.sha256)
        if (details?.native) item.native = details.native
        if (details?.arm64) item.arm64 = details.arm64
      }
      // Old manifests contain a limited name index. Launch always validates
      // the full archive, including entry types, bounds and the main bundle.
      if (item?.type === 'ipa' && !item.webRejected && !item.webApp) {
        item.webApp = hasWebEntry(item.files)
      }
      if (item) items.push(item)
    }
    return items.sort((a, b) => b.installedAt.localeCompare(a.installedAt))
  }

  async function install(filePath, expectedSha256) {
    const staging = temporary(),
      next = temporary()
    try {
      const item = await readPackage(filePath, staging, expectedSha256)
      item.installedAt = new Date().toISOString()
      const hash = key(item.id)
      const previous = await load(hash)
      await fsp.writeFile(next, JSON.stringify(item), { flag: 'wx', mode: 0o600 })
      await fsp.rename(staging, archive(item.sha256))
      try {
        // The manifest rename is the commit point. Failed updates keep the old version.
        await fsp.rename(next, descriptor(hash))
      } catch (error) {
        if (previous?.sha256 !== item.sha256) await discard(archive(item.sha256))
        throw error
      }
      if (previous && previous.sha256 !== item.sha256) {
        nativeCache.delete(previous.sha256)
        await discard(archive(previous.sha256))
      }
      if (item.type === 'ipa') nativeCache.set(item.sha256, { native: item.native, arm64: item.arm64 })
      return item
    } finally {
      await Promise.all([discard(staging), discard(next)])
    }
  }

  async function remove(id) {
    const hash = key(id)
    const item = await load(hash)
    if (!item) return false
    await discard(archive(item.sha256))
    await discard(descriptor(hash))
    nativeCache.delete(item.sha256)
    return true
  }

  // Read a single bounded snapshot. Match its digest and freshly parsed bundle
  // against the installed record before passing bytes to the isolated worker.
  async function arm64Image(sha) {
    if (typeof sha !== 'string' || !digestPattern.test(sha)) throw Error('Invalid archive.')
    const item = (await list()).find((p) => p.sha256 === sha && p.type === 'ipa')
    if (item?.arm64?.status !== 'candidate') throw Error('This app requires unsupported iOS features.')
    if (item.size > 128 * MiB) throw Error('The ARM64 runtime supports archives up to 128 MB.')
    const file = await fsp.readFile(archive(sha))
    if (createHash('sha256').update(file).digest('hex') !== sha)
      throw Error('The installed file changed. Reinstall the IPA.')
    let result
    const checked = await inspectIPA(file, (value) => {
      result = value
    })
    if (!result || checked.id !== item.id || checked.arm64?.status !== 'candidate')
      throw Error('Couldn’t verify the app.')
    return result
  }
  // Limit concurrent archive work and serialize updates from different app views.
  let queue = Promise.resolve()
  function serialize(fn) {
    return (...args) => {
      const operation = queue.then(async () => {
        await fsp.mkdir(dataDir, { recursive: true, mode: 0o700 })
        return fn(...args)
      })
      queue = operation.catch(() => {})
      return operation
    }
  }
  return {
    inspect: serialize((filePath) => readPackage(filePath)),
    install: serialize(install),
    list: serialize(list),
    arm64Image: serialize(arm64Image),
    remove: serialize(remove),
  }
}

module.exports = { createPackageStore }
