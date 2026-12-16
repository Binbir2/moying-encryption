/*
 * MixCipher 秘方锁 · 核心库 v1
 * ------------------------------------------------------------------
 * 思路：
 *   口令 + 随机盐 --PBKDF2--> 根密钥
 *   根密钥 --HKDF--> 随机「配方」(2~4 层可逆变换序列)
 *                 + 每层独立密钥 / IV
 *                 + AES-256-GCM 主密钥
 *   明文封装(原文件名 + 内容) -> 按配方逐层变换 -> AES-256-GCM 认证加密
 *
 * 安全边界（务必阅读 README）：
 *   - 真正的机密性与完整性由 AES-256-GCM + PBKDF2 提供；
 *   - 配方层（AES-CBC / AES-CTR / XORSTREAM / BITROT / REVERSE）由同一口令派生，
 *     用于实现「口令决定组合方式」并抬高批量尝试成本，而不是替代标准密码学；
 *   - 文件头中的 recipeHints 是可选诱饵线索，不参与加解密，不能当作安全边界。
 *
 * 运行环境：现代浏览器 / Android WebView / Electron / Node.js 18+（WebCrypto）。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MixCipherCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const webcrypto = (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle)
    ? globalThis.crypto
    : (typeof require === 'function' ? require('crypto').webcrypto : null);

  if (!webcrypto || !webcrypto.subtle || typeof webcrypto.subtle.encrypt !== 'function') {
    throw new Error('当前环境不支持 WebCrypto，无法运行 MixCipher');
  }
  const subtle = webcrypto.subtle;

  const VERSION = 1;
  const MAGIC = new Uint8Array([0x4d, 0x58, 0x43, 0x31]); // "MXC1"
  const ENC = new TextEncoder();
  const KDF_NAME = 'PBKDF2-SHA256';
  const CIPHER_NAME = 'AES-256-GCM';
  const KDF_ITERATIONS = 310000;
  const MIN_ITERATIONS = 100000;
  const MAX_ITERATIONS = 2000000;
  const MIN_PASSWORD_LENGTH = 8;
  const MAX_PASSWORD_LENGTH = 1024;
  const MAX_HEADER_BYTES = 65536;
  const MAX_FILE_BYTES = 128 * 1024 * 1024;
  const MAX_LAYERS = 4;
  const LAYER_TYPES = Object.freeze(['AES-CBC', 'AES-CTR', 'XORSTREAM', 'BITROT', 'REVERSE']);
  const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+';
  const PASSWORD_GROUPS = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%^&*-_=+'];

  class MixCipherError extends Error {
    constructor(code, message) {
      super(message);
      this.name = 'MixCipherError';
      this.code = code;
    }
  }

  /* ----------------------------- 基础工具 ----------------------------- */

  function asU8(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    throw new MixCipherError('INVALID_INPUT', '输入数据类型不正确');
  }

  function concatBytes(a, b) {
    const out = new Uint8Array(a.length + b.length);
    out.set(a, 0);
    out.set(b, a.length);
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
      throw new MixCipherError('INVALID_FORMAT', '文件头字段格式不正确');
    }
    let binary;
    try {
      binary = atob(text);
    } catch (_) {
      throw new MixCipherError('INVALID_FORMAT', '文件头字段格式不正确');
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

  function validatePassword(password) {
    if (typeof password !== 'string') {
      throw new MixCipherError('PASSWORD_TOO_SHORT', '请输入密码');
    }
    const len = Array.from(password).length;
    if (len < MIN_PASSWORD_LENGTH) {
      throw new MixCipherError('PASSWORD_TOO_SHORT', '密码至少需要 ' + MIN_PASSWORD_LENGTH + ' 位');
    }
    if (len > MAX_PASSWORD_LENGTH) {
      throw new MixCipherError('INVALID_INPUT', '密码过长');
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

  async function hkdfBits(rootKey, salt, info, bits) {
    const out = await subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt, info: ENC.encode(info) },
      rootKey,
      bits
    );
    return new Uint8Array(out);
  }

  async function deriveKeyMaterial(rootKey, salt) {
    const recipeSeed = await hkdfBits(rootKey, salt, 'MixCipher/v1/recipe', 256);
    // 4 层密钥（4×32 字节）+ 4 个 IV/计数器（4×16 字节）
    const material = await hkdfBits(rootKey, salt, 'MixCipher/v1/material', (MAX_LAYERS * 32 + MAX_LAYERS * 16) * 8);
    const aeadKey = await hkdfBits(rootKey, salt, 'MixCipher/v1/aead', 256);
    return { recipeSeed, material, aeadKey };
  }

  /* ----------------------------- 配方生成 ----------------------------- */

  function deriveRecipeFromSeed(seed) {
    const bytes = asU8(seed);
    if (bytes.length < 6) throw new Error('recipe seed too short');
    const count = 2 + (bytes[0] % 3); // 2 / 3 / 4 层，等概率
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
    while (hints.length < want && guard++ < 128) {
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
      default:
        throw new MixCipherError('INVALID_FORMAT', '未知的配方层');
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
    if (data.length < 3) throw new MixCipherError('DECRYPT_FAILED', '数据格式异常');
    const nameLen = (data[0] << 8) | data[1];
    if (nameLen < 1 || nameLen > 1024 || data.length < 2 + nameLen) {
      throw new MixCipherError('DECRYPT_FAILED', '数据格式异常');
    }
    let name;
    try {
      name = new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(2, 2 + nameLen));
    } catch (_) {
      throw new MixCipherError('DECRYPT_FAILED', '数据格式异常');
    }
    const fileName = sanitizeFileName(name);
    return { fileName, bytes: data.slice(2 + nameLen) };
  }

  /* ----------------------------- 文件头 ----------------------------- */

  function buildHeader(salt, nonce, recipeHints) {
    const header = {
      v: VERSION,
      kdf: KDF_NAME,
      iter: KDF_ITERATIONS,
      salt: toB64(salt),
      cipher: CIPHER_NAME,
      nonce: toB64(nonce)
    };
    if (recipeHints && recipeHints.length) header.recipeHints = recipeHints;
    return header;
  }

  function validateHint(hint) {
    if (!hint || typeof hint !== 'object') return false;
    if (typeof hint.id !== 'string' || hint.id.length < 1 || hint.id.length > 32) return false;
    if (!Array.isArray(hint.layers) || hint.layers.length < 2 || hint.layers.length > MAX_LAYERS) return false;
    const seen = new Set();
    for (const layer of hint.layers) {
      if (typeof layer !== 'string' || !LAYER_TYPES.includes(layer) || seen.has(layer)) return false;
      seen.add(layer);
    }
    return true;
  }

  function parseContainer(input) {
    const bytes = asU8(input);
    if (bytes.length < 8 + 2 + 16) throw new MixCipherError('INVALID_FORMAT', '不是有效的 MixCipher 加密文件');
    for (let i = 0; i < 4; i++) {
      if (bytes[i] !== MAGIC[i]) throw new MixCipherError('INVALID_FORMAT', '不是有效的 MixCipher 加密文件');
    }
    const headerLen = readU32BE(bytes, 4);
    if (headerLen < 2 || headerLen > MAX_HEADER_BYTES || 8 + headerLen + 16 > bytes.length) {
      throw new MixCipherError('INVALID_FORMAT', '文件头长度异常或文件不完整');
    }
    const headerBytes = bytes.subarray(8, 8 + headerLen);
    let header;
    try {
      header = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(headerBytes));
    } catch (_) {
      throw new MixCipherError('INVALID_FORMAT', '文件头损坏');
    }
    if (!header || typeof header !== 'object' || Array.isArray(header)) {
      throw new MixCipherError('INVALID_FORMAT', '文件头损坏');
    }
    if (header.v !== VERSION || header.kdf !== KDF_NAME || header.cipher !== CIPHER_NAME) {
      throw new MixCipherError('INVALID_FORMAT', '不支持的文件版本或算法标识');
    }
    if (!Number.isInteger(header.iter) || header.iter < MIN_ITERATIONS || header.iter > MAX_ITERATIONS) {
      throw new MixCipherError('INVALID_FORMAT', '文件头迭代参数异常');
    }
    const salt = fromB64(header.salt);
    const nonce = fromB64(header.nonce);
    if (salt.length !== 16 || nonce.length !== 12) {
      throw new MixCipherError('INVALID_FORMAT', '文件头随机数字段异常');
    }
    let recipeHints = [];
    if (header.recipeHints !== undefined) {
      if (!Array.isArray(header.recipeHints) || header.recipeHints.length > 8 || !header.recipeHints.every(validateHint)) {
        throw new MixCipherError('INVALID_FORMAT', '文件头配方线索字段异常');
      }
      recipeHints = header.recipeHints.map((h) => ({ id: h.id, layers: h.layers.slice() }));
    }
    const prefix = bytes.subarray(0, 8 + headerLen);
    return {
      header,
      recipeHints,
      salt,
      nonce,
      iterations: header.iter,
      aad: prefix,
      payload: bytes.subarray(8 + headerLen),
      totalBytes: bytes.length
    };
  }

  /* ----------------------------- 对外 API ----------------------------- */

  async function encryptFile(fileBytes, fileName, password, options) {
    validatePassword(password);
    let data = asU8(fileBytes);
    if (data.length > MAX_FILE_BYTES) {
      throw new MixCipherError('FILE_TOO_LARGE', '文件过大（上限 ' + Math.round(MAX_FILE_BYTES / 1024 / 1024) + ' MB）');
    }
    const opts = options && typeof options === 'object' ? options : {};
    const salt = randomBytes(16);
    const nonce = randomBytes(12);

    const rootKey = await deriveRootKey(password, salt, KDF_ITERATIONS);
    const { recipeSeed, material, aeadKey } = await deriveKeyMaterial(rootKey, salt);
    const layers = deriveRecipeFromSeed(recipeSeed);

    const cleanName = sanitizeFileName(fileName);
    let payload = encodePayload(ENC.encode(cleanName), data);
    for (let i = 0; i < layers.length; i++) {
      const key = material.subarray(i * 32, i * 32 + 32);
      const iv = material.subarray(MAX_LAYERS * 32 + i * 16, MAX_LAYERS * 32 + i * 16 + 16);
      payload = await applyLayer(layers[i], payload, key, iv, true);
    }

    const hints = opts.decoy === false ? [] : makeRecipeHints(layers, opts.hintCount == null ? 3 : opts.hintCount);
    const header = buildHeader(salt, nonce, hints);
    const headerBytes = ENC.encode(JSON.stringify(header));
    const prefix = new Uint8Array(8 + headerBytes.length);
    prefix.set(MAGIC, 0);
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
      meta: {
        version: VERSION,
        iterations: KDF_ITERATIONS,
        decoyCount: hints.length,
        sourceBytes: data.length,
        encryptedBytes: prefix.length + ciphertext.length
      }
    };
  }

  async function decryptFile(containerBytes, password) {
    validatePassword(password);
    const parsed = parseContainer(containerBytes);
    try {
      const rootKey = await deriveRootKey(password, parsed.salt, parsed.iterations);
      const { recipeSeed, material, aeadKey } = await deriveKeyMaterial(rootKey, parsed.salt);
      const layers = deriveRecipeFromSeed(recipeSeed);

      const gcmKey = await subtle.importKey('raw', aeadKey, { name: 'AES-GCM' }, false, ['decrypt']);
      let payload = new Uint8Array(await subtle.decrypt(
        { name: 'AES-GCM', iv: parsed.nonce, additionalData: parsed.aad, tagLength: 128 },
        gcmKey,
        parsed.payload
      ));

      for (let i = layers.length - 1; i >= 0; i--) {
        const key = material.subarray(i * 32, i * 32 + 32);
        const iv = material.subarray(MAX_LAYERS * 32 + i * 16, MAX_LAYERS * 32 + i * 16 + 16);
        payload = await applyLayer(layers[i], payload, key, iv, false);
      }

      const { fileName, bytes } = decodePayload(payload);
      return {
        bytes,
        fileName,
        recipe: layers.slice(),
        meta: {
          version: parsed.header.v,
          iterations: parsed.iterations,
          decoyCount: parsed.recipeHints.length,
          encryptedBytes: parsed.totalBytes,
          decryptedBytes: bytes.length
        }
      };
    } catch (err) {
      if (err instanceof MixCipherError && err.code === 'DECRYPT_FAILED') throw err;
      throw new MixCipherError('DECRYPT_FAILED', '密码错误，或文件已损坏/被篡改');
    }
  }

  function inspectContainer(input) {
    const parsed = parseContainer(input);
    return {
      format: 'MixCipher',
      version: parsed.header.v,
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
      return bytes.length >= 8 && bytes[0] === MAGIC[0] && bytes[1] === MAGIC[1] && bytes[2] === MAGIC[2] && bytes[3] === MAGIC[3];
    } catch (_) {
      return false;
    }
  }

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
    LAYER_TYPES,
    MixCipherError,
    encryptFile,
    decryptFile,
    inspectContainer,
    isContainer,
    generatePassword,
    passwordStrength,
    sanitizeFileName,
    formatBytes,
    toBase64: toB64,
    fromBase64: fromB64,
    __test: Object.freeze({ deriveRecipeFromSeed, applyLayer, makeRecipeHints, parseContainer })
  });
});