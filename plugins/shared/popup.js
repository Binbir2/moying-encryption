(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const mc = window.MoyingEncryptionCore;
  const encrypting = document.body.dataset.mode !== 'decrypt';

  const el = {
    html: document.documentElement,
    tagline: $('tagline'),
    themeSwitch: $('theme-switch'),
    themeThumb: document.querySelector('.theme-thumb'),
    themeBtns: Array.from(document.querySelectorAll('.theme-btn')),
    dropzone: $('dropzone'), dropEmpty: $('drop-empty'), dropTitle: $('drop-title'), dropSub: $('drop-sub'),
    fileInput: $('file-input'), fileChip: $('file-chip'), fileType: $('file-type'), fileName: $('file-name'), fileSize: $('file-size'), clearFile: $('clear-file'),
    securityPanel: $('security-panel'), securitySwitch: $('security-switch'), secKeyless: $('sec-keyless'), secPassword: $('sec-password'),
    modeBadge: $('mode-badge'), keylessCollapse: $('keyless-collapse'), passwordCollapse: $('password-collapse'),
    securityStatus: $('security-status'), securityStatusTitle: $('security-status-title'), securityStatusSub: $('security-status-sub'),
    password: $('password'), pwStrength: $('pw-strength'), strengthFill: $('strength-fill'), togglePw: $('toggle-pw'), eyeOpen: $('eye-open'), eyeClosed: $('eye-closed'),
    genPw: $('gen-pw'), decoyRow: $('decoy-row'), decoyToggle: $('decoy-toggle'),
    actionBtn: $('action-btn'), actionLabel: $('action-label'), progress: $('progress'), progressText: $('progress-text'), alert: $('alert'),
    result: $('result'), resultTitle: $('result-title'), resultSub: $('result-sub'), resultMode: $('result-mode'), recipeCaption: $('recipe-caption'), recipeChain: $('recipe-chain'),
    saveBtn: $('save-btn'), saveNote: $('save-note'), toast: $('toast')
  };

  const state = { security: 'keyless', files: [], detected: null, busy: false, pwVisible: false, result: null, fileEpoch: 0, theme: 'violet' };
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

  function setTheme(theme, persist) {
    const next = theme === 'tianyi' ? 'tianyi' : 'violet';
    state.theme = next;
    el.html.dataset.theme = next;
    if (el.themeSwitch) el.themeSwitch.style.setProperty('--idx', next === 'tianyi' ? '1' : '0');
    el.themeBtns.forEach((btn) => {
      const active = btn.dataset.theme === next;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    if (persist) {
      try { localStorage.setItem('moying-encryption-theme', next); } catch (_) { /* 忽略 */ }
    }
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

  function updateSecurityUI() {
    const pwLen = Array.from(el.password.value).length;
    if (encrypting) {
      const isPw = state.security === 'password';
      el.securityPanel.classList.remove('hidden');
      el.securityStatus.classList.add('hidden');
      el.decoyRow.classList.remove('hidden');
      el.keylessCollapse.classList.toggle('is-collapsed', isPw);
      el.passwordCollapse.classList.toggle('is-collapsed', !isPw);
      el.password.disabled = !isPw;
      el.modeBadge.textContent = isPw ? '密码保护 · 60 万次派生' : 'v2 · 即开即解';
      el.securitySwitch.style.setProperty('--idx', isPw ? '1' : '0');
      el.secKeyless.classList.toggle('active', !isPw);
      el.secPassword.classList.toggle('active', isPw);
      el.secKeyless.setAttribute('aria-checked', String(!isPw));
      el.secPassword.setAttribute('aria-checked', String(isPw));
      el.password.placeholder = '至少 8 位，建议 16 位以上';
    } else {
      el.securityPanel.classList.add('hidden');
      el.decoyRow.classList.add('hidden');
      const detected = state.detected;
      if (!detected) {
        el.securityStatus.classList.add('hidden');
        el.passwordCollapse.classList.add('is-collapsed');
        el.password.disabled = true;
        return;
      }
      const needPw = detected.mode === 'password';
      el.securityStatus.classList.remove('hidden');
      el.securityStatusTitle.textContent = needPw ? '此文件受密码保护' : '无需密码，可直接解锁';
      el.securityStatusSub.textContent = needPw
        ? '密码密文 · 输入加密时的口令后解密'
        : '无密码密文 · 点击“开始解密”即可还原文件';
      el.passwordCollapse.classList.toggle('is-collapsed', !needPw);
      el.password.disabled = !needPw;
      el.password.placeholder = '输入加密时使用的口令';
    }
  }

  function updateAction() {
    const len = Array.from(el.password.value).length;
    let ready;
    if (encrypting) {
      ready = state.files.length > 0 && (state.security === 'keyless' || len >= mc.MIN_PASSWORD_LENGTH);
    } else {
      ready = !!state.detected && (state.detected.mode === 'keyless' || len >= mc.MIN_PASSWORD_LENGTH);
    }
    el.actionBtn.disabled = state.busy || !ready;
  }

  function extLabel(name) {
    const s = String(name || '');
    const i = s.lastIndexOf('.');
    if (i <= 0 || i === s.length - 1) return 'FILE';
    const ext = s.slice(i + 1).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    return ext ? ext.slice(0, 4) : 'FILE';
  }

  function clearFile() {
    state.fileEpoch++;
    state.files = [];
    state.detected = null;
    el.fileInput.value = '';
    el.dropzone.classList.remove('has-file', 'dragover');
    el.dropEmpty.classList.remove('hidden');
    el.fileChip.classList.add('hidden');
    hideResult();
    updateSecurityUI();
    updateAction();
  }

  function showFileChip(type, name, sub) {
    el.fileType.textContent = type;
    el.fileName.textContent = name;
    el.fileSize.textContent = sub;
    el.dropzone.classList.add('has-file');
    el.dropEmpty.classList.add('hidden');
    el.fileChip.classList.remove('hidden');
  }

  async function handleFiles(list) {
    if (state.busy) return;
    const entries = Array.from(list || []);
    if (!entries.length) return;
    const epoch = ++state.fileEpoch;
    hideAlert();
    hideResult();

    if (!encrypting) {
      const file = entries[0];
      if (file.size < 26) { showAlert('这不是有效的末影·Encryption 加密文件（.mxc）。'); clearFile(); return; }
      const probeLen = Math.min(file.size, 8 + mc.MAX_HEADER_BYTES + 16);
      let info;
      try {
        const head = new Uint8Array(await file.slice(0, probeLen).arrayBuffer());
        if (epoch !== state.fileEpoch) return;
        if (!mc.isContainer(head)) { showAlert('请选择由末影·Encryption 生成的加密文件（.mxc）。'); clearFile(); return; }
        info = mc.inspectContainer(head);
      } catch (_) {
        if (epoch === state.fileEpoch) { showAlert('文件头损坏，或不是有效的末影·Encryption 加密文件。'); clearFile(); }
        return;
      }
      state.files = [file];
      state.detected = { mode: info.mode, version: info.version };
      showFileChip('MXC', file.name || '未命名文件', mc.formatBytes(file.size) + ' · 末影·Encryption v' + info.version + ' 密文');
      updateSecurityUI();
      updateAction();
      return;
    }

    if (entries.length > 200) { showAlert('一次最多打包 200 个文件。'); clearFile(); return; }
    let total = 0;
    for (const file of entries) {
      if (file.size > mc.MAX_FILE_BYTES) {
        showAlert('文件「' + file.name + '」过大：单个文件上限为 ' + Math.round(mc.MAX_FILE_BYTES / 1024 / 1024) + ' MB。');
        clearFile();
        return;
      }
      total += file.size;
    }
    if (total > mc.MAX_FILE_BYTES) { showAlert('所选文件总大小超过上限 ' + Math.round(mc.MAX_FILE_BYTES / 1024 / 1024) + ' MB。'); clearFile(); return; }

    state.files = entries;
    state.detected = null;
    if (entries.length === 1) {
      const file = entries[0];
      showFileChip(extLabel(file.name), file.name || '未命名文件', mc.formatBytes(file.size) + ' · 将原样加密');
    } else {
      showFileChip('ZIP', entries.length + ' 个文件 · 将自动打包为 ZIP', mc.formatBytes(total) + ' · 共 ' + entries.length + ' 项');
    }
    updateSecurityUI();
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

  function stampNow() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }

  async function buildPayload() {
    if (state.files.length === 1) {
      const file = state.files[0];
      return { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name || 'file', packed: 0 };
    }
    const zipEntries = [];
    for (const file of state.files) {
      zipEntries.push({ name: file.name || 'file', bytes: new Uint8Array(await file.arrayBuffer()) });
    }
    const zip = await mc.createZip(zipEntries);
    return { bytes: zip, name: 'moying-encryption-archive-' + stampNow() + '.zip', packed: state.files.length };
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

  async function doAction() {
    if (state.busy) return;
    if (!state.files.length) { showAlert(encrypting ? '请先选择要加密的文件。' : '请先选择 .mxc 加密文件。'); return; }
    const pw = el.password.value;
    if (encrypting) {
      if (state.security === 'password' && Array.from(pw).length < mc.MIN_PASSWORD_LENGTH) {
        showAlert('密码至少需要 ' + mc.MIN_PASSWORD_LENGTH + ' 位。');
        return;
      }
    } else {
      if (!state.detected) { showAlert('请先选择有效的末影·Encryption 加密文件。'); return; }
      if (state.detected.mode === 'password' && Array.from(pw).length < mc.MIN_PASSWORD_LENGTH) {
        showAlert('请输入正确的访问口令（至少 ' + mc.MIN_PASSWORD_LENGTH + ' 位）。');
        return;
      }
    }

    state.busy = true;
    hideAlert();
    hideResult();
    el.actionBtn.disabled = true;
    el.progressText.textContent = encrypting
      ? (state.files.length > 1 ? '正在打包文件并生成随机配方…' : '正在生成随机配方并加密…')
      : '正在校验并还原文件…';
    el.progress.classList.remove('hidden');

    try {
      await new Promise((r) => setTimeout(r, 20));
      if (encrypting) {
        const payload = await buildPayload();
        const keyless = state.security === 'keyless';
        const out = await mc.encryptFile(payload.bytes, payload.name, keyless ? null : pw, {
          decoy: el.decoyToggle.checked,
          mode: keyless ? 'keyless' : 'password'
        });
        state.result = { bytes: out.bytes, fileName: out.fileName, mime: 'application/octet-stream' };
        el.resultTitle.textContent = '加密完成';
        const parts = [out.fileName, mc.formatBytes(out.bytes.length)];
        if (payload.packed) parts.push('已打包 ' + payload.packed + ' 个文件');
        el.resultSub.textContent = parts.join(' · ');
        el.resultMode.textContent = keyless ? '无密码' : '密码保护';
        el.recipeCaption.textContent = keyless
          ? '本次随机生成的配方（密钥分片随密文封装，可直接解锁）'
          : '本次口令生成的随机配方（依次变换后交由 AES-256-GCM 加密）';
        renderRecipe(out.recipe);
      } else {
        const input = new Uint8Array(await state.files[0].arrayBuffer());
        const needPw = state.detected.mode === 'password';
        const out = await mc.decryptFile(input, needPw ? pw : undefined);
        state.result = { bytes: out.bytes, fileName: out.fileName, mime: 'application/octet-stream' };
        el.resultTitle.textContent = '解密完成';
        el.resultSub.textContent = out.fileName + ' · ' + mc.formatBytes(out.bytes.length) + ' · 完整性校验通过';
        el.resultMode.textContent = out.mode === 'keyless' ? '无密码' : '密码保护';
        el.recipeCaption.textContent = out.mode === 'keyless'
          ? '无需密码 · 随机配方与内容已完整还原'
          : '口令已验证 · 随机配方与内容已完整还原';
        renderRecipe(out.recipe);
      }
      el.result.classList.remove('hidden');
    } catch (err) {
      hideResult();
      const code = err && err.code;
      if (code === 'PASSWORD_TOO_SHORT' || code === 'PASSWORD_REQUIRED' || code === 'FILE_TOO_LARGE' || code === 'INVALID_FORMAT' || code === 'INVALID_INPUT') {
        showAlert(err.message);
      } else if (code === 'DECRYPT_FAILED') {
        showAlert(!encrypting && state.detected && state.detected.mode === 'keyless'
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
    } catch (_) {
      el.saveNote.textContent = '下载失败，请重试';
    }
  }

  /* ---------------- 模式文案 ---------------- */
  if (encrypting) {
    document.title = '末影·Encryption 加密';
    el.tagline.textContent = '双模式本地加密 · 无需上传';
    el.dropTitle.textContent = '拖入文件，或点击选择';
    el.dropSub.textContent = '支持压缩包与任意格式 · 可多选自动打包 ZIP';
    el.actionLabel.textContent = '开始加密';
    el.fileInput.multiple = true;
    el.fileInput.accept = '';
  } else {
    document.title = '末影·Encryption 解密';
    el.tagline.textContent = '自动识别密文 · 无密码直接解锁';
    el.dropTitle.textContent = '拖入 .mxc 加密文件';
    el.dropSub.textContent = '无密码文件直接解开 · 密码文件输入口令';
    el.actionLabel.textContent = '开始解密';
    el.fileInput.accept = '.mxc,application/octet-stream';
    el.decoyToggle.checked = false;
  }

  /* ---------------- 事件绑定 ---------------- */
  el.themeBtns.forEach((btn) => {
    btn.addEventListener('click', () => setTheme(btn.dataset.theme, true));
  });
  window.addEventListener('storage', (e) => {
    if (e.key === 'moying-encryption-theme') setTheme(e.newValue, false);
  });

  /* 主题滑块：点击、左右拖动实时预览、释放持久化、方向键切换 */
  (function setupThemeSwitch() {
    const sw = el.themeSwitch;
    const thumb = el.themeThumb;
    if (!sw || !thumb) return;
    const PAD = 3;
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
  [el.secKeyless, el.secPassword].forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.busy) return;
      state.security = btn.dataset.sec === 'password' ? 'password' : 'keyless';
      hideAlert();
      hideResult();
      updateSecurityUI();
      updateAction();
    });
  });

  el.dropzone.addEventListener('click', (e) => {
    if (e.target.closest('#clear-file')) return;
    if (!state.files.length) el.fileInput.click();
  });
  el.dropzone.addEventListener('keydown', (e) => {
    if (e.target !== el.dropzone) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!state.files.length) el.fileInput.click(); }
  });
  el.fileInput.addEventListener('change', () => {
    const files = el.fileInput.files;
    if (files && files.length) handleFiles(encrypting ? files : [files[0]]);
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
    if (state.busy) return;
    const files = e.dataTransfer && e.dataTransfer.files;
    if (files && files.length) handleFiles(encrypting ? files : [files[0]]);
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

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
    hideResult();
    hideAlert();
    updateAction();
    const copied = await copyText(pw);
    toast(copied ? '已生成并复制 20 位强密码，请妥善保存' : '已生成 20 位强密码，请复制保存');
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
})();