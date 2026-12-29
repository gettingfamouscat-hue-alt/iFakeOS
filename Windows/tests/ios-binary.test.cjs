'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { createPackageStore } = require('../lib/packages.cjs')
const inspectNative = require('../lib/ios-binary.cjs')
const { zip, sampleIPA } = require('./fixtures/archives.cjs')

// Synthetic metadata with zero-filled payloads. No program or signing material.
function image({ subtype = 6, wide = false, version = 0, protectedFlag = 0, platform = 0 } = {}) {
  function record(...words) {
    const bytes = Buffer.alloc(words.length * 4)
    words.forEach((value, i) => bytes.writeUInt32LE(value, 4 * i))
    return bytes
  }
  const text = wide
    ? record(0x19, 72, 0, 0, 0, 0, 0, 1, 4096, 0, 0, 0, 4096, 0, 7, 5, 0, 0)
    : record(1, 56, 0, 0, 0, 0, 4096, 4096, 0, 4096, 7, 5, 0, 0)
  text.write('__TEXT', 8)
  const commands = [
    text,
    wide ? record(0x80000028, 24, 512, 0, 0, 0) : record(5, 84, 1, 17, ...Array(15).fill(0), 4096 + 512, 0),
    wide ? record(0x2c, 24, 512, 64, protectedFlag, 0) : record(0x21, 20, 512, 64, protectedFlag),
  ]
  if (platform) commands.push(record(0x32, 24, platform, version, version, 0))
  else if (version) commands.push(record(0x25, 16, version, version))
  const data = Buffer.concat(commands)
  const header = record(
    wide ? 0xfeedfacf : 0xfeedface,
    wide ? 0x100000c : 12,
    wide ? 0 : subtype,
    2,
    commands.length,
    data.length,
    0,
  )
  return Buffer.concat([header, ...(wide ? [record(0)] : []), data], 4096)
}

function fat(parts, wide = false) {
  const data = Buffer.alloc((parts.length + 1) * 32768)
  data.writeUInt32BE(wide ? 0xcafebabf : 0xcafebabe)
  data.writeUInt32BE(parts.length, 4)
  parts.forEach((part, i) => {
    const cursor = 8 + i * (wide ? 32 : 20)
    const offset = 32768 * (i + 1)
    data.writeUInt32BE(part.readUInt32LE(4), cursor)
    data.writeUInt32BE(part.readUInt32LE(8), cursor + 4)
    data.writeUInt32BE(offset, cursor + (wide ? 12 : 8))
    data.writeUInt32BE(part.length, cursor + (wide ? 20 : 12))
    data.writeUInt32BE(15, cursor + (wide ? 24 : 16))
    part.copy(data, offset)
  })
  return data
}

const bundle = 'Payload/Example.app/'
function ipa(binary, info = {}, extras = []) {
  const fields = { CFBundleIdentifier: 'com.example.one', CFBundleExecutable: 'Example', ...info }
  const plist =
    '<plist><dict>' +
    Object.entries(fields)
      .map(([key, value]) => '<key>' + key + '</key><string>' + value + '</string>')
      .join('') +
    '</dict></plist>'
  return zip([[bundle + 'Example', binary], ...extras, [bundle + 'Info.plist', plist]])
}

async function setup(t) {
  const dir = await fs.mkdtemp(join(tmpdir(), 'ifakeos-binary-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true, maxRetries: 3 }))
  const path = join(dir, 'sample.ipa')
  const library = join(dir, 'library')
  const store = createPackageStore(library)
  async function read(binary, info, extras) {
    await fs.writeFile(path, ipa(binary, info, extras))
    return (await store.inspect(path)).native
  }
  return { read, store, path, library }
}

test('ARM deployment targets distinguish plausible early device apps from later builds', async (t) => {
  const { read } = await setup(t)
  const armv7 = image({ subtype: 9 })
  assert.deepEqual(await read(image()), { cpu: 'armv6', minOS: '', status: 'legacy' })
  assert.deepEqual(await read(armv7, { MinimumOSVersion: '3.1.3' }), {
    cpu: 'armv7',
    minOS: '3.1.3',
    status: 'legacy',
  })
  assert.equal((await read(armv7)).status, 'unsupported')
  assert.equal((await read(armv7, { DTSDKName: 'iphoneos3.2' })).status, 'legacy')
  assert.equal((await read(image(), { DTSDKName: 'iphoneos5.1' })).status, 'unsupported')
  assert.equal((await read(image({ version: 0x20000 }))).status, 'legacy')
  assert.equal((await read(image({ version: 0x40002 }))).status, 'legacy')
  assert.equal((await read(image({ version: 0x40100 }), { MinimumOSVersion: '3.0' })).status, 'modern')
  assert.equal((await read(image({ version: 0x30100 }), { MinimumOSVersion: '6.1' })).status, 'modern')
  assert.equal((await read(image(), { MinimumOSVersion: '3.2.1xx' })).status, 'unsupported')
  assert.equal((await read(image(), { MinimumOSVersion: '1.1' })).status, 'unsupported')
  assert.equal((await read(image(), { DTPlatformName: 'iphonesimulator' })).status, 'unsupported')
  assert.equal((await read(image({ version: 0x30000, platform: 7 }))).status, 'unsupported')
  assert.deepEqual(await read(image({ wide: true, version: 0x100200, platform: 2 })), {
    cpu: 'arm64',
    minOS: '16.2',
    status: 'modern',
  })
})

test('fat tables validate every slice, including protected slices and the 64-bit format', async (t) => {
  const { read } = await setup(t)
  const early = image({ version: 0x30000 })
  const later = image({ subtype: 9, version: 0x40002 })
  const universal = fat([early, later])
  assert.deepEqual(await read(universal), { cpu: 'armv6, armv7', minOS: '4.0.2', status: 'legacy' })
  assert.equal((await read(image({ protectedFlag: 1 }))).status, 'protected')
  for (const wide of [true, false]) {
    const arm64 = image({ wide: true, version: 0x90000 })
    assert.equal((await read(fat([later, arm64], wide))).status, 'modern')
    const mixed = fat([early, image({ wide: true, protectedFlag: 2 })], wide)
    assert.equal((await read(mixed)).status, 'protected')
  }
  const highOffset = fat([early], true)
  highOffset.writeUInt32BE(1, 16)
  assert.equal((await read(highOffset)).status, 'unsupported')
  for (const [offset, value] of [
    [4, 0xffffffff],
    [16, 32769],
    [16, 0],
    [32, 6],
    [36, 32768],
    [40, 0xffffffff],
  ]) {
    const bad = Buffer.from(universal)
    bad.writeUInt32BE(value, offset)
    assert.equal((await read(bad)).status, 'unsupported')
  }
})

test('malformed executable metadata stays archival without suppressing independent web previews', async (t) => {
  const { read, path, store } = await setup(t)
  for (const [offset, value] of [
    [0, 0],
    [4, 7],
    [8, 11],
    [12, 6],
    [16, 0],
    [20, 0xffffffff],
    [32, 0],
    [32, 9],
    [64, 5000],
    [84 + 76, 0],
    [168 + 4, 24],
  ]) {
    const invalid = image()
    invalid.writeUInt32LE(value, offset)
    assert.equal((await read(invalid)).status, 'unsupported')
  }
  assert.equal((await read(image().subarray(0, 160))).status, 'unsupported')
  assert.equal((await read(image(), { CFBundleExecutable: 'missing' })).status, 'unsupported')
  assert.equal((await read(image(), {}, [[bundle + 'example', image()]])).status, 'unsupported')
  assert.equal(
    (await read(image(), { CFBundleExecutable: 'extra/Other' }, [[bundle + 'extra/Other', image()]])).status,
    'unsupported',
  )
  assert.equal((await read(image(), {}, [['Payload/Other.app/Example', image()]])).status, 'unsupported')
  const mismatch = ipa(image())
  mismatch[30] ^= 1
  await fs.writeFile(path, mismatch)
  assert.equal((await store.inspect(path)).native.status, 'unsupported')
  const badCRC = ipa(image())
  const firstRecord = badCRC.readUInt32LE(badCRC.length - 6)
  badCRC[14] ^= 1
  badCRC[firstRecord + 16] ^= 1
  await fs.writeFile(path, badCRC)
  assert.equal((await store.inspect(path)).native.status, 'unsupported')
  await fs.writeFile(path, ipa('invalid', {}, [[bundle + 'www/index.html', 'hello']]))
  const web = await store.inspect(path)
  assert.equal(web.native.status, 'unsupported')
  assert.equal(web.webApp, true)
  await fs.writeFile(path, sampleIPA())
  assert.equal((await store.inspect(path)).native, undefined)
  const oversize = { uncompressedSize: 300 * 1024 * 1024, compressedSize: 20 }
  let opened = false
  assert.equal(
    (
      await inspectNative(
        {
          openReadStreamPromise() {
            opened = true
          },
        },
        oversize,
        { CFBundleExecutable: 'Example' },
      )
    ).status,
    'unsupported',
  )
  assert.equal(opened, false)
})

test('upgrade reads old manifests without editing descriptors or installed archive bytes', async (t) => {
  const { store, path, library } = await setup(t)
  const original = ipa(image({ version: 0x30200 }))
  await fs.writeFile(path, original)
  const preview = await store.inspect(path)
  const installed = await store.install(path, preview.sha256)
  assert.deepEqual(installed.native, preview.native)
  assert.equal(installed.native.status, 'legacy')
  const filename = (await fs.readdir(library)).find((file) => file.endsWith('.json'))
  const descriptor = join(library, filename)
  const prior = { ...installed }
  delete prior.native
  const before = JSON.stringify(prior)
  await fs.writeFile(descriptor, before)
  const reopened = createPackageStore(library)
  assert.deepEqual(await reopened.list(), [installed])
  assert.deepEqual(await reopened.list(), [installed])
  assert.equal(await fs.readFile(descriptor, 'utf8'), before)
  assert.deepEqual(await fs.readFile(join(library, installed.sha256 + '.archive')), original)
})
