(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const mc = window.MixCipherCore;
  const mode = document.body.dataset.mode === 'decrypt' ? 'decrypt' : 'encrypt';
  const encrypting = mode === 'encrypt';

  const el = {
    title: $('title'), tagline: $('tagline'),
    dropzone: $('dropzone'), dropEmpty: $('drop-empty'), dropTitle: $('drop-title'), dropSub: $('drop-sub'),
    fileInput: $('file-input'), fileChip: $('file-chip'), fileType: $('file-type'), fileName: $('file-name'), fileSize: $('file-size'), clearFile: $('clear-file'),
    password: $('password'), pwStrength: $('pw-strength'), strengthFill: $('strength-fill'), togglePw: $('toggle-pw'), eyeOpen: $('eye-open'), eyeClosed: $('eye-closed'),
    genPw: $('gen-pw'), decoyRow: $('decoy-row'), decoyToggle: $('decoy-toggle'),
    actionBtn: $('action-btn'), actionLabel: $('action-label'), progress: $('progress'), progressText: $('progress-text'), alert: $('alert'),
    result: $('result'), resultTitle: $('result-title'), resultSub: $('result-sub'), recipeCaption: $('recipe-caption'), recipeChain: $('recipe-chain'),
    saveBtn: $('save-btn'), saveNote: $('save-note'), toast: $('toast')
  };

  const state = { file: null, busy: false, pwVisible: false, result: null, fileEpoch: 0 };
  let toastTimer = 0;

  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2200);
  }
  function showAlert(message) { el.alert.textContent = message; el.alert.classList.remove('hidden'); }
  function hideAlert() { el.alert.textContent = ''; el.alert.classList.add('hidden'); }
  function hideResult() { el.result.classList.add('hidden'); el.saveNote.textContent = ''; state.result = null; }

  function extLabel(name) {
    const s = String(name || '');
    const i = s.lastIndexOf('.');
    if (i <= 0 || i === s.length - 1) return 'FILE';
    const ext = s.slice(i + 1).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    return ext ? ext.slice(0, 4) : 'FILE';
  }

  function updateAction() {
    const len = Array.from(el.password.value).length;
    el.actionBtn.disabled = state.busy || !state.file || len < mc.MIN_PASSWORD_LENGTH;
  }
  function updateStrength() {
    const s = mc.passwordStrength(el.password.value);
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
    state.file = null;
    el.fileInput.value = '';
    el.dropzone.classList.remove('has-file', 'dragover');
    el.dropEmpty.classList.remove('hidden');
    el.fileChip.classList.add('hidden');
    hideResult();
    updateAction();
  }

  async function handleFile(file) {
    if (!file || state.busy) return;
    const epoch = ++state.fileEpoch;
    hideAlert();
    hideResult();
    if (file.size > mc.MAX_FILE_BYTES) {
      showAlert('文件过大：单个文件上限 ' + Math.round(mc.MAX_FILE_BYTES / 1024 / 1024) + ' MB。');
      clearFile();
      return;
    }
    if (!encrypting) {
      if (file.size < 26) { showAlert('这不是有效的 MixCipher 加密文件（.mxc）。'); return; }
      let head;
      try { head = new Uint8Array(await file.slice(0, 4).arrayBuffer()); } catch (_) { showAlert('无法读取该文件。'); return; }
      if (epoch !== state.fileEpoch) return;
      if (!(head[0] === 0x4d && head[1] === 0x58 && head[2] === 0x43 && head[3] === 0x31)) {
        showAlert('请选择由 MixCipher 生成的加密文件（.mxc）。');
        return;
      }
    }
    state.file = file;
    el.fileName.textContent = file.name || '未命名文件';
    el.fileSize.textContent = mc.formatBytes(file.size) + (encrypting ? '' : ' · MixCipher 密文');
    el.fileType.textContent = encrypting ? extLabel(file.name) : 'MXC';
    el.dropzone.classList.add('has-file');
    el.dropEmpty.classList.add('hidden');
    el.fileChip.classList.remove('hidden');
    updateAction();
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

  async function doAction() {
    if (state.busy) return;
    if (!state.file) { showAlert('请先选择文件。'); return; }
    const password = el.password.value;
    if (Array.from(password).length < mc.MIN_PASSWORD_LENGTH) { showAlert('密码至少需要 ' + mc.MIN_PASSWORD_LENGTH + ' 位。'); return; }

    state.busy = true;
    hideAlert();
    hideResult();
    el.actionBtn.disabled = true;
    el.progressText.textContent = encrypting ? '正在派生配方并加密…' : '正在派生配方并校验…';
    el.progress.classList.remove('hidden');

    try {
      await new Promise((r) => setTimeout(r, 20));
      const input = new Uint8Array(await state.file.arrayBuffer());
      if (encrypting) {
        const out = await mc.encryptFile(input, state.file.name || 'file', password, { decoy: el.decoyToggle.checked });
        state.result = { bytes: out.bytes, fileName: out.fileName, mime: 'application/octet-stream' };
        el.resultTitle.textContent = '加密完成';
        el.resultSub.textContent = out.fileName + ' · ' + mc.formatBytes(out.bytes.length);
        el.recipeCaption.textContent = '真实配方（逐层变换后交由 AES-256-GCM 加密）';
        renderRecipe(out.recipe);
      } else {
        const out = await mc.decryptFile(input, password);
        state.result = { bytes: out.bytes, fileName: out.fileName, mime: 'application/octet-stream' };
        el.resultTitle.textContent = '解密完成';
        el.resultSub.textContent = out.fileName + ' · ' + mc.formatBytes(out.bytes.length) + ' · 校验通过';
        el.recipeCaption.textContent = '口令还原出的配方（与加密时一致）';
        renderRecipe(out.recipe);
      }
      el.result.classList.remove('hidden');
    } catch (err) {
      hideResult();
      const code = err && err.code;
      if (code === 'PASSWORD_TOO_SHORT' || code === 'FILE_TOO_LARGE' || code === 'INVALID_FORMAT') showAlert(err.message);
      else if (code === 'DECRYPT_FAILED') showAlert('口令错误，或文件已损坏、被篡改。');
      else showAlert('处理失败，请重试。');
    } finally {
      state.busy = false;
      el.progress.classList.add('hidden');
      updateAction();
    }
  }

  function saveResult() {
    const result = state.result;
    if (!result) return;
    try {
      const blob = new Blob([result.bytes], { type: result.mime || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.fileName;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
      el.saveNote.textContent = '已交给浏览器下载：' + result.fileName;
      toast('已开始下载');
    } catch (err) {
      el.saveNote.textContent = '下载失败，请重试';
    }
  }

  /* 初始化文案 */
  if (encrypting) {
    document.title = 'MixCipher 加密';
    el.title.textContent = 'MixCipher 加密';
    el.tagline.textContent = '口令决定配方 · 生成 .mxc 文件';
    el.dropTitle.textContent = '选择要加密的文件';
    el.dropSub.textContent = '点击选择 · 单文件 ≤ 128 MB';
    el.actionLabel.textContent = '开始加密';
    el.password.placeholder = '至少 8 位，建议 16 位以上';
    el.fileInput.accept = '';
  } else {
    document.title = 'MixCipher 解密';
    el.title.textContent = 'MixCipher 解密';
    el.tagline.textContent = '输入同一口令 · 还原文件';
    el.dropTitle.textContent = '选择 .mxc 加密文件';
    el.dropSub.textContent = '点击选择 · 需在同一插件/应用加密';
    el.actionLabel.textContent = '开始解密';
    el.password.placeholder = '输入加密时使用的口令';
    el.password.autocomplete = 'current-password';
    el.fileInput.accept = '.mxc,application/octet-stream';
    el.decoyRow.classList.add('hidden');
  }

  /* 事件 */
  el.dropzone.addEventListener('click', (e) => {
    if (e.target.closest('#clear-file')) return;
    if (!state.file) el.fileInput.click();
  });
  el.dropzone.addEventListener('keydown', (e) => {
    if (e.target !== el.dropzone) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!state.file) el.fileInput.click(); }
  });
  el.fileInput.addEventListener('change', () => {
    const f = el.fileInput.files && el.fileInput.files[0];
    if (f) handleFile(f);
  });
  el.clearFile.addEventListener('click', (e) => { e.stopPropagation(); hideAlert(); clearFile(); });
  ['dragenter', 'dragover'].forEach((type) => el.dropzone.addEventListener(type, (e) => {
    e.preventDefault(); e.stopPropagation(); if (!state.busy) el.dropzone.classList.add('dragover');
  }));
  ['dragleave', 'dragend'].forEach((type) => el.dropzone.addEventListener(type, (e) => {
    e.preventDefault(); el.dropzone.classList.remove('dragover');
  }));
  el.dropzone.addEventListener('drop', (e) => {
    e.preventDefault(); e.stopPropagation(); el.dropzone.classList.remove('dragover');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handleFile(f);
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  el.password.addEventListener('input', () => { updateStrength(); hideResult(); updateAction(); });
  el.togglePw.addEventListener('click', () => { state.pwVisible = !state.pwVisible; updateEye(); });
  el.genPw.addEventListener('click', () => {
    const pw = mc.generatePassword(20);
    el.password.value = pw;
    el.password.type = 'text';
    state.pwVisible = true;
    updateEye(); updateStrength(); hideResult(); hideAlert(); updateAction();
    toast('已生成 20 位强密码，请复制保存');
  });
  el.actionBtn.addEventListener('click', doAction);
  el.saveBtn.addEventListener('click', saveResult);

  updateStrength();
  updateEye();
  updateAction();
})();