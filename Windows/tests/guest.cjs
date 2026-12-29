'use strict'

const assert = require('node:assert/strict')

// Change only the simulated state through the same screen available to the user.
async function setGuestTweaks(page, enabled = true) {
  const home = page.locator('.springboard:not([inert]) .homeGrid:not([inert])')
  await home.locator('[data-app="settings"]').click()
  const control = page
    .locator('.foreground .settingsApp')
    .getByRole('switch', { name: 'Tweaks', exact: true })
  assert.equal(await control.getAttribute('aria-checked'), String(!enabled))
  await control.click()
  assert.equal(await control.getAttribute('aria-checked'), String(enabled))
  await page.locator('.indicator').click()
  await home.locator('[data-app="settings"]').waitFor()
  await page.locator('.task.leaving').waitFor({ state: 'hidden' })
  for (const id of ['sileo', 'zebra']) {
    await home.locator('[data-app="' + id + '"]').waitFor({ state: enabled ? 'visible' : 'detached' })
  }
}

module.exports = { setGuestTweaks }
