'use strict'
const { _electron } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs/promises')
const { sampleIPA } = require('./fixtures/archives.cjs')

async function main() {
  const root = path.resolve(__dirname, '..')
  const release = path.join(root, 'release', process.env.IFAKE_STAGE ? 'next' : '', 'iFakeOS')
  const tmp = path.join(root, 'tmp')
  await fs.mkdir(tmp, { recursive: true })
  const sandbox = await fs.mkdtemp(path.join(tmp, 'store-'))
  const profile = path.join(sandbox, 'profile')
  const native = path.join(sandbox, 'sample.ipa')
  await fs.writeFile(native, sampleIPA())
  const errors = []
  let app
  try {
    app = await _electron.launch({
      executablePath: path.join(release, 'iFakeOS.exe'),
      args: ['--user-data-dir=' + profile],
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => errors.push(e.message))
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
    const store = page.locator('.foreground .appStore')
    const install = async () => {
      await page.locator('.pkgSheet').getByRole('button', { name: 'Install', exact: true }).click()
      await page.locator('.pkgSheet').waitFor({ state: 'hidden' })
    }
    await page.locator('.springboard .searchPill').click()
    await page.locator('.spotBar input').fill('App Store')
    await page.locator('.matches [data-app="appstore"]').click()
    await store.locator('.hueFeature').click()
    await install()
    await store.locator('.installedRow .getPill').filter({ hasText: 'Open' }).click()
    await page.locator('.foreground .bundlePreview').waitFor()
    await page.locator('.indicator').click()
    const home = page.locator('.springboard:not([inert]) .homeGrid:not([inert])')
    await home.waitFor()
    if (await home.locator('[data-app="package:example.ifakeos.hue"]').isVisible()) {
      await page.locator('.springboard').getByRole('button', { name: 'Previous Page' }).click()
    }
    await home.locator('[data-app="appstore"]').click()
    await page.locator('input[aria-label="Package File"]').setInputFiles(native)
    await install()
    await store.getByText('Ready to Open', { exact: true }).waitFor()
    await store.getByText('Requires iOS', { exact: true }).waitFor()
    await store.locator('.installedRow').filter({ hasText: 'Sample App' }).locator('button').click()
    await page.locator('.pkgSheet .websiteLink').waitFor()
    assert.equal(await page.locator('.pkgSheet').getByText('Open App').count(), 0)
    await page.locator('.pkgSheet').getByRole('button', { name: 'Done' }).click()
    await store.getByRole('button', { name: 'Search', exact: true }).click()
    await store.locator('.filter input').fill('Hue')
    await store.locator('.installedRow .getPill').filter({ hasText: 'Open' }).click()
    await page.locator('.foreground .bundlePreview').waitFor()
    assert.deepEqual(errors, [])
    console.log('Store discovery, install, launch, native archive status and search OK')
  } finally {
    if (app) await app.close()
    if (path.dirname(sandbox) === tmp && path.basename(sandbox).startsWith('store-')) {
      await fs.rm(sandbox, { recursive: true, force: true, maxRetries: 3 })
    }
  }
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
