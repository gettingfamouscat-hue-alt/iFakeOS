'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { setTimeout: delay } = require('node:timers/promises')
const { createPackageStore } = require('../lib/packages.cjs')
const { createLegacyRuntime } = require('../lib/legacy-runtime.cjs')

test('only an unmodified installed archive and a verified runtime can start', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'ifakeos-counter-'))
  const store = createPackageStore(path.join(base, 'Packages'))
  const cache = path.join(base, 'Emulators')
  const runtime = createLegacyRuntime({ base, store, online: () => false })
  t.after(async () => {
    await runtime.stop()
    if (
      path.dirname(base) === path.resolve(os.tmpdir()) &&
      path.basename(base).startsWith('ifakeos-counter-')
    ) {
      await fs.rm(base, { recursive: true, force: true, maxRetries: 3 })
    }
  })
  const ipa = path.resolve(__dirname, '../examples/native/Counter.ipa')
  const { sha256, id, native } = await store.inspect(ipa)
  assert.deepEqual(native, { cpu: 'armv6', minOS: '3.0', status: 'legacy' })
  const fail = async (reason) => {
    runtime.request('start', sha256)
    for (let n = 0; n < 250; n++) {
      const state = runtime.request('status', sha256)
      if (state.phase === 'failed') {
        assert.match(state.message, reason)
        return
      }
      assert.equal(state.phase, 'preparing')
      await delay(20)
    }
    assert.fail('Expected launch to be rejected')
  }

  assert.throws(() => runtime.request('start', ipa), /Invalid app/)
  await fail(/supported early iPhone/)
  await store.install(ipa, sha256)
  await fs.mkdir(cache, { recursive: true })
  await fs.writeFile(path.join(cache, 'touchHLE_v0.3.0_Windows_x86_x64.zip'), Buffer.alloc(17626038))
  await fail(/Connect to the internet/)
  const damaged = await fs.readFile(ipa)
  damaged[damaged.length - 1] ^= 1
  await fs.writeFile(path.join(base, 'Packages', sha256 + '.archive'), damaged)
  await fail(/installed file changed/)
  assert.equal((await fs.readdir(cache)).filter((s) => s.startsWith('run-')).length, 0)
  await runtime.remove(id)
  assert.deepEqual(await store.list(), [])
})
