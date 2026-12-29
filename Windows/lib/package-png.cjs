'use strict'

const zlib = require('node:zlib')
const { PNG } = require('pngjs')
const { MiB } = require('./package-files.cjs')

// Strip ancillary chunks and re-encode icons locally. Older iOS CgBI icons
// contain raw DEFLATE with premultiplied blue and red channels reversed.
function pngURL(input, maxSide = 1024) {
  if (input.toString('hex', 0, 8) !== '89504e470d0a1a0a') return null
  let apple = false,
    header,
    end,
    chunks = 0
  const palette = [],
    pixels = []
  for (let pos = 8; pos + 12 <= input.length;) {
    const size = input.readUInt32BE(pos)
    const type = input.toString('latin1', pos + 4, pos + 8)
    const chunk = input.subarray(pos, pos + 12 + size)
    if (chunk.length !== size + 12 || ++chunks > 1024) return null
    if (type === 'CgBI') apple = true
    if (type === 'IHDR') {
      if (header || size !== 13 || chunk[20] !== 0) return null
      const w = chunk.readUInt32BE(8),
        h = chunk.readUInt32BE(12)
      if (!w || !h || w > maxSide || h > maxSide) return null
      header = chunk
    }
    if (type === 'PLTE' || type === 'tRNS') {
      if (size > 768 || palette.length >= 2) return null
      palette.push(chunk)
    }
    if (type === 'IDAT') pixels.push(chunk)
    if (type === 'IEND') {
      end = chunk
      break
    }
    pos += size + 12
  }
  if (!header || !pixels.length || !end) return null
  if (apple) {
    const raw = Buffer.concat(pixels.map((chunk) => chunk.subarray(8, -4)))
    const bytes = zlib.deflateSync(zlib.inflateRawSync(raw, { maxOutputLength: 5 * MiB }))
    const idat = Buffer.alloc(bytes.length + 12)
    idat.writeUInt32BE(bytes.length, 0)
    idat.write('IDAT', 4)
    bytes.copy(idat, 8)
    idat.writeUInt32BE(zlib.crc32(idat.subarray(4, -4)), idat.length - 4)
    pixels.splice(0, pixels.length, idat)
  }
  const image = PNG.sync.read(Buffer.concat([input.subarray(0, 8), header, ...palette, ...pixels, end]))
  if (apple) {
    const p = image.data
    for (let i = 0; i < p.length; i += 4) {
      const scale = p[i + 3] ? 255 / p[i + 3] : 0
      const b = p[i]
      p[i] = Math.min(255, Math.round(p[i + 2] * scale))
      p[i + 1] = Math.min(255, Math.round(p[i + 1] * scale))
      p[i + 2] = Math.min(255, Math.round(b * scale))
    }
  }
  const output = PNG.sync.write(image, { deflateLevel: 3, filterType: 0 })
  return output.length > MiB / 2 ? null : 'data:image/png;base64,' + output.toString('base64')
}

module.exports = pngURL
