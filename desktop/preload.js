'use strict';
// The page gets only these few functions from the app: its version, the updates (check, progress, install, or
// install a setup file the administrator picks),
// the Windows voices for reading aloud, and the Greek speech recognition for searching by voice.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nomoDesktop', {
  // the edition that runs without being installed
  portable: process.argv.includes('--nomo-portable'),
  version: () => ipcRenderer.invoke('app:version'),
  check: () => ipcRenderer.invoke('upd:check'),
  // how often the app looks for a new version by itself: 'day' | 'week' | 'month' | 'manual'
  policy: every => ipcRenderer.invoke('upd:policy', every),
  install: () => ipcRenderer.invoke('upd:install'),
  pickUpdate: () => ipcRenderer.invoke('upd:pick'),
  installUpdateFile: () => ipcRenderer.invoke('upd:file'),
  onStatus: cb => {
    const f = (_e, s) => cb(s);
    ipcRenderer.on('upd:status', f);
    return () => ipcRenderer.removeListener('upd:status', f);
  },
  tts: {
    voices: () => ipcRenderer.invoke('tts:voices'),
    speak: text => ipcRenderer.invoke('tts:speak', String(text)),
    settings: () => ipcRenderer.invoke('tts:settings')
  },
  asr: {
    state: () => ipcRenderer.invoke('asr:state'),
    download: () => ipcRenderer.invoke('asr:download'),
    cancel: () => ipcRenderer.invoke('asr:cancel'),
    transcribe: pcm => ipcRenderer.invoke('asr:transcribe', pcm instanceof Float32Array ? pcm : new Float32Array(pcm)),
    onProgress: cb => {
      const f = (_e, p) => cb(p);
      ipcRenderer.on('asr:progress', f);
      return () => ipcRenderer.removeListener('asr:progress', f);
    }
  }
});
