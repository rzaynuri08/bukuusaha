'use strict'
const { contextBridge, ipcRenderer } = require('electron')

const invoke = async (channel, ...args) => {
  const result = await ipcRenderer.invoke('buku:' + channel, ...args)
  return result
}
contextBridge.exposeInMainWorld('buku', {
  read: (key, filters) => invoke('read', key, filters),
  editing: value => invoke('editing', value),
  submit: command => invoke('submit', command),
  print: data => invoke('print', data),
  export: data => invoke('export', data),
  previewImport: () => invoke('previewImport'),
  attach: input => invoke('attach', input),
  openAttachment: id => invoke('openAttachment', id),
  backup: input => invoke('backup', input),
  preferences: input => invoke('preferences', input),
  destination: () => invoke('destination'),
  previewRestore: () => invoke('previewRestore'),
  restore: token => invoke('restore', token),
  cancelRestore: () => invoke('cancelRestore'),
  onBackup: callback => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('buku:backup-status', listener)
    return () => ipcRenderer.removeListener('buku:backup-status', listener)
  }
})
