'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');

// 渲染进程默认运行在 Chromium 沙箱内；仅开发调试时才允许显式开启 DevTools。
app.enableSandbox();
const ALLOW_DEVTOOLS = !app.isPackaged && process.env.MOYING_ENCRYPTION_DEV === '1';
const INDEX_PATH = path.join(__dirname, 'src', 'index.html');
const INDEX_URL = pathToFileURL(INDEX_PATH).href;

function isTrustedSender(event) {
  try {
    return !!(event && event.senderFrame && event.senderFrame.url === INDEX_URL);
  } catch (_) {
    return false;
  }
}

function configureSession() {
  const ses = session.defaultSession;
  // 发布态只允许载入本地 file:// 资源，阻断任何网络外联与远程注入。
  if (!ALLOW_DEVTOOLS) {
    ses.webRequest.onBeforeRequest((details, callback) => {
      const url = String(details && details.url || '');
      callback({ cancel: !url.startsWith('file://') });
    });
  }
  const allow = (permission) => permission === 'clipboard-sanitized-write';
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(allow(permission)));
  ses.setPermissionCheckHandler((_wc, permission) => allow(permission));
}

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
    backgroundColor: '#06040d',
    autoHideMenuBar: true,
    title: '末影·Encryption',
    icon: path.join(__dirname, 'src', 'icons', 'icon-512.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webviewTag: false,
      devTools: ALLOW_DEVTOOLS,
      webSecurity: true,
      allowRunningInsecureContent: false,
      navigateOnDragDrop: false,
      enableWebSQL: false,
      safeDialogs: true,
      spellcheck: false
    }
  });

  Menu.setApplicationMenu(null);
  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadURL(INDEX_URL);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // 禁止打开新窗口、跳转或重定向到任何其他地址
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== INDEX_URL && !url.startsWith(INDEX_URL + '#')) event.preventDefault();
  });
  mainWindow.webContents.on('will-redirect', (event) => event.preventDefault());

  if (!ALLOW_DEVTOOLS) {
    mainWindow.webContents.on('devtools-opened', () => {
      mainWindow.webContents.closeDevTools();
    });
    // 屏蔽 F12 / Ctrl+Shift+I·J·C / Ctrl+U 查看源码 / Ctrl+S 保存页面等快捷键
    mainWindow.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      const key = String(input.key || '').toLowerCase();
      const mod = input.control || input.meta;
      const block = key === 'f12'
        || (mod && input.shift && ['i', 'j', 'c', 'k'].includes(key))
        || (mod && ['u', 's', 'p'].includes(key))
        || (input.meta && input.alt && ['i', 'j', 'c'].includes(key));
      if (block) event.preventDefault();
    });
  }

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

ipcMain.handle('moying-encryption:begin-save', async (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, error: '拒绝访问：来源未授权' };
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
    const tempPath = path.join(path.dirname(finalPath), '.' + path.basename(finalPath) + '.moying-encryption-part-' + token.slice(0, 8));
    const fd = fs.openSync(tempPath, 'wx');
    pendingSaves.set(token, { fd, tempPath, finalPath, bytes: 0 });
    return { ok: true, token, path: finalPath };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : '无法创建保存文件' };
  }
});

ipcMain.handle('moying-encryption:write-chunk', async (event, payload) => {
  if (!isTrustedSender(event)) return false;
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

ipcMain.handle('moying-encryption:finish-save', async (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, error: '拒绝访问：来源未授权' };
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

ipcMain.handle('moying-encryption:abort-save', async (event, payload) => {
  if (!isTrustedSender(event)) return false;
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
    configureSession();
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
  contents.on('will-prevent-unload', (event) => event.preventDefault());
});