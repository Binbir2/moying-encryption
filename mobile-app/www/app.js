(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const mc = window.MixCipherCore;

  const el = {
    tabEncrypt: $('tab-encrypt'),
    tabDecrypt: $('tab-decrypt'),
    segmented: document.querySelector('.segmented'),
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
    file: null,
    busy: false,
    pwVisible: false,
    result: null,
    fileEpoch: 0
  };

  let toastTimer = 0;
  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2400);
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
      zip: 'application/zip', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    };
    return map[ext] || 'application/octet-stream';
  }

  function updateAction() {
    const length = Array.from(el.password.value).length;
    const can = !state.busy && !!state.file && length >= mc.MIN_PASSWORD_LENGTH;
    el.actionBtn.disabled = !can;
  }

  function updateStrength() {
    const value = el.password.value;
    const s = mc.passwordStrength(value);
    el.pwStrength.textContent = s.length ? s.label + ' · ' + s.length + ' 位' : '未输入';
    el.pwStrength.className = 'strength' + (s.length ? ' s' + s.score : '');
    el.strengthFill.className = s.length ? 's' + s.score : '';
    const fill = s.length ? (s.score + 1) / 5 : 0;
    el.strengthFill.style.transform = 'scaleX(' + fill + ')';
  }

  function updateEye() {
    el.password.type = state.pwVisible ? 'text' : 'password';
    el.eyeOpen.classList.toggle('hidden', state.pwVisible);
    el.eyeClosed.classList.toggle('hidden', !state.pwVisible);
    el.togglePw.setAttribute('aria-label', state.pwVisible ? '隐藏密码' : '显示密码');
  }

  function clearFile() {
    state.fileEpoch++;
    state.file = null;
    el.fileInput.value = '';
    el.dropzone.classList.remove('has-file', 'dragover');
    el.dropEmpty.classList.remove('hidden');
    el.fileChip.classList.add('hidden');
    el.fileName.textContent = '';
    el.fileSize.textContent = '';
    hideResult();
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
    el.segmented.classList.toggle('is-decrypt', !encrypting);
    el.actionLabel.textContent = encrypting ? '开始加密' : '开始解密';
    el.dropTitle.textContent = encrypting ? '点击选择或拖入要加密的文件' : '点击选择或拖入 .mxc 加密文件';
    el.dropSub.textContent = encrypting
      ? '文件只在本机处理，不会上传 · 单个文件上限 128 MB'
      : '输入加密时使用的同一个口令，才能还原文件与配方';
    el.password.placeholder = encrypting ? '至少 8 位，建议 16 位以上' : '输入加密时使用的口令';
    el.password.autocomplete = encrypting ? 'new-password' : 'current-password';
    el.decoyField.classList.toggle('hidden', !encrypting);
    el.fileInput.accept = encrypting ? '' : '.mxc,application/octet-stream';
    hideAlert();
    clearFile();
  }

  async function handleFile(file) {
    if (!file || state.busy) return;
    const epoch = ++state.fileEpoch;
    hideAlert();
    hideResult();

    if (file.size > mc.MAX_FILE_BYTES) {
      showAlert('文件过大：单个文件上限为 ' + Math.round(mc.MAX_FILE_BYTES / 1024 / 1024) + ' MB。');
      clearFile();
      return;
    }

    if (state.mode === 'decrypt') {
      if (file.size < 26) {
        showAlert('这不是有效的 MixCipher 加密文件（.mxc）。');
        return;
      }
      let head;
      try {
        head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      } catch (_) {
        if (epoch === state.fileEpoch) showAlert('无法读取该文件，请重试。');
        return;
      }
      if (epoch !== state.fileEpoch) return;
      if (!(head[0] === 0x4d && head[1] === 0x58 && head[2] === 0x43 && head[3] === 0x31)) {
        showAlert('请选择由 MixCipher 生成的加密文件（.mxc）。');
        return;
      }
    }

    state.file = file;
    el.fileName.textContent = file.name || '未命名文件';
    el.fileSize.textContent = mc.formatBytes(file.size) + (state.mode === 'decrypt' ? ' · MixCipher 密文' : '');
    el.fileType.textContent = state.mode === 'decrypt' ? 'MXC' : extLabel(file.name);
    el.dropzone.classList.add('has-file');
    el.dropEmpty.classList.add('hidden');
    el.fileChip.classList.remove('hidden');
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

  function showResult(title, subtitle, recipe, caption) {
    el.resultTitle.textContent = title;
    el.resultSub.textContent = subtitle;
    el.recipeCaption.textContent = caption;
    renderRecipe(recipe);
    el.result.classList.remove('hidden');
  }

  async function doAction() {
    if (state.busy) return;
    if (!state.file) {
      showAlert('请先选择文件。');
      return;
    }
    const password = el.password.value;
    if (Array.from(password).length < mc.MIN_PASSWORD_LENGTH) {
      showAlert('密码至少需要 ' + mc.MIN_PASSWORD_LENGTH + ' 位。');
      return;
    }

    const mode = state.mode;
    const file = state.file;
    const decoy = el.decoyToggle.checked;

    state.busy = true;
    hideAlert();
    hideResult();
    el.actionBtn.disabled = true;
    el.progressText.textContent = mode === 'encrypt' ? '正在派生配方并加密…' : '正在派生配方并校验…';
    el.progress.classList.remove('hidden');

    try {
      await new Promise((resolve) => setTimeout(resolve, 20));
      const inputBytes = new Uint8Array(await file.arrayBuffer());

      if (mode === 'encrypt') {
        const out = await mc.encryptFile(inputBytes, file.name || 'file', password, { decoy });
        state.result = {
          kind: 'encrypt',
          bytes: out.bytes,
          fileName: out.fileName,
          recipe: out.recipe,
          mime: 'application/octet-stream'
        };
        showResult(
          '加密完成',
          out.fileName + ' · ' + mc.formatBytes(out.bytes.length),
          out.recipe,
          '本次口令生成的真实配方（依次变换后交由 AES-256-GCM 加密）'
        );
      } else {
        const out = await mc.decryptFile(inputBytes, password);
        state.result = {
          kind: 'decrypt',
          bytes: out.bytes,
          fileName: out.fileName,
          recipe: out.recipe,
          mime: guessMime(out.fileName)
        };
        showResult(
          '解密完成',
          out.fileName + ' · ' + mc.formatBytes(out.bytes.length) + ' · 校验通过',
          out.recipe,
          '口令还原出的配方（与加密时完全一致）'
        );
      }
    } catch (err) {
      hideResult();
      const code = err && err.code;
      if (code === 'PASSWORD_TOO_SHORT' || code === 'FILE_TOO_LARGE' || code === 'INVALID_FORMAT') {
        showAlert(err.message);
      } else if (code === 'DECRYPT_FAILED') {
        showAlert('口令错误，或文件已损坏、被篡改。');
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
      el.saveNote.textContent = '已保存到「下载/MixCipher」：' + (res.name || result.fileName);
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

  /* ---------------- 事件绑定 ---------------- */

  document.querySelectorAll('.seg').forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });

  el.dropzone.addEventListener('click', (event) => {
    if (event.target.closest('#clear-file')) return;
    if (!state.file) el.fileInput.click();
  });
  el.dropzone.addEventListener('keydown', (event) => {
    if (event.target !== el.dropzone) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!state.file) el.fileInput.click();
    }
  });
  el.fileInput.addEventListener('change', () => {
    const file = el.fileInput.files && el.fileInput.files[0];
    if (file) handleFile(file);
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
  el.dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    event.stopPropagation();
    el.dropzone.classList.remove('dragover');
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) handleFile(file);
  });
  // 防止文件拖到页面其他位置时浏览器直接打开文件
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

  updateStrength();
  updateEye();
  updateAction();

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && document.querySelector('link[rel="manifest"]')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();