'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

let mainWindow = null;
const pendingSaves = new Map();

function sanitizeFileName(name) {
  let s = String(name == null ? '' : name).replace(/\\/g, '/');
  s = s.split('/').pop() || '';
  s = s.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').trim().replace(/[. ]+$/g, '');
  if (!s) s = 'file';
  if (s.length > 120) {
    const dot = s.lastIndexOf('.');
    if (dot > 0 && s.length - dot <= 12) s = s.slice(0, 120 - (s.length - dot)) + s.slice(dot);
    else s = s.slice(0, 120);
  }
  return s || 'file';
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 960,
    minWidth: 390,
    minHeight: 640,
    show: false,
    backgroundColor: '#070d19',
    autoHideMenuBar: true,
    title: 'MixCipher 秘方锁',
    icon: path.join(__dirname, 'src', 'icons', 'icon-512.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });

  Menu.setApplicationMenu(null);
  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // 禁止打开新窗口或跳转到外部地址
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function abortSave(token) {
  const task = pendingSaves.get(token);
  if (!task) return;
  pendingSaves.delete(token);
  try { fs.closeSync(task.fd); } catch (_) { /* ignore */ }
  try { fs.unlinkSync(task.tempPath); } catch (_) { /* ignore */ }
}

ipcMain.handle('mixcipher:begin-save', async (_event, payload) => {
  try {
    const name = sanitizeFileName(payload && payload.name);
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '保存文件',
      defaultPath: path.join(app.getPath('downloads'), name),
      buttonLabel: '保存'
    });
    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true };
    }
    const finalPath = path.resolve(result.filePath);
    const token = crypto.randomUUID();
    const tempPath = path.join(path.dirname(finalPath), '.' + path.basename(finalPath) + '.mixcipher-part-' + token.slice(0, 8));
    const fd = fs.openSync(tempPath, 'wx');
    pendingSaves.set(token, { fd, tempPath, finalPath, bytes: 0 });
    return { ok: true, token, path: finalPath };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : '无法创建保存文件' };
  }
});

ipcMain.handle('mixcipher:write-chunk', async (_event, payload) => {
  try {
    const token = payload && payload.token;
    const task = pendingSaves.get(token);
    if (!task) return false;
    const b64 = payload && payload.base64;
    if (typeof b64 !== 'string' || b64.length > 4 * 1024 * 1024) return false;
    const buf = Buffer.from(b64, 'base64');
    let written = 0;
    while (written < buf.length) {
      written += fs.writeSync(task.fd, buf, written, buf.length - written);
    }
    task.bytes += buf.length;
    return true;
  } catch (_) {
    return false;
  }
});

ipcMain.handle('mixcipher:finish-save', async (_event, payload) => {
  const token = payload && payload.token;
  const task = pendingSaves.get(token);
  if (!task) return { ok: false, error: '保存会话不存在' };
  pendingSaves.delete(token);
  try {
    fs.closeSync(task.fd);
  } catch (err) {
    try { fs.unlinkSync(task.tempPath); } catch (_) { /* ignore */ }
    return { ok: false, error: err && err.message ? err.message : '写入失败' };
  }
  try {
    try {
      fs.renameSync(task.tempPath, task.finalPath);
    } catch (_) {
      fs.copyFileSync(task.tempPath, task.finalPath);
      fs.unlinkSync(task.tempPath);
    }
    return { ok: true, path: task.finalPath };
  } catch (err) {
    try { fs.unlinkSync(task.tempPath); } catch (_) { /* ignore */ }
    return { ok: false, error: err && err.message ? err.message : '保存失败' };
  }
});

ipcMain.handle('mixcipher:abort-save', async (_event, payload) => {
  abortSave(payload && payload.token);
  return true;
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('before-quit', () => {
    for (const token of Array.from(pendingSaves.keys())) abortSave(token);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

// 禁用不需要的能力
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event) => event.preventDefault());
});