'use strict'

const pngURL = require('./package-png.cjs')
const { MiB } = require('./package-files.cjs')

const appIds = new Map([
  ['com.apple.mobilesafari', 'safari'],
  ['com.apple.preferences', 'settings'],
  ['org.coolstar.sileostore', 'sileo'],
  ['org.coolstar.sileo', 'sileo'],
  ['xyz.willy.zebra', 'zebra'],
  ['com.apple.calculator', 'calculator'],
  ['com.apple.camera', 'camera'],
  ['com.apple.mobilenotes', 'notes'],
  ['com.apple.weather', 'weather'],
  ['com.apple.music', 'music'],
  ['com.apple.mobileaddressbook', 'contacts'],
  ['com.apple.mobilecal', 'calendar'],
  ['com.apple.mobiletimer', 'clock'],
  ['com.apple.mobilephone', 'phone'],
  ['com.apple.mobilesms', 'messages'],
  ['com.apple.documentsapp', 'files'],
  ['com.apple.mobileslideshow', 'photos'],
  ['com.apple.reminders', 'reminders'],
  ['com.apple.shortcuts', 'shortcuts'],
  ['com.apple.maps', 'maps'],
])
const allowed = new Set(appIds.values())
const maxBytes = 4 * MiB

function themeReader() {
  const icons = {}
  let attempts = 0,
    input = 0,
    output = 0
  return {
    candidate(name, type, size) {
      if (
        (type !== '0' && type !== '\x00') ||
        size < 33 ||
        size > 256 * 1024 ||
        attempts >= 32 ||
        input + size > maxBytes ||
        output >= maxBytes
      )
        return
      const match = /(?:^|\/)IconBundles\/([a-z\d.-]+?)(?:-large|@[123]x|~iphone){0,3}\.png$/i.exec(name)
      const key = match && appIds.get(match[1].toLowerCase())
      if (!key || icons[key]) return
      attempts++
      input += size
      return key
    },
    add(key, bytes) {
      if (!allowed.has(key)) return
      try {
        const url = pngURL(bytes, 512)
        if (url && output + url.length <= maxBytes) {
          icons[key] = url
          output += url.length
        }
      } catch {
        /* Invalid or unsupported images leave the original icon in place. */
      }
    },
    result() {
      return output ? { themeIcons: icons } : {}
    },
  }
}

// Stored manifests are JSON files. Recheck their keys and URI type when
// reopening a library so they cannot introduce unrecognized icon slots or URLs.
function validTheme(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  let total = 0
  const keys = Object.keys(value)
  return (
    keys.length > 0 &&
    keys.length <= allowed.size &&
    keys.every((key) => {
      const src = value[key]
      return (
        allowed.has(key) &&
        typeof src === 'string' &&
        (total += src.length) <= maxBytes &&
        /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(src)
      )
    })
  )
}

module.exports = { themeReader, validTheme }
