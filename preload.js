'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kizuna', {
  pickFile: (opts) => ipcRenderer.invoke('pick-file', opts),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  scanFolder: (dir) => ipcRenderer.invoke('scan-folder', dir),
  launch: (o) => ipcRenderer.invoke('launch', o),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  getBan: () => ipcRenderer.invoke('ban-get'),
  setBan: (b) => ipcRenderer.invoke('ban-set', b),
  setIcon: (png) => ipcRenderer.invoke('set-icon', png),
  fullscreen: (on) => ipcRenderer.invoke('fullscreen', on),
  revealPath: (p) => ipcRenderer.invoke('reveal-path', p),
  sysInfo: () => ipcRenderer.invoke('sys-info'),
  emu: {
    saves: (id, exe) => ipcRenderer.invoke('emu-saves', id, exe),
    status: () => ipcRenderer.invoke('emu-status'),
    install: (id) => ipcRenderer.invoke('emu-install', id),
    remove: (id) => ipcRenderer.invoke('emu-remove', id),
    open: (id, sub) => ipcRenderer.invoke('emu-open', id, sub),
    run: (id) => ipcRenderer.invoke('emu-run', id),
    firmware: () => ipcRenderer.invoke('emu-firmware'),
    firmwareAuto: () => ipcRenderer.invoke('emu-firmware-auto'),
    onProgress: (cb) => { ipcRenderer.removeAllListeners('emu-progress'); ipcRenderer.on('emu-progress', (e, p) => cb(p)); }
  },
  covers: {
    get: (list) => ipcRenderer.invoke('covers-get', list),
    onCover: (cb) => { ipcRenderer.removeAllListeners('cover'); ipcRenderer.on('cover', (e, c) => cb(c)); }
  },
  voice: {
    model: (lang) => ipcRenderer.invoke('voice-model', lang),
    onProgress: (cb) => { ipcRenderer.removeAllListeners('voice-progress'); ipcRenderer.on('voice-progress', (e, p) => cb(p)); }
  },
  onGameExit: (cb) => { ipcRenderer.removeAllListeners('game-exit'); ipcRenderer.on('game-exit', (e, c) => cb(c)); },
  update: {
    status: () => ipcRenderer.invoke('update-status'),
    check: () => ipcRenderer.invoke('update-check'),
    install: () => ipcRenderer.invoke('update-install'),
    onState: (cb) => { ipcRenderer.removeAllListeners('update-state'); ipcRenderer.on('update-state', (e, s) => cb(s)); }
  },
  ai: {
    status: () => ipcRenderer.invoke('ai-status'),
    setKey: (k) => ipcRenderer.invoke('ai-key-set', k),
    clearKey: () => ipcRenderer.invoke('ai-key-clear'),
    reset: () => ipcRenderer.invoke('ai-reset'),
    stop: () => ipcRenderer.invoke('ai-stop'),
    chat: (payload) => ipcRenderer.invoke('ai-chat', payload),
    translate: (payload) => ipcRenderer.invoke('ai-translate', payload),
    onDelta: (cb) => { ipcRenderer.removeAllListeners('ai-delta'); ipcRenderer.on('ai-delta', (e, t) => cb(t)); },
    onAction: (cb) => { ipcRenderer.removeAllListeners('ai-action'); ipcRenderer.on('ai-action', (e, a) => cb(a)); }
  },
  llm: {
    status: () => ipcRenderer.invoke('llm-status'),
    install: (model) => ipcRenderer.invoke('llm-install', model),
    remove: () => ipcRenderer.invoke('llm-remove'),
    chat: (payload) => ipcRenderer.invoke('llm-chat', payload),
    stop: () => ipcRenderer.invoke('llm-stop'),
    onProgress: (cb) => { ipcRenderer.removeAllListeners('llm-progress'); ipcRenderer.on('llm-progress', (e, p) => cb(p)); }
  }
});
