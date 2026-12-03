// ============================================================================
// KANO SINH VIÊN — NHẬT KÝ SINH HOẠT TRONG NGÀY (REALTIME START-TIME + PIE CHART)
// ============================================================================

const DAILY_LOG_KEY = 'kano_sv_daily_log_v1';

const DAILY_LOG_CATEGORIES = {
  study: {
    label: 'Học tập & Công việc',
    color: '#2563eb',
    badge: 'bg-blue-100 text-blue-800',
    soft: 'bg-blue-50 border-blue-200/80',
    defaults: ['Học bài / Làm bài tập', 'Lên lớp nghe giảng', 'Tự học ngoại ngữ', 'Làm đồ án nhóm'],
  },
  health: {
    label: 'Ngủ & Thể chất',
    color: '#10b981',
    badge: 'bg-emerald-100 text-emerald-800',
    soft: 'bg-emerald-50 border-emerald-200/80',
    defaults: ['Ngủ / Nghỉ trưa', 'Thể dục / Đi bộ', 'Chạy bộ / Tập gym'],
  },
  life: {
    label: 'Ăn uống & Sinh hoạt',
    color: '#f59e0b',
    badge: 'bg-amber-100 text-amber-800',
    soft: 'bg-amber-50 border-amber-200/80',
    defaults: ['Ăn sáng', 'Ăn trưa', 'Ăn tối', 'Vệ sinh cá nhân / Dọn phòng'],
  },
  leisure: {
    label: 'Giải trí & Nghỉ ngơi',
    color: '#a855f7',
    badge: 'bg-purple-100 text-purple-800',
    soft: 'bg-purple-50 border-purple-200/80',
    defaults: ['Giải trí / Lướt mạng', 'Xem phim / Nghe nhạc', 'Gặp gỡ bạn bè'],
  },
  other: {
    label: 'Di chuyển & Khác',
    color: '#64748b',
    badge: 'bg-slate-200 text-slate-700',
    soft: 'bg-slate-50 border-slate-200/80',
    defaults: ['Di chuyển', 'Việc cá nhân / Giấy tờ', 'Làm thêm'],
  },
};

let dailyLogEntries = [];
let dailyLogSelectedDate = '';
let dailyLogPieChart = null;
let dailyLogChartSegments = [];
let dailyLogHighlightedCat = null;
let dailyLogLiveInterval = null;

function getDailyLogTodayStr() {
  return typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : new Date().toISOString().slice(0, 10);
}

function formatDateToHHMM(d) {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatHHMMToAmPm(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const d = new Date();
  d.setHours(h, m, 0, 0);
  if (typeof formatTimeAmPm === 'function') return formatTimeAmPm(d);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${suffix}`;
}

function buildTimestampFromDateAndHHMM(dateStr, hhmm) {
  const parts = (dateStr || getDailyLogTodayStr()).split('-').map((n) => parseInt(n, 10));
  const [hh, mm] = (hhmm || '00:00').split(':').map((n) => parseInt(n, 10));
  const d = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, hh || 0, mm || 0, 0, 0);
  const now = new Date();
  // If user starts right now (same day, hour, minute), anchor to exact Date.now() so live timer starts from 0s
  if (
    dateStr === getDailyLogTodayStr() &&
    d.getHours() === now.getHours() &&
    d.getMinutes() === now.getMinutes()
  ) {
    return now.getTime();
  }
  return d.getTime();
}

function isDailyLogActive(item) {
  return Boolean(item && item.startMs && !item.endMs);
}

function getDailyLogElapsedSeconds(item, nowMs = Date.now()) {
  if (!item) return 0;
  if (isDailyLogActive(item)) {
    return Math.max(1, Math.floor((nowMs - item.startMs) / 1000));
  }
  if (typeof item.seconds === 'number' && item.seconds > 0) return item.seconds;
  return Math.max(60, Math.round((Number(item.minutes) || 0) * 60));
}

function formatDurationSeconds(totalSec, includeSeconds = false) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (includeSeconds) {
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}p ${String(sec).padStart(2, '0')}s`;
    if (m > 0) return `${m}p ${String(sec).padStart(2, '0')}s`;
    return `${sec}s`;
  }
  if (h > 0) return m > 0 ? `${h}h ${m}p` : `${h}h`;
  if (m > 0) return `${m}p`;
  return s > 0 ? `${s}s` : '0p';
}

function formatMinutesCompact(mins) {
  return formatDurationSeconds(Math.round((Number(mins) || 0) * 60), false);
}

function loadDailyLogs() {
  try {
    const raw = localStorage.getItem(DAILY_LOG_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    dailyLogEntries = Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    dailyLogEntries = [];
  }
  if (!dailyLogSelectedDate) dailyLogSelectedDate = getDailyLogTodayStr();
}

function saveDailyLogs() {
  try {
    localStorage.setItem(DAILY_LOG_KEY, JSON.stringify(dailyLogEntries));
  } catch (e) {}
}

function setDailyLogDate(dateStr) {
  dailyLogSelectedDate = dateStr || getDailyLogTodayStr();
  renderDailyLogView();
}

function getDailyLogGroupSuggestionList(cat) {
  const existing = dailyLogEntries
    .filter((item) => item.category === cat)
    .map((item) => String(item.name || '').trim())
    .filter(Boolean);
  const meta = DAILY_LOG_CATEGORIES[cat] || DAILY_LOG_CATEGORIES.other;
  return [...new Set([...existing, ...(meta.defaults || [])])];
}

function syncDailyLogQuickPick() {
  const cat = document.getElementById('dailyLogCatSelect')?.value || 'study';
  const items = getDailyLogGroupSuggestionList(cat);
  if (typeof syncQuickPickCombo === 'function') {
    syncQuickPickCombo('dailyLogNameDatalist', 'dailyLogNameQuickPick', items, 'Đã có');
  }
}

function setDailyLogModalMode(isEdit) {
  const titleEl = document.getElementById('dailyLogModalTitle');
  const submitLabel = document.getElementById('dailyLogSubmitLabel');
  const presetsWrap = document.getElementById('dailyLogPresetsWrap');
  const editTimeRow = document.getElementById('dailyLogEditTimeRow');
  const hintText = document.getElementById('dailyLogHintText');

  if (titleEl) titleEl.textContent = isEdit ? 'Chỉnh sửa hoạt động' : 'Ghi nhận hoạt động trong ngày';
  if (submitLabel) submitLabel.textContent = isEdit ? 'Lưu thay đổi' : 'Bắt đầu hoạt động';
  if (presetsWrap) presetsWrap.classList.toggle('hidden', isEdit);
  if (editTimeRow) editTimeRow.classList.toggle('hidden', !isEdit);
  if (hintText) hintText.classList.toggle('hidden', isEdit);
}

function openDailyLogAddModal() {
  const modal = document.getElementById('dailyLogAddModal');
  if (!modal) return;
  const editIdEl = document.getElementById('dailyLogEditId');
  if (editIdEl) editIdEl.value = '';
  const form = document.getElementById('dailyLogForm');
  if (form) form.reset();
  setDailyLogModalMode(false);
  syncDailyLogQuickPick();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => {
    const inp = document.getElementById('dailyLogNameInput');
    if (inp) inp.focus();
  }, 60);
  lucide.createIcons();
}

function syncDailyLogEndHint() {
  const endEl = document.getElementById('dailyLogEditEndInput');
  const hintEl = document.getElementById('dailyLogEditEndHint');
  if (!endEl || !hintEl) return;
  hintEl.classList.toggle('hidden', Boolean(endEl.value && endEl.value.trim()));
}

function openEditDailyLogModal(id) {
  const item = dailyLogEntries.find((x) => x.id === id);
  const modal = document.getElementById('dailyLogAddModal');
  if (!item || !modal) return;

  const editIdEl = document.getElementById('dailyLogEditId');
  const catEl = document.getElementById('dailyLogCatSelect');
  const nameEl = document.getElementById('dailyLogNameInput');
  const startEl = document.getElementById('dailyLogEditStartInput');
  const endEl = document.getElementById('dailyLogEditEndInput');

  if (editIdEl) editIdEl.value = item.id;
  if (catEl) catEl.value = DAILY_LOG_CATEGORIES[item.category] ? item.category : 'other';
  syncDailyLogQuickPick();
  if (nameEl) nameEl.value = item.name || '';
  if (startEl) {
    startEl.value = item.startTime || (item.startMs ? formatDateToHHMM(new Date(item.startMs)) : '');
  }
  if (endEl) {
    endEl.value = isDailyLogActive(item)
      ? ''
      : item.endTime || (item.endMs ? formatDateToHHMM(new Date(item.endMs)) : '');
  }
  syncDailyLogEndHint();

  setDailyLogModalMode(true);
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => {
    if (nameEl) nameEl.focus();
  }, 60);
  lucide.createIcons();
}

function closeDailyLogAddModal() {
  const modal = document.getElementById('dailyLogAddModal');
  if (!modal) return;
  const editIdEl = document.getElementById('dailyLogEditId');
  if (editIdEl) editIdEl.value = '';
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function applyDailyLogPreset(name, cat) {
  const nameEl = document.getElementById('dailyLogNameInput');
  const catEl = document.getElementById('dailyLogCatSelect');
  if (catEl && cat) catEl.value = cat;
  syncDailyLogQuickPick();
  if (nameEl) nameEl.value = name;
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
}

function finishDailyLogEntry(id, finishMs = Date.now(), silent = false) {
  const item = dailyLogEntries.find((x) => x.id === id);
  if (!item || !isDailyLogActive(item)) return null;

  const endMs = Math.max(item.startMs + 1000, finishMs);
  const elapsedSec = Math.max(1, Math.floor((endMs - item.startMs) / 1000));
  item.endMs = endMs;
  item.endTime = formatDateToHHMM(new Date(endMs));
  item.seconds = elapsedSec;
  item.minutes = Math.max(1, Math.round(elapsedSec / 60));

  if (!silent) {
    saveDailyLogs();
    renderDailyLogView();
    if (typeof showToast === 'function') {
      showToast(`Đã kết thúc "${item.name}" (${formatDurationSeconds(elapsedSec, elapsedSec < 60)})`);
    }
  }
  return item;
}

function addDailyLogEntry(e) {
  e.preventDefault();
  const editId = document.getElementById('dailyLogEditId')?.value.trim() || '';
  const name = document.getElementById('dailyLogNameInput')?.value.trim() || '';
  const category = document.getElementById('dailyLogCatSelect')?.value || 'study';
  if (!name) return;

  // Edit existing activity mode
  if (editId) {
    const item = dailyLogEntries.find((x) => x.id === editId);
    if (item) {
      item.name = name;
      item.category = category;
      const startVal = document.getElementById('dailyLogEditStartInput')?.value || '';
      const endVal = document.getElementById('dailyLogEditEndInput')?.value || '';
      const baseDate = item.date || dailyLogSelectedDate || getDailyLogTodayStr();
      const dayStart = getDayStartTimestamp(baseDate);

      if (startVal && startVal.includes(':')) {
        const [sh, sm] = startVal.split(':').map((n) => parseInt(n, 10) || 0);
        item.startTime = startVal;
        item.startMs = dayStart + (sh * 3600 + sm * 60) * 1000;
        item.time = formatHHMMToAmPm(startVal);
      }

      if (endVal && endVal.includes(':')) {
        const [eh, em] = endVal.split(':').map((n) => parseInt(n, 10) || 0);
        let nextEndMs = dayStart + (eh * 3600 + em * 60) * 1000;
        if (item.startMs && nextEndMs <= item.startMs) {
          nextEndMs = item.startMs + 60000;
        }
        item.endTime = formatDateToHHMM(new Date(nextEndMs));
        item.endMs = nextEndMs;
        const sec = item.startMs ? Math.max(60, Math.floor((nextEndMs - item.startMs) / 1000)) : 60;
        item.seconds = sec;
        item.minutes = Math.max(1, Math.round(sec / 60));
      } else if (item.startMs) {
        // Blank end time keeps/resumes it as active
        item.endTime = null;
        item.endMs = null;
      }

      saveDailyLogs();
      closeDailyLogAddModal();
      renderDailyLogView();
      if (typeof triggerHaptic === 'function') triggerHaptic(10);
      if (typeof showToast === 'function') showToast(`Đã cập nhật "${name}"`);
    }
    return;
  }

  const now = new Date();
  const startMs = now.getTime();
  const startTime = formatDateToHHMM(now);
  const dateStr = dailyLogSelectedDate || getDailyLogTodayStr();

  // Auto-finish any currently running activity when a new activity is started
  const finishedNames = [];
  dailyLogEntries.forEach((entry) => {
    if (isDailyLogActive(entry)) {
      finishDailyLogEntry(entry.id, startMs, true);
      finishedNames.push(entry.name);
    }
  });

  dailyLogEntries.unshift({
    id: 'dl_' + startMs,
    date: dateStr,
    startTime,
    startMs,
    endTime: null,
    endMs: null,
    seconds: 0,
    minutes: 0,
    time: formatHHMMToAmPm(startTime),
    name,
    category,
  });

  saveDailyLogs();
  e.target.reset();
  closeDailyLogAddModal();
  renderDailyLogView();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();

  if (typeof triggerHaptic === 'function') triggerHaptic(12);
  if (typeof showToast === 'function') {
    if (finishedNames.length > 0) {
      showToast(`Đã chốt "${finishedNames[0]}" và bắt đầu "${name}"`);
    } else {
      showToast(`Đang ghi nhận "${name}" từ ${formatHHMMToAmPm(startTime)}`);
    }
  }
}

function deleteDailyLogEntry(id) {
  dailyLogEntries = dailyLogEntries.filter((x) => x.id !== id);
  saveDailyLogs();
  renderDailyLogView();
  if (typeof showToast === 'function') showToast('Đã xóa hoạt động khỏi nhật ký');
}

function getDayStartTimestamp(dateStr) {
  const parts = (dateStr || getDailyLogTodayStr()).split('-').map((n) => parseInt(n, 10));
  return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 0, 0, 0, 0).getTime();
}

function formatClockSecToAmPm(secOfDay) {
  const clamped = Math.max(0, Math.min(86399, Math.round(secOfDay)));
  const hh = Math.floor(clamped / 3600);
  const mm = Math.floor((clamped % 3600) / 60);
  return formatHHMMToAmPm(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
}

function buildDailyLogClockSegments(dayItems, dateStr, nowMs = Date.now()) {
  const dayStartMs = getDayStartTimestamp(dateStr);
  const DAY_SEC = 86400;

  // Convert each activity to a [startSec, endSec] interval on the 24-hour clock
  let legacyCursor = 0;
  const intervals = [];

  dayItems.forEach((item) => {
    const catKey = DAILY_LOG_CATEGORIES[item.category] ? item.category : 'other';
    const catMeta = DAILY_LOG_CATEGORIES[catKey];
    const active = isDailyLogActive(item);
    let sSec;
    let eSec;

    if (item.startMs) {
      sSec = Math.max(0, Math.min(DAY_SEC - 1, (item.startMs - dayStartMs) / 1000));
      if (active) {
        eSec = Math.min(DAY_SEC, Math.max(sSec + 1, (nowMs - dayStartMs) / 1000));
      } else if (item.endMs) {
        eSec = Math.min(DAY_SEC, Math.max(sSec + 1, (item.endMs - dayStartMs) / 1000));
      } else {
        eSec = Math.min(DAY_SEC, sSec + getDailyLogElapsedSeconds(item, nowMs));
      }
    } else {
      const dur = getDailyLogElapsedSeconds(item, nowMs);
      sSec = Math.min(DAY_SEC - 1, legacyCursor);
      eSec = Math.min(DAY_SEC, sSec + dur);
      legacyCursor = eSec;
    }

    if (eSec > sSec) {
      intervals.push({
        label: String(item.name || '').trim(),
        category: catKey,
        color: catMeta.color,
        startSec: sSec,
        endSec: eSec,
        isActive: active,
      });
    }
  });

  intervals.sort((a, b) => a.startSec - b.startSec);

  const segments = [];
  let cursor = 0;

  intervals.forEach((iv) => {
    const segStart = Math.max(cursor, iv.startSec);
    if (segStart > cursor) {
      segments.push({
        isGap: true,
        label: '__gap__',
        category: null,
        seconds: segStart - cursor,
        startSec: cursor,
        endSec: segStart,
      });
    }
    const segEnd = Math.max(segStart, iv.endSec);
    if (segEnd > segStart) {
      segments.push({
        isGap: false,
        label: iv.label,
        category: iv.category,
        color: iv.color,
        seconds: segEnd - segStart,
        startSec: segStart,
        endSec: segEnd,
        isActive: iv.isActive,
      });
      cursor = segEnd;
    }
  });

  if (cursor < DAY_SEC) {
    segments.push({
      isGap: true,
      label: '__gap__',
      category: null,
      seconds: DAY_SEC - cursor,
      startSec: cursor,
      endSec: DAY_SEC,
    });
  }

  return segments;
}

const dailyLogClockDialPlugin = {
  id: 'dailyLogClockDial',
  afterDatasetsDraw(chart) {
    const meta = chart.getDatasetMeta(0);
    if (!meta || !Array.isArray(meta.data) || meta.data.length === 0) return;

    const firstArc = meta.data[0].getProps(['x', 'y', 'innerRadius', 'outerRadius'], true);
    const { x: cx, y: cy, innerRadius, outerRadius } = firstArc;
    if (!outerRadius) return;

    const dark =
      document.documentElement.classList.contains('dark') ||
      (typeof activeThemePack !== 'undefined' && (activeThemePack === 'lofi' || activeThemePack === 'cyber'));
    const ctx = chart.ctx;

    ctx.save();

    // 1. Draw 24-hour clock ticks & hour labels around the outer dial (0h at top, clockwise)
    for (let h = 0; h < 24; h++) {
      const angle = (h / 24) * Math.PI * 2 - Math.PI / 2;
      const isMajor = h % 3 === 0;
      const r1 = outerRadius + 3;
      const r2 = outerRadius + (isMajor ? 8 : 5);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
      ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
      ctx.strokeStyle = dark
        ? isMajor ? 'rgba(203, 213, 225, 0.55)' : 'rgba(148, 163, 184, 0.25)'
        : isMajor ? 'rgba(71, 85, 105, 0.5)' : 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = isMajor ? 1.5 : 1;
      ctx.stroke();

      if (isMajor) {
        const lr = outerRadius + 22;
        const h12 = h % 12 || 12;
        const ampm = h < 12 ? 'AM' : 'PM';
        ctx.fillStyle = dark ? '#94a3b8' : '#64748b';
        ctx.font = '700 9.5px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${h12} ${ampm}`, cx + Math.cos(angle) * lr, cy + Math.sin(angle) * lr);
      }
    }

    // 2. Draw current-time indicator needle when viewing today
    if (dailyLogSelectedDate === getDailyLogTodayStr()) {
      const now = new Date();
      const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
      const nowAngle = (nowSec / 86400) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(nowAngle) * (innerRadius - 2), cy + Math.sin(nowAngle) * (innerRadius - 2));
      ctx.lineTo(cx + Math.cos(nowAngle) * (outerRadius + 4), cy + Math.sin(nowAngle) * (outerRadius + 4));
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx + Math.cos(nowAngle) * (outerRadius + 4), cy + Math.sin(nowAngle) * (outerRadius + 4), 3, 0, Math.PI * 2);
      ctx.fillStyle = '#ef4444';
      ctx.fill();
    }

    // 3. Draw thin fixed outer highlight ring for selected category
    if (dailyLogHighlightedCat) {
      const catMeta = DAILY_LOG_CATEGORIES[dailyLogHighlightedCat];
      const strokeColor = catMeta ? catMeta.color : '#2563eb';
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.shadowColor = strokeColor + '66';
      ctx.shadowBlur = 5;

      meta.data.forEach((arc, idx) => {
        const seg = dailyLogChartSegments[idx];
        if (!seg || seg.isGap || seg.category !== dailyLogHighlightedCat) return;
        const props = arc.getProps(['x', 'y', 'outerRadius', 'startAngle', 'endAngle'], true);
        if (props.endAngle <= props.startAngle) return;
        ctx.beginPath();
        ctx.arc(props.x, props.y, props.outerRadius + 5, props.startAngle, props.endAngle);
        ctx.stroke();
      });
      ctx.shadowBlur = 0;
    }

    // 4. Center summary inside the 24h clock ring
    const totalActiveSec = dailyLogChartSegments.reduce((s, seg) => (seg.isGap ? s : s + seg.seconds), 0);
    const hasRunning = dailyLogChartSegments.some((seg) => seg.isActive);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = dark ? '#f8fafc' : '#0f172a';
    ctx.font = '800 16px Inter, system-ui, sans-serif';
    ctx.fillText(formatDurationSeconds(totalActiveSec, totalActiveSec < 3600 && hasRunning), cx, cy - 7);
    ctx.fillStyle = dark ? '#94a3b8' : '#64748b';
    ctx.font = '600 10px Inter, system-ui, sans-serif';
    ctx.fillText('trên đồng hồ 24h', cx, cy + 11);

    ctx.restore();
  },
};

function syncDailyLogCategoryCardStyles() {
  document.querySelectorAll('[data-dailylog-cat-card]').forEach((card) => {
    const key = card.getAttribute('data-dailylog-cat-card');
    const active = dailyLogHighlightedCat === key;
    const meta = DAILY_LOG_CATEGORIES[key];
    card.style.boxShadow = active && meta ? `0 0 0 2px ${meta.color}` : '';
    const tag = card.querySelector('[data-dailylog-cat-active-tag]');
    if (tag) tag.classList.toggle('hidden', !active);
  });
}

function toggleDailyLogHighlightCat(catKey) {
  dailyLogHighlightedCat = dailyLogHighlightedCat === catKey ? null : catKey;
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
  syncDailyLogCategoryCardStyles();
  if (dailyLogPieChart) {
    dailyLogPieChart.update('none');
  }
}

function renderDailyLogPieChart(dayItems) {
  const canvas = document.getElementById('dailyLogPieCanvas');
  if (!canvas || typeof Chart === 'undefined') return;

  if (dailyLogPieChart) {
    dailyLogPieChart.destroy();
    dailyLogPieChart = null;
  }

  const dark =
    document.documentElement.classList.contains('dark') ||
    (typeof activeThemePack !== 'undefined' && (activeThemePack === 'lofi' || activeThemePack === 'cyber'));
  const gapColor = dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.16)';

  const segments = buildDailyLogClockSegments(dayItems, dailyLogSelectedDate || getDailyLogTodayStr());
  dailyLogChartSegments = segments;

  dailyLogPieChart = new Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    plugins: [dailyLogClockDialPlugin],
    data: {
      labels: segments.map((s) => s.label),
      datasets: [
        {
          data: segments.map((s) => Number((s.seconds / 60).toFixed(3))),
          backgroundColor: segments.map((s) => (s.isGap ? gapColor : s.color)),
          borderColor: segments.map((s) => (s.isGap ? 'transparent' : dark ? '#0f172a' : '#ffffff')),
          borderWidth: segments.map((s) => (s.isGap ? 0 : 1.5)),
          hoverOffset: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      rotation: 0,
      cutout: '62%',
      layout: {
        padding: 34,
      },
      animation: {
        duration: 450,
      },
      plugins: {
        legend: {
          display: false,
        },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.94)',
          filter: (item) => {
            const seg = dailyLogChartSegments[item.dataIndex];
            return Boolean(seg && !seg.isGap);
          },
          callbacks: {
            title: (items) => {
              const seg = items[0] ? dailyLogChartSegments[items[0].dataIndex] : null;
              return seg ? seg.label : '';
            },
            label: (ctx) => {
              const seg = dailyLogChartSegments[ctx.dataIndex];
              if (!seg || seg.isGap) return '';
              const range = seg.isActive
                ? `${formatClockSecToAmPm(seg.startSec)} → Đang chạy`
                : `${formatClockSecToAmPm(seg.startSec)} – ${formatClockSecToAmPm(seg.endSec)}`;
              const pct24 = ((seg.seconds / 86400) * 100).toFixed(1);
              return ` ${range} · ${formatDurationSeconds(seg.seconds, seg.seconds < 3600)} (${pct24}% / 24h)`;
            },
          },
        },
      },
    },
  });
}

function stopDailyLogLiveTicker() {
  if (dailyLogLiveInterval) {
    clearInterval(dailyLogLiveInterval);
    dailyLogLiveInterval = null;
  }
}

function tickDailyLogRealtime() {
  const wrap = document.getElementById('dailyLogViewWrap');
  const tab = document.getElementById('tab-dailylog');
  if (!wrap || !tab || tab.classList.contains('hidden')) return;

  const dayItems = dailyLogEntries.filter((x) => x.date === dailyLogSelectedDate);
  const activeItems = dayItems.filter(isDailyLogActive);
  if (activeItems.length === 0) {
    stopDailyLogLiveTicker();
    return;
  }

  const nowMs = Date.now();
  let totalSec = 0;
  const byCatSec = {};
  Object.keys(DAILY_LOG_CATEGORIES).forEach((k) => { byCatSec[k] = 0; });

  dayItems.forEach((item) => {
    const sec = getDailyLogElapsedSeconds(item, nowMs);
    totalSec += sec;
    const catKey = DAILY_LOG_CATEGORIES[item.category] ? item.category : 'other';
    byCatSec[catKey] += sec;

    if (isDailyLogActive(item)) {
      const badgeEl = document.querySelector(`[data-dailylog-live-id="${item.id}"]`);
      if (badgeEl) badgeEl.textContent = formatDurationSeconds(sec, true);
    }
  });

  // Update total tracked summary
  const totalEl = document.getElementById('dailyLogTotalText');
  if (totalEl) totalEl.textContent = formatDurationSeconds(totalSec, totalSec < 3600);
  const pctEl = document.getElementById('dailyLogDayPctText');
  if (pctEl) {
    const pctOfDay = Math.min(100, Math.round((totalSec / 86400) * 100));
    pctEl.textContent = `/ 24h (${pctOfDay}%)`;
  }

  // Update category summary cards
  Object.keys(DAILY_LOG_CATEGORIES).forEach((k) => {
    const tEl = document.querySelector(`[data-dailylog-cat-time="${k}"]`);
    const pEl = document.querySelector(`[data-dailylog-cat-pct="${k}"]`);
    const sec = byCatSec[k] || 0;
    const pct = totalSec > 0 ? Math.round((sec / totalSec) * 100) : 0;
    if (tEl) tEl.textContent = formatDurationSeconds(sec, false);
    if (pEl) pEl.textContent = `(${pct}%)`;
  });

  // Smoothly extend the active activity's real-time arc on the 24h clock ring
  if (dailyLogPieChart) {
    const dark =
      document.documentElement.classList.contains('dark') ||
      (typeof activeThemePack !== 'undefined' && (activeThemePack === 'lofi' || activeThemePack === 'cyber'));
    const gapColor = dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.16)';
    const segments = buildDailyLogClockSegments(dayItems, dailyLogSelectedDate || getDailyLogTodayStr(), nowMs);
    dailyLogChartSegments = segments;
    dailyLogPieChart.data.labels = segments.map((s) => s.label);
    dailyLogPieChart.data.datasets[0].data = segments.map((s) => Number((s.seconds / 60).toFixed(3)));
    dailyLogPieChart.data.datasets[0].backgroundColor = segments.map((s) => (s.isGap ? gapColor : s.color));
    dailyLogPieChart.data.datasets[0].borderColor = segments.map((s) => (s.isGap ? 'transparent' : dark ? '#0f172a' : '#ffffff'));
    dailyLogPieChart.data.datasets[0].borderWidth = segments.map((s) => (s.isGap ? 0 : 1.5));
    dailyLogPieChart.update('none');
  }
}

function renderDailyLogView() {
  const wrap = document.getElementById('dailyLogViewWrap');
  if (!wrap) return;

  stopDailyLogLiveTicker();

  const todayStr = getDailyLogTodayStr();
  const yesterdayStr = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(-1) : todayStr;
  if (!dailyLogSelectedDate) dailyLogSelectedDate = todayStr;

  const nowMs = Date.now();
  const dayItems = dailyLogEntries.filter((x) => x.date === dailyLogSelectedDate);
  const totalSec = dayItems.reduce((s, x) => s + getDailyLogElapsedSeconds(x, nowMs), 0);
  const pctOfDay = Math.min(100, Math.round((totalSec / 86400) * 100));
  const hasActive = dayItems.some(isDailyLogActive);

  // Category breakdown
  const byCatSec = {};
  Object.keys(DAILY_LOG_CATEGORIES).forEach((k) => { byCatSec[k] = 0; });
  dayItems.forEach((x) => {
    const k = DAILY_LOG_CATEGORIES[x.category] ? x.category : 'other';
    byCatSec[k] += getDailyLogElapsedSeconds(x, nowMs);
  });

  const catSummaryHtml = Object.entries(DAILY_LOG_CATEGORIES)
    .map(([key, meta]) => {
      const sec = byCatSec[key] || 0;
      const pct = totalSec > 0 ? Math.round((sec / totalSec) * 100) : 0;
      const isHighlighted = dailyLogHighlightedCat === key;
      return `
        <button type="button" onclick="toggleDailyLogHighlightCat('${key}')" data-dailylog-cat-card="${key}"
          style="${isHighlighted ? `box-shadow: 0 0 0 2px ${meta.color};` : ''}"
          title="Ấn để làm nổi bật nhóm này trên biểu đồ tròn (ấn lại để tắt)"
          class="w-full text-left p-2.5 rounded-xl border ${meta.soft} hover:brightness-[0.98] active:scale-[0.99] flex items-center justify-between gap-2 cursor-pointer transition">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${meta.color}"></span>
            <span class="text-xs font-bold text-slate-800 truncate">${meta.label}</span>
            <span data-dailylog-cat-active-tag class="${isHighlighted ? '' : 'hidden'} px-1.5 py-0.5 rounded-md text-[9px] font-extrabold bg-white/90 text-slate-700 border border-slate-200/80 shrink-0">Đang chọn</span>
          </div>
          <div class="text-right shrink-0">
            <span data-dailylog-cat-time="${key}" class="text-xs font-extrabold text-slate-900 tabular-nums">${formatDurationSeconds(sec, false)}</span>
            <span data-dailylog-cat-pct="${key}" class="text-[10px] font-semibold text-slate-500 ml-1">(${pct}%)</span>
          </div>
        </button>
      `;
    })
    .join('');

  const listHtml =
    dayItems.length === 0
      ? `<div class="py-10 px-4 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">
          Chưa có hoạt động nào được ghi nhận cho ngày này. Bấm <strong>+ Ghi hoạt động</strong> để bắt đầu tính giờ 24h của bạn!
        </div>`
      : dayItems
          .map((item) => {
            const meta = DAILY_LOG_CATEGORIES[item.category] || DAILY_LOG_CATEGORIES.other;
            const active = isDailyLogActive(item);
            const sec = getDailyLogElapsedSeconds(item, nowMs);
            const startLabel = item.startTime ? formatHHMMToAmPm(item.startTime) : escapeHtml(item.time || '');
            const timeRangeLabel = active
              ? `Từ ${startLabel} → Đang diễn ra`
              : item.endTime
                ? `${startLabel} – ${formatHHMMToAmPm(item.endTime)}`
                : startLabel;

            return `
              <div class="hover-card p-3 rounded-xl ${active ? 'bg-blue-50/70 border-blue-300 ring-1 ring-blue-400/20' : 'bg-slate-50 border-slate-200/80'} border flex items-center justify-between gap-2.5">
                <div class="flex items-center gap-2.5 min-w-0 flex-1">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0 ${active ? 'animate-pulse' : ''}" style="background-color:${meta.color}"></span>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="text-xs sm:text-sm font-bold text-slate-900 truncate">${escapeHtml(item.name)}</span>
                      <span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${meta.badge}">${meta.label}</span>
                      ${active ? '<span class="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-500 text-white">Đang chạy</span>' : ''}
                    </div>
                    <div class="text-[11px] text-slate-500 mt-0.5 tabular-nums">${timeRangeLabel}</div>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <span ${active ? `data-dailylog-live-id="${item.id}" data-live-timer="1"` : ''}
                    class="px-2.5 py-1 rounded-lg ${active ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-800 border-slate-200'} border text-xs font-extrabold tabular-nums">
                    ${formatDurationSeconds(sec, active)}
                  </span>
                  ${
                    active
                      ? `<button type="button" onclick="finishDailyLogEntry('${item.id}')" title="Kết thúc hoạt động này"
                          class="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition">
                          Chốt
                        </button>`
                      : ''
                  }
                  <button type="button" onclick="openEditDailyLogModal('${item.id}')" title="Chỉnh sửa hoạt động"
                    class="hover-reveal-inline p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition">
                    <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                  </button>
                  <button type="button" onclick="deleteDailyLogEntry('${item.id}')" title="Xóa"
                    class="hover-reveal-inline p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
              </div>
            `;
          })
          .join('');

  wrap.innerHTML = `
    <div class="space-y-4">
      <!-- Top Header & Date Controls -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3.5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 mb-1.5">
              <i data-lucide="pie-chart" class="w-3.5 h-3.5"></i>
              ${escapeHtml(typeof getThemeModuleText === 'function' ? getThemeModuleText('dailyLogBadge') : 'Theo dõi 24 giờ thực tế')}
            </span>
            <h2 class="text-base sm:text-xl font-bold text-slate-900">${escapeHtml(typeof getTabDisplayTitle === 'function' ? getTabDisplayTitle('dailylog') : 'Nhật ký sinh hoạt trong ngày')}</h2>
            <p class="text-xs text-slate-500 mt-0.5">
              Ghi thời gian bắt đầu hoạt động — đồng hồ và cung biểu đồ tròn sẽ tự động tăng dần cho đến khi bạn ghi hoạt động mới.
            </p>
          </div>
          <button type="button" onclick="openDailyLogAddModal()"
            class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-bold shadow-sm shadow-blue-600/20 self-start sm:self-auto shrink-0 transition">
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span>Ghi hoạt động</span>
          </button>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" onclick="setDailyLogDate('${todayStr}')"
              class="px-3 py-1.5 rounded-xl text-xs font-bold transition ${dailyLogSelectedDate === todayStr ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">
              Hôm nay
            </button>
            <button type="button" onclick="setDailyLogDate('${yesterdayStr}')"
              class="px-3 py-1.5 rounded-xl text-xs font-bold transition ${dailyLogSelectedDate === yesterdayStr ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">
              Hôm qua
            </button>
            <input type="date" value="${dailyLogSelectedDate}" onchange="setDailyLogDate(this.value)"
              class="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold" />
          </div>
          <div class="text-xs font-bold text-slate-600">
            Đã ghi nhận: <span id="dailyLogTotalText" data-live-timer="1" class="text-blue-600 font-extrabold tabular-nums">${formatDurationSeconds(totalSec, totalSec < 3600 && hasActive)}</span>
            <span id="dailyLogDayPctText" class="text-slate-400 font-semibold">/ 24h (${pctOfDay}%)</span>
          </div>
        </div>
      </div>

      <!-- Pie Chart + Category Summary -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div class="lg:col-span-6 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5">
          <div class="flex items-center justify-between gap-2 mb-3">
            <h3 class="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <i data-lucide="pie-chart" class="w-4 h-4 text-blue-600"></i>
              Biểu đồ phân bổ hoạt động
            </h3>
            ${hasActive ? '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>Đang cập nhật</span>' : ''}
          </div>
          <div class="relative w-full h-[290px] sm:h-[310px]">
            <canvas id="dailyLogPieCanvas"></canvas>
          </div>
        </div>

        <div class="lg:col-span-6 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3">
          <h3 class="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
            <i data-lucide="layers" class="w-4 h-4 text-emerald-600"></i>
            Tổng hợp theo nhóm sinh hoạt
          </h3>
          <div class="space-y-2">${catSummaryHtml}</div>
        </div>
      </div>

      <!-- Activity Timeline List -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
            <i data-lucide="history" class="w-4 h-4 text-indigo-600"></i>
            Các hoạt động đã ghi (${dayItems.length})
          </h3>
        </div>
        <div class="study-scroll space-y-2 max-h-[380px] overflow-y-auto pr-1">${listHtml}</div>
      </div>
    </div>
  `;

  lucide.createIcons();
  setTimeout(() => {
    renderDailyLogPieChart(dayItems);
    if (hasActive) {
      dailyLogLiveInterval = setInterval(tickDailyLogRealtime, 1000);
    }
  }, 20);
}
