#!/usr/bin/env node
/*
 * 还原无法直接以纯文本提交的二进制素材：
 *   - web/icons/icon-*.png
 *   - Android 启动图标 mipmap-* 目录下的 ic_launcher.png
 *   - Gradle Wrapper gradle-wrapper.jar
 * 数据源：scripts/assets-base64.json（Base64）。已存在的文件默认不覆盖。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'scripts', 'assets-base64.json');

export function restoreAssets({ overwrite = false } = {}) {
  if (!fs.existsSync(DATA)) return 0;
  const manifest = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  let count = 0;
  for (const [rel, b64] of Object.entries(manifest.files)) {
    const dest = path.join(ROOT, rel);
    if (!overwrite && fs.existsSync(dest)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, Buffer.from(b64, 'base64'));
    count++;
  }
  return count;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const count = restoreAssets({ overwrite: process.argv.includes('--force') });
  console.log('已还原二进制素材：' + count + ' 个');
}
