/*
 * 末影·Encryption（moying-encryption）· 核心库 v2
 * ------------------------------------------------------------------
 * 两种使用方式：
 *   1. 密码模式：口令 + 随机盐 --PBKDF2-HMAC-SHA256(600,000)--> 根密钥
 *      根密钥 --HKDF-SHA256--> 随机配方(3~5 层可逆变换序列)
 *                            + 每层独立密钥 / IV
 *                            + AES-256-GCM 主密钥
 *   2. 无密码模式：每个文件生成独立 256 位随机主密钥，
 *      主密钥经自定义 MX32 分片编码后存入文件头；解密时自动重组，
 *      无需输入密码，即开即解。
 *
 * 安全边界（务必阅读 README / SECURITY）：
 *   - 真正的机密性与完整性由 AES-256-GCM + PBKDF2（密码模式）提供；
 *   - 配方层（AES-CBC / AES-CTR / XORSTREAM / BITROT / REVERSE /
 *     NIBBLESWAP / CHAINXOR）由密钥派生，用于实现随机组合与提高批量
 *     分析成本，不替代标准密码学；
 *   - 无密码模式的主密钥必须随文件保存才能实现“直接解开”，因此它只
 *     提供防随手查看级别的保护，不能防御专门逆向或拿到文件的人；
 *   - recipeHints 是可选诱饵线索，不参与加解密，不能当作安全边界。
 *
 * 运行环境：现代浏览器 / Android WebView / Electron / Node.js 18+（WebCrypto）。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MoyingEncryptionCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const webcrypto = (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle)
    ? globalThis.crypto
    : (typeof require === 'function' ? require('crypto').webcrypto : null);

  if (!webcrypto || !webcrypto.subtle || typeof webcrypto.subtle.encrypt !== 'function') {
    throw new Error('当前环境不支持 WebCrypto，无法运行 末影·Encryption');
  }
  const subtle = webcrypto.subtle;

  const VERSION = 2;
  const LEGACY_VERSION = 1;
  const MAGIC_V2 = new Uint8Array([0x4d, 0x58, 0x43, 0x32]); // "MXC2"
  const MAGIC_V1 = new Uint8Array([0x4d, 0x58, 0x43, 0x31]); // "MXC1"
  const ENC = new TextEncoder();
  const KDF_NAME = 'PBKDF2-SHA256';
  const KEYLESS_KDF_NAME = 'HKDF-SHA256';
  const CIPHER_NAME = 'AES-256-GCM';
  const KDF_ITERATIONS = 600000;
  const MIN_ITERATIONS = 100000;
  const MAX_ITERATIONS = 2000000;
  const MIN_PASSWORD_LENGTH = 8;
  const MAX_PASSWORD_LENGTH = 1024;
  const MAX_HEADER_BYTES = 65536;
  const MAX_FILE_BYTES = 128 * 1024 * 1024;
  const MAX_LAYERS = 5;
  const V1_MAX_LAYERS = 4;
  const V1_LAYER_TYPES = Object.freeze(['AES-CBC', 'AES-CTR', 'XORSTREAM', 'BITROT', 'REVERSE']);
  const LAYER_TYPES = Object.freeze([
    'AES-CBC', 'AES-CTR', 'XORSTREAM', 'BITROT', 'REVERSE', 'NIBBLESWAP', 'CHAINXOR'
  ]);
  const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+';
  const PASSWORD_GROUPS = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%^&*-_=+'];
  const SHARD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const SHARD_COUNT = 4;
  const SHARD_BYTES = 8;

  class MoyingEncryptionError extends Error {
    constructor(code, message) {
      super(message);
      this.name = 'MoyingEncryptionError';
      this.code = code;
    }
  }

  /* ----------------------------- 基础工具 ----------------------------- */

  function asU8(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    throw new MoyingEncryptionError('INVALID_INPUT', '输入数据类型不正确');
  }

  function concatBytes(a, b) {
    const out = new Uint8Array(a.length + b.length);
    out.set(a, 0);
    out.set(b, a.length);
    return out;
  }

  function concatMany(chunks) {
    let total = 0;
    for (const c of chunks) total += c.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }

  function toB64(u8) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < u8.length; i += chunk) {
      binary += String.fromCharCode.apply(null, u8.subarray(i, Math.min(i + chunk, u8.length)));
    }
    return btoa(binary);
  }

  function fromB64(text) {
    if (typeof text !== 'string' || text.length > 4096) {
      throw new MoyingEncryptionError('INVALID_FORMAT', '文件头字段格式不正确');
    }
    let binary;
    try {
      binary = atob(text);
    } catch (_) {
      throw new MoyingEncryptionError('INVALID_FORMAT', '文件头字段格式不正确');
    }
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }

  function randomBytes(length) {
    const out = new Uint8Array(length);
    webcrypto.getRandomValues(out);
    return out;
  }

  function randomIndex(max) {
    if (!Number.isInteger(max) || max <= 0 || max > 256) throw new Error('randomIndex: bad range');
    const limit = 256 - (256 % max);
    const buf = new Uint8Array(1);
    for (;;) {
      webcrypto.getRandomValues(buf);
      if (buf[0] < limit) return buf[0] % max;
    }
  }

  function writeU32BE(u8, offset, value) {
    u8[offset] = (value >>> 24) & 0xff;
    u8[offset + 1] = (value >>> 16) & 0xff;
    u8[offset + 2] = (value >>> 8) & 0xff;
    u8[offset + 3] = value & 0xff;
  }

  function readU32BE(u8, offset) {
    return ((u8[offset] * 0x1000000) + ((u8[offset + 1] << 16) | (u8[offset + 2] << 8) | u8[offset + 3])) >>> 0;
  }

  function readU32LE(u8, offset) {
    return (u8[offset] | (u8[offset + 1] << 8) | (u8[offset + 2] << 16) | (u8[offset + 3] << 24)) >>> 0;
  }

  function writeU16LE(view, offset, value) {
    view.setUint16(offset, value & 0xffff, true);
  }

  function writeU32LE(view, offset, value) {
    view.setUint32(offset, value >>> 0, true);
  }

  function validatePassword(password) {
    if (typeof password !== 'string') {
      throw new MoyingEncryptionError('PASSWORD_TOO_SHORT', '请输入密码');
    }
    const len = Array.from(password).length;
    if (len < MIN_PASSWORD_LENGTH) {
      throw new MoyingEncryptionError('PASSWORD_TOO_SHORT', '密码至少需要 ' + MIN_PASSWORD_LENGTH + ' 位');
    }
    if (len > MAX_PASSWORD_LENGTH) {
      throw new MoyingEncryptionError('INVALID_INPUT', '密码过长');
    }
  }

  function sanitizeFileName(name) {
    let s = String(name == null ? '' : name).replace(/\\/g, '/');
    s = s.split('/').pop() || '';
    s = s.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').trim().replace(/[. ]+$/g, '');
    if (!s) s = 'file';
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(s)) s = '_' + s;
    let chars = Array.from(s);
    while (chars.length > 1 && ENC.encode(chars.join('')).length > 900) chars.pop();
    s = chars.join('').trim();
    return s || 'file';
  }

  /* ----------------------------- 密钥派生 ----------------------------- */

  async function deriveRootKey(password, salt, iterations) {
    const baseKey = await subtle.importKey('raw', ENC.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      baseKey,
      256
    );
    return subtle.importKey('raw', new Uint8Array(bits), 'HKDF', false, ['deriveBits']);
  }

  async function importKeylessRootKey(secret) {
    return subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  }

  async function hkdfBits(rootKey, salt, info, bits) {
    const out = await subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt, info: ENC.encode(info) },
      rootKey,
      bits
    );
    return new Uint8Array(out);
  }

  async function deriveKeyMaterial(rootKey, salt, version) {
    const maxLayers = version === 1 ? V1_MAX_LAYERS : MAX_LAYERS;
    // 历史密钥派生命名空间保持不变，确保既有 v1/v2 密文可以继续解密。
    const ns = 'MixCipher/v' + version + '/';
    const recipeSeed = await hkdfBits(rootKey, salt, ns + 'recipe', 256);
    // maxLayers 层密钥（32 字节/层）+ maxLayers 个 IV/计数器（16 字节/层）
    const material = await hkdfBits(rootKey, salt, ns + 'material', (maxLayers * 32 + maxLayers * 16) * 8);
    const aeadKey = await hkdfBits(rootKey, salt, ns + 'aead', 256);
    return { recipeSeed, material, aeadKey };
  }

  /* ----------------------------- 配方生成 ----------------------------- */

  function deriveRecipeFromSeed(seed) {
    const bytes = asU8(seed);
    if (bytes.length < 6) throw new Error('recipe seed too short');
    const count = 2 + (bytes[0] % 3); // v1：2 / 3 / 4 层，等概率
    const pool = V1_LAYER_TYPES.slice();
    const layers = [];
    let cursor = 1;
    for (let i = 0; i < count; i++) {
      const idx = bytes[cursor++] % pool.length;
      layers.push(pool.splice(idx, 1)[0]);
    }
    return layers;
  }

  function deriveRecipeFromSeedV2(seed) {
    const bytes = asU8(seed);
    if (bytes.length < 8) throw new Error('recipe seed too short');
    const count = 3 + (bytes[0] % 3); // v2：3 / 4 / 5 层，等概率
    const pool = LAYER_TYPES.slice();
    const layers = [];
    let cursor = 1;
    for (let i = 0; i < count; i++) {
      const idx = bytes[cursor++] % pool.length;
      layers.push(pool.splice(idx, 1)[0]);
    }
    return layers;
  }

  function makeRecipeHints(actualLayers, count) {
    const want = Math.max(0, Math.min(6, count == null ? 3 : count));
    const hints = [];
    if (want === 0) return hints;
    const seen = new Set([actualLayers.join('>')]);
    let guard = 0;
    while (hints.length < want && guard++ < 160) {
      const layers = deriveRecipeFromSeed(randomBytes(32));
      const sig = layers.join('>');
      if (seen.has(sig)) continue;
      seen.add(sig);
      const idBytes = randomBytes(3);
      const id = 'MF-' + Array.from(idBytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
      hints.push({ id, layers });
    }
    return hints;
  }

  function makeRecipeHintsV2(actualLayers, count) {
    const want = Math.max(0, Math.min(6, count == null ? 3 : count));
    const hints = [];
    if (want === 0) return hints;
    const seen = new Set([actualLayers.join('>')]);
    let guard = 0;
    while (hints.length < want && guard++ < 200) {
      const layers = deriveRecipeFromSeedV2(randomBytes(32));
      const sig = layers.join('>');
      if (seen.has(sig)) continue;
      seen.add(sig);
      const idBytes = randomBytes(3);
      const id = 'MF-' + Array.from(idBytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
      hints.push({ id, layers });
    }
    return hints;
  }

  /* ----------------------------- 可逆变换层 ----------------------------- */

  async function applyLayer(type, data, keyBytes, ivBytes, encrypt) {
    switch (type) {
      case 'AES-CBC': {
        const key = await subtle.importKey('raw', keyBytes, { name: 'AES-CBC' }, false, [encrypt ? 'encrypt' : 'decrypt']);
        const res = await subtle[encrypt ? 'encrypt' : 'decrypt']({ name: 'AES-CBC', iv: ivBytes }, key, data);
        return new Uint8Array(res);
      }
      case 'AES-CTR': {
        const key = await subtle.importKey('raw', keyBytes, { name: 'AES-CTR' }, false, [encrypt ? 'encrypt' : 'decrypt']);
        const res = await subtle[encrypt ? 'encrypt' : 'decrypt'](
          { name: 'AES-CTR', counter: ivBytes, length: 64 },
          key,
          data
        );
        return new Uint8Array(res);
      }
      case 'XORSTREAM':
        return xorStream(data, keyBytes);
      case 'BITROT':
        return bitRot(data, (keyBytes[0] % 7) + 1, encrypt);
      case 'REVERSE':
        return reverseBytes(data);
      case 'NIBBLESWAP':
        return nibbleSwap(data, keyBytes, encrypt);
      case 'CHAINXOR':
        return chainXor(data, keyBytes, encrypt);
      default:
        throw new MoyingEncryptionError('INVALID_FORMAT', '未知的配方层');
    }
  }

  function xorStream(data, key) {
    const out = new Uint8Array(data.length);
    let s0 = readU32LE(key, 0);
    let s1 = readU32LE(key, 4);
    let s2 = readU32LE(key, 8);
    let s3 = readU32LE(key, 12);
    if ((s0 | s1 | s2 | s3) === 0) s0 = 0x9e3779b9;
    let i = 0;
    while (i < data.length) {
      const t = (s1 << 9) >>> 0;
      s2 = (s2 ^ s0) >>> 0;
      s3 = (s3 ^ s1) >>> 0;
      s1 = (s1 ^ s2) >>> 0;
      s0 = (s0 ^ s3) >>> 0;
      s2 = (s2 ^ t) >>> 0;
      s3 = (((s3 << 11) | (s3 >>> 21)) >>> 0);
      const x = (s0 + s3) >>> 0;
      out[i] = data[i] ^ (x & 0xff);
      i++;
      if (i < data.length) { out[i] = data[i] ^ ((x >>> 8) & 0xff); i++; }
      if (i < data.length) { out[i] = data[i] ^ ((x >>> 16) & 0xff); i++; }
      if (i < data.length) { out[i] = data[i] ^ ((x >>> 24) & 0xff); i++; }
    }
    return out;
  }

  function bitRot(data, shift, encrypt) {
    const out = new Uint8Array(data.length);
    const s = shift & 7;
    if (s === 0) { out.set(data); return out; }
    if (encrypt) {
      for (let i = 0; i < data.length; i++) out[i] = ((data[i] << s) | (data[i] >>> (8 - s))) & 0xff;
    } else {
      for (let i = 0; i < data.length; i++) out[i] = ((data[i] >>> s) | (data[i] << (8 - s))) & 0xff;
    }
    return out;
  }

  function reverseBytes(data) {
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) out[i] = data[data.length - 1 - i];
    return out;
  }

  function nibbleSwap(data, key, encrypt) {
    const out = new Uint8Array(data.length);
    const klen = key.length;
    if (encrypt) {
      for (let i = 0; i < data.length; i++) {
        const v = data[i] ^ key[i % klen];
        out[i] = ((v & 0x0f) << 4) | (v >>> 4);
      }
    } else {
      for (let i = 0; i < data.length; i++) {
        const s = ((data[i] & 0x0f) << 4) | (data[i] >>> 4);
        out[i] = s ^ key[i % klen];
      }
    }
    return out;
  }

  function chainXor(data, key, encrypt) {
    const out = new Uint8Array(data.length);
    const klen = key.length;
    let prev = key[0] ^ 0x5a;
    if (encrypt) {
      for (let i = 0; i < data.length; i++) {
        const c = data[i] ^ prev ^ key[i % klen];
        out[i] = c;
        prev = c;
      }
    } else {
      for (let i = 0; i < data.length; i++) {
        const c = data[i];
        out[i] = c ^ prev ^ key[i % klen];
        prev = c;
      }
    }
    return out;
  }

  /* ----------------------------- 自定义 MX32 密钥分片编码 ----------------------------- */

  function toMx32(bytes, shift) {
    const s = shift & 31;
    let out = '';
    let acc = 0;
    let accBits = 0;
    for (let i = 0; i < bytes.length; i++) {
      acc = (acc << 8) | bytes[i];
      accBits += 8;
      while (accBits >= 5) {
        accBits -= 5;
        const idx = (acc >>> accBits) & 31;
        out += SHARD_ALPHABET[(idx + s) & 31];
      }
      acc &= (1 << accBits) - 1;
    }
    if (accBits > 0) {
      const idx = (acc << (5 - accBits)) & 31;
      out += SHARD_ALPHABET[(idx + s) & 31];
    }
    return out;
  }

  function fromMx32(text, shift) {
    if (typeof text !== 'string' || text.length !== 13) {
      throw new MoyingEncryptionError('INVALID_FORMAT', '密钥分片格式异常');
    }
    const s = shift & 31;
    const out = [];
    let acc = 0;
    let accBits = 0;
    for (let i = 0; i < text.length; i++) {
      const pos = SHARD_ALPHABET.indexOf(text[i]);
      if (pos < 0) throw new MoyingEncryptionError('INVALID_FORMAT', '密钥分片格式异常');
      const idx = (pos - s) & 31;
      acc = (acc << 5) | idx;
      accBits += 5;
      while (accBits >= 8) {
        accBits -= 8;
        out.push((acc >>> accBits) & 0xff);
        acc &= (1 << accBits) - 1;
      }
    }
    if (out.length !== SHARD_BYTES) throw new MoyingEncryptionError('INVALID_FORMAT', '密钥分片长度异常');
    return new Uint8Array(out);
  }

  async function buildKeyMask(fileId, salt) {
    // keyguard 域名属于 v2 密文格式的一部分，保持原值以兼容既有文件。
    const input = concatMany([ENC.encode('MixCipher/v2/keyguard|'), fileId, salt]);
    const digest = await subtle.digest('SHA-256', input);
    return new Uint8Array(digest);
  }

  async function encodeKeyShards(secret, fileId, salt) {
    const mask = await buildKeyMask(fileId, salt);
    const mixed = new Uint8Array(32);
    for (let i = 0; i < 32; i++) mixed[i] = secret[i] ^ mask[i];
    const shards = [];
    for (let i = 0; i < SHARD_COUNT; i++) {
      const raw = mixed.slice(i * SHARD_BYTES, (i + 1) * SHARD_BYTES);
      for (let j = 0; j < SHARD_BYTES; j++) {
        raw[j] ^= fileId[(j + i * 3) % 16];
      }
      const shift = (fileId[i] + mask[i]) & 31;
      shards.push({ i, d: toMx32(raw, shift) });
    }
    // 分片顺序按 fileId 混淆，重组时依据 i 字段定位
    const rot = fileId[15] % SHARD_COUNT;
    const ordered = [];
    for (let k = 0; k < SHARD_COUNT; k++) ordered.push(shards[(k + rot) % SHARD_COUNT]);
    return ordered;
  }

  async function decodeKeyShards(shards, fileId, salt) {
    const mask = await buildKeyMask(fileId, salt);
    const parts = new Array(SHARD_COUNT);
    for (const shard of shards) {
      if (!shard || !Number.isInteger(shard.i) || shard.i < 0 || shard.i >= SHARD_COUNT || parts[shard.i]) {
        throw new MoyingEncryptionError('DECRYPT_FAILED', '密钥分片不完整');
      }
      const i = shard.i;
      const shift = (fileId[i] + mask[i]) & 31;
      const raw = fromMx32(shard.d, shift);
      for (let j = 0; j < SHARD_BYTES; j++) {
        raw[j] ^= fileId[(j + i * 3) % 16];
      }
      parts[i] = raw;
    }
    const mixed = concatMany(parts);
    const secret = new Uint8Array(32);
    for (let i = 0; i < 32; i++) secret[i] = mixed[i] ^ mask[i];
    return secret;
  }

  /* ----------------------------- 明文封装 ----------------------------- */

  function encodePayload(nameBytes, fileBytes) {
    const out = new Uint8Array(2 + nameBytes.length + fileBytes.length);
    out[0] = (nameBytes.length >>> 8) & 0xff;
    out[1] = nameBytes.length & 0xff;
    out.set(nameBytes, 2);
    out.set(fileBytes, 2 + nameBytes.length);
    return out;
  }

  function decodePayload(data) {
    if (data.length < 3) throw new MoyingEncryptionError('DECRYPT_FAILED', '数据格式异常');
    const nameLen = (data[0] << 8) | data[1];
    if (nameLen < 1 || nameLen > 1024 || data.length < 2 + nameLen) {
      throw new MoyingEncryptionError('DECRYPT_FAILED', '数据格式异常');
    }
    let name;
    try {
      name = new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(2, 2 + nameLen));
    } catch (_) {
      throw new MoyingEncryptionError('DECRYPT_FAILED', '数据格式异常');
    }
    const fileName = sanitizeFileName(name);
    return { fileName, bytes: data.slice(2 + nameLen) };
  }

  /* ----------------------------- 文件头 ----------------------------- */

  function buildHeaderV2(mode, salt, nonce, fileId, shards, recipeHints) {
    const header = {
      v: VERSION,
      mode,
      cipher: CIPHER_NAME,
      salt: toB64(salt),
      nonce: toB64(nonce),
      fileId: toB64(fileId)
    };
    if (mode === 'password') {
      header.kdf = KDF_NAME;
      header.iter = KDF_ITERATIONS;
    } else {
      header.kdf = KEYLESS_KDF_NAME;
      header.keyShards = shards;
    }
    if (recipeHints && recipeHints.length) header.recipeHints = recipeHints;
    return header;
  }

  function validateHint(hint, version) {
    if (!hint || typeof hint !== 'object') return false;
    if (typeof hint.id !== 'string' || hint.id.length < 1 || hint.id.length > 32) return false;
    if (!Array.isArray(hint.layers)) return false;
    const minLayers = version === 1 ? 2 : 3;
    const maxLayers = version === 1 ? V1_MAX_LAYERS : MAX_LAYERS;
    if (hint.layers.length < minLayers || hint.layers.length > maxLayers) return false;
    const pool = version === 1 ? V1_LAYER_TYPES : LAYER_TYPES;
    const seen = new Set();
    for (const layer of hint.layers) {
      if (typeof layer !== 'string' || !pool.includes(layer) || seen.has(layer)) return false;
      seen.add(layer);
    }
    return true;
  }

  function validateShards(shards) {
    if (!Array.isArray(shards) || shards.length !== SHARD_COUNT) return false;
    const seen = new Set();
    for (const s of shards) {
      if (!s || typeof s !== 'object') return false;
      if (!Number.isInteger(s.i) || s.i < 0 || s.i >= SHARD_COUNT || seen.has(s.i)) return false;
      if (typeof s.d !== 'string' || s.d.length !== 13 || !/^[0-9A-HJKMNP-TV-Z]{13}$/.test(s.d)) return false;
      seen.add(s.i);
    }
    return seen.size === SHARD_COUNT;
  }

  function parseContainer(input) {
    const bytes = asU8(input);
    if (bytes.length < 8 + 2 + 16) throw new MoyingEncryptionError('INVALID_FORMAT', '不是有效的 末影·Encryption 加密文件');
    let legacy = false;
    if (bytes[0] === MAGIC_V1[0] && bytes[1] === MAGIC_V1[1] && bytes[2] === MAGIC_V1[2] && bytes[3] === MAGIC_V1[3]) {
      legacy = true;
    } else if (!(bytes[0] === MAGIC_V2[0] && bytes[1] === MAGIC_V2[1] && bytes[2] === MAGIC_V2[2] && bytes[3] === MAGIC_V2[3])) {
      throw new MoyingEncryptionError('INVALID_FORMAT', '不是有效的 末影·Encryption 加密文件');
    }
    const headerLen = readU32BE(bytes, 4);
    if (headerLen < 2 || headerLen > MAX_HEADER_BYTES || 8 + headerLen + 16 > bytes.length) {
      throw new MoyingEncryptionError('INVALID_FORMAT', '文件头长度异常或文件不完整');
    }
    const headerBytes = bytes.subarray(8, 8 + headerLen);
    let header;
    try {
      header = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(headerBytes));
    } catch (_) {
      throw new MoyingEncryptionError('INVALID_FORMAT', '文件头损坏');
    }
    if (!header || typeof header !== 'object' || Array.isArray(header)) {
      throw new MoyingEncryptionError('INVALID_FORMAT', '文件头损坏');
    }
    const salt = fromB64(header.salt);
    const nonce = fromB64(header.nonce);
    if (salt.length !== 16 || nonce.length !== 12) {
      throw new MoyingEncryptionError('INVALID_FORMAT', '文件头随机数字段异常');
    }
    let version;
    let mode;
    let iterations = 0;
    let fileId = null;
    let shards = null;
    if (legacy) {
      version = header.v;
      if (version !== LEGACY_VERSION || header.kdf !== KDF_NAME || header.cipher !== CIPHER_NAME) {
        throw new MoyingEncryptionError('INVALID_FORMAT', '不支持的文件版本或算法标识');
      }
      if (!Number.isInteger(header.iter) || header.iter < MIN_ITERATIONS || header.iter > MAX_ITERATIONS) {
        throw new MoyingEncryptionError('INVALID_FORMAT', '文件头迭代参数异常');
      }
      mode = 'password';
      iterations = header.iter;
    } else {
      version = header.v;
      if (version !== VERSION || header.cipher !== CIPHER_NAME) {
        throw new MoyingEncryptionError('INVALID_FORMAT', '不支持的文件版本或算法标识');
      }
      if (header.mode !== 'password' && header.mode !== 'keyless') {
        throw new MoyingEncryptionError('INVALID_FORMAT', '不支持的保护模式');
      }
      mode = header.mode;
      fileId = fromB64(header.fileId);
      if (fileId.length !== 16) {
        throw new MoyingEncryptionError('INVALID_FORMAT', '文件标识字段异常');
      }
      if (mode === 'password') {
        if (header.kdf !== KDF_NAME) throw new MoyingEncryptionError('INVALID_FORMAT', '不支持的密钥派生算法');
        if (!Number.isInteger(header.iter) || header.iter < MIN_ITERATIONS || header.iter > MAX_ITERATIONS) {
          throw new MoyingEncryptionError('INVALID_FORMAT', '文件头迭代参数异常');
        }
        iterations = header.iter;
      } else {
        if (header.kdf !== KEYLESS_KDF_NAME) throw new MoyingEncryptionError('INVALID_FORMAT', '不支持的密钥派生算法');
        if (!validateShards(header.keyShards)) throw new MoyingEncryptionError('INVALID_FORMAT', '密钥分片字段异常');
        shards = header.keyShards.map((s) => ({ i: s.i, d: s.d }));
      }
    }
    let recipeHints = [];
    if (header.recipeHints !== undefined) {
      if (!Array.isArray(header.recipeHints) || header.recipeHints.length > 8 || !header.recipeHints.every((h) => validateHint(h, version))) {
        throw new MoyingEncryptionError('INVALID_FORMAT', '文件头配方线索字段异常');
      }
      recipeHints = header.recipeHints.map((h) => ({ id: h.id, layers: h.layers.slice() }));
    }
    const prefix = bytes.subarray(0, 8 + headerLen);
    return {
      header,
      version,
      mode,
      recipeHints,
      salt,
      nonce,
      fileId,
      shards,
      iterations,
      aad: prefix,
      payload: bytes.subarray(8 + headerLen),
      totalBytes: bytes.length
    };
  }

  /* ----------------------------- 对外 API ----------------------------- */

  async function encryptFile(fileBytes, fileName, password, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const keyless = opts.mode === 'keyless' || (opts.mode !== 'password' && (password == null || password === ''));
    if (!keyless) validatePassword(password);

    const data = asU8(fileBytes);
    if (data.length > MAX_FILE_BYTES) {
      throw new MoyingEncryptionError('FILE_TOO_LARGE', '文件过大（上限 ' + Math.round(MAX_FILE_BYTES / 1024 / 1024) + ' MB）');
    }
    const salt = randomBytes(16);
    const nonce = randomBytes(12);
    const fileId = randomBytes(16);

    let rootKey;
    let shards = null;
    if (keyless) {
      const secret = randomBytes(32);
      rootKey = await importKeylessRootKey(secret);
      shards = await encodeKeyShards(secret, fileId, salt);
    } else {
      rootKey = await deriveRootKey(password, salt, KDF_ITERATIONS);
    }
    const { recipeSeed, material, aeadKey } = await deriveKeyMaterial(rootKey, salt, VERSION);
    const layers = deriveRecipeFromSeedV2(recipeSeed);

    const cleanName = sanitizeFileName(fileName);
    let payload = encodePayload(ENC.encode(cleanName), data);
    for (let i = 0; i < layers.length; i++) {
      const key = material.subarray(i * 32, i * 32 + 32);
      const offset = MAX_LAYERS * 32 + i * 16;
      const iv = material.subarray(offset, offset + 16);
      payload = await applyLayer(layers[i], payload, key, iv, true);
    }

    const hints = opts.decoy === false ? [] : makeRecipeHintsV2(layers, opts.hintCount == null ? 3 : opts.hintCount);
    const header = buildHeaderV2(keyless ? 'keyless' : 'password', salt, nonce, fileId, shards, hints);
    const headerBytes = ENC.encode(JSON.stringify(header));
    const prefix = new Uint8Array(8 + headerBytes.length);
    prefix.set(MAGIC_V2, 0);
    writeU32BE(prefix, 4, headerBytes.length);
    prefix.set(headerBytes, 8);

    const gcmKey = await subtle.importKey('raw', aeadKey, { name: 'AES-GCM' }, false, ['encrypt']);
    const ciphertext = new Uint8Array(await subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: prefix, tagLength: 128 },
      gcmKey,
      payload
    ));

    return {
      bytes: concatBytes(prefix, ciphertext),
      fileName: cleanName + '.mxc',
      recipe: layers.slice(),
      mode: keyless ? 'keyless' : 'password',
      meta: {
        version: VERSION,
        mode: keyless ? 'keyless' : 'password',
        iterations: keyless ? 0 : KDF_ITERATIONS,
        decoyCount: hints.length,
        sourceBytes: data.length,
        encryptedBytes: prefix.length + ciphertext.length
      }
    };
  }

  async function decryptFile(containerBytes, password) {
    const parsed = parseContainer(containerBytes);
    let rootKey;
    try {
      if (parsed.version === LEGACY_VERSION) {
        validatePassword(password);
        rootKey = await deriveRootKey(password, parsed.salt, parsed.iterations);
      } else if (parsed.mode === 'keyless') {
        const secret = await decodeKeyShards(parsed.shards, parsed.fileId, parsed.salt);
        rootKey = await importKeylessRootKey(secret);
      } else {
        if (password == null || password === '') {
          throw new MoyingEncryptionError('PASSWORD_REQUIRED', '该文件受密码保护，请输入密码');
        }
        validatePassword(password);
        rootKey = await deriveRootKey(password, parsed.salt, parsed.iterations);
      }
    } catch (err) {
      if (err instanceof MoyingEncryptionError && (err.code === 'PASSWORD_REQUIRED' || err.code === 'PASSWORD_TOO_SHORT')) throw err;
      if (err instanceof MoyingEncryptionError && err.code === 'DECRYPT_FAILED') throw err;
      throw new MoyingEncryptionError('DECRYPT_FAILED', parsed.mode === 'keyless' ? '文件已损坏或被篡改，无法直接解锁' : '密码错误，或文件已损坏/被篡改');
    }

    try {
      const { recipeSeed, material, aeadKey } = await deriveKeyMaterial(rootKey, parsed.salt, parsed.version);
      const layers = parsed.version === LEGACY_VERSION
        ? deriveRecipeFromSeed(recipeSeed)
        : deriveRecipeFromSeedV2(recipeSeed);

      const gcmKey = await subtle.importKey('raw', aeadKey, { name: 'AES-GCM' }, false, ['decrypt']);
      let payload = new Uint8Array(await subtle.decrypt(
        { name: 'AES-GCM', iv: parsed.nonce, additionalData: parsed.aad, tagLength: 128 },
        gcmKey,
        parsed.payload
      ));

      const layerBase = parsed.version === LEGACY_VERSION ? V1_MAX_LAYERS * 32 : MAX_LAYERS * 32;
      for (let i = layers.length - 1; i >= 0; i--) {
        const key = material.subarray(i * 32, i * 32 + 32);
        const offset = layerBase + i * 16;
        const iv = material.subarray(offset, offset + 16);
        payload = await applyLayer(layers[i], payload, key, iv, false);
      }

      const { fileName, bytes } = decodePayload(payload);
      return {
        bytes,
        fileName,
        recipe: layers.slice(),
        mode: parsed.mode,
        meta: {
          version: parsed.version,
          mode: parsed.mode,
          iterations: parsed.iterations,
          decoyCount: parsed.recipeHints.length,
          encryptedBytes: parsed.totalBytes,
          decryptedBytes: bytes.length
        }
      };
    } catch (err) {
      if (err instanceof MoyingEncryptionError && err.code === 'DECRYPT_FAILED') throw err;
      throw new MoyingEncryptionError(
        'DECRYPT_FAILED',
        parsed.mode === 'keyless' ? '文件已损坏或被篡改，无法直接解锁' : '密码错误，或文件已损坏/被篡改'
      );
    }
  }

  function inspectContainer(input) {
    const parsed = parseContainer(input);
    return {
      format: 'moying-encryption',
      version: parsed.version,
      mode: parsed.mode,
      kdf: parsed.header.kdf,
      iterations: parsed.iterations,
      cipher: parsed.header.cipher,
      recipeHints: parsed.recipeHints,
      ciphertextBytes: parsed.payload.length,
      totalBytes: parsed.totalBytes
    };
  }

  function isContainer(input) {
    try {
      const bytes = asU8(input);
      if (bytes.length < 4) return false;
      const isV1 = bytes[0] === MAGIC_V1[0] && bytes[1] === MAGIC_V1[1] && bytes[2] === MAGIC_V1[2] && bytes[3] === MAGIC_V1[3];
      const isV2 = bytes[0] === MAGIC_V2[0] && bytes[1] === MAGIC_V2[1] && bytes[2] === MAGIC_V2[2] && bytes[3] === MAGIC_V2[3];
      return isV1 || isV2;
    } catch (_) {
      return false;
    }
  }

  /* ----------------------------- 压缩包（标准 ZIP 归档） ----------------------------- */

  let crcTable = null;
  function getCrcTable() {
    if (crcTable) return crcTable;
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      crcTable[n] = c >>> 0;
    }
    return crcTable;
  }

  function crc32(bytes) {
    const table = getCrcTable();
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  async function deflateRaw(data) {
    if (typeof CompressionStream !== 'function' || data.length === 0) return null;
    try {
      const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      const buf = await new Response(stream).arrayBuffer();
      const out = new Uint8Array(buf);
      return out.length < data.length ? out : null;
    } catch (_) {
      return null;
    }
  }

  function sanitizeArchivePath(name) {
    let s = String(name == null ? '' : name).replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = [];
    for (const part of s.split('/')) {
      if (!part || part === '.' || part === '..') continue;
      parts.push(part.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_'));
    }
    s = parts.join('/');
    if (!s) s = 'file';
    let chars = Array.from(s);
    while (chars.length > 1 && ENC.encode(chars.join('')).length > 512) chars.pop();
    return chars.join('') || 'file';
  }

  function makeUniqueName(name, seen) {
    if (!seen.has(name)) { seen.add(name); return name; }
    const slash = name.lastIndexOf('/');
    const dir = slash >= 0 ? name.slice(0, slash + 1) : '';
    const base = slash >= 0 ? name.slice(slash + 1) : name;
    const dot = base.lastIndexOf('.');
    const stem = dot > 0 ? base.slice(0, dot) : base;
    const ext = dot > 0 ? base.slice(dot) : '';
    let n = 2;
    let candidate;
    do {
      candidate = dir + stem + ' (' + n + ')' + ext;
      n++;
    } while (seen.has(candidate));
    seen.add(candidate);
    return candidate;
  }

  async function createZip(entries) {
    if (!Array.isArray(entries) || entries.length === 0) {
      throw new MoyingEncryptionError('INVALID_INPUT', '没有可打包的文件');
    }
    if (entries.length > 200) {
      throw new MoyingEncryptionError('INVALID_INPUT', '一次最多打包 200 个文件');
    }
    const now = new Date();
    const year = Math.max(1980, now.getFullYear());
    const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
    const dosDate = (((year - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);

    const seen = new Set();
    const locals = [];
    const centrals = [];
    let offset = 0;
    let totalUncompressed = 0;

    for (const entry of entries) {
      if (!entry || entry.bytes == null) continue;
      const data = asU8(entry.bytes);
      if (data.length > MAX_FILE_BYTES) {
        throw new MoyingEncryptionError('FILE_TOO_LARGE', '单个文件过大（上限 ' + Math.round(MAX_FILE_BYTES / 1024 / 1024) + ' MB）');
      }
      const name = makeUniqueName(sanitizeArchivePath(entry.name), seen);
      const nameBytes = ENC.encode(name);
      if (nameBytes.length > 65535) throw new MoyingEncryptionError('INVALID_INPUT', '文件名过长');
      const crc = crc32(data);
      const compressed = await deflateRaw(data);
      const body = compressed || data;
      const method = compressed ? 8 : 0;
      const flags = 0x0800; // UTF-8 文件名

      const local = new Uint8Array(30 + nameBytes.length + body.length);
      const lv = new DataView(local.buffer);
      writeU32LE(lv, 0, 0x04034b50);
      writeU16LE(lv, 4, 20);
      writeU16LE(lv, 6, flags);
      writeU16LE(lv, 8, method);
      writeU16LE(lv, 10, dosTime);
      writeU16LE(lv, 12, dosDate);
      writeU32LE(lv, 14, crc);
      writeU32LE(lv, 18, body.length);
      writeU32LE(lv, 22, data.length);
      writeU16LE(lv, 26, nameBytes.length);
      writeU16LE(lv, 28, 0);
      local.set(nameBytes, 30);
      local.set(body, 30 + nameBytes.length);
      locals.push(local);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      writeU32LE(cv, 0, 0x02014b50);
      writeU16LE(cv, 4, 20);
      writeU16LE(cv, 6, 20);
      writeU16LE(cv, 8, flags);
      writeU16LE(cv, 10, method);
      writeU16LE(cv, 12, dosTime);
      writeU16LE(cv, 14, dosDate);
      writeU32LE(cv, 16, crc);
      writeU32LE(cv, 20, body.length);
      writeU32LE(cv, 24, data.length);
      writeU16LE(cv, 28, nameBytes.length);
      writeU16LE(cv, 30, 0);
      writeU16LE(cv, 32, 0);
      writeU16LE(cv, 34, 0);
      writeU16LE(cv, 36, 0);
      writeU32LE(cv, 38, 0);
      writeU32LE(cv, 42, offset);
      central.set(nameBytes, 46);
      centrals.push(central);

      offset += local.length;
      totalUncompressed += data.length;
    }

    if (centrals.length === 0) throw new MoyingEncryptionError('INVALID_INPUT', '没有可打包的文件');
    const cdOffset = offset;
    let cdSize = 0;
    for (const c of centrals) { cdSize += c.length; offset += c.length; }
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    writeU32LE(ev, 0, 0x06054b50);
    writeU16LE(ev, 4, 0);
    writeU16LE(ev, 6, 0);
    writeU16LE(ev, 8, centrals.length);
    writeU16LE(ev, 10, centrals.length);
    writeU32LE(ev, 12, cdSize);
    writeU32LE(ev, 16, cdOffset);
    writeU16LE(ev, 20, 0);

    return concatMany([...locals, ...centrals, eocd]);
  }

  function isZip(input) {
    try {
      const b = asU8(input);
      return b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05 || b[2] === 0x07);
    } catch (_) {
      return false;
    }
  }

  /* ----------------------------- 辅助工具 ----------------------------- */

  function generatePassword(length) {
    const n = Math.max(MIN_PASSWORD_LENGTH, Math.min(64, length == null ? 20 : Number(length) | 0));
    const chars = [];
    for (const group of PASSWORD_GROUPS) {
      if (chars.length >= n) break;
      chars.push(group[randomIndex(group.length)]);
    }
    while (chars.length < n) chars.push(PASSWORD_ALPHABET[randomIndex(PASSWORD_ALPHABET.length)]);
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomIndex(i + 1);
      const tmp = chars[i];
      chars[i] = chars[j];
      chars[j] = tmp;
    }
    return chars.join('');
  }

  function passwordStrength(password) {
    const text = typeof password === 'string' ? password : '';
    const len = Array.from(text).length;
    let classes = 0;
    if (/[a-z]/.test(text)) classes++;
    if (/[A-Z]/.test(text)) classes++;
    if (/[0-9]/.test(text)) classes++;
    if (/[^A-Za-z0-9]/.test(text)) classes++;
    let score = 0;
    if (len >= 8) score++;
    if (len >= 12) score++;
    if (len >= 16) score++;
    if (classes >= 2) score++;
    if (classes >= 3) score++;
    if (classes >= 4 && len >= 12) score++;
    const capped = Math.min(4, Math.floor((score * 4 + 2) / 6));
    const labels = ['太短', '偏弱', '一般', '较强', '很强'];
    return { score: len === 0 ? 0 : capped, label: len === 0 ? '未输入' : labels[capped], length: len };
  }

  function formatBytes(n) {
    if (!Number.isFinite(n) || n < 0) return '-';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }

  return Object.freeze({
    VERSION,
    KDF_ITERATIONS,
    MIN_PASSWORD_LENGTH,
    MAX_FILE_BYTES,
    MAX_HEADER_BYTES,
    LAYER_TYPES,
    MoyingEncryptionError,
    encryptFile,
    decryptFile,
    inspectContainer,
    isContainer,
    createZip,
    isZip,
    generatePassword,
    passwordStrength,
    sanitizeFileName,
    formatBytes,
    toBase64: toB64,
    fromBase64: fromB64,
    __test: Object.freeze({
      deriveRecipeFromSeed,
      deriveRecipeFromSeedV2,
      applyLayer,
      makeRecipeHints,
      makeRecipeHintsV2,
      parseContainer,
      encodeKeyShards,
      decodeKeyShards,
      toMx32,
      fromMx32
    })
  });
});