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
  const profile = await fs.mkdtemp(path.join(tmp, 'rally-'))
  let app, page
  const errors = []
  try {
    app = await _electron.launch({
      executablePath: path.join(release, 'iFakeOS.exe'),
      args: ['--user-data-dir=' + profile],
    })
    page = await app.firstWindow()
    page.setDefaultTimeout(11000)
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (m) => {
      if (m.type() === 'error') console.error(m.text().slice(0, 240))
    })
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
    const home = page.locator('.springboard:not([inert]) .homeGrid:not([inert])')
    const shot = async (name) => {
      await page.waitForTimeout(450)
      await page.screenshot({ path: path.join(tmp, name + '.png') })
    }
    const install = async () => {
      const sheet = page.locator('.pkgSheet')
      await sheet.getByRole('button', { name: 'Install', exact: true }).click()
      await sheet.waitFor({ state: 'hidden' })
    }
    const running = page.locator('.foreground .armApp')
    const button = (name) => running.getByRole('button', { name, exact: true })
    const waitForText = (text) => running.getByText(text, { exact: true }).first().waitFor()
    await home.locator('[data-app="appstore"]').click()
    const store = page.locator('.foreground .appStore')
    await store.locator('.rallyOffer').waitFor()
    await shot('arm-store')
    await store.locator('.rallyOffer').click()
    await page.locator('.pkgSheet').waitFor()
    await shot('arm-review')
    await install()
    const [item] = await page.evaluate(() => window.device.list())
    assert.equal(item.arm64.status, 'candidate')
    assert.equal(item.webApp, false)
    await store.locator('.installedRow .getPill').filter({ hasText: 'Open' }).click()
    await button('+1 Home').waitFor()
    for (let i = 0; i < 3; i++) await button('+1 Home').click()
    await button('+1 Away').click()
    await waitForText('3')
    await waitForText('1')
    await shot('arm-rally')
    await page.locator('.indicator').click()
    await home.locator('[data-app="package:app.ifakeos.rally"]').click()
    await waitForText('3')
    for (let i = 0; i < 3; i++) await button('+1 Home').click()
    await waitForText('Match point')
    await button('+1 Home').click()
    await waitForText('Home wins!')
    await button('New match').click()
    await waitForText('First to seven')
    assert.equal(await running.getByText('0', { exact: true }).count(), 2)
    console.log('ARM64 IPA, App Store, guest actions, suspended state, score and reset OK')
    if (process.env.IFAKE_BEACON) {
      await page.locator('.indicator').click()
      await home.waitFor()
      await page
        .locator('input[aria-label="Package File"]')
        .setInputFiles(path.resolve(process.env.IFAKE_BEACON))
      await install()
      await home.locator('[data-app="package:dev.meadow.beacon"]').click()
      await waitForText('Beacon off')
      await button('Toggle').click()
      await waitForText('Beacon on')
      await shot('arm-beacon')
      console.log('Independent iOS device build, direct import, controller callback and state change OK')
    }
    assert.deepEqual(errors, [])
  } catch (error) {
    if (page && !page.isClosed())
      console.error(
        errors,
        (
          await page
            .locator('.foreground')
            .innerText()
            .catch(() => '')
        ).slice(0, 500),
      )
    throw error
  } finally {
    if (app) await app.close()
    if (path.dirname(profile) === tmp && path.basename(profile).startsWith('rally-'))
      await fs.rm(profile, { recursive: true, force: true, maxRetries: 4 })
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
