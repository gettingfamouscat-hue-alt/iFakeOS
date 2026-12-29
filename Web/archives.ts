import { Gunzip, inflateSync } from 'fflate'
import { decompressRawLzma1 } from 'lzma1'
import type { Manifest } from '../src/common'

const MiB = 1024 * 1024
const utf8 = new TextDecoder()
const text = (data: Uint8Array) => utf8.decode(data)
const view = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength)
function check(ok: unknown, message = 'The package is malformed or unsupported.'): asserts ok {
  if (!ok) throw Error(message)
}
function label(value: string | undefined) {
  return (value || '')
    .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .trim()
    .slice(0, 180)
}
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  return value
})
function crc32(data: Uint8Array) {
  let value = 0xffffffff
  for (let i = 0; i < data.length; i++) value = crcTable[(value ^ data[i]) & 255] ^ (value >>> 8)
  return ~value >>> 0
}

// Bound expansion independently of any untrusted length in the gzip footer.
export function gzipData(input: Uint8Array, limit: number) {
  check(input.length >= 18)
  const footer = view(input)
  const size = footer.getUint32(input.length - 4, true)
  check(size <= limit, 'The compressed data is too large.')
  const output = new Uint8Array(size)
  let written = 0
  const decoder = new Gunzip((chunk) => {
    check(written + chunk.length <= size)
    output.set(chunk, written)
    written += chunk.length
  })
  for (let i = 0; i < input.length; i += 2048) {
    decoder.push(input.subarray(i, i + 2048), i + 2048 >= input.length)
  }
  check(written === size && crc32(output) === footer.getUint32(input.length - 8, true))
  return output
}

// Only index regular paths. Never expand a package into the host filesystem.
function indexFiles() {
  const seen = new Set<string>()
  const files: string[] = []
  let length = 0
  return {
    add(raw: string) {
      const path = raw.replace(/^(?:\.\/)+/, '')
      check(
        path.length <= 2048 &&
          !/[\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(path) &&
          path.split('/').every((s) => s && s !== '.' && s !== '..') &&
          !seen.has(path),
        'Unsafe or duplicate package path.',
      )
      check(seen.size < 50000 && (length += path.length) <= 6 * MiB, 'Too many package entries.')
      seen.add(path)
      if (files.length < 1000) files.push(path)
      return path
    },
    result: () => ({ files, fileCount: seen.size }),
  }
}

// The mobile viewer needs only scalar keys from the root Info.plist dictionary.
// Ignore nested objects and references entirely, including cycles.
function plist(data: Uint8Array) {
  const out: Record<string, string> = Object.create(null)
  if (text(data.subarray(0, 8)) !== 'bplist00') {
    const encoding = data[0] === 255 ? 'utf-16le' : data[0] === 254 ? 'utf-16be' : 'utf-8'
    const xml = new TextDecoder(encoding, { fatal: true }).decode(data)
    check(!/<!ENTITY|<!DOCTYPE[^>]*\[/i.test(xml))
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    const dict = doc.documentElement.firstElementChild
    check(
      doc.documentElement.tagName === 'plist' && dict?.tagName === 'dict' && dict.childElementCount < 8192,
    )
    for (let key = dict.firstElementChild; key;) {
      const value = key.nextElementSibling
      check(key.tagName === 'key' && value)
      if (value.tagName === 'string' || value.tagName === 'integer')
        out[key.textContent || ''] = label(value.textContent || '')
      key = value.nextElementSibling
    }
    return out
  }
  const end = data.length - 32
  check(end > 8)
  function uint(start: number, n: number) {
    check(n >= 1 && n <= 8 && start >= 0 && start + n <= data.length)
    let result = 0
    for (let i = 0; i < n; i++) result = result * 256 + data[start + i]
    check(Number.isSafeInteger(result))
    return result
  }
  const offsets = data[end + 6],
    refs = data[end + 7],
    count = uint(end + 8, 8),
    table = uint(end + 24, 8)
  check(count <= 65536 && offsets && offsets <= 8 && refs && refs <= 8 && table + count * offsets <= end)
  function object(index: number) {
    check(index < count)
    let pos = uint(table + index * offsets, offsets)
    check(pos >= 8 && pos < table)
    const kind = data[pos] >> 4
    let length = data[pos++] & 15
    if (length === 15 && kind >= 4 && kind !== 8) {
      const marker = data[pos++]
      check(marker >= 16 && marker <= 19)
      const bytes = 2 ** (marker & 15)
      length = uint(pos, bytes)
      pos += bytes
    }
    return { pos, kind, length }
  }
  const root = object(uint(end + 16, 8))
  check(root.kind === 13 && root.length <= 4096 && root.pos + root.length * refs * 2 <= table)
  function scalar(index: number) {
    const { pos, kind, length } = object(uint(root.pos + index * refs, refs))
    if (kind === 1 && length <= 3) {
      check(pos + 2 ** length <= table)
      return length === 3 ? view(data).getBigInt64(pos).toString() : String(uint(pos, 2 ** length))
    }
    if (kind < 5 || kind > 7 || length > 2048) return ''
    const stop = pos + length * (kind === 6 ? 2 : 1)
    check(stop <= table)
    return new TextDecoder(kind === 6 ? 'utf-16be' : 'utf-8').decode(data.subarray(pos, stop))
  }
  for (let i = 0; i < root.length; i++) out[scalar(i)] = label(scalar(i + root.length))
  return out
}

function png(data: Uint8Array) {
  if (data.length < 33 || data.length > 256 * 1024) return null
  const input = view(data)
  if (
    input.getUint32(0) !== 0x89504e47 ||
    input.getUint32(4) !== 0x0d0a1a0a ||
    input.getUint32(12) !== 0x49484452 ||
    input.getUint32(16) > 512 ||
    input.getUint32(20) > 512
  )
    return null
  let raw = ''
  for (let i = 0; i < data.length; i += 8192) raw += String.fromCharCode(...data.subarray(i, i + 8192))
  return 'data:image/png;base64,' + btoa(raw)
}

// Scan the central directory, then inflate only selected entries into bounded
// buffers. No executable, plugin, or arbitrary HTML from a local IPA is loaded.
export function readIPA(data: Uint8Array, trustedHue = false) {
  const zip = view(data)
  const u16 = (pos: number) => zip.getUint16(pos, true)
  const u32 = (pos: number) => zip.getUint32(pos, true)
  let end = data.length - 22
  while (end >= Math.max(0, data.length - 65557) && u32(end) !== 0x06054b50) end--
  check(end >= 0 && u32(end) === 0x06054b50 && !u32(end + 4) && u16(end + 10) <= 50000)
  const index = indexFiles(),
    icons = new Map<string, number>()
  let info = -1,
    html = -1,
    root = '',
    total = 0
  for (let i = 0, pos = u32(end + 16); i < u16(end + 10); i++) {
    check(pos + 46 <= end && u32(pos) === 0x02014b50 && !(u16(pos + 8) & 1))
    const n = u16(pos + 28),
      start = pos + 46,
      offset = pos
    pos = start + n + u16(pos + 30) + u16(pos + 32)
    check(n <= 4096 && pos <= end && (total += u32(offset + 24)) <= 1024 * MiB)
    const path = text(data.subarray(start, start + n))
    if (path.endsWith('/')) continue
    const name = index.add(path)
    if (/^Payload\/[^/]+\.app\/Info\.plist$/.test(name)) {
      check(info === -1)
      info = offset
      root = name.slice(0, -10)
    }
    if (/^Payload\/[^/]+\.app\/[^/]+\.png$/i.test(name) && icons.size < 512) icons.set(name, offset)
    if (trustedHue && name === 'Payload/Hue.app/www/index.html') html = offset
  }
  function read(pos: number, limit: number) {
    const local = u32(pos + 42),
      length = u32(pos + 20),
      size = u32(pos + 24),
      method = u16(pos + 10)
    check(
      size <= limit && length <= limit + 65536 && (method === 8 || method === 0) && u32(local) === 0x04034b50,
    )
    const start = local + 30 + u16(local + 26) + u16(local + 28)
    check(start + length <= end)
    const raw = data.subarray(start, start + length)
    const bytes = method === 0 ? raw : inflateSync(raw, { out: new Uint8Array(size + 1) })
    check(bytes.length === size && crc32(bytes) === u32(pos + 16), 'Corrupt ZIP entry.')
    return bytes
  }
  check(info >= 0, 'The IPA has no main Info.plist.')
  const fields = plist(read(info, MiB))
  const id = fields.CFBundleIdentifier
  check(id && /^[\w][\w.-]{0,254}$/.test(id), 'Invalid bundle identifier.')
  let icon: string | null = null
  for (const [name, pos] of icons) {
    if (!name.startsWith(root)) continue
    if (!/^(?:app)?icon/i.test(name.slice(root.length)) && name !== root + fields.CFBundleIconFile) continue
    try {
      icon = png(read(pos, 256 * 1024))
    } catch {
      /* Optional art. */
    }
    break
  }
  const webApp = trustedHue && id === 'example.ifakeos.hue' && html >= 0
  const manifest = {
    id,
    name: fields.CFBundleDisplayName || fields.CFBundleName || id,
    version: fields.CFBundleShortVersionString || fields.CFBundleVersion || 'Unknown',
    minOS: fields.MinimumOSVersion || '',
    author: '',
    architecture: '',
    description: fields.NSHumanReadableCopyright || '',
    icon,
    webApp,
    ...index.result(),
  }
  return { manifest, html: webApp ? text(read(html, 128 * 1024)) : '' }
}

const slots = new Map([
  ['com.apple.mobilesafari', 'safari'],
  ['com.apple.preferences', 'settings'],
  ['org.coolstar.sileo', 'sileo'],
  ['org.coolstar.sileostore', 'sileo'],
  ['xyz.willy.zebra', 'zebra'],
  ['com.apple.camera', 'camera'],
  ['com.apple.calculator', 'calculator'],
  ['com.apple.mobilenotes', 'notes'],
  ['com.apple.weather', 'weather'],
  ['com.apple.music', 'music'],
  ['com.apple.mobileaddressbook', 'contacts'],
  ['com.apple.mobilecal', 'calendar'],
  ['com.apple.mobiletimer', 'clock'],
  ['com.apple.mobilephone', 'phone'],
  ['com.apple.mobilesms', 'messages'],
  ['com.apple.documentsapp', 'files'],
  ['com.apple.mobileslideshow', 'photos'],
  ['com.apple.reminders', 'reminders'],
  ['com.apple.shortcuts', 'shortcuts'],
  ['com.apple.maps', 'maps'],
])
function tar(
  input: Uint8Array,
  kind: string,
  limit: number,
  collect: (path: string, data: Uint8Array) => void,
) {
  let data = input
  if (kind === 'gz') data = gzipData(input, limit)
  else if (kind === 'lzma') {
    check(input.length >= 18 && input.length <= 12 * MiB)
    const prop = input[0],
      size = view(input).getBigUint64(5, true)
    data = decompressRawLzma1(input.subarray(13), {
      lc: prop % 9,
      lp: Math.floor(prop / 9) % 5,
      pb: Math.floor(prop / 45),
      dictSize: view(input).getUint32(1, true),
      uncompressedSize: size === 0xffffffffffffffffn ? undefined : Number(size),
      memoryLimitKb: 72 * 1024,
      maxOutputLength: limit,
    })
  } else check(!kind, 'This DEB compression is unsupported on iPhone.')
  check(data.length <= limit)
  for (let pos = 0; pos + 512 <= data.length;) {
    const header = data.subarray(pos, pos + 512)
    if (!header.some(Boolean)) return
    const field = (start: number, end: number) => text(header.subarray(start, end)).split('\0')[0]
    const size = parseInt(field(124, 136), 8)
    check(
      parseInt(field(148, 156), 8) === header.reduce((sum, v, i) => sum + (i >= 148 && i < 156 ? 32 : v), 0),
    )
    pos += 512
    check(size >= 0 && pos + size <= data.length)
    const prefix = field(257, 263) === 'ustar' ? field(345, 500) : ''
    if (header[156] === 0 || header[156] === 48)
      collect((prefix ? prefix + '/' : '') + field(0, 100), data.subarray(pos, pos + size))
    pos += Math.ceil(size / 512) * 512
  }
  throw Error('The DEB is incomplete.')
}

export function readDeb(data: Uint8Array) {
  check(text(data.subarray(0, 8)) === '!<arch>\n')
  const parts = new Map<string, { kind: string; bytes: Uint8Array }>()
  for (let pos = 8, i = 0; pos < data.length; i++) {
    check(i < 64 && pos + 60 <= data.length)
    const header = text(data.subarray(pos, pos + 60)),
      size = Number(header.slice(48, 58).trim())
    const name = header.slice(0, 16).trim().replace(/\/$/, '')
    pos += 60
    check(
      header.slice(58) === '\x60\n' && Number.isSafeInteger(size) && size >= 0 && pos + size <= data.length,
    )
    if (!i) check(name === 'debian-binary' && size === 4 && text(data.subarray(pos, pos + size)) === '2.0\n')
    const match = /^(control|data)\.tar(?:\.(\w+))?$/.exec(name)
    if (match) {
      check(!parts.has(match[1]))
      parts.set(match[1], { kind: match[2] || '', bytes: data.subarray(pos, pos + size) })
    }
    pos += size + (size % 2)
  }
  const control = parts.get('control'),
    content = parts.get('data')
  check(control && content)
  const f: Record<string, string> = Object.create(null)
  tar(control.bytes, control.kind, 4 * MiB, (name, body) => {
    if (name !== 'control' && name !== './control') return
    check(body.length <= 256 * 1024)
    for (const field of text(body).matchAll(/^([\w-]+):[ \t]*(.*)$/gm))
      f[field[1].toLowerCase()] = label(field[2])
  })
  check(
    f.package && /^[a-z0-9][\w.+-]{0,254}$/i.test(f.package) && f.version,
    'Invalid Debian package ID or version.',
  )
  const index = indexFiles(),
    themeIcons: NonNullable<Manifest['themeIcons']> = {}
  let budget = 2 * MiB
  tar(content.bytes, content.kind, 32 * MiB, (path, body) => {
    const name = index.add(path)
    const match = /(?:^|\/)IconBundles\/([a-z\d.-]+?)(?:-large|@[123]x|~iphone){0,3}\.png$/i.exec(name)
    const key = match && slots.get(match[1].toLowerCase())
    if (key && !themeIcons[key] && body.length <= budget) {
      budget -= body.length
      const url = png(body)
      if (url) themeIcons[key] = url
    }
  })
  return {
    id: f.package,
    name: f.name || f.package,
    version: f.version,
    description: f.description || '',
    author: f.author || f.maintainer || '',
    architecture: f.architecture || '',
    minOS: f.depends?.match(/\bfirmware\s*\(>=?\s*([\d.]+)/)?.[1] || '',
    icon: null,
    ...(Object.keys(themeIcons).length ? { themeIcons } : {}),
    ...index.result(),
  }
}
