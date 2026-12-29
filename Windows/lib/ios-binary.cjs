'use strict'

const { crc32 } = require('node:zlib')
const { MiB } = require('./package-files.cjs')

const ARM = 12
const ARM64 = 0x0100000c
const FAT = 0xcafebabe
const FAT64 = 0xcafebabf
const MAX_BINARY = 256 * MiB
const unsupported = () => ({ cpu: '', minOS: '', status: 'unsupported' })

function check(condition) {
  if (!condition) throw Error('Unsupported Mach-O metadata.')
}

// Sequential ZIP reads. Retain only the architecture table, one slice's load
// commands and one stream chunk. Skipped bytes still contribute to the CRC.
function reader(stream, entry) {
  const chunks = stream[Symbol.asyncIterator]()
  let end = 0,
    crc = 0,
    chunk = Buffer.alloc(0)
  async function read(offset, size) {
    check(offset >= end - chunk.length && offset + size <= entry.uncompressedSize)
    const result = Buffer.alloc(size)
    for (let written = 0; written < size;) {
      const start = offset + written
      if (start >= end) {
        const next = await chunks.next()
        check(!next.done && next.value.length)
        chunk = next.value
        end += chunk.length
        check(end <= entry.uncompressedSize)
        crc = crc32(chunk, crc)
      } else {
        written += chunk.copy(result, written, start - end + chunk.length)
      }
    }
    return result
  }
  async function finish() {
    await read(entry.uncompressedSize - 1, 1)
    check((await chunks.next()).done && crc === entry.crc32)
  }
  return { read, finish }
}

async function slices(read, length) {
  const first = await read(0, 8)
  const magic = first.readUInt32BE()
  if (magic !== FAT && magic !== FAT64) return [{ offset: 0, size: length, first }]
  const wide = magic === FAT64
  const count = first.readUInt32BE(4),
    stride = wide ? 32 : 20
  check(count && count <= 16)
  const table = await read(8, count * stride)
  const entries = [],
    seen = new Set()
  for (let i = 0; i < table.length; i += stride) {
    const word = (n) => table.readUInt32BE(i + n)
    const cpu = word(0),
      subtype = word(4)
    const id = cpu + ':' + (subtype & 0xffffff)
    check(!seen.has(id))
    seen.add(id)
    // The size limit makes a nonzero high half of a 64-bit field invalid.
    if (wide) check(!word(8) && !word(16) && !word(28))
    const offset = word(wide ? 12 : 8),
      size = word(wide ? 20 : 12),
      align = word(wide ? 24 : 16)
    check(align <= 28 && offset % 2 ** align === 0 && size >= 28 && offset + size <= length)
    entries.push({ cpu, subtype, offset, size })
  }
  let end = 8 + table.length
  for (const entry of entries.sort((a, b) => a.offset - b.offset)) {
    check(entry.offset >= end)
    end = entry.offset + entry.size
  }
  return entries
}

// Apple mach-o/loader.h. Only 32-bit ARMv6 and ARMv7 device executables with
// an old-style startup thread can be candidates. No binary data is rewritten.
async function inspectSlice(read, slice) {
  const { offset, size } = slice
  const first = slice.first || (await read(offset, 8))
  const cpu = first.readUInt32LE(4),
    wide = cpu === ARM64
  const headerSize = wide ? 32 : 28
  check((wide || cpu === ARM) && first.readUInt32LE() === (wide ? 0xfeedfacf : 0xfeedface))
  check(size >= headerSize)
  const header = await read(offset + 8, headerSize - 8)
  const subtype = header.readUInt32LE()
  if (!slice.first) check(cpu === slice.cpu && subtype === slice.subtype)
  const name = wide ? 'arm64' : subtype === 6 ? 'armv6' : subtype === 9 ? 'armv7' : ''
  check(name && header.readUInt32LE(4) === 2) // MH_EXECUTE
  if (wide) check((subtype & 0xffffff) <= 2 && header.readUInt32LE(20) === 0)
  const count = header.readUInt32LE(8),
    bytes = header.readUInt32LE(12)
  check(count && count <= 4096 && count * 8 <= bytes && bytes <= MiB && headerSize + bytes < size)
  const commands = await read(offset + headerSize, bytes)
  let pos = 0,
    version = 0,
    encrypted,
    text,
    pc,
    main
  for (let i = 0; i < count; i++) {
    check(pos + 8 <= bytes)
    const word = (n) => commands.readUInt32LE(pos + n)
    const cmd = word(0),
      length = word(4)
    check(cmd && length >= 8 && length % (wide ? 8 : 4) === 0 && pos + length <= bytes)
    if (cmd & 0x80000000) check([0x18, 0x1c, 0x1f, 0x22, 0x23, 0x28, 0x33, 0x34].includes(cmd & 0x7fffffff))
    if (cmd === 0x21 || cmd === 0x2c) {
      // LC_ENCRYPTION_INFO[_64]
      check(encrypted === undefined && cmd === (wide ? 0x2c : 0x21) && length === (wide ? 24 : 20))
      encrypted = word(16) !== 0
      check(word(8) + word(12) <= size)
    } else if (cmd === 0x25 || cmd === 0x32) {
      // LC_VERSION_MIN_IPHONEOS / LC_BUILD_VERSION
      check(!version)
      if (cmd === 0x25) check(length === 16)
      else check(length >= 24 && length === 24 + word(20) * 8 && word(8) === 2) // PLATFORM_IOS
      version = word(cmd === 0x25 ? 8 : 12)
      check(version >= 0x10000)
    } else if (cmd === 0x24 || cmd === 0x2f || cmd === 0x30) {
      check(false) // macOS, tvOS, watchOS
    } else if (cmd === 1 || cmd === 0x19) {
      // LC_SEGMENT[_64]
      const base = wide ? 72 : 56
      check(cmd === (wide ? 0x19 : 1) && length >= base)
      check(length === base + word(base - 8) * (wide ? 80 : 68))
      if (wide) check(!word(44) && !word(52))
      const file = word(wide ? 40 : 32),
        span = word(wide ? 48 : 36)
      check(file + span <= size)
      if (!wide) check(span <= word(28) && word(24) + word(28) <= 0x100000000)
      if (commands.toString('latin1', pos + 8, pos + 15) === '__TEXT\0') {
        check(!text && !file && span > headerSize + bytes && word(base - 12) & 4)
        text = { address: word(24), span }
      }
    } else if (cmd === 5 && !wide) {
      // LC_UNIXTHREAD, ARM_THREAD_STATE
      check(pc === undefined && length === 84 && word(8) === 1 && word(12) === 17)
      pc = word(76)
    } else if (cmd === 0x80000028) {
      // LC_MAIN
      check(main === undefined && length === 24 && !word(12))
      main = word(8)
    }
    pos += length
  }
  check(pos === bytes)
  if (!encrypted) {
    check(text && (pc === undefined) !== (main === undefined))
    const entry = main ?? pc - text.address
    check(entry >= headerSize + bytes && entry < text.span)
  }
  return { name, version, encrypted, modern: wide || main !== undefined }
}

function versionNumber(value) {
  check(typeof value === 'string' && /^\d{1,3}(\.\d{1,3}){0,2}$/.test(value))
  const [major, minor = 0, patch = 0] = value.split('.').map(Number)
  check(major > 0 && minor < 256 && patch < 256)
  return major * 65536 + minor * 256 + patch
}

function classify(parts, info) {
  const cpu = parts.map((p) => p.name).join(', ')
  const declared = info.MinimumOSVersion === undefined ? 0 : versionNumber(info.MinimumOSVersion)
  const version = Math.max(declared, ...parts.map((p) => p.version))
  const minOS = version
    ? [version >>> 16, (version >>> 8) & 255, ...(version & 255 ? [version & 255] : [])].join('.')
    : ''
  if (parts.some((p) => p.encrypted)) return { cpu, minOS, status: 'protected' }
  const platforms = info.CFBundleSupportedPlatforms
  if (platforms !== undefined)
    check(Array.isArray(platforms) && platforms.length === 1 && platforms[0] === 'iPhoneOS')
  if (info.DTPlatformName !== undefined) check(info.DTPlatformName === 'iphoneos')
  if (info.CFBundlePackageType !== undefined) check(info.CFBundlePackageType === 'APPL')
  if (version && version < 0x20000) return { cpu, minOS, status: 'unsupported' }
  // Early bundles sometimes omitted MinimumOSVersion. Only infer an old
  // target for an ARMv6 build or an explicitly early iPhoneOS SDK.
  const early =
    info.DTSDKName === undefined
      ? parts.some((p) => p.name === 'armv6')
      : /^iphoneos(?:[23]\.\d+|4\.0)(?:\.\d+)?$/.test(info.DTSDKName)
  const modern = version >= 0x40100 || parts.some((p) => p.modern)
  return { cpu, minOS, status: modern ? 'modern' : version || early ? 'legacy' : 'unsupported' }
}

module.exports = async function inspectNative(zip, entry, info, metadata) {
  if (info.CFBundleExecutable === undefined) return undefined
  if (!entry || entry.uncompressedSize > MAX_BINARY || entry.compressedSize > MAX_BINARY) return unsupported()
  let stream
  try {
    // Different ZIP readers must agree on the selected bundle and executable.
    for (const record of [entry, metadata]) {
      const local = await zip.readLocalFileHeaderPromise(record)
      check(local.fileName.equals(record.fileNameRaw) && local.compressionMethod === record.compressionMethod)
      check(local.generalPurposeBitFlag === record.generalPurposeBitFlag)
    }
    stream = await zip.openReadStreamPromise(entry)
    const { read, finish } = reader(stream, entry)
    const parts = []
    for (const slice of await slices(read, entry.uncompressedSize))
      parts.push(await inspectSlice(read, slice))
    await finish()
    return classify(parts, info)
  } catch {
    // A bad executable does not invalidate an independent web preview or archive.
    return unsupported()
  } finally {
    stream?.destroy()
  }
}
