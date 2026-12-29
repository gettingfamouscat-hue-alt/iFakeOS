'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { createHash } = require('node:crypto')
const { gunzipSync, gzipSync } = require('node:zlib')
const { createCatalog, generateSnapshot } = require('../lib/catalog.cjs')
const { createPackageStore } = require('../lib/packages.cjs')
const { sampleDeb, sampleTheme, sampleIPA } = require('./fixtures/archives.cjs')

const bytes = sampleDeb()
const digest = createHash('sha256').update(bytes).digest('hex')
const stanza = (name, path, tags = '') =>
  [
    'Package: com.example.' + name.toLowerCase(),
    'Version: 1.0',
    'Name: ' + name,
    'Description: This text should stay out of snapshots.',
    'Section: Tweaks',
    'Filename: ' + path,
    'SHA256: ' + digest,
    'Size: ' + bytes.length,
    'Tag: ' + tags,
  ].join('\n')
const body = [
  stanza('Arkrome', './debs/arkrome.deb').replace('com.example.arkrome', 'com.dpkg.arkrome'),
  stanza('Premium', './debs/premium.deb', 'cydia::commercial'),
  stanza('External', 'https://example.com/evil.deb'),
  stanza('Traversal', './debs/../../evil.deb'),
  stanza('Escaped', './debs/%2e%2e%2fevil.deb'),
  stanza('Missing', './debs/missing.deb').replace(digest, ''),
  stanza('RestrictedOne', 'debs/example.deb') + '\nDescription: Extra data\n Key logger',
  stanza('RestrictedTwo', 'debs/vaping.deb'),
  stanza('RestrictedThree', 'debs/example.deb', 'sports betting'),
  stanza('RestrictedFour', 'debs/example.deb').replace('Name: RestrictedFour', 'Name: Adult Only'),
  ...Array.from({ length: 55 }, (_, i) => stanza('Test' + i, 'debs/example.deb')),
].join('\n\n')

async function setup(t) {
  const root = await fs.mkdtemp(join(tmpdir(), 'ifakeos-catalog-'))
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 3 }))
  const cacheDir = join(root, 'cache'),
    examplesDir = join(root, 'Examples')
  await fs.mkdir(cacheDir)
  await fs.mkdir(examplesDir)
  await fs.writeFile(join(examplesDir, 'Hue.ipa'), sampleIPA())
  await fs.writeFile(join(examplesDir, 'Sample Theme.deb'), sampleTheme())
  const get = { online: true, mode: 'ok', requests: [] }
  t.mock.method(global, 'fetch', async (url, options) => {
    get.requests.push([url, options.redirect])
    if (get.mode === 'offline') throw Error('Network unavailable')
    if (url === 'https://cydia.olsro.fr/bigboss/Packages.gz') return new Response(gzipSync(body))
    if (url === 'https://cdn.altstore.io/file/altstore/apps.json') {
      const release = {
        version: '1.5',
        size: bytes.length,
        sha256: digest,
        downloadURL: 'https://cdn.altstore.io/file/altstore/apps/delta/1_5.ipa',
      }
      return Response.json({
        apps: [
          {
            name: 'Delta',
            bundleIdentifier: 'com.rileytestut.Delta',
            versions: [{ ...release, version: '2.1', sha256: null }, release],
          },
          { name: 'Clip', bundleIdentifier: 'com.rileytestut.Clip', beta: true, versions: [release] },
          {
            name: 'AltStore',
            bundleIdentifier: 'com.rileytestut.AltStore',
            patreon: { pledge: 1 },
            versions: [release],
          },
        ],
      })
    }
    if (url === 'https://cydia.olsro.fr/bigboss/debs/arkrome.deb') {
      if (get.mode === 'corrupt') return new Response(Buffer.alloc(bytes.length))
      if (get.mode === 'large') return new Response(Buffer.alloc(bytes.length + 10))
      if (get.mode === 'redirect') return Response.redirect('https://example.com/other.deb')
      return new Response(bytes)
    }
    return new Response('', { status: 503 })
  })
  const filename = join(cacheDir, 'catalog.json.gz')
  const summary = await generateSnapshot(filename)
  assert.equal(summary.failed.length, 4)
  const open = () => createCatalog({ cacheDir, examplesDir, isOnline: () => get.online })
  return { ...open(), open, get, cacheDir, examplesDir, filename }
}

test('local lookup, pagination and bundled examples work offline without contacting any server', async (t) => {
  const { search, prepare, get, filename, examplesDir } = await setup(t)
  get.online = false
  const facts = gunzipSync(await fs.readFile(filename)).toString()
  assert.doesNotMatch(facts, /stay out of snapshots|example\.com|evil\.deb|premium\.deb/)
  const page = await search('test', 'DEB', 1)
  assert.equal(page.total, 55)
  assert.equal(page.items.length, 15)
  const [item] = (await search('com.dpkg.ARKROME', 'BigBoss')).items
  assert.equal(item.name, 'Arkrome')
  assert.equal(item.available, true)
  assert.equal(item.filename, undefined)
  assert.equal((await search('', 'Bundled')).items.length, 2)
  const [theme] = (await search('Sample Theme')).items
  assert.deepEqual(await prepare(theme.key), {
    filePath: join(examplesDir, 'Sample Theme.deb'),
    id: 'com.example.theme',
  })
  assert.equal((await search('', 'AltStore')).total, 1)
  assert.equal((await search('Delta', 'IPA')).items[0].version, '1.5')
  await assert.rejects(prepare(item.key), /Connect/)
  assert.equal(get.requests.length, 6)
})

test('offline Studio packages install from the bundled catalog with only a documentation file', async (t) => {
  const { get, search, prepare, cacheDir, examplesDir } = await setup(t)
  get.online = false
  const { studioExamples } = await import('../scripts/examples.mjs')
  await studioExamples(examplesDir)
  const { items } = await search('', 'Bundled', 0)
  assert.equal(items.length, 7)
  const library = createPackageStore(join(cacheDir, 'library'))
  for (const area of ['Home', 'Dock', 'Lock', 'Control', 'Color']) {
    const id = 'app.ifakeos.' + area.toLowerCase() + 'studio'
    const item = items.find((row) => row.id === id)
    assert.ok(item?.bundled && item.available && item.key)
    assert.equal(item.name, area + ' Studio')
    assert.equal(item.source, 'Bundled')
    assert.equal(item.section, 'Tweaks')
    assert.equal(item.version, '1.0')
    assert.equal(item.type, 'deb')
    const prepared = await prepare(item.key)
    assert.equal(prepared.id, id)
    const manifest = await library.inspect(prepared.filePath)
    assert.equal(manifest.id, id)
    assert.equal(manifest.name, item.name)
    assert.equal(manifest.version, item.version)
    assert.ok(manifest.description)
    assert.deepEqual(manifest.files, ['usr/share/doc/' + id + '/Settings.txt'])
    await library.install(prepared.filePath, manifest.sha256)
  }
  assert.equal((await library.list()).length, 5)
  assert.equal(get.requests.length, 6)
})

test('restricted listings stay out of generated snapshots and existing caches', async (t) => {
  const { filename, open } = await setup(t)
  const saved = JSON.parse(gunzipSync(await fs.readFile(filename)))
  assert.ok(!saved.rows.some(row => row.id.includes('restricted')))
  const copy = { ...saved.rows[0], id: 'com.example.restricted', name: 'Sports Betting' }
  saved.rows.push(copy)
  await fs.writeFile(filename, gzipSync(JSON.stringify(saved)))
  const catalog = open()
  assert.equal((await catalog.search('restricted')).total, 0)
  await assert.rejects(catalog.prepare([copy.source, copy.id, copy.version].join(':')), /catalog entry/)
  assert.equal((await catalog.search('Arkrome')).total, 1)
})

test('catalog keys restrict downloads to permitted packages and cache verified bytes', async (t) => {
  const { search, prepare, get, open, refresh } = await setup(t)
  for (const q of ['premium', 'external', 'traversal', 'escaped', 'missing']) {
    const [item] = (await search(q)).items
    assert.equal(item.available, false)
    await assert.rejects(prepare(item.key), /reference only/)
  }
  await assert.rejects(prepare('../../some.deb'), /catalog entry/)
  assert.equal(get.requests.length, 6)
  const [item] = (await search('Arkrome')).items
  const info = await prepare(item.key)
  assert.equal(info.sha256, digest)
  assert.deepEqual(await fs.readFile(info.filePath), bytes)
  assert.equal(get.requests.at(-1)[0], 'https://cydia.olsro.fr/bigboss/debs/arkrome.deb')
  assert.ok(get.requests.every(([, redirect]) => redirect === 'error'))
  get.online = false
  assert.deepEqual(await open().prepare(item.key), info)
  await fs.writeFile(info.filePath, Buffer.alloc(bytes.length))
  await assert.rejects(prepare(item.key), /Connect/)
  await assert.rejects(refresh(), /Connect/)
  assert.equal(get.requests.length, 7)
})

test('changed, oversize or redirected responses fail closed and failed refresh retains the catalog', async (t) => {
  const { search, prepare, get, cacheDir, refresh } = await setup(t)
  const [item] = (await search('arkrome')).items
  for (get.mode of ['corrupt', 'large', 'redirect']) {
    await assert.rejects(prepare(item.key), /Could not verify/)
    assert.deepEqual(await fs.readdir(cacheDir), ['catalog.json.gz'])
  }
  get.mode = 'offline'
  const report = await refresh()
  assert.equal(report.failed.length, 6)
  assert.deepEqual((await search('arkrome')).items, [item])
})
