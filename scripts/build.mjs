#!/usr/bin/env node
/*
 * 将 web/ 下的共享界面素材同步到各端，并生成：
 *   mobile-app/www/                  PWA 版（供 Android WebView 与静态托管）
 *   mobile-app/MixCipher-网页版.html  单文件网页版（可直接发布/打开）
 *   desktop-app/src/                 Electron 渲染端
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { restoreAssets } from './restore-assets.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(ROOT, 'web');
const CORE = path.join(ROOT, 'core', 'mixcipher.js');

async function ensureDir(dir) {
  await fsp.mkdir(dir, { recursive: true });
}

async function copyFile(src, dest) {
  await ensureDir(path.dirname(dest));
  await fsp.copyFile(src, dest);
}

async function copyDir(src, dest) {
  await ensureDir(dest);
  for (const entry of await fsp.readdir(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) await copyDir(s, d);
    else await copyFile(s, d);
  }
}

async function buildWebBase() {
  await copyFile(CORE, path.join(WEB, 'mixcipher.js'));
}

async function buildPwa() {
  const www = path.join(ROOT, 'mobile-app', 'www');
  await fsp.rm(www, { recursive: true, force: true });
  await ensureDir(www);
  await copyDir(WEB, www);
  await copyDir(path.join(WEB, 'icons'), path.join(www, 'icons'));

  let html = await fsp.readFile(path.join(www, 'index.html'), 'utf8');
  html = html.replace(
    '<link rel="stylesheet" href="styles.css">',
    '<link rel="manifest" href="manifest.webmanifest">\n  <link rel="apple-touch-icon" href="icons/icon-192.png">\n  <link rel="stylesheet" href="styles.css">'
  );
  html = html.replace(
    '<meta charset="utf-8">',
    '<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'; style-src \'self\'; img-src \'self\' data:; connect-src \'self\'; object-src \'none\'; base-uri \'none\'">'
  );
  await fsp.writeFile(path.join(www, 'index.html'), html, 'utf8');

  const manifest = {
    name: 'MixCipher 秘方锁',
    short_name: '秘方锁',
    description: '口令决定配方、配方决定密文的本地文件加密工具',
    lang: 'zh-CN',
    start_url: './index.html',
    scope: './',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#070d19',
    theme_color: '#070d19',
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  };
  await fsp.writeFile(path.join(www, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2), 'utf8');

  const sw = `/* MixCipher PWA Service Worker：只缓存本应用静态资源，不接触用户文件 */
const CACHE = 'mixcipher-v1';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './mixcipher.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request).then((res) => {
    if (res && res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((cache) => cache.put(event.request, copy));
    }
    return res;
  }).catch(() => caches.match('./index.html'))));
});
`;
  await fsp.writeFile(path.join(www, 'sw.js'), sw, 'utf8');

  // Android WebView assets
  const androidAssets = path.join(ROOT, 'mobile-app', 'android', 'app', 'src', 'main', 'assets', 'www');
  await fsp.rm(androidAssets, { recursive: true, force: true });
  await copyDir(www, androidAssets);
}

async function buildSingleHtml() {
  const css = await fsp.readFile(path.join(WEB, 'styles.css'), 'utf8');
  const core = await fsp.readFile(path.join(WEB, 'mixcipher.js'), 'utf8');
  const app = await fsp.readFile(path.join(WEB, 'app.js'), 'utf8');
  const iconSvg = await fsp.readFile(path.join(WEB, 'icons', 'icon.svg'), 'utf8');
  let html = await fsp.readFile(path.join(WEB, 'index.html'), 'utf8');
  const iconHref = 'data:image/svg+xml;base64,' + Buffer.from(iconSvg, 'utf8').toString('base64');
  html = html.replace('<link rel="icon" href="icons/icon.svg" type="image/svg+xml">', `<link rel="icon" href="${iconHref}" type="image/svg+xml">`);
  html = html.replace('<link rel="stylesheet" href="styles.css">', '<style>\n' + css + '\n</style>');
  html = html.replace(
    '<script src="mixcipher.js"></script>\n  <script src="app.js"></script>',
    '<script>\n' + core + '\n</script>\n  <script>\n' + app + '\n</script>'
  );
  const out = path.join(ROOT, 'mobile-app', 'MixCipher-网页版.html');
  await fsp.writeFile(out, html, 'utf8');
  return out;
}

async function buildDesktop() {
  const src = path.join(ROOT, 'desktop-app', 'src');
  await fsp.rm(src, { recursive: true, force: true });
  await ensureDir(src);
  await copyDir(WEB, src);
  await copyDir(path.join(WEB, 'icons'), path.join(src, 'icons'));
  let html = await fsp.readFile(path.join(src, 'index.html'), 'utf8');
  html = html.replace(
    '<meta charset="utf-8">',
    '<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'; style-src \'self\'; img-src \'self\' data:; connect-src \'none\'; object-src \'none\'; base-uri \'none\'">'
  );
  await fsp.writeFile(path.join(src, 'index.html'), html, 'utf8');
}

async function buildPlugins() {
  const sharedDir = path.join(ROOT, 'plugins', 'shared');
  const htmlTemplate = await fsp.readFile(path.join(sharedDir, 'popup.html'), 'utf8');
  for (const mode of ['encrypt', 'decrypt']) {
    const dir = path.join(ROOT, 'plugins', mode + '-extension');
    await ensureDir(dir);
    await ensureDir(path.join(dir, 'icons'));
    await copyFile(CORE, path.join(dir, 'mixcipher.js'));
    await copyFile(path.join(sharedDir, 'popup.css'), path.join(dir, 'popup.css'));
    await copyFile(path.join(sharedDir, 'popup.js'), path.join(dir, 'popup.js'));
    await fsp.writeFile(path.join(dir, 'popup.html'), htmlTemplate.replace('__MODE__', mode), 'utf8');
    for (const size of [16, 32, 48, 128]) {
      await copyFile(path.join(WEB, 'icons', `icon-${size}.png`), path.join(dir, 'icons', `icon-${size}.png`));
    }
    const encrypting = mode === 'encrypt';
    const manifest = {
      manifest_version: 3,
      name: encrypting ? 'MixCipher 秘方锁 · 加密' : 'MixCipher 秘方锁 · 解密',
      short_name: encrypting ? 'MixCipher 加密' : 'MixCipher 解密',
      version: '1.0.0',
      description: encrypting
        ? '为本地文件生成 MixCipher（.mxc）加密文件：口令决定配方，文件不上传。'
        : '解密 MixCipher（.mxc）加密文件：输入同一口令，还原原文件与配方。',
      action: {
        default_title: encrypting ? 'MixCipher 加密' : 'MixCipher 解密',
        default_popup: 'popup.html',
        default_icon: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' }
      },
      icons: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' }
    };
    await fsp.writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  }
}

restoreAssets();
await buildWebBase();
await buildPwa();
const single = await buildSingleHtml();
await buildDesktop();
await buildPlugins();
console.log('同步完成：PWA / Android assets / Electron src / 浏览器插件');
console.log('单文件网页版：' + single + ' (' + fs.statSync(single).size + ' bytes)');