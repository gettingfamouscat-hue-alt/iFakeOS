import { createMachine } from './Machine.mjs'

// This worker receives a validated guest executable and numeric touch events.
// There is no Electron preload, DOM, guest JS, filesystem or network API here.
let machine
const defaults = new Map()
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'start') {
      if (machine) throw Error('Already running.')
      for (const [key, value] of data.defaults || []) defaults.set(key, value)
      machine = await createMachine({ ...data.program, defaults })
    }
    const scene = data.type === 'start' ? machine.start() : machine.tap(data.id)
    if (!scene.nodes.length) throw Error('This app didn’t present a supported UIKit window.')
    self.postMessage({ scene, defaults: [...defaults] })
  } catch (error) {
    const message =
      error instanceof Error && !(error instanceof WebAssembly.RuntimeError) && !(error instanceof TypeError)
        ? error.message.slice(0, 150)
        : 'The app used an unsupported iOS feature or CPU instruction.'
    self.postMessage({ message })
    self.close()
  }
}
