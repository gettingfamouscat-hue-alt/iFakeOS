'use strict'

// Tiny data-only fixtures. Nothing in these files is executable.
const zlib = require('node:zlib')
const { PNG } = require('pngjs')

function zip(entries) {
  const records = [],
    directory = []
  let offset = 0
  for (const [name, value] of entries) {
    const filename = Buffer.from(name),
      data = Buffer.from(value)
    const compressed = zlib.deflateRawSync(data)
    const header = Buffer.alloc(30)
    header.writeUInt32LE(0x04034b50)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(0x800, 6)
    header.writeUInt16LE(8, 8)
    header.writeUInt32LE(zlib.crc32(data), 14)
    header.writeUInt32LE(compressed.length, 18)
    header.writeUInt32LE(data.length, 22)
    header.writeUInt16LE(filename.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50)
    central.writeUInt16LE(20, 4)
    header.copy(central, 6, 4)
    central.writeUInt32LE(offset, 42)
    records.push(header, filename, compressed)
    directory.push(central, filename)
    offset += header.length + filename.length + compressed.length
  }
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(
    directory.reduce((total, data) => total + data.length, 0),
    12,
  )
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...records, ...directory, eocd])
}

function sampleIPA(version = '1.0', extras = []) {
  const plist =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
    '<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>com.example.sample</string>' +
    '<key>CFBundleName</key><string>Sample App</string><key>CFBundleVersion</key><string>' +
    version +
    '</string></dict></plist>'
  return zip([
    ['Payload/Sample.app/Info.plist', plist],
    ['Payload/Sample.app/Notes.txt', 'Test data'],
    ...extras,
  ])
}

function tar(entries) {
  const records = []
  for (const [name, value, type = '0'] of entries) {
    const data = Buffer.from(value)
    const header = Buffer.alloc(512)
    header.write(name)
    header.write('0000644', 100)
    header.write('0000000', 108)
    header.write('0000000', 116)
    header.write(data.length.toString(8).padStart(11, '0'), 124)
    header.write('00000000000', 136)
    header.fill(32, 148, 156)
    header.write(type, 156)
    header.write('ustar', 257)
    header.write('00', 263)
    const sum = header.reduce((a, b) => a + b, 0)
    header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148)
    records.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512))
  }
  return Buffer.concat([...records, Buffer.alloc(1024)])
}

function ar(entries) {
  const records = [Buffer.from('!<arch>\n')]
  for (const [name, data] of [['debian-binary', Buffer.from('2.0\n')], ...entries]) {
    const header =
      (name + '/').padEnd(16) +
      '0'.padEnd(12) +
      '0'.padEnd(6) +
      '0'.padEnd(6) +
      '100644'.padEnd(8) +
      String(data.length).padEnd(10) +
      '\x60\n'
    records.push(Buffer.from(header), data)
    if (data.length % 2) records.push(Buffer.from('\n'))
  }
  return Buffer.concat(records)
}

function sampleDeb(name = './var/jb/Library/Example/Notes.txt') {
  const control =
    'Package: com.example.deb\nName: Sample Tweak\nVersion: 1.0-1\n' +
    'Architecture: iphoneos-arm64\nDepends: firmware (>= 15.0)\nDescription: Sample\n More detail\n'
  return ar([
    [
      'control.tar.gz',
      zlib.gzipSync(
        tar([
          ['./control', control],
          ['./postinst', 'Test data only'],
        ]),
      ),
    ],
    ['data.tar.gz', zlib.gzipSync(tar([[name, 'Test data only']]))],
  ])
}

function sampleTheme(extras = []) {
  const control =
    'Package: com.example.theme\nName: Sample Theme\nVersion: 1.0\n' +
    'Architecture: iphoneos-arm64\nDescription: Two sample icons\n'
  function icon(compass) {
    const image = new PNG({ width: 128, height: 128 })
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        let color = compass ? [108 + y / 3, 56, 232 - y / 4] : [18, 179 - y / 2, 155 + y / 4]
        if (compass) {
          const ring = Math.hypot(x - 64, y - 64)
          const tip = Math.abs(x - y) + Math.abs(x + y - 128) * 2.8 < 50
          if (tip || (ring > 40 && ring < 45)) color = tip && x < 64 ? [255, 179, 164] : [255, 255, 255]
        } else {
          for (const line of [37, 64, 91]) {
            const dial = Math.hypot(x - (line === 64 ? 81 : 47), y - line)
            if (dial < 10 || (Math.abs(y - line) < 3 && x > 24 && x < 104)) color = [255, 255, 255]
          }
        }
        image.data.set([...color, 255], (y * 128 + x) * 4)
      }
    }
    return PNG.sync.write(image)
  }
  const base = './var/jb/Library/Themes/Sample.theme/IconBundles/'
  return ar([
    ['control.tar.gz', zlib.gzipSync(tar([['./control', control]]))],
    [
      'data.tar.gz',
      zlib.gzipSync(
        tar([
          [base + 'com.apple.mobilesafari-large.png', icon(true)],
          [base + 'com.apple.Preferences@2x.png', icon(false)],
          ...extras,
        ]),
      ),
    ],
  ])
}

module.exports = { sampleIPA, sampleDeb, sampleTheme, zip, tar, ar }
