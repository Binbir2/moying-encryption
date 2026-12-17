'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mc = require('../core/moying-encryption.js');

const PASSWORD = 'Correct-Horse-9!Battery';

function bytesOf(length, seed = 1) {
  const out = new Uint8Array(length);
  let x = seed >>> 0;
  for (let i = 0; i < length; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    out[i] = x & 0xff;
  }
  return out;
}

function equalBytes(a, b) {
  return a.length === b.length && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
}

test('核心：不同大小与中文文件名完整往返', async () => {
  const cases = [
    { size: 0, name: '空文件.txt' },
    { size: 1, name: 'a.bin' },
    { size: 15, name: '十五字节.dat' },
    { size: 16, name: 'block.dat' },
    { size: 17, name: '中文 文件名 2026.pdf' },
    { size: 4096, name: '../../evil/path/秘密档案.docx' },
    { size: 100000, name: 'big.bin' }
  ];
  for (const { size, name } of cases) {
    const data = bytesOf(size, size + 7);
    const enc = await mc.encryptFile(data, name, PASSWORD);
    assert.ok(enc.bytes instanceof Uint8Array);
    assert.ok(mc.isContainer(enc.bytes));
    assert.equal(enc.fileName.endsWith('.mxc'), true);
    assert.equal(enc.mode, 'password');
    assert.ok(enc.recipe.length >= 3 && enc.recipe.length <= 5);
    assert.equal(new Set(enc.recipe).size, enc.recipe.length);
    for (const layer of enc.recipe) assert.ok(mc.LAYER_TYPES.includes(layer));

    const dec = await mc.decryptFile(enc.bytes, PASSWORD);
    assert.equal(dec.fileName, mc.sanitizeFileName(name));
    assert.equal(dec.fileName.includes('/'), false);
    assert.equal(dec.fileName.includes('..'), false);
    assert.deepEqual(dec.recipe, enc.recipe);
    assert.ok(equalBytes(dec.bytes, data), '明文应完全一致: ' + name);
    assert.equal(dec.meta.decryptedBytes, size);
  }
});

test('核心：错误密码必须失败', async () => {
  const enc = await mc.encryptFile(bytesOf(2000, 3), 'doc.txt', PASSWORD);
  const wrongs = [
    'Wrong-Horse-9!Battery',
    PASSWORD + ' ',
    PASSWORD.toLowerCase(),
    '短密码',
    ''
  ];
  for (const wrong of wrongs) {
    await assert.rejects(
      () => mc.decryptFile(enc.bytes, wrong),
      (err) => err instanceof mc.MoyingEncryptionError && (err.code === 'DECRYPT_FAILED' || err.code === 'PASSWORD_TOO_SHORT' || err.code === 'PASSWORD_REQUIRED')
    );
  }
});

test('核心：密码长度策略', async () => {
  await assert.rejects(() => mc.encryptFile(bytesOf(10), 'a.txt', '1234567'), { code: 'PASSWORD_TOO_SHORT' });
  const chinese = '八个汉字密码够长';
  assert.equal(Array.from(chinese).length, 8);
  const enc = await mc.encryptFile(bytesOf(10), 'a.txt', chinese);
  const dec = await mc.decryptFile(enc.bytes, chinese);
  assert.ok(equalBytes(dec.bytes, bytesOf(10)));
  await assert.rejects(() => mc.encryptFile(bytesOf(10), 'a.txt', 12345678), { code: 'PASSWORD_TOO_SHORT' });
});

test('核心：密文、文件头、魔数被篡改均无法解密', async () => {
  const enc = await mc.encryptFile(bytesOf(4096, 11), 'tamper.dat', PASSWORD);
  const original = enc.bytes;

  const flipAt = (index) => {
    const copy = original.slice();
    copy[index] ^= 0x01;
    return copy;
  };

  const targets = [
    0, // magic
    5, // header length
    12, // header json
    original.length - 1, // tag end
    original.length - 20, // ciphertext tail
    Math.floor(original.length / 2)
  ];
  for (const idx of targets) {
    await assert.rejects(() => mc.decryptFile(flipAt(idx), PASSWORD), (err) => {
      assert.ok(err instanceof mc.MoyingEncryptionError);
      assert.ok(err.code === 'DECRYPT_FAILED' || err.code === 'INVALID_FORMAT');
      return true;
    });
  }

  await assert.rejects(() => mc.decryptFile(original.slice(0, original.length - 1), PASSWORD));
  await assert.rejects(() => mc.decryptFile(original.slice(0, 10), PASSWORD), { code: 'INVALID_FORMAT' });
  await assert.rejects(() => mc.decryptFile(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), PASSWORD), { code: 'INVALID_FORMAT' });
  await assert.rejects(() => mc.decryptFile(new TextEncoder().encode('plain text, not encrypted'), PASSWORD), { code: 'INVALID_FORMAT' });
});

test('核心：同一文件和口令两次加密产生不同密文且都可解', async () => {
  const data = bytesOf(3000, 13);
  const a = await mc.encryptFile(data, 'same.bin', PASSWORD);
  const b = await mc.encryptFile(data, 'same.bin', PASSWORD);
  assert.notDeepEqual(a.bytes, b.bytes);
  assert.notEqual(a.bytes.length, 0);
  const da = await mc.decryptFile(a.bytes, PASSWORD);
  const db = await mc.decryptFile(b.bytes, PASSWORD);
  assert.ok(equalBytes(da.bytes, data));
  assert.ok(equalBytes(db.bytes, data));
});

test('核心：诱饵配方线索结构与隔离', async () => {
  const enc = await mc.encryptFile(bytesOf(200, 17), 'hint.txt', PASSWORD);
  const info = mc.inspectContainer(enc.bytes);
  assert.equal(info.format, 'moying-encryption');
  assert.equal(info.version, 2);
  assert.equal(info.mode, 'password');
  assert.equal(info.kdf, 'PBKDF2-SHA256');
  assert.equal(info.cipher, 'AES-256-GCM');
  assert.equal(info.iterations, mc.KDF_ITERATIONS);
  assert.equal(info.recipeHints.length, 3);
  assert.equal(enc.meta.decoyCount, 3);
  const seen = new Set([enc.recipe.join('>')]);
  for (const hint of info.recipeHints) {
    assert.match(hint.id, /^MF-[0-9A-F]{6}$/);
    assert.ok(hint.layers.length >= 3 && hint.layers.length <= 5);
    assert.equal(new Set(hint.layers).size, hint.layers.length);
    for (const layer of hint.layers) assert.ok(mc.LAYER_TYPES.includes(layer));
    const sig = hint.layers.join('>');
    assert.equal(seen.has(sig), false, '诱饵不能重复或等于真实配方');
    seen.add(sig);
  }

  const noDecoy = await mc.encryptFile(bytesOf(200, 18), 'plain.txt', PASSWORD, { decoy: false });
  assert.equal(noDecoy.meta.decoyCount, 0);
  assert.deepEqual(mc.inspectContainer(noDecoy.bytes).recipeHints, []);
  const dec = await mc.decryptFile(noDecoy.bytes, PASSWORD);
  assert.ok(equalBytes(dec.bytes, bytesOf(200, 18)));
});

test('核心：全部七种可逆层单独往返正确', async () => {
  const key = bytesOf(32, 99);
  const iv = bytesOf(16, 100);
  const data = bytesOf(777, 101);
  for (const type of mc.LAYER_TYPES) {
    const encrypted = await mc.__test.applyLayer(type, data, key, iv, true);
    assert.equal(encrypted instanceof Uint8Array, true);
    if (type !== 'REVERSE') assert.notDeepEqual(encrypted, data, type + ' 应改变数据');
    const decrypted = await mc.__test.applyLayer(type, encrypted, key, iv, false);
    assert.ok(equalBytes(decrypted, data), type + ' 往返失败');
  }
  // 空数据
  for (const type of mc.LAYER_TYPES) {
    if (type === 'AES-CBC' || type === 'AES-CTR') {
      // WebCrypto 的 AES-CBC/CTR 对空输入的处理在部分实现中可能抛错，业务层封装后至少含文件名，不会为空
      continue;
    }
    const encrypted = await mc.__test.applyLayer(type, new Uint8Array(0), key, iv, true);
    const decrypted = await mc.__test.applyLayer(type, encrypted, key, iv, false);
    assert.equal(decrypted.length, 0);
  }
});

test('核心：配方生成覆盖 2/3/4 层且不重复', () => {
  const counts = new Set();
  for (let i = 0; i < 400; i++) {
    const seed = bytesOf(32, 500 + i);
    const layers = mc.__test.deriveRecipeFromSeedV2(seed);
    counts.add(layers.length);
    assert.equal(new Set(layers).size, layers.length);
    assert.ok(layers.length >= 3 && layers.length <= 5);
    for (const l of layers) assert.ok(mc.LAYER_TYPES.includes(l));
  }
  assert.deepEqual(Array.from(counts).sort(), [3, 4, 5]);
  // v1 旧配方生成保持 2~4 层
  const oldCounts = new Set();
  for (let i = 0; i < 200; i++) oldCounts.add(mc.__test.deriveRecipeFromSeed(bytesOf(32, 900 + i)).length);
  assert.deepEqual(Array.from(oldCounts).sort(), [2, 3, 4]);
});

test('核心：文件名清理与大小格式化', () => {
  assert.equal(mc.sanitizeFileName('../../etc/passwd'), 'passwd');
  assert.equal(mc.sanitizeFileName('C:\\Users\\a\\b<c>?.txt'), 'b_c__.txt');
  assert.equal(mc.sanitizeFileName('CON.txt'), '_CON.txt');
  assert.equal(mc.sanitizeFileName('   '), 'file');
  assert.equal(mc.sanitizeFileName(null), 'file');
  assert.equal(mc.formatBytes(0), '0 B');
  assert.equal(mc.formatBytes(1024), '1.0 KB');
  assert.equal(mc.formatBytes(1024 * 1024), '1.00 MB');
});

test('核心：强密码生成器', () => {
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const pw = mc.generatePassword();
    assert.equal(pw.length, 20);
    assert.match(pw, /[A-Z]/);
    assert.match(pw, /[a-z]/);
    assert.match(pw, /[0-9]/);
    assert.match(pw, /[!@#$%^&*\-_=+]/);
    assert.equal(seen.has(pw), false);
    seen.add(pw);
  }
  const short = mc.generatePassword(4);
  assert.equal(short.length, 8);
  assert.equal(mc.passwordStrength('').label, '未输入');
  assert.ok(mc.passwordStrength('abcdefgh').score <= 2);
  assert.ok(mc.passwordStrength('Abcdefgh1234!@#$').score >= 3);
});
test('核心：无密码模式即开即解，且每次生成独立随机密钥', async () => {
  const data = bytesOf(5000, 21);
  const a = await mc.encryptFile(data, '无密码 档案.zip', null);
  const b = await mc.encryptFile(data, '无密码 档案.zip', '');
  const c = await mc.encryptFile(data, '无密码 档案.zip', 'ignored', { mode: 'keyless' });
  for (const enc of [a, b, c]) {
    assert.equal(enc.mode, 'keyless');
    assert.equal(enc.meta.version, 2);
    assert.equal(enc.meta.iterations, 0);
    assert.ok(enc.recipe.length >= 3 && enc.recipe.length <= 5);
    const info = mc.inspectContainer(enc.bytes);
    assert.equal(info.version, 2);
    assert.equal(info.mode, 'keyless');
    assert.equal(info.kdf, 'HKDF-SHA256');
    assert.equal(info.iterations, 0);
    const dec = await mc.decryptFile(enc.bytes);
    assert.equal(dec.mode, 'keyless');
    assert.equal(dec.fileName, mc.sanitizeFileName('无密码 档案.zip'));
    assert.deepEqual(dec.recipe, enc.recipe);
    assert.ok(equalBytes(dec.bytes, data));
  }
  assert.notDeepEqual(a.bytes, b.bytes, '无密码模式每次必须使用不同随机密钥与盐');
  assert.notDeepEqual(b.bytes, c.bytes);
});

test('核心：无密码密文被篡改或损坏时无法解开', async () => {
  const enc = await mc.encryptFile(bytesOf(2048, 22), 'keyless.dat', null);
  for (const idx of [0, 5, 12, 40, Math.floor(enc.bytes.length / 2), enc.bytes.length - 1]) {
    const copy = enc.bytes.slice();
    copy[idx] ^= 0x01;
    await assert.rejects(() => mc.decryptFile(copy), (err) => {
      assert.ok(err instanceof mc.MoyingEncryptionError);
      assert.ok(err.code === 'DECRYPT_FAILED' || err.code === 'INVALID_FORMAT');
      return true;
    });
  }
  await assert.rejects(() => mc.decryptFile(enc.bytes.slice(0, enc.bytes.length - 1)));
  await assert.rejects(() => mc.decryptFile(enc.bytes.slice(0, 10)), { code: 'INVALID_FORMAT' });
});

test('核心：选择密码模式但密码为空/过短必须拒绝', async () => {
  await assert.rejects(() => mc.encryptFile(bytesOf(10), 'a.txt', '', { mode: 'password' }), { code: 'PASSWORD_TOO_SHORT' });
  await assert.rejects(() => mc.encryptFile(bytesOf(10), 'a.txt', null, { mode: 'password' }), { code: 'PASSWORD_TOO_SHORT' });
  const enc = await mc.encryptFile(bytesOf(10), 'a.txt', PASSWORD, { mode: 'password' });
  await assert.rejects(() => mc.decryptFile(enc.bytes), { code: 'PASSWORD_REQUIRED' });
  await assert.rejects(() => mc.decryptFile(enc.bytes, ''), { code: 'PASSWORD_REQUIRED' });
  const dec = await mc.decryptFile(enc.bytes, PASSWORD);
  assert.ok(equalBytes(dec.bytes, bytesOf(10)));
});

test('核心：MX32 密钥分片编码可逆且分片乱序不影响重组', async () => {
  const secret = bytesOf(32, 33);
  const fileId = bytesOf(16, 34);
  const salt = bytesOf(16, 35);
  const shards = await mc.__test.encodeKeyShards(secret, fileId, salt);
  assert.equal(shards.length, 4);
  for (const s of shards) assert.match(s.d, /^[0-9A-HJKMNP-TV-Z]{13}$/);
  const reversed = shards.slice().reverse();
  const restored = await mc.__test.decodeKeyShards(reversed, fileId, salt);
  assert.ok(equalBytes(restored, secret));
  // 任一分片被改写都应失败或得到不同密钥
  const bad = shards.map((s) => ({ ...s }));
  bad[0].d = (bad[0].d[0] === '0' ? '1' : '0') + bad[0].d.slice(1);
  let rejected = false;
  try {
    const wrong = await mc.__test.decodeKeyShards(bad, fileId, salt);
    rejected = !equalBytes(wrong, secret);
  } catch (_) {
    rejected = true;
  }
  assert.equal(rejected, true);
});

test('核心：兼容解密 v1 旧版密文', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'legacy-v1.json'), 'utf8'));
  const cipher = new Uint8Array(Buffer.from(fixture.cipher, 'base64'));
  const expected = new Uint8Array(Buffer.from(fixture.data, 'base64'));
  assert.equal(mc.isContainer(cipher), true);
  const info = mc.inspectContainer(cipher);
  assert.equal(info.version, 1);
  assert.equal(info.mode, 'password');
  assert.equal(info.iterations, 310000);
  const dec = await mc.decryptFile(cipher, fixture.password);
  assert.equal(dec.fileName, mc.sanitizeFileName(fixture.name));
  assert.deepEqual(dec.recipe, fixture.recipe);
  assert.ok(equalBytes(dec.bytes, expected));
  await assert.rejects(() => mc.decryptFile(cipher, 'Wrong-Pass-2026!x'), { code: 'DECRYPT_FAILED' });
});

test('核心：多文件生成标准 ZIP 并可被系统工具校验', async () => {
  const { spawnSync } = require('node:child_process');
  const os = require('node:os');
  const fs = require('node:fs');
  const path = require('node:path');
  const entries = [
    { name: '报告/年度总结.txt', bytes: new TextEncoder().encode('末影·Encryption 压缩包测试 '.repeat(80)) },
    { name: 'images/空文件.bin', bytes: new Uint8Array(0) },
    { name: 'data.bin', bytes: bytesOf(4096, 71) },
    { name: 'data.bin', bytes: bytesOf(1024, 72) }
  ];
  const zip = await mc.createZip(entries);
  assert.equal(mc.isZip(zip), true);
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);
  const tmp = path.join(os.tmpdir(), 'moying-encryption-test-' + process.pid + '.zip');
  fs.writeFileSync(tmp, zip);
  try {
    const res = spawnSync('unzip', ['-t', tmp], { encoding: 'utf8' });
    if (res.error && res.error.code === 'ENOENT') return; // 无 unzip 时跳过外部校验
    assert.equal(res.status, 0, res.stderr || res.stdout);
    const py = spawnSync('python3', ['-c', [
      'import sys, zipfile, hashlib',
      'z = zipfile.ZipFile(sys.argv[1])',
      'assert z.testzip() is None',
      'print("\\n".join(z.namelist()))',
      'assert z.read("报告/年度总结.txt").decode("utf-8").startswith("末影·Encryption 压缩包测试")',
      'assert len(z.read("data.bin")) == 4096',
      'assert len(z.read("data (2).bin")) == 1024',
      'assert z.read("images/空文件.bin") == b""'
    ].join('\n'), tmp], { encoding: 'utf8' });
    if (!(py.error && py.error.code === 'ENOENT')) {
      assert.equal(py.status, 0, py.stderr || py.stdout);
      assert.deepEqual(py.stdout.trim().split(/\r?\n/), ['报告/年度总结.txt', 'images/空文件.bin', 'data.bin', 'data (2).bin']);
    }
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  await assert.rejects(() => mc.createZip([]), { code: 'INVALID_INPUT' });
});

test('核心：压缩包/归档类文件经双模式加密后完整还原', async () => {
  const zip = await mc.createZip([
    { name: 'docs/readme.md', bytes: new TextEncoder().encode('# hello moying-encryption') },
    { name: 'blob.bin', bytes: bytesOf(8192, 81) }
  ]);
  const archives = [
    { name: '资料包.zip', bytes: zip },
    { name: '备份.tar.gz', bytes: bytesOf(3333, 82) },
    { name: '旧档案.rar', bytes: bytesOf(1999, 83) },
    { name: '压缩包.7z', bytes: bytesOf(2999, 84) }
  ];
  for (const item of archives) {
    const keyless = await mc.encryptFile(item.bytes, item.name, null);
    const kd = await mc.decryptFile(keyless.bytes);
    assert.equal(kd.fileName, item.name);
    assert.ok(equalBytes(kd.bytes, item.bytes));

    const pwd = await mc.encryptFile(item.bytes, item.name, PASSWORD);
    const pd = await mc.decryptFile(pwd.bytes, PASSWORD);
    assert.equal(pd.fileName, item.name);
    assert.ok(equalBytes(pd.bytes, item.bytes));
  }
});
