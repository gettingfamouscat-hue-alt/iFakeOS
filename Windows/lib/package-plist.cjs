'use strict'

const { SaxesParser } = require('saxes')

// Only plist values are accepted. In particular, dictionaries have no prototype,
// binary references must be in range and neither parser resolves external files.
const MAX_OBJECTS = 65536
const MAX_DEPTH = 48

function ensure(condition) {
  if (!condition) throw new Error('Invalid or overly complex Info.plist.')
}

function readXML(buffer) {
  const utf16 = buffer[0] === 0xff || buffer[0] === 0xfe || !buffer[0] || !buffer[1]
  const encoding = !utf16 ? 'utf-8' : buffer[0] === 0xfe || !buffer[0] ? 'utf-16be' : 'utf-16le'
  const text = new TextDecoder(encoding, { fatal: true }).decode(buffer)
  const stack = []
  const parser = new SaxesParser()
  let result,
    count = 0
  parser.on('doctype', (value) => ensure(!value.includes('[')))
  parser.on('opentag', ({ name }) => {
    ensure(++count <= MAX_OBJECTS && stack.length < MAX_DEPTH)
    const parent = stack.at(-1)
    ensure(parent ? ['plist', 'dict', 'array'].includes(parent.name) : name === 'plist')
    ensure(
      [
        'plist',
        'dict',
        'array',
        'key',
        'string',
        'real',
        'integer',
        'date',
        'data',
        'true',
        'false',
      ].includes(name),
    )
    stack.push({ name, value: name === 'dict' ? Object.create(null) : name === 'array' ? [] : '' })
  })
  function append(value) {
    const node = stack.at(-1)
    if (node && !['dict', 'array', 'plist'].includes(node.name)) node.value += value
    else ensure(!value.trim())
  }
  parser.on('text', append)
  parser.on('cdata', append)
  parser.on('closetag', () => {
    const { name, value, key } = stack.pop()
    const parent = stack.at(-1)
    ensure(key === undefined)
    if (!parent) return
    if (parent.name === 'plist') {
      ensure(result === undefined && name === 'dict')
      result = value
    } else if (parent.name === 'array') {
      ensure(name !== 'key')
      parent.value.push(value)
    } else if (name === 'key') {
      ensure(parent.key === undefined && !Object.hasOwn(parent.value, value))
      parent.key = value
    } else {
      ensure(parent.key !== undefined)
      parent.value[parent.key] = value
      delete parent.key
    }
  })
  parser.write(text).close()
  ensure(result)
  return result
}

function readBinary(buffer) {
  const trailer = buffer.length - 32
  ensure(trailer > 8)
  function uint(start, size) {
    ensure(size >= 1 && size <= 8 && start >= 0 && start + size <= buffer.length)
    if (size <= 6) return buffer.readUIntBE(start, size)
    ensure(buffer.subarray(start, start + size - 6).every((byte) => byte === 0))
    return buffer.readUIntBE(start + size - 6, 6)
  }
  const offsetSize = buffer[trailer + 6]
  const refSize = buffer[trailer + 7]
  const count = uint(trailer + 8, 8)
  const root = uint(trailer + 16, 8)
  const table = uint(trailer + 24, 8)
  ensure(count > 0 && count <= MAX_OBJECTS && offsetSize && offsetSize <= 8 && refSize && refSize <= 8)
  ensure(table >= 8 && table + count * offsetSize <= trailer)
  const cache = new Map()
  const active = new Set()
  let budget = 4 * buffer.length
  function read(index, depth) {
    ensure(depth < MAX_DEPTH && index < count && !active.has(index))
    if (cache.has(index)) return cache.get(index)
    active.add(index)
    let pos = uint(table + index * offsetSize, offsetSize)
    ensure(pos >= 8 && pos < table)
    const marker = buffer[pos++]
    const kind = marker >> 4
    let length = marker & 15
    if (kind >= 4 && kind !== 8 && length === 15) {
      const size = buffer[pos++]
      ensure(size >= 0x10 && size <= 0x13)
      length = uint(pos, 2 ** (size & 15))
      pos += 2 ** (size & 15)
    }
    function reserve(bytes) {
      ensure(pos + bytes <= table && (budget -= bytes) >= 0)
    }
    let value = null
    if (kind === 0) value = marker === 9
    else if (kind === 1) {
      reserve(2 ** length)
      if (length <= 3) value = length === 3 ? buffer.readBigInt64BE(pos).toString() : uint(pos, 2 ** length)
    } else if (kind === 2 || kind === 3) reserve(2 ** length)
    else if (kind === 4 || kind === 8) reserve(kind === 8 ? length + 1 : length)
    else if (kind >= 5 && kind <= 7) {
      const bytes = kind === 6 ? length * 2 : length
      reserve(bytes)
      value =
        kind === 6
          ? new TextDecoder('utf-16be').decode(buffer.subarray(pos, pos + bytes))
          : buffer.toString('utf8', pos, pos + bytes)
    } else if (kind >= 10 && kind <= 13) {
      const dict = kind === 13
      ensure(length <= MAX_OBJECTS)
      reserve(length * refSize * (dict ? 2 : 1))
      const child = (i) => read(uint(pos + i * refSize, refSize), depth + 1)
      value = dict ? Object.create(null) : []
      for (let i = 0; i < length; i++) {
        if (!dict) value.push(child(i))
        else {
          const key = child(i)
          ensure(typeof key === 'string' && key.length <= 2048 && !Object.hasOwn(value, key))
          value[key] = child(i + length)
        }
      }
    } else ensure(false)
    active.delete(index)
    cache.set(index, value)
    return value
  }
  const info = read(root, 0)
  ensure(info && typeof info === 'object' && !Array.isArray(info))
  return info
}

module.exports = function readPlist(buffer) {
  try {
    return buffer.toString('ascii', 0, 8) === 'bplist00' ? readBinary(buffer) : readXML(buffer)
  } catch {
    throw new Error('The app has an invalid or unsupported Info.plist.')
  }
}
