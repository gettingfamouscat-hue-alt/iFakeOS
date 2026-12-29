'use strict'

const { _electron } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { setGuestTweaks } = require('./guest.cjs')

async function main() {
  const root = path.resolve(__dirname, '..')
  const release = path.join(root, 'release', process.env.IFAKE_STAGE ? 'next' : '', 'iFakeOS')
  const tmp = path.join(root, 'tmp')
  await fs.mkdir(tmp, { recursive: true })
  const sandbox = await fs.mkdtemp(path.join(tmp, 'stock-'))
  const profile = path.join(sandbox, 'profile')
  const errors = []
  let app, page
  const home = () => page.locator('.springboard:not([inert]) .homeGrid:not([inert])')
  const tile = (id) => home().locator('[data-app="' + id + '"]')
  const settings = () => page.locator('.foreground .settingsApp')
  const control = () => settings().getByRole('switch', { name: 'Tweaks', exact: true })

  async function start() {
    app = await _electron.launch({
      executablePath: path.join(release, 'iFakeOS.exe'),
      args: ['--user-data-dir=' + profile],
    })
    page = await app.firstWindow()
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => errors.push(e.message))
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
    await tile('settings').waitFor()
  }
  async function reopen() {
    await app.close()
    app = undefined
    await start()
  }
  async function checkState(enabled) {
    await tile('settings').waitFor()
    await page.waitForFunction((on) => localStorage.getItem('guest.tweaks') === String(on), enabled)
    const ids = await home()
      .locator('[data-app]')
      .evaluateAll((nodes) => nodes.map((node) => node.dataset.app))
    assert.equal(ids.length, 16)
    assert.equal(new Set(ids).size, 16)
    for (const id of ['appstore', 'tips']) assert.equal(ids.includes(id), !enabled, id + ' Home tile')
    const managers = ['sileo', 'zebra']
    for (const id of managers) assert.equal(ids.includes(id), enabled, id + ' Home tile')

    await page.locator('.springboard .searchPill').click()
    const search = page.locator('.spotBar input')
    const matches = page.locator('.matches')
    // First confirm Spotlight returns an ordinary app in both states.
    await search.fill('App Store')
    await matches.locator('[data-app="appstore"]').waitFor()
    for (const id of managers) {
      await search.fill(id)
      if (enabled) await matches.locator('[data-app="' + id + '"]').waitFor()
      else {
        await matches.getByText('No Results', { exact: true }).waitFor()
        assert.equal(await matches.locator('button').count(), 0, id + ' should be absent from Spotlight')
      }
    }
    await page.getByRole('button', { name: 'Cancel search', exact: true }).click()
    await home().waitFor()
  }
  async function checkSettings(enabled) {
    await tile('settings').click()
    assert.equal(await control().getAttribute('aria-checked'), String(enabled))
    const customize = settings()
      .locator('.tweakEntry')
      .getByRole('button', { name: /^Customize Tweaks/ })
    assert.equal(await customize.count(), enabled ? 1 : 0)
    await settings().locator('.row').getByText('General', { exact: true }).click()
    await settings().getByText('iPhone 11 Pro', { exact: true }).waitFor()
    await settings().getByText('iOS 26.0.1', { exact: true }).waitFor()
    assert.doesNotMatch(await settings().innerText(), /jailbro(?:ke|ken)|jailbreak/i)
    await settings().locator('.subnav').getByRole('button', { name: 'Settings', exact: true }).click()
    await control().waitFor()
    await goHome()
  }
  async function goHome() {
    await page.locator('.indicator').click()
    await home().waitFor()
    await page.locator('.task.leaving').waitFor({ state: 'hidden' })
  }
  async function checkDebGate() {
    const sheet = page.locator('.pkgSheet')
    await page
      .locator('input[aria-label="Package File"]')
      .setInputFiles(path.join(release, 'Examples', 'Sample Theme.deb'))
    const open = sheet.getByRole('button', { name: 'Open Settings', exact: true })
    await open.waitFor()
    assert.equal(await sheet.getByRole('button', { name: 'Install', exact: true }).count(), 0)
    await open.click()
    await sheet.waitFor({ state: 'hidden' })
    assert.equal(await control().getAttribute('aria-checked'), 'false')
    assert.deepEqual(await page.evaluate(() => window.device.list()), [])
    await goHome()
  }

  try {
    await start()
    await checkState(false)
    await checkSettings(false)
    await checkDebGate()
    await setGuestTweaks(page)
    await checkState(true)
    await reopen()
    await checkState(true)
    await checkSettings(true)
    await setGuestTweaks(page, false)
    await checkState(false)
    await checkDebGate()
    await reopen()
    await checkState(false)
    await checkSettings(false)
    assert.deepEqual(errors, [])
    console.log('Stock defaults, device details, Tweaks switch, DEB restrictions and persistence OK')
  } finally {
    if (app) await app.close()
    if (path.dirname(sandbox) === tmp && path.basename(sandbox).startsWith('stock-')) {
      await fs.rm(sandbox, { recursive: true, force: true, maxRetries: 3 })
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
