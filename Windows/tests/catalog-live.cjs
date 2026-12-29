'use strict'
// Optional integration test. Downloads an integrity-checked archive into an isolated profile.
// The simulator reads metadata only and never executes the tweak or its installer scripts.
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { _electron } = require('playwright')
const { setGuestTweaks } = require('./guest.cjs')
async function run() {
  const root = path.resolve(__dirname, '..')
  const tmp = path.resolve(root, 'tmp')
  await fs.mkdir(tmp, { recursive: true })
  const profile = await fs.mkdtemp(path.join(tmp, 'source-check-'))
  const app = await _electron.launch({
    executablePath: path.join(
      root,
      'release',
      process.env.IFAKE_STAGE ? 'next' : '',
      'iFakeOS',
      'iFakeOS.exe',
    ),
    args: ['--user-data-dir=' + profile],
  })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const shot = async (name) => {
    await page.waitForTimeout(380)
    await page.screenshot({ path: path.join(tmp, name + '.png'), omitBackground: true })
  }
  try {
    page.setDefaultTimeout(8000)
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
    await setGuestTweaks(page)
    await page.locator('.springboard [data-app="zebra"]').click()
    await click('Sources')
    await page.locator('.foreground .row').filter({ hasText: 'BigBoss archive' }).first().waitFor()
    await shot('sources')
    await page.locator('.foreground .row').filter({ hasText: 'BigBoss archive' }).first().click()
    const search = page.locator('.foreground .filter input')
    await search.fill('com.dpkg.arkrome')
    await page
      .locator('.foreground .catalogRow')
      .filter({ hasText: 'Arkrome' })
      .first()
      .click({ button: 'right' })
    await shot('install-action')
    await click('Install')
    const sheet = page.locator('.pkgSheet')
    await sheet
      .locator('.pkgSummary, .empty h3:text-is("Can’t Open Package")')
      .first()
      .waitFor({ timeout: 65000 })
    await shot('arkrome-review')
    assert.match(await sheet.innerText(), /com\.dpkg\.arkrome/)
    await page.getByRole('switch', { name: 'Battery Percentage' }).click()
    await click('Install')
    await sheet.waitFor({ state: 'hidden' })
    assert.equal(await page.locator('.status .battery b').innerText(), '100')
    const [item] = await page.evaluate(() => window.device.list())
    assert.equal(item.id, 'com.dpkg.arkrome')
    assert.equal(item.version, '1.012')
    await page.locator('.indicator').click()
    await page.locator('[data-app="package:com.dpkg.arkrome"]').click({ button: 'right' })
    await click('Manage Package')
    await click('Remove Package')
    await click('Confirm Removal')
    await sheet.waitFor({ state: 'hidden' })
    assert.equal((await page.evaluate(() => window.device.list())).length, 0)
    assert.deepEqual(errors, [])
    console.log('Zebra source search, live Arkrome review, installation, battery setting and removal passed')
  } catch (e) {
    console.error(errors, (await page.locator('body').innerText()).slice(-1100))
    await shot('live-failure')
    throw e
  } finally {
    await app.close()
    if (path.dirname(profile) === tmp && path.basename(profile).startsWith('source-check-'))
      await fs.rm(profile, { recursive: true, force: true, maxRetries: 3 })
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
