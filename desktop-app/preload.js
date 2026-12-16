'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  beginSave: (name, mime) => ipcRenderer.invoke('mixcipher:begin-save', { name, mime }),
  writeChunk: (token, base64) => ipcRenderer.invoke('mixcipher:write-chunk', { token, base64 }),
  finishSave: (token) => ipcRenderer.invoke('mixcipher:finish-save', { token }),
  abortSave: (token) => ipcRenderer.invoke('mixcipher:abort-save', { token })
});