'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', Object.freeze({
  beginSave: (name, mime) => ipcRenderer.invoke('moying-encryption:begin-save', { name, mime }),
  writeChunk: (token, base64) => ipcRenderer.invoke('moying-encryption:write-chunk', { token, base64 }),
  finishSave: (token) => ipcRenderer.invoke('moying-encryption:finish-save', { token }),
  abortSave: (token) => ipcRenderer.invoke('moying-encryption:abort-save', { token })
}));