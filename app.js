(() => {
  'use strict';

  const STORE = 'timetable.v1';
  const COLORS = [
    { id: 'blue', hex: '#3b6fe0' },
    { id: 'teal', hex: '#0f9d94' },
    { id: 'green', hex: '#2f9e5f' },
    { id: 'amber', hex: '#c98a12' },
    { id: 'orange', hex: '#d9663a' },
    { id: 'pink', hex: '#cf4f8a' },
    { id: 'purple', hex: '#7b57d4' },
    { id: 'slate', hex: '#5b7083' }
  ];
  const HEX = Object.fromEntries(COLORS.map(c => [c.id, c.hex]));
  const DAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

  const defaultState = () => ({ courses: [], settings: { weeks: 20, periods: 12, theme: 'auto' }, currentWeek: 1 });

  const SAMPLE = [
    { name: '高等数学', room: '教A201', teacher: '王老师', day: 0, start: 1, span: 2, weeks: '1-16', color: 'blue' },
    { name: '程序设计基础', room: '实验楼B302', teacher: '李老师', day: 0, start: 5, span: 2, weeks: '1-16', color: 'teal' },
    { name: '大学英语', room: '教C104', teacher: '刘老师', day: 1, start: 3, span: 2, weeks: '1-16', color: 'amber' },
    { name: '线性代数', room: '教A203', teacher: '赵老师', day: 2, start: 1, span: 2, weeks: '1-16', color: 'purple' },
    { name: '中国近现代史纲要', room: '教D101', teacher: '孙老师', day: 2, start: 5, span: 2, weeks: '1-8', color: 'orange' },
    { name: '大学体育', room: '田径场', teacher: '周老师', day: 3, start: 3, span: 2, weeks: '1-16', color: 'green' },
    { name: '程序设计基础', room: '教A302', teacher: '李老师', day: 4, start: 1, span: 2, weeks: '1-16', color: 'teal' },
    { name: '大学生心理健康', room: '教D202', teacher: '陈老师', day: 4, start: 5, span: 2, weeks: '1-8,10-16', color: 'pink' }
  ];

  // ---------- 工具 ----------
  const $ = id => document.getElementById(id);
  const clampInt = (v, min, max, fallback) => {
    const n = parseInt(v, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  const uid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // 周次解析：支持 1-16、1-8,10-16，以及单双周后缀 1-16单周 / 2-16双周（也识别 单/双/odd/even）
  // 后缀只作用于它所在的那一段：1-8,10-16单周 = 1-8 全周 + 10-16 单周
  function parseWeeks(text, max) {
    const set = new Set();
    if (!text) return set;
    const raw = String(text).replace(/\s+/g, '').toLowerCase();
    raw.split(/[,，、;；]+/).forEach(part => {
      if (!part) return;
      const m = part.match(/^(\d{1,2})(?:[-~—－到至](\d{1,2}))?(单周?|双周?|odd|even)?$/);
      if (!m) return;
      let a = +m[1];
      let b = m[2] ? +m[2] : a;
      if (a > b) { const t = a; a = b; b = t; }
      a = Math.max(1, a);
      b = Math.min(max, b);
      const suffix = m[3] || '';
      let mode = 0; // 0 不限，1 仅单周，2 仅双周
      if (suffix === '单' || suffix === '单周' || suffix === 'odd') mode = 1;
      else if (suffix === '双' || suffix === '双周' || suffix === 'even') mode = 2;
      for (let i = a; i <= b; i++) {
        if (mode === 1 && i % 2 === 0) continue;
        if (mode === 2 && i % 2 !== 0) continue;
        set.add(i);
      }
    });
    return set;
  }

  function normalize(s) {
    const out = defaultState();
    if (!s || typeof s !== 'object') return out;
    const st = s.settings || {};
    out.settings.weeks = clampInt(st.weeks, 1, 30, 20);
    out.settings.periods = clampInt(st.periods, 8, 14, 12);
    out.settings.theme = ['auto', 'light', 'dark'].includes(st.theme) ? st.theme : 'auto';
    out.currentWeek = clampInt(s.currentWeek, 1, out.settings.weeks, 1);
    if (Array.isArray(s.courses)) {
      const periods = out.settings.periods;
      out.courses = s.courses.filter(c => c && typeof c === 'object' && c.name).map(c => {
        const start = clampInt(c.start, 1, periods, 1);
        const span = clampInt(c.span, 1, Math.max(1, periods - start + 1), 2);
        return {
          id: String(c.id || uid()),
          name: String(c.name).slice(0, 40),
          room: String(c.room || '').slice(0, 40),
          teacher: String(c.teacher || '').slice(0, 30),
          day: clampInt(c.day, 0, 6, 0),
          start: start,
          span: span,
          weeks: String(c.weeks || '1-16').slice(0, 60),
          color: HEX[c.color] ? c.color : 'blue'
        };
      });
    }
    return out;
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE);
      return raw ? normalize(JSON.parse(raw)) : defaultState();
    } catch (e) {
      return defaultState();
    }
  }

  let storageWarned = false;
  function persistLocal() {
    try {
      localStorage.setItem(STORE, JSON.stringify(state));
      return true;
    } catch (e) {
      if (!storageWarned) {
        storageWarned = true;
        toast('当前预览环境无法保存，用浏览器打开链接后就能记住课表');
      }
      return false;
    }
  }
  function save() {
    persistLocal();
    schedulePush();
  }

  let state = load();
  let editingId = null;
  let pickedColor = COLORS[0].id;
  let toastTimer = 0;

  // 同步状态
  const SYNC_KEY = 'timetable.sync.v1';
  let sync = loadSyncMeta();
  let pushTimer = 0;
  let pushing = false;
  let pushPending = false;
  let polling = false;

  const grid = $('grid');
  const daybar = $('daybar');
  const mq = window.matchMedia('(prefers-color-scheme: dark)');

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1900);
  }

  function applyTheme() {
    const pref = state.settings.theme;
    const dark = pref === 'dark' || (pref === 'auto' && mq.matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0f1216' : '#f4f1ea');
  }
  mq.addEventListener('change', () => { if (state.settings.theme === 'auto') applyTheme(); });

  // ---------- 渲染 ----------
  function renderWeekBar() {
    const sel = $('weekSelect');
    const weeks = state.settings.weeks;
    if (sel.options.length !== weeks) {
      sel.innerHTML = '';
      for (let i = 1; i <= weeks; i++) {
        const o = document.createElement('option');
        o.value = i;
        o.textContent = '第 ' + i + ' 周';
        sel.appendChild(o);
      }
    }
    sel.value = state.currentWeek;
    $('prevWeek').disabled = state.currentWeek <= 1;
    $('nextWeek').disabled = state.currentWeek >= weeks;
  }

  function renderBanner() {
    $('banner').hidden = state.courses.length > 0;
  }

  function renderGrid() {
    const periods = state.settings.periods;
    const w = state.currentWeek;

    // 星期栏
    daybar.innerHTML = '';
    const corner = document.createElement('div');
    corner.className = 'corner';
    daybar.appendChild(corner);

    const todayIdx = (new Date().getDay() + 6) % 7;
    DAYS.forEach((d, i) => {
      const h = document.createElement('div');
      h.className = 'day-head' + (i === todayIdx ? ' today' : '') + (i >= 5 ? ' we' : '');
      const s = document.createElement('span');
      s.textContent = d;
      h.appendChild(s);
      daybar.appendChild(h);
    });

    // 表格主体
    grid.innerHTML = '';
    grid.style.gridTemplateRows = 'repeat(' + periods + ', 62px)';
    const secStart = { 1: '上午', 5: '下午', 9: '晚上' };
    for (let p = 1; p <= periods; p++) {
      const lab = document.createElement('div');
      lab.className = 'p-label';
      lab.style.gridColumn = '1';
      lab.style.gridRow = String(p);
      lab.innerHTML = '<span class="pnum">' + p + '</span>' + (secStart[p] ? '<span class="ptag">' + secStart[p] + '</span>' : '');
      grid.appendChild(lab);

      for (let d = 0; d < 7; d++) {
        const cell = document.createElement('div');
        cell.className = 'cell' + (d >= 5 ? ' we' : '');
        cell.dataset.day = d;
        cell.dataset.period = p;
        cell.style.gridColumn = String(d + 2);
        cell.style.gridRow = String(p);
        grid.appendChild(cell);
      }
    }

    // 课程块
    state.courses.forEach(c => {
      const ws = parseWeeks(c.weeks, state.settings.weeks);
      if (!ws.has(w)) return;
      const start = Math.min(c.start, periods);
      const span = Math.min(c.span, periods - start + 1);
      const block = document.createElement('button');
      block.type = 'button';
      block.className = 'course';
      block.dataset.id = c.id;
      block.dataset.span = String(span);
      block.style.gridColumn = String(c.day + 2);
      block.style.gridRow = start + ' / span ' + span;
      block.style.setProperty('--c', HEX[c.color] || COLORS[0].hex);

      const name = document.createElement('span');
      name.className = 'c-name';
      name.textContent = c.name;
      block.appendChild(name);

      const metaText = [c.room, c.teacher].filter(Boolean).join(' · ');
      if (metaText && span >= 2) {
        const meta = document.createElement('span');
        meta.className = 'c-meta';
        meta.textContent = metaText;
        block.appendChild(meta);
      }
      grid.appendChild(block);
    });
  }

  function render() {
    renderWeekBar();
    renderGrid();
    renderBanner();
  }

  // ---------- 弹层基础 ----------
  function syncScrollLock() {
    const anyOpen = !$('courseBackdrop').hidden || !$('settingsBackdrop').hidden;
    document.body.classList.toggle('no-scroll', anyOpen);
  }
  function openBackdrop(id) {
    $(id).hidden = false;
    syncScrollLock();
  }

  // ---------- 课程编辑 ----------
  function pickColor() {
    const count = {};
    COLORS.forEach(c => { count[c.id] = 0; });
    state.courses.forEach(c => { if (count[c.color] != null) count[c.color]++; });
    let best = COLORS[0].id;
    let min = Infinity;
    COLORS.forEach(c => { if (count[c.id] < min) { min = count[c.id]; best = c.id; } });
    return best;
  }

  function fillSpanSelect(selected) {
    const start = +$('fStart').value || 1;
    const maxSpan = Math.max(1, Math.min(6, state.settings.periods - start + 1));
    const fSpan = $('fSpan');
    fSpan.innerHTML = '';
    for (let i = 1; i <= maxSpan; i++) {
      const o = document.createElement('option');
      o.value = i;
      o.textContent = i + ' 节';
      fSpan.appendChild(o);
    }
    fSpan.value = Math.min(Math.max(1, +selected || 1), maxSpan);
  }

  function renderSwatches() {
    const box = $('swatches');
    box.innerHTML = '';
    COLORS.forEach(c => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch' + (pickedColor === c.id ? ' on' : '');
      b.style.setProperty('--c', c.hex);
      b.setAttribute('aria-label', '颜色 ' + c.id);
      b.addEventListener('click', () => { pickedColor = c.id; renderSwatches(); });
      box.appendChild(b);
    });
  }

  function openCourseSheet(course, preset) {
    editingId = course ? course.id : null;
    $('sheetTitle').textContent = course ? '编辑课程' : '添加课程';
    $('fName').value = course ? course.name : '';
    $('fRoom').value = course ? course.room : '';
    $('fTeacher').value = course ? course.teacher : '';
    $('fWeeks').value = course ? course.weeks : '1-16';

    const fDay = $('fDay');
    fDay.innerHTML = '';
    DAYS.forEach((d, i) => {
      const o = document.createElement('option');
      o.value = i;
      o.textContent = d;
      fDay.appendChild(o);
    });
    fDay.value = course ? course.day : (preset ? preset.day : 0);

    const fStart = $('fStart');
    fStart.innerHTML = '';
    for (let p = 1; p <= state.settings.periods; p++) {
      const o = document.createElement('option');
      o.value = p;
      o.textContent = '第 ' + p + ' 节';
      fStart.appendChild(o);
    }
    fStart.value = course ? Math.min(course.start, state.settings.periods) : (preset ? Math.min(preset.start, state.settings.periods) : 1);

    fillSpanSelect(course ? course.span : 2);

    pickedColor = course ? course.color : pickColor();
    renderSwatches();

    $('deleteCourse').hidden = !course;
    openBackdrop('courseBackdrop');
    setTimeout(() => { try { $('fName').focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 60);
  }

  function closeCourseSheet() {
    $('courseBackdrop').hidden = true;
    editingId = null;
    syncScrollLock();
  }

  function onSubmitCourse(e) {
    e.preventDefault();
    const name = $('fName').value.trim();
    if (!name) { $('fName').focus(); toast('先写个课程名'); return; }
    const weeksRaw = $('fWeeks').value.trim() || '1-16';
    const weeks = parseWeeks(weeksRaw, state.settings.weeks);
    if (!weeks.size) { $('fWeeks').focus(); toast('周次格式不对，试试 1-16、1-8,10-16 或 1-16单周'); return; }
    const start = +$('fStart').value;
    const span = Math.min(+$('fSpan').value || 1, state.settings.periods - start + 1);
    const data = {
      name: name.slice(0, 40),
      room: $('fRoom').value.trim().slice(0, 40),
      teacher: $('fTeacher').value.trim().slice(0, 30),
      day: +$('fDay').value,
      start: start,
      span: span,
      weeks: weeksRaw.slice(0, 60),
      color: pickedColor
    };
    const isEdit = !!editingId;
    if (isEdit) {
      const idx = state.courses.findIndex(c => c.id === editingId);
      if (idx >= 0) state.courses[idx] = Object.assign({}, state.courses[idx], data);
    } else {
      state.courses.push(Object.assign({ id: uid() }, data));
    }
    save();
    closeCourseSheet();
    render();
    toast(isEdit ? '已保存' : '已添加');
  }

  function onDeleteCourse() {
    if (!editingId) return;
    if (!window.confirm('删除这门课？')) return;
    state.courses = state.courses.filter(c => c.id !== editingId);
    save();
    closeCourseSheet();
    render();
    toast('已删除');
  }

  // ---------- 周次切换 ----------
  function goWeek(w) {
    const next = clampInt(w, 1, state.settings.weeks, state.currentWeek);
    if (next === state.currentWeek) return;
    state.currentWeek = next;
    save();
    render();
  }

  // ---------- 设置 ----------
  function fillSettingsOptions() {
    const sWeeks = $('sWeeks');
    sWeeks.innerHTML = '';
    for (let i = 1; i <= 30; i++) {
      const o = document.createElement('option');
      o.value = i;
      o.textContent = i + ' 周';
      sWeeks.appendChild(o);
    }
    const sPeriods = $('sPeriods');
    sPeriods.innerHTML = '';
    for (let i = 8; i <= 14; i++) {
      const o = document.createElement('option');
      o.value = i;
      o.textContent = i + ' 节';
      sPeriods.appendChild(o);
    }
  }

  function syncThemeSeg() {
    Array.prototype.forEach.call($('themeSeg').querySelectorAll('button'), b => {
      b.classList.toggle('on', b.dataset.theme === state.settings.theme);
    });
  }

  function openSettings() {
    $('sWeeks').value = state.settings.weeks;
    $('sPeriods').value = state.settings.periods;
    syncThemeSeg();
    openBackdrop('settingsBackdrop');
  }

  function closeSettings() {
    $('settingsBackdrop').hidden = true;
    syncScrollLock();
  }

  function exportBackup() {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const name = '课程表备份-' + now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + '.json';
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('已导出备份');
  }

  function onImportFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let incoming;
      try {
        incoming = normalize(JSON.parse(String(reader.result)));
      } catch (err) {
        toast('文件格式不对');
        return;
      }
      if (!incoming.courses.length) { toast('文件里没有课程'); return; }
      if (!window.confirm('导入 ' + incoming.courses.length + ' 门课程，并覆盖当前课表？')) return;
      state = incoming;
      save();
      applyTheme();
      render();
      closeSettings();
      toast('导入成功');
    };
    reader.readAsText(file);
  }

  function onClearAll() {
    if (!state.courses.length) { toast('本来就没有课程'); return; }
    if (!window.confirm('清空全部 ' + state.courses.length + ' 门课程？此操作不可撤销。')) return;
    state.courses = [];
    save();
    render();
    closeSettings();
    toast('已清空');
  }

  // ---------- 键盘 ----------
  function onKeyDown(e) {
    if (e.key === 'Escape') {
      if (!$('courseBackdrop').hidden) closeCourseSheet();
      else if (!$('settingsBackdrop').hidden) closeSettings();
      return;
    }
    if (!$('courseBackdrop').hidden || !$('settingsBackdrop').hidden) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    if (e.key === 'ArrowLeft') goWeek(state.currentWeek - 1);
    if (e.key === 'ArrowRight') goWeek(state.currentWeek + 1);
  }

  // ---------- 多设备同步 ----------
  function loadSyncMeta() {
    let m = null;
    try { m = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null'); } catch (e) { m = null; }
    if (!m || typeof m !== 'object') m = {};
    return {
      deviceId: String(m.deviceId || ''),
      room: String(m.room || ''),
      lastUpdatedAt: Number(m.lastUpdatedAt) || 0
    };
  }

  function saveSyncMeta() {
    try { localStorage.setItem(SYNC_KEY, JSON.stringify(sync)); } catch (e) { /* ignore */ }
  }

  async function api(path, opts) {
    const res = await fetch(path, Object.assign({ headers: { 'Content-Type': 'application/json' }, cache: 'no-store' }, opts || {}));
    let body = null;
    try { body = await res.json(); } catch (e) { /* 非 JSON 响应 */ }
    return { ok: res.ok, status: res.status, body: body };
  }

  function syncPayload() { return { courses: state.courses, settings: state.settings }; }

  function setSyncStatus(text) { const e = $('syncStatus'); if (e) e.textContent = text; }
  function timeStr(d) {
    const p = n => String(n).padStart(2, '0');
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }

  function renderSyncBox() {
    const on = !!sync.room;
    $('syncOff').hidden = on;
    $('syncOn').hidden = !on;
    if (on) {
      $('roomCodeLabel').textContent = sync.room;
      $('reuploadBtn').hidden = true;
      setSyncStatus('正在连接同步服务…');
    }
  }

  function applyRemote(room) {
    if (!room || !room.data) return;
    const incoming = normalize({ courses: room.data.courses, settings: room.data.settings, currentWeek: state.currentWeek });
    state.courses = incoming.courses;
    state.settings = incoming.settings;
    if (state.currentWeek > state.settings.weeks) state.currentWeek = state.settings.weeks;
    persistLocal();
    applyTheme();
    render();
  }

  function schedulePush() {
    if (!sync.room) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => { pushNow(); }, 600);
  }

  async function pushNow() {
    if (!sync.room) return;
    if (pushing) { pushPending = true; return; }
    pushing = true;
    try {
      const r = await api('/api/rooms/' + encodeURIComponent(sync.room), {
        method: 'PUT',
        body: JSON.stringify({ data: syncPayload(), writer: sync.deviceId })
      });
      if (r.ok && r.body && r.body.updatedAt) {
        $('reuploadBtn').hidden = true;
        sync.lastUpdatedAt = r.body.updatedAt;
        saveSyncMeta();
        setSyncStatus('已同步 · ' + timeStr(new Date()));
      } else {
        setSyncStatus('同步失败，稍后会自动重试');
      }
    } catch (e) {
      setSyncStatus('网络不可用，本机已保存，联网后自动重试');
    } finally {
      pushing = false;
      if (pushPending) { pushPending = false; pushNow(); }
    }
  }

  async function pollOnce() {
    if (!sync.room || polling) return;
    polling = true;
    try {
      const r = await api('/api/rooms/' + encodeURIComponent(sync.room));
      if (r.status === 404) {
        $('reuploadBtn').hidden = false;
        setSyncStatus('房间数据已失效，点「重新上传本机课表」恢复同步');
        return;
      }
      if (!r.ok || !r.body) throw new Error('bad');
      $('reuploadBtn').hidden = true;
      if (r.body.updatedAt > sync.lastUpdatedAt && r.body.writer !== sync.deviceId) {
        applyRemote(r.body);
        sync.lastUpdatedAt = r.body.updatedAt;
        saveSyncMeta();
        setSyncStatus('已同步 · ' + timeStr(new Date()));
        toast('已更新为最新课表');
      } else {
        setSyncStatus('已连接 · 检查于 ' + timeStr(new Date()));
      }
    } catch (e) {
      setSyncStatus('离线中，改动已存本机，联网后自动同步');
    } finally {
      polling = false;
    }
  }

  async function createRoom() {
    try {
      const r = await api('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({ data: syncPayload(), writer: sync.deviceId })
      });
      if (!r.ok || !r.body || !r.body.code) throw new Error('bad');
      sync.room = r.body.code;
      sync.lastUpdatedAt = r.body.updatedAt || 0;
      saveSyncMeta();
      renderSyncBox();
      setSyncStatus('房间已创建，等另一台设备加入');
      toast('同步房间已创建');
    } catch (e) {
      toast('连不上同步服务：请确认网络正常、页面是从链接打开的');
    }
  }

  async function joinRoom(rawCode) {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4,12}$/.test(code)) { toast('房间号不对，应该是 6 位字母数字'); return; }
    try {
      const r = await api('/api/rooms/' + encodeURIComponent(code));
      if (r.status === 404) { toast('没有找到这个房间，检查一下房间号'); return; }
      if (!r.ok || !r.body || !r.body.data) throw new Error('bad');
      if (state.courses.length && !window.confirm('加入后将用房间里的课表覆盖这台设备上的 ' + state.courses.length + ' 门课，确定？')) return;
      sync.room = code;
      sync.lastUpdatedAt = r.body.updatedAt || 0;
      applyRemote(r.body);
      saveSyncMeta();
      renderSyncBox();
      setSyncStatus('已加入 · ' + timeStr(new Date()));
      $('joinRow').hidden = true;
      $('joinCode').value = '';
      toast('已加入同步房间');
    } catch (e) {
      toast('连不上同步服务：请确认网络正常、页面是从链接打开的');
    }
  }

  async function manualSync() {
    if (!sync.room) return;
    setSyncStatus('同步中…');
    await pollOnce();
    if (!sync.room) return;
    if (!$('reuploadBtn').hidden) return;
    await pushNow();
  }

  function copyRoomCode() {
    const code = sync.room;
    if (!code) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(() => toast('房间号已复制'), () => toast('复制失败，请长按房间号手动复制'));
    } else {
      toast('复制失败，请长按房间号手动复制');
    }
  }

  function leaveRoom() {
    if (!sync.room) return;
    if (!window.confirm('断开同步后，两台设备不再互相同步（本机课表保留）。')) return;
    sync.room = '';
    sync.lastUpdatedAt = 0;
    saveSyncMeta();
    renderSyncBox();
    toast('已断开同步');
  }

  // ---------- 事件绑定 ----------
  $('prevWeek').addEventListener('click', () => goWeek(state.currentWeek - 1));
  $('nextWeek').addEventListener('click', () => goWeek(state.currentWeek + 1));
  $('weekSelect').addEventListener('change', e => {
    state.currentWeek = clampInt(e.target.value, 1, state.settings.weeks, 1);
    save();
    render();
  });

  grid.addEventListener('click', e => {
    const block = e.target.closest('.course');
    if (block) {
      const c = state.courses.find(x => x.id === block.dataset.id);
      if (c) openCourseSheet(c);
      return;
    }
    const cell = e.target.closest('.cell');
    if (cell) openCourseSheet(null, { day: +cell.dataset.day, start: +cell.dataset.period });
  });

  $('addBtn').addEventListener('click', () => openCourseSheet(null));
  $('loadSample').addEventListener('click', () => {
    SAMPLE.forEach(s => state.courses.push(Object.assign({ id: uid() }, s)));
    save();
    render();
    toast('已载入示例课表，点课程可修改');
  });

  $('fStart').addEventListener('change', () => fillSpanSelect(+$('fSpan').value));
  $('courseForm').addEventListener('submit', onSubmitCourse);
  $('deleteCourse').addEventListener('click', onDeleteCourse);
  $('closeCourse').addEventListener('click', closeCourseSheet);
  $('cancelCourse').addEventListener('click', closeCourseSheet);
  $('courseBackdrop').addEventListener('click', e => { if (e.target === $('courseBackdrop')) closeCourseSheet(); });

  $('settingsBtn').addEventListener('click', openSettings);
  $('closeSettings').addEventListener('click', closeSettings);
  $('settingsBackdrop').addEventListener('click', e => { if (e.target === $('settingsBackdrop')) closeSettings(); });
  $('sWeeks').addEventListener('change', e => {
    state.settings.weeks = clampInt(e.target.value, 1, 30, 20);
    if (state.currentWeek > state.settings.weeks) state.currentWeek = state.settings.weeks;
    save();
    render();
  });
  $('sPeriods').addEventListener('change', e => {
    state.settings.periods = clampInt(e.target.value, 8, 14, 12);
    save();
    render();
  });
  $('themeSeg').addEventListener('click', e => {
    const b = e.target.closest('button[data-theme]');
    if (!b) return;
    state.settings.theme = b.dataset.theme;
    save();
    applyTheme();
    syncThemeSeg();
  });
  $('exportBtn').addEventListener('click', exportBackup);
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', onImportFile);
  $('clearAll').addEventListener('click', onClearAll);

  $('createRoomBtn').addEventListener('click', createRoom);
  $('toggleJoinBtn').addEventListener('click', () => {
    const row = $('joinRow');
    row.hidden = !row.hidden;
    if (!row.hidden) $('joinCode').focus();
  });
  $('joinConfirmBtn').addEventListener('click', () => joinRoom($('joinCode').value));
  $('joinCode').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); joinRoom($('joinCode').value); }
  });
  $('copyRoomBtn').addEventListener('click', copyRoomCode);
  $('syncNowBtn').addEventListener('click', manualSync);
  $('reuploadBtn').addEventListener('click', () => { pushNow(); });
  $('leaveRoomBtn').addEventListener('click', leaveRoom);

  document.addEventListener('keydown', onKeyDown);

  // ---------- 启动 ----------
  if (!sync.deviceId) {
    sync.deviceId = 'd' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    saveSyncMeta();
  }
  fillSettingsOptions();
  applyTheme();
  render();
  renderSyncBox();
  if (sync.room) pollOnce();
  setInterval(() => {
    if (sync.room && document.visibilityState !== 'hidden') pollOnce();
  }, 4000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && sync.room) pollOnce();
  });
  window.addEventListener('online', () => { if (sync.room) pollOnce(); });
})();
