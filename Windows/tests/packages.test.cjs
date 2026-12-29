'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const zlib = require('node:zlib')
const { PNG } = require('pngjs')
const { createPackageStore } = require('../lib/packages.cjs')
const { sampleIPA, sampleDeb, sampleTheme, zip, tar, ar } = require('./fixtures/archives.cjs')

async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ifakeos-test-'))
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 3 }))
  const folder = path.join(root, 'library')
  const store = createPackageStore(folder)
  const write = async (data, name = 'test.ipa') => {
    const file = path.join(root, name)
    await fs.writeFile(file, data)
    return file
  }
  return { folder, store, write }
}

test('XML IPA preview, immutable snapshot, persistence, update and removal', async (t) => {
  const { folder, store, write } = await setup(t)
  const original = sampleIPA()
  const file = await write(original, 'App.IPA')
  const preview = await store.inspect(file)
  assert.equal(preview.name, 'Sample App')
  assert.equal(preview.version, '1.0')
  assert.equal(preview.type, 'ipa')
  assert.equal(preview.webApp, false)
  assert.equal(preview.fileCount, 2)
  assert.equal(preview.installedAt, null)
  assert.deepEqual(await store.list(), [])
  const installed = await store.install(file, preview.sha256)
  assert.ok(installed.installedAt)
  assert.deepEqual(await createPackageStore(folder).list(), [installed])
  assert.deepEqual(await fs.readFile(path.join(folder, preview.sha256 + '.archive')), original)
  await write(sampleIPA('2'), 'App.IPA')
  await assert.rejects(store.install(file, preview.sha256), /changed/)
  assert.deepEqual(await store.list(), [installed])
  const second = await store.install(file, (await store.inspect(file)).sha256)
  assert.equal(second.version, '2')
  assert.deepEqual(await store.list(), [second])
  assert.equal((await fs.readdir(folder)).length, 2)
  assert.equal(await store.remove('../../test'), false)
  assert.equal(await store.remove(preview.id), true)
  assert.deepEqual(await fs.readdir(folder), [])
  assert.deepEqual(await fs.readFile(file), sampleIPA('2'))
})

test('binary plist, Unicode app name and re-encoded PNG icon', async (t) => {
  const { store, write } = await setup(t)
  // Generated with Python plistlib.FMT_BINARY.
  const info = Buffer.from(
    'YnBsaXN0MDDVAQIDBAUGBw0OD18QE0NGQnVuZGxlRGlzcGxheU5hbWVdQ0ZCdW5kbGVJY29uc18QEkNGQnVuZGxlSWRlbnRpZmllcl8QGkNGQnVuZGxlU2hvcnRWZXJzaW9uU3RyaW5nXxAQTWluaW11bU9TVmVyc2lvbmcAVABlAHMAdAAgJgD+D9EICV8QE0NGQnVuZGxlUHJpbWFyeUljb27RCgtfEBFDRkJ1bmRsZUljb25GaWxlc6EMVUNsb3VkXxASY29tLmV4YW1wbGUuc2FtcGxlUzIuMVQxNi4wCBMpN0xpfIuOpKe7vcPY3AAAAAAAAAEBAAAAAAAAABAAAAAAAAAAAAAAAAAAAADh',
    'base64',
  )
  const icon = PNG.sync.write({ width: 1, height: 1, data: Buffer.from([50, 60, 70, 255]) })
  const metadata = await store.inspect(
    await write(
      zip([
        ['Payload/Cloud.app/Info.plist', info],
        ['Payload/Cloud.app/Cloud@2x.png', icon],
      ]),
    ),
  )
  assert.equal(metadata.name, 'Test ☀️')
  assert.equal(metadata.minOS, '16.0')
  assert.equal(metadata.version, '2.1')
  assert.match(metadata.icon, /^data:image\/png;base64,/)
})

test('Debian control and payload, including inert package scripts', async (t) => {
  const { store, folder, write } = await setup(t)
  const file = await write(sampleDeb(), 'sample.deb')
  const preview = await store.inspect(file)
  assert.equal(preview.id, 'com.example.deb')
  assert.equal(preview.themeIcons, undefined)
  assert.equal(preview.name, 'Sample Tweak')
  assert.equal(preview.description, 'Sample More detail')
  assert.equal(preview.minOS, '15.0')
  assert.deepEqual(preview.files, ['var/jb/Library/Example/Notes.txt'])
  const installed = await store.install(file, preview.sha256)
  assert.deepEqual(await store.list(), [installed])
  assert.equal((await fs.readdir(folder)).length, 2)
})

test('legacy Debian LZMA data supports unknown sizes and enforces resource limits', async (t) => {
  const { store, write } = await setup(t)
  // Python tarfile + lzma.FORMAT_ALONE, preset 9. One inert text file,
  // a 64 MiB dictionary and the unknown-size header used in older packages.
  const bytes = Buffer.from(
    'XQAAAAT//////////wAXC8YIMYWmquTGjK+0CPSbCAPk97c3vKwLUweyUQ/1qSjn2uC3Jm2BG604Y9vJgnjhTmLCFMwZSOH3Pe1LS10lzEhcV1a6zYhwkQaIm004EUqH1YOtBjTsaWsieUTXY3FHZoouIIKXUYZvii0RnyquXo5qlqG5S67D//yDpkA=',
    'base64',
  )
  const inspect = async (payload) => {
    const archive = ar([
      ['control.tar.gz', zlib.gzipSync(tar([['control', 'Package: example.notes\nVersion: 1\n']]))],
      ['data.tar.lzma', payload],
    ])
    return store.inspect(await write(archive, 'legacy.deb'))
  }
  const item = await inspect(bytes)
  assert.equal(item.id, 'example.notes')
  assert.deepEqual(item.files, ['Library/Example/Notes.txt'])
  const largeDict = Buffer.from(bytes)
  largeDict.writeUInt32LE(128 * 1024 * 1024, 1)
  await assert.rejects(inspect(largeDict), /memory/i)
  const largeOutput = Buffer.from(bytes)
  largeOutput.writeBigUInt64LE(512n * 1024n * 1024n, 5)
  await assert.rejects(inspect(largeOutput), /limit/i)
  await assert.rejects(inspect(bytes.subarray(0, 42)), /Cannot read this DEB/)
})

test('IPA web content must be in the main bundle and uses case-sensitive full paths', async (t) => {
  const { store, write } = await setup(t)
  for (const [file, expected] of [
    ['Payload/Sample.app/www/index.html', true],
    ['Payload/Sample.app/public/index.html', true],
    ['Payload/Another.app/www/index.html', false],
    ['Payload/Sample.app/WWW/index.html', false],
    ['Payload/Sample.app/public/Index.html', false],
    ['Payload/Sample.app/www/index.html/', false],
  ]) {
    const extras = Array.from({ length: expected ? 1001 : 0 }, (_, n) => ['other/' + n, ''])
    extras.push([file, '<p>Local test</p>'])
    const item = await store.inspect(await write(sampleIPA('1.0', extras)))
    assert.equal(item.webApp, expected, file)
    if (expected) assert.ok(!item.files.includes(file))
  }
})

test('Debian IconBundles are limited to recognized regular PNGs and persist on install', async (t) => {
  const { store, folder, write } = await setup(t)
  const image = PNG.sync.write({ width: 1, height: 1, data: Buffer.from([20, 40, 80, 255]) })
  const file = await write(
    sampleTheme([
      ['IconBundles/xyz.willy.Zebra@3x~iphone.png', image],
      ['IconBundles/com.apple.camera.png', image, '2'],
      ['IconBundles/com.apple.mobilephone.png', Buffer.alloc(256 * 1024 + 1)],
      ['IconBundles/com.apple.mobilesms.png', Buffer.from('not an image'.repeat(8))],
      ['Library/Other/com.apple.maps.png', image],
      ['IconBundles/com.apple.weather.html', image],
      ['IconBundles/__proto__.png', image],
      ['IconBundles/com.apple.unknown.png', image],
    ]),
    'theme.deb',
  )
  const preview = await store.inspect(file)
  assert.equal(preview.id, 'com.example.theme')
  assert.deepEqual(Object.keys(preview.themeIcons).sort(), ['safari', 'settings', 'zebra'])
  const installed = await store.install(file, preview.sha256)
  assert.deepEqual(await createPackageStore(folder).list(), [installed])
  const icon = installed.themeIcons.safari
  assert.match(icon, /^data:image\/png;base64,/)
  assert.equal(PNG.sync.read(Buffer.from(icon.split(',')[1], 'base64')).width, 128)
  assert.equal(await store.remove(installed.id), true)
  assert.deepEqual(await store.list(), [])
})

test('excessive theme PNG attempts are skipped without rejecting the package', async (t) => {
  const { store, write } = await setup(t)
  const image = PNG.sync.write({ width: 1, height: 1, data: Buffer.from([20, 40, 80, 255]) })
  const extras = Array.from({ length: 35 }, (_, i) => [
    i + '/IconBundles/com.apple.maps.png',
    Buffer.alloc(60),
  ])
  extras.push(['IconBundles/com.apple.camera.png', image])
  const item = await store.inspect(await write(sampleTheme(extras), 'theme.deb'))
  assert.equal(item.fileCount, 38)
  assert.deepEqual(Object.keys(item.themeIcons), ['safari', 'settings'])
})

test('XZ Debian packages indexed from streams', async (t) => {
  const { store, write } = await setup(t)
  // Generated with Python tarfile and lzma.
  const control = Buffer.from(
    '/Td6WFoAAATm1rRGAgAhARYAAAB0L+Wj4Cf/AJpdABcLyOfZ5dHD1ZV9QtvcDlxs1FkS8hVsOz97X8fT4aztnn5PfzH1I6M0P/dhezyPKYcMu1ANCOKaWqwhMz3EzAGzizvh9DqsX4M4O6Bp5NCGUKElV5dlOv6dJrSurWrzRxVwv0YJ0Npc3ya4aHOmu7/7Uo9xczLcrMPAhLd/noB8vqVQjXPoLR5SFyetEVj34S3IGBuh2snnKwAAAAB0DQ7FLVQRIgABtgGAUAAAjpVDs7HEZ/sCAAAAAARZWg==',
    'base64',
  )
  const data = Buffer.from(
    '/Td6WFoAAATm1rRGAgAhARYAAAB0L+Wj4Cf/AHxdABcLy0ZiQimzwqPfZmT2hme/njbS278sSYUzrClWOkJm6xTUT+SQe7cVVip6IF55obgG04ESYPbw5cBeCXIe5oYu8I/5jPrkNMhs8qHyv833kPn10c+C2iufV0Y1qvq+zJ+FSs128VWNOlqexnkdDnyJp2UoMW4k9RBJHAAAgS45MyVQAh4AAZgBgFAAAMjx5Y6xxGf7AgAAAAAEWVo=',
    'base64',
  )
  const file = await write(
    ar([
      ['control.tar.xz', control],
      ['data.tar.xz', data],
    ]),
    'sample.deb',
  )
  const preview = await store.inspect(file)
  assert.equal(preview.id, 'com.example.deb')
  assert.deepEqual(preview.files, ['var/jb/Library/Foo.bundle/Info.plist'])
})

test('mixed uncompressed and zstd Debian members', async (t) => {
  const { store, write } = await setup(t)
  const file = await write(
    ar([
      ['control.tar', tar([['control', 'Package: local.app\nVersion: 1\n']])],
      [
        'data.tar.zst',
        zlib.zstdCompressSync(
          tar([
            ['lib/A', Buffer.alloc(100000)],
            ['lib/B', 'tail'],
          ]),
        ),
      ],
    ]),
    'sample.deb',
  )
  assert.deepEqual((await store.inspect(file)).files, ['lib/A', 'lib/B'])
})

test('unsafe or malformed archives are rejected without installing files', async (t) => {
  const { store, write, folder } = await setup(t)
  const info = '<plist><dict><key>CFBundleIdentifier</key><string>example.App</string></dict></plist>'
  const app = 'Payload/Example.app/Info.plist'
  for (const archive of [
    zip([
      [app, info],
      ['../../bad', 'x'],
    ]),
    zip([
      [app, info],
      ['C:\\Windows\\bad', 'x'],
    ]),
    zip([
      [app, info],
      [app, info],
    ]),
    zip([[app, Buffer.alloc(3 * 1024 * 1024)]]),
    zip([[app, 'bplist00']]),
    zip([[app, '<!DOCTYPE plist [<!ENTITY ext SYSTEM "file:///example">]>' + info]]),
    zip([['NoApp.txt', 'empty']]),
    Buffer.from('invalid'),
  ])
    await assert.rejects(store.install(await write(archive)), /Cannot read this IPA/)
  for (const archive of [
    sampleDeb('./../../bad'),
    sampleDeb('/outside'),
    sampleDeb().subarray(0, 220),
    ar([
      ['control.tar.gz', Buffer.from('invalid')],
      ['data.tar', tar([])],
    ]),
  ])
    await assert.rejects(store.install(await write(archive, 'test.deb')), /Cannot read this DEB/)
  await assert.rejects(store.inspect(await write('not a package', 'test.txt')), /Choose/)
  assert.deepEqual(await fs.readdir(folder), [])
})
