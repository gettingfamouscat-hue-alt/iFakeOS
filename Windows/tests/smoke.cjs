'use strict'
const { _electron } = require('playwright')
const path = require('node:path')
const fs = require('node:fs/promises')
const http = require('node:http')
const assert = require('node:assert/strict')
const { sampleIPA, sampleDeb } = require('./fixtures/archives.cjs')
const { setGuestTweaks } = require('./guest.cjs')

async function main() {
  const root = path.resolve(__dirname, '..')
  const release = path.join(root, 'release', process.env.IFAKE_STAGE ? 'next' : '', 'iFakeOS')
  const tmp = path.join(root, 'tmp')
  await fs.mkdir(tmp, { recursive: true })
  const temp = await fs.mkdtemp(path.join(tmp, 'smoke-'))
  const fixture = path.join(temp, 'example.deb')
  const download = path.join(temp, 'example.ipa')
  await fs.writeFile(fixture, sampleDeb())
  const server = http.createServer((req, res) => {
    if (req.url === '/example.ipa') {
      res.setHeader('Content-Type', 'application/octet-stream')
      res.setHeader('Content-Disposition', 'attachment; filename="example.ipa"')
      return res.end(sampleIPA())
    }
    res.setHeader('Content-Type', 'text/html')
    res.end(
      '<meta name="viewport" content="width=device-width"><title>Test page</title><h1>Browsing works</h1><a href="/example.ipa">Get test app</a>',
    )
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = 'http://127.0.0.1:' + server.address().port + '/'
  const errors = []
  let app, win
  const start = async () => {
    app = await _electron.launch({
      executablePath: path.join(release, 'iFakeOS.exe'),
      args: ['--user-data-dir=' + path.join(temp, 'profile')],
      timeout: 15000,
    })
    win = await app.firstWindow()
    win.setDefaultTimeout(4800)
    win.on('pageerror', (e) => errors.push(e.message))
    win.on('console', (m) => {
      if (m.type() === 'error') console.warn(m.text())
    })
    const profile = await app.evaluate(({ app }) => app.getPath('userData'))
    assert.equal(profile, path.join(temp, 'profile'))
    await win.locator('.homeGrid').waitFor()
  }
  const button = (name) => win.getByRole('button', { name, exact: true }).first()
  const click = (name) => button(name).click()
  const shot = async (name) => {
    await win.waitForTimeout(420)
    await win.screenshot({ path: path.join(tmp, name + '.png'), omitBackground: true })
  }
  const home = () => win.locator('.indicator').click()
  const open = (id) => win.locator('.springboard [data-app="' + id + '"]').click()
  const list = () => win.evaluate(() => window.device.list())
  const views = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]
        .contentView.children.filter((v) => v.webContents)
        .map((v) => ({
          visible: v.getVisible(),
          url: v.webContents.getURL(),
          title: v.webContents.getTitle(),
          bounds: v.getBounds(),
        })),
    )
  try {
    await start()
    await setGuestTweaks(win)
    await win.keyboard.press('ArrowLeft')
    await win.locator('.todayGrid').waitFor()
    await shot('today')
    await win.keyboard.press('ArrowRight')
    await win.keyboard.press('ArrowRight')
    await win.locator('.libraryFolders').waitFor()
    await shot('library')
    await win.locator('.spotBar input').click()
    await win.locator('.matches button').first().waitFor()
    await win.locator('.spotBar input').fill('Zebra')
    await win.locator('.matches button').first().click({ button: 'right' })
    await win.locator('.contextList').getByText('Install Package…').waitFor()
    await win.keyboard.press('Escape')
    await click('Cancel search')
    await win.keyboard.press('ArrowLeft')
    const width = await win.evaluate(() => innerWidth)
    await win.keyboard.press('F11')
    await win.waitForFunction((w) => innerWidth > w + 50, width)
    await win.keyboard.press('F11')
    await win.waitForFunction((w) => Math.abs(innerWidth - w) < 5, width)
    await shot('launch')
    await win.locator('.springboard [data-app="sileo"]').click({ button: 'right' })
    const [quickChooser] = await Promise.all([
      win.waitForEvent('filechooser'),
      win.locator('.contextList').getByRole('button', { name: 'Install Package…', exact: true }).click(),
    ])
    await quickChooser.setFiles([])
    await win.locator('.contextList').waitFor({ state: 'hidden' })
    assert.equal((await list()).length, 0)
    await open('sileo')
    const foreground = win.locator('.foreground')
    await foreground.getByRole('button', { name: 'Search', exact: true }).click()
    const search = foreground.locator('.filter input')
    await search.fill('arkrome')
    const rows = foreground.locator('.catalogRow')
    const arkrome = rows.filter({ hasText: /Arkrome/i }).first()
    const get = arkrome.locator('.getPill')
    await get.waitFor()
    assert.equal((await get.textContent()).trim(), 'Get')
    await shot('arkrome')
    await foreground.getByRole('button', { name: 'IPA', exact: true }).click()
    await foreground.getByText('No Results', { exact: true }).waitFor()
    await foreground.getByRole('button', { name: 'All', exact: true }).click()
    await get.waitFor()
    await search.fill('Hue')
    await rows
      .filter({ has: win.getByText('Hue', { exact: true }) })
      .first()
      .click({ button: 'right' })
    await win.locator('.catalogActions').getByRole('button', { name: 'Install', exact: true }).click()
    const review = win.locator('.pkgSheet')
    await review.getByText('Review Package', { exact: true }).waitFor()
    await review.getByRole('button', { name: 'Install', exact: true }).waitFor()
    await review.getByRole('button', { name: 'Done', exact: true }).click()
    await review.waitFor({ state: 'hidden' })
    assert.equal((await list()).length, 0)
    console.log('Home quick install, Sileo catalog search, filters and Hue review OK')
    await foreground.getByRole('button', { name: 'Featured', exact: true }).click()
    const chooser = win.waitForEvent('filechooser')
    await click('Install package')
    await (await chooser).setFiles(fixture)
    await button('Install').waitFor()
    await shot('review')
    await click('Install')
    await win.locator('.pkgSheet').waitFor({ state: 'hidden' })
    assert.equal((await list())[0].name, 'Sample Tweak')
    await home()
    await shot('extras')
    await win.locator('[data-app="package:com.example.deb"]').click()
    await win.locator('.pkgDetails .row').filter({ hasText: 'Files' }).click()
    await win.locator('.filePath').first().waitFor()
    await click('Back')
    await click('Done')
    await home()
    await open('zebra')
    await shot('zebra-final')
    await click('Packages')
    await win.locator('.foreground .packageRow').filter({ hasText: 'Sample Tweak' }).waitFor()
    await home()
    console.log('Sileo, local package install, package page, Files and Zebra OK')
    await open('safari')
    await win.locator('.urlText').click()
    await win.locator('.urlForm input').fill(url)
    await win.locator('.urlForm input').press('Enter')
    await win.waitForTimeout(1000)
    const [view] = await views()
    console.log('Guest view', view)
    assert.equal(view.url, url)
    assert.equal(view.title, 'Test page')
    assert(view.visible && view.bounds.width > 200)
    await click('Share')
    await click('Add Bookmark')
    await click('Tabs')
    await click('New Tab')
    await win.locator('.favorites').waitFor()
    await click('Tabs')
    await win.locator('.tabsView button').filter({ hasText: 'Test page' }).click()
    await win.waitForTimeout(550)
    await app.evaluate(({ session }, destination) => {
      session
        .fromPartition('persist:browsing')
        .once('will-download', (_, item) => item.setSavePath(destination))
    }, download)
    const web = app.windows().find((p) => p.url() === url)
    if (web) await web.locator('a').click({ timeout: 2000, noWaitAfter: true })
    else
      await app.evaluate(async ({ BrowserWindow }) => {
        const wc = BrowserWindow.getAllWindows()[0].contentView.children.find(
          (v) => v.webContents,
        ).webContents
        await wc.executeJavaScript("document.querySelector('a').click()", true)
      })
    await win.locator('.toast').filter({ hasText: 'example.ipa' }).waitFor()
    await click('Downloads')
    const saved = win.locator('.webLink').filter({ hasText: 'example.ipa' })
    assert.ok(await saved.getAttribute('data-package-download'))
    // Select the OS menu command without driving the system mouse.
    await app.evaluate(({ Menu }) => {
      const popup = Menu.prototype.popup
      Menu.prototype.popup = function () {
        Menu.prototype.popup = popup
        this.items.find((item) => item.label === 'Install')?.click()
      }
    })
    await saved.click({ button: 'right' })
    await click('Install')
    await win.locator('.pkgSheet').waitFor({ state: 'hidden' })
    assert.equal((await list()).length, 2)
    await home()
    assert(!(await views()).some((v) => v.visible))
    console.log('Live Chromium, bookmarks, tabs and downloaded IPA install OK')
    await app.close()
    await start()
    await win.waitForFunction(async () => (await window.device.list()).length === 2)
    await win.locator('[aria-label="Next Page"]').click()
    await shot('installed')
    for (const name of ['Sample Tweak', 'Sample App']) {
      await click(name)
      if (name === 'Sample App') {
        const notice = win.locator('.nativeNotice').filter({ hasText: 'Sample App' })
        await notice.waitFor()
        await click('Link Web Version')
        await notice.locator('input').fill('file:///not-a-site')
        await click('Save & Open')
        await notice.getByRole('alert').waitFor()
        await notice.locator('input').fill('https://example.invalid/')
        await click('Save & Open')
        await win.locator('.foreground .urlText').filter({ hasText: 'example.invalid' }).waitFor()
        await home()
        await button('Sample App').click()
        await win.locator('.foreground .safari').waitFor()
        await home()
        await button('Sample App').click({ button: 'right' })
        await click('Manage Package')
        await win.locator('.pkgSheet .websiteLink input').waitFor()
        await click('Unlink')
      }
      await click('Remove Package')
      await click('Confirm Removal')
      await win.locator('.pkgSheet').waitFor({ state: 'hidden' })
    }
    assert.equal((await list()).length, 0)
    console.log('Persistence after restart and complete uninstall OK')
    await open('cert')
    await win.waitForTimeout(1600)
    console.log('Certificate status:', await win.locator('.certHub .foot').first().innerText())
    await shot('certificates')
    await home()
    await click('Control Center')
    await click('Dark Mode')
    await home()
    await open('settings')
    await win.locator('.dark .settingsApp').waitFor()
    await home()
    await win.keyboard.press('Control+b')
    await win.locator('.cardName').first().waitFor()
    await shot('switcher')
    await click('Close Settings')
    await home()
    await click('Side Button')
    await win.locator('.lockTime').waitFor()
    await click('Swipe up to unlock')
    await click('Search')
    await win.locator('.spotBar input').fill('Notes')
    await win.locator('.matches button').first().click()
    await win.locator('.u-app').first().waitFor()
    await home()
    console.log('Control Center, appearance, app switcher, lock screen and search OK')
    await win
      .locator('input[aria-label="Package File"]')
      .setInputFiles(path.join(release, 'Examples', 'Sample Theme.deb'))
    await win.getByRole('switch', { name: 'Apply Theme' }).click()
    await click('Install')
    await win.locator('.pkgSheet').waitFor({ state: 'hidden' })
    await win.locator('.dock .themeIcon').waitFor()
    await win
      .locator('input[aria-label="Package File"]')
      .setInputFiles(path.join(release, 'Examples', 'Hue.ipa'))
    await click('Install')
    await win.locator('.pkgSheet').waitFor({ state: 'hidden' })
    await win.locator('.toast').click()
    await click('Hue')
    await win.waitForTimeout(1100)
    const guest = (await views()).find((v) => v.url.startsWith('ifake-bundle:'))
    assert.equal(guest?.title, 'Hue')
    assert.equal(guest.visible, true)
    const check = await app.evaluate(async ({ BrowserWindow }) => {
      const wc = BrowserWindow.getAllWindows()[0].contentView.children.find((v) =>
        v.webContents?.getURL().startsWith('ifake-bundle:'),
      ).webContents
      return wc.executeJavaScript(
        "document.getElementById('shuffle').click();[document.querySelectorAll('#palette span').length,document.getElementById('tone').value,typeof window.device,typeof window.require]",
      )
    })
    assert.deepEqual(check, [5, '346', 'undefined', 'undefined'])
    const area = await win.locator('.display').boundingBox()
    await win.mouse.move(area.x + area.width / 2, area.y + area.height * 0.985)
    await win.mouse.down()
    await win.mouse.move(area.x + area.width / 2, area.y + area.height * 0.73, { steps: 3 })
    await win.locator('.display[data-lift=dragging]').waitFor()
    // The pointer event updates the DOM before the main process has finished
    // resizing the separate Chromium view. Wait for that same motion to land.
    let smaller
    const deadline = Date.now() + 1600
    do {
      smaller = (await views()).find((v) => v.url.startsWith('ifake-bundle:'))
      if (smaller.bounds.width < guest.bounds.width * 0.9) break
      await win.waitForTimeout(25)
    } while (Date.now() < deadline)
    assert.ok(smaller.bounds.width < guest.bounds.width * 0.9, 'The guest should follow the app card')
    await win.mouse.up()
    await win.locator('.bundlePreview').waitFor({ state: 'hidden' })
    await win.keyboard.press('Control+h')
    await win.locator('[data-app="package:example.ifakeos.hue"]').click({ button: 'right' })
    await click('Manage Package')
    await click('Open App')
    await win.locator('.foreground .bundlePreview').waitFor()
    await home()
    await click('Sample Theme')
    await click('Remove Package')
    await click('Confirm Removal')
    await win.locator('.pkgSheet').waitFor({ state: 'hidden' })
    assert.equal(await win.locator('.themeIcon').count(), 0)
    console.log('Theme application, automatic reset and isolated IPA web preview OK')
    assert.deepEqual(errors, [])
  } catch (e) {
    console.error(errors)
    if (win && !win.isClosed()) {
      console.error((await win.locator('body').innerText()).slice(-1300))
      await shot('failure')
    }
    throw e
  } finally {
    if (app) await app.close()
    server.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
