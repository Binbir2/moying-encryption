#!/usr/bin/env node
/*
 * 末影·Encryption（moying-encryption）v2 · 多端发布构建
 * ------------------------------------------------------------------
 * 源文件保持可读（core/、web/app.js 等）；进入发布产物的脚本统一经过：
 *   1. javascript-obfuscator：标识符重命名、字符串数组 RC4 加密、
 *      控制流平坦化、自防御与调试保护；
 *   2. 严格 CSP：禁止内联/外来脚本、禁止 eval 与外部连接；
 *   3. 可用的场景下为外部脚本注入 SRI（sha384）完整性校验；
 *   4. 单文件网页版使用脚本/样式哈希白名单 CSP。
 *
 * 产物：
 *   web/moying-encryption.js        开发用混淆核心
 *   dist/web/                       可直接部署的受保护网页版
 *   mobile-app/www/                 PWA 版（Android assets 同源复制）
 *   mobile-app/moying-encryption-web.html  受保护单文件网页版
 *   desktop-app/src/                Electron 渲染端
 *   plugins/{encrypt,decrypt}-extension/
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import JavaScriptObfuscator from 'javascript-obfuscator';
import { restoreAssets } from './restore-assets.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(ROOT, 'web');
const CORE = path.join(ROOT, 'core', 'moying-encryption.js');
const CORE_FILE = 'moying-encryption.js';
const VERSION = '2.0.0';

const BASE_OBFUSCATION = {
  compact: true,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.4,
  deadCodeInjection: false,
  debugProtection: true,
  debugProtectionInterval: 0,
  disableConsoleOutput: false,
  identifierNamesGenerator: 'hexadecimal',
  log: false,
  numbersToExpressions: true,
  renameGlobals: false,
  selfDefending: true,
  simplify: true,
  splitStrings: true,
  splitStringsChunkLength: 8,
  stringArray: true,
  stringArrayCallsTransform: true,
  stringArrayCallsTransformThreshold: 0.5,
  stringArrayEncoding: ['rc4'],
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 2,
  stringArrayWrappersChainedCalls: true,
  stringArrayWrappersParametersMaxCount: 4,
  stringArrayWrappersType: 'function',
  stringArrayThreshold: 0.9,
  transformObjectKeys: false,
  unicodeEscapeSequence: false,
  target: 'browser'
};

const CORE_OPTIONS = { ...BASE_OBFUSCATION, seed: 20261217, controlFlowFlatteningThreshold: 0.35 };
const APP_OPTIONS = { ...BASE_OBFUSCATION, seed: 20261218 };
const POPUP_OPTIONS = { ...BASE_OBFUSCATION, seed: 20261219, controlFlowFlatteningThreshold: 0.35 };

function obfuscate(source, options, label) {
  const result = JavaScriptObfuscator.obfuscate(source, { ...options, sourceMap: false }).getObfuscatedCode();
  // 防止混淆结果被误改后仍进入产物
  new Function(result);
  const banner = `/*! moying-encryption v${VERSION} · protected build (${label}) */\n`;
  return banner + result;
}

function sha384(buf) {
  return 'sha384-' + crypto.createHash('sha384').update(buf).digest('base64');
}

function sha256(buf) {
  return 'sha256-' + crypto.createHash('sha256').update(buf).digest('base64');
}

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

const scripts = {
  coreSource: await fsp.readFile(CORE, 'utf8'),
  appSource: await fsp.readFile(path.join(WEB, 'app.js'), 'utf8'),
  popupSource: await fsp.readFile(path.join(ROOT, 'plugins', 'shared', 'popup.js'), 'utf8')
};

const protectedCode = {
  core: obfuscate(scripts.coreSource, CORE_OPTIONS, 'core'),
  app: obfuscate(scripts.appSource, APP_OPTIONS, 'ui'),
  popup: obfuscate(scripts.popupSource, POPUP_OPTIONS, 'extension')
};

const CSP_EXTERNAL = (connect) =>
  `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src ${connect}; font-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'`;

function withCsp(html, content) {
  return html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="${content}">`);
}

function withSri(html, coreCode, appCode) {
  const expected = '<script src="moying-encryption.js"></script>\n  <script src="app.js"></script>';
  if (!html.includes(expected)) throw new Error('index.html 脚本标签结构未知，无法注入 SRI');
  return html.replace(
    expected,
    `<script src="moying-encryption.js" integrity="${sha384(coreCode)}"></script>\n  <script src="app.js" integrity="${sha384(appCode)}"></script>`
  );
}

/** 生成一份受保护的静态网站目录（web/ 只读源，app.js 用混淆产物替换） */
async function writeProtectedWebDir(dest) {
  await fsp.rm(dest, { recursive: true, force: true });
  await ensureDir(dest);
  for (const name of ['index.html', 'styles.css']) {
    await copyFile(path.join(WEB, name), path.join(dest, name));
  }
  await copyDir(path.join(WEB, 'icons'), path.join(dest, 'icons'));
  await fsp.writeFile(path.join(dest, CORE_FILE), protectedCode.core, 'utf8');
  await fsp.writeFile(path.join(dest, 'app.js'), protectedCode.app, 'utf8');
  let html = await fsp.readFile(path.join(dest, 'index.html'), 'utf8');
  html = withCsp(html, CSP_EXTERNAL("'self'"));
  html = withSri(html, protectedCode.core, protectedCode.app);
  await fsp.writeFile(path.join(dest, 'index.html'), html, 'utf8');
}

async function buildWebBase() {
  await fsp.writeFile(path.join(WEB, CORE_FILE), protectedCode.core, 'utf8');
}

async function buildDistWeb() {
  await writeProtectedWebDir(path.join(ROOT, 'dist', 'web'));
}

async function buildPwa() {
  const www = path.join(ROOT, 'mobile-app', 'www');
  await fsp.rm(www, { recursive: true, force: true });
  await ensureDir(www);
  for (const name of ['styles.css']) await copyFile(path.join(WEB, name), path.join(www, name));
  await copyDir(path.join(WEB, 'icons'), path.join(www, 'icons'));
  await fsp.writeFile(path.join(www, CORE_FILE), protectedCode.core, 'utf8');
  await fsp.writeFile(path.join(www, 'app.js'), protectedCode.app, 'utf8');

  let html = await fsp.readFile(path.join(WEB, 'index.html'), 'utf8');
  html = html.replace(
    '<link rel="stylesheet" href="styles.css">',
    '<link rel="manifest" href="manifest.webmanifest">\n  <link rel="apple-touch-icon" href="icons/icon-192.png">\n  <link rel="stylesheet" href="styles.css">'
  );
  html = withCsp(html, CSP_EXTERNAL("'self'"));
  html = withSri(html, protectedCode.core, protectedCode.app);
  await fsp.writeFile(path.join(www, 'index.html'), html, 'utf8');

  const manifest = {
    name: '末影·Encryption',
    short_name: '末影·Encryption',
    description: '末影·Encryption：支持无密码即开即解与密码保护双模式的本地文件加密工具',
    lang: 'zh-CN',
    start_url: './index.html',
    scope: './',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#080316',
    theme_color: '#080316',
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  };
  await fsp.writeFile(path.join(www, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2), 'utf8');

  const sw = `/* 末影·Encryption PWA Service Worker：只缓存本应用静态资源，不接触用户文件 */
const CACHE = 'moying-encryption-v2';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './moying-encryption.js',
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

  // Android WebView assets（file:// 场景，不注入 SRI，避免 CORS 差异）
  const androidAssets = path.join(ROOT, 'mobile-app', 'android', 'app', 'src', 'main', 'assets', 'www');
  await fsp.rm(androidAssets, { recursive: true, force: true });
  await copyDir(www, androidAssets);
  const androidIndex = path.join(androidAssets, 'index.html');
  const stripped = (await fsp.readFile(androidIndex, 'utf8')).replace(/ integrity="[^"]*"/g, '');
  await fsp.writeFile(androidIndex, stripped, 'utf8');
}

async function buildSingleHtml() {
  const css = await fsp.readFile(path.join(WEB, 'styles.css'), 'utf8');
  const core = protectedCode.core;
  const app = protectedCode.app;
  const iconSvg = await fsp.readFile(path.join(WEB, 'icons', 'icon.svg'), 'utf8');
  let html = await fsp.readFile(path.join(WEB, 'index.html'), 'utf8');
  const iconHref = 'data:image/svg+xml;base64,' + Buffer.from(iconSvg, 'utf8').toString('base64');
  html = html.replace('<link rel="icon" href="icons/icon.svg" type="image/svg+xml">', () => `<link rel="icon" href="${iconHref}" type="image/svg+xml">`);
  const inlineCss = '\n' + css + '\n';
  const coreBlock = '\n' + core + '\n';
  const appBlock = '\n' + app + '\n';
  // 用函数式 replacer，避免混淆代码里的 $& / $` 等被 String.replace 当作替换模式
  html = html.replace('<link rel="stylesheet" href="styles.css">', () => '<style>' + inlineCss + '</style>');
  const expected = '<script src="moying-encryption.js"></script>\n  <script src="app.js"></script>';
  if (!html.includes(expected)) throw new Error('index.html 脚本标签结构未知，无法生成单文件');
  html = html.replace(expected, () => '<script>' + coreBlock + '</script>\n  <script>' + appBlock + '</script>');
  const csp = [
    "default-src 'none'",
    `script-src '${sha256(coreBlock)}' '${sha256(appBlock)}'`,
    `style-src '${sha256(inlineCss)}'`,
    'img-src data:',
    "connect-src 'none'",
    "font-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'"
  ].join('; ');
  html = withCsp(html, csp);
  const out = path.join(ROOT, 'mobile-app', 'moying-encryption-web.html');
  await fsp.writeFile(out, html, 'utf8');
  return out;
}

async function buildDesktop() {
  const src = path.join(ROOT, 'desktop-app', 'src');
  await fsp.rm(src, { recursive: true, force: true });
  await ensureDir(src);
  for (const name of ['styles.css']) await copyFile(path.join(WEB, name), path.join(src, name));
  await copyDir(path.join(WEB, 'icons'), path.join(src, 'icons'));
  await fsp.writeFile(path.join(src, CORE_FILE), protectedCode.core, 'utf8');
  await fsp.writeFile(path.join(src, 'app.js'), protectedCode.app, 'utf8');
  let html = await fsp.readFile(path.join(WEB, 'index.html'), 'utf8');
  html = withCsp(html, CSP_EXTERNAL("'none'"));
  await fsp.writeFile(path.join(src, 'index.html'), html, 'utf8');
}

async function buildPlugins() {
  const sharedDir = path.join(ROOT, 'plugins', 'shared');
  const htmlTemplate = await fsp.readFile(path.join(sharedDir, 'popup.html'), 'utf8');
  for (const mode of ['encrypt', 'decrypt']) {
    const dir = path.join(ROOT, 'plugins', mode + '-extension');
    await ensureDir(dir);
    await ensureDir(path.join(dir, 'icons'));
    await fsp.writeFile(path.join(dir, CORE_FILE), protectedCode.core, 'utf8');
    await fsp.writeFile(path.join(dir, 'popup.js'), protectedCode.popup, 'utf8');
    await copyFile(path.join(sharedDir, 'popup.css'), path.join(dir, 'popup.css'));
    let html = htmlTemplate.replace('__MODE__', mode);
    html = withCsp(html, "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'");
    await fsp.writeFile(path.join(dir, 'popup.html'), html, 'utf8');
    for (const size of [16, 32, 48, 128]) {
      await copyFile(path.join(WEB, 'icons', `icon-${size}.png`), path.join(dir, 'icons', `icon-${size}.png`));
    }
    const encrypting = mode === 'encrypt';
    const manifest = {
      manifest_version: 3,
      name: encrypting ? '末影·Encryption · 加密' : '末影·Encryption · 解密',
      short_name: '末影·Encryption',
      version: VERSION,
      description: encrypting
        ? '为本地文件生成末影·Encryption（.mxc）加密文件：支持无密码即开即解与密码保护，文件不上传。'
        : '解密末影·Encryption（.mxc）加密文件：无密码文件直接还原，有密码文件输入口令还原。',
      action: {
        default_title: encrypting ? '末影·Encryption 加密' : '末影·Encryption 解密',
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
await buildDistWeb();
await buildPwa();
const single = await buildSingleHtml();
await buildDesktop();
await buildPlugins();
console.log('受保护构建完成：dist/web / PWA / Android assets / Electron src / 浏览器插件');
console.log('单文件网页版：' + single + ' (' + fs.statSync(single).size + ' bytes)');
console.log('保护摘要：核心 ' + protectedCode.core.length + ' B · 界面 ' + protectedCode.app.length + ' B · 插件 ' + protectedCode.popup.length + ' B');