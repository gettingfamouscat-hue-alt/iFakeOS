'use strict'

// Only explicit document roots are candidates. ZIP order never determines which
// app or page is opened. A Flutter asset tree needs its own compiled web entry.
const standard = ['www/', 'public/', '', 'Web/', 'dist/']
const flutter = ['flutter_assets/', 'Frameworks/App.framework/flutter_assets/'].flatMap((base) =>
  ['web/', 'assets/web/', 'assets/www/', ''].map((dir) => base + dir),
)
const prefixes = [...standard, ...flutter].filter(Boolean).sort((a, b) => b.length - a.length)
const markers = new Set([
  ...standard.map((dir) => dir + 'index.html'),
  ...flutter.flatMap((dir) => [dir + 'index.html', dir + 'main.dart.js']),
])
const appFile = /^(Payload\/[^/]+\.app\/)(.+)$/

function createWebDetector() {
  const found = new Set()
  let bundle,
    invalid = false
  function add(file) {
    if (typeof file !== 'string' || file.length > 2048) return
    const match = appFile.exec(file)
    if (!match) return
    const [, root, name] = match
    if (name === 'Info.plist') {
      if (bundle) invalid = true
      bundle = root
    } else if (markers.has(name)) found.add(file)
  }
  function root() {
    if (!bundle || invalid) return null
    for (const dir of standard) {
      if (found.has(bundle + dir + 'index.html')) return bundle + dir
    }
    for (const dir of flutter) {
      if (found.has(bundle + dir + 'index.html') && found.has(bundle + dir + 'main.dart.js')) {
        return bundle + dir
      }
    }
    return null
  }
  return { add, root }
}

function hasWebEntry(files) {
  const detector = createWebDetector()
  for (const file of files) detector.add(file)
  return !!detector.root()
}

function isOrdinaryEntry(entry) {
  const attrs = entry.externalFileAttributes
  const mode = (attrs >>> 16) & 0xf000
  const dir = entry.fileName.endsWith('/')
  return !(attrs & 0x400) && (!mode || mode === (dir ? 0x4000 : 0x8000)) && (dir || !(attrs & 0x10))
}

// Separate the selected site's assets from native resources and other sites.
// In particular, a root index.html does not expose the whole application bundle.
const excluded =
  /^(?:Frameworks|PlugIns|Watch|AppClips|_CodeSignature|_MASReceipt|SC_Info|CodeResources|embedded\.mobileprovision|flutter_assets|docs?|documentation|help|examples?)$/i
const native = /\.(?:app|framework|appex|bundle|lproj|mobileprovision|provisionprofile|xpc)$/i
const webDirectory =
  /^(?:assets?|static|js|css|images?|img|icons?|media|fonts?|audio|videos?|sounds?|svg|scripts?|styles?|vendor|chunks|webfonts|locales|i18n|lang|_next|_nuxt)$/i
function splitAsset(file) {
  const match = appFile.exec(file)
  if (!match) return null
  const [, bundle, relative] = match
  const dir = prefixes.find((prefix) => relative.startsWith(prefix)) || ''
  const name = relative.slice(dir.length)
  const parts = name.split('/')
  if (parts.some((s) => !s || s.startsWith('.') || excluded.test(s) || native.test(s))) return null
  if (!dir) {
    if (parts.length > 1 && !webDirectory.test(parts[0])) return null
    if (
      parts.length === 1 &&
      /\.(?:json|txt|html?)$/i.test(name) &&
      !['index.html', 'manifest.json', 'asset-manifest.json'].includes(name)
    )
      return null
  }
  return { prefix: bundle + dir, name }
}

module.exports = { createWebDetector, hasWebEntry, isOrdinaryEntry, splitAsset }
