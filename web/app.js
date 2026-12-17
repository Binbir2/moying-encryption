(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const mc = window.MoyingEncryptionCore;

  const el = {
    html: document.documentElement,
    themeColorMeta: $('theme-color-meta'),
    themeSwitch: $('theme-switch'),
    themeThumb: document.querySelector('.theme-thumb'),
    themeBtns: Array.from(document.querySelectorAll('.theme-btn')),
    mainCard: $('main-card'),
    modeSeg: $('mode-seg'),
    tabEncrypt: $('tab-encrypt'),
    tabDecrypt: $('tab-decrypt'),
    dropzone: $('dropzone'),
    dropEmpty: $('drop-empty'),
    dropTitle: $('drop-title'),
    dropSub: $('drop-sub'),
    fileInput: $('file-input'),
    fileChip: $('file-chip'),
    fileType: $('file-type'),
    fileName: $('file-name'),
    fileSize: $('file-size'),
    clearFile: $('clear-file'),
    securityField: $('security-field'),
    securitySwitch: $('security-switch'),
    secKeyless: $('sec-keyless'),
    secPassword: $('sec-password'),
    securityDesc: $('security-desc'),
    securityStatus: $('security-status'),
    securityStatusTitle: $('security-status-title'),
    securityStatusSub: $('security-status-sub'),
    modeBadge: $('mode-badge'),
    passwordCollapse: $('password-collapse'),
    keylessCollapse: $('keyless-collapse'),
    password: $('password'),
    pwStrength: $('pw-strength'),
    strengthFill: $('strength-fill'),
    togglePw: $('toggle-pw'),
    eyeOpen: $('eye-open'),
    eyeClosed: $('eye-closed'),
    genPw: $('gen-pw'),
    copyPw: $('copy-pw'),
    decoyField: $('decoy-field'),
    decoyToggle: $('decoy-toggle'),
    actionBtn: $('action-btn'),
    actionLabel: $('action-label'),
    progress: $('progress'),
    progressText: $('progress-text'),
    alert: $('alert'),
    result: $('result'),
    resultTitle: $('result-title'),
    resultSub: $('result-sub'),
    resultMode: $('result-mode'),
    recipeCaption: $('recipe-caption'),
    recipeChain: $('recipe-chain'),
    saveBtn: $('save-btn'),
    saveNote: $('save-note'),
    toast: $('toast')
  };

  if (!mc) {
    el.actionBtn.disabled = true;
    el.alert.textContent = '当前环境不支持 WebCrypto，请使用较新的浏览器或系统。';
    el.alert.classList.remove('hidden');
    return;
  }

  const state = {
    mode: 'encrypt',
    security: 'keyless',
    entries: [],
    detected: null,
    busy: false,
    pwVisible: false,
    result: null,
    fileEpoch: 0,
    theme: 'violet'
  };

  const reducedMotion = () => {
    try {
      return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (_) {
      return false;
    }
  };

  let toastTimer = 0;
  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2600);
  }

  function showAlert(message) {
    el.alert.textContent = message;
    el.alert.classList.remove('hidden');
  }

  function hideAlert() {
    el.alert.textContent = '';
    el.alert.classList.add('hidden');
  }

  function hideResult() {
    el.result.classList.add('hidden');
    el.saveNote.textContent = '';
    state.result = null;
  }

  function revealResult() {
    el.result.classList.remove('hidden');
    if (!reducedMotion() && typeof el.result.animate === 'function') {
      el.result.animate(
        [
          { opacity: 0, transform: 'translateY(12px) scale(0.985)' },
          { opacity: 1, transform: 'translateY(0) scale(1)' }
        ],
        { duration: 260, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
      );
    }
  }

  function extLabel(name) {
    const base = String(name || '');
    const index = base.lastIndexOf('.');
    if (index <= 0 || index === base.length - 1) return 'FILE';
    const ext = base.slice(index + 1).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    return ext ? ext.slice(0, 4) : 'FILE';
  }

  function guessMime(name) {
    const base = String(name || '').toLowerCase();
    const dot = base.lastIndexOf('.');
    const ext = dot >= 0 ? base.slice(dot + 1) : '';
    const map = {
      txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json',
      html: 'text/html', css: 'text/css', js: 'text/javascript', xml: 'application/xml',
      pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
      gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
      mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4', mov: 'video/quicktime',
      zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed',
      tar: 'application/x-tar', gz: 'application/gzip', tgz: 'application/gzip',
      doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    };
    return map[ext] || 'application/octet-stream';
  }

  /* ---------------- 主题 ---------------- */

  function setTheme(theme, persist) {
    const next = theme === 'tianyi' ? 'tianyi' : 'violet';
    state.theme = next;
    el.html.setAttribute('data-theme', next);
    el.themeSwitch.style.setProperty('--idx', next === 'tianyi' ? '1' : '0');
    el.themeBtns.forEach((btn) => {
      const active = btn.dataset.theme === next;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    if (el.themeColorMeta) el.themeColorMeta.setAttribute('content', next === 'tianyi' ? '#e3f2ff' : '#080316');
    if (persist) {
      try { localStorage.setItem('moying-encryption-theme', next); } catch (_) { /* 忽略存储不可用 */ }
    }
  }

  /* ---------------- 界面状态 ---------------- */

  function passwordRequiredNow() {
    if (state.mode === 'encrypt') return state.security === 'password';
    return !!(state.detected && state.detected.mode === 'password');
  }

  function updateSecurityVisibility() {
    const encrypting = state.mode === 'encrypt';
    const needPw = passwordRequiredNow();
    const showKeyless = encrypting ? state.security === 'keyless' : !!(state.detected && state.detected.mode === 'keyless');
    el.passwordCollapse.classList.toggle('is-collapsed', !needPw);
    el.keylessCollapse.classList.toggle('is-collapsed', !showKeyless);
    el.password.disabled = !needPw;
    el.securityField.classList.toggle('hidden', !encrypting);
    el.securityStatus.classList.toggle('hidden', encrypting);
    el.decoyField.classList.toggle('hidden', !encrypting);
  }

  function updateSecurityUI() {
    if (state.mode === 'encrypt') {
      el.securityDesc.textContent = state.security === 'keyless'
        ? '为文件生成独立随机主密钥并封装在密文中，解密时无需输入密码。'
        : '使用你的口令经 60 万次 PBKDF2 派生密钥；口令不保存、不上传，忘记无法找回。';
      el.modeBadge.textContent = state.security === 'keyless' ? 'v2 · 即开即解' : 'v2 · 零知识';
      el.password.placeholder = '至少 8 位，建议 16 位以上';
      el.password.autocomplete = 'new-password';
    } else if (state.detected) {
      if (state.detected.mode === 'keyless') {
        el.securityStatusTitle.textContent = '无需密码，可直接解锁';
        el.securityStatusSub.textContent = '无密码密文 · 点击“开始解密”即可还原文件';
      } else {
        el.securityStatusTitle.textContent = '需要密码解锁';
        el.securityStatusSub.textContent = (state.detected.version === 1 ? 'v1 旧版密文' : '密码保护密文') + ' · 请输入加密时使用的口令';
      }
      el.password.placeholder = '输入加密时使用的口令';
      el.password.autocomplete = 'current-password';
    } else {
      el.securityStatusTitle.textContent = '自动识别加密方式';
      el.securityStatusSub.textContent = '选择 .mxc 文件后，将自动判断是否需要密码';
      el.password.placeholder = '输入加密时使用的口令';
      el.password.autocomplete = 'current-password';
    }
    updateSecurityVisibility();
  }

  function updateAction() {
    const count = state.entries.length;
    let can = !state.busy && count > 0;
    if (state.mode === 'decrypt') {
      can = can && count === 1 && !!state.detected;
      if (can && state.detected.mode === 'password') {
        can = Array.from(el.password.value).length >= mc.MIN_PASSWORD_LENGTH;
      }
    } else if (state.security === 'password') {
      can = can && Array.from(el.password.value).length >= mc.MIN_PASSWORD_LENGTH;
    }
    el.actionBtn.disabled = !can;
  }

  function updateStrength() {
    const value = el.password.value;
    const s = mc.passwordStrength(value);
    el.pwStrength.textContent = s.length ? s.label + ' · ' + s.length + ' 位' : '未输入';
    el.pwStrength.className = 'strength' + (s.length ? ' s' + s.score : '');
    el.strengthFill.className = s.length ? 's' + s.score : '';
    el.strengthFill.style.transform = 'scaleX(' + (s.length ? (s.score + 1) / 5 : 0) + ')';
  }

  function updateEye() {
    el.password.type = state.pwVisible ? 'text' : 'password';
    el.eyeOpen.classList.toggle('hidden', state.pwVisible);
    el.eyeClosed.classList.toggle('hidden', !state.pwVisible);
    el.togglePw.setAttribute('aria-label', state.pwVisible ? '隐藏密码' : '显示密码');
  }

  function clearFile() {
    state.fileEpoch++;
    state.entries = [];
    state.detected = null;
    el.fileInput.value = '';
    el.dropzone.classList.remove('has-file', 'dragover');
    el.dropEmpty.classList.remove('hidden');
    el.fileChip.classList.add('hidden');
    el.fileName.textContent = '';
    el.fileSize.textContent = '';
    hideResult();
    updateSecurityUI();
    updateAction();
  }

  function setMode(mode) {
    if (state.busy || mode === state.mode) return;
    state.mode = mode;
    const encrypting = mode === 'encrypt';
    el.tabEncrypt.classList.toggle('active', encrypting);
    el.tabDecrypt.classList.toggle('active', !encrypting);
    el.tabEncrypt.setAttribute('aria-selected', String(encrypting));
    el.tabDecrypt.setAttribute('aria-selected', String(!encrypting));
    el.modeSeg.style.setProperty('--idx', encrypting ? '0' : '1');
    el.mainCard.classList.toggle('is-decrypt', !encrypting);
    el.actionLabel.textContent = encrypting ? '开始加密' : '开始解密';
    el.dropTitle.textContent = encrypting ? '拖入文件，或点击选择' : '拖入 .mxc 加密文件';
    el.dropSub.textContent = encrypting
      ? '支持 ZIP / RAR / 7Z / TAR / GZ 压缩包与任意格式文件'
      : '选择密文后自动识别加密方式，无密码文件可直接解锁';
    el.fileInput.accept = encrypting ? '' : '.mxc,application/octet-stream';
    el.fileInput.multiple = encrypting;
    hideAlert();
    clearFile();
  }

  function setSecurity(sec) {
    if (state.busy) return;
    state.security = sec === 'password' ? 'password' : 'keyless';
    const isPw = state.security === 'password';
    el.securitySwitch.style.setProperty('--idx', isPw ? '1' : '0');
    el.secKeyless.classList.toggle('active', !isPw);
    el.secPassword.classList.toggle('active', isPw);
    el.secKeyless.setAttribute('aria-checked', String(!isPw));
    el.secPassword.setAttribute('aria-checked', String(isPw));
    hideAlert();
    hideResult();
    updateSecurityUI();
    updateAction();
  }

  function normalizeFiles(fileList, paths) {
    const arr = Array.from(fileList || []);
    return arr.map((file, index) => ({
      file,
      path: (paths && paths[index]) || file.webkitRelativePath || file.name || 'file'
    }));
  }

  async function handleFiles(list) {
    if (state.busy) return;
    const entries = normalizeFiles(list);
    if (!entries.length) return;
    const epoch = ++state.fileEpoch;
    hideAlert();
    hideResult();

    if (state.mode === 'decrypt') {
      const entry = entries[0];
      const file = entry.file;
      if (file.size < 26) {
        showAlert('这不是有效的末影·Encryption 加密文件（.mxc）。');
        clearFile();
        return;
      }
      const probeLen = Math.min(file.size, 8 + mc.MAX_HEADER_BYTES + 16);
      let info;
      try {
        const head = new Uint8Array(await file.slice(0, probeLen).arrayBuffer());
        if (epoch !== state.fileEpoch) return;
        if (!mc.isContainer(head)) {
          showAlert('请选择由末影·Encryption 生成的加密文件（.mxc）。');
          clearFile();
          return;
        }
        info = mc.inspectContainer(head);
      } catch (_) {
        if (epoch === state.fileEpoch) {
          showAlert('文件头损坏，或不是有效的末影·Encryption 加密文件。');
          clearFile();
        }
        return;
      }
      state.entries = [entry];
      state.detected = { mode: info.mode, version: info.version };
      el.fileName.textContent = file.name || '未命名文件';
      el.fileSize.textContent = mc.formatBytes(file.size) + ' · 末影·Encryption v' + info.version + ' 密文';
      el.fileType.textContent = 'MXC';
      el.dropzone.classList.add('has-file');
      el.dropEmpty.classList.add('hidden');
      el.fileChip.classList.remove('hidden');
      updateSecurityUI();
      updateAction();
      return;
    }

    if (entries.length > 200) {
      showAlert('一次最多打包 200 个文件。');
      clearFile();
      return;
    }
    let total = 0;
    for (const entry of entries) {
      if (entry.file.size > mc.MAX_FILE_BYTES) {
        showAlert('文件「' + entry.file.name + '」过大：单个文件上限为 ' + Math.round(mc.MAX_FILE_BYTES / 1024 / 1024) + ' MB。');
        clearFile();
        return;
      }
      total += entry.file.size;
    }
    if (total > mc.MAX_FILE_BYTES) {
      showAlert('所选文件总大小超过上限 ' + Math.round(mc.MAX_FILE_BYTES / 1024 / 1024) + ' MB。');
      clearFile();
      return;
    }

    state.entries = entries;
    state.detected = null;
    if (entries.length === 1) {
      const file = entries[0].file;
      el.fileName.textContent = file.name || '未命名文件';
      el.fileSize.textContent = mc.formatBytes(file.size) + ' · 将原样加密';
      el.fileType.textContent = extLabel(file.name);
    } else {
      el.fileName.textContent = entries.length + ' 个文件 · 将自动打包为 ZIP';
      el.fileSize.textContent = mc.formatBytes(total) + ' · 共 ' + entries.length + ' 项';
      el.fileType.textContent = 'ZIP';
    }
    el.dropzone.classList.add('has-file');
    el.dropEmpty.classList.add('hidden');
    el.fileChip.classList.remove('hidden');
    updateSecurityUI();
    updateAction();
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) { /* 继续尝试旧方案 */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  function renderRecipe(layers) {
    el.recipeChain.replaceChildren();
    const all = layers.concat(['AES-256-GCM']);
    all.forEach((layer, index) => {
      if (index > 0) {
        const arrow = document.createElement('span');
        arrow.className = 'recipe-arrow';
        arrow.textContent = '→';
        el.recipeChain.appendChild(arrow);
      }
      const chip = document.createElement('span');
      chip.className = 'recipe-chip' + (index === all.length - 1 ? ' final' : '');
      chip.style.setProperty('--i', String(index));
      chip.textContent = layer;
      el.recipeChain.appendChild(chip);
    });
  }

  function showResult(title, subtitle, recipe, caption, modeLabel) {
    el.resultTitle.textContent = title;
    el.resultSub.textContent = subtitle;
    el.resultMode.textContent = modeLabel;
    el.recipeCaption.textContent = caption;
    renderRecipe(recipe);
    revealResult();
  }

  function stampNow() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }

  async function buildEncryptPayload() {
    const entries = state.entries;
    if (entries.length === 1) {
      const file = entries[0].file;
      return {
        bytes: new Uint8Array(await file.arrayBuffer()),
        name: file.name || 'file',
        packed: 0
      };
    }
    const zipEntries = [];
    for (const entry of entries) {
      zipEntries.push({
        name: entry.path || entry.file.name || 'file',
        bytes: new Uint8Array(await entry.file.arrayBuffer())
      });
    }
    const zip = await mc.createZip(zipEntries);
    return {
      bytes: zip,
      name: 'moying-encryption-archive-' + stampNow() + '.zip',
      packed: entries.length
    };
  }

  async function doAction() {
    if (state.busy) return;
    if (!state.entries.length) {
      showAlert(state.mode === 'encrypt' ? '请先选择要加密的文件。' : '请先选择 .mxc 加密文件。');
      return;
    }

    const mode = state.mode;
    if (mode === 'encrypt') {
      if (state.security === 'password' && Array.from(el.password.value).length < mc.MIN_PASSWORD_LENGTH) {
        showAlert('密码至少需要 ' + mc.MIN_PASSWORD_LENGTH + ' 位。');
        return;
      }
    } else {
      if (!state.detected) {
        showAlert('请先选择有效的末影·Encryption 加密文件。');
        return;
      }
      if (state.detected.mode === 'password' && Array.from(el.password.value).length < mc.MIN_PASSWORD_LENGTH) {
        showAlert('请输入正确的访问口令（至少 ' + mc.MIN_PASSWORD_LENGTH + ' 位）。');
        return;
      }
    }

    state.busy = true;
    hideAlert();
    hideResult();
    el.actionBtn.disabled = true;
    el.progressText.textContent = mode === 'encrypt'
      ? (state.entries.length > 1 ? '正在打包文件并生成随机配方…' : '正在生成随机配方并加密…')
      : '正在派生密钥、校验并还原文件…';
    el.progress.classList.remove('hidden');

    try {
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (mode === 'encrypt') {
        const packed = await buildEncryptPayload();
        const keyless = state.security === 'keyless';
        const out = await mc.encryptFile(
          packed.bytes,
          packed.name,
          keyless ? null : el.password.value,
          { decoy: el.decoyToggle.checked, mode: keyless ? 'keyless' : 'password' }
        );
        state.result = {
          kind: 'encrypt',
          bytes: out.bytes,
          fileName: out.fileName,
          recipe: out.recipe,
          mode: out.mode,
          mime: 'application/octet-stream'
        };
        const subParts = [out.fileName, mc.formatBytes(out.bytes.length)];
        if (packed.packed) subParts.push('已打包 ' + packed.packed + ' 个文件');
        showResult(
          '加密完成',
          subParts.join(' · '),
          out.recipe,
          keyless ? '本次随机生成的配方（密钥分片随密文封装，可直接解锁）' : '本次口令生成的随机配方（依次变换后交由 AES-256-GCM 加密）',
          keyless ? '无密码' : '密码保护'
        );
      } else {
        const entry = state.entries[0];
        const inputBytes = new Uint8Array(await entry.file.arrayBuffer());
        const needPw = state.detected.mode === 'password';
        const out = await mc.decryptFile(inputBytes, needPw ? el.password.value : undefined);
        state.result = {
          kind: 'decrypt',
          bytes: out.bytes,
          fileName: out.fileName,
          recipe: out.recipe,
          mode: out.mode,
          mime: guessMime(out.fileName)
        };
        showResult(
          '解密完成',
          out.fileName + ' · ' + mc.formatBytes(out.bytes.length) + ' · 完整性校验通过',
          out.recipe,
          out.mode === 'keyless' ? '无需密码 · 随机配方与内容已完整还原' : '口令已验证 · 随机配方与内容已完整还原',
          out.mode === 'keyless' ? '无密码' : '密码保护'
        );
      }
    } catch (err) {
      hideResult();
      const code = err && err.code;
      if (code === 'PASSWORD_TOO_SHORT' || code === 'PASSWORD_REQUIRED' || code === 'FILE_TOO_LARGE' || code === 'INVALID_FORMAT' || code === 'INVALID_INPUT') {
        showAlert(err.message);
      } else if (code === 'DECRYPT_FAILED') {
        showAlert(state.detected && state.detected.mode === 'keyless'
          ? '文件已损坏或被篡改，无法直接解锁。'
          : '口令错误，或文件已损坏、被篡改。');
      } else {
        showAlert('处理失败，请重试。');
      }
    } finally {
      state.busy = false;
      el.progress.classList.add('hidden');
      updateAction();
    }
  }

  async function saveViaAndroid(result, mime) {
    const bridge = window.AndroidBridge;
    const begin = bridge.beginSave(result.fileName, mime);
    if (!begin || String(begin).indexOf('ERR:') === 0) {
      throw new Error(String(begin || '无法创建文件'));
    }
    const token = String(begin);
    try {
      const CHUNK = 256 * 1024;
      for (let offset = 0; offset < result.bytes.length; offset += CHUNK) {
        const slice = result.bytes.subarray(offset, Math.min(offset + CHUNK, result.bytes.length));
        const ok = bridge.writeChunk(token, mc.toBase64(slice));
        if (!ok) throw new Error('写入失败');
      }
      const raw = bridge.finishSave(token);
      const res = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!res || !res.ok) throw new Error((res && res.error) || '保存失败');
      el.saveNote.textContent = '已保存到「下载/moying-encryption」：' + (res.name || result.fileName);
      toast('文件已保存');
    } catch (err) {
      try { bridge.abortSave(token); } catch (_) { /* ignore */ }
      throw err;
    }
  }

  async function saveViaDesktop(result, mime) {
    const api = window.desktopAPI;
    const begin = await api.beginSave(result.fileName, mime);
    if (begin && begin.canceled) {
      el.saveNote.textContent = '已取消保存';
      return;
    }
    if (!begin || !begin.ok) throw new Error((begin && begin.error) || '无法创建文件');
    const token = begin.token;
    try {
      const CHUNK = 256 * 1024;
      for (let offset = 0; offset < result.bytes.length; offset += CHUNK) {
        const slice = result.bytes.subarray(offset, Math.min(offset + CHUNK, result.bytes.length));
        const ok = await api.writeChunk(token, mc.toBase64(slice));
        if (!ok) throw new Error('写入失败');
      }
      const res = await api.finishSave(token);
      if (!res || !res.ok) throw new Error((res && res.error) || '保存失败');
      el.saveNote.textContent = '已保存到：' + res.path;
      toast('文件已保存');
    } catch (err) {
      try { await api.abortSave(token); } catch (_) { /* ignore */ }
      throw err;
    }
  }

  async function saveResult() {
    const result = state.result;
    if (!result) return;
    const mime = result.mime || 'application/octet-stream';
    el.saveBtn.disabled = true;
    el.saveNote.textContent = '正在保存…';
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.beginSave === 'function') {
        await saveViaAndroid(result, mime);
      } else if (window.desktopAPI && typeof window.desktopAPI.beginSave === 'function') {
        await saveViaDesktop(result, mime);
      } else {
        const blob = new Blob([result.bytes], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = result.fileName;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        el.saveNote.textContent = '已交给浏览器下载：' + result.fileName;
        toast('已开始下载');
      }
    } catch (err) {
      el.saveNote.textContent = '保存失败：' + (err && err.message ? err.message : '请重试');
    } finally {
      el.saveBtn.disabled = false;
    }
  }

  /* ---------------- 文件夹拖放 ---------------- */

  function readAllEntries(reader) {
    return new Promise((resolve, reject) => {
      const all = [];
      const next = () => {
        reader.readEntries((batch) => {
          if (!batch.length) resolve(all);
          else { all.push(...batch); next(); }
        }, reject);
      };
      next();
    });
  }

  async function walkEntry(entry, prefix) {
    if (!entry) return [];
    const path = prefix ? prefix + '/' + entry.name : entry.name;
    if (entry.isFile) {
      return new Promise((resolve, reject) => {
        entry.file((file) => resolve([{ file, path }]), reject);
      });
    }
    if (entry.isDirectory) {
      const children = await readAllEntries(entry.createReader());
      const out = [];
      for (const child of children) out.push(...await walkEntry(child, path));
      return out;
    }
    return [];
  }

  async function entriesFromDrop(dataTransfer) {
    const items = dataTransfer && dataTransfer.items;
    if (items && items.length && typeof items[0].webkitGetAsEntry === 'function') {
      const roots = [];
      for (const item of Array.from(items)) {
        if (item.kind !== 'file') continue;
        const entry = item.webkitGetAsEntry();
        if (entry) roots.push(entry);
      }
      if (roots.length) {
        const out = [];
        for (const root of roots) out.push(...await walkEntry(root, ''));
        if (out.length) return out.map((x) => x.file);
      }
    }
    return dataTransfer && dataTransfer.files ? Array.from(dataTransfer.files) : [];
  }

  /* ---------------- 事件绑定 ---------------- */

  el.themeBtns.forEach((btn) => {
    btn.addEventListener('click', () => setTheme(btn.dataset.theme, true));
  });

  /* 主题滑块：点击、左右拖动实时预览、释放持久化、方向键切换 */
  (function setupThemeSwitch() {
    const sw = el.themeSwitch;
    const thumb = el.themeThumb;
    if (!sw || !thumb) return;
    const PAD = 4;
    const clamp01 = (v) => Math.min(1, Math.max(0, v));
    let drag = null;
    let suppressClick = false;

    function metrics() {
      const rect = sw.getBoundingClientRect();
      const border = Math.max(0, (rect.width - sw.clientWidth) / 2);
      const thumbW = thumb.offsetWidth;
      const max = Math.max(1, sw.clientWidth - PAD * 2 - thumbW);
      return { max, origin: rect.left + border + PAD + thumbW / 2 };
    }

    function progressAt(clientX) {
      const m = metrics();
      return clamp01((clientX - m.origin) / m.max);
    }

    function applyDrag(ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      if (!drag.moved) {
        if (Math.abs(ev.clientX - drag.startX) < 3) return;
        drag.moved = true;
        el.html.classList.add('theme-dragging');
      }
      const progress = progressAt(ev.clientX);
      drag.progress = progress;
      thumb.style.transform = `translate3d(${(progress * metrics().max).toFixed(2)}px, 0, 0)`;
      const next = progress >= 0.5 ? 'tianyi' : 'violet';
      if (next !== state.theme) setTheme(next, false);
    }

    function finishDrag(ev, cancelled) {
      if (!drag || (ev && ev.pointerId !== drag.id)) return;
      const current = drag;
      drag = null;
      window.removeEventListener('pointermove', applyDrag);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      if (!current.moved) return;
      suppressClick = true;
      const finalTheme = cancelled ? current.startTheme : (current.progress >= 0.5 ? 'tianyi' : 'violet');
      setTheme(finalTheme, !cancelled);
      thumb.style.removeProperty('transform');
      el.html.classList.remove('theme-dragging');
      setTimeout(() => { suppressClick = false; }, 80);
    }

    function onPointerUp(ev) { finishDrag(ev, false); }
    function onPointerCancel(ev) { finishDrag(ev, true); }

    sw.addEventListener('pointerdown', (ev) => {
      if (drag) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      if (ev.isPrimary === false) return;
      drag = {
        id: ev.pointerId,
        startX: ev.clientX,
        startTheme: state.theme,
        progress: state.theme === 'tianyi' ? 1 : 0,
        moved: false
      };
      window.addEventListener('pointermove', applyDrag);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
    });

    sw.addEventListener('click', (ev) => {
      if (suppressClick) {
        suppressClick = false;
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      if (ev.target.closest('.theme-btn')) return;
      setTheme(progressAt(ev.clientX) >= 0.5 ? 'tianyi' : 'violet', true);
    }, true);

    sw.addEventListener('keydown', (ev) => {
      let next = null;
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' || ev.key === 'Home') next = 'violet';
      else if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown' || ev.key === 'End') next = 'tianyi';
      if (!next) return;
      ev.preventDefault();
      setTheme(next, true);
      const btn = el.themeBtns.find((b) => b.dataset.theme === next);
      if (btn) btn.focus({ preventScroll: true });
    });

    window.addEventListener('blur', () => finishDrag(null, true));
  })();

  document.querySelectorAll('.seg').forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });

  [el.secKeyless, el.secPassword].forEach((btn) => {
    btn.addEventListener('click', () => setSecurity(btn.dataset.sec));
  });

  el.dropzone.addEventListener('click', (event) => {
    if (event.target.closest('#clear-file')) return;
    if (!state.entries.length) el.fileInput.click();
  });
  el.dropzone.addEventListener('keydown', (event) => {
    if (event.target !== el.dropzone) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!state.entries.length) el.fileInput.click();
    }
  });
  el.fileInput.addEventListener('change', () => {
    const files = el.fileInput.files;
    if (files && files.length) handleFiles(state.mode === 'decrypt' ? [files[0]] : files);
  });
  el.clearFile.addEventListener('click', (event) => {
    event.stopPropagation();
    hideAlert();
    clearFile();
  });

  ['dragenter', 'dragover'].forEach((type) => {
    el.dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!state.busy) el.dropzone.classList.add('dragover');
    });
  });
  ['dragleave', 'dragend'].forEach((type) => {
    el.dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      el.dropzone.classList.remove('dragover');
    });
  });
  el.dropzone.addEventListener('drop', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    el.dropzone.classList.remove('dragover');
    if (state.busy) return;
    try {
      const files = await entriesFromDrop(event.dataTransfer);
      if (files.length) handleFiles(state.mode === 'decrypt' ? [files[0]] : files);
    } catch (_) {
      showAlert('无法读取拖入的文件，请重试或点击选择。');
    }
  });
  window.addEventListener('dragover', (event) => event.preventDefault());
  window.addEventListener('drop', (event) => event.preventDefault());

  el.password.addEventListener('input', () => {
    updateStrength();
    hideResult();
    updateAction();
  });

  el.togglePw.addEventListener('click', () => {
    state.pwVisible = !state.pwVisible;
    updateEye();
  });

  el.genPw.addEventListener('click', async () => {
    const pw = mc.generatePassword(20);
    el.password.value = pw;
    el.password.type = 'text';
    state.pwVisible = true;
    updateEye();
    updateStrength();
    el.copyPw.classList.remove('hidden');
    hideResult();
    hideAlert();
    updateAction();
    const ok = await copyText(pw);
    toast(ok ? '已生成并复制 20 位强密码，请妥善保存' : '已生成 20 位强密码，请点击“复制密码”保存');
  });

  el.copyPw.addEventListener('click', async () => {
    if (!el.password.value) return;
    const ok = await copyText(el.password.value);
    toast(ok ? '密码已复制' : '复制失败，请手动选择复制');
  });

  el.actionBtn.addEventListener('click', doAction);
  el.saveBtn.addEventListener('click', saveResult);

  /* ---------------- 初始化 ---------------- */

  let savedTheme = 'violet';
  try {
    const stored = localStorage.getItem('moying-encryption-theme');
    if (stored === 'tianyi' || stored === 'violet') savedTheme = stored;
  } catch (_) { /* 忽略 */ }
  setTheme(savedTheme, false);
  updateStrength();
  updateEye();
  updateSecurityUI();
  updateAction();

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && document.querySelector('link[rel="manifest"]')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();