import { build } from 'esbuild'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {unzipSync} from 'fflate'
import parseImage from './Windows/lib/arm64-image.cjs'
import checkSupport from './Windows/lib/arm64-compat.cjs'

// Only these two repository examples supply programs. A file selected in
// Files is never used as a source of executable bytes or worker code.
const programs = await Promise.all([
  ['Rally', 'app.ifakeos.rally'],
  ['Pebble', 'com.oakcreek.pebble'],
].map(async ([name, id]) => {
  const archive = await readFile('Windows/examples/arm64/' + name + '.ipa')
  const contents = unzipSync(archive)
  const root = 'Payload/' + name + '.app/'
  const image = parseImage(Buffer.from(contents[root + name]))
  const support = checkSupport(image)
  if (support.status !== 'candidate') throw Error(name + ': ' + support.reason)
  const artwork = []
  for (const [path, bytes] of Object.entries(contents)) {
    if (!path.startsWith(root) || !path.endsWith('.png') || /AppIcon/.test(path)) continue
    const png = Buffer.from(bytes)
    artwork.push({
      name: path.slice(root.length, -4),
      width: png.readUInt32BE(16),
      height: png.readUInt32BE(20),
      url: 'data:image/png;base64,' + png.toString('base64'),
    })
  }
  return {
    name, id, image, artwork, frameworks: support.frameworks,
    url: 'data:application/octet-stream;base64,' + archive.toString('base64'),
  }
}))
const worker = await build({
  entryPoints: ['Windows/src/arm64/entry.mjs'], bundle: true, write: false,
  platform: 'browser', target: 'safari16', format: 'iife', minify: true,
  external: ['node:fs', 'node:crypto'], define: { 'globalThis.process': 'undefined' },
})

const data = async path => 'data:application/octet-stream;base64,'+(await readFile('Resources/'+path)).toString('base64')
const hue='Examples/Hue.ipa'
const assets={catalogURL:await data('catalog.json.gz'),hueURL:await data(hue),themeURL:await data('Examples/Sample Theme.deb')}
const studioPackages = await Promise.all(['Home', 'Dock', 'Lock', 'Control', 'Color'].map(async area => ({
  id: 'app.ifakeos.' + area.toLowerCase() + 'studio',
  name: area + ' Studio',
  url: await data('Examples/' + area + ' Studio.deb'),
})))
await writeFile('Web/embedded.ts', [
  ...Object.entries(assets).map(([name,url])=>'export const '+name+':string='+JSON.stringify(url)),
  'export const studioPackages = ' + JSON.stringify(studioPackages),
  'export const programs = ' + JSON.stringify(programs),
  'export const workerSource: string = ' + JSON.stringify(worker.outputFiles[0].text),
].join('\n'))
await mkdir('WebDist',{recursive:true})
await build({
  entryPoints:['Web/index.ts'],outfile:'WebDist/app.js',
  bundle:true,platform:'browser',target:['safari16'],format:'iife',
  define:{'process.env.NODE_ENV':'"production"'},minify:true,
  loader:{'.woff2':'dataurl','.png':'file'},assetNames:'[name]-[hash]',legalComments:'eof'
})
const html=Buffer.from(unzipSync(await readFile('Resources/'+hue))['Payload/Hue.app/www/index.html']).toString('utf8')
const approved=createHash('sha256').update(html.match(/<script>([^]*?)<\/script>/)[1].replaceAll('\r\n','\n')).digest('base64')
await writeFile('WebDist/index.html',`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'sha256-${approved}' 'wasm-unsafe-eval'; worker-src blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'none'; frame-src 'self' about:; object-src 'none'; base-uri 'none'; form-action 'none'">
<title>iFakeOS</title>
<link rel="stylesheet" href="app.css">
</head>
<body style="margin:0;background:#000"><main id="root"></main><script src="app.js"></script></body>
</html>`)
const notices=[]
for(const pkg of ['react','react-dom','scheduler','lucide-react','@fontsource-variable/inter','fflate','lzma1','@noble/hashes','@alexaltea/unicorn-js']){
 const dir='node_modules/'+pkg+'/'
 const license=await readFile(dir+(pkg==='lzma1'?'LICENSE-MIT':'LICENSE'),'utf8')
 notices.push(pkg+'\n\n'+license)
}
await writeFile('WebDist/OpenSourceNotices.txt',notices.join('\n\n'))
