'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { _electron } = require('playwright')
const { setGuestTweaks } = require('./guest.cjs')

// Optional local integration test. The owner's IPA stays outside this project.
async function main() {
  const root = path.resolve(__dirname, '..')
  const fixture = path.join(root, '..', 'M0D1FY', 'dist', 'm0d1fy-1.1.0.ipa')
  try {
    await fs.access(fixture)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    console.log('SKIP m0d1fy integration test. The local 1.1.0 IPA is absent.')
    return
  }
  const executablePath = path.join(
    root,
    'release',
    process.env.IFAKE_STAGE ? 'next' : '',
    'iFakeOS',
    'iFakeOS.exe',
  )
  const tmp = path.join(root, 'tmp')
  await fs.mkdir(tmp, { recursive: true })
  const temp = await fs.mkdtemp(path.join(tmp, 'modify-'))
  const profile = path.join(temp, 'profile')
  const errors = []
  const effects = [
    ['grid', 'Five columns'],
    ['labels', 'Hide icon labels'],
    ['glass', 'Transparent dock'],
    ['fifth', 'Add Search to dock'],
    ['date', 'Clock seconds'],
    ['edge', 'Edge Light'],
  ]
  const id = 'app.m0d1fy.ios'
  let app, page
  async function start() {
    app = await _electron.launch({
      executablePath,
      args: ['--user-data-dir=' + profile],
      timeout: 15000,
    })
    page = await app.firstWindow()
    page.setDefaultTimeout(6500)
    page.on('pageerror', (error) => errors.push(error.message))
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
    await home().waitFor()
  }
  const home = () => page.locator('.springboard:not([inert]) .homeGrid:not([inert])')
  const tile = () => home().locator('[data-app="package:' + id + '"]')
  const foreground = () => page.locator('.task.foreground .modify')
  const button = (scope, name) => scope.getByRole('button', { name, exact: true })
  const tap = (name) => button(foreground(), name).click()
  const expectStage = (stage, timeout = 6500) =>
    page.locator('.task.foreground .modify[data-stage="' + stage + '"]').waitFor({ timeout })
  const studio = () => page.locator('.task.foreground .settingsApp .studioPage')
  const toggle = (name) => studio().getByRole('switch', { name, exact: true })
  const visualTweaks = () => foreground().getByRole('switch', { name: 'Apply Visual Tweaks', exact: true })
  const choice = (name) => foreground().getByRole('combobox', { name, exact: true })
  const list = () => page.evaluate(() => window.device.list())
  const sheet = () => page.locator('.pkgSheet')
  const applied = () => page.locator('.chassis.mod-booted' + effects.map(([key]) => '.mod-' + key).join(''))
  async function checkEnvironment() {
    assert.equal(await visualTweaks().getAttribute('aria-checked'), 'true')
    assert.equal(await choice('Package Manager').inputValue(), 'Zebra')
    assert.equal(await choice('Boot Logo').inputValue(), 'Sparkles')
    await button(foreground(), 'Open Zebra').waitFor()
  }
  async function openQuickTweaks() {
    await tap('Tweak Settings')
    await studio().waitFor()
    assert.equal(await toggle('Apply Visual Tweaks').getAttribute('aria-checked'), 'true')
    assert.equal(await studio().getByLabel('Preferred manager', { exact: true }).inputValue(), 'Zebra')
    await studio().getByRole('button', { name: /^Quick Tweaks/ }).click()
    await toggle('Five columns').waitFor()
    assert.equal(await studio().getByRole('switch').count(), 13)
  }
  async function checkAppearance() {
    await applied().waitFor()
    for (const [, label] of effects) {
      assert.equal(await toggle(label).getAttribute('aria-checked'), 'true', label + ' should remain on')
    }
  }
  async function exitToHome(fromPanel = false) {
    if (fromPanel) await tap('Home Screen')
    else await page.locator('.indicator').click()
    await home().waitFor()
    await page.locator('.task.leaving').waitFor({ state: 'hidden' })
    assert.equal(await page.locator('.task.foreground').count(), 0)
    await tile().waitFor()
  }
  async function returnToPanel() {
    await exitToHome()
    await tile().click()
    await expectStage('panel')
    await checkEnvironment()
  }

  try {
    await start()
    await setGuestTweaks(page)
    assert.equal((await list()).length, 0)
    await page.locator('input[aria-label="Package File"]').setInputFiles(fixture)
    await button(sheet(), 'Install').click()
    await sheet().waitFor({ state: 'hidden' })
    const installed = await list()
    assert.equal(installed.length, 1)
    assert.equal(installed[0].id, id)
    assert.equal(installed[0].type, 'ipa')
    assert.equal(installed[0].version, '1.1.0')
    await tile().click()
    await expectStage('home')
    await foreground().locator('.modify-dial').waitFor()
    if (installed[0].icon) {
      await page.waitForFunction(
        () => document.querySelector('.foreground .modify-dial img')?.naturalWidth > 0,
      )
    }
    await page.waitForTimeout(350)
    await page.screenshot({ path: path.join(tmp, 'm0d1fy.png'), omitBackground: true })
    await tap('About m0d1fy')
    await foreground().getByText('Version 1.1.0', { exact: true }).waitFor()
    await tap('Done')
    await tap('Set Up m0d1fy')
    await expectStage('progress')
    await tap('Cancel')
    await expectStage('home')
    assert.equal(await page.locator('.chassis.mod-booted').count(), 0)
    await tap('Set Up m0d1fy')
    await expectStage('progress')
    await expectStage('blackout', 12000)
    await expectStage('reboot')
    await expectStage('panel')
    assert.equal(await visualTweaks().getAttribute('aria-checked'), 'true')
    assert.equal(await choice('Package Manager').inputValue(), 'Sileo')
    assert.equal(await choice('Boot Logo').inputValue(), 'm0d1fy')
    await page.screenshot({ path: path.join(tmp, 'm0d1fy-controls.png'), omitBackground: true })
    console.log('m0d1fy import, launch, cancel and simulated restart OK')

    await choice('Package Manager').selectOption('Zebra')
    await choice('Boot Logo').selectOption('Sparkles')
    await checkEnvironment()
    await tap('Open Zebra')
    await button(page.locator('.task.foreground .pkgApp'), 'Changes').waitFor()
    await returnToPanel()
    await openQuickTweaks()
    for (const [, label] of effects) {
      assert.equal(await toggle(label).getAttribute('aria-checked'), 'false')
      await toggle(label).click()
    }
    await checkAppearance()
    await returnToPanel()
    await visualTweaks().click()
    await page.locator('.chassis.mod-grid').waitFor({ state: 'detached' })
    assert.equal(await visualTweaks().getAttribute('aria-checked'), 'false')
    await foreground().getByText(/Tweaks paused/).waitFor()
    await visualTweaks().click()
    await applied().waitFor()
    await checkEnvironment()
    console.log('Manager, Quick Tweaks in Settings and pausing/resuming visual tweaks OK')
    await tap('Respring')
    await expectStage('blackout')
    await expectStage('reboot')
    await foreground().locator('.modify-restart > svg.lucide-sparkles').waitFor()
    await expectStage('panel')
    await checkEnvironment()
    await applied().waitFor()
    await tap('Return to launcher')
    await expectStage('home')
    await tap('Open m0d1fy')
    await expectStage('panel')
    await exitToHome(true)
    await applied().waitFor()
    assert.equal(await home().evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length), 5)
    console.log('m0d1fy customization, Respring, launcher and Home Screen OK')

    await app.close()
    app = undefined
    await start()
    await applied().waitFor()
    assert.equal((await list())[0].id, id)
    await button(page.locator('.springboard'), 'Next Page').click()
    await button(home(), 'App Store').click()
    const store = page.locator('.foreground .appStore')
    await store.getByText('Ready to Open').waitFor()
    await store.locator('.hueFeature').waitFor()
    await page.waitForTimeout(380)
    await page.screenshot({ path: path.join(tmp, 'store.png'), omitBackground: true })
    await button(store, 'Search').click()
    await store.locator('.filter input').fill('m0d1fy')
    await store.locator('.installedRow .getPill').filter({ hasText: 'Open' }).click()
    await expectStage('panel')
    await checkEnvironment()
    await openQuickTweaks()
    await checkAppearance()
    await button(studio(), 'Reset Quick Tweaks').click()
    await button(studio(), 'Confirm Reset').click()
    await page.locator('.chassis.mod-grid').waitFor({ state: 'detached' })
    for (const [, label] of effects) assert.equal(await toggle(label).getAttribute('aria-checked'), 'false')
    await toggle('Five columns').click()
    await exitToHome()
    await page.locator('.chassis.mod-grid').waitFor()
    await tile().click({ button: 'right' })
    await button(page.locator('.contextList'), 'Manage Package').click()
    await button(sheet(), 'Remove Package').click()
    await button(sheet(), 'Confirm Removal').click()
    await sheet().waitFor({ state: 'hidden' })
    await page.locator('.chassis.mod-grid, .chassis.mod-booted').first().waitFor({ state: 'detached' })
    await tile().waitFor({ state: 'detached' })
    assert.equal((await list()).length, 0)
    assert.deepEqual(errors, [])
    console.log('m0d1fy persistent preferences, reset and removal OK')
  } catch (error) {
    console.error('m0d1fy renderer errors', errors)
    if (page && !page.isClosed()) console.error((await page.locator('body').innerText()).slice(-1200))
    throw error
  } finally {
    if (app) await app.close()
    if (path.dirname(path.resolve(temp)) === tmp && path.basename(temp).startsWith('modify-')) {
      await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 })
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
