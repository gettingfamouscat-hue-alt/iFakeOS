'use strict'

const MiB = 1024 * 1024
const MAX_FILES = 100000
const MAX_EXPANDED = 4096 * MiB

// Index names only. Archive paths and link targets are never used as OS paths.
function fileIndex() {
  const seen = new Set()
  const files = []
  let length = 0,
    fileCount = 0
  return {
    add(raw, directory) {
      const name = raw.replace(/^(?:\.\/)+/, '').replace(/\/$/, '')
      if (directory && (!name || name === '.') && !raw.startsWith('/')) return ''
      if (
        name.length > 2048 ||
        /[\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name) ||
        name.split('/').some((part) => !part || part === '..' || part === '.')
      ) {
        throw new Error('The archive contains an unsafe file name.')
      }
      if (seen.has(name)) throw new Error('Duplicate file name in the package.')
      if (seen.size >= MAX_FILES || (length += name.length) > 12 * MiB) {
        throw new Error('The archive has too many entries.')
      }
      seen.add(name)
      if (!directory) {
        fileCount++
        if (files.length < 1000) files.push(name)
      }
      return name
    },
    result() {
      return { files, fileCount }
    },
  }
}

function label(value, max = 180) {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
        .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ')
        .trim()
        .slice(0, max)
    : ''
}

module.exports = { fileIndex, label, MAX_FILES, MAX_EXPANDED, MiB }
