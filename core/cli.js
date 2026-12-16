#!/usr/bin/env node
'use strict';

/*
 * MixCipher 命令行工具（源码版附带的调试/批量入口）
 * 用法：
 *   MIXCIPHER_PASSWORD='你的密码' node core/cli.js encrypt <输入文件> [输出.mxc]
 *   MIXCIPHER_PASSWORD='你的密码' node core/cli.js decrypt <文件.mxc> [输出目录]
 *   node core/cli.js inspect <文件.mxc>
 *   node core/cli.js keygen [长度]
 */

const fs = require('node:fs');
const path = require('node:path');
const mc = require('./mixcipher.js');

function fail(message, code = 1) {
  console.error('错误：' + message);
  process.exit(code);
}

async function main() {
  const [cmd, input, output] = process.argv.slice(2);
  if (!cmd || cmd === 'help' || cmd === '--help') {
    console.log('用法：');
    console.log("  MIXCIPHER_PASSWORD='密码' node core/cli.js encrypt <输入文件> [输出.mxc]");
    console.log("  MIXCIPHER_PASSWORD='密码' node core/cli.js decrypt <文件.mxc> [输出目录]");
    console.log('  node core/cli.js inspect <文件.mxc>');
    console.log('  node core/cli.js keygen [长度]');
    return;
  }

  if (cmd === 'keygen') {
    console.log(mc.generatePassword(Number(input) || 20));
    return;
  }

  if (!input) fail('缺少输入文件');
  const inPath = path.resolve(input);

  if (cmd === 'inspect') {
    const info = mc.inspectContainer(fs.readFileSync(inPath));
    console.log(JSON.stringify(info, null, 2));
    return;
  }

  if (cmd !== 'encrypt' && cmd !== 'decrypt') fail('未知命令：' + cmd);
  const password = process.env.MIXCIPHER_PASSWORD || '';
  if (!password) fail('请通过环境变量 MIXCIPHER_PASSWORD 提供密码（不要把密码写在命令历史里）');

  if (cmd === 'encrypt') {
    const data = fs.readFileSync(inPath);
    const result = await mc.encryptFile(data, path.basename(inPath), password, { decoy: true });
    const outPath = path.resolve(output || path.basename(inPath) + '.mxc');
    fs.writeFileSync(outPath, result.bytes);
    console.log('已加密：' + outPath);
    console.log('配方：' + result.recipe.join(' → ') + ' → AES-256-GCM');
    console.log('诱饵线索：' + result.meta.decoyCount + ' 条');
  } else {
    const result = await mc.decryptFile(fs.readFileSync(inPath), password);
    const outDir = path.resolve(output || '.');
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, result.fileName);
    fs.writeFileSync(outPath, result.bytes);
    console.log('已解密：' + outPath);
    console.log('配方：' + result.recipe.join(' → ') + ' → AES-256-GCM');
  }
}

main().catch((err) => fail(err && err.message ? err.message : String(err)));