'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { _electron } = require('playwright')
const { sampleDeb } = require('./fixtures/archives.cjs')
const { setGuestTweaks } = require('./guest.cjs')

// Each selector identifies content unique to that app, including apps sharing a component.
const grid = {
  sileo: '.pkgApp.sileo .pkgCover',
  zebra: '.zebraBanner',
  cert: '.certHub',
  files: '.pkgApp .pkgTitle h1:text-is("Browse")',
  photos: '.ig-photos',
  camera: '.ig-camera',
  clock: '.u-clock',
  maps: '.safari .mapSearch',
  notes: '.u-notes',
  reminders: '.u-reminders',
  calculator: '.u-calc',
  settings: '.settingsApp .identity',
  calendar: '.u-calendar',
  weather: '.weatherApp',
  contacts: '.com-directory',
  shortcuts: '.shortcutsGrid',
}
const dock = {
  phone: '.com-dial',
  safari: '.safari .urlText',
  messages: '.com-conversations',
  music: '.mu-app',
}

async function main() {
  const root = path.resolve(__dirname, '..')
  const tmp = path.join(root, 'tmp')
  await fs.mkdir(tmp, { recursive: true })
  const temp = await fs.mkdtemp(path.join(tmp, 'gestures-'))
  const profile = path.join(temp, 'profile')
  let app
  let stage = 'Launch'
  const errors = []
  try {
    app = await _electron.launch({
      executablePath: path.join(
        root,
        'release',
        process.env.IFAKE_STAGE ? 'next' : '',
        'iFakeOS',
        'iFakeOS.exe',
      ),
      args: ['--user-data-dir=' + profile],
      timeout: 15000,
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(5000)
    page.on('pageerror', (e) => errors.push(e.message))
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
    const display = page.locator('.display')
    const home = page.locator('.springboard:not([inert]) .homeGrid:not([inert])')
    await home.waitFor()
    await setGuestTweaks(page)
    const windowState = () =>
      app.evaluate(({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows()[0]
        return { bounds: win.getBounds(), movable: win.isMovable() }
      })
    const initial = await windowState()
    assert.equal(initial.movable, false, 'The simulator window must be fixed')

    async function checkWindow() {
      assert.deepEqual(await windowState(), initial, stage + ' changed the window bounds or movement setting')
      const drag = await page.evaluate(() => {
        const found = []
        for (const node of document.querySelectorAll('*')) {
          if (!node.getClientRects().length || getComputedStyle(node).visibility !== 'visible') continue
          for (const pseudo of [null, '::before', '::after']) {
            const css = getComputedStyle(node, pseudo)
            if (pseudo && css.content === 'none') continue
            if (
              css.getPropertyValue('app-region') === 'drag' ||
              css.getPropertyValue('-webkit-app-region') === 'drag'
            ) {
              found.push(node.tagName + '.' + [...node.classList].join('.') + (pseudo || ''))
            }
          }
        }
        return found
      })
      assert.deepEqual(drag, [], stage + ' has native drag regions')
      assert.deepEqual(errors, [], stage + ' raised renderer errors')
    }

    // Relative display coordinates work at any automatic window scale.
    async function swipe(x1, y1, x2, y2, beforeRelease, initialHold = 0) {
      const box = await display.boundingBox()
      assert.ok(box, 'The phone display must be visible')
      const point = (x, y) => [box.x + x * box.width, box.y + y * box.height]
      await page.mouse.move(...point(x1, y1))
      await page.mouse.down()
      try {
        if (initialHold) await page.waitForTimeout(initialHold)
        await page.mouse.move(...point(x2, y2), { steps: 4 })
        if (beforeRelease) await beforeRelease(box)
      } finally {
        await page.mouse.up()
      }
    }
    async function settled() {
      await page.locator('.display[data-paging]').waitFor({ state: 'detached' })
      // The compositor may present the previous frame just after React removes
      // the transition marker. Require the side page to actually reach center.
      await page.waitForFunction(() => {
        const display = document.querySelector('.display')
        const side = document.querySelector('.sidePage')
        return (
          display &&
          !display.dataset.paging &&
          (!side || Math.abs(side.getBoundingClientRect().x - display.getBoundingClientRect().x) < 0.5)
        )
      })
    }
    async function moving(selector, start, distance) {
      await page.locator('.display[data-paging="dragging"]').waitFor()
      const current = await page.locator(selector).boundingBox()
      assert.ok(current && Math.abs(current.x - start.x - distance) < 3, stage + ' must follow the pointer')
    }
    async function checkHome() {
      await settled()
      await home.waitFor()
      await page.locator('.task.foreground, .task.leaving, .spotlight, .running.stack').first().waitFor({
        state: 'hidden',
      })
      await checkWindow()
    }

    stage = 'Home'
    await checkHome()
    for (const [region, expected] of [
      ['.homeGrid', grid],
      ['.dock', dock],
    ]) {
      const tiles = page.locator('.springboard ' + region + ' [data-app]')
      const ids = await tiles.evaluateAll((nodes) => nodes.map((node) => node.dataset.app))
      assert.deepEqual(ids.sort(), Object.keys(expected).sort(), 'Unexpected tiles in ' + region)
    }

    for (const [name, selector, from, to] of [
      ['App Library', '.libraryFolders', 0.83, 0.17],
      ['Today', '.todayGrid', 0.17, 0.83],
    ]) {
      stage = 'Cancel short swipe toward ' + name
      const start = await home.boundingBox()
      const small = Math.sign(to - from) * 0.06
      await swipe(from, 0.48, from + small, 0.48, async (box) => {
        await moving('.homeGrid', start, small * box.width)
        assert.equal(await page.locator('.sidePage[inert] ' + selector).count(), 1)
      })
      await checkHome()
      assert.ok(Math.abs((await home.boundingBox()).x - start.x) < 1)
      assert.equal(await page.locator(selector).count(), 0)

      stage = 'Home → ' + name
      await swipe(from, 0.48, to, 0.48, async (box) => {
        await moving('.homeGrid', start, (to - from) * box.width)
        const incoming = await page.locator('.sidePage').boundingBox()
        assert.ok(incoming.x > box.x - box.width && incoming.x < box.x + box.width)
      })
      await settled()
      await page.locator(selector).waitFor()
      assert.equal(await home.count(), 0)
      await checkWindow()
      const side = await page.locator('.sidePage').boundingBox()
      stage = 'Cancel short swipe from ' + name
      await swipe(to, 0.48, to - small, 0.48, (box) => moving('.sidePage', side, -small * box.width))
      await settled()
      assert.ok(Math.abs((await page.locator('.sidePage').boundingBox()).x - side.x) < 1)
      assert.equal(await home.count(), 0)
      stage = name + ' → Home'
      await swipe(to, 0.48, from, 0.48, (box) => moving('.sidePage', side, (from - to) * box.width))
      await checkHome()
      console.log('Home ↔ ' + name + ' pointer swipes OK')
    }

    for (const [id, marker] of Object.entries({ ...grid, ...dock })) {
      stage = 'Open ' + id
      await page.locator('.springboard [data-app="' + id + '"]').click()
      const foreground = page.locator('.task.foreground:not([inert]) .appInner:not([inert])')
      await foreground.locator(marker).waitFor()
      assert.equal(await foreground.count(), 1, id + ' must be the sole foreground app')
      await page.waitForFunction(() => {
        const task = document.querySelector('.task.foreground')
        return (
          task &&
          task.getBoundingClientRect().width >=
            document.querySelector('.display').getBoundingClientRect().width * 0.99
        )
      })
      await checkWindow()
      if (id === 'settings') {
        stage = 'Swipe up and hold for App Switcher'
        await swipe(0.5, 0.985, 0.5, 0.54, async () => {
          await page.locator('.running.stack .cardName').first().waitFor()
        })
        await page.getByRole('button', { name: 'Switch to Settings', exact: true }).click()
        await foreground.locator(marker).waitFor()
      }
      stage = 'Swipe up from ' + id
      // Test the bottom edge outside the Home indicator as well as the center.
      const x = id === 'settings' ? 0.2 : 0.5
      await swipe(x, 0.985, x, 0.73, undefined, id === 'calculator' ? 560 : 0)
      await checkHome()
      console.log(id + ' tile and swipe to Home OK')
    }
    stage = 'Create a second Home Screen'
    const fixture = path.join(temp, 'example.deb')
    await fs.writeFile(fixture, sampleDeb())
    await page.locator('input[aria-label="Package File"]').setInputFiles(fixture)
    await page.getByRole('button', { name: 'Install', exact: true }).click()
    await page.locator('.pkgSheet').waitFor({ state: 'hidden' })
    await home.locator('[data-app="package:com.example.deb"]').waitFor()
    const dockStart = await page.locator('.dock').boundingBox()
    for (const [from, to, destination] of [
      [0.17, 0.83, 'sileo'],
      [0.83, 0.17, 'package:com.example.deb'],
    ]) {
      stage = 'Slide Home Screen to ' + destination
      const start = await home.boundingBox()
      await swipe(from, 0.48, to, 0.48, async (box) => {
        await moving('.homeGrid:not([inert])', start, (to - from) * box.width)
        assert.equal(await page.locator('.homeGrid[inert]').count(), 1)
        assert.deepEqual(await page.locator('.dock').boundingBox(), dockStart, 'Dock must stay still')
      })
      await checkHome()
      await home.locator('[data-app="' + destination + '"]').waitFor()
      assert.equal(await page.locator('.homeGrid').count(), 1)
    }
    console.log('20 apps, Today, App Library, Home Screen pages and stationary window checks passed')
  } catch (error) {
    console.error('Gesture regression at ' + stage, errors)
    const win = app?.windows()[0]
    if (win && !win.isClosed()) {
      console.error(
        await win.evaluate(() => ({
          foreground: document.querySelector('.task.foreground .appInner')?.firstElementChild?.className,
          switcher: !!document.querySelector('.running.stack'),
          lifting: document.querySelector('.display')?.dataset.lift,
          menu: document.querySelector('.context')?.innerText,
        })),
      )
      await win.screenshot({ path: path.join(tmp, 'gesture-failure.png') })
    }
    throw error
  } finally {
    if (app) await app.close()
    if (path.dirname(path.resolve(temp)) === tmp && path.basename(temp).startsWith('gestures-')) {
      await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 })
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
