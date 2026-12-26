// ============================================================================
// KANO SINH VIÊN — NHẬT KÝ SINH HOẠT 24H (DUAL-RING: KẾ HOẠCH vs THỰC TẾ)
// - Vòng ngoài: Hoạt động thực tế (tự tính giờ từ lúc bấm bắt đầu, tăng cung realtime)
// - Vòng trong: Hoạt động kế hoạch (khung giờ dự kiến trong ngày)
// - Tự động đo % hoàn thành theo thời gian kế hoạch
// ============================================================================

const DAILY_LOG_KEY = 'kano_sv_daily_log_v1';
const DAILY_PLAN_KEY = 'kano_sv_daily_plan_v1';
const DAILY_LOG_GROUPS_KEY = 'kano_sv_daily_log_groups_v1';
const DAILY_LOG_AI_DAY_PLAN_KEY = 'kano_sv_ai_day_plan_template_v1';
const DAILY_LOG_AI_TRIAL_KEY = 'kano_sv_ai_dayplan_trials_v1';
const DAILY_LOG_AI_MAX_FREE_TRIALS = 2;
const DAILY_LOG_AI_ENDPOINT = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/ai-advisor';
let dailyLogAiPlanLoading = false;

const DAILY_LOG_CATEGORIES = {
  study: {
    label: 'Học tập & Công việc',
    color: '#2563eb',
    planColor: 'rgba(37, 99, 235, 0.45)',
    badge: 'bg-blue-100 text-blue-800',
    soft: 'bg-blue-50 border-blue-200/80',
  },
  health: {
    label: 'Ngủ & Thể chất',
    color: '#10b981',
    planColor: 'rgba(16, 185, 129, 0.45)',
    badge: 'bg-emerald-100 text-emerald-800',
    soft: 'bg-emerald-50 border-emerald-200/80',
  },
  life: {
    label: 'Ăn uống & Sinh hoạt',
    color: '#f59e0b',
    planColor: 'rgba(245, 158, 11, 0.45)',
    badge: 'bg-amber-100 text-amber-800',
    soft: 'bg-amber-50 border-amber-200/80',
  },
  leisure: {
    label: 'Giải trí & Nghỉ ngơi',
    color: '#a855f7',
    planColor: 'rgba(168, 85, 247, 0.45)',
    badge: 'bg-purple-100 text-purple-800',
    soft: 'bg-purple-50 border-purple-200/80',
  },
  other: {
    label: 'Khác (Không nhóm)',
    color: '#64748b',
    planColor: 'rgba(100, 116, 139, 0.45)',
    badge: 'bg-slate-200 text-slate-700',
    soft: 'bg-slate-50 border-slate-200/80',
  },
};

const DEFAULT_DAILY_LOG_HEX_GROUPS = {
  'axis-time': ['Thời gian', '#2563eb'],
  'axis-study': ['Tự học', '#4f46e5'],
  'axis-health': ['Sức khỏe', '#10b981'],
  'axis-finance': ['Tài chính', '#d97706'],
  'axis-discipline': ['Kỷ luật', '#0891b2'],
  'axis-focus': ['Tập trung', '#9333ea'],
};

let dailyLogHexGroups = {};

function syncDailyLogHexGroups() {
  Object.keys(DAILY_LOG_CATEGORIES).forEach((id) => {
    if (id.startsWith('axis-')) delete DAILY_LOG_CATEGORIES[id];
  });
  dailyLogHexGroups = Object.fromEntries(
    Object.entries(DEFAULT_DAILY_LOG_HEX_GROUPS).map(([id, [fallback, color]]) => {
      const axis = id.slice(5);
      const label = typeof getThemeAxisLabel === 'function' ? getThemeAxisLabel(axis) : fallback;
      return [id, [typeof resolveProfileAxisLabel === 'function' ? resolveProfileAxisLabel(axis, label) : label, color]];
    })
  );
  const displayGroups = { ...dailyLogHexGroups };
  if (typeof getProfileCustomAxes === 'function') {
    const colors = ['#e11d48', '#0284c7', '#65a30d', '#db2777', '#0d9488', '#ea580c'];
    getProfileCustomAxes(true).forEach(({ key, label, archived }, index) => {
      const id = `axis-${key}`;
      displayGroups[id] = [label, colors[index % colors.length]];
      if (!archived) dailyLogHexGroups[id] = displayGroups[id];
    });
  }
  Object.entries(displayGroups).forEach(([id, [label, color]]) => {
    DAILY_LOG_CATEGORIES[id] = {
      label, color, planColor: `${color}73`,
      badge: 'bg-slate-100 text-slate-700',
      soft: 'bg-slate-50 border-slate-200/80',
    };
  });
}

let dailyLogEntries = [];
let dailyLogPlans = [];
let dailyLogGroups = [];
let dailyLogSelectedDate = '';
let dailyLogLastToday = '';
let dailyLogListTab = 'actual'; // 'actual' | 'plan'
let dailyLogPieChart = null;
let dailyLogChartActualSegments = [];
let dailyLogChartPlanSegments = [];
let dailyLogHighlightedCat = null;
let dailyLogLiveInterval = null;
let dailyLogAutoTrackInterval = null;
let dailyLogAutoTrackListenersBound = false;
let dailyLogRenderFrame = null;
const dailyLogPlanPositions = new Map();
let dailyLogOverviewObserver = null;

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
  return formatTimeAmPm(d);
}

function getDayStartTimestamp(dateStr) {
  const parts = (dateStr || getDailyLogTodayStr()).split('-').map((n) => parseInt(n, 10));
  return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 0, 0, 0, 0).getTime();
}

function getNextDailyLogDayStart(dateStr) {
  const nextDay = new Date(getDayStartTimestamp(dateStr));
  nextDay.setDate(nextDay.getDate() + 1);
  return nextDay.getTime();
}

function updateDailyLogSelectedDay(today = getDailyLogTodayStr()) {
  const oldDate = dailyLogSelectedDate;
  if (!oldDate || (dailyLogLastToday && oldDate === dailyLogLastToday)) dailyLogSelectedDate = today;
  dailyLogLastToday = today;
  return dailyLogSelectedDate !== oldDate;
}

function hhmmToMsOnDate(dateStr, hhmm) {
  const [hh, mm] = (hhmm || '00:00').split(':').map((n) => parseInt(n, 10) || 0);
  return getDayStartTimestamp(dateStr) + (hh * 3600 + mm * 60) * 1000;
}

function formatClockSecToAmPm(secOfDay) {
  const clamped = Math.max(0, Math.min(86399, Math.round(secOfDay)));
  const hh = Math.floor(clamped / 3600);
  const mm = Math.floor((clamped % 3600) / 60);
  return formatHHMMToAmPm(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
}

function isDailyLogActive(item) {
  return Boolean(item && item.startMs && !item.endMs);
}

function getDailyLogEntryRevision(item) {
  return Math.max(Number(item.updatedAt) || 0, Number(item.endMs) || 0, Number(item.startMs) || 0);
}

function getDailyLogElapsedSeconds(item, nowMs = Date.now()) {
  if (!item) return 0;
  if (isDailyLogActive(item)) {
    return Math.max(1, Math.floor((nowMs - item.startMs) / 1000));
  }
  if (typeof item.seconds === 'number' && item.seconds > 0) return item.seconds;
  if (item.startMs && item.endMs && item.endMs > item.startMs) {
    return Math.max(1, Math.floor((item.endMs - item.startMs) / 1000));
  }
  return Math.max(60, Math.round((Number(item.minutes) || 0) * 60));
}

function getDailyLogActualsForDate(dateStr, nowMs = Date.now()) {
  const dayStart = getDayStartTimestamp(dateStr);
  const dayEnd = getNextDailyLogDayStart(dateStr);
  return dailyLogEntries.filter((item) => {
    if (!item.startMs) return item.date === dateStr;
    return item.startMs < dayEnd && (item.endMs ? item.endMs > dayStart : nowMs >= dayStart);
  });
}

function getDailyLogSecondsOnDate(item, dateStr, nowMs = Date.now()) {
  if (!item.startMs) return getDailyLogElapsedSeconds(item, nowMs);
  const start = Math.max(item.startMs, getDayStartTimestamp(dateStr));
  const end = Math.min(item.endMs || nowMs, getNextDailyLogDayStart(dateStr));
  return Math.max(0, Math.floor((end - start) / 1000));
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

function dedupeDailyPlans(list, recordTombstones = false) {
  if (!Array.isArray(list) || list.length <= 1) return Array.isArray(list) ? list : [];
  const byKey = new Map();
  const droppedIds = [];

  list.forEach((p) => {
    if (!p || typeof p !== 'object') return;
    const key = `${p.date || ''}__${p.startTime || ''}__${p.endTime || ''}__${String(p.name || '').trim().toLowerCase()}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, p);
      return;
    }
    const prevDet =
      String(prev.id || '').startsWith('dp_tpl_') ||
      String(prev.id || '').startsWith('dp_tkb_') ||
      String(prev.id || '').startsWith('dp_exam_');
    const curDet =
      String(p.id || '').startsWith('dp_tpl_') ||
      String(p.id || '').startsWith('dp_tkb_') ||
      String(p.id || '').startsWith('dp_exam_');
    const prevTs = Number(prev.updatedAt || prev.createdAt || 0);
    const curTs = Number(p.updatedAt || p.createdAt || 0);
    const keepCur = (curDet && !prevDet) || (curDet === prevDet && curTs > prevTs);
    if (keepCur) {
      if (prev.id && prev.id !== p.id) droppedIds.push(prev.id);
      byKey.set(key, p);
    } else {
      if (p.id && p.id !== prev.id) droppedIds.push(p.id);
    }
  });

  if (recordTombstones && droppedIds.length > 0 && typeof recordSyncDeletion === 'function') {
    droppedIds.forEach((id) => recordSyncDeletion(id));
  }
  return Array.from(byKey.values());
}

function loadDailyLogs() {
  syncDailyLogHexGroups();
  try {
    setDailyLogGroups(JSON.parse(localStorage.getItem(DAILY_LOG_GROUPS_KEY) || '[]'), false);
  } catch (e) {
    setDailyLogGroups([], false);
  }
  try {
    const raw = localStorage.getItem(DAILY_LOG_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    dailyLogEntries = Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    dailyLogEntries = [];
  }
  try {
    const rawP = localStorage.getItem(DAILY_PLAN_KEY);
    const parsedP = rawP ? JSON.parse(rawP) : [];
    const rawList = Array.isArray(parsedP) ? parsedP : [];
    dailyLogPlans = dedupeDailyPlans(rawList, true);
    if (dailyLogPlans.length !== rawList.length) {
      saveDailyPlans();
    }
  } catch (e) {
    dailyLogPlans = [];
  }
  updateDailyLogSelectedDay();
  ensureDailyLogAutoTrackScheduler();
  syncAutoTrackedDailyActivities(Date.now(), { skipRender: true, silent: true });
}

function saveDailyLogs() {
  try { localStorage.setItem(DAILY_LOG_KEY, JSON.stringify(dailyLogEntries)); } catch (e) {}
}

function saveDailyPlans() {
  try { localStorage.setItem(DAILY_PLAN_KEY, JSON.stringify(dailyLogPlans)); } catch (e) {}
}

function getClassesForDailyLogDate(dateStr) {
  const parts = String(dateStr || '').split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some(Number.isNaN)) return [];
  const dt = new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
  const g = dt.getDay();
  const vnDay = g === 0 ? 8 : g + 1;
  const diffToMon = g === 0 ? -6 : 1 - g;
  const monDt = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + diffToMon, 0, 0, 0, 0);
  const monIso = `${monDt.getFullYear()}-${String(monDt.getMonth() + 1).padStart(2, '0')}-${String(monDt.getDate()).padStart(2, '0')}`;
  const src =
    typeof timetableWeeks !== 'undefined' && Array.isArray(timetableWeeks[monIso])
      ? timetableWeeks[monIso]
      : typeof timetableState !== 'undefined' && Array.isArray(timetableState)
      ? timetableState
      : [];
  return src
    .filter((c) => Number(c.day) === vnDay)
    .sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')));
}

const DAILY_TKB_DISMISSED_KEY = 'kano_sv_daily_tkb_dismissed_v1';
const DAILY_AUTO_TRACK_ENABLED_KEY = 'kano_sv_daily_auto_track_v1';
const DAILY_AUTO_DISMISSED_KEY = 'kano_sv_daily_auto_dismissed_v1';

function isDailyAutoTrackGlobalEnabled() {
  if (typeof window.isKanoProActive === 'function' && !window.isKanoProActive()) {
    return false;
  }
  try {
    const raw = localStorage.getItem(DAILY_AUTO_TRACK_ENABLED_KEY);
    return raw === null ? true : raw !== '0';
  } catch (e) {
    return true;
  }
}

function toggleDailyAutoTrackGlobal() {
  if (typeof window.isKanoProActive === 'function' && !window.isKanoProActive()) {
    if (typeof window.openProUpgradeModal === 'function') {
      window.openProUpgradeModal({ reason: 'autotrack' });
    }
    return;
  }
  const next = !isDailyAutoTrackGlobalEnabled();
  try {
    localStorage.setItem(DAILY_AUTO_TRACK_ENABLED_KEY, next ? '1' : '0');
  } catch (e) {}
  if (next) {
    syncAutoTrackedDailyActivities(Date.now(), { skipRender: true, silent: true });
  }
  renderDailyLogView();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  if (typeof showToast === 'function') {
    showToast(
      next
        ? 'Đã bật tự động ghi thực tế cho lịch TKB & hoạt động mặc định'
        : 'Đã tạm tắt tự động ghi thực tế theo khung giờ'
    );
  }
}

function getDismissedAutoPlanIds() {
  try {
    const raw = localStorage.getItem(DAILY_AUTO_DISMISSED_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (e) {
    return new Set();
  }
}

function setDismissedAutoPlanId(planId, dismissed = true) {
  if (!planId) return;
  const set = getDismissedAutoPlanIds();
  if (dismissed) set.add(planId);
  else set.delete(planId);
  try {
    localStorage.setItem(DAILY_AUTO_DISMISSED_KEY, JSON.stringify(Array.from(set).slice(-160)));
  } catch (e) {}
}

function isPlanAutoTrackEnabled(plan) {
  if (!plan || typeof plan !== 'object') return false;
  if (typeof plan.autoTrack === 'boolean') return plan.autoTrack;
  return Boolean(
    plan.fromTimetable ||
    plan.fromExam ||
    String(plan.id || '').startsWith('dp_tkb_') ||
    String(plan.id || '').startsWith('dp_exam_') ||
    String(plan.name || '').startsWith('[TKB] ') ||
    String(plan.name || '').startsWith('[Thi] ')
  );
}

function getExamsForDailyLogDate(dateStr) {
  if (!dateStr || typeof examsState === 'undefined' || !examsState || !examsState.semesters) return [];
  const results = [];
  const seen = new Set();
  Object.values(examsState.semesters).forEach((sem) => {
    const rows = Array.isArray(sem?.rows) ? sem.rows : [];
    rows.forEach((r) => {
      if (!r || !r.examDate) return;
      let dt = null;
      if (typeof parseVnExamDate === 'function') {
        dt = parseVnExamDate(r.examDate, r.startTime || '');
      } else {
        const s = String(r.examDate).trim();
        const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (m) dt = new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10));
        else {
          const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
          if (iso) dt = new Date(parseInt(iso[1], 10), parseInt(iso[2], 10) - 1, parseInt(iso[3], 10));
        }
      }
      if (!dt || Number.isNaN(dt.getTime())) return;
      const isoDate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      if (isoDate !== dateStr) return;
      const dedupeKey = `${r.code || ''}__${r.name || ''}__${r.startTime || ''}__${r.room || ''}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      results.push(r);
    });
  });
  return results.sort((a, b) => String(a.startTime || '').localeCompare(String(b.startTime || '')));
}

function autoSyncExamsForDate(dateStr) {
  if (!dateStr) return 0;
  const exams = getExamsForDailyLogDate(dateStr);
  if (exams.length === 0) return 0;

  const dismissed = getDismissedTkbKeys();
  const dayEndLimit = getDayStartTimestamp(dateStr) + 86340000;
  let added = 0;

  exams.forEach((ex, idx) => {
    const tm = String(ex.startTime || '').trim().match(/^(\d{1,2}):(\d{2})/);
    const startVal = tm ? `${String(parseInt(tm[1], 10)).padStart(2, '0')}:${tm[2]}` : '07:30';
    const durMins = Math.max(15, parseInt(ex.duration, 10) || 90);
    const startMs = hhmmToMsOnDate(dateStr, startVal);
    const endMs = Math.min(dayEndLimit, startMs + durMins * 60000);
    if (!startMs || !endMs || endMs <= startMs) return;
    const endVal = formatDateToHHMM(new Date(endMs));

    const titleBase = ex.name || ex.code || 'Ca thi';
    const name = `[Thi] ${titleBase}${ex.room ? ` · ${ex.room}` : ''}`;
    const sig = buildTkbPlanSignature(dateStr, startVal, endVal, name);
    if (dismissed.has(sig)) return;

    const exists = dailyLogPlans.some(
      (p) => p.date === dateStr && p.startTime === startVal && p.endTime === endVal && p.name === name
    );
    if (exists) return;

    const examPlanId = `dp_exam_${dateStr}_${startVal.replace(':', '')}_${endVal.replace(':', '')}_${idx}`;
    dailyLogPlans.push({
      id: examPlanId,
      date: dateStr,
      name,
      category: 'axis-study',
      startTime: startVal,
      endTime: endVal,
      startMs,
      endMs,
      seconds: Math.max(60, Math.round((endMs - startMs) / 1000)),
      fromExam: true,
      autoTrack: true,
    });
    added++;
  });

  if (added > 0) {
    saveDailyPlans();
  }
  return added;
}

function normalizeDailyLogActivityName(name) {
  return String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
}

function isDailyLogSleepActivity(item) {
  return /\b(ngu|sleep)\b/.test(normalizeDailyLogActivityName(item.name));
}

function getDailyLogIntake(name) {
  const text = normalizeDailyLogActivityName(name);
  const meal = /\b(?:bo\s+bua|(?:khong|quen|chua)\s+an)\b/.test(text)
    ? null : text.match(/\b(?:an(?:\s+bua)?|bua)\s+(sang|trua|toi)\b/)?.[1];
  const water = !/\b(?:khong|quen|chua)\s+uong\b/.test(text) &&
    text.match(/\buong\s+(?:(\d+)\s*(?:ly|coc)\s+)?nuoc\b(?!\s+(?:ngot|ep|dua|tang luc)\b)(?:\s+(\d+)\s*(?:ly|coc)\b)?/);
  return { meal, waterCups: water ? Math.min(20, Number(water[1] || water[2] || 1)) : 0 };
}

function getDailyLogIntakeForDate(dateStr) {
  const start = getDayStartTimestamp(dateStr);
  const end = getNextDailyLogDayStart(dateStr);
  const totals = { meals: new Set(), waterCups: 0 };
  for (const entry of dailyLogEntries) {
    if (!entry?.countHealthIntake || !entry.endMs || entry.endMs < start || entry.endMs >= end) continue;
    const intake = getDailyLogIntake(entry.name);
    if (intake.meal) totals.meals.add(intake.meal);
    totals.waterCups += intake.waterCups;
  }
  return totals;
}

function isOvernightSleepActivity(item) {
  const start = item.startTime || (item.startMs ? formatDateToHHMM(new Date(item.startMs)) : '');
  return start >= '20:00' && isDailyLogSleepActivity(item);
}

function getDailyLogAutoEnd(plan) {
  return isOvernightSleepActivity(plan) && plan.endTime === '23:59' ? null : plan.endMs;
}

function syncAutoTrackedDailyActivities(nowMs = Date.now(), options = {}) {
  if (!isDailyAutoTrackGlobalEnabled()) return false;
  const todayStr = getDailyLogTodayStr();
  if (!todayStr) return false;

  autoSyncTimetableForDate(todayStr);
  autoSyncExamsForDate(todayStr);

  const dismissed = getDismissedAutoPlanIds();
  const todayAutoPlans = dailyLogPlans
    .filter((p) => p && p.date === todayStr && isPlanAutoTrackEnabled(p) && p.startMs && p.endMs && p.endMs > p.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  let changed = false;
  const startedNames = [];
  const endedNames = [];

  // 1. Auto-finish any active entry whose scheduled autoEndMs has elapsed
  dailyLogEntries.forEach((entry) => {
    if (!isDailyLogActive(entry) || !entry.autoEndMs) return;
    if (isOvernightSleepActivity(entry) && formatDateToHHMM(new Date(entry.autoEndMs)) === '23:59') {
      delete entry.autoEndMs;
      entry.updatedAt = Math.max(nowMs, getDailyLogEntryRevision(entry) + 1);
      changed = true;
    } else if (nowMs >= entry.autoEndMs) {
      finishDailyLogEntry(entry.id, entry.autoEndMs, true);
      changed = true;
      endedNames.push(entry.name);
    }
  });

  // 2. Auto-start ongoing default plans & auto-complete elapsed ones
  todayAutoPlans.forEach((plan) => {
    if (dismissed.has(plan.id)) return;
    if (nowMs < plan.startMs) return;

    const autoId = `dl_auto_${plan.id}`;
    const existing = dailyLogEntries.find(
      (e) => e && (e.id === autoId || (e.date === todayStr && e.planId === plan.id))
    );
    const autoEnd = getDailyLogAutoEnd(plan);

    if (nowMs >= plan.startMs && nowMs < plan.endMs) {
      if (!existing) {
        if (dailyLogEntries.some((item) => isDailyLogActive(item) && isOvernightSleepActivity(item))) return;
        // Finish any other currently active activity cleanly before auto-starting this scheduled one
        dailyLogEntries.forEach((entry) => {
          if (isDailyLogActive(entry)) {
            const cutMs = entry.startMs < plan.startMs ? Math.min(nowMs, plan.startMs) : nowMs;
            finishDailyLogEntry(entry.id, Math.max(entry.startMs + 1000, cutMs), true);
          }
        });
        if (typeof clearSyncDeletion === 'function') clearSyncDeletion(autoId);
        dailyLogEntries.unshift({
          id: autoId,
          date: todayStr,
          startTime: plan.startTime,
          startMs: plan.startMs,
          endTime: null,
          endMs: null,
          seconds: 0,
          minutes: 0,
          time: formatHHMMToAmPm(plan.startTime),
          name: plan.name,
          category: getDailyLogHexCategory(plan.category || 'study'),
          planId: plan.id,
          autoTracked: true,
          autoEndMs: autoEnd,
          updatedAt: nowMs,
        });
        changed = true;
        startedNames.push(plan.name);
      } else if (isDailyLogActive(existing) && (existing.autoEndMs || null) !== autoEnd) {
        existing.autoEndMs = autoEnd;
        existing.updatedAt = Math.max(nowMs, getDailyLogEntryRevision(existing) + 1);
        changed = true;
      }
    } else if (autoEnd && nowMs >= plan.endMs) {
      if (existing && isDailyLogActive(existing)) {
        finishDailyLogEntry(existing.id, plan.endMs, true);
        changed = true;
        endedNames.push(existing.name);
      } else if (!existing) {
        if (typeof clearSyncDeletion === 'function') clearSyncDeletion(autoId);
        const sec = Math.max(60, Math.floor((plan.endMs - plan.startMs) / 1000));
        dailyLogEntries.unshift({
          id: autoId,
          date: todayStr,
          startTime: plan.startTime,
          startMs: plan.startMs,
          endTime: plan.endTime,
          endMs: plan.endMs,
          seconds: sec,
          minutes: Math.max(1, Math.round(sec / 60)),
          time: formatHHMMToAmPm(plan.startTime),
          name: plan.name,
          category: getDailyLogHexCategory(plan.category || 'study'),
          planId: plan.id,
          autoTracked: true,
          autoEndMs: plan.endMs,
          updatedAt: nowMs,
        });
        changed = true;
      }
    }
  });

  if (changed) {
    saveDailyLogs();
    if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
    const tab = document.getElementById('tab-dailylog');
    if (!options.skipRender && tab && !tab.classList.contains('hidden')) {
      renderDailyLogView();
    }
    if (!options.silent && !document.hidden && typeof showToast === 'function') {
      if (startedNames.length > 0) {
        showToast(`⚡ Tự động bắt đầu "${startedNames[0]}" theo khung giờ`);
      } else if (endedNames.length > 0) {
        showToast(`⚡ Tự động kết thúc "${endedNames[0]}" đúng giờ`);
      }
    }
  }
  return changed;
}

function ensureDailyLogAutoTrackScheduler() {
  if (!dailyLogAutoTrackInterval) {
    dailyLogAutoTrackInterval = setInterval(updateDailyLogSchedule, 15000);
  }
  if (!dailyLogAutoTrackListenersBound && typeof document !== 'undefined') {
    dailyLogAutoTrackListenersBound = true;
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) updateDailyLogSchedule();
    });
  }
}

function updateDailyLogSchedule() {
  const nowMs = Date.now();
  const dayChanged = updateDailyLogSelectedDay();
  const activitiesChanged = syncAutoTrackedDailyActivities(nowMs);
  if (dayChanged && !activitiesChanged && document.getElementById('tab-dailylog')?.classList.contains('hidden') === false) {
    renderDailyLogView();
  }
  document.querySelectorAll('[data-daily-log-slot-start]').forEach((slot) => {
    slot.toggleAttribute('data-current-daily-log-slot', isCurrentDailyLogSlot(
      Number(slot.dataset.dailyLogSlotStart), Number(slot.dataset.dailyLogSlotEnd), nowMs
    ));
  });
}

function getDailyLogSlotBounds(plan) {
  const start = Number(plan.startMs) || (plan.startTime ? hhmmToMsOnDate(plan.date, plan.startTime) : 0);
  const end = Number(plan.endMs) || (plan.endTime ? hhmmToMsOnDate(plan.date, plan.endTime) : 0);
  return { start, end };
}

function isCurrentDailyLogSlot(start, end, nowMs) {
  return start > 0 && nowMs >= start && nowMs < end;
}

function getDismissedTkbKeys() {
  try {
    const raw = localStorage.getItem(DAILY_TKB_DISMISSED_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (e) {
    return new Set();
  }
}

function setDismissedTkbKey(key, dismissed = true) {
  const set = getDismissedTkbKeys();
  if (dismissed) set.add(key);
  else set.delete(key);
  try {
    localStorage.setItem(DAILY_TKB_DISMISSED_KEY, JSON.stringify(Array.from(set).slice(-120)));
  } catch (e) {}
}

function buildTkbPlanSignature(dateStr, startVal, endVal, name) {
  return `${dateStr}__${startVal}__${endVal}__${name}`;
}

function autoSyncTimetableForDate(dateStr) {
  if (!dateStr) return 0;
  const classes = getClassesForDailyLogDate(dateStr);
  if (classes.length === 0) return 0;

  const dismissed = getDismissedTkbKeys();
  let added = 0;
  classes.forEach((cls, idx) => {
    let startVal = String(cls.start || '').trim();
    let endVal = String(cls.end || '').trim();
    if ((!startVal || !endVal) && typeof getPeriodTimeRange === 'function' && cls.startPeriod) {
      const rng = getPeriodTimeRange(cls.startPeriod, cls.endPeriod || cls.startPeriod);
      startVal = startVal || rng.start;
      endVal = endVal || rng.end;
    }
    if (!startVal || !endVal) return;

    const startMs = hhmmToMsOnDate(dateStr, startVal);
    const endMs = hhmmToMsOnDate(dateStr, endVal);
    if (!startMs || !endMs || endMs <= startMs) return;

    const name = `[TKB] ${cls.subject || 'Ca học'}${cls.room ? ` · ${cls.room}` : ''}`;
    const sig = buildTkbPlanSignature(dateStr, startVal, endVal, name);
    if (dismissed.has(sig)) return;

    const exists = dailyLogPlans.some(
      (p) => p.date === dateStr && p.startTime === startVal && p.endTime === endVal && p.name === name
    );
    if (exists) return;

    const tkbId = `dp_tkb_${dateStr}_${startVal.replace(':', '')}_${endVal.replace(':', '')}_${idx}`;
    dailyLogPlans.push({
      id: tkbId,
      date: dateStr,
      name,
      category: 'study',
      startTime: startVal,
      endTime: endVal,
      startMs,
      endMs,
      seconds: Math.max(60, Math.round((endMs - startMs) / 1000)),
      fromTimetable: true,
      autoTrack: true,
    });
    added++;
  });

  if (added > 0) {
    saveDailyPlans();
  }
  return added;
}

const FIXED_DAILY_ROUTINE_SLOTS = [
  { key: 'sleep_am', start: '00:00', end: '06:00', name: 'VSCN + Ngủ', category: 'axis-health' },
  { key: 'lunch', start: '11:30', end: '12:00', name: 'Ăn trưa', category: 'axis-health' },
  { key: 'workout', start: '16:30', end: '17:00', name: 'Thể dục', category: 'axis-health' },
  { key: 'dinner', start: '17:10', end: '18:00', name: 'Tắm + Ăn tối', category: 'axis-health' },
  { key: 'sleep_pm', start: '22:30', end: '23:59', name: 'Ngủ', category: 'axis-health' },
];

function autoSyncFixedRoutineForDate(dateStr) {
  if (!dateStr) return 0;
  const dismissed = getDismissedTkbKeys();
  const existingDayPlans = dailyLogPlans.filter((p) => p.date === dateStr);
  let added = 0;

  FIXED_DAILY_ROUTINE_SLOTS.forEach((slot) => {
    const startMs = hhmmToMsOnDate(dateStr, slot.start);
    const endMs = hhmmToMsOnDate(dateStr, slot.end);
    if (!startMs || !endMs || endMs <= startMs) return;

    const sig = buildTkbPlanSignature(dateStr, slot.start, slot.end, slot.name);
    if (dismissed.has(sig)) return;

    const overlapsExisting = existingDayPlans.some((p) => {
      if (p.startTime === slot.start && p.endTime === slot.end && p.name === slot.name) return true;
      const pStart = Number(p.startMs) || hhmmToMsOnDate(dateStr, p.startTime);
      const pEnd = Number(p.endMs) || hhmmToMsOnDate(dateStr, p.endTime);
      return pStart && pEnd && startMs < pEnd && endMs > pStart;
    });
    if (overlapsExisting) return;

    const planId = `dp_routine_${dateStr}_${slot.key}`;
    const nextItem = {
      id: planId,
      date: dateStr,
      name: slot.name,
      category: slot.category,
      startTime: slot.start,
      endTime: slot.end,
      startMs,
      endMs,
      seconds: Math.max(60, Math.round((endMs - startMs) / 1000)),
      fromFixedRoutine: true,
      autoTrack: false,
    };
    dailyLogPlans.push(nextItem);
    existingDayPlans.push(nextItem);
    added++;
  });

  if (added > 0) {
    saveDailyPlans();
  }
  return added;
}

function setDailyLogDate(dateStr) {
  dailyLogSelectedDate = dateStr || getDailyLogTodayStr();
  renderDailyLogView();
}

function setDailyLogListTab(tab) {
  const nextTab = tab === 'plan' ? 'plan' : 'actual';
  const returningToPlan = nextTab === 'plan' && dailyLogListTab !== nextTab;
  dailyLogListTab = nextTab;
  renderDailyLogView({ alignPlan: returningToPlan });
}

// ============================================================================
// PLAN COMPLETION / ADHERENCE CALCULATION (% HOÀN THÀNH THEO KẾ HOẠCH)
// ============================================================================
function computeDailyPlanAdherence(dayPlans, dayActuals, nowMs = Date.now()) {
  const totalPlanSec = dayPlans.reduce((s, p) => s + getDailyLogElapsedSeconds(p, nowMs), 0);
  if (totalPlanSec <= 0) {
    return { totalPlanSec: 0, matchedSec: 0, pct: 0, byPlanId: new Map() };
  }

  // Group total actual seconds by normalized activity name
  const actualPoolByName = new Map();
  dayActuals.forEach((a) => {
    const k = String(a.name || '').trim().toLowerCase();
    actualPoolByName.set(k, (actualPoolByName.get(k) || 0) + getDailyLogSecondsOnDate(a, dayPlans[0].date, nowMs));
  });

  // Match each plan item against actual pool of the same name (capped at each plan's duration)
  let matchedSec = 0;
  const byPlanId = new Map();
  const remainingPool = new Map(actualPoolByName);

  dayPlans.forEach((p) => {
    const planSec = getDailyLogElapsedSeconds(p, nowMs);
    const k = String(p.name || '').trim().toLowerCase();
    const avail = remainingPool.get(k) || 0;
    const used = Math.min(planSec, avail);
    remainingPool.set(k, Math.max(0, avail - used));
    matchedSec += used;
    byPlanId.set(p.id, {
      doneSec: used,
      planSec,
      pct: planSec > 0 ? Math.min(100, Math.round((used / planSec) * 100)) : 0,
    });
  });

  const pct = Math.min(100, Math.round((matchedSec / totalPlanSec) * 100));
  return { totalPlanSec, matchedSec, pct, byPlanId };
}

// ============================================================================
// MODAL: UNIFIED ACTUAL + PLAN + EDIT (WITH CONTEXTUAL PLAN SUGGESTIONS)
// ============================================================================
function setDailyLogGroups(groups, persist = true) {
  const validGroups = (Array.isArray(groups) ? groups : []).filter((group) =>
    group && typeof group.id === 'string' && /^custom-[a-z0-9-]+$/.test(group.id) &&
    typeof group.name === 'string' && group.name.trim() &&
    typeof group.color === 'string' && /^#[0-9a-f]{6}$/i.test(group.color)
  );
  if (persist) localStorage.setItem(DAILY_LOG_GROUPS_KEY, JSON.stringify(validGroups));
  dailyLogGroups.forEach(({ id }) => delete DAILY_LOG_CATEGORIES[id]);
  dailyLogGroups = validGroups;
  dailyLogGroups.forEach(({ id, name, color }) => {
    DAILY_LOG_CATEGORIES[id] = {
      label: name.trim(),
      color,
      planColor: `${color}73`,
      badge: 'bg-slate-100 text-slate-700',
      soft: 'bg-slate-50 border-slate-200/80',
    };
  });
}

let dailyLogUserPickedCat = false;

function getDailyLogHexCategory(category) {
  if (!category || category === 'other') return 'other';
  if (Object.hasOwn(dailyLogHexGroups, category)) return category;
  const legacy = { study: 'axis-study', health: 'axis-health', life: 'axis-health', leisure: 'axis-discipline', other: 'other' };
  return Object.hasOwn(legacy, category) ? legacy[category] : 'other';
}

function inferDailyLogHexGroup(text) {
  const raw = String(text || '').trim().toLowerCase();
  if (!raw) return 'other';

  // 1. Check custom user axes by label match
  if (typeof getProfileCustomAxes === 'function') {
    for (const ax of getProfileCustomAxes(false)) {
      const lbl = String(ax?.label || '').trim().toLowerCase();
      if (lbl && lbl.length >= 2 && raw.includes(lbl)) {
        return `axis-${ax.key}`;
      }
    }
  }

  // 2. Match built-in hexagon groups by content keywords
  const rules = [
    ['axis-focus', /\b(deep\s*work|deepwork|pomodoro|tập trung|thiền|zen|sprint|không làm phiền|focus|làm dự án|hoàn thành dự án)\b/i],
    ['axis-study', /\b(học|tự học|ôn tập|ôn thi|làm bài|bài tập|đọc sách|đề cương|tiểu luận|flashcard|ielts|toeic|ngoại ngữ|tiếng anh|lập trình|code|coding|lab|slide|bài giảng|nghiên cứu|giải đề|đồ án|môn học|trên lớp|giảng đường)\b/i],
    ['axis-health', /\b(ngủ|ăn sáng|ăn trưa|ăn tối|ăn uống|bữa ăn|nấu ăn|thể dục|tập gym|gym|chạy bộ|bơi|yoga|uống nước|vscn|tắm|nghỉ trưa|đi bộ|khám bệnh|uống thuốc|thể thao|đá bóng|cầu lông|workout|sleep|lunch|dinner|breakfast)\b/i],
    ['axis-finance', /\b(chi tiêu|tài chính|ngân sách|tiết kiệm|chuyển khoản|tiền trọ|học phí|lương|làm thêm|part[\s-]?time|mua sắm|đi chợ|thanh toán|hóa đơn|đầu tư|thu nhập|ghi sổ|chia tiền)\b/i],
    ['axis-discipline', /\b(thói quen|kỷ luật|phản tư|nhật ký|dọn phòng|dọn dẹp|sắp xếp|chốt tuần|rèn luyện|check[\s-]?in|dậy sớm|chuẩn bị ngày mai|habit)\b/i],
    ['axis-time', /\b(lập kế hoạch|kế hoạch|kanban|lịch học|thời khóa biểu|xếp lịch|deadline|lịch trình|quản lý thời gian|ưu tiên|họp nhóm|lịch thi|lịch tuần)\b/i],
  ];
  for (const [axisId, regex] of rules) {
    if (regex.test(raw) && Object.hasOwn(dailyLogHexGroups, axisId)) {
      return axisId;
    }
  }
  return 'other';
}

function handleDailyLogCatChange() {
  dailyLogUserPickedCat = true;
  syncDailyLogQuickPick();
}
window.handleDailyLogCatChange = handleDailyLogCatChange;

function autoClassifyDailyLogName() {
  if (dailyLogUserPickedCat) return;
  const nameEl = document.getElementById('dailyLogNameInput');
  const select = document.getElementById('dailyLogCatSelect');
  if (!nameEl || !select) return;
  const detected = inferDailyLogHexGroup(nameEl.value);
  if (select.value !== detected) {
    select.value = detected;
    syncDailyLogQuickPick();
  }
}
window.autoClassifyDailyLogName = autoClassifyDailyLogName;

function syncDailyLogCategoryOptions(category = 'other') {
  const select = document.getElementById('dailyLogCatSelect');
  if (!select) return;
  syncDailyLogHexGroups();
  const options = [
    new Option(DAILY_LOG_CATEGORIES.other.label, 'other'),
    ...Object.entries(dailyLogHexGroups).map(([id, [label]]) => new Option(label, id)),
  ];
  select.replaceChildren(...options);
  select.value = getDailyLogHexCategory(category);
}

function renderDailyLogSuggestionGrid(list, buttons) {
  const toggle = list.querySelector('[aria-expanded]');
  const expanded = toggle?.getAttribute('aria-expanded') === 'true';
  if (buttons.length <= 8) {
    list.innerHTML = buttons.join('');
    return;
  }
  list.innerHTML = buttons.slice(0, 7).join('') +
    `<button type="button" class="daily-log-suggestion" aria-expanded="${expanded}"
      onclick="toggleDailyLogSuggestions(this)">${expanded ? 'Thu gọn' : 'Xem thêm'}</button>` +
    `<div class="col-span-4 grid grid-cols-4 gap-1.5 ${expanded ? '' : 'hidden'}">${buttons.slice(7).join('')}</div>`;
}

function toggleDailyLogSuggestions(button) {
  const expanded = button.getAttribute('aria-expanded') !== 'true';
  button.setAttribute('aria-expanded', String(expanded));
  button.textContent = expanded ? 'Thu gọn' : 'Xem thêm';
  button.nextElementSibling.classList.toggle('hidden', !expanded);
}

function setDailyLogIcon(containerId, name) {
  const container = document.getElementById(containerId);
  if (!container || container.firstElementChild?.getAttribute('data-lucide') === name) return;

  const icon = document.createElement('i');
  icon.setAttribute('data-lucide', name);
  icon.className = 'w-4 h-4';
  container.replaceChildren(icon);
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function syncDailyLogQuickPick() {
  const list = document.getElementById('dailyLogPresetList');
  if (!list) return;
  const category = document.getElementById('dailyLogCatSelect')?.value || 'other';
  const isOther = category === 'other';
  const axisIcon = isOther ? 'tag' : (LIFE_PULSE_META[category.slice(5)]?.icon || 'activity');
  setDailyLogIcon('dailyLogAxisIcon', axisIcon);
  const iconWrap = document.getElementById('dailyLogAxisIcon');
  const catColor = DAILY_LOG_CATEGORIES[category]?.color || '#64748b';
  if (iconWrap) {
    iconWrap.style.color = catColor;
    iconWrap.style.backgroundColor = `${catColor}1a`;
  }
  const axisHint = document.getElementById('dailyLogAxisHint');
  if (axisHint) {
    axisHint.textContent = isOther
      ? 'Mặc định là Khác (không thuộc nhóm chỉ số). Hệ thống tự chuyển sang nhóm phù hợp khi nhận diện được tên hoạt động.'
      : 'Hoạt động thực tế hôm nay cộng điểm cho chỉ số lục giác đã chọn.';
  }
  const date = dailyLogSelectedDate || getDailyLogTodayStr();
  const categoryIcons = { study: '📚', health: '🌿', life: '🍚', other: '🛵', leisure: '🎮' };
  const existing = [
    ...dailyLogEntries,
    ...dailyLogPlans.filter((item) => item.date === date),
  ];
  const seen = new Set();
  const buttons = existing.flatMap((item) => {
    const name = String(item.name || '').trim();
    const cat = Object.hasOwn(DAILY_LOG_CATEGORIES, item.category) ? item.category : 'other';
    const key = `${getDailyLogHexCategory(cat)}:${name.toLocaleLowerCase('vi')}`;
    if (!name || seen.has(key)) return [];
    seen.add(key);
    return `<button type="button" class="daily-log-suggestion daily-log-preset" title="${escapeHtml(name)}"
      data-name="${escapeHtml(name)}" data-category="${cat}"
      onclick="applyDailyLogPreset(this.dataset.name, this.dataset.category)">
      <span aria-hidden="true">${categoryIcons[cat] || '🗒️'}</span>
      ${escapeHtml(name)}
    </button>`;
  });
  renderDailyLogSuggestionGrid(list, buttons);
  const editing = Boolean(document.getElementById('dailyLogEditId')?.value);
  document.getElementById('dailyLogPresetsWrap')?.classList.toggle('hidden', editing || buttons.length === 0);
}

function renderContextualPlanPickers() {
  const wrap = document.getElementById('dailyLogPlanPickWrap');
  const list = document.getElementById('dailyLogPlanPickList');
  if (!wrap || !list) return;

  const dateStr = getDailyLogTodayStr();
  const recordType = document.getElementById('dailyLogRecordType')?.value || 'actual';
  const editId = document.getElementById('dailyLogEditId')?.value || '';
  const dayPlans = dailyLogPlans
    .filter((p) => p.date === dateStr)
    .map((plan) => ({ plan, ...getDailyLogSlotBounds(plan) }))
    .sort((a, b) => a.start - b.start);

  if (recordType !== 'actual' || editId || dayPlans.length === 0) {
    wrap.classList.add('hidden');
    return;
  }

  const nowMs = Date.now();
  let nearestIdx = 0;
  let bestDist = Infinity;

  dayPlans.forEach(({ start, end }, idx) => {
    if (isCurrentDailyLogSlot(start, end, nowMs)) {
      nearestIdx = idx;
      bestDist = 0;
    } else if (bestDist > 0) {
      const dist = Math.min(Math.abs(nowMs - start), Math.abs(nowMs - (end || start)));
      if (dist < bestDist) {
        bestDist = dist;
        nearestIdx = idx;
      }
    }
  });

  list.innerHTML = dayPlans
    .map(({ plan: p, start, end }, idx) => {
      const inWindow = isCurrentDailyLogSlot(start, end, nowMs);
      const isNearest = idx === nearestIdx;
      const range = `${formatHHMMToAmPm(p.startTime)} – ${formatHHMMToAmPm(p.endTime)}`;
      const catMeta = DAILY_LOG_CATEGORIES[p.category] || DAILY_LOG_CATEGORIES.other;
      return `
        <button type="button" data-plan-pick-idx="${idx}"
          data-daily-log-slot-start="${start}" data-daily-log-slot-end="${end}"
          ${inWindow ? 'data-current-daily-log-slot' : isNearest ? 'data-plan-pick-nearest' : ''}
          onclick="startActivityFromPlan('${p.id}')"
          class="theme-studio-option w-full h-[38px] px-2.5 rounded-lg border text-xs font-bold transition flex items-center justify-between gap-2">
          <span class="flex items-center gap-2 min-w-0">
            <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${catMeta.color}"></span>
            <span class="truncate">${escapeHtml(p.name)}</span>
          </span>
          <span class="quick-pick-detail flex items-center gap-1.5 shrink-0 text-[10px] font-semibold tabular-nums">
            <span>${range}</span>
            <i data-lucide="play" class="w-3 h-3" aria-hidden="true"></i>
          </span>
        </button>
      `;
    })
    .join('');

  wrap.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();

  // Auto-scroll to center the 3 main plans with half-item peek above AND below (~4.0 visible rows)
  requestAnimationFrame(() => {
    const itemHeight = 38;
    const itemPitch = 44; // 38px height + 6px gap (space-y-1.5)
    const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
    if (maxScroll > 0) {
      const targetCenter = nearestIdx * itemPitch + itemHeight / 2;
      const desiredTop = Math.round(targetCenter - list.clientHeight / 2);
      list.scrollTop = Math.max(0, Math.min(maxScroll, desiredTop));
    } else {
      list.scrollTop = 0;
    }
  });
}

function syncDailyLogEndHint() {
  const endEl = document.getElementById('dailyLogEditEndInput');
  const hintEl = document.getElementById('dailyLogEditEndHint');
  const type = document.getElementById('dailyLogRecordType')?.value || 'actual';
  if (!endEl || !hintEl) return;
  const hide = type === 'plan' || Boolean(endEl.value && endEl.value.trim());
  hintEl.classList.toggle('hidden', hide);
}

function resetDailyLogQuickDuration() {
  const endEl = document.getElementById('dailyLogEditEndInput');
  if (endEl) delete endEl.dataset.quickDurationApplied;
}

function setDailyLogPlanDuration(mins) {
  const startEl = document.getElementById('dailyLogEditStartInput');
  const endEl = document.getElementById('dailyLogEditEndInput');
  if (!startEl || !endEl) return;
  const dateStr = dailyLogSelectedDate || getDailyLogTodayStr();
  const startTime = startEl.value || formatDateToHHMM(new Date());
  const baseTime = endEl.dataset.quickDurationApplied ? (endEl.value || startTime) : startTime;
  const baseMs = hhmmToMsOnDate(dateStr, baseTime);
  const endDate = new Date(Math.min(getDayStartTimestamp(dateStr) + 86340000, baseMs + mins * 60000));
  endEl.value = formatDateToHHMM(endDate);
  endEl.dataset.quickDurationApplied = 'true';
  syncDailyLogEndHint();
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
}

function setDailyLogPlanAllDay() {
  const startEl = document.getElementById('dailyLogEditStartInput');
  const endEl = document.getElementById('dailyLogEditEndInput');
  if (startEl) startEl.value = '00:00';
  if (endEl) endEl.value = '23:59';
  syncDailyLogEndHint();
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
}

const FULL_DAY_PLAN_TEMPLATE = [
  { start: '00:00', end: '06:00', name: 'VSCN + Ngủ', category: 'axis-health' },
  { start: '06:00', end: '07:30', name: 'Ăn sáng và lập kế hoạch trong ngày', category: 'axis-time' },
  { start: '07:30', end: '11:30', name: 'Học trên lớp / Tự học sáng', category: 'axis-study' },
  { start: '11:30', end: '12:00', name: 'Ăn trưa', category: 'axis-health' },
  { start: '12:00', end: '13:30', name: 'Nghỉ trưa phục hồi', category: 'axis-health' },
  { start: '13:30', end: '16:30', name: 'Tập trung làm bài hoặc hoàn thành dự án', category: 'axis-focus' },
  { start: '16:30', end: '17:00', name: 'Thể dục', category: 'axis-health' },
  { start: '17:10', end: '18:00', name: 'Tắm + Ăn tối', category: 'axis-health' },
  { start: '18:00', end: '19:30', name: 'Nghỉ ngơi và rà soát chi tiêu', category: 'axis-finance' },
  { start: '19:30', end: '21:30', name: 'Tự học & Ôn tập buổi tối', category: 'axis-study' },
  { start: '21:30', end: '22:30', name: 'Rà soát thói quen và chuẩn bị ngày mai', category: 'axis-discipline' },
  { start: '22:30', end: '23:59', name: 'Ngủ', category: 'axis-health' },
];

function getFullDayPlanTemplate() {
  const custom = typeof getProfileCustomAxes === 'function' ? getProfileCustomAxes() : [];
  const focus = FULL_DAY_PLAN_TEMPLATE.find((slot) => slot.category === 'axis-focus');
  const toMinutes = (time) => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
  };
  const toTime = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  const evening = toMinutes(focus.end);
  const afternoon = toMinutes(focus.start);
  const segments = [focus, ...custom.map(({ key, label }) => ({ name: label, category: `axis-${key}` }))];
  if (segments.length > evening - afternoon) return null;
  const timing = (index) => toTime(afternoon + Math.floor(index * (evening - afternoon) / segments.length));
  return FULL_DAY_PLAN_TEMPLATE.flatMap((slot, slotIndex) => slot === focus
    ? segments.map((item, index) => ({
      ...item,
      key: index === 0 ? slotIndex : item.category,
      start: timing(index),
      end: timing(index + 1),
    }))
    : [{ ...slot, key: slotIndex }]);
}

function normalizeAiDayPlanCategory(cat) {
  const raw = String(cat || '').trim().toLowerCase();
  if (raw.startsWith('axis-')) return getDailyLogHexCategory(raw);
  const map = {
    sleep: 'axis-health',
    health: 'axis-health',
    exercise: 'axis-health',
    meal: 'axis-health',
    life: 'axis-health',
    study: 'axis-study',
    class: 'axis-study',
    work: 'axis-focus',
    focus: 'axis-focus',
    finance: 'axis-finance',
    relax: 'axis-discipline',
    leisure: 'axis-discipline',
    personal: 'axis-discipline',
    discipline: 'axis-discipline',
    other: 'axis-time',
  };
  return getDailyLogHexCategory(map[raw] || raw || 'axis-time');
}

function normalizeAiDayPlanTime(hhmm, isEnd = false) {
  const str = String(hhmm || '').trim().replace(/[hH]/g, ':');
  if (str === '24:00' || str === '24:0') return '23:59';
  const m = str.match(/(\d{1,2}):(\d{1,2})/);
  if (!m) return '';
  let h = parseInt(m[1], 10);
  let min = parseInt(m[2], 10);
  if (Number.isNaN(h) || Number.isNaN(min)) return '';
  if (h >= 24) return '23:59';
  h = Math.max(0, Math.min(23, h));
  min = Math.max(0, Math.min(59, min));
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function normalizeAiDayPlanSlots(rawSlots) {
  if (!Array.isArray(rawSlots) || rawSlots.length === 0) return null;
  const cleaned = [];
  rawSlots.forEach((slot) => {
    if (!slot || typeof slot !== 'object') return;
    const name = String(slot.name || slot.title || slot.activity || slot.task || '').trim();
    if (!name) return;
    let start = normalizeAiDayPlanTime(slot.start || slot.startTime || slot.from || '', false);
    let end = normalizeAiDayPlanTime(slot.end || slot.endTime || slot.to || '', true);
    if ((!start || !end) && typeof slot.time === 'string') {
      const parts = slot.time.split(/[-–—→to]+/i);
      if (parts.length >= 2) {
        if (!start) start = normalizeAiDayPlanTime(parts[0], false);
        if (!end) end = normalizeAiDayPlanTime(parts[1], true);
      }
    }
    if (!start || !end) return;
    const [sh, sm] = start.split(':').map(Number);
    let [eh, em] = end.split(':').map(Number);
    if (eh === 0 && em === 0 && sh >= 18) {
      eh = 23;
      em = 59;
      end = '23:59';
    }
    const sMin = sh * 60 + sm;
    const eMin = eh * 60 + em;
    if (eMin <= sMin) return;
    cleaned.push({
      start,
      end,
      sMin,
      eMin,
      name,
      category: normalizeAiDayPlanCategory(slot.category),
    });
  });
  cleaned.sort((a, b) => a.sMin - b.sMin);
  const toHHMM = (mins) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  const deduped = [];
  let cursor = 0;
  cleaned.forEach((slot) => {
    const s = Math.max(cursor, slot.sMin);
    if (slot.eMin <= s + 4) return;
    deduped.push({
      key: `ai_${deduped.length}`,
      start: toHHMM(s),
      end: toHHMM(slot.eMin),
      name: slot.name,
      category: slot.category,
    });
    cursor = slot.eMin;
  });
  return deduped.length >= 3 ? deduped : null;
}

function loadSavedAiDayPlanTemplate() {
  try {
    const raw = localStorage.getItem(DAILY_LOG_AI_DAY_PLAN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const slots = Array.isArray(parsed) ? parsed : parsed?.slots;
    return normalizeAiDayPlanSlots(slots);
  } catch (_) {
    return null;
  }
}

function saveAiDayPlanTemplate(slots, summary = '') {
  const normalized = normalizeAiDayPlanSlots(slots);
  if (!normalized) return null;
  try {
    localStorage.setItem(
      DAILY_LOG_AI_DAY_PLAN_KEY,
      JSON.stringify({
        updatedAt: Date.now(),
        summary: String(summary || '').trim(),
        slots: normalized,
      })
    );
  } catch (_) {}
  return normalized;
}

function getEffectiveFullDayPlanTemplate() {
  const aiTpl = loadSavedAiDayPlanTemplate();
  if (aiTpl && aiTpl.length > 0) {
    return { source: 'ai', slots: aiTpl };
  }
  return { source: 'default', slots: getFullDayPlanTemplate() };
}

function isDayPlanMatchingTemplate(dayPlans) {
  const { slots: template } = getEffectiveFullDayPlanTemplate();
  if (!template || !Array.isArray(dayPlans) || dayPlans.length !== template.length) return false;
  const sorted = [...dayPlans].sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  return template.every((tpl, idx) => {
    const p = sorted[idx];
    return (
      p &&
      p.startTime === tpl.start &&
      p.endTime === tpl.end &&
      String(p.name || '').trim() === tpl.name &&
      (p.category || 'other') === tpl.category
    );
  });
}

function hasFullDayPlanCreated(dateStr) {
  const dayPlans = dailyLogPlans.filter((p) => p.date === dateStr);
  if (dayPlans.length === 0) return false;
  if (isDayPlanMatchingTemplate(dayPlans)) return true;
  if (dayPlans.some((p) => p.fromTemplate)) return true;
  const totalSec = dayPlans.reduce((s, p) => s + getDailyLogElapsedSeconds(p), 0);
  return totalSec >= 22 * 3600;
}

function syncFullDayTemplateBtnVisibility() {
  const btn = document.getElementById('dailyLogFullDayTemplateBtn');
  if (!btn) return;
  const dateStr = dailyLogSelectedDate || getDailyLogTodayStr();
  btn.classList.toggle('hidden', hasFullDayPlanCreated(dateStr));
}

function applyFullDayPlanTemplate(isRestore = false, explicitSlots = null, customSummary = '') {
  const resolved = explicitSlots
    ? { source: 'ai', slots: explicitSlots }
    : getEffectiveFullDayPlanTemplate();
  const template = resolved.slots;
  const isAiTemplate = resolved.source === 'ai';
  if (!template) {
    showToast('Khung giờ mẫu không đủ để xếp mỗi chỉ số ít nhất một phút.');
    return;
  }
  const dateStr = dailyLogSelectedDate || getDailyLogTodayStr();
  const nextIds = new Set(template.map((slot) => `dp_tpl_${dateStr}_${slot.key}`));

  // Tombstone any replaced custom/random-ID plans for this date so cloud sync won't resurrect duplicates
  if (typeof recordSyncDeletion === 'function') {
    dailyLogPlans.forEach((p) => {
      if (p && p.date === dateStr && p.id && !nextIds.has(p.id)) {
        recordSyncDeletion(p.id);
      }
    });
  }

  // Replace current date's plans with the full 24h template using deterministic IDs
  dailyLogPlans = dailyLogPlans.filter((p) => p.date !== dateStr);
  const nowTs = Date.now();
  template.forEach((slot) => {
    const id = `dp_tpl_${dateStr}_${slot.key}`;
    if (typeof clearSyncDeletion === 'function') clearSyncDeletion(id);
    const startMs = hhmmToMsOnDate(dateStr, slot.start);
    const endMs = hhmmToMsOnDate(dateStr, slot.end);
    const sec = Math.max(60, Math.floor((endMs - startMs) / 1000));
    dailyLogPlans.push({
      id,
      date: dateStr,
      name: slot.name,
      category: slot.category,
      startTime: slot.start,
      endTime: slot.end,
      startMs,
      endMs,
      seconds: sec,
      minutes: Math.max(1, Math.round(sec / 60)),
      fromTemplate: true,
      fromAiPlan: isAiTemplate,
      updatedAt: nowTs,
    });
  });

  saveDailyPlans();
  closeDailyLogAddModal();
  dailyLogListTab = 'plan';
  renderDailyLogView();
  if (typeof triggerHaptic === 'function') triggerHaptic(14);
  if (typeof showToast === 'function') {
    if (isRestore) {
      showToast(
        isAiTemplate
          ? 'Đã khôi phục kế hoạch cả ngày (24h) theo lịch AI đã lưu!'
          : 'Đã khôi phục kế hoạch cả ngày (24h) về mẫu chuẩn mặc định!'
      );
    } else if (isAiTemplate) {
      showToast(
        customSummary
          ? `AI đã tạo kế hoạch 24h: ${customSummary}`
          : 'AI đã tạo kế hoạch cả ngày (24h) — bạn có thể chỉnh sửa từng khung giờ!'
      );
    } else {
      showToast('Đã tạo khung kế hoạch cả ngày (24h) — bạn có thể chỉnh sửa từng khung giờ!');
    }
  }
}

function buildAiDayPlanSnapshot(dateStr) {
  const dayPlans = dailyLogPlans.filter((p) => p.date === dateStr);
  const classes = dayPlans
    .filter((p) => p.fromTimetable || String(p.name || '').startsWith('[TKB]'))
    .map((p) => ({ start: p.startTime, end: p.endTime, name: p.name }));
  const exams = dayPlans
    .filter((p) => p.fromExam || String(p.name || '').startsWith('[Thi]'))
    .map((p) => ({ start: p.startTime, end: p.endTime, name: p.name }));
  const activeTasks = Array.isArray(window.tasks)
    ? window.tasks
        .filter((t) => t && !t.completed)
        .slice(0, 8)
        .map((t) => ({
          title: String(t.title || t.name || '').slice(0, 80),
          category: t.category || 'must',
          dueDate: t.dueDate || '',
        }))
    : [];
  return {
    date: dateStr,
    classes,
    exams,
    tasks: activeTasks,
  };
}

function getDailyLogSignedInUser() {
  try {
    if (typeof window.getKanoCurrentUser === 'function') {
      const u = window.getKanoCurrentUser();
      if (u && u.uid) return u;
    }
    if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
      const app = firebase.apps.find((a) => a.name === 'kano-cloud') || firebase.apps[0];
      if (app && typeof app.auth === 'function') return app.auth().currentUser || null;
    }
  } catch (_) {}
  return null;
}

function getDailyLogAiTrialCount() {
  try {
    return Math.max(0, parseInt(localStorage.getItem(DAILY_LOG_AI_TRIAL_KEY) || '0', 10) || 0);
  } catch (_) {
    return 0;
  }
}

function incrementDailyLogAiTrialCount() {
  try {
    const next = getDailyLogAiTrialCount() + 1;
    localStorage.setItem(DAILY_LOG_AI_TRIAL_KEY, String(next));
    return next;
  } catch (_) {
    return 1;
  }
}

async function generateFullDayPlanWithAi(btnEl = null) {
  if (dailyLogAiPlanLoading) return;
  const user = getDailyLogSignedInUser();
  if (!user || !user.uid) {
    if (typeof showToast === 'function') {
      showToast('Vui lòng đăng nhập Google để tạo kế hoạch cả ngày bằng AI.');
    }
    if (typeof openAccountSyncModal === 'function') openAccountSyncModal();
    return;
  }

  const isPro = typeof window.isKanoProActive === 'function' && window.isKanoProActive();
  if (!isPro && getDailyLogAiTrialCount() >= DAILY_LOG_AI_MAX_FREE_TRIALS) {
    if (typeof window.openProUpgradeModal === 'function') {
      window.openProUpgradeModal({ reason: 'dayplan_trial' });
    } else if (typeof showToast === 'function') {
      showToast('Bạn đã dùng hết 2 lượt dùng thử Tạo kế hoạch 24h AI. Nâng cấp Kano Pro để dùng thoải mái!');
    }
    return;
  }

  const dateStr = dailyLogSelectedDate || getDailyLogTodayStr();
  dailyLogAiPlanLoading = true;
  const originalHtml = btnEl ? btnEl.innerHTML : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.classList.add('opacity-75', 'cursor-wait');
    btnEl.innerHTML = `<span class="inline-block w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent" style="animation:kanoAiRingSpin 0.85s linear infinite;"></span><span>AI đang lập kế hoạch 24h...</span>`;
  }

  try {
    const idToken = await user.getIdToken();
    const snapshot = buildAiDayPlanSnapshot(dateStr);
    const resp = await fetch(DAILY_LOG_AI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        uid: user.uid,
        mode: 'dayplan',
        snapshot,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      throw new Error(data?.error || 'Không thể tạo kế hoạch AI lúc này. Vui lòng thử lại sau.');
    }
    const payload = data?.result || data?.analysis || data || {};
    const rawSlots =
      payload?.slots ||
      payload?.schedule ||
      payload?.plan ||
      payload?.timeline ||
      payload?.items;
    const summary = String(payload?.summary || '').trim();
    const saved = saveAiDayPlanTemplate(rawSlots, summary);
    if (!saved) {
      throw new Error('AI trả về khung giờ chưa đầy đủ. Vui lòng thử bấm tạo lại.');
    }
    applyFullDayPlanTemplate(false, saved, summary);
    if (!isPro) {
      const usedTrials = incrementDailyLogAiTrialCount();
      const left = Math.max(0, DAILY_LOG_AI_MAX_FREE_TRIALS - usedTrials);
      if (typeof showToast === 'function') {
        setTimeout(() => {
          showToast(
            left > 0
              ? `✨ Dùng thử miễn phí: bạn còn ${left} lượt Tạo kế hoạch 24h AI trước khi cần Kano Pro.`
              : '✨ Bạn vừa dùng hết 2 lượt trải nghiệm Tạo kế hoạch 24h AI! Nâng cấp Kano Pro để dùng mỗi ngày.'
          );
        }, 2200);
      }
    }
  } catch (err) {
    if (typeof showToast === 'function') {
      showToast(String(err?.message || err || 'Lỗi khi tạo kế hoạch AI.'));
    }
  } finally {
    dailyLogAiPlanLoading = false;
    if (btnEl && btnEl.isConnected) {
      btnEl.disabled = false;
      btnEl.classList.remove('opacity-75', 'cursor-wait');
      btnEl.innerHTML = originalHtml;
      if (window.lucide?.createIcons) lucide.createIcons();
    }
  }
}

window.generateFullDayPlanWithAi = generateFullDayPlanWithAi;

function confirmRestoreFullDayPlanTemplate() {
  const hasAiPlan = Boolean(loadSavedAiDayPlanTemplate());
  const title = hasAiPlan ? 'Khôi phục kế hoạch 24h của AI?' : 'Áp dụng lại mẫu kế hoạch 24h?';
  const desc = hasAiPlan
    ? 'Kế hoạch của ngày này sẽ được khôi phục lại đúng theo lịch 24h gần nhất do AI đã tạo.'
    : 'Kế hoạch của ngày này sẽ được thay bằng các khung giờ mẫu mặc định theo bộ chỉ số hiện tại.';
  if (typeof openConfirmModal === 'function') {
    openConfirmModal(title, desc, () => applyFullDayPlanTemplate(true));
  } else {
    applyFullDayPlanTemplate(true);
  }
}

function setDailyLogModalType(type) {
  const isPlan = type === 'plan';
  const typeInput = document.getElementById('dailyLogRecordType');
  if (typeInput) typeInput.value = isPlan ? 'plan' : 'actual';

  const actualBtn = document.getElementById('dailyLogModeActualBtn');
  const planBtn = document.getElementById('dailyLogModePlanBtn');
  actualBtn?.setAttribute('aria-pressed', String(!isPlan));
  planBtn?.setAttribute('aria-pressed', String(isPlan));

  const editId = document.getElementById('dailyLogEditId')?.value || '';
  const timeRow = document.getElementById('dailyLogEditTimeRow');
  const durChips = document.getElementById('dailyLogPlanDurChips');
  const autoTrackWrap = document.getElementById('dailyLogAutoTrackWrap');
  const autoTrackInput = document.getElementById('dailyLogAutoTrackInput');
  const hintText = document.getElementById('dailyLogHintText');
  const submitLabel = document.getElementById('dailyLogSubmitLabel');
  const startEl = document.getElementById('dailyLogEditStartInput');
  const endEl = document.getElementById('dailyLogEditEndInput');

  if (!editId) {
    if (timeRow) timeRow.classList.toggle('hidden', !isPlan);
    if (durChips) durChips.classList.toggle('hidden', !isPlan);
    if (autoTrackWrap) autoTrackWrap.classList.toggle('hidden', !isPlan);
    if (autoTrackInput && isPlan) autoTrackInput.checked = false;
    if (submitLabel) submitLabel.textContent = isPlan ? 'Lưu vào kế hoạch' : 'Bắt đầu hoạt động';
    if (hintText) {
      hintText.classList.remove('hidden');
      hintText.innerHTML = isPlan
        ? 'Hoạt động kế hoạch sẽ hiển thị ở <strong>vòng trong đồng hồ 24h</strong> để bạn đối chiếu % hoàn thành với thực tế.'
        : 'Thời gian bắt đầu sẽ <strong>tự động tính ngay khi ấn Bắt đầu hoạt động</strong> và hoạt động trước đó sẽ tự kết thúc.';
    }
    if (isPlan && startEl && endEl && !startEl.value) {
      const now = new Date();
      const end = new Date(now.getTime() + 60 * 60000);
      startEl.value = formatDateToHHMM(now);
      endEl.value = formatDateToHHMM(end);
    }
  }
  syncDailyLogEndHint();
  syncFullDayTemplateBtnVisibility();
  renderContextualPlanPickers();
}

function openDailyLogAddPlanInGap(startTime, endTime) {
  openDailyLogAddModal('plan');
  const startEl = document.getElementById('dailyLogEditStartInput');
  const endEl = document.getElementById('dailyLogEditEndInput');

  let effectiveStart = startTime;
  const dateStr = dailyLogSelectedDate || getDailyLogTodayStr();
  if (dateStr === getDailyLogTodayStr() && startTime && endTime) {
    const now = new Date();
    const nowMs = now.getTime();
    const gapStartMs = hhmmToMsOnDate(dateStr, startTime);
    const gapEndMs = hhmmToMsOnDate(dateStr, endTime);
    // If current time falls inside the empty gap (e.g. gap 07:00-10:00 and now is 09:00), start from now
    if (nowMs > gapStartMs && nowMs < gapEndMs) {
      effectiveStart = formatDateToHHMM(now);
    }
  }

  if (startEl && effectiveStart) startEl.value = effectiveStart;
  if (endEl && endTime) endEl.value = endTime;
  syncDailyLogEndHint();
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
}

function openDailyLogAddModal(defaultType = 'actual') {
  const modal = document.getElementById('dailyLogAddModal');
  if (!modal) return;
  const form = document.getElementById('dailyLogForm');
  if (form) form.reset();
  dailyLogUserPickedCat = false;
  resetDailyLogQuickDuration();
  syncDailyLogCategoryOptions('other');
  document.getElementById('dailyLogPlanPickList').replaceChildren();
  document.getElementById('dailyLogPresetList').replaceChildren();
  const editIdEl = document.getElementById('dailyLogEditId');
  if (editIdEl) editIdEl.value = '';

  const titleEl = document.getElementById('dailyLogModalTitle');
  if (titleEl) titleEl.textContent = 'Ghi nhận hoạt động trong ngày';
  setDailyLogIcon('dailyLogModalIcon', 'notebook-pen');
  const modeTabs = document.getElementById('dailyLogModeTabs');
  if (modeTabs) modeTabs.classList.remove('hidden');

  setDailyLogModalType(defaultType === 'plan' ? 'plan' : 'actual');
  syncDailyLogQuickPick();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => {
    const inp = document.getElementById('dailyLogNameInput');
    if (inp) inp.focus();
  }, 60);
  lucide.createIcons();
}

function openEditDailyLogModal(id, type = 'actual') {
  const isPlan = type === 'plan';
  const pool = isPlan ? dailyLogPlans : dailyLogEntries;
  const item = pool.find((x) => x.id === id);
  const modal = document.getElementById('dailyLogAddModal');
  if (!item || !modal) return;
  resetDailyLogQuickDuration();

  const editIdEl = document.getElementById('dailyLogEditId');
  const typeEl = document.getElementById('dailyLogRecordType');
  const nameEl = document.getElementById('dailyLogNameInput');
  const startEl = document.getElementById('dailyLogEditStartInput');
  const endEl = document.getElementById('dailyLogEditEndInput');

  if (editIdEl) editIdEl.value = item.id;
  if (typeEl) typeEl.value = isPlan ? 'plan' : 'actual';
  dailyLogUserPickedCat = true;
  syncDailyLogCategoryOptions(item.category || 'other');
  syncDailyLogQuickPick();
  if (nameEl) nameEl.value = item.name || '';
  if (startEl) startEl.value = item.startTime || (item.startMs ? formatDateToHHMM(new Date(item.startMs)) : '');
  if (endEl) {
    endEl.value = !isPlan && isDailyLogActive(item)
      ? ''
      : item.endTime || (item.endMs ? formatDateToHHMM(new Date(item.endMs)) : '');
  }

  const titleEl = document.getElementById('dailyLogModalTitle');
  if (titleEl) titleEl.textContent = isPlan ? 'Chỉnh sửa kế hoạch' : 'Chỉnh sửa hoạt động thực tế';
  setDailyLogIcon('dailyLogModalIcon', isPlan ? 'calendar-pen' : 'pencil');
  const submitLabel = document.getElementById('dailyLogSubmitLabel');
  if (submitLabel) submitLabel.textContent = 'Lưu thay đổi';

  const modeTabs = document.getElementById('dailyLogModeTabs');
  if (modeTabs) modeTabs.classList.add('hidden');
  const planPickWrap = document.getElementById('dailyLogPlanPickWrap');
  if (planPickWrap) planPickWrap.classList.add('hidden');
  const hintText = document.getElementById('dailyLogHintText');
  if (hintText) hintText.classList.add('hidden');
  const timeRow = document.getElementById('dailyLogEditTimeRow');
  if (timeRow) timeRow.classList.remove('hidden');
  const durChips = document.getElementById('dailyLogPlanDurChips');
  if (durChips) durChips.classList.toggle('hidden', !isPlan);
  const autoTrackWrap = document.getElementById('dailyLogAutoTrackWrap');
  if (autoTrackWrap) autoTrackWrap.classList.toggle('hidden', !isPlan);
  const autoTrackInput = document.getElementById('dailyLogAutoTrackInput');
  if (autoTrackInput) autoTrackInput.checked = isPlan ? isPlanAutoTrackEnabled(item) : false;

  syncDailyLogEndHint();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => { if (nameEl) nameEl.focus(); }, 60);
  lucide.createIcons();
}

function closeDailyLogAddModal() {
  const modal = document.getElementById('dailyLogAddModal');
  if (!modal) return;
  resetDailyLogQuickDuration();
  const editIdEl = document.getElementById('dailyLogEditId');
  if (editIdEl) editIdEl.value = '';
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function applyDailyLogPreset(name, cat) {
  const recordType = document.getElementById('dailyLogRecordType')?.value || 'actual';
  const editId = document.getElementById('dailyLogEditId')?.value || '';

  // In Actual mode (not editing), 1-tap preset immediately starts the activity just like Plan quick-pick
  if (recordType === 'actual' && !editId) {
    startActualActivityQuick(name, cat);
    return;
  }

  const nameEl = document.getElementById('dailyLogNameInput');
  const catEl = document.getElementById('dailyLogCatSelect');
  if (catEl) catEl.value = getDailyLogHexCategory(cat);
  syncDailyLogQuickPick();
  if (nameEl) nameEl.value = name;
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
}

function startActualActivityQuick(name, category = 'axis-time', planId = null, extraMeta = null) {
  const cleanName = String(name || '').trim();
  if (!cleanName) return;

  const now = new Date();
  const startMs = now.getTime();
  const startTime = formatDateToHHMM(now);
  const dateStr = getDailyLogTodayStr();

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
    name: cleanName,
    category: getDailyLogHexCategory(category),
    ...(planId ? { planId } : {}),
    ...(extraMeta && typeof extraMeta === 'object' ? extraMeta : {}),
    updatedAt: startMs,
  });

  saveDailyLogs();
  closeDailyLogAddModal();
  dailyLogSelectedDate = dateStr;
  dailyLogListTab = 'actual';
  renderDailyLogView();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  if (typeof triggerHaptic === 'function') triggerHaptic(12);
  if (typeof showToast === 'function') {
    showToast(
      finishedNames.length > 0
        ? `Đã chốt "${finishedNames[0]}" và bắt đầu "${cleanName}"`
        : `Đang ghi nhận "${cleanName}" từ ${formatHHMMToAmPm(startTime)}`
    );
  }
}

function finishDailyLogEntry(id, finishMs = Date.now(), silent = false) {
  const item = dailyLogEntries.find((x) => x.id === id);
  if (!item || !isDailyLogActive(item)) return null;

  const endMs = Math.max(item.startMs + 1000, finishMs);
  const elapsedSec = Math.max(1, Math.floor((endMs - item.startMs) / 1000));
  const today = getDailyLogTodayStr();
  const finishesToday = endMs >= getDayStartTimestamp(today) && endMs < getNextDailyLogDayStart(today);
  const intake = !silent && finishesToday ? getDailyLogIntake(item.name) : null;
  const recordsIntake = Boolean(intake && (intake.meal || intake.waterCups));
  if (recordsIntake) ensureHealthToday(today);
  const previousWater = intake?.waterCups ? getHealthWaterCups() : 0;
  const previousScore = intake?.waterCups ? getLiveHealthNetScore() : 0;
  item.updatedAt = Math.max(Date.now(), getDailyLogEntryRevision(item) + 1);
  item.endMs = endMs;
  item.endTime = formatDateToHHMM(new Date(endMs));
  item.seconds = elapsedSec;
  item.minutes = Math.max(1, Math.round(elapsedSec / 60));
  if (recordsIntake) item.countHealthIntake = true;

  if (!silent) {
    saveDailyLogs();
    const fillSleep = typeof updateHealthMetric === 'function' && isDailyLogSleepActivity(item) && finishesToday;
    if (fillSleep) updateHealthMetric('sleepHours', elapsedSec / 3600);
    if (recordsIntake) refreshHealthAfterJournalIntake(previousWater, previousScore, Boolean(intake.waterCups));
    renderDailyLogView();
    if (typeof showToast === 'function') {
      const updates = [];
      if (fillSleep) updates.push('giấc ngủ');
      if (intake?.meal) updates.push(`bữa ${HEALTH_MEAL_LABELS[intake.meal].toLowerCase()}`);
      if (intake?.waterCups) updates.push(`${intake.waterCups} ly nước`);
      const healthStatus = updates.length ? ` · Đã cập nhật ${updates.join(' và ')} trong Sức khỏe` : '';
      showToast(`Đã kết thúc "${item.name}" (${formatDurationSeconds(elapsedSec, elapsedSec < 60)})${healthStatus}`);
    }
  }
  if (item.sourceTaskId && typeof window.pauseKanbanTaskFromDailyLog === 'function') {
    window.pauseKanbanTaskFromDailyLog(item.sourceTaskId, endMs);
  }
  return item;
}

function syncTaskStartToDailyLog(task) {
  if (!task || !task.title) return { finishedNames: [], entry: null };
  const cleanName = String(task.title).trim();
  if (!cleanName) return { finishedNames: [], entry: null };

  const now = new Date();
  const startMs = Number(task.startedAt) || now.getTime();
  const startDate = new Date(startMs);
  const startTime = formatDateToHHMM(startDate);
  const dateStr = getDailyLogTodayStr();

  const finishedNames = [];
  dailyLogEntries.forEach((entry) => {
    if (isDailyLogActive(entry)) {
      finishDailyLogEntry(entry.id, startMs, true);
      finishedNames.push(entry.name);
    }
  });

  const inferred = typeof inferDailyLogHexGroup === 'function'
    ? inferDailyLogHexGroup(`${cleanName} ${task.content || ''}`)
    : 'axis-time';
  const category = inferred && inferred !== 'other' ? inferred : 'axis-time';

  const newEntry = {
    id: 'dl_' + startMs,
    date: dateStr,
    startTime,
    startMs,
    endTime: null,
    endMs: null,
    seconds: 0,
    minutes: 0,
    time: formatHHMMToAmPm(startTime),
    name: cleanName,
    category: getDailyLogHexCategory(category),
    sourceTaskId: task.id,
    kanoCategory: task.category || 'must',
    updatedAt: startMs,
  };
  dailyLogEntries.unshift(newEntry);

  saveDailyLogs();
  dailyLogSelectedDate = dateStr;
  dailyLogListTab = 'actual';
  if (typeof renderDailyLogView === 'function') renderDailyLogView();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  return { finishedNames, entry: newEntry };
}
window.syncTaskStartToDailyLog = syncTaskStartToDailyLog;

function syncTaskStopToDailyLog(taskId, finishMs = Date.now()) {
  if (!taskId) return false;
  let stopped = false;
  dailyLogEntries.forEach((entry) => {
    if (isDailyLogActive(entry) && entry.sourceTaskId === taskId) {
      finishDailyLogEntry(entry.id, finishMs, true);
      stopped = true;
    }
  });
  if (stopped) {
    saveDailyLogs();
    if (typeof renderDailyLogView === 'function') renderDailyLogView();
    if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  }
  return stopped;
}
window.syncTaskStopToDailyLog = syncTaskStopToDailyLog;

function startActivityFromPlan(planId) {
  const plan = dailyLogPlans.find((p) => p.id === planId);
  if (!plan) return;
  const autoEndMs = isPlanAutoTrackEnabled(plan) ? getDailyLogAutoEnd(plan) : null;
  const extra = autoEndMs ? { autoEndMs } : null;
  startActualActivityQuick(plan.name, plan.category || 'study', plan.id, extra);
}

function addDailyLogEntry(e) {
  e.preventDefault();
  const editId = document.getElementById('dailyLogEditId')?.value.trim() || '';
  const recordType = document.getElementById('dailyLogRecordType')?.value || 'actual';
  const name = document.getElementById('dailyLogNameInput')?.value.trim() || '';
  const category = getDailyLogHexCategory(document.getElementById('dailyLogCatSelect')?.value);
  if (!name) return;

  const dateStr = dailyLogSelectedDate || getDailyLogTodayStr();
  const dayStart = getDayStartTimestamp(dateStr);

  // 1. PLAN MODE (Add or Edit planned activity)
  if (recordType === 'plan') {
    const startVal = document.getElementById('dailyLogEditStartInput')?.value || formatDateToHHMM(new Date());
    let endVal = document.getElementById('dailyLogEditEndInput')?.value || '';
    const startMs = hhmmToMsOnDate(dateStr, startVal);
    let endMs = endVal ? hhmmToMsOnDate(dateStr, endVal) : startMs + 3600000;
    if (endMs <= startMs) endMs = Math.min(dayStart + 86340000, startMs + 1800000);
    endVal = formatDateToHHMM(new Date(endMs));
    const sec = Math.max(60, Math.floor((endMs - startMs) / 1000));

    const autoTrack = Boolean(document.getElementById('dailyLogAutoTrackInput')?.checked);

    if (editId) {
      const plan = dailyLogPlans.find((p) => p.id === editId);
      if (plan) {
        plan.name = name;
        plan.category = category;
        plan.startTime = startVal;
        plan.endTime = endVal;
        plan.startMs = startMs;
        plan.endMs = endMs;
        plan.seconds = sec;
        plan.minutes = Math.max(1, Math.round(sec / 60));
        plan.autoTrack = autoTrack;
        if (autoTrack) setDismissedAutoPlanId(plan.id, false);
      }
      saveDailyPlans();
      if (autoTrack) syncAutoTrackedDailyActivities(Date.now(), { skipRender: true, silent: true });
      closeDailyLogAddModal();
      renderDailyLogView();
      if (typeof showToast === 'function') showToast(`Đã cập nhật kế hoạch "${name}"`);
      return;
    }

    dailyLogPlans.push({
      id: 'dp_' + Date.now(),
      date: dateStr,
      name,
      category,
      startTime: startVal,
      endTime: endVal,
      startMs,
      endMs,
      seconds: sec,
      minutes: Math.max(1, Math.round(sec / 60)),
      autoTrack,
    });
    saveDailyPlans();
    if (autoTrack) syncAutoTrackedDailyActivities(Date.now(), { skipRender: true, silent: true });
    e.target.reset();
    closeDailyLogAddModal();
    dailyLogListTab = 'plan';
    renderDailyLogView();
    if (typeof triggerHaptic === 'function') triggerHaptic(10);
    if (typeof showToast === 'function') {
      showToast(`Đã lên kế hoạch "${name}" (${formatHHMMToAmPm(startVal)}–${formatHHMMToAmPm(endVal)})`);
    }
    return;
  }

  // 2. ACTUAL MODE — Edit existing actual activity
  if (editId) {
    const item = dailyLogEntries.find((x) => x.id === editId);
    if (item) {
      item.updatedAt = Math.max(Date.now(), getDailyLogEntryRevision(item) + 1);
      item.name = name;
      item.category = category;
      const startVal = document.getElementById('dailyLogEditStartInput')?.value || '';
      const endVal = document.getElementById('dailyLogEditEndInput')?.value || '';
      const baseDate = item.date || dateStr;

      if (startVal && startVal.includes(':')) {
        item.startTime = startVal;
        item.startMs = hhmmToMsOnDate(baseDate, startVal);
        item.time = formatHHMMToAmPm(startVal);
      }

      if (endVal && endVal.includes(':')) {
        let nextEndMs = hhmmToMsOnDate(baseDate, endVal);
        if (item.startMs && nextEndMs < item.startMs) {
          const [hours, minutes] = endVal.split(':').map(Number);
          nextEndMs = new Date(getNextDailyLogDayStart(baseDate)).setHours(hours, minutes);
        } else if (item.startMs && nextEndMs === item.startMs) {
          nextEndMs += 60000;
        }
        item.endTime = formatDateToHHMM(new Date(nextEndMs));
        item.endMs = nextEndMs;
        const sec = item.startMs ? Math.max(60, Math.floor((nextEndMs - item.startMs) / 1000)) : 60;
        item.seconds = sec;
        item.minutes = Math.max(1, Math.round(sec / 60));
      } else if (item.startMs) {
        item.endTime = null;
        item.endMs = null;
      }

      saveDailyLogs();
      closeDailyLogAddModal();
      renderDailyLogView();
      if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
      if (typeof triggerHaptic === 'function') triggerHaptic(10);
      if (typeof showToast === 'function') showToast(`Đã cập nhật "${name}"`);
    }
    return;
  }

  startActualActivityQuick(name, category);
}

function deleteDailyLogEntry(id, type = 'actual') {
  if (type === 'plan') {
    const idx = dailyLogPlans.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const removed = dailyLogPlans[idx];
    const tkbSig =
      removed &&
      (removed.fromTimetable ||
        removed.fromExam ||
        removed.fromFixedRoutine ||
        String(removed.name || '').startsWith('[TKB] ') ||
        String(removed.name || '').startsWith('[Thi] '))
        ? buildTkbPlanSignature(removed.date, removed.startTime, removed.endTime, removed.name)
        : '';
    if (tkbSig) setDismissedTkbKey(tkbSig, true);
    if (typeof recordSyncDeletion === 'function') recordSyncDeletion(id);
    dailyLogPlans = dailyLogPlans.filter((x) => x.id !== id);
    saveDailyPlans();
    renderDailyLogView();
    if (typeof pushUndoAction === 'function') {
      pushUndoAction(`Đã xóa kế hoạch "${removed.name || ''}"`, () => {
        if (tkbSig) setDismissedTkbKey(tkbSig, false);
        if (typeof clearSyncDeletion === 'function') clearSyncDeletion(id);
        removed.updatedAt = Date.now();
        dailyLogPlans.splice(Math.min(idx, dailyLogPlans.length), 0, removed);
        saveDailyPlans();
        renderDailyLogView();
      });
    } else if (typeof showToast === 'function') {
      showToast('Đã xóa hoạt động khỏi kế hoạch');
    }
    return;
  }
  const idx = dailyLogEntries.findIndex((x) => x.id === id);
  if (idx < 0) return;
  const removed = dailyLogEntries[idx];
  const removedRevision = getDailyLogEntryRevision(removed);
  const dismissedAutoPlanId = removed && removed.autoTracked && removed.planId ? removed.planId : '';
  if (dismissedAutoPlanId) setDismissedAutoPlanId(dismissedAutoPlanId, true);
  if (typeof recordSyncDeletion === 'function') recordSyncDeletion(id, removedRevision);
  dailyLogEntries = dailyLogEntries.filter((x) => x.id !== id);
  saveDailyLogs();
  renderDailyLogView();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  if (typeof pushUndoAction === 'function') {
    pushUndoAction(`Đã xóa hoạt động "${removed.name || ''}"`, () => {
      if (dismissedAutoPlanId) setDismissedAutoPlanId(dismissedAutoPlanId, false);
      if (typeof clearSyncDeletion === 'function') clearSyncDeletion(id);
      removed.updatedAt = Math.max(Date.now(), removedRevision + 1);
      dailyLogEntries.splice(Math.min(idx, dailyLogEntries.length), 0, removed);
      saveDailyLogs();
      renderDailyLogView();
      if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
    });
  } else if (typeof showToast === 'function') {
    showToast('Đã xóa hoạt động khỏi nhật ký');
  }
}

// ============================================================================
// 24-HOUR DUAL-RING CLOCK CHART (OUTER = ACTUAL, INNER = PLAN)
// ============================================================================
function buildDailyLogClockSegments(items, dateStr, nowMs = Date.now(), isPlanRing = false) {
  const dayStartMs = getDayStartTimestamp(dateStr);
  const DAY_SEC = 86400;
  let legacyCursor = 0;
  const intervals = [];

  items.forEach((item) => {
    const catKey = DAILY_LOG_CATEGORIES[item.category] ? item.category : 'other';
    const catMeta = DAILY_LOG_CATEGORIES[catKey];
    const active = !isPlanRing && dateStr === getDailyLogTodayStr() && isDailyLogActive(item);
    let sSec;
    let eSec;

    if (item.startMs) {
      sSec = Math.max(0, Math.min(DAY_SEC - 1, (item.startMs - dayStartMs) / 1000));
      if (!isPlanRing && isDailyLogActive(item)) {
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
        color: isPlanRing ? catMeta.planColor : catMeta.color,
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
      segments.push({ isGap: true, label: '__gap__', category: null, seconds: segStart - cursor, startSec: cursor, endSec: segStart });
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
        isPlanRing,
      });
      cursor = segEnd;
    }
  });

  if (cursor < DAY_SEC) {
    segments.push({ isGap: true, label: '__gap__', category: null, seconds: DAY_SEC - cursor, startSec: cursor, endSec: DAY_SEC });
  }

  return segments;
}

const dailyLogClockDialPlugin = {
  id: 'dailyLogClockDial',
  afterDatasetsDraw(chart) {
    const outerMeta = chart.getDatasetMeta(0);
    const innerMeta = chart.getDatasetMeta(1);
    if (!outerMeta || !Array.isArray(outerMeta.data) || outerMeta.data.length === 0) return;

    const firstOuter = outerMeta.data[0].getProps(['x', 'y', 'innerRadius', 'outerRadius'], true);
    const { x: cx, y: cy, outerRadius } = firstOuter;
    const deepestInner =
      innerMeta && innerMeta.data && innerMeta.data[0]
        ? innerMeta.data[0].getProps(['innerRadius'], true).innerRadius
        : firstOuter.innerRadius;
    if (!outerRadius) return;

    const dark = isDarkMode();
    const ctx = chart.ctx;

    ctx.save();

    // 1. Draw 24-hour clock ticks and localized labels around the outer edge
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
        const ampm = getClockDayPeriod(h);
        ctx.fillStyle = dark ? '#94a3b8' : '#64748b';
        ctx.font = '700 9.5px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${h12} ${ampm}`, cx + Math.cos(angle) * lr, cy + Math.sin(angle) * lr);
      }
    }

    // 2. Current-time indicator needle across both rings when viewing today
    if (dailyLogSelectedDate === getDailyLogTodayStr()) {
      const now = new Date();
      const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
      const nowAngle = (nowSec / 86400) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(nowAngle) * (deepestInner - 2), cy + Math.sin(nowAngle) * (deepestInner - 2));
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

    // 3. Thin fixed outer highlight ring for selected category
    if (dailyLogHighlightedCat) {
      const catMeta = DAILY_LOG_CATEGORIES[dailyLogHighlightedCat];
      const strokeColor = catMeta ? catMeta.color : '#2563eb';
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.shadowColor = strokeColor + '66';
      ctx.shadowBlur = 5;

      outerMeta.data.forEach((arc, idx) => {
        const seg = dailyLogChartActualSegments[idx];
        if (!seg || seg.isGap || seg.category !== dailyLogHighlightedCat) return;
        const props = arc.getProps(['x', 'y', 'outerRadius', 'startAngle', 'endAngle'], true);
        if (props.endAngle <= props.startAngle) return;
        ctx.beginPath();
        ctx.arc(props.x, props.y, props.outerRadius + 5, props.startAngle, props.endAngle);
        ctx.stroke();
      });
      ctx.shadowBlur = 0;
    }

    // 4. Center summary: Plan adherence % (when plans exist) + Actual tracked duration
    const dateStr = dailyLogSelectedDate || getDailyLogTodayStr();
    const dayActuals = getDailyLogActualsForDate(dateStr);
    const dayPlans = dailyLogPlans.filter((x) => x.date === dateStr);
    const adh = computeDailyPlanAdherence(dayPlans, dayActuals);
    const totalActiveSec = dailyLogChartActualSegments.reduce((s, seg) => (seg.isGap ? s : s + seg.seconds), 0);
    const hasRunning = dailyLogChartActualSegments.some((seg) => seg.isActive);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (adh.totalPlanSec > 0) {
      ctx.fillStyle = adh.pct >= 80 ? '#10b981' : '#2563eb';
      ctx.font = '800 18px Inter, system-ui, sans-serif';
      ctx.fillText(`${adh.pct}%`, cx, cy - 8);
      ctx.fillStyle = dark ? '#94a3b8' : '#64748b';
      ctx.font = '700 9.5px Inter, system-ui, sans-serif';
      ctx.fillText('đúng kế hoạch', cx, cy + 8);
      ctx.font = '600 9px Inter, system-ui, sans-serif';
      ctx.fillText(formatDurationSeconds(totalActiveSec, totalActiveSec < 3600 && hasRunning), cx, cy + 21);
    } else {
      ctx.fillStyle = dark ? '#f8fafc' : '#0f172a';
      ctx.font = '800 16px Inter, system-ui, sans-serif';
      ctx.fillText(formatDurationSeconds(totalActiveSec, totalActiveSec < 3600 && hasRunning), cx, cy - 7);
      ctx.fillStyle = dark ? '#94a3b8' : '#64748b';
      ctx.font = '600 10px Inter, system-ui, sans-serif';
      ctx.fillText('trên đồng hồ 24h', cx, cy + 11);
    }

    ctx.restore();
  },
};

function syncDailyLogCategoryCardStyles() {
  document.querySelectorAll('[data-dailylog-cat-card]').forEach((card) => {
    const key = card.getAttribute('data-dailylog-cat-card');
    const active = dailyLogHighlightedCat === key;
    card.setAttribute('aria-pressed', String(active));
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
  if (dailyLogPieChart) dailyLogPieChart.update('none');
}

function renderDailyLogPieChart(dayActuals, dayPlans) {
  const canvas = document.getElementById('dailyLogPieCanvas');
  if (!canvas || typeof Chart === 'undefined') return;

  if (dailyLogPieChart) {
    dailyLogPieChart.destroy();
    dailyLogPieChart = null;
  }

  const dark = isDarkMode();
  const gapOuter = dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.16)';
  const gapInner = dark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(148, 163, 184, 0.11)';

  const dateStr = dailyLogSelectedDate || getDailyLogTodayStr();
  const actualSegs = buildDailyLogClockSegments(dayActuals, dateStr, Date.now(), false);
  const planSegs = buildDailyLogClockSegments(dayPlans, dateStr, Date.now(), true);
  dailyLogChartActualSegments = actualSegs;
  dailyLogChartPlanSegments = planSegs;

  dailyLogPieChart = new Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    plugins: [dailyLogClockDialPlugin],
    data: {
      labels: actualSegs.map((s) => s.label),
      datasets: [
        {
          label: 'Thực tế',
          weight: 1.35,
          data: actualSegs.map((s) => Number((s.seconds / 60).toFixed(3))),
          backgroundColor: actualSegs.map((s) => (s.isGap ? gapOuter : s.color)),
          borderColor: actualSegs.map((s) => (s.isGap ? 'transparent' : dark ? '#0f172a' : '#ffffff')),
          borderWidth: actualSegs.map((s) => (s.isGap ? 0 : 1.5)),
          hoverOffset: 0,
        },
        {
          label: 'Kế hoạch',
          weight: 0.9,
          data: planSegs.map((s) => Number((s.seconds / 60).toFixed(3))),
          backgroundColor: planSegs.map((s) => (s.isGap ? gapInner : s.color)),
          borderColor: planSegs.map((s) => (s.isGap ? 'transparent' : dark ? '#0f172a' : '#ffffff')),
          borderWidth: planSegs.map((s) => (s.isGap ? 0 : 1.5)),
          hoverOffset: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      rotation: 0,
      cutout: '50%',
      layout: { padding: 34 },
      animation: { duration: 450 },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.94)',
          filter: (item) => {
            const seg =
              item.datasetIndex === 0
                ? dailyLogChartActualSegments[item.dataIndex]
                : dailyLogChartPlanSegments[item.dataIndex];
            return Boolean(seg && !seg.isGap);
          },
          callbacks: {
            title: (items) => {
              const first = items[0];
              if (!first) return '';
              const seg =
                first.datasetIndex === 0
                  ? dailyLogChartActualSegments[first.dataIndex]
                  : dailyLogChartPlanSegments[first.dataIndex];
              const prefix = first.datasetIndex === 0 ? '▶ Thực tế' : '🗓 Kế hoạch';
              return seg ? `${prefix}: ${seg.label}` : '';
            },
            label: (ctx) => {
              const seg =
                ctx.datasetIndex === 0
                  ? dailyLogChartActualSegments[ctx.dataIndex]
                  : dailyLogChartPlanSegments[ctx.dataIndex];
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
  dailyLogOverviewObserver?.disconnect();
  dailyLogOverviewObserver = null;
  if (dailyLogRenderFrame !== null) {
    cancelAnimationFrame(dailyLogRenderFrame);
    dailyLogRenderFrame = null;
  }
  if (dailyLogLiveInterval) {
    clearInterval(dailyLogLiveInterval);
    dailyLogLiveInterval = null;
  }
}

function tickDailyLogRealtime() {
  if (document.hidden) return;
  const wrap = document.getElementById('dailyLogViewWrap');
  const tab = document.getElementById('tab-dailylog');
  if (!wrap || !tab || tab.classList.contains('hidden')) {
    stopDailyLogLiveTicker();
    return;
  }

  if (updateDailyLogSelectedDay()) {
    renderDailyLogView();
    return;
  }
  const nowMs = Date.now();
  const dateStr = dailyLogSelectedDate || getDailyLogTodayStr();
  const dayActuals = getDailyLogActualsForDate(dateStr, nowMs);
  const dayPlans = dailyLogPlans.filter((x) => x.date === dateStr);
  const activeItems = dayActuals.filter(isDailyLogActive);
  if (activeItems.length === 0) {
    stopDailyLogLiveTicker();
    return;
  }

  // Immediately handle auto-end or auto-start transitions on the exact second while viewing the clock
  if (syncAutoTrackedDailyActivities(nowMs)) return;

  let totalSec = 0;
  const byCatSec = {};
  Object.keys(DAILY_LOG_CATEGORIES).forEach((k) => { byCatSec[k] = 0; });

  dayActuals.forEach((item) => {
    const sec = getDailyLogSecondsOnDate(item, dateStr, nowMs);
    totalSec += sec;
    const catKey = DAILY_LOG_CATEGORIES[item.category] ? item.category : 'other';
    byCatSec[catKey] += sec;

    if (isDailyLogActive(item)) {
      const badgeEl = document.querySelector(`[data-dailylog-live-id="${item.id}"]`);
      if (badgeEl) badgeEl.textContent = formatDurationSeconds(sec, true);
    }
  });

  const totalEl = document.getElementById('dailyLogTotalText');
  if (totalEl) totalEl.textContent = formatDurationSeconds(totalSec, totalSec < 3600);
  const pctEl = document.getElementById('dailyLogDayPctText');
  if (pctEl) pctEl.textContent = `/ 24h (${Math.min(100, Math.round((totalSec / 86400) * 100))}%)`;

  // Update plan adherence live
  const adh = computeDailyPlanAdherence(dayPlans, dayActuals, nowMs);
  const adhPctEl = document.getElementById('dailyPlanAdherencePct');
  if (adhPctEl) adhPctEl.textContent = `${adh.pct}%`;
  const adhBarEl = document.getElementById('dailyPlanAdherenceBar');
  if (adhBarEl) adhBarEl.style.width = `${adh.pct}%`;
  const adhSubEl = document.getElementById('dailyPlanAdherenceSub');
  if (adhSubEl) {
    adhSubEl.textContent = `${formatDurationSeconds(adh.matchedSec, false)} / ${formatDurationSeconds(adh.totalPlanSec, false)} kế hoạch`;
  }

  Object.keys(dailyLogHexGroups).forEach((k) => {
    const tEl = document.querySelector(`[data-dailylog-cat-time="${k}"]`);
    const pEl = document.querySelector(`[data-dailylog-cat-pct="${k}"]`);
    const sec = byCatSec[k] || 0;
    const pct = totalSec > 0 ? Math.round((sec / totalSec) * 100) : 0;
    if (tEl) tEl.textContent = formatDurationSeconds(sec, false);
    if (pEl) pEl.textContent = `(${pct}%)`;
  });

  if (dailyLogPieChart) {
    const dark = isDarkMode();
    const gapOuter = dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.16)';
    const actualSegs = buildDailyLogClockSegments(dayActuals, dateStr, nowMs, false);
    dailyLogChartActualSegments = actualSegs;
    dailyLogPieChart.data.labels = actualSegs.map((s) => s.label);
    dailyLogPieChart.data.datasets[0].data = actualSegs.map((s) => Number((s.seconds / 60).toFixed(3)));
    dailyLogPieChart.data.datasets[0].backgroundColor = actualSegs.map((s) => (s.isGap ? gapOuter : s.color));
    dailyLogPieChart.data.datasets[0].borderColor = actualSegs.map((s) => (s.isGap ? 'transparent' : dark ? '#0f172a' : '#ffffff'));
    dailyLogPieChart.data.datasets[0].borderWidth = actualSegs.map((s) => (s.isGap ? 0 : 1.5));
    dailyLogPieChart.update('none');
  }
}

function renderDailyLogPlanGap(previous, next) {
  if (!previous?.endMs || !next.startMs) return '';
  const gapSec = Math.floor((next.startMs - previous.endMs) / 1000);
  if (gapSec < 60) return '';
  const start = previous.endTime || formatDateToHHMM(new Date(previous.endMs));
  const end = next.startTime || formatDateToHHMM(new Date(next.startMs));
  const range = `${formatHHMMToAmPm(start)} – ${formatHHMMToAmPm(end)}`;
  const duration = formatDurationSeconds(gapSec, false);
  return `
    <div class="plan-gap-slot" onclick="openDailyLogAddPlanInGap('${start}', '${end}')"
      title="Có khoảng trống ${duration} (${range}) — Bấm để thêm kế hoạch vào khung giờ này">
      <button type="button" onclick="event.stopPropagation(); openDailyLogAddPlanInGap('${start}', '${end}')"
        class="plan-gap-pill inline-flex items-center gap-1 px-3 py-1 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shadow-sm">
        <i data-lucide="plus" class="w-3 h-3"></i>
        <span>Thêm vào khoảng trống · ${range} (${duration})</span>
      </button>
    </div>`;
}

function renderDailyLogRows(rows, detailsId, label, open) {
  const isCategorySummary = detailsId === 'dailyLogExtraCategories';
  const visibleLimit = isCategorySummary ? 8 : 4;
  const extraRows = rows.slice(visibleLimit);
  const primaryGrid = isCategorySummary ? 'disclosure-card-grid' : 'grid grid-cols-1 gap-2';
  const extraGrid = isCategorySummary ? primaryGrid : 'daily-log-extra-grid grid grid-cols-1 gap-2';
  return `
    <div class="${primaryGrid}">${rows.slice(0, visibleLimit).join('')}</div>
    ${extraRows.length ? `<details id="${detailsId}" class="group mt-0.5" ${open ? 'open' : ''}>
      ${renderExtraItemsSummary(`${extraRows.length} ${label}`)}
      <div class="${extraGrid} mt-0.5">${extraRows.join('')}</div>
    </details>` : ''}
  `;
}

function rememberDailyLogPlanPosition(list = document.getElementById('dailyLogItemsList')) {
  const day = list?.dataset.planDate;
  if (!day || !list.clientHeight) return;
  dailyLogPlanPositions.set(day, {
    top: list.scrollTop,
    atEnd: list.scrollTop > 0 && list.scrollHeight - list.clientHeight - list.scrollTop <= 1,
    height: list.style.maxHeight,
    width: list.offsetWidth,
  });
}

function restoreDailyLogPlanPosition(list, position, alignPlan) {
  const cards = [...list.querySelectorAll('[data-daily-log-plan-card]')];
  if (cards.length <= 5 || !list.clientWidth) return;
  const origin = list.getBoundingClientRect().top;
  const bounds = cards.map((card) => {
    const rect = card.getBoundingClientRect();
    return { top: rect.top - origin, bottom: rect.bottom - origin };
  });
  list.style.maxHeight = position?.width === list.offsetWidth && position.height
    ? position.height
    : `${Math.ceil(bounds[4].bottom)}px`;
  const scrollTop = position?.top || 0;
  if (!alignPlan) {
    list.scrollTop = scrollTop;
    return;
  }

  const maxScroll = list.scrollHeight - list.clientHeight;
  const currentIndex = cards.findIndex((card) => card.hasAttribute('data-current-daily-log-slot'));
  const currentCard = bounds[currentIndex];
  if (!currentCard && position?.atEnd) {
    list.scrollTop = maxScroll;
    return;
  }

  const height = list.clientHeight;
  const preferredFirst = Math.max(0, currentIndex - 1);
  const target = currentCard
    ? Math.min(maxScroll, Math.max(0, bounds[preferredFirst].top - 14))
    : scrollTop;
  if (target === 0 || target >= maxScroll) {
    list.scrollTop = target;
    return;
  }

  let closest = target;
  let distance = Infinity;
  for (let i = 1; i < bounds.length - 4; i++) {
    const before = bounds[i - 1];
    const first = bounds[i];
    const last = bounds[i + 3];
    const after = bounds[i + 4];
    const min = Math.max(0, before.top + 1, last.bottom - height, after.top + 1 - height,
      currentCard ? currentCard.bottom - height : 0);
    const max = Math.min(maxScroll, before.bottom - 1, first.top, after.bottom - 1 - height,
      currentCard ? currentCard.top : maxScroll);
    if (min > max) continue;
    const centered = (first.top + last.bottom - height) / 2;
    const candidate = Math.min(max, Math.max(min, centered));
    const nextDistance = currentCard ? Math.abs(i - preferredFirst) : Math.abs(candidate - target);
    if (nextDistance < distance) {
      closest = candidate;
      distance = nextDistance;
    }
  }
  list.scrollTop = closest;
}

function syncDailyLogOverviewHeight(wrap) {
  const details = wrap.querySelector('#dailyLogExtraCategories');
  if (!details) return;
  const overview = details.closest('.daily-log-overview');
  const summaryColumn = details.closest('.daily-log-summary-column');
  const toggle = details.firstElementChild;
  const extraGrid = details.lastElementChild;

  function update() {
    if (!overview.getClientRects().length) return;
    const expandedHeight = details.open
      ? extraGrid.getBoundingClientRect().bottom - toggle.getBoundingClientRect().bottom
      : 0;
    const collapsedHeight = Math.max(0, summaryColumn.getBoundingClientRect().height - expandedHeight);
    overview.style.setProperty('--daily-log-closed-height', `${collapsedHeight}px`);
  }

  details.addEventListener('toggle', update);
  if (typeof ResizeObserver === 'function') {
    dailyLogOverviewObserver = new ResizeObserver(update);
    dailyLogOverviewObserver.observe(summaryColumn);
    dailyLogOverviewObserver.observe(extraGrid);
  }
  update();
}

function renderDailyLogView({ alignPlan = false } = {}) {
  const wrap = document.getElementById('dailyLogViewWrap');
  if (!wrap) return;
  syncDailyLogHexGroups();

  const extraCategoriesOpen = wrap.querySelector('#dailyLogExtraCategories')?.open;

  stopDailyLogLiveTicker();

  const todayStr = getDailyLogTodayStr();
  const yesterdayStr = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(-1) : todayStr;
  updateDailyLogSelectedDay(todayStr);
  const listView = `${dailyLogSelectedDate}:${dailyLogListTab}`;
  const isPlanView = dailyLogListTab === 'plan';
  const previousList = wrap.querySelector('#dailyLogItemsList');
  const sameList = previousList?.dataset.view === listView;
  rememberDailyLogPlanPosition(previousList);
  const planPosition = isPlanView ? dailyLogPlanPositions.get(dailyLogSelectedDate) : null;
  const extraItemsOpen = !isPlanView && sameList &&
    previousList.querySelector('#dailyLogExtraItems')?.open;
  // Automatically sync that day's Timetable classes, Exams & Fixed Daily Routine into the 24h plan (skips duplicates, overlaps & user-deleted items)
  autoSyncTimetableForDate(dailyLogSelectedDate);
  autoSyncExamsForDate(dailyLogSelectedDate);
  autoSyncFixedRoutineForDate(dailyLogSelectedDate);
  // Auto-start/end default scheduled activities (Timetable classes & Exams) for today
  syncAutoTrackedDailyActivities(Date.now(), { skipRender: true, silent: true });
  ensureDailyLogAutoTrackScheduler();

  const nowMs = Date.now();
  const dayActuals = getDailyLogActualsForDate(dailyLogSelectedDate, nowMs);
  const dayPlans = dailyLogPlans
    .filter((x) => x.date === dailyLogSelectedDate)
    .sort((a, b) => (a.startMs || 0) - (b.startMs || 0));

  const totalSec = dayActuals.reduce((s, x) => s + getDailyLogSecondsOnDate(x, dailyLogSelectedDate, nowMs), 0);
  const pctOfDay = Math.min(100, Math.round((totalSec / 86400) * 100));
  const hasActive = dayActuals.some(isDailyLogActive);
  const adh = computeDailyPlanAdherence(dayPlans, dayActuals, nowMs);

  // Category breakdown (actual)
  const byCatSec = {};
  Object.keys(DAILY_LOG_CATEGORIES).forEach((k) => { byCatSec[k] = 0; });
  dayActuals.forEach((x) => {
    const k = DAILY_LOG_CATEGORIES[x.category] ? x.category : 'other';
    byCatSec[k] += getDailyLogSecondsOnDate(x, dailyLogSelectedDate, nowMs);
  });

  const categoryCards = Object.keys(dailyLogHexGroups)
    .map((key) => {
      const meta = DAILY_LOG_CATEGORIES[key];
      const sec = byCatSec[key] || 0;
      const pct = totalSec > 0 ? Math.round((sec / totalSec) * 100) : 0;
      const isHighlighted = dailyLogHighlightedCat === key;
      return `
        <button type="button" onclick="toggleDailyLogHighlightCat('${key}')" data-dailylog-cat-card="${key}"
          aria-pressed="${isHighlighted}"
          style="${isHighlighted ? `box-shadow: 0 0 0 2px ${meta.color};` : ''}"
          title="Ấn để làm nổi bật nhóm này trên biểu đồ tròn (ấn lại để tắt)"
          class="w-full min-w-0 min-h-[3.25rem] text-left p-2.5 rounded-xl border ${meta.soft} hover:brightness-[0.98] active:scale-[0.99] flex flex-col gap-1 cursor-pointer transition">
          <div class="flex items-center gap-1.5 min-w-0">
            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${meta.color}"></span>
            <span data-scroll-name class="min-w-0 break-words text-xs font-bold text-slate-800">${escapeHtml(meta.label)}</span>
            <span data-dailylog-cat-active-tag class="${isHighlighted ? '' : 'hidden'} px-1.5 py-0.5 rounded-md text-[9px] font-extrabold bg-white/90 text-slate-700 border border-slate-200/80 shrink-0">Đang chọn</span>
          </div>
          <div class="mt-auto flex flex-wrap items-baseline gap-x-1 pl-4">
            <span data-dailylog-cat-time="${key}" class="text-xs font-extrabold text-slate-900 tabular-nums">${formatDurationSeconds(sec, false)}</span>
            <span data-dailylog-cat-pct="${key}" class="text-[10px] font-semibold text-slate-500">(${pct}%)</span>
          </div>
        </button>
      `;
    });

  // Actual list HTML
  const actualRows =
    dayActuals.length === 0
      ? [`<div class="py-8 px-4 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">
          Chưa có hoạt động thực tế nào cho ngày này. Bấm <strong>+ Ghi thực tế</strong> để bắt đầu tính giờ!
        </div>`]
      : dayActuals
          .map((item) => {
            const meta = DAILY_LOG_CATEGORIES[item.category] || DAILY_LOG_CATEGORIES.other;
            const active = isDailyLogActive(item);
            const sec = getDailyLogSecondsOnDate(item, dailyLogSelectedDate, nowMs);
            const startedEarlier = item.startMs && item.startMs < getDayStartTimestamp(dailyLogSelectedDate);
            const continuesNextDay = item.endMs && item.endMs > getNextDailyLogDayStart(dailyLogSelectedDate);
            const startLabel = startedEarlier ? formatHHMMToAmPm('00:00') : item.startTime ? formatHHMMToAmPm(item.startTime) :
              escapeHtml(String(item.time || '').replace(/\b(?:AM|PM|SA|CH)\s*$/i, (period) =>
                getClockDayPeriod(/^(AM|SA)/i.test(period) ? 0 : 12)));
            const timeRangeLabel = active
              ? `Từ ${startLabel} → Đang diễn ra`
              : continuesNextDay ? `${startLabel} → Sang ngày sau` : item.endTime
                ? `${startLabel} – ${formatHHMMToAmPm(item.endTime)}`
                : startLabel;

            return `
              <div class="hover-card p-3 rounded-xl ${active ? 'bg-blue-50 border-blue-300 ring-1 ring-blue-400/20' : 'bg-slate-50 border-slate-200/80'} border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div class="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0 mt-1 sm:mt-0 ${active ? 'animate-pulse' : ''}" style="background-color:${meta.color}"></span>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span data-scroll-name class="min-w-0 max-w-full text-xs sm:text-sm font-bold text-slate-900 break-words">${escapeHtml(item.name)}</span>
                      <span class="px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${meta.badge}">${escapeHtml(meta.label)}</span>
                      ${item.autoTracked ? '<span class="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800 whitespace-nowrap" title="Tự động ghi nhận theo khung giờ mặc định">⚡ Tự động</span>' : ''}
                      ${active ? '<span class="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-500 text-white whitespace-nowrap">Đang chạy</span>' : ''}
                    </div>
                    <div class="text-[11px] text-slate-500 mt-0.5 tabular-nums">${timeRangeLabel}${startedEarlier ? ' · Tiếp nối từ ngày trước' : ''}</div>
                  </div>
                </div>
                <div class="flex items-center justify-end gap-1.5 shrink-0 pt-2 border-t border-slate-200/60 sm:pt-0 sm:border-t-0">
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
                  <button type="button" onclick="openEditDailyLogModal('${item.id}', 'actual')" title="Chỉnh sửa hoạt động"
                    class="hover-reveal-inline p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition">
                    <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                  </button>
                  <button type="button" onclick="deleteDailyLogEntry('${item.id}', 'actual')" title="Xóa"
                    class="hover-reveal-inline p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
              </div>
            `;
          });

  const isViewingToday = dailyLogSelectedDate === todayStr;

  const hasSavedAiDayPlan = Boolean(loadSavedAiDayPlanTemplate());

  // Planned list HTML
  const planRows =
    dayPlans.length === 0
      ? [`<div class="py-7 px-4 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50 space-y-3">
          <p class="text-xs text-slate-500">
            Chưa có kế hoạch khung giờ cho ngày này. Hãy để AI lập kế hoạch cả ngày 24h theo TKB &amp; công việc của bạn, hoặc tự thêm mục kế hoạch!
          </p>
          <div class="flex flex-wrap items-center justify-center gap-2">
            <button type="button" onclick="generateFullDayPlanWithAi(this)"
              class="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white text-xs font-extrabold shadow-xs transition">
              <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
              <span>Tạo kế hoạch cả ngày bằng AI (24h)</span>
            </button>
            ${
              hasSavedAiDayPlan
                ? `<button type="button" onclick="applyFullDayPlanTemplate(true)"
                    class="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 text-xs font-bold transition">
                    <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                    <span>Khôi phục kế hoạch AI</span>
                  </button>`
                : ''
            }
            <button type="button" onclick="openDailyLogAddModal('plan')"
              class="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>Tự thêm kế hoạch</span>
            </button>
          </div>
        </div>`]
      : dayPlans
          .map((p, idx) => {
            const meta = DAILY_LOG_CATEGORIES[p.category] || DAILY_LOG_CATEGORIES.other;
            const prog = adh.byPlanId.get(p.id) || { doneSec: 0, planSec: getDailyLogElapsedSeconds(p, nowMs), pct: 0 };
            const range = `${formatHHMMToAmPm(p.startTime)} – ${formatHHMMToAmPm(p.endTime)}`;
            const { start, end } = getDailyLogSlotBounds(p);
            const isNowSlot = isViewingToday && isCurrentDailyLogSlot(start, end, nowMs);
            return `
              <div class="min-w-0">
              ${renderDailyLogPlanGap(dayPlans[idx - 1], p)}
              <div data-daily-log-plan-card
                ${isViewingToday ? `data-daily-log-slot-start="${start}" data-daily-log-slot-end="${end}"` : ''}
                ${isNowSlot ? 'data-current-daily-log-slot' : ''}
                class="hover-card p-3 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition bg-indigo-50 border border-indigo-200">
                <div class="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0 mt-1 sm:mt-0" style="background-color:${meta.color}"></span>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span data-scroll-name class="min-w-0 max-w-full text-xs sm:text-sm font-bold text-slate-900 break-words">${escapeHtml(p.name)}</span>
                      <span class="px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${meta.badge}">${escapeHtml(meta.label)}</span>
                      ${isPlanAutoTrackEnabled(p) ? '<span class="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800 whitespace-nowrap" title="Tự động bắt đầu & kết thúc vào Thực tế theo khung giờ">⚡ Tự ghi</span>' : ''}
                      <span data-daily-log-slot-badge class="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-blue-600 text-white whitespace-nowrap">● Khung giờ này</span>
                      <span class="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold whitespace-nowrap ${
                        prog.pct >= 80 ? 'bg-emerald-100 text-emerald-800' : prog.pct > 0 ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-600'
                      }">Đạt ${prog.pct}%</span>
                    </div>
                    <div class="text-[11px] text-slate-500 mt-0.5 tabular-nums">${range} · Dự kiến ${formatDurationSeconds(prog.planSec, false)}</div>
                  </div>
                </div>
                <div class="flex items-center justify-end gap-1.5 shrink-0 pt-2 border-t border-slate-200/60 sm:pt-0 sm:border-t-0">
                  <button type="button" onclick="startActivityFromPlan('${p.id}')" title="Bắt đầu thực hiện ngay hoạt động này"
                    class="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 transition">
                    <i data-lucide="play" class="w-3 h-3"></i>
                    <span>Bắt đầu</span>
                  </button>
                  <button type="button" onclick="openEditDailyLogModal('${p.id}', 'plan')" title="Chỉnh sửa kế hoạch"
                    class="hover-reveal-inline p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition">
                    <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                  </button>
                  <button type="button" onclick="deleteDailyLogEntry('${p.id}', 'plan')" title="Xóa kế hoạch"
                    class="hover-reveal-inline p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
              </div>
              </div>
            `;
          });

  wrap.innerHTML = `
    <div class="space-y-4">
      <!-- Top Header & Date Controls -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3.5">
        <div>
          <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 mb-1.5">
            <i data-lucide="pie-chart" class="w-3.5 h-3.5"></i>
            ${escapeHtml(typeof getThemeModuleText === 'function' ? getThemeModuleText('dailyLogBadge') : 'Theo dõi 24 giờ thực tế')}
          </span>
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-base sm:text-xl font-bold text-slate-900">${escapeHtml(typeof getTabDisplayTitle === 'function' ? getTabDisplayTitle('dailylog') : 'Nhật ký sinh hoạt trong ngày')}</h2>
            <span class="kano-help-tip">
              <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả nhật ký sinh hoạt" aria-expanded="false">?</button>
              <span class="kano-help-tip-popover" role="tooltip">Đồng hồ 2 vòng 24h: <strong>Vòng trong = Kế hoạch</strong> · <strong>Vòng ngoài = Thực tế</strong> — tự đo % hoàn thành theo kế hoạch.</span>
            </span>
          </div>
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
            Thực tế: <span id="dailyLogTotalText" data-live-timer="1" class="text-blue-600 font-extrabold tabular-nums">${formatDurationSeconds(totalSec, totalSec < 3600 && hasActive)}</span>
            <span id="dailyLogDayPctText" class="text-slate-400 font-semibold">/ 24h (${pctOfDay}%)</span>
          </div>
        </div>
      </div>

      <!-- Dual-Ring 24h Clock + Plan Adherence & Category Summary -->
      <div class="daily-log-overview grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div class="daily-log-clock-panel lg:col-span-6 min-w-0 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 flex flex-col gap-2.5">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <i data-lucide="pie-chart" class="w-4 h-4 text-blue-600"></i>
              Đồng hồ 24h · Kế hoạch &amp; Thực tế
            </h3>
            ${hasActive ? '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>Đang chạy</span>' : ''}
          </div>
          <div class="flex items-center gap-3 text-[11px] font-semibold text-slate-500">
            <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-blue-600"></span>Vòng ngoài: Thực tế</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-full bg-blue-600/45 border border-blue-400"></span>Vòng trong: Kế hoạch</span>
          </div>
          <div class="relative w-full h-[290px] sm:h-[320px] shrink-0 my-auto">
            <canvas id="dailyLogPieCanvas"></canvas>
          </div>
        </div>

        <div class="daily-log-summary-column lg:col-span-6 min-w-0 flex flex-col gap-4">
          <!-- Plan Adherence KPI Card -->
          <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                <i data-lucide="target" class="w-4 h-4 text-indigo-600"></i>
                Hoàn thành theo thời gian kế hoạch
              </h3>
              <span id="dailyPlanAdherencePct" class="text-lg font-extrabold ${adh.pct >= 80 ? 'text-emerald-600' : 'text-blue-600'} tabular-nums">${adh.pct}%</span>
            </div>
            <div class="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
              <div id="dailyPlanAdherenceBar" class="h-full rounded-full transition-all duration-300 ${adh.pct >= 80 ? 'bg-emerald-500' : 'bg-blue-600'}" style="width:${adh.pct}%"></div>
            </div>
            <div class="flex items-center justify-between text-[11px] text-slate-500">
              <span id="dailyPlanAdherenceSub">${
                adh.totalPlanSec > 0
                  ? `${formatDurationSeconds(adh.matchedSec, false)} / ${formatDurationSeconds(adh.totalPlanSec, false)} kế hoạch`
                  : 'Chưa có kế hoạch hôm nay — bấm "Lên kế hoạch" để đo %'
              }</span>
              <span class="font-bold text-indigo-600">${dayPlans.length} mục kế hoạch</span>
            </div>
          </div>

          <!-- Category Summary -->
          <div id="dailyLogCategorySummary" class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5">
            <h3 class="mb-3 text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <i data-lucide="layers" class="w-4 h-4 text-emerald-600"></i>
              Tổng hợp hoạt động
            </h3>
            ${renderDailyLogRows(categoryCards, 'dailyLogExtraCategories', 'nhóm hoạt động', extraCategoriesOpen)}
          </div>
        </div>
      </div>

      <!-- Activity & Plan Lists with Switcher -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div class="inline-flex p-1 rounded-xl bg-slate-100 gap-1 self-start">
            <button type="button" onclick="setDailyLogListTab('plan')"
              class="px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${dailyLogListTab === 'plan' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              🗓 Kế hoạch (${dayPlans.length})
            </button>
            <button type="button" onclick="setDailyLogListTab('actual')"
              class="px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${dailyLogListTab === 'actual' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              ▶ Thực tế (${dayActuals.length})
            </button>
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            <button type="button" onclick="openDailyLogAddModal('plan')"
              class="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold transition">
              <i data-lucide="calendar-plus" class="w-3.5 h-3.5"></i>
              <span>Lên kế hoạch</span>
            </button>
            <button type="button" onclick="openDailyLogAddModal('actual')"
              class="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-bold shadow-xs shadow-blue-600/20 transition">
              <i data-lucide="play" class="w-3.5 h-3.5"></i>
              <span>Ghi thực tế</span>
            </button>
          </div>
        </div>

        <div class="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-slate-100">
          <span class="text-[11px] text-slate-400 font-medium">
            ${dailyLogListTab === 'plan' ? 'Bấm "Bắt đầu" trên mục kế hoạch để chuyển sang thực tế ngay' : 'Hoạt động cũ tự kết thúc khi bắt đầu hoạt động mới'}
          </span>
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" onclick="openAiAdvisorModal('dailylog')"
              title="Trợ lý AI so sánh Kế hoạch vs Thực tế hôm nay & gợi ý lịch ngày mai"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-[11px] font-bold transition shrink-0">
              <i data-lucide="sparkles" class="w-3 h-3"></i>
              <span>Tổng kết AI</span>
            </button>
            <button type="button" onclick="toggleDailyAutoTrackGlobal()"
              title="${typeof window.isKanoProActive === 'function' && !window.isKanoProActive() ? 'Tính năng Kano Pro — Tự động bắt đầu & kết thúc thực tế khi tới ca học/giờ thi' : 'Tự động bắt đầu và kết thúc thực tế cho lịch TKB, lịch Thi & các kế hoạch đánh dấu tự ghi'}"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition shrink-0 ${
                isDailyAutoTrackGlobalEnabled()
                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200/90'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-200'
              }">
              <i data-lucide="zap" class="w-3 h-3"></i>
              <span>Tự ghi TKB &amp; Thi: ${isDailyAutoTrackGlobalEnabled() ? 'Bật' : 'Tắt'}</span>
              ${
                typeof window.isKanoProActive === 'function' && !window.isKanoProActive()
                  ? '<span class="ml-0.5 px-1.5 py-0.2 rounded text-[9px] font-extrabold bg-amber-400 text-slate-950">PRO</span>'
                  : ''
              }
            </button>
            ${
              dailyLogListTab === 'plan' && dayPlans.length > 0 && !isDayPlanMatchingTemplate(dayPlans)
                ? `<button type="button" onclick="confirmRestoreFullDayPlanTemplate()"
                    title="${hasSavedAiDayPlan ? 'Khôi phục lại kế hoạch 24h do AI đã lập gần nhất' : 'Khôi phục lại khung kế hoạch mẫu 24h mặc định'}"
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 text-[11px] font-bold transition shrink-0">
                    <i data-lucide="rotate-ccw" class="w-3 h-3"></i>
                    <span>${hasSavedAiDayPlan ? 'Khôi phục kế hoạch AI' : 'Khôi phục mẫu 24h'}</span>
                  </button>`
                : ''
            }
          </div>
        </div>

        <div id="dailyLogItemsList" data-view="${escapeHtml(listView)}"
          class="daily-log-items-list${isPlanView ? ' daily-log-plan-scroll study-scroll grid grid-cols-1 gap-2' : ''}"
          ${isPlanView ? `data-plan-date="${escapeHtml(dailyLogSelectedDate)}" data-smart-scroll tabindex="0" role="region" aria-label="Danh sách kế hoạch"` : ''}>
          ${isPlanView ? planRows.join('') : renderDailyLogRows(actualRows, 'dailyLogExtraItems', 'hoạt động thực tế', extraItemsOpen)}
        </div>
      </div>
    </div>
  `;

  lucide.createIcons();
  syncDailyLogOverviewHeight(wrap);
  const listEl = document.getElementById('dailyLogItemsList');
  if (isPlanView && listEl) restoreDailyLogPlanPosition(listEl, planPosition, alignPlan);
  dailyLogRenderFrame = requestAnimationFrame(() => {
    dailyLogRenderFrame = null;
    const tab = document.getElementById('tab-dailylog');
    if (!listEl?.isConnected || tab?.classList.contains('hidden')) return;
    renderDailyLogPieChart(dayActuals, dayPlans);
    if (hasActive) dailyLogLiveInterval = setInterval(tickDailyLogRealtime, 1000);
  });
}
