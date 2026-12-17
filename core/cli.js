#!/usr/bin/env node
'use strict';

/*
 * 末影·Encryption（moying-encryption）命令行工具（源码版附带的调试/批量入口）
 * 用法：
 *   node core/cli.js encrypt <输入文件> [输出.mxc]                     # 无密码：即开即解
 *   MOYING_ENCRYPTION_PASSWORD='你的密码' node core/cli.js encrypt <输入文件>   # 密码保护
 *   node core/cli.js decrypt <文件.mxc> [输出目录]                      # 自动识别，无密码直接解开
 *   MOYING_ENCRYPTION_PASSWORD='你的密码' node core/cli.js decrypt <文件.mxc>   # 解密密码密文
 *   node core/cli.js inspect <文件.mxc>
 *   node core/cli.js keygen [长度]
 */

const fs = require('node:fs');
const path = require('node:path');
const mc = require('./moying-encryption.js');

function fail(message, code = 1) {
  console.error('错误：' + message);
  process.exit(code);
}

async function main() {
  const [cmd, input, output] = process.argv.slice(2);
  if (!cmd || cmd === 'help' || cmd === '--help') {
    console.log('用法：');
    console.log('  node core/cli.js encrypt <输入文件> [输出.mxc]                      # 无密码：即开即解');
    console.log("  MOYING_ENCRYPTION_PASSWORD='密码' node core/cli.js encrypt <输入文件> [输出.mxc]  # 密码保护");
    console.log('  node core/cli.js decrypt <文件.mxc> [输出目录]                      # 自动识别，无密码直接解开');
    console.log("  MOYING_ENCRYPTION_PASSWORD='密码' node core/cli.js decrypt <文件.mxc> [输出目录]");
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
  const password = process.env.MOYING_ENCRYPTION_PASSWORD || '';

  if (cmd === 'encrypt') {
    const keyless = !password;
    const data = fs.readFileSync(inPath);
    const result = await mc.encryptFile(data, path.basename(inPath), keyless ? null : password, {
      decoy: true,
      mode: keyless ? 'keyless' : 'password'
    });
    const outPath = path.resolve(output || path.basename(inPath) + '.mxc');
    fs.writeFileSync(outPath, result.bytes);
    console.log('已加密：' + outPath);
    console.log('保护方式：' + (keyless ? '无密码（即开即解）' : '密码保护（PBKDF2 600,000 次）'));
    console.log('配方：' + result.recipe.join(' → ') + ' → AES-256-GCM');
    console.log('诱饵线索：' + result.meta.decoyCount + ' 条');
  } else {
    const container = fs.readFileSync(inPath);
    const info = mc.inspectContainer(container);
    const needPw = info.mode === 'password';
    if (needPw && !password) fail('这是密码保护的密文，请通过环境变量 MOYING_ENCRYPTION_PASSWORD 提供口令');
    const result = await mc.decryptFile(container, needPw ? password : undefined);
    const outDir = path.resolve(output || '.');
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, result.fileName);
    fs.writeFileSync(outPath, result.bytes);
    console.log('已解密：' + outPath);
    console.log('保护方式：' + (result.mode === 'keyless' ? '无密码（直接解锁）' : '密码保护（口令已验证）'));
    console.log('配方：' + result.recipe.join(' → ') + ' → AES-256-GCM');
  }
}

main().catch((err) => fail(err && err.message ? err.message : String(err)));