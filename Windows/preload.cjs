const { contextBridge, ipcRenderer: ipc, webUtils } = require('electron')
const request =
  (channel) =>
  (...args) =>
    ipc.invoke(channel, ...args)
contextBridge.exposeInMainWorld('device', {
  inspect: (file) => ipc.invoke('inspect', webUtils.getPathForFile(file)),
  bundle: request('bundle'),
  legacy: request('legacy'),
  arm64Image: request('arm64-image'),
  tweakMode: request('tweak-mode'),
  liftGuest: request('guest-lift'),
  searchPackages: request('catalog-search'),
  refreshPackages: request('catalog-refresh'),
  reviewPackage: request('catalog-review'),
  download: request('download'),
  install: request('install'),
  list: request('list'),
  remove: request('remove'),
  window: request('window'),
  web: request('web'),
  online: request('online'),
  data: request('data'),
  subscribe: (callback) => {
    const listener = (_, event) => callback(event)
    ipc.on('device-event', listener)
    return () => ipc.removeListener('device-event', listener)
  },
})
