'use strict'

const yauzl = require('yauzl')
const zlib = require('node:zlib')
const pngURL = require('./package-png.cjs')
const readPlist = require('./package-plist.cjs')
const inspectNative = require('./ios-binary.cjs')
const parseImage = require('./arm64-image.cjs')
const checkSupport = require('./arm64-compat.cjs')
const { fileIndex, label, MAX_FILES, MAX_EXPANDED, MiB } = require('./package-files.cjs')
const { createWebDetector, hasWebEntry, isOrdinaryEntry } = require('./web-entry.cjs')

async function contents(zip, entry, limit) {
  if (entry.uncompressedSize > limit || entry.compressedSize > limit + 65536) {
    throw new Error('The app metadata is too large.')
  }
  const stream = await zip.openReadStreamPromise(entry)
  const chunks = []
  let total = 0
  for await (const chunk of stream) {
    if ((total += chunk.length) > limit) throw new Error('The app metadata is too large.')
    chunks.push(chunk)
  }
  const data = Buffer.concat(chunks)
  if (total !== entry.uncompressedSize || zlib.crc32(data) !== entry.crc32) {
    throw new Error('The app metadata is corrupt.')
  }
  return data
}

async function appIcon(zip, root, info, candidates) {
  const base = (value) =>
    value
      .replace(/\.png$/i, '')
      .replace(/~(?:iphone|ipad)$/i, '')
      .replace(/@\dx$/i, '')
  const primary = info.CFBundleIcons?.CFBundlePrimaryIcon
  const names = new Set()
  for (const value of [
    primary?.CFBundleIconFiles,
    primary?.CFBundleIconName,
    info.CFBundleIconFiles,
    info.CFBundleIconFile,
  ]) {
    for (const name of Array.isArray(value) ? value.slice(0, 24) : [value]) {
      if (typeof name === 'string' && name.length < 256) names.add(base(name))
    }
  }
  const ranked = []
  for (const entry of candidates) {
    if (!entry.fileName.startsWith(root)) continue
    const name = entry.fileName.slice(root.length)
    const exact = names.has(base(name))
    if (!exact && !/^(?:app)?icon(?:\d|[-@~.])/i.test(name)) continue
    const rank =
      (exact ? 16 : 0) +
      (/@3x/i.test(name) ? 4 : /@2x/i.test(name) ? 2 : 0) +
      (/60x60/i.test(name) ? 2 : 0) +
      (/~ipad/i.test(name) ? 0 : 1)
    ranked.push({ rank, entry })
  }
  for (const { entry } of ranked.sort((a, b) => b.rank - a.rank).slice(0, 3)) {
    try {
      const icon = pngURL(await contents(zip, entry, MiB))
      if (icon) return icon
    } catch {
      /* Icons are optional. Use the shell's placeholder for malformed images. */
    }
  }
  return null
}

// Give the renderer normalized PNG resources, never guest filesystem access.
// Only a numeric image index and dimensions are exposed to guest code.
async function imageResources(zip, entries, root) {
  const images = []
  let budget = 8 * MiB,
    pixels = 8 * MiB
  for (const entry of entries.values()) {
    if (images.length >= 32 || budget <= 0) break
    const file = entry.fileName.slice(root.length)
    const parts = /^(.+?)(?:@([23])x)?\.png$/i.exec(file)
    if (!parts || parts[1].length > 150 || entry.uncompressedSize > Math.min(budget, MiB)) continue
    budget -= Math.max(16384, entry.uncompressedSize)
    try {
      const data = await contents(zip, entry, MiB)
      const url = pngURL(data)
      if (!url) continue
      const png = Buffer.from(url.split(',')[1], 'base64')
      const width = png.readUInt32BE(16),
        height = png.readUInt32BE(20),
        scale = Number(parts[2]) || 1
      pixels -= width * height
      if (pixels < 0) break
      images.push({ name: parts[1], width: width / scale, height: height / scale, scale, url })
    } catch {
      /* Ignore optional invalid artwork. */
    }
  }
  return images.sort((a, b) => a.scale - b.scale)
}
module.exports = async function inspectIPA(filePath, capture) {
  const options = { autoClose: false, strictFileNames: true }
  const zip = Buffer.isBuffer(filePath)
    ? await yauzl.fromBufferPromise(filePath, options)
    : await yauzl.openPromise(filePath, options)
  try {
    const entries = fileIndex()
    const icons = []
    const web = createWebDetector()
    const topLevel = new Map()
    const bundles = new Set()
    let unambiguous = true,
      retained = 0
    let safeWebFiles = true
    let metadata,
      expanded = 0
    if (zip.entryCount > MAX_FILES) throw new Error('This IPA contains too many files.')
    for await (const entry of zip.eachEntry()) {
      if (entry.isEncrypted()) throw new Error('Encrypted ZIP entries are unsupported.')
      if ((expanded += entry.uncompressedSize) > MAX_EXPANDED) throw new Error('This IPA is too large.')
      const name = entries.add(entry.fileName, entry.fileName.endsWith('/'))
      const bundle = /^(Payload\/[^/]+\.app\/)(.*)$/i.exec(entry.fileName)
      if (bundle && unambiguous) {
        bundles.add(bundle[1])
        if (bundles.size > 1) unambiguous = false
        if (bundle[2] && !bundle[2].includes('/')) {
          const key = bundle[2].normalize('NFC').toLowerCase()
          // The executable can precede Info.plist. Limit retained ZIP records,
          // including potentially large comments, until we know its exact name.
          retained += entry.fileNameLength + entry.fileCommentLength + entry.extraFieldLength
          if (topLevel.has(key) || topLevel.size >= 16384 || retained > 8 * MiB) unambiguous = false
          else topLevel.set(key, entry)
        }
      }
      if (!isOrdinaryEntry(entry)) safeWebFiles = false
      else if (entry.uncompressedSize && !entry.fileName.endsWith('/')) web.add(entry.fileName)
      if (/^Payload\/[^/]+\.app\/Info\.plist$/.test(name)) {
        if (metadata) throw new Error('The IPA contains more than one main app.')
        metadata = entry
      }
      if (/^Payload\/[^/]+\.app\/[^/]+\.png$/i.test(name) && icons.length < 512) icons.push(entry)
    }
    if (!metadata) throw new Error('Missing Payload/<app>.app/Info.plist in this IPA.')
    const info = readPlist(await contents(zip, metadata, 2 * MiB))
    const id = info.CFBundleIdentifier
    if (typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,254}$/.test(id)) {
      throw new Error('The IPA has no valid bundle identifier.')
    }
    const root = metadata.fileName.slice(0, -'Info.plist'.length)
    const capabilities = info.UIRequiredDeviceCapabilities
    const arch = ['arm64', 'armv7', 'armv6'].find((arch) =>
      Array.isArray(capabilities) ? capabilities.includes(arch) : capabilities?.[arch] === true,
    )
    const files = entries.result()
    const webApp = safeWebFiles && !!web.root()
    const executable = info.CFBundleExecutable
    const candidate =
      safeWebFiles &&
      unambiguous &&
      bundles.size === 1 &&
      bundles.has(root) &&
      typeof executable === 'string' &&
      executable.length <= 255 &&
      !/[\\/:]/.test(executable)
        ? topLevel.get(executable.normalize('NFC').toLowerCase())
        : undefined
    const native = await inspectNative(
      zip,
      candidate && candidate.fileName === root + executable ? candidate : null,
      info,
      metadata,
    )
    let arm64
    if (native?.status === 'modern' && native.cpu === 'arm64' && candidate) {
      try {
        const binary = await contents(zip, candidate, 32 * MiB)
        const image = parseImage(binary)
        arm64 = checkSupport(image)
        if (arm64.status === 'candidate' && zip.fileSize > 128 * MiB)
          arm64 = {
            ...arm64,
            status: 'unsupported',
            reason: 'This ARM64 runtime accepts IPA files up to 128 MB.',
          }
        if (arm64.status === 'candidate' && typeof capture === 'function')
          capture({ binary, image, artwork: await imageResources(zip, topLevel, root) })
      } catch (error) {
        arm64 =
          error.code === 'IFAKEOS_SWIFTUI'
            ? checkSupport({ libraries: error.libraries })
            : {
                status: 'unsupported',
                frameworks: [],
                reason: 'The ARM64 runtime can’t load this executable format.',
              }
      }
    }
    return {
      id,
      name:
        label(info.CFBundleDisplayName) ||
        label(info.CFBundleName) ||
        label(root.split('/')[1].slice(0, -4)) ||
        id,
      version: label(info.CFBundleShortVersionString) || label(info.CFBundleVersion) || 'Unknown',
      description: label(info.NSHumanReadableCopyright, 1024),
      author: label(info.CFBundleGetInfoString),
      architecture: arch || '',
      minOS: label(info.MinimumOSVersion),
      ...(native ? { native } : {}),
      ...(arm64 ? { arm64 } : {}),
      webApp,
      ...(!webApp && hasWebEntry(files.files) ? { webRejected: true } : {}),
      icon: await appIcon(zip, root, info, icons),
      ...files,
    }
  } finally {
    zip.close()
  }
}
