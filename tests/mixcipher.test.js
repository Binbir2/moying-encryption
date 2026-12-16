'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mc = require('../core/mixcipher.js');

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
    assert.ok(enc.recipe.length >= 2 && enc.recipe.length <= 4);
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
      (err) => err instanceof mc.MixCipherError && (err.code === 'DECRYPT_FAILED' || err.code === 'PASSWORD_TOO_SHORT')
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
      assert.ok(err instanceof mc.MixCipherError);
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
  assert.equal(info.format, 'MixCipher');
  assert.equal(info.version, 1);
  assert.equal(info.kdf, 'PBKDF2-SHA256');
  assert.equal(info.cipher, 'AES-256-GCM');
  assert.equal(info.iterations, mc.KDF_ITERATIONS);
  assert.equal(info.recipeHints.length, 3);
  assert.equal(enc.meta.decoyCount, 3);
  const seen = new Set([enc.recipe.join('>')]);
  for (const hint of info.recipeHints) {
    assert.match(hint.id, /^MF-[0-9A-F]{6}$/);
    assert.ok(hint.layers.length >= 2 && hint.layers.length <= 4);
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

test('核心：全部五种可逆层单独往返正确', async () => {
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
  for (let i = 0; i < 300; i++) {
    const seed = bytesOf(32, 500 + i);
    const layers = mc.__test.deriveRecipeFromSeed(seed);
    counts.add(layers.length);
    assert.equal(new Set(layers).size, layers.length);
    assert.ok(layers.length >= 2 && layers.length <= 4);
    for (const l of layers) assert.ok(mc.LAYER_TYPES.includes(l));
  }
  assert.deepEqual(Array.from(counts).sort(), [2, 3, 4]);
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