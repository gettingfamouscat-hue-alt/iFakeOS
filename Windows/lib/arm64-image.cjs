'use strict'

// Read the layout of a thin ARM64 iPhone application. This module never
// modifies the image or opens libraries named by the app. Locations returned
// to the emulator are guest virtual addresses, except the file offsets.
const { MiB } = require('./package-files.cjs')
const BASE = 0x100000000
const MAX_VM = 64 * MiB
const MAX_FIXUPS = 32768
const PAGE = 4096

function check(ok, message = 'Invalid or unsupported ARM64 image.') {
  if (!ok) throw Error(message)
}

function uint64(data, p) {
  const result = Number(data.readBigUInt64LE(p))
  check(Number.isSafeInteger(result))
  return result
}

function symbol(data, start) {
  check(start >= 0 && start < data.length)
  const end = data.subarray(start, start + 513).indexOf(0)
  check(end > 0)
  const name = data.toString('latin1', start, start + end)
  check(/^[!-~]+$/.test(name))
  return name
}

// Classic dyld bind and lazy-bind bytecode uses file-order segment indexes,
// including __PAGEZERO. At the linked base, the slide of plain pointers is 0.
function classic(data, segments, lazy, emit) {
  if (!data.length) return
  let p = 0,
    name,
    seg,
    offset = 0,
    addend = 0,
    steps = 0
  function leb(mode) {
    let value = 0n
    for (let shift = 0n; shift <= 63n; shift += 7n) {
      check(p < data.length)
      const byte = data[p++]
      value |= BigInt(byte & 127) << shift
      if (!(byte & 128)) {
        if (mode === 'signed' && byte & 64) value -= 1n << (shift + 7n)
        // ld64 can encode a backwards ADD_ADDR as a 64-bit unsigned
        // displacement. Only this operation permits two's complement wrap.
        if (mode === 'delta') {
          check(value < 1n << 64n)
          value = BigInt.asIntN(64, value)
        }
        check(value >= -0x7fffffffn && value <= 0x7fffffffn)
        return Number(value)
      }
    }
    check(false)
  }
  while (p < data.length) {
    check(++steps <= MAX_FIXUPS * 8)
    const op = data[p++],
      code = op >>> 4,
      imm = op & 15
    if (!code) {
      check(!imm)
      if (!lazy) {
        while (p < data.length) check(!data[p++])
        return
      }
      // Each lazy entry has independent binding state.
      name = seg = undefined
      addend = offset = 0
      if (p === data.length) return
    } else if (code === 1 || code === 3) {
      // Library ordinals need no lookup. Only explicitly implemented
      // framework symbols are resolved by the host.
      continue
    } else if (code === 2) leb()
    else if (code === 4) {
      name = symbol(data, p)
      p += name.length + 1
    } else if (code === 5) check(imm === 1)
    else if (code === 6) addend = leb('signed')
    else if (code === 7) {
      seg = segments[imm]
      offset = leb()
      check(seg && offset < seg.size)
    } else if (code === 8) offset += leb('delta')
    else {
      check(code >= 9 && code <= 12 && name && seg)
      const count = code === 12 ? leb() : 1
      const skip = code === 10 || code === 12 ? leb('delta') : code === 11 ? imm * 8 : 0
      check(count <= MAX_FIXUPS)
      for (let i = 0; i < count; i++) {
        emit(seg, offset, name, addend)
        offset += 8 + skip
      }
    }
  }
  check(false)
}

// LC_DYLD_CHAINED_FIXUPS, limited to the two ordinary 64-bit userland
// pointer layouts (DYLD_CHAINED_PTR_64 and DYLD_CHAINED_PTR_64_OFFSET).
function chained(data, image, segments, emit, libraries) {
  const word = (at) => data.readUInt32LE(at)
  const half = (at) => data.readUInt16LE(at)
  check(data.length >= 28 && word(0) === 0 && word(24) === 0)
  const starts = word(4),
    imports = word(8),
    symbols = word(12)
  const count = word(16),
    format = word(20)
  const stride = [0, 4, 8, 16][format]
  check(stride && count <= MAX_FIXUPS)
  check(starts >= 28 && starts + 4 + 4 * segments.length <= imports)
  check(imports + count * stride <= symbols && symbols <= data.length)
  check(word(starts) === segments.length)
  const table = []
  for (let i = 0; i < count; i++) {
    const p = imports + i * stride
    const index = format === 3 ? word(p + 4) : word(p) >>> 9
    const addend =
      format === 3 ? Number(data.readBigInt64LE(p + 8)) : format === 2 ? data.readInt32LE(p + 4) : 0
    check(Math.abs(addend) <= 0x7fffffff)
    table.push({ name: symbol(data, symbols + index), addend })
  }
  for (let i = 0; i < segments.length; i++) {
    const rel = word(starts + 4 + i * 4)
    if (!rel) continue
    const s = segments[i],
      info = starts + rel
    check(s && rel >= 4 + segments.length * 4 && info + 22 <= imports)
    const bytes = word(info),
      pageSize = half(info + 4),
      kind = half(info + 6),
      pages = half(info + 20)
    check(bytes >= 22 + pages * 2 && info + bytes <= imports)
    check((kind === 2 || kind === 6) && (pageSize === 4096 || pageSize === 16384))
    check(uint64(data, info + 8) === s.vm - BASE && pages <= Math.ceil(s.size / pageSize))
    for (let page = 0; page < pages; page++) {
      let delta = half(info + 22 + 2 * page)
      if (delta === 0xffff) continue
      for (;;) {
        const offset = page * pageSize + delta
        check(delta + 8 <= pageSize && offset + 8 <= s.fileSize)
        const p = s.offset + offset,
          low = image.readUInt32LE(p),
          high = image.readUInt32LE(p + 4)
        if (high >>> 31) {
          const item = table[low & 0xffffff]
          check(item && !(high & 0x7ffff))
          emit(s, offset, item.name, item.addend + (low >>> 24))
        } else {
          // The emulator represents only untagged user addresses.
          if (high & 0x7fff0) {
            const swiftUI = libraries.some((path) => /(?:^|\/)SwiftUI(?:Core)?$/.test(path))
            if (swiftUI) {
              const error = Error('SwiftUI is unavailable in the Windows runtime.')
              error.code = 'IFAKEOS_SWIFTUI'
              error.libraries = libraries
              throw error
            }
            check(false)
          }
          const value = low + ((high & 15) + (kind === 6 ? 1 : 0)) * BASE
          check(
            segments.some((segment) => segment && value >= segment.vm && value < segment.vm + segment.size),
          )
          emit(s, offset, null, value)
        }
        const next = (high >>> 19) & 0xfff
        if (!next) break
        delta += next * 4
      }
    }
  }
}

module.exports = function parseImage(image) {
  check(Buffer.isBuffer(image) && image.length >= 32 && image.length <= 32 * MiB)
  const word = (p) => image.readUInt32LE(p)
  const wide = (p) => uint64(image, p)
  const label = (p) => image.toString('latin1', p, p + 16).split('\0')[0]
  check(
    word(0) === 0xfeedfacf && word(4) === 0x100000c && word(8) <= 1 && word(12) === 2,
    'Only thin ARM64 iPhone apps are supported.',
  )
  const count = word(16),
    end = 32 + word(20)
  check(count > 0 && count <= 2048 && end <= image.length && end <= MiB && word(28) === 0)
  const indexed = [],
    sections = [],
    libraries = []
  let p = 32,
    main,
    platform,
    encryption,
    dyld,
    chains
  let vmEnd = BASE,
    fileEnd = 0
  for (let i = 0; i < count; i++) {
    check(p + 8 <= end)
    const cmd = word(p),
      len = word(p + 4)
    check(cmd && len >= 8 && !(len % 8) && p + len <= end)
    if (cmd === 0x19) {
      // LC_SEGMENT_64
      check(len >= 72 && len === 72 + word(p + 64) * 80 && indexed.length < 32)
      const name = label(p + 8),
        vm = wide(p + 24),
        span = wide(p + 32)
      const offset = wide(p + 40),
        fileSize = wide(p + 48),
        prot = word(p + 60)
      check((word(p + 68) & ~0x14) === 0 && offset + fileSize <= image.length)
      if (name === '__PAGEZERO') {
        check(!indexed.length && !vm && !fileSize && !prot && span <= BASE && len === 72)
        indexed.push(null)
      } else {
        const size = Math.ceil(span / PAGE) * PAGE
        check(name && !indexed.some((s) => s?.name === name))
        check(vm >= vmEnd && !(vm % PAGE) && span && vm + size <= BASE + MAX_VM)
        check(fileSize <= span && (!fileSize || (offset >= fileEnd && !(offset % PAGE))))
        check((prot === 1 || prot === 3 || prot === 5) && (word(p + 56) & prot) === prot)
        indexed.push({ name, vm, size, offset, fileSize, prot })
        vmEnd = vm + size
        if (fileSize) fileEnd = offset + fileSize
        let prev = vm
        for (let q = p + 72; q < p + len; q += 80) {
          const addr = wide(q + 32),
            length = wide(q + 40),
            type = word(q + 64) & 255
          check(label(q + 16) === name && sections.length < 512)
          check(addr >= prev && addr + length <= vm + span)
          check(type < 0x11 || type > 0x15, 'Thread-local storage is not supported.')
          if (type !== 1 && type !== 12) {
            check(addr + length <= vm + fileSize && word(q + 48) === offset + addr - vm)
          }
          sections.push({ name: label(q), vm: addr, size: length })
          prev = addr + length
        }
      }
    } else if (cmd === 0x80000028) {
      check(len === 24 && main === undefined)
      main = wide(p + 8)
    } else if (cmd === 0x2c) {
      check(len === 24 && !encryption && !word(p + 16), 'Protected apps cannot run here.')
      check(word(p + 8) + word(p + 12) <= image.length)
      encryption = true
    } else if (cmd === 0x25 || cmd === 0x32) {
      check(
        !platform &&
          (cmd === 0x25 ? len === 16 : len >= 24 && word(p + 8) === 2 && len === 24 + 8 * word(p + 20)),
      )
      platform = true
    } else if (cmd === 0x22 || cmd === 0x80000022) {
      check(len === 48 && !dyld && !chains && !word(p + 28))
      dyld = p
    } else if (cmd === 0x80000034) {
      check(len === 16 && !dyld && !chains)
      chains = p
    } else if ([0xc, 0x80000018, 0x8000001f, 0x80000023].includes(cmd)) {
      check(len >= 24 && word(p + 8) >= 24 && libraries.length < 256)
      libraries.push(symbol(image.subarray(p, p + len), word(p + 8)))
    } else {
      check(![1, 4, 5, 0x21, 0x24, 0x2f, 0x30].includes(cmd))
      check(!(cmd & 0x80000000) || cmd === 0x8000001c || cmd === 0x80000033)
    }
    p += len
  }
  const segments = indexed.filter(Boolean),
    text = segments[0]
  check(p === end && platform && text?.name === '__TEXT' && text.vm === BASE && !text.offset)
  check(text.prot === 5 && main >= end && main + 4 <= text.fileSize && !(main % 4))
  const entry = BASE + main
  const occupied = new Set(),
    bindings = [],
    rebases = []
  function emit(seg, offset, name, value) {
    check(bindings.length + rebases.length < MAX_FIXUPS)
    check(seg.prot === 3 && offset >= 0 && !(offset % 4) && offset + 8 <= seg.fileSize)
    const address = seg.vm + offset
    check(!occupied.has(address) && !occupied.has(address - 4) && !occupied.has(address + 4))
    occupied.add(address)
    if (name) bindings.push({ name, address, addend: value })
    else rebases.push({ address, value })
  }
  function linkData(at) {
    const offset = word(at),
      size = word(at + 4)
    const last = segments[segments.length - 1]
    check(
      !size ||
        (last.name === '__LINKEDIT' && offset >= last.offset && offset + size <= last.offset + last.fileSize),
    )
    return image.subarray(offset, offset + size)
  }
  if (dyld) {
    classic(linkData(dyld + 16), indexed, false, emit)
    classic(linkData(dyld + 32), indexed, true, emit)
  }
  if (chains) chained(linkData(chains + 8), image, indexed, emit, libraries)
  return { entry, segments, sections, bindings, rebases, libraries }
}
