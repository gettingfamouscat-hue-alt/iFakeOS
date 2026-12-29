'use strict'
const { _electron } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const tmp = path.join(root, 'tmp')
const release = path.join(root, 'release', process.env.IFAKE_STAGE ? 'next' : '', 'iFakeOS')

async function main() {
  await fs.mkdir(tmp, { recursive: true })
  const profile = await fs.mkdtemp(path.join(tmp, 'pebble-'))
  let app, page
  const errors = []
  const home = () => page.locator('.springboard:not([inert]) .homeGrid:not([inert])')
  const view = () => page.locator('.foreground .armApp')
  const start = async () => {
    app = await _electron.launch({
      executablePath: path.join(release, 'iFakeOS.exe'),
      args: ['--user-data-dir=' + profile],
    })
    page = await app.firstWindow()
    page.setDefaultTimeout(9500)
    page.on('pageerror', (err) => errors.push(err.message))
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
    await home().waitFor()
  }
  const open = async () => {
    await home().locator('[data-app="package:com.oakcreek.pebble"]').click()
    await view().locator('img').waitFor()
    assert.ok(
      await view()
        .locator('img')
        .evaluate((el) => el.complete && el.naturalWidth === 180),
    )
  }
  const count = (n) =>
    view()
      .getByText('Pebbles: ' + n, { exact: true })
      .waitFor()
  const collect = () => view().getByRole('button', { name: 'Collect' }).click()
  try {
    await start()
    await page
      .locator('input[aria-label="Package File"]')
      .setInputFiles(path.join(release, 'Examples', 'Pebble.ipa'))
    await page.locator('.pkgSheet').getByRole('button', { name: 'Install', exact: true }).click()
    await page.locator('.pkgSheet').waitFor({ state: 'hidden' })
    await open()
    await count(0)
    await collect()
    await count(1)
    await app.close()
    app = null
    await start()
    await page.locator('.springboard').getByRole('button', { name: 'Next Page' }).click()
    await open()
    await count(1)
    await collect()
    await count(2)
    await page.waitForTimeout(450)
    await page.screenshot({ path: path.join(tmp, 'arm-pebble.png') })
    await page.locator('.indicator').click()
    await home().locator('[data-app="package:com.oakcreek.pebble"]').click({ button: 'right' })
    await page.getByText('Manage Package', { exact: true }).first().click()
    for (const name of ['Remove Package', 'Confirm Removal'])
      await page.locator('.pkgSheet').getByRole('button', { name, exact: true }).click()
    await page.locator('.pkgSheet').waitFor({ state: 'hidden' })
    assert.deepEqual(
      await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('ios.defaults.'))),
      [],
    )
    assert.deepEqual(errors, [])
    console.log('ARM64 ARC, PNG resource, saved state after full restart and cleanup on removal OK')
  } finally {
    if (app) await app.close()
    if (path.dirname(profile) === tmp && path.basename(profile).startsWith('pebble-'))
      await fs.rm(profile, { recursive: true, force: true, maxRetries: 4 })
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
