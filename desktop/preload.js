'use strict';
// The page gets only these few functions from the app: its version and the updates (check, progress, install).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nomoDesktop', {
  version: () => ipcRenderer.invoke('app:version'),
  check: () => ipcRenderer.invoke('upd:check'),
  install: () => ipcRenderer.invoke('upd:install'),
  onStatus: cb => {
    const f = (_e, s) => cb(s);
    ipcRenderer.on('upd:status', f);
    return () => ipcRenderer.removeListener('upd:status', f);
  }
});
