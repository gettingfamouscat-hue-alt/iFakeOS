'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { zip, sampleIPA } = require('./fixtures/archives.cjs')
const { openWebAssets } = require('../lib/web-assets.cjs')
const { createPackageStore } = require('../lib/packages.cjs')

const root = 'Payload/Example.app/'
const info = [
  root + 'Info.plist',
  '<plist><dict><key>CFBundleIdentifier</key><string>local.example</string></dict></plist>',
]
const page = [root + 'www/index.html', '<p>Example</p>']

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ifakeos-web-assets-'))
  const file = path.join(dir, 'test.ipa')
  const readers = []
  t.after(async () => {
    for (const reader of readers) reader.close()
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 })
  })
  async function open(data) {
    await fs.writeFile(file, data)
    const web = await openWebAssets(file)
    readers.push(web)
    return web
  }
  return { open, dir, file }
}

test('read an installed Cordova front end as inert bytes without extracting any files', async (t) => {
  const { dir, file } = await fixture(t)
  const code = '// offline JavaScript asset'
  const original = zip([
    info,
    page,
    [root + 'www/a b/é.js', code],
    [root + 'www/theme.css', 'body{}'],
    [root + 'www/lib.dylib', 'ignored'],
    [root + 'www/.private.txt', 'ignored'],
    [root + 'public/index.html', 'other'],
    [root + 'public/unrelated.png', 'ignored'],
    [root + 'private.json', 'ignored'],
  ])
  await fs.writeFile(file, original)
  const installed = path.join(dir, 'installed')
  const store = createPackageStore(installed)
  const manifest = await store.install(file, (await store.inspect(file)).sha256)
  const archive = path.join(installed, manifest.sha256 + '.archive')
  const web = await openWebAssets(archive)
  try {
    assert.deepEqual(await web.read('/'), { mime: 'text/html', data: Buffer.from(page[1]) })
    assert.deepEqual(await web.read('/index.html'), await web.read('/'))
    assert.deepEqual(await web.read('/a%20b/%C3%A9.js'), { mime: 'text/javascript', data: Buffer.from(code) })
    assert.equal((await web.read('/theme.css')).mime, 'text/css')
    for (const url of [
      '/private.json',
      '/unrelated.png',
      '/.private.txt',
      '/lib.dylib',
      '/Info.plist',
      'index.html',
      '//index.html',
      '/../index.html',
      '/%2e/index.html',
      '/%2e%2E/index.html',
      '/a%20b%2F%C3%A9.js',
      '/a%20b%5C%C3%A9.js',
      '/a%2520b/%C3%A9.js',
      '/%',
      '/%00',
      '/C:/index.html',
    ]) {
      assert.equal(await web.read(url), null, url)
    }
  } finally {
    web.close()
  }
  assert.deepEqual(await fs.readFile(archive), original)
  assert.equal((await fs.readdir(installed)).length, 2)
})

test('Capacitor entry, limited parallel reads and safe close', async (t) => {
  const { open } = await fixture(t)
  const web = await open(zip([[root + 'public/index.html', 'hello'], info]))
  const results = await Promise.all(Array.from({ length: 100 }, () => web.read('/')))
  assert.equal(results.filter(Boolean).length, 68)
  assert.equal(results[0].data.toString(), 'hello')
  const pending = Array.from({ length: 25 }, () => web.read('/'))
  web.close()
  web.close()
  assert.ok((await Promise.all(pending)).every((x) => x === null))
  assert.equal(await web.read('/'), null)
})

test('unsupported locations, duplicates, links, oversized content and unsafe archive paths fail closed', async (t) => {
  const { open } = await fixture(t)
  const link = zip([info, page])
  const lastCentral = link.lastIndexOf(Buffer.from('504b0102', 'hex'))
  link.writeUInt32LE(0xa1ff0000, lastCentral + 38)
  const tooLarge = zip([info, page])
  tooLarge.writeUInt32LE(16 * 1024 * 1024 + 1, lastCentral + 24)
  for (const data of [
    sampleIPA(),
    zip([page]),
    zip([info, ['Payload/Other.app/www/index.html', 'wrong app']]),
    zip([info, [root + 'assets/index.html', 'wrong directory']]),
    zip([info, page, page]),
    zip([info, page, [root + 'www/../other.txt', 'invalid']]),
    link,
    tooLarge,
  ])
    await assert.rejects(open(data))
})

test('bad CRC never returns a partial resource', async (t) => {
  const { open } = await fixture(t)
  const archive = zip([info, page, [root + 'www/photo.jpg', 'example']])
  archive.writeUInt32LE(0, archive.lastIndexOf(Buffer.from('504b0102', 'hex')) + 16)
  const web = await open(archive)
  assert.equal(await web.read('/photo.jpg'), null)
  assert.ok(await web.read('/'))
})

test('inspection and launch agree on document roots and ZIP order cannot change precedence', async (t) => {
  const { open, file, dir } = await fixture(t)
  const store = createPackageStore(path.join(dir, 'packages'))
  const paths = ['www/', 'public/', '', 'Web/', 'dist/']
  for (let i = 0; i < paths.length; i++) {
    const entries = paths
      .slice(i)
      .reverse()
      .flatMap((prefix) => [
        [root + prefix + 'index.html', 'page:' + prefix],
        [root + prefix + 'assets/site.css', 'style:' + prefix],
      ])
    const web = await open(zip([...entries, info]))
    assert.equal((await store.inspect(file)).webApp, true)
    assert.equal((await web.read('/')).data.toString(), 'page:' + paths[i])
    assert.equal((await web.read('/assets/site.css')).data.toString(), 'style:' + paths[i])
    assert.equal(await web.read('/Web/index.html'), null)
    web.close()
  }
})

test('a root page cannot expose native or unrelated files through a static extension', async (t) => {
  const { open } = await fixture(t)
  const protectedPaths = [
    'Frameworks/App.framework/flutter_assets/assets/a.png',
    'Frameworks/public.txt',
    'PlugIns/Helper.appex/index.html',
    'assets/Secret.app/private.png',
    'assets/Frameworks/secret.css',
    'assets/embedded.mobileprovision/demo.js',
    '_CodeSignature/code.json',
    'embedded.mobileprovision',
    'Info.plist',
    'docs/help.html',
    'private.json',
  ]
  const web = await open(
    zip([
      info,
      [root + 'index.html', '<script src="app.js"></script>'],
      [root + 'app.js', '// example'],
      ...protectedPaths.filter((name) => name !== 'Info.plist').map((name) => [root + name, 'other']),
    ]),
  )
  assert.equal((await web.read('/app.js')).mime, 'text/javascript')
  for (const name of protectedPaths) assert.equal(await web.read('/' + name), null, name)
})

test('Flutter web assets require a matching web build and never pick up docs or nested apps', async (t) => {
  const { open, file, dir } = await fixture(t)
  const store = createPackageStore(path.join(dir, 'packages'))
  const flutter = 'Frameworks/App.framework/flutter_assets/'
  for (const prefix of ['flutter_assets/web/', flutter, flutter + 'assets/web/']) {
    const web = await open(
      zip([
        info,
        [root + prefix + 'index.html', '<p>Web build</p>'],
        [root + prefix + 'main.dart.js', '// example'],
        [root + prefix + 'assets/fonts/test.woff2', 'test'],
      ]),
    )
    assert.equal((await store.inspect(file)).webApp, true)
    assert.equal((await web.read('/main.dart.js')).mime, 'text/javascript')
    assert.equal((await web.read('/assets/fonts/test.woff2')).mime, 'font/woff2')
    web.close()
  }
  for (const prefix of [flutter, 'docs/', 'PlugIns/Other.app/www/', flutter + 'assets/help/']) {
    const entries = [info, [root + prefix + 'index.html', 'only a document']]
    if (prefix !== flutter) entries.push([root + prefix + 'main.dart.js', '// example'])
    await assert.rejects(open(zip(entries)), /no supported web interface/)
    assert.equal((await store.inspect(file)).webApp, false)
  }
})

test('legacy lists detect new web layouts in memory, while current invalid entries stay rejected', async (t) => {
  const { file, dir } = await fixture(t)
  const installed = path.join(dir, 'packages')
  const store = createPackageStore(installed)
  await fs.writeFile(file, zip([info, [root + 'Web/index.html', 'hello']]))
  const item = await store.install(file)
  const name = (await fs.readdir(installed)).find((name) => name.endsWith('.json'))
  const descriptor = path.join(installed, name)
  for (const webApp of [undefined, false]) {
    const json = JSON.stringify({ ...item, webApp })
    await fs.writeFile(descriptor, json)
    assert.equal((await store.list())[0].webApp, true)
    assert.equal(await fs.readFile(descriptor, 'utf8'), json)
  }
  await fs.writeFile(file, zip([info, [root + 'index.html', '']]))
  assert.equal((await store.install(file)).webApp, false)
  assert.equal((await store.list())[0].webApp, false)
})
