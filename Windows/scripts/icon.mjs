import { Resvg } from '@resvg/resvg-js'
import { writeFile } from 'node:fs/promises'
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
<defs>
<linearGradient id="b" x2=".7" y2="1"><stop stop-color="#4acbff"/><stop offset=".44" stop-color="#1254fa"/><stop offset="1" stop-color="#4416b9"/></linearGradient>
<linearGradient id="f" x2="1" y2="1"><stop stop-color="#ff315f"/><stop offset="1" stop-color="#ffbd33"/></linearGradient>
<clipPath id="c"><rect width="244" height="244" x="6" y="6" rx="57"/></clipPath></defs>
<g clip-path="url(#c)"><rect width="256" height="256" fill="url(#b)"/>
<path d="M0 176Q170 111 251 21V143Q65 138 0 244Z" fill="url(#f)"/>
<path d="M0 180Q122 83 256 126V256H0Z" fill="url(#b)"/>
<g fill="none" stroke="white" stroke-width="13"><rect x="74" y="35" width="108" height="186" rx="27"/><path d="M116 56H140M110 202H146" stroke-linecap="round"/></g></g></svg>`
const images = [16, 24, 32, 48, 64, 128, 256].map((width) =>
  new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng(),
)
await writeFile('assets/icon.png', images.at(-1))
const head = Buffer.alloc(6 + 16 * images.length)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(images.length, 4)
let offset = head.length
for (const [n, buf] of images.entries()) {
  const p = 6 + 16 * n
  head[p] = head[p + 1] = buf.readUInt32BE(16) % 256
  head.writeUInt16LE(1, p + 4)
  head.writeUInt16LE(32, p + 6)
  head.writeUInt32LE(buf.length, p + 8)
  head.writeUInt32LE(offset, p + 12)
  offset += buf.length
}
await writeFile('assets/icon.ico', Buffer.concat([head, ...images]))
