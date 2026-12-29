'use strict'
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { createHash, randomUUID } = require('node:crypto')
const { pipeline } = require('node:stream/promises')
const yauzl = require('yauzl')
const inspectIPA = require('./package-ipa.cjs')
const { isOrdinaryEntry } = require('./web-entry.cjs')

const asset = 'touchHLE_v0.3.0_Windows_x86_x64.zip'
const url = 'https://github.com/touchHLE/touchHLE/releases/download/v0.3.0/' + asset
const bytes = 17626038
const digest = 'a8663197dcd13d8fa4dcac3ff7d105b8cf54f0161e38d5d64b2b8ebd0df5a3d7'
const valid = (data) => data.length === bytes && createHash('sha256').update(data).digest('hex') === digest
class UserError extends Error {}

async function getRuntime(cache, online, signal) {
  const file = path.join(cache, asset)
  if ((await fsp.stat(file).catch(() => null))?.size === bytes) {
    const data = await fsp.readFile(file)
    if (valid(data)) return data
  }
  if (!online()) throw new UserError('Connect to the internet to download touchHLE once.')
  const temporary = path.join(cache, randomUUID() + '.part')
  try {
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]),
    })
    if (!response.ok || !response.url.startsWith('https://')) throw Error()
    const chunks = []
    let size = 0
    for await (const chunk of response.body) {
      size += chunk.byteLength
      if (size > bytes) throw Error()
      chunks.push(chunk)
    }
    const data = Buffer.concat(chunks)
    if (!valid(data)) throw new UserError('The touchHLE download failed verification. Try again.')
    await fsp.writeFile(temporary, data, { flag: 'wx' })
    await fsp.rename(temporary, file)
    return data
  } catch (err) {
    if (err instanceof UserError) throw err
    throw new UserError('Couldn’t download touchHLE from GitHub. Check your connection and try again.')
  } finally {
    await fsp.unlink(temporary).catch(() => {})
  }
}

// Only extract bytes matching the official release digest. Guest files stay in the IPA.
async function extract(buffer, dir, signal) {
  const zip = await yauzl.fromBufferPromise(buffer, { strictFileNames: true })
  try {
    for await (const entry of zip.eachEntry()) {
      signal.throwIfAborted()
      const target = path.resolve(dir, entry.fileName)
      if (!target.startsWith(dir + path.sep) || !isOrdinaryEntry(entry) || entry.fileName.includes(':'))
        throw Error()
      const folder = entry.fileName.endsWith('/')
      await fsp.mkdir(folder ? target : path.dirname(target), {
        recursive: true,
      })
      if (!folder)
        await pipeline(
          await zip.openReadStreamPromise(entry),
          fs.createWriteStream(target, { flags: 'wx' }),
          { signal },
        )
    }
  } finally {
    zip.close()
  }
}

function createLegacyRuntime({ base, store, online, win, screen, framePath }) {
  const cache = path.resolve(base, 'Emulators')
  let current,
    pending = Promise.resolve()
  const status = (sha) => ({
    cached: fs.statSync(path.join(cache, asset), { throwIfNoEntry: false })?.size === bytes,
    ...(current?.sha === sha ? { phase: current.phase, message: current.message } : { phase: 'idle' }),
  })
  function stop() {
    const run = current
    current = undefined
    if (!run) return pending
    run.controller.abort()
    if (run.frame?.stdin.writable) run.frame.stdin.end('close\n')
    if (run.player) {
      const timer = setTimeout(() => {
        run.player?.kill()
        run.frame?.kill()
      }, 1500)
      timer.unref()
      run.player.once('close', () => clearTimeout(timer))
    }
    return pending
  }
  function place(run, rect) {
    if (
      !run?.frame?.stdin.writable ||
      win.isDestroyed() ||
      !Array.isArray(rect) ||
      rect.length !== 4 ||
      !rect.every(Number.isFinite)
    )
      return
    const zoom = win.webContents.getZoomFactor()
    const dpi = screen.getDisplayMatching(win.getBounds()).scaleFactor
    const [w, h] = win.getContentSize()
    const [x, y, width, height] = rect.map((v) => v * zoom)
    if (x < 0 || y < 0 || width < 50 || height < 50 || x + width > w + 1 || y + height > h + 1) return
    run.frame.stdin.write('place ' + rect.map((v) => Math.round(v * zoom * dpi)).join(' ') + '\n')
  }
  async function launch(run) {
    const {
      sha,
      controller: { signal },
    } = run
    signal.throwIfAborted()
    const item = (await store.list()).find((p) => p.sha256 === sha && p.type === 'ipa')
    if (item?.native?.status !== 'legacy')
      throw new UserError('This package does not contain a supported early iPhone executable.')
    run.id = item.id
    await fsp.mkdir(cache, { recursive: true })
    signal.throwIfAborted()
    const dir = await fsp.mkdtemp(path.join(cache, 'run-'))
    try {
      const input = path.join(dir, 'input.ipa')
      await fsp.copyFile(path.join(base, 'Packages', sha + '.archive'), input, fs.constants.COPYFILE_EXCL)
      const hash = createHash('sha256')
      await pipeline(fs.createReadStream(input), hash, { signal })
      if (hash.digest('hex') !== sha)
        throw new UserError('The installed file changed. Reinstall the original IPA.')
      const checked = await inspectIPA(input)
      if (checked.native?.status !== 'legacy' || checked.id !== item.id)
        throw new UserError('Couldn’t verify this iPhone app.')
      signal.throwIfAborted()
      await extract(await getRuntime(cache, online, signal), dir, signal)
      const save = path.join(cache, 'Saves', sha)
      await fsp.mkdir(save, { recursive: true })
      await fsp.symlink(save, path.join(dir, 'touchHLE_sandbox'), 'junction')
      signal.throwIfAborted()
      const player = (run.player = spawn(path.join(dir, 'touchHLE.exe'), ['input.ipa', '--no-error-popup'], {
        cwd: dir,
        windowsHide: true,
        stdio: 'ignore',
      }))
      const exited = new Promise((resolve) => {
        player.once('error', () => resolve(-1))
        player.once('close', resolve)
      })
      if (player.pid) {
        const handle = win.getNativeWindowHandle().readBigUInt64LE().toString()
        const frame = (run.frame = spawn(framePath, [String(process.pid), handle, String(player.pid)], {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'ignore'],
        }))
        // The console is hidden, so a failed attachment could otherwise leave
        // the user with an invisible process and a misleading Running status.
        const unavailable = () => {
          if (!signal.aborted && run.player && player.exitCode === null) {
            run.frameFailed = true
            player.kill()
          }
        }
        const placementTimeout = setTimeout(unavailable, 18000)
        player.once('close', () => clearTimeout(placementTimeout))
        frame.once('error', unavailable)
        frame.once('exit', () => {
          if (run.phase === 'preparing') unavailable()
          else setTimeout(unavailable, 300).unref()
        })
        frame.stdin.on('error', () => {})
        let output = ''
        frame.stdout.on('data', (chunk) => {
          output += chunk.toString()
          if (output.includes('placed ')) {
            clearTimeout(placementTimeout)
            run.phase = 'running'
          } else if (output.includes('fallback')) unavailable()
          output = output.slice(-12)
        })
        place(run, run.rect)
      }
      const code = await exited
      run.player = null
      if (run.frame?.stdin.writable) run.frame.stdin.end()
      if (run.frameFailed && !signal.aborted)
        throw new UserError(
          'Couldn’t display the app. Check that the iFakeOS folder is complete and try again.',
        )
      if (!signal.aborted && (code !== 0 || run.phase === 'preparing')) {
        throw new UserError(
          'touchHLE couldn’t run this app. Some older apps use features it doesn’t support.',
        )
      }
      run.phase = 'idle'
    } finally {
      // Unlink the save junction before deleting only our own temporary runtime.
      if (path.dirname(dir) === cache && /^run-[a-zA-Z0-9]{6}$/.test(path.basename(dir))) {
        await fsp.unlink(path.join(dir, 'touchHLE_sandbox')).catch(() => {})
        await fsp
          .rm(dir, {
            recursive: true,
            force: true,
            maxRetries: 5,
            retryDelay: 150,
          })
          .catch(() => {})
      }
    }
  }
  function request(action, sha, rect) {
    if (typeof sha !== 'string' || !/^[a-f0-9]{64}$/.test(sha)) throw Error('Invalid app identifier.')
    if (action === 'start') {
      if (current?.sha === sha && !['failed', 'idle'].includes(current.phase)) return status(sha)
      stop()
      const run = (current = {
        sha,
        controller: new AbortController(),
        phase: 'preparing',
        rect,
      })
      pending = pending
        .then(() => launch(run))
        .catch((err) => {
          run.phase = 'failed'
          run.message =
            err instanceof UserError
              ? err.message
              : 'Couldn’t start the emulator. Check available disk space and try again.'
        })
    } else if (current?.sha === sha) {
      if (action === 'stop') stop()
      if (action === 'place') {
        current.rect = rect
        place(current, rect)
      }
    }
    return status(sha)
  }
  return {
    request,
    stop,
    remove: async (id) => {
      if (current && (!current.id || current.id === id)) await stop()
      return store.remove(id)
    },
  }
}
module.exports = { createLegacyRuntime }
