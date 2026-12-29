import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import archives from '../tests/fixtures/archives.cjs'
import catalog from '../lib/catalog.cjs'
import { Resvg } from '@resvg/resvg-js'

export async function studioExamples(destination) {
  await mkdir(destination, { recursive: true })
  for (const { id, name, description } of catalog.studioPackages) {
    const control = [
      'Package: ' + id,
      'Name: ' + name,
      'Version: 1.0',
      'Section: Tweaks',
      'Architecture: all',
      'Author: iFakeOS',
      'Maintainer: iFakeOS',
      'Description: ' + description,
      '',
    ].join('\n')
    const note = [name, '', description, '', 'Applies only inside the iFakeOS simulator.', ''].join('\n')
    const deb = archives.ar([
      ['control.tar.gz', gzipSync(archives.tar([['./control', control]]))],
      ['data.tar.gz', gzipSync(archives.tar([['./usr/share/doc/' + id + '/Settings.txt', note]]))],
    ])
    await writeFile(join(destination, name + '.deb'), deb)
  }
}

export async function examples(output) {
  const destination = join(output, 'Examples')
  await mkdir(destination, { recursive: true })
  const icon = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180"><rect width="180" height="180" fill="#fff"/><g transform="rotate(-35 90 90)">${['#ee4174', '#ff9132', '#43d483', '#06b0ff', '#6352fd'].map((c, i) => '<rect y="' + (34 + 22 * i) + '" x="36" width="108" height="29" rx="14.5" fill="' + c + '"/>').join('')}</g></svg>`,
  )
    .render()
    .asPng()
  const root = 'Payload/Hue.app/'
  const info =
    '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>example.ifakeos.hue</string><key>CFBundleName</key><string>Hue</string><key>CFBundleVersion</key><string>1.0</string><key>CFBundleIconFile</key><string>Icon.png</string><key>NSHumanReadableCopyright</key><string>Web preview example for iFakeOS. Contains no native executable.</string></dict></plist>'
  await writeFile(
    join(destination, 'Hue.ipa'),
    archives.zip([
      [root + 'Info.plist', info],
      [root + 'Icon.png', icon],
      [root + 'www/index.html', await readFile(new URL('../examples/Hue.html', import.meta.url))],
    ]),
  )
  await writeFile(join(destination, 'Sample Theme.deb'), archives.sampleTheme())
  await studioExamples(destination)
}
