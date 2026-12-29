'use strict'

const fs = require('node:fs')
const { Readable, compose } = require('node:stream')
const zlib = require('node:zlib')
const { XzReadableStream } = require('xz-decompress')
const { fileIndex, label, MAX_FILES, MAX_EXPANDED, MiB } = require('./package-files.cjs')
const { themeReader } = require('./package-theme.cjs')

function check(condition) {
  if (!condition) throw new Error('The Debian archive is malformed or incomplete.')
}

// Legacy .lzma members carry a 13-byte LZMA_Alone header. Pass the
// properties to the raw stream decoder so it can bound memory *before*
// allocating a dictionary, even when the output size is unknown.
function legacyProperties(header) {
  const prop = header[0]
  const size = header.readBigUInt64LE(5)
  return {
    lc: prop % 9,
    lp: Math.floor(prop / 9) % 5,
    pb: Math.floor(prop / 45),
    dictSize: header.readUInt32LE(1),
    uncompressedSize: size === 0xffffffffffffffffn ? undefined : Number(size),
  }
}

async function members(filePath) {
  const handle = await fs.promises.open(filePath, 'r')
  try {
    const { size } = await handle.stat()
    const read = async (start, length) => {
      const data = Buffer.alloc(length)
      const { bytesRead } = await handle.read(data, 0, length, start)
      check(bytesRead === length)
      return data
    }
    check((await read(0, 8)).toString('latin1') === '!<arch>\n')
    const parts = {}
    let count = 0
    for (let offset = 8; offset < size;) {
      const header = (await read(offset, 60)).toString('latin1')
      const name = header.slice(0, 16).trim().replace(/\/$/, '')
      const length = header.slice(48, 58).trim()
      check(++count <= 64 && header.slice(58) === '\x60\n' && /^\d+$/.test(length))
      const start = offset + 60,
        bytes = Number(length)
      check(start + bytes <= size)
      if (count === 1) {
        check(name === 'debian-binary' && bytes === 4 && (await read(start, 4)).toString('latin1') === '2.0\n')
      }
      const member = /^(control|data)\.tar(?:\.(\w+))?$/.exec(name)
      if (member) {
        const [, kind, compression] = member
        check(bytes && !parts[kind])
        if (compression === 'lzma') {
          check(bytes >= 18)
          const properties = legacyProperties(await read(start, 13))
          parts[kind] = { start: start + 13, bytes: bytes - 13, compression, properties }
        } else parts[kind] = { start, bytes, compression }
      }
      offset = start + bytes + (bytes % 2)
    }
    check(parts.control && parts.data)
    return parts
  } finally {
    await handle.close()
  }
}

function decompress(input, { compression, properties }, limit) {
  if (!compression) return input
  if (compression === 'gz') return compose(input, zlib.createGunzip())
  if (compression === 'xz') {
    const webInput = Readable.toWeb(input, { strategy: { highWaterMark: 2 } })
    return Readable.fromWeb(new XzReadableStream(webInput))
  }
  if (compression === 'lzma') {
    const { DecompressRawLzma1 } = require('lzma1')
    const decoder = new DecompressRawLzma1({
      ...properties,
      memoryLimitKb: 72 * 1024,
      maxOutputLength: Math.min(limit, 256 * MiB),
    })
    const source = Readable.toWeb(input, { strategy: { highWaterMark: 2 } })
    return Readable.fromWeb(source.pipeThrough(decoder))
  }
  if (compression === 'zst' && zlib.createZstdDecompress) {
    return compose(
      input,
      zlib.createZstdDecompress({
        params: { [zlib.constants.ZSTD_d_windowLogMax]: 26 },
      }),
    )
  }
  throw new Error('Unsupported Debian compression. Choose a package containing tar, gzip, xz, lzma or zstd.')
}

// Keep at most one stream chunk and one requested small record in memory.
// Only control metadata and allowlisted icon PNGs are collected. All other
// file contents are skipped, including scripts, links and executables.
function tarReader(stream, limit) {
  const iterator = stream[Symbol.asyncIterator]()
  let pending = Buffer.alloc(0),
    total = 0
  return async function take(size, collect = true, allowEnd = false) {
    check(size >= 0 && size <= limit && (!collect || size <= 256 * 1024))
    const output = collect ? Buffer.alloc(size) : undefined
    let filled = 0
    while (filled < size) {
      if (!pending.length) {
        const { done, value } = await iterator.next()
        if (done && allowEnd && !filled) return null
        check(!done)
        pending = value
        if ((total += pending.length) > limit)
          throw new Error('This Debian package expands beyond the size limit.')
      }
      const n = Math.min(size - filled, pending.length)
      if (collect) pending.copy(output, filled, 0, n)
      pending = pending.subarray(n)
      filled += n
    }
    return output
  }
}

function paxFields(data) {
  const result = {}
  for (let begin = 0; begin < data.length;) {
    const space = data.indexOf(32, begin)
    check(space > begin && space - begin < 10)
    const end = begin + Number(data.toString('latin1', begin, space))
    check(Number.isInteger(end) && end > space + 2 && end <= data.length && data[end - 1] === 10)
    const line = data.toString('utf8', space + 1, end - 1)
    if (line.startsWith('path=')) result.name = line.slice(5)
    if (line.startsWith('size=')) result.size = Number(line.slice(5))
    begin = end
  }
  return result
}

async function readTar(filePath, member, isControl) {
  const { start, bytes, compression } = member
  const input = fs.createReadStream(filePath, {
    start,
    end: start + bytes - 1,
    highWaterMark: compression === 'lzma' ? 2048 : 65536,
  })
  let stream
  try {
    const limit = isControl ? 16 * MiB : Math.min(MAX_EXPANDED, bytes * 512 + 64 * MiB)
    stream = decompress(input, member, limit)
    const take = tarReader(stream, limit)
    const entries = fileIndex()
    const theme = themeReader()
    let next = {},
      control,
      finished = false,
      count = 0
    let padding = 0
    for (;;) {
      const header = await take(512, true, finished)
      if (!header) break
      if (header.every((b) => !b)) {
        check(++padding <= 2048)
        finished = true
        continue
      }
      check(!finished && ++count <= MAX_FILES)
      const field = (start, end) => header.toString('utf8', start, end).split('\0')[0]
      const octal = (start, end) => {
        const text = field(start, end).trim()
        check(/^[0-7]+$/.test(text))
        return parseInt(text, 8)
      }
      const sum = octal(148, 156)
      header.fill(32, 148, 156)
      check(header.reduce((total, byte) => total + byte, 0) === sum)
      const type = String.fromCharCode(header[156])
      let size = octal(124, 136)
      if (['x', 'g', 'L', 'K'].includes(type)) {
        const record = await take(size)
        if (type === 'x') Object.assign(next, paxFields(record))
        if (type === 'L') next.name = record.toString('utf8').split('\0')[0]
      } else {
        const prefix = field(257, 263) === 'ustar' ? field(345, 500) : ''
        const raw = next.name ?? (prefix ? prefix + '/' : '') + field(0, 100)
        size = next.size ?? size
        next = {}
        check(Number.isSafeInteger(size) && size >= 0)
        const name = entries.add(raw, type === '5')
        if (isControl && name === 'control') {
          check(type === '0' || type === '\x00')
          control = await take(size)
        } else {
          const key = !isControl && theme.candidate(name, type, size)
          if (key) theme.add(key, await take(size))
          else await take(size, false)
        }
      }
      await take((512 - (size % 512)) % 512, false)
    }
    check(!isControl || control)
    return isControl ? control.toString('utf8') : { ...entries.result(), ...theme.result() }
  } finally {
    stream?.destroy()
    input.destroy()
  }
}

function parseControl(text) {
  const fields = Object.create(null)
  let key
  for (const line of text.split(/\r?\n/)) {
    if (!line) break
    if (key && /^[ \t]/.test(line)) {
      if (key === 'description' && fields[key].length < 2048) fields[key] += ' ' + line.trim()
      continue
    }
    const split = line.indexOf(':')
    check(split > 0 && split < 256)
    key = line.slice(0, split).toLowerCase()
    check(!Object.hasOwn(fields, key))
    fields[key] = line.slice(split + 1).trim()
  }
  if (!fields.package || !/^[a-z0-9][a-z0-9+._-]{0,254}$/i.test(fields.package) || !fields.version) {
    throw new Error('The Debian package is missing a valid package ID or version.')
  }
  return {
    id: fields.package,
    name: label(fields.name) || fields.package,
    version: label(fields.version),
    description: label(fields.description, 2048),
    author: label(fields.author || fields.maintainer),
    architecture: label(fields.architecture),
    minOS: label(fields.depends?.match(/\bfirmware\s*\(>=?\s*([\d.]+)/)?.[1]),
    icon: null,
  }
}

module.exports = async function inspectDeb(filePath) {
  const parts = await members(filePath)
  const metadata = parseControl(await readTar(filePath, parts.control, true))
  return { ...metadata, ...(await readTar(filePath, parts.data, false)) }
}
