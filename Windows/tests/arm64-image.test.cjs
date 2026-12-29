'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const parseImage = require('../lib/arm64-image.cjs')

const base = 0x100000000

// Metadata only. No executable instructions, Apple frameworks, or signing material.
function sample(chained = false) {
  const buf = Buffer.alloc(0x3000)
  const u32 = (at, n) => buf.writeUInt32LE(n, at)
  const u64 = (at, n) => buf.writeBigUInt64LE(BigInt(n), at)
  let position = 32,
    count = 0
  function command(type, length) {
    const p = position
    u32(p, type)
    u32(p + 4, length)
    count++
    position += length
    return p
  }
  function seg(name, vm, size, offset, prot, section) {
    const p = command(0x19, 72 + (section ? 80 : 0))
    buf.write(name, p + 8)
    u64(p + 24, vm)
    u64(p + 32, size)
    u64(p + 40, offset)
    u64(p + 48, prot ? size : 0)
    u32(p + 56, prot)
    u32(p + 60, prot)
    if (section) {
      u32(p + 64, 1)
      buf.write(section, p + 72)
      buf.write(name, p + 88)
      u64(p + 104, vm + 0x400)
      u64(p + 112, 0x50)
      u32(p + 120, offset + 0x400)
    }
    return p
  }
  seg('__PAGEZERO', 0, base, 0, 0)
  const text = seg('__TEXT', base, 4096, 0, 5, '__text')
  const data = seg('__DATA', base + 4096, 4096, 4096, 3, '__objc_classlist')
  seg('__LINKEDIT', base + 8192, 4096, 8192, 1)
  const version = command(0x32, 24)
  u32(version + 8, 2)
  u32(version + 12, 0x0e0000)
  const entry = command(0x80000028, 24)
  u64(entry + 8, 0x400)
  const encryption = command(0x2c, 24)
  const library = command(0xc, 64)
  u32(library + 8, 24)
  buf.write('/usr/lib/libobjc.A.dylib', library + 24)
  const link = 0x2000
  let info
  if (!chained) {
    info = command(0x80000022, 48)
    const bind = Buffer.from([
      0x11,
      0x40,
      ...Buffer.from('_objc_msgSend\0'),
      0x51,
      0x72,
      0,
      0x90,
      0x60,
      0x7f,
      0xc0,
      2,
      8,
      0,
    ])
    const lazy = Buffer.from([0x72, 0x30, 0x11, 0x40, ...Buffer.from('_UIApplicationMain\0'), 0x90, 0])
    bind.copy(buf, link)
    lazy.copy(buf, link + 64)
    u32(info + 16, link)
    u32(info + 20, bind.length)
    u32(info + 32, link + 64)
    u32(info + 36, lazy.length)
  } else {
    info = command(0x80000034, 16)
    u32(info + 8, link)
    u32(info + 12, 128)
    for (const [i, n] of [0, 32, 80, 88, 1, 2, 0].entries()) u32(link + 4 * i, n)
    u32(link + 32, 4)
    u32(link + 44, 24)
    u32(link + 56, 24)
    buf.writeUInt16LE(4096, link + 60)
    buf.writeUInt16LE(6, link + 62)
    u64(link + 64, 4096)
    buf.writeUInt16LE(1, link + 76)
    buf.writeUInt16LE(16, link + 78)
    u32(link + 80, 1)
    u32(link + 84, 4)
    buf.write('_OBJC_CLASS_$_UIView', link + 88)
    u64(0x1010, 0x8010000002000000n)
    u64(0x1018, 0x450)
  }
  for (const [i, n] of [0xfeedfacf, 0x100000c, 0, 2, count, position - 32].entries()) u32(4 * i, n)
  return { buf, entry, encryption, version, text, data, library, info, u32, u64 }
}

test('linked guest addresses, classic and lazy bindings are decoded without changing the file', () => {
  const { buf } = sample()
  const original = Buffer.from(buf)
  const layout = parseImage(buf)
  assert.deepEqual(buf, original)
  assert.equal(layout.entry, base + 0x400)
  assert.deepEqual(
    layout.segments.map((s) => [s.name, s.vm, s.prot]),
    [
      ['__TEXT', base, 5],
      ['__DATA', base + 0x1000, 3],
      ['__LINKEDIT', base + 0x2000, 1],
    ],
  )
  assert.deepEqual(layout.sections[1], { name: '__objc_classlist', vm: base + 0x1400, size: 80 })
  assert.deepEqual(layout.libraries, ['/usr/lib/libobjc.A.dylib'])
  assert.deepEqual(layout.rebases, [])
  assert.deepEqual(layout.bindings, [
    { address: base + 0x1000, name: '_objc_msgSend', addend: 0 },
    { address: base + 0x1008, name: '_objc_msgSend', addend: -1 },
    { address: base + 0x1018, name: '_objc_msgSend', addend: -1 },
    { address: base + 0x1030, name: '_UIApplicationMain', addend: 0 },
  ])
})

test('plain chained imports and in-image rebases resolve to guest addresses', () => {
  const { buf } = sample(true)
  const original = Buffer.from(buf)
  const layout = parseImage(buf)
  assert.deepEqual(buf, original)
  assert.deepEqual(layout.bindings, [{ address: base + 0x1010, name: '_OBJC_CLASS_$_UIView', addend: 6 }])
  assert.deepEqual(layout.rebases, [{ address: base + 0x1018, value: base + 0x450 }])
})

test('tagged pointers are rejected, with a specific diagnostic when SwiftUI is required', () => {
  const f = sample(true)
  f.u64(0x1018, 0x1000000450n)
  assert.throws(() => parseImage(f.buf), /ARM64/)
  f.buf.write('/System/SwiftUI.framework/SwiftUI\0', f.library + 24)
  assert.throws(() => parseImage(f.buf), {
    code: 'IFAKEOS_SWIFTUI',
    libraries: ['/System/SwiftUI.framework/SwiftUI'],
  })
})

test('the bundled ARM64 UIKit app resolves imports, including backwards dyld displacements', async () => {
  const path = require('node:path')
  const archive = await require('yauzl').openPromise(path.join(__dirname, '../examples/arm64/Rally.ipa'))
  let binary
  try {
    for await (const item of archive.eachEntry()) {
      if (item.fileName !== 'Payload/Rally.app/Rally') continue
      const stream = await archive.openReadStreamPromise(item)
      const bytes = []
      for await (const chunk of stream) bytes.push(chunk)
      binary = Buffer.concat(bytes)
    }
  } finally {
    archive.close()
  }
  const result = parseImage(binary)
  assert.ok(result.sections.some((s) => s.name === '__objc_classlist'))
  for (const symbol of ['_UIApplicationMain', '_objc_msgSend', '_OBJC_CLASS_$_UIResponder'])
    assert.ok(result.bindings.some((s) => s.name === symbol))
  assert.ok(
    result.bindings.every((s) =>
      result.segments.some(
        (seg) => seg.prot === 3 && s.address >= seg.vm && s.address + 8 <= seg.vm + seg.fileSize,
      ),
    ),
  )
})

test('reject protected images, wrong platforms, excessive and overlapping ranges and bad entries', () => {
  for (const change of [
    (f) => f.u32(f.encryption + 16, 1),
    (f) => f.u32(f.text + 68, 8),
    (f) => f.u32(f.version + 8, 7),
    (f) => f.u32(8, 2),
    (f) => f.u32(16, 0xffffffff),
    (f) => f.u32(36, 0),
    (f) => f.u64(f.entry + 8, 0x1100),
    (f) => f.u64(f.entry + 8, 2),
    (f) => f.u64(f.data + 24, base),
    (f) => f.u64(f.data + 40, 0),
    (f) => f.u64(f.data + 32, 0x10000000),
    (f) => f.u64(f.data + 104, base),
    (f) => f.u32(f.data + 120, 1),
    (f) => f.u32(f.data + 60, 7),
    (f) => f.u32(f.library + 8, 0xfffffffe),
  ]) {
    const fixture = sample()
    change(fixture)
    assert.throws(() => parseImage(fixture.buf), /ARM64|Protected/, String(change))
  }
  const { buf } = sample()
  for (const n of [0, 31, 32, 256, buf.length - 1])
    assert.throws(() => parseImage(buf.subarray(0, n)), /ARM64/)
})

test('reject malformed bindings, unsupported formats, duplicate fixups and out-of-page reads', () => {
  for (const [chained, change] of [
    [false, (f) => f.u32(f.info + 16, 0x1000)],
    [false, (f) => f.u32(f.info + 20, 3)],
    [false, (f) => (f.buf[0x2040] = 0x71)],
    [false, (f) => (f.buf[0x2041] = 0)],
    [false, (f) => (f.buf[0x2040] = 0xd0)],
    [true, (f) => f.u32(f.info + 12, 23)],
    [true, (f) => f.u32(0x2010, 0x7fffffff)],
    [true, (f) => f.buf.writeUInt16LE(1, 0x203e)],
    [true, (f) => f.buf.writeUInt16LE(4092, 0x204e)],
    [true, (f) => f.u64(0x1010, 0xfff8000000000000n)],
    [true, (f) => f.u64(0x1010, 0x8000000000000001n)],
  ]) {
    const fixture = sample(chained)
    change(fixture)
    assert.throws(() => parseImage(fixture.buf), /ARM64/, String(change))
  }
})
