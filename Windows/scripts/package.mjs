import { examples } from './examples.mjs'
import { buildFrame } from './build-frame.mjs'
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, normalize, resolve } from 'node:path'
import { createPackageFromFiles, statFile } from '@electron/asar'
import { Data, NtExecutable, NtExecutableResource, Resource } from 'resedit'

if (process.platform !== 'win32') throw new Error('Build this Windows release on Windows.')
const root = resolve(import.meta.dirname, '..')
const runtime = join(root, 'node_modules/electron/dist')
const output = join(root, 'release', process.env.IFAKE_STAGE ? 'next' : '', 'iFakeOS')
const json = async (file) => JSON.parse(await readFile(join(root, file), 'utf8'))
const app = await json('package.json')
const lock = await json('package-lock.json')
const production = Object.keys(lock.packages).filter(
  (key) => key.startsWith('node_modules/') && !lock.packages[key].dev,
)

async function buildExecutable() {
  const original = await readFile(join(runtime, 'electron.exe'))
  const exe = NtExecutable.from(original, { ignoreCert: true })
  const resources = NtExecutableResource.from(exe)
  const icon = Data.IconFile.from(await readFile(join(root, 'assets/icon.ico')))
  const group = Resource.IconGroupEntry.fromEntries(resources.entries)[0]
  Resource.IconGroupEntry.replaceIconsForResource(
    resources.entries,
    group.id,
    group.lang,
    icon.icons.map((item) => item.data),
  )
  const info = Resource.VersionInfo.fromEntries(resources.entries)[0]
  info.setFileVersion(app.version)
  info.setProductVersion(app.version)
  info.setStringValues(
    { lang: 1033, codepage: 1200 },
    {
      ProductName: app.productName,
      FileDescription: app.description,
      OriginalFilename: 'iFakeOS.exe',
      InternalName: app.name,
      CompanyName: app.author,
    },
  )
  info.outputToResourceEntries(resources.entries)
  resources.outputResource(exe)
  await writeFile(join(output, 'iFakeOS.exe'), Buffer.from(exe.generate()))
}

async function buildArchive() {
  // Only include the app and its production dependencies. The renderer and
  // its third-party sources have already been bundled into dist by Vite.
  const files = new Set(['package.json', app.main, 'preload.cjs'].map((name) => join(root, name)))
  for (const folder of ['dist', 'assets', 'lib', ...production]) {
    const source = join(root, folder)
    for (const entry of await readdir(source, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!entry.isFile() || (folder === 'assets' && entry.name.endsWith('.md'))) continue
      files.add(join(entry.parentPath, entry.name))
    }
  }
  const archive = join(output, 'resources/app.asar')
  await createPackageFromFiles(root, archive, [...files].sort())
  for (const file of [
    app.main,
    'preload.cjs',
    'dist/index.html',
    'assets/icon.png',
    'assets/catalog.json.gz',
    'lib/packages.cjs',
    ...production.map((folder) => join(folder, 'package.json')),
  ]) {
    if (!statFile(archive, normalize(file)).size) throw new Error('Missing packaged file ' + file)
  }
}

async function notices() {
  const packages = [
    ...production,
    'node_modules/@alexaltea/unicorn-js',
    ...['react', 'react-dom', 'scheduler', 'lucide-react', '@fontsource-variable/inter'].map(
      (id) => 'node_modules/' + id,
    ),
  ]
  const text = []
  for (const folder of packages) {
    const pkg = await json(join(folder, 'package.json'))
    let license
    if (pkg.name === 'lzma1') {
      license = await readFile(join(root, folder, 'LICENSE-MIT'), 'utf8')
    } else if (pkg.name === 'saxes') {
      const isc = await readFile(join(root, 'node_modules/lucide-react/LICENSE'), 'utf8')
      license =
        'Copyright Louis-Dominique Dubeau and contributors to saxes\n\n' +
        isc.slice(isc.indexOf('Permission to use')).split('---')[0]
    } else if (pkg.name === 'xz-decompress') {
      const mit = await readFile(join(root, 'node_modules/react/LICENSE'), 'utf8')
      license =
        'Copyright Tim Perry, Steven Sanderson and contributors\n\n' +
        mit.slice(mit.indexOf('Permission is hereby granted'))
    } else {
      license = await readFile(join(root, folder, 'LICENSE'), 'utf8')
    }
    text.push(pkg.name + ' ' + pkg.version + ' (' + pkg.license + ')\n\n' + license.trim())
  }
  await writeFile(join(output, 'THIRD-PARTY-NOTICES.txt'), text.join('\n\n' + '='.repeat(72) + '\n\n') + '\n')
}

await mkdir(join(output, 'resources'), { recursive: true })
await buildArchive()
await notices()
await cp(runtime, output, {
  recursive: true,
  filter: (source) =>
    source !== join(runtime, 'electron.exe') && source !== join(runtime, 'resources/default_app.asar'),
})
await buildExecutable()
buildFrame(join(output, 'resources'))
await examples(output)
await cp(join(root, 'examples/native/Counter.ipa'), join(output, 'Examples/Counter.ipa'))
await cp(join(root, 'examples/native/README.md'), join(output, 'Examples/Counter.txt'))
await cp(join(root, 'examples/arm64/Rally.ipa'), join(output, 'Examples/Rally.ipa'))
await cp(join(root, 'examples/arm64/README.md'), join(output, 'Examples/Rally.txt'))
await cp(join(root, 'examples/arm64/Rally.m'), join(output, 'Examples/Rally.m'))
await cp(join(root, 'examples/arm64/Pebble.ipa'), join(output, 'Examples/Pebble.ipa'))
await cp(join(root, 'examples/arm64/Pebble.m'), join(output, 'Examples/Pebble.m'))
await cp(join(root, 'Quick Start.txt'), join(output, 'Quick Start.txt'))
console.log('Built ' + join(output, 'iFakeOS.exe'))
