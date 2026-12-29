'use strict'

const { _electron } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs/promises')
const { setTimeout: delay } = require('node:timers/promises')

async function main() {
  const root = path.resolve(__dirname, '..')
  const release = path.join(root, 'release', process.env.IFAKE_STAGE ? 'next' : '', 'iFakeOS')
  const tmp = path.join(root, 'tmp')
  await fs.mkdir(tmp, { recursive: true })
  const sandbox = await fs.mkdtemp(path.join(tmp, 'legacy-'))
  const profile = path.join(sandbox, 'profile')
  const runtime = path.join(profile, 'Emulators')
  const zip = 'touchHLE_v0.3.0_Windows_x86_x64.zip'
  const errors = []
  let app
  try {
    await fs.mkdir(runtime, { recursive: true })
    try {
      await fs.copyFile(path.join(tmp, 'touchhle-test', zip), path.join(runtime, zip))
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      console.log('No local touchHLE ZIP. Testing the on-demand download.')
    }
    app = await _electron.launch({
      executablePath: path.join(release, 'iFakeOS.exe'),
      args: ['--user-data-dir=' + profile],
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => errors.push(e.message))
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
    const home = page.locator('.springboard:not([inert]) .homeGrid:not([inert])')
    const player = page.locator('.foreground .legacyApp')
    const sheet = page.locator('.pkgSheet')
    const list = () => page.evaluate(() => window.device.list())
    const runs = async () => (await fs.readdir(runtime)).filter((name) => name.startsWith('run-'))
    await home.waitFor()
    assert.deepEqual(await list(), [])
    await page
      .locator('input[aria-label="Package File"]')
      .setInputFiles(path.join(release, 'Examples', 'Counter.ipa'))
    await sheet.getByRole('button', { name: 'Install', exact: true }).click()
    await sheet.waitFor({ state: 'hidden' })
    const [counter] = await list()
    assert.equal(counter.name, 'Counter')
    assert.equal(counter.native?.status, 'legacy')
    const status = () => page.evaluate((hash) => window.device.legacy('status', hash), counter.sha256)

    async function launch() {
      await player.locator('.legacyRun').click()
      try {
        await player.locator('.legacyViewport[data-phase="running"]').waitFor({ timeout: 35000 })
      } catch (error) {
        console.error('Counter failed to attach', await status(), await player.innerText())
        throw error
      }
      await player.locator('.legacyStop').waitFor()
      const state = await status()
      assert.equal(state.phase, 'running')
      assert.equal(state.cached, true)
      assert.equal((await runs()).length, 1)
      const logPath = path.join(runtime, (await runs())[0], 'touchHLE_log.txt')
      const until = Date.now() + 7000
      let log = ''
      do {
        log = await fs.readFile(logPath, 'utf8').catch(() => '')
        if (log.includes('CPU emulation begins now.')) break
        await delay(100)
      } while (Date.now() < until)
      assert.match(log, /Loading armv6 slice for "Counter"/)
      assert.match(log, /CPU emulation begins now\./)
    }

    async function stopped() {
      // The process can exit just before Windows releases the unpacked files.
      const timeout = Date.now() + 10000
      while (Date.now() < timeout) {
        if ((await status()).phase === 'idle' && !(await runs()).length) return
        await delay(100)
      }
      assert.equal((await status()).phase, 'idle')
      assert.deepEqual(await runs(), [])
    }

    await home.locator('[data-app="package:' + counter.id + '"]').click()
    await launch()
    await player.locator('.legacyStop').click()
    await stopped()
    await launch()
    await page.locator('.indicator').click()
    await home.waitFor()
    await stopped()

    // An unknown archive digest must never open a third native session.
    const unknown = '0'.repeat(64)
    let result = await page.evaluate(async (hash) => {
      try {
        return (await window.device.legacy('start', hash)).phase
      } catch (error) {
        return 'rejected'
      }
    }, unknown)
    const timeout = Date.now() + 10000
    while (result === 'preparing' && Date.now() < timeout) {
      await delay(100)
      result = await page.evaluate(
        async (hash) => (await window.device.legacy('status', hash)).phase,
        unknown,
      )
    }
    assert.ok(['rejected', 'failed'].includes(result), 'Unexpected unknown-package response: ' + result)
    assert.deepEqual(await runs(), [])
    assert.deepEqual(errors, [])
    console.log(
      'Counter install, window attachment, stop, relaunch, Home cleanup and unknown digest rejection OK',
    )
  } finally {
    if (app) await app.close()
    if (path.dirname(sandbox) === tmp && path.basename(sandbox).startsWith('legacy-')) {
      await fs.rm(sandbox, { recursive: true, force: true, maxRetries: 5 })
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
