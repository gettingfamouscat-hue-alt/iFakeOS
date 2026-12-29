'use strict'

const { _electron } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs/promises')
const { setGuestTweaks } = require('./guest.cjs')

async function main() {
  const root = path.resolve(__dirname, '..')
  const release = path.join(root, 'release', process.env.IFAKE_STAGE ? 'next' : '', 'iFakeOS')
  const tmp = path.join(root, 'tmp')
  await fs.mkdir(tmp, { recursive: true })
  const sandbox = await fs.mkdtemp(path.join(tmp, 'studios-'))
  const profile = path.join(sandbox, 'profile')
  const errors = []
  let app, page
  const home = () => page.locator('.springboard:not([inert]) .homeGrid:not([inert])')
  const tile = (id) => home().locator('[data-app="' + id + '"]')
  const shelf = () => page.locator('.foreground .studioShelf')
  const row = (name) => shelf().locator('.installedRow').filter({ hasText: name }).locator('.packageRow')
  const settings = () => page.locator('.foreground .settingsApp')
  const field = (name) => settings().getByLabel(name, { exact: true })
  const toggle = (name) => settings().getByRole('switch', { name, exact: true })
  const sheet = () => page.locator('.pkgSheet')
  const button = (scope, name) => scope.getByRole('button', { name, exact: true })
  const names = ['Home Studio', 'Dock Studio', 'Lock Studio', 'Control Studio', 'Color Studio']
  async function shot(label) {
    await page.waitForTimeout(400)
    await page.screenshot({ path: path.join(tmp, label + '.png'), omitBackground: true })
  }

  async function start() {
    app = await _electron.launch({
      executablePath: path.join(release, 'iFakeOS.exe'),
      args: ['--user-data-dir=' + profile],
    })
    page = await app.firstWindow()
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => errors.push(e.message))
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
    await home().waitFor()
  }
  async function goHome() {
    await page.locator('.indicator').click()
    await home().waitFor()
    await page.locator('.task.leaving').waitFor({ state: 'hidden' })
  }
  async function install(manager, name) {
    await tile(manager).click()
    for (const label of names)
      await row(label)
        .getByText(/^(Get|Settings)$/)
        .waitFor()
    if (name === 'Home Studio') await shot('tweak-shelf')
    await row(name).getByText('Get', { exact: true }).waitFor()
    await row(name).click()
    await button(sheet(), 'Install').click()
    await sheet().waitFor({ state: 'hidden' })
    await row(name).getByText('Settings', { exact: true }).waitFor()
    await row(name).click()
    await settings().waitFor()
  }
  async function checkHome(custom, dock) {
    const width = custom ? '45' : '60'
    await tile('sileo')
      .locator('.ios-app-icon[width="' + width + '"]')
      .waitFor()
    const cols = await home().evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
    assert.equal(cols, custom ? 6 : 4)
    assert.equal(await tile('sileo').locator('.appName').isVisible(), !custom)
    assert.equal(await tile('notes').getAttribute('aria-label'), custom ? 'Journal' : 'Notes')
    assert.equal(
      await tile('sileo')
        .locator('.ios-app-icon')
        .evaluate((el) => getComputedStyle(el).borderRadius),
      custom ? '50%' : '0px',
    )
    if (custom) assert.equal(await home().locator('.appName:visible').count(), 0)
    const bar = page.locator('.springboard .dock')
    assert.equal(await bar.locator('.modSearch').count(), dock ? 1 : 0)
    if (dock) {
      assert.equal(await bar.evaluate((el) => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)')
    }
  }
  async function enableTweaks(enabled) {
    await tile('settings').click()
    await settings().waitFor()
    const control = toggle('Apply Visual Tweaks')
    if (!(await control.isVisible())) {
      await settings().locator('.tweakEntry').getByRole('button', { name: /^Customize Tweaks/ }).click()
    }
    assert.equal(await control.getAttribute('aria-checked'), String(!enabled))
    await control.click()
    assert.equal(await control.getAttribute('aria-checked'), String(enabled))
    await goHome()
  }

  try {
    await start()
    await setGuestTweaks(page)
    await checkHome(false, false)
    await install('sileo', 'Home Studio')
    await field('Columns').press('End')
    assert.equal(await field('Columns').inputValue(), '6')
    await field('Icon size').press('Home')
    for (let i = 38; i < 45; i++) await field('Icon size').press('ArrowRight')
    assert.equal(await field('Icon size').inputValue(), '45')
    await field('Shape').selectOption('Circle')
    await shot('tweak-layout')
    await toggle('Show labels').click()
    await field('Edit app').selectOption('Notes')
    await field('Display name').fill('Journal')
    await field('Use icon').selectOption('Reminders')
    await goHome()
    await checkHome(true, false)
    await page.locator('.springboard .searchPill').click()
    await page.locator('.spotBar input').fill('Notes')
    await page.locator('.matches [data-app="notes"]').filter({ hasText: 'Journal' }).click()
    await page.locator('.foreground .u-notes').waitFor()
    await goHome()

    await install('zebra', 'Dock Studio')
    await field('Dock style').selectOption('Clear')
    await field('Center shortcut').selectOption('Search')
    await goHome()
    await checkHome(true, true)
    await app.close()
    app = undefined
    await start()
    await checkHome(true, true)
    await page.screenshot({ path: path.join(tmp, 'studio-home.png'), omitBackground: true })

    await enableTweaks(false)
    await checkHome(false, false)
    await enableTweaks(true)
    await checkHome(true, true)
    await install('zebra', 'Color Studio')
    await field('Background').selectOption('Gradient')
    await field('Color filter').selectOption('Mono')
    await toggle('Edge light').click()
    await goHome()
    await page.locator('.chassis.mod-edge.studioFilter').waitFor()
    assert.match(
      await page.locator('.display > .wallOverlay').evaluate((el) => el.style.background),
      /linear-gradient/,
    )
    await shot('studio-color')
    await install('sileo', 'Lock Studio')
    await button(settings(), 'Serif').click()
    await toggle('Show Seconds').click()
    await button(settings(), 'Clock Color #ffd60a').click()
    await shot('studio-clock')
    await button(settings(), 'Date').click()
    await field('Personal message').fill('Hello, world')
    await button(settings(), 'Controls').click()
    await field('Right Shortcut').selectOption('Calculator')
    await settings().getByText('View Lock Screen', { exact: true }).click()
    await page.locator('.lock .ls-digits small').waitFor()
    await page.locator('.lock .ls-message').filter({ hasText: 'Hello, world' }).waitFor()
    await page.locator('.lock [aria-label="Clear Notifications"]').click()
    await shot('studio-lock')
    await button(page.locator('.lockTools'), 'Calculator').click()
    await page.locator('.foreground .u-calc').waitFor()
    await goHome()
    await install('zebra', 'Control Studio')
    await field('Shortcut 1').selectOption('Notes')
    await toggle('Sliders on left').click()
    await toggle('Shortcut labels').click()
    await toggle('Show percentages').click()
    await toggle('Tint sliders').click()
    await field('Corner radius').press('Home')
    await button(settings(), 'Active tint #ff375f').click()
    await settings().getByText('View Control Center', { exact: true }).click()
    const center = page.locator('.controlCenter.cs-custom')
    await center.locator('.ccSlider b').first().waitFor()
    await shot('studio-control')
    await button(center, 'Notes').click()
    await page.locator('.foreground .u-notes').waitFor()
    await goHome()
    await tile('settings').click()
    await button(settings().locator('.subnav'), 'Tweaks').click()
    await shot('studio-tweaks')
    await goHome()
    console.log('Clock, lock message, gradients, effects, Control Center and assigned shortcut actions OK')
    await tile('sileo').click()
    await button(shelf(), 'Manage Home Studio').click()
    await button(sheet(), 'Remove Package').click()
    await button(sheet(), 'Confirm Removal').click()
    await sheet().waitFor({ state: 'hidden' })
    await row('Home Studio').getByText('Get', { exact: true }).waitFor()
    await row('Dock Studio').getByText('Settings', { exact: true }).waitFor()
    await goHome()
    await checkHome(false, true)
    await tile('settings').click()
    await settings()
      .locator('.row')
      .filter({ hasText: 'Home Studio' })
      .getByText('Get', { exact: true })
      .click()
    await button(sheet(), 'Install').click()
    await sheet().waitFor({ state: 'hidden' })
    await row('Home Studio').getByText('Settings', { exact: true }).click()
    assert.equal(await field('Columns').inputValue(), '4')
    assert.equal(await field('Shape').inputValue(), 'Original')
    await field('Edit app').selectOption('Notes')
    assert.equal(await field('Display name').inputValue(), '')
    await field('Columns').press('End')
    await button(settings(), 'Reset Home Studio').click()
    await button(settings(), 'Confirm Reset').click()
    assert.equal(await field('Columns').inputValue(), '4')
    await goHome()
    await checkHome(false, true)
    assert.deepEqual(errors, [])
    console.log('Studio shelf, Sileo and Zebra installs, restart, global switch and selective removal OK')
  } catch (e) {
    if (page && !page.isClosed()) {
      console.error(errors, (await page.locator('body').innerText()).slice(-900))
      await shot('studio-failure')
    }
    throw e
  } finally {
    if (app) await app.close()
    if (path.dirname(sandbox) === tmp && path.basename(sandbox).startsWith('studios-')) {
      await fs.rm(sandbox, { recursive: true, force: true, maxRetries: 3 })
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
