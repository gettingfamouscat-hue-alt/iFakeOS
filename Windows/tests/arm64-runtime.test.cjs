'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs/promises')
const os = require('node:os')
const { createPackageStore } = require('../lib/packages.cjs')
const inspect = require('../lib/package-ipa.cjs')
const samples = path.resolve(__dirname, '../examples/arm64')
test('Rally executes the IPA entry point, dispatches UI actions and never uses a web entry', async () => {
  const { createMachine } = await import('../src/arm64/Machine.mjs')
  let program
  const app = await inspect(path.join(samples, 'Rally.ipa'), (p) => {
    program = p
  })
  assert.equal(app.native.cpu, 'arm64')
  assert.equal(app.arm64.status, 'candidate')
  assert.equal(app.webApp, false)
  const machine = await createMachine(program)
  try {
    const scene = machine.start()
    const button = (name) => scene.nodes.find((n) => n.type === 'button' && n.text === name).id
    const away = button('+1 Away')
    let frame = scene
    for (let n = 0; n < 6; n++) frame = machine.tap(away)
    assert.ok(frame.nodes.some((n) => n.text === 'Match point'))
    assert.ok(machine.tap(away).nodes.some((n) => n.text === 'Away wins!'))
    assert.equal(machine.tap(button('New match')).nodes.filter((n) => n.text === '0').length, 2)
  } finally {
    machine.close()
  }
})
test('ARM64 launch checks current installed digest, even with same-length file changes', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ifakeos-arm64-'))
  t.after(async () => {
    if (path.dirname(dir) === path.resolve(os.tmpdir()) && path.basename(dir).startsWith('ifakeos-arm64-'))
      await fs.rm(dir, { recursive: true, force: true })
  })
  const store = createPackageStore(dir)
  const file = path.join(samples, 'Pebble.ipa')
  const { sha256 } = await store.inspect(file)
  await assert.rejects(store.arm64Image(sha256), /unsupported/)
  await store.install(file, sha256)
  const program = await store.arm64Image(sha256)
  assert.ok(program.artwork.some((p) => p.name === 'Stone' && p.width === 180))
  const buffer = await fs.readFile(file)
  buffer[buffer.length - 1] ^= 1
  await fs.writeFile(path.join(dir, sha256 + '.archive'), buffer)
  await assert.rejects(store.arm64Image(sha256), /changed/)
})
