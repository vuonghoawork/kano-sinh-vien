// ============================================================================
// KANO SINH VIÊN — LIFE MODULES (3: SỨC KHỎE, 4: TÀI CHÍNH, 5: TƯ DUY & THÓI QUEN)
// Syncs with localStorage, 10 Themes, Gamification XP & JSON Backup
// ============================================================================

const HEALTH_KEY = 'kano_sv_health_v1';
const HEALTH_MEAL_LABELS = { sang: 'Sáng', trua: 'Trưa', toi: 'Tối' };
const FINANCE_KEY = 'kano_sv_finance_v1';
const MINDSET_KEY = 'kano_sv_mindset_v1';
const TIMETABLE_KEY = 'kano_sv_timetable_v1';
const TIMETABLE_WEEKS_KEY = 'kano_sv_timetable_weeks_v1';
const TIMETABLE_SEMESTER_KEY = 'kano_sv_timetable_semester_v1';
const TIMETABLE_TUITION_KEY = 'kano_sv_tuition_v1';
const TIMETABLE_DAY_SELECT_ORDER = [2, 3, 4, 5, 6, 7, 8];
const TIMETABLE_WEEK_DISPLAY_ORDER = [2, 3, 4, 5, 6, 7, 8];

// Default States
let timetableState = [];
let timetableWeeks = {}; // { 'YYYY-MM-DD' (Monday): [classes...] }
let timetableSemesterState = { semesterLabel: 'Học kỳ hiện tại', rows: [] };
let timetableTuitionState = { syncedAt: 0, updatedNote: '', rows: [] };
let selectedTuitionDetailId = '';
let timetableViewMode = 'weekly'; // 'weekly' | 'semester'
let timetableSemesterStatusFilter = 'all'; // 'all' | 'locked' | 'pending'
let selectedTimetableWeekStart = '';
let selectedTimetableDay = null; // null = auto-init (0 on desktop, -1 today on mobile); 0=All, -1=Today, -2=Tomorrow, 2..8=T2..CN
let healthState = {
  date: '',
  dailyReset: true,
  sleepHours: 0,
  sleepUpdatedAt: 0,
  waterCups: 0,
  waterGoal: 8,
  mealsCount: 0,
  mealGoal: 2,
  exerciseMins: 0,
  exerciseGoal: 30,
  energyLevel: 0, // 0..5
  rewardedToday: false,
  customMetrics: [], // [{ id, name, unit, goal, step, value, color, impact: 'healthy'|'harmful', icon? }]
  deletedDefaultMetrics: [], // ['hm_def_late_sleep', ...]
  history: [], // [{ time, label, detail, delta, score, impact }]
};
let healthTrendChart = null;

const DEFAULT_HARMFUL_HEALTH_METRICS = [
  { id: 'hm_def_late_sleep', name: 'Ngủ muộn', unit: 'lần', goal: 1, step: 1, value: 0, color: 'rose', impact: 'harmful', penalty: 12, icon: 'moon-star' },
  { id: 'hm_def_wake_late', name: 'Dậy trễ', unit: 'lần', goal: 1, step: 1, value: 0, color: 'orange', impact: 'harmful', penalty: 12, icon: 'alarm-clock-off' },
  { id: 'hm_def_skip_meal', name: 'Bỏ bữa', unit: 'bữa', goal: 1, step: 1, value: 0, color: 'amber', impact: 'harmful', penalty: 12, icon: 'utensils-crossed' },
];

function ensureDefaultHarmfulHealthMetrics() {
  if (!Array.isArray(healthState.customMetrics)) healthState.customMetrics = [];
  if (!Array.isArray(healthState.deletedDefaultMetrics)) healthState.deletedDefaultMetrics = [];
  if (!Array.isArray(healthState.history)) healthState.history = [];
  const deleted = new Set(healthState.deletedDefaultMetrics);
  const existingIds = new Set(healthState.customMetrics.map((m) => m && m.id));
  DEFAULT_HARMFUL_HEALTH_METRICS.forEach((def) => {
    if (!deleted.has(def.id) && !existingIds.has(def.id)) {
      healthState.customMetrics.push({ ...def });
    }
  });
  // Deduplicate legacy custom "Ăn uống" (healthy) metric since built-in Ăn uống (2/2 bữa) card exists
  healthState.mealGoal = 2;
  const beforeLen = healthState.customMetrics.length;
  healthState.customMetrics = healthState.customMetrics.filter((m) => {
    if (!m) return false;
    const isDupMeal = (m.impact || 'healthy') === 'healthy' && /^ăn\s*uống$/i.test(String(m.name || '').trim());
    if (isDupMeal) {
      const legacyVal = Math.max(0, Number(m.value) || 0);
      if (legacyVal > (Number(healthState.mealsCount) || 0)) {
        healthState.mealsCount = Math.min(2, legacyVal);
      }
      if (m.id && typeof recordSyncDeletion === 'function') recordSyncDeletion(m.id);
      return false;
    }
    return true;
  });
  if (healthState.customMetrics.length !== beforeLen && typeof saveHealth === 'function') {
    saveHealth();
  }
}

let financeState = {
  monthlyBudget: 3500000,
  transactions: [],
  customCategories: [], // [{ id, name, target, color }]
  categoryOverrides: {}, // { [defaultId]: { name, target, color, updatedAt } }
  deletedDefaultCategories: [], // ['impulse', ...]
  chartHiddenTxIds: [], // tx IDs cleared from the balance chart view
};
let financeBalanceChart = null;
let financeTxListExpanded = false;

window._financeKpiStripExpanded = false;
window.toggleFinanceKpiStrip = function () {
  window._financeKpiStripExpanded = !window._financeKpiStripExpanded;
  if (typeof renderFinanceModule === 'function') renderFinanceModule();
};

function toggleFinanceTxList() {
  financeTxListExpanded = !financeTxListExpanded;
  const body = document.getElementById('financeTxListBody');
  const chev = document.getElementById('financeTxToggleChevron');
  const hint = document.getElementById('financeTxToggleHint');
  const btn = document.getElementById('financeTxToggleBtn');
  if (body) body.classList.toggle('hidden', !financeTxListExpanded);
  if (chev) chev.classList.toggle('rotate-180', financeTxListExpanded);
  if (hint) hint.textContent = financeTxListExpanded ? 'Thu gọn' : 'Bấm để xem';
  if (btn) btn.setAttribute('aria-expanded', String(financeTxListExpanded));
  if (typeof triggerHaptic === 'function') triggerHaptic(6);
}

const CUSTOM_MODULE_COLOR_PALETTE = {
  indigo: {
    barBg: 'bg-indigo-600',
    btnBg: 'bg-indigo-600 hover:bg-indigo-700',
    badgeBg: 'bg-indigo-100 text-indigo-800',
    bgSoft: 'bg-indigo-50',
    borderSoft: 'border-indigo-200',
    textDark: 'text-indigo-800',
    dot: '🟣',
  },
  blue: {
    barBg: 'bg-blue-600',
    btnBg: 'bg-blue-600 hover:bg-blue-700',
    badgeBg: 'bg-blue-100 text-blue-800',
    bgSoft: 'bg-blue-50',
    borderSoft: 'border-blue-200',
    textDark: 'text-blue-800',
    dot: '🔵',
  },
  emerald: {
    barBg: 'bg-emerald-500',
    btnBg: 'bg-emerald-600 hover:bg-emerald-700',
    badgeBg: 'bg-emerald-100 text-emerald-800',
    bgSoft: 'bg-emerald-50',
    borderSoft: 'border-emerald-200',
    textDark: 'text-emerald-800',
    dot: '🟢',
  },
  amber: {
    barBg: 'bg-amber-500',
    btnBg: 'bg-amber-600 hover:bg-amber-700',
    badgeBg: 'bg-amber-100 text-amber-800',
    bgSoft: 'bg-amber-50',
    borderSoft: 'border-amber-200',
    textDark: 'text-amber-800',
    dot: '🟡',
  },
  orange: {
    barBg: 'bg-orange-500',
    btnBg: 'bg-orange-600 hover:bg-orange-700',
    badgeBg: 'bg-orange-100 text-orange-800',
    bgSoft: 'bg-orange-50',
    borderSoft: 'border-orange-200',
    textDark: 'text-orange-800',
    dot: '🟠',
  },
  rose: {
    barBg: 'bg-rose-500',
    btnBg: 'bg-rose-600 hover:bg-rose-700',
    badgeBg: 'bg-rose-100 text-rose-800',
    bgSoft: 'bg-rose-50',
    borderSoft: 'border-rose-200',
    textDark: 'text-rose-800',
    dot: '🔴',
  },
};

function getAllFinanceCategories() {
  const merged = {};
  const deletedDefaults = new Set(
    Array.isArray(financeState.deletedDefaultCategories) ? financeState.deletedDefaultCategories : []
  );
  const overrides =
    financeState.categoryOverrides && typeof financeState.categoryOverrides === 'object'
      ? financeState.categoryOverrides
      : {};

  Object.keys(FINANCE_CATEGORIES).forEach((k) => {
    if (deletedDefaults.has(k)) return;
    const base = FINANCE_CATEGORIES[k];
    const ov = overrides[k];
    if (ov && typeof ov === 'object') {
      const colorKey = ov.color || base.color || 'indigo';
      const pal = CUSTOM_MODULE_COLOR_PALETTE[colorKey] || CUSTOM_MODULE_COLOR_PALETTE.indigo;
      merged[k] = {
        ...base,
        id: k,
        name: String(ov.name || base.name),
        target: Math.max(0, Math.min(100, Number(ov.target ?? base.target) || 0)),
        color: colorKey,
        barBg: pal.barBg,
        badgeBg: pal.badgeBg,
        bgSoft: pal.bgSoft,
        borderSoft: pal.borderSoft,
        textDark: pal.textDark,
        dot: pal.dot,
        isCustom: false,
        isDefault: true,
        isEdited: true,
      };
    } else {
      merged[k] = { ...base, id: k, isCustom: false, isDefault: true, isEdited: false };
    }
  });
  const list = Array.isArray(financeState.customCategories) ? financeState.customCategories : [];
  list.forEach((item) => {
    if (!item || !item.id || !item.name) return;
    const pal = CUSTOM_MODULE_COLOR_PALETTE[item.color] || CUSTOM_MODULE_COLOR_PALETTE.indigo;
    merged[item.id] = {
      id: item.id,
      name: item.name,
      target: Math.max(0, Math.min(100, Number(item.target) || 0)),
      color: item.color || 'indigo',
      barBg: pal.barBg,
      badgeBg: pal.badgeBg,
      bgSoft: pal.bgSoft,
      borderSoft: pal.borderSoft,
      textDark: pal.textDark,
      dot: pal.dot,
      isCustom: true,
      isDefault: false,
    };
  });
  return merged;
}

function getFallbackFinanceCategoryId(allCats = getAllFinanceCategories(), excludeId = '') {
  const keys = Object.keys(allCats).filter((k) => k !== excludeId);
  if (keys.includes('essential')) return 'essential';
  return keys[0] || '';
}

function hasModifiedDefaultFinanceCategories() {
  const hasDeleted = Array.isArray(financeState.deletedDefaultCategories) && financeState.deletedDefaultCategories.length > 0;
  const hasEdited =
    financeState.categoryOverrides &&
    typeof financeState.categoryOverrides === 'object' &&
    Object.keys(financeState.categoryOverrides).length > 0;
  return hasDeleted || hasEdited;
}

function populateFinanceCategorySelect(selectedVal) {
  const sel = document.getElementById('finCategorySelect');
  if (!sel) return;
  const allCats = getAllFinanceCategories();
  const fallbackId = getFallbackFinanceCategoryId(allCats);
  const current = selectedVal !== undefined ? selectedVal : sel.value || fallbackId;
  const defaultDots = { essential: '🟠', invest: '🔵', saving: '🟢', impulse: '🔴' };
  sel.innerHTML = Object.keys(allCats)
    .map((cid) => {
      const c = allCats[cid];
      const dot = c.dot || defaultDots[cid] || '🟣';
      const targetTxt = cid === 'impulse' ? `≤${c.target}%` : `${c.target}%`;
      return `<option value="${escapeHtml(cid)}">${dot} ${escapeHtml(c.name)} (${targetTxt})</option>`;
    })
    .join('');
  sel.value = allCats[current] ? current : fallbackId;
}

let mindsetState = {
  habits: [],
  reflections: [],
};

const FINANCE_CATEGORIES = {
  essential: {
    name: 'Thiết yếu (Sống còn)',
    target: 50,
    color: 'orange',
    dot: '🟠',
    barBg: 'bg-orange-500',
    badgeBg: 'bg-orange-100 text-orange-800',
    bgSoft: 'bg-orange-50',
    borderSoft: 'border-orange-200',
    textDark: 'text-orange-800',
  },
  invest: {
    name: 'Học tập & Công cụ (Tích lũy)',
    target: 20,
    color: 'blue',
    dot: '🔵',
    barBg: 'bg-blue-600',
    badgeBg: 'bg-blue-100 text-blue-800',
    bgSoft: 'bg-blue-50',
    borderSoft: 'border-blue-200',
    textDark: 'text-blue-800',
  },
  saving: {
    name: 'Tiết kiệm / Dự phòng (Đột phá)',
    target: 20,
    color: 'emerald',
    dot: '🟢',
    barBg: 'bg-emerald-500',
    badgeBg: 'bg-emerald-100 text-emerald-800',
    bgSoft: 'bg-emerald-50',
    borderSoft: 'border-emerald-200',
    textDark: 'text-emerald-800',
  },
  impulse: {
    name: 'Cảm tính / Lãng phí',
    target: 10,
    color: 'rose',
    dot: '🔴',
    barBg: 'bg-rose-500',
    badgeBg: 'bg-rose-100 text-rose-800',
    bgSoft: 'bg-rose-50',
    borderSoft: 'border-rose-200',
    textDark: 'text-rose-800',
  },
};

function formatVnd(amount) {
  const num = Number(amount) || 0;
  return num.toLocaleString('vi-VN') + 'đ';
}

function getDefaultFinanceTransactions() {
  const today = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '';
  const prev = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(-1) : '';
  return [
    { id: 'f_1', type: 'income', title: 'Trợ cấp gia đình / Làm thêm tháng', amount: 4000000, category: 'saving', date: prev },
    { id: 'f_2', type: 'expense', title: 'Tiền ăn & đi lại đầu tuần', amount: 450000, category: 'essential', date: today },
    { id: 'f_3', type: 'expense', title: 'Mua sách giáo trình & tài liệu học', amount: 220000, category: 'invest', date: today },
    { id: 'f_4', type: 'expense', title: 'Trích quỹ dự phòng tháng', amount: 500000, category: 'saving', date: prev },
  ];
}

function getDefaultHabits() {
  return [
    { id: 'h_1', title: 'Ngủ trước 23h30 & dậy đúng giờ', principle: 'Kỷ luật sinh học', dates: [] },
    { id: 'h_2', title: 'Hoàn thành ít nhất 1 phiên Deep Work 25p', principle: 'Tập trung sâu', dates: [] },
    { id: 'h_3', title: 'Tự học / đọc tài liệu chuyên ngành 30p', principle: 'Tích lũy mỗi ngày', dates: [] },
    { id: 'h_4', title: 'Không lướt mạng xã hội khi đang học', principle: 'Chặn phản tác dụng', dates: [] },
  ];
}

// ============================================================================
// LOAD / SAVE / BACKUP INTEGRATION
// ============================================================================
function loadLifeModules() {
  const today = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '';
  try {
    const rawH = localStorage.getItem(HEALTH_KEY);
    if (rawH) {
      const parsed = JSON.parse(rawH);
      healthState = { ...healthState, dailyReset: false, ...parsed };
    } else {
      healthState.date = today;
    }
  } catch (err) {
    healthState.date = today;
  }
  ensureDefaultHarmfulHealthMetrics();
  ensureHealthToday(today);

  try {
    const rawF = localStorage.getItem(FINANCE_KEY);
    if (rawF) {
      const parsedF = JSON.parse(rawF);
      financeState = {
        ...financeState,
        ...parsedF,
        customCategories: Array.isArray(parsedF.customCategories) ? parsedF.customCategories : [],
        categoryOverrides:
          parsedF.categoryOverrides && typeof parsedF.categoryOverrides === 'object' ? parsedF.categoryOverrides : {},
        deletedDefaultCategories: Array.isArray(parsedF.deletedDefaultCategories) ? parsedF.deletedDefaultCategories : [],
        chartHiddenTxIds: Array.isArray(parsedF.chartHiddenTxIds) ? parsedF.chartHiddenTxIds : [],
      };
    } else {
      financeState.transactions = getDefaultFinanceTransactions();
      financeState.customCategories = [];
      financeState.categoryOverrides = {};
      financeState.deletedDefaultCategories = [];
      financeState.chartHiddenTxIds = [];
    }
  } catch (err) {
    financeState.transactions = getDefaultFinanceTransactions();
    financeState.customCategories = [];
    financeState.categoryOverrides = {};
    financeState.deletedDefaultCategories = [];
    financeState.chartHiddenTxIds = [];
  }

  try {
    const rawM = localStorage.getItem(MINDSET_KEY);
    if (rawM) {
      mindsetState = { ...mindsetState, ...JSON.parse(rawM) };
      if (!Array.isArray(mindsetState.habits) || mindsetState.habits.length === 0) {
        mindsetState.habits = getDefaultHabits();
      }
      if (!Array.isArray(mindsetState.reflections)) mindsetState.reflections = [];
    } else {
      mindsetState.habits = getDefaultHabits();
      mindsetState.reflections = [];
    }
  } catch (err) {
    mindsetState.habits = getDefaultHabits();
    mindsetState.reflections = [];
  }

  try {
    const rawT = localStorage.getItem(TIMETABLE_KEY);
    if (rawT) {
      timetableState = JSON.parse(rawT);
      if (!Array.isArray(timetableState)) timetableState = getDefaultTimetable();
    } else {
      timetableState = getDefaultTimetable();
    }
  } catch (err) {
    timetableState = getDefaultTimetable();
  }

  // Load multi-week timetable map & migrate legacy current week if needed
  const currentMon = getMondayIso(new Date());
  if (!selectedTimetableWeekStart) selectedTimetableWeekStart = currentMon;
  try {
    const rawW = localStorage.getItem(TIMETABLE_WEEKS_KEY);
    const parsedW = rawW ? JSON.parse(rawW) : null;
    if (parsedW && typeof parsedW === 'object' && !Array.isArray(parsedW)) {
      timetableWeeks = parsedW;
    } else {
      timetableWeeks = {};
    }
  } catch (err) {
    timetableWeeks = {};
  }
  if (!Array.isArray(timetableWeeks[currentMon]) && Array.isArray(timetableState) && timetableState.length > 0) {
    timetableWeeks[currentMon] = timetableState;
  }
  timetableState = getActiveWeekTimetable();

  // Load semester timetable state
  try {
    const rawSem = localStorage.getItem(TIMETABLE_SEMESTER_KEY);
    const parsedSem = rawSem ? JSON.parse(rawSem) : null;
    if (parsedSem && typeof parsedSem === 'object' && Array.isArray(parsedSem.rows)) {
      timetableSemesterState = {
        semesterLabel: parsedSem.semesterLabel || 'Học kỳ hiện tại',
        rows: parsedSem.rows,
      };
    } else {
      timetableSemesterState = { semesterLabel: 'Học kỳ hiện tại', rows: [] };
    }
  } catch (err) {
    timetableSemesterState = { semesterLabel: 'Học kỳ hiện tại', rows: [] };
  }
}

const TIMETABLE_PERIODS = [
  { p: 1, start: '06:40', end: '07:30', group: 'morning', note: 'Ca đặc biệt' },
  { p: 2, start: '07:30', end: '08:20', group: 'morning' },
  { p: 3, start: '08:20', end: '09:10', group: 'morning' },
  { p: 4, start: '09:10', end: '10:00', group: 'morning' },
  { p: 5, start: '10:00', end: '10:50', group: 'morning' },
  { p: 6, start: '10:50', end: '11:40', group: 'morning' },
  { p: 7, start: '12:30', end: '13:20', group: 'afternoon' },
  { p: 8, start: '13:20', end: '14:10', group: 'afternoon' },
  { p: 9, start: '14:10', end: '15:00', group: 'afternoon' },
  { p: 10, start: '15:00', end: '15:50', group: 'afternoon' },
  { p: 11, start: '15:50', end: '16:40', group: 'afternoon' },
  { p: 12, start: '16:40', end: '17:30', group: 'afternoon' },
  { p: 13, start: '18:00', end: '18:50', group: 'evening' },
  { p: 14, start: '18:50', end: '19:40', group: 'evening' },
  { p: 15, start: '19:40', end: '20:30', group: 'evening' },
];

function getPeriodMeta(pNum) {
  return TIMETABLE_PERIODS.find((item) => item.p === Number(pNum)) || null;
}

function getPeriodInfoForClass(item) {
  let sp = Number(item.startPeriod);
  let ep = Number(item.endPeriod);
  if (!(sp >= 1 && ep >= sp) && item.start && item.end) {
    // Infer nearest period numbers for legacy classes saved with only clock time
    const toMin = (hhmm) => {
      if (!hhmm || !hhmm.includes(':')) return -1;
      const [h, m] = hhmm.split(':').map(Number);
      return h * 60 + m;
    };
    const sMin = toMin(item.start);
    const eMin = toMin(item.end);
    if (sMin >= 0 && eMin > sMin) {
      const matched = TIMETABLE_PERIODS.filter((p) => toMin(p.end) > sMin && toMin(p.start) < eMin);
      if (matched.length > 0) {
        sp = matched[0].p;
        ep = matched[matched.length - 1].p;
      }
    }
  }
  const periodLabel = sp >= 1 && ep >= sp ? (sp === ep ? `Tiết ${sp}` : `Tiết ${sp}–${ep}`) : '';
  const timeLabel = item.start && item.end ? `${item.start}–${item.end}` : '';
  return { periodLabel, timeLabel };
}

function getPeriodBadgeText(item) {
  const { periodLabel, timeLabel } = getPeriodInfoForClass(item);
  if (periodLabel) return timeLabel ? `${periodLabel} (${timeLabel})` : periodLabel;
  return timeLabel;
}

function buildPeriodSelectOptions(selectedVal) {
  const groups = [
    { key: 'morning', label: 'Buổi sáng (07:30–11:40 · T1 đặc biệt 06:40)' },
    { key: 'afternoon', label: 'Buổi chiều (12:30–17:30)' },
    { key: 'evening', label: 'Buổi tối (18:00–20:30)' },
  ];
  return groups
    .map((g) => {
      const opts = TIMETABLE_PERIODS.filter((item) => item.group === g.key)
        .map((item) => {
          const special = item.note ? ` · ${item.note}` : '';
          return `<option value="${item.p}" ${Number(selectedVal) === item.p ? 'selected' : ''}>Tiết ${item.p}${special} (${item.start}–${item.end})</option>`;
        })
        .join('');
      return `<optgroup label="${g.label}">${opts}</optgroup>`;
    })
    .join('');
}

function syncTimetableEndPeriod() {
  const startSel = document.getElementById('ttStartPeriodSelect');
  const endSel = document.getElementById('ttEndPeriodSelect');
  if (!startSel || !endSel) return;
  const sp = parseInt(startSel.value, 10) || 2;
  const ep = parseInt(endSel.value, 10) || sp;
  if (ep < sp) {
    endSel.value = String(sp);
  }
}

function pickExistingTimetableSubject(val) {
  const input = document.getElementById('ttSubjectInput');
  const sel = document.getElementById('ttSubjectQuickPick');
  if (val && input) {
    input.value = val;
    input.focus();
  }
  if (sel) sel.value = '';
}

function getDefaultTimetable() {
  return [
    { id: 'tt_1', day: 2, startPeriod: 2, endPeriod: 4, start: '07:30', end: '10:00', subject: 'Cơ sở dữ liệu', room: 'P.302 - B1', note: 'Mang laptop thực hành SQL' },
    { id: 'tt_2', day: 2, startPeriod: 7, endPeriod: 9, start: '12:30', end: '15:00', subject: 'Cấu trúc dữ liệu & Giải thuật', room: 'Lab 04 - C2', note: 'Nộp bài tập tuần' },
    { id: 'tt_3', day: 3, startPeriod: 4, endPeriod: 6, start: '09:10', end: '11:40', subject: 'Tiếng Anh chuyên ngành', room: 'P.205 - A1', note: 'Luyện nói nhóm' },
    { id: 'tt_4', day: 4, startPeriod: 2, endPeriod: 4, start: '07:30', end: '10:00', subject: 'Phân tích & Thiết kế hệ thống', room: 'P.401 - B2', note: 'Thuyết trình nhóm' },
    { id: 'tt_5', day: 5, startPeriod: 7, endPeriod: 10, start: '12:30', end: '15:50', subject: 'Thực hành Lập trình Web', room: 'Lab 02 - C1', note: 'Review đồ án' },
    { id: 'tt_6', day: 6, startPeriod: 2, endPeriod: 3, start: '07:30', end: '09:10', subject: 'Tự học nhóm & Ôn tập tuần', room: 'Thư viện Tầng 3', note: 'Active Recall' },
  ];
}

function formatDateToIsoLocal(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseIsoToLocalDate(isoStr) {
  const parts = String(isoStr || '').split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some(Number.isNaN)) return new Date();
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
}

function getMondayIso(dateInput = new Date()) {
  const d = typeof dateInput === 'string' ? parseIsoToLocalDate(dateInput) : new Date(dateInput.getTime());
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0=Sun, 1=Mon..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return formatDateToIsoLocal(d);
}

function addDaysToIso(isoStr, deltaDays) {
  const d = parseIsoToLocalDate(isoStr);
  d.setDate(d.getDate() + deltaDays);
  return formatDateToIsoLocal(d);
}

function formatIsoVnFull(isoStr) {
  const p = String(isoStr || '').split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : isoStr;
}

function formatIsoVnShort(isoStr) {
  const p = String(isoStr || '').split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}` : isoStr;
}

function getWeekRangeLabelVn(mondayIso) {
  const sundayIso = addDaysToIso(mondayIso, 6);
  return `Từ ngày ${formatIsoVnFull(mondayIso)} đến ${formatIsoVnFull(sundayIso)}`;
}

function getActiveWeekTimetable() {
  const wk = selectedTimetableWeekStart || getMondayIso(new Date());
  if (!Array.isArray(timetableWeeks[wk])) return [];
  return timetableWeeks[wk];
}

function setActiveWeekTimetable(arr) {
  const wk = selectedTimetableWeekStart || getMondayIso(new Date());
  timetableWeeks[wk] = Array.isArray(arr) ? arr : [];
  timetableState = timetableWeeks[wk];
}

function saveTimetable() {
  const wk = selectedTimetableWeekStart || getMondayIso(new Date());
  timetableWeeks[wk] = Array.isArray(timetableState) ? timetableState : [];
  try {
    localStorage.setItem(TIMETABLE_WEEKS_KEY, JSON.stringify(timetableWeeks));
    const currentMon = getMondayIso(new Date());
    const currentList = Array.isArray(timetableWeeks[currentMon]) ? timetableWeeks[currentMon] : timetableState;
    localStorage.setItem(TIMETABLE_KEY, JSON.stringify(currentList));
  } catch (e) {}
}

function saveTimetableSemester() {
  try {
    localStorage.setItem(TIMETABLE_SEMESTER_KEY, JSON.stringify(timetableSemesterState));
  } catch (e) {}
}

function loadTimetableTuition() {
  try {
    const raw = localStorage.getItem(TIMETABLE_TUITION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.rows)) {
        timetableTuitionState = {
          syncedAt: Number(parsed.syncedAt) || 0,
          updatedNote: String(parsed.updatedNote || ''),
          footerTotals: parsed.footerTotals || null,
          rows: parsed.rows,
        };
      }
    }
  } catch (e) {}
}

function saveTimetableTuition() {
  try {
    localStorage.setItem(TIMETABLE_TUITION_KEY, JSON.stringify(timetableTuitionState));
  } catch (e) {}
}

function setTimetableViewMode(mode) {
  timetableViewMode = mode === 'semester' ? 'semester' : 'weekly';
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
  renderTimetableView();
}

function addTuitionRowToMustKanban(rowId) {
  loadTimetableTuition();
  const r = (timetableTuitionState.rows || []).find((x) => x.id === rowId);
  if (!r || typeof tasks === 'undefined' || !Array.isArray(tasks)) return;

  const fmtM = (n) => `${Math.round(Number(n) || 0).toLocaleString('vi-VN')}đ`;
  const instLabel = r.installmentBadge ? `Đợt ${r.installmentBadge}` : (r.installment ? r.installment.split('·')[0].trim() : '');
  const title = `Đóng học phí ${r.semester}${instLabel ? ` (${instLabel})` : ''}`;

  // Extract the latest DD/MM/YYYY date from installmentDate / installment as deadline
  const rawDateStr = `${r.installmentDate || ''} ${r.installment || ''} ${(r.installmentMulti || []).join(' ')}`;
  const allDates = [...rawDateStr.matchAll(/(\d{1,2})\/(\d{1,2})\/(\d{4})/g)];
  let deadline = '';
  if (allDates.length > 0) {
    const last = allDates[allDates.length - 1];
    deadline = `${last[3]}-${last[2].padStart(2, '0')}-${last[1].padStart(2, '0')}`;
  }

  const contentLines = [
    r.installmentDate ? `Hạn đóng (${instLabel || 'Đợt'}): ${r.installmentDate}` : (r.installment ? `Đợt / Hạn đóng: ${r.installment}` : ''),
    `Phải thu: ${fmtM(r.payable)} · Đã thu: ${fmtM(r.paid)}`,
    `Còn phải đóng: ${fmtM(r.remaining)}${Number(r.carryOver) > 0 ? ` (Tồn nợ HK trước: ${fmtM(r.carryOver)})` : ''}`,
  ].filter(Boolean);

  const dup = tasks.find((t) => t.category === 'must' && t.title === title);
  if (dup) {
    if (typeof showToast === 'function') showToast(`"${title}" đã có sẵn trong nhóm Sống còn!`);
    return;
  }

  const now = Date.now();
  tasks.unshift({
    id: `t_hp_${now}_${Math.random().toString(36).slice(2, 5)}`,
    title,
    content: contentLines.join('\n'),
    hours: 1,
    category: 'must',
    deadline,
    completed: false,
    consequenceLevel: 'high',
    consequence: 'Trễ hạn đóng học phí có thể bị khóa đăng ký học phần hoặc không đủ điều kiện dự thi cuối kỳ.',
    createdAt: now,
    updatedAt: now,
  });

  if (typeof saveTasks === 'function') saveTasks();
  if (typeof renderDashboard === 'function') renderDashboard();
  if (typeof triggerHaptic === 'function') triggerHaptic(12);
  if (typeof showToast === 'function') showToast(`Đã thêm "${title}" vào nhóm Sống còn!`);
}
window.addTuitionRowToMustKanban = addTuitionRowToMustKanban;

function selectTuitionDetailRow(rowId) {
  selectedTuitionDetailId = selectedTuitionDetailId === rowId ? '' : rowId;
  renderTuitionTab();
}
window.selectTuitionDetailRow = selectTuitionDetailRow;

function clearTimetableTuitionData() {
  timetableTuitionState = { syncedAt: 0, updatedNote: '', rows: [] };
  selectedTuitionDetailId = '';
  saveTimetableTuition();
  renderTuitionTab();
  if (typeof showToast === 'function') showToast('Đã xóa dữ liệu học phí đã lưu.');
}
window.clearTimetableTuitionData = clearTimetableTuitionData;

function importTuitionFromHutechPayload(payload) {
  if (!payload || !Array.isArray(payload.rows) || payload.rows.length === 0) return false;
  timetableTuitionState = {
    syncedAt: Number(payload.syncedAt) || Date.now(),
    updatedNote: String(payload.updatedNote || ''),
    footerTotals: payload.footerTotals || null,
    rows: payload.rows,
  };
  selectedTuitionDetailId = '';
  saveTimetableTuition();
  if (typeof switchTab === 'function') switchTab('tuition');
  renderTuitionTab();
  if (typeof showToast === 'function') {
    showToast(`Đã đồng bộ Học phí từ HUTECH (${payload.rows.length} học kỳ/đợt)!`);
  }
  return true;
}
window.importTuitionFromHutechPayload = importTuitionFromHutechPayload;

function renderTuitionTab() {
  const wrap = document.getElementById('tuitionViewWrap');
  if (!wrap) return;
  wrap.innerHTML = renderTimetableTuitionCardHtml();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}
window.renderTuitionTab = renderTuitionTab;

// ============================================================================
// INTEGRATED CALENDAR VIEW (LỊCH TỔNG HỢP — ĐỒNG BỘ GIAO DIỆN WEB)
// ============================================================================
let calendarYear = new Date().getFullYear();
let calendarMonth = new Date().getMonth(); // 0..11
let calendarSelectedDate = '';

function shiftCalendarMonth(delta) {
  calendarMonth += delta;
  if (calendarMonth < 0) {
    calendarMonth = 11;
    calendarYear -= 1;
  } else if (calendarMonth > 11) {
    calendarMonth = 0;
    calendarYear += 1;
  }
  renderCalendarTab();
}
window.shiftCalendarMonth = shiftCalendarMonth;

function goToCalendarToday() {
  const now = new Date();
  calendarYear = now.getFullYear();
  calendarMonth = now.getMonth();
  calendarSelectedDate = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '';
  renderCalendarTab();
}
window.goToCalendarToday = goToCalendarToday;

function selectCalendarDate(isoDate) {
  calendarSelectedDate = isoDate;
  renderCalendarTab();
}
window.selectCalendarDate = selectCalendarDate;

function collectCalendarEventsForMonth(year, month) {
  const map = {};
  const addEvent = (iso, ev) => {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
    if (!map[iso]) map[iso] = [];
    map[iso].push(ev);
  };

  // 1. Kanban tasks by deadline
  if (typeof tasks !== 'undefined' && Array.isArray(tasks)) {
    tasks.forEach((t) => {
      if (!t || !t.deadline) return;
      const cat = typeof KANO_CATEGORIES !== 'undefined' && KANO_CATEGORIES[t.category] ? KANO_CATEGORIES[t.category] : { name: 'Việc', colorHex: '#2563eb' };
      addEvent(t.deadline, {
        kind: 'task',
        id: t.id,
        title: t.title,
        sub: `${cat.name} · ${t.hours || 0}h${t.completed ? ' (Đã xong)' : ''}`,
        color: cat.colorHex || '#2563eb',
        done: Boolean(t.completed),
        action: `switchTab('dashboard')`,
      });
    });
  }

  // 2. Spaced Repetition study reviews
  if (typeof studyLogs !== 'undefined' && Array.isArray(studyLogs)) {
    studyLogs.forEach((log) => {
      if (!log || log.mastered || !log.nextReviewDate) return;
      addEvent(log.nextReviewDate, {
        kind: 'study',
        id: log.id,
        title: `Ôn tập: ${log.topic}`,
        sub: log.method || 'Lặp lại ngắt quãng',
        color: '#7c3aed',
        done: false,
        action: `switchTab('study')`,
      });
    });
  }

  // 3. Exams
  const examsPool = typeof examsState !== 'undefined' && Array.isArray(examsState)
    ? examsState
    : typeof window.getUpcomingExamsList === 'function'
    ? window.getUpcomingExamsList()
    : [];
  examsPool.forEach((ex) => {
    const rawDate = String(ex?.examDate || ex?.date || '').trim();
    let iso = '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) iso = rawDate;
    else {
      const m = rawDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (m) iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    if (!iso) return;
    addEvent(iso, {
      kind: 'exam',
      title: `Thi: ${ex.name || ex.subject || 'Môn thi'}`,
      sub: `${ex.startTime ? ex.startTime + ' · ' : ''}${ex.room ? 'Phòng ' + ex.room : 'Lịch thi'}`,
      color: '#e11d48',
      done: false,
      action: `switchTab('exams')`,
    });
  });

  // 4. Weekly timetable classes mapped onto this month's days
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, month, d);
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const vnDay = dt.getDay() === 0 ? 8 : dt.getDay() + 1;
    const weekStart = typeof getWeekMondayIso === 'function' ? getWeekMondayIso(dt) : '';
    const weekClasses = weekStart && timetableWeeks && Array.isArray(timetableWeeks[weekStart])
      ? timetableWeeks[weekStart]
      : Array.isArray(timetableState)
      ? timetableState
      : [];
    weekClasses
      .filter((c) => c && Number(c.day) === vnDay)
      .forEach((c) => {
        addEvent(iso, {
          kind: 'class',
          title: c.subject || 'Tiết học',
          sub: `${c.room ? 'Phòng ' + c.room : 'Lịch học'}${c.startPeriod ? ` · Tiết ${c.startPeriod}-${c.endPeriod || c.startPeriod}` : ''}`,
          color: '#0891b2',
          done: false,
          action: `switchTab('timetable')`,
        });
      });
  }

  return map;
}

function renderCalendarTab() {
  const wrap = document.getElementById('calendarViewWrap');
  if (!wrap) return;
  const todayIso = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : new Date().toISOString().slice(0, 10);
  if (!calendarSelectedDate) calendarSelectedDate = todayIso;

  const eventsMap = collectCalendarEventsForMonth(calendarYear, calendarMonth);
  const firstDay = new Date(calendarYear, calendarMonth, 1);
  const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
  const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0

  const cells = [];
  for (let i = 0; i < startOffset; i++) {
    cells.push(`<div class="kano-calendar-day-cell rounded-xl bg-slate-50/50 border border-slate-100/70"></div>`);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayEvents = eventsMap[iso] || [];
    const isToday = iso === todayIso;
    const isSelected = iso === calendarSelectedDate;
    const pills = dayEvents
      .slice(0, 2)
      .map(
        (ev) => `
        <div class="truncate text-[10px] font-semibold px-1.5 py-0.5 rounded-md leading-tight"
          style="background:${ev.color}18;color:${ev.color};">
          ${escapeHtml(ev.title)}
        </div>`
      )
      .join('');
    const more = dayEvents.length > 2 ? `<div class="text-[10px] font-bold text-slate-400 px-1">+${dayEvents.length - 2} nữa</div>` : '';

    cells.push(`
      <button type="button" onclick="selectCalendarDate('${iso}')"
        class="kano-calendar-day-cell p-1.5 sm:p-2 rounded-xl border text-left flex flex-col gap-1 transition ${
          isSelected
            ? 'border-blue-500 bg-blue-50/50 ring-2 ring-blue-500/20'
            : isToday
            ? 'border-blue-300 bg-white'
            : 'border-slate-200/80 bg-white hover:border-slate-300'
        }">
        <div class="flex items-center justify-between w-full">
          <span class="w-6 h-6 rounded-full text-xs font-extrabold inline-flex items-center justify-center tabular-nums ${
            isToday ? 'theme-accent-gradient text-white' : 'text-slate-700'
          }">${day}</span>
          ${dayEvents.length > 0 ? `<span class="w-1.5 h-1.5 rounded-full" style="background:${dayEvents[0].color}"></span>` : ''}
        </div>
        <div class="space-y-0.5 w-full overflow-hidden hidden sm:block">${pills}${more}</div>
        ${dayEvents.length > 0 ? `<div class="sm:hidden flex items-center gap-0.5 flex-wrap mt-auto">${dayEvents.slice(0, 4).map((ev) => `<span class="w-1.5 h-1.5 rounded-full" style="background:${ev.color}"></span>`).join('')}</div>` : ''}
      </button>
    `);
  }

  const selectedEvents = eventsMap[calendarSelectedDate] || [];
  const selectedDisplay = calendarSelectedDate.split('-').reverse().join('/');

  wrap.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h3 class="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <i data-lucide="calendar-days" class="w-5 h-5 text-purple-600"></i>
              <span>Tháng ${calendarMonth + 1} / ${calendarYear}</span>
            </h3>
            <p class="text-[11px] text-slate-500 mt-0.5">Đồng bộ tự động Công việc · Lịch thi · Lịch ôn tập · Thời khóa biểu</p>
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" onclick="goToCalendarToday()"
              class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition">Hôm nay</button>
            <button type="button" onclick="shiftCalendarMonth(-1)" aria-label="Tháng trước"
              class="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center justify-center transition">
              <i data-lucide="chevron-left" class="w-4 h-4"></i>
            </button>
            <button type="button" onclick="shiftCalendarMonth(1)" aria-label="Tháng sau"
              class="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center justify-center transition">
              <i data-lucide="chevron-right" class="w-4 h-4"></i>
            </button>
          </div>
        </div>

        <div class="kano-calendar-grid text-center text-[11px] font-extrabold text-slate-400 uppercase">
          <div>T2</div><div>T3</div><div>T4</div><div>T5</div><div>T6</div><div>T7</div><div class="text-rose-500">CN</div>
        </div>
        <div class="kano-calendar-grid">${cells.join('')}</div>

        <div class="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 text-[11px] font-semibold text-slate-500">
          <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-blue-600"></span>Công việc</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-rose-600"></span>Lịch thi</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-violet-600"></span>Ôn tập tự học</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-cyan-600"></span>Lịch học</span>
        </div>
      </div>

      <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3.5">
        <div class="flex items-center justify-between gap-2">
          <div>
            <div class="text-[11px] font-bold text-slate-400 uppercase">Chi tiết ngày</div>
            <h4 class="text-sm sm:text-base font-extrabold text-slate-900">${escapeHtml(selectedDisplay)}</h4>
          </div>
          <button type="button" onclick="openQuickAddModal('${escapeHtml(calendarSelectedDate)}')"
            class="theme-accent-gradient inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold shadow-xs hover:brightness-110 transition">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Thêm việc</span>
          </button>
        </div>

        ${
          selectedEvents.length === 0
            ? `<div class="py-10 px-4 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">
                Không có sự kiện nào trong ngày ${escapeHtml(selectedDisplay)}.
              </div>`
            : `<div class="kano-calendar-events-list space-y-2 overflow-y-auto study-scroll pr-1">
                ${selectedEvents
                  .map(
                    (ev) => `
                  <button type="button" onclick="${ev.action}"
                    class="w-full p-3 rounded-xl border border-slate-200/80 bg-slate-50/70 hover:border-blue-300 text-left flex items-start gap-2.5 transition">
                    <span class="w-2.5 h-2.5 rounded-full mt-1 shrink-0" style="background:${ev.color}"></span>
                    <div class="min-w-0 flex-1">
                      <div class="text-xs sm:text-sm font-bold text-slate-800 break-words ${ev.done ? 'line-through opacity-60' : ''}">${escapeHtml(ev.title)}</div>
                      <div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(ev.sub)}</div>
                    </div>
                  </button>`
                  )
                  .join('')}
              </div>`
        }
      </div>
    </div>
  `;
  if (typeof lucide !== 'undefined') lucide.createIcons();
}
window.renderCalendarTab = renderCalendarTab;

function renderTimetableTuitionCardHtml() {
  loadTimetableTuition();
  const rows = Array.isArray(timetableTuitionState.rows) ? timetableTuitionState.rows : [];
  const fmtMoney = (n) => {
    const val = Math.round(Number(n) || 0);
    return `${val.toLocaleString('vi-VN')}đ`;
  };

  const fmtNum = (n) => Math.round(Number(n) || 0).toLocaleString('vi-VN');
  const computedTotals = rows.reduce(
    (acc, r) => {
      acc.gross += Number(r.gross) || 0;
      acc.discount += Number(r.discount) || 0;
      acc.carryOver += Number(r.carryOver) || 0;
      acc.payable += Number(r.payable) || 0;
      acc.paid += Number(r.paid) || 0;
      acc.remaining += Number(r.remaining) || 0;
      return acc;
    },
    { gross: 0, discount: 0, carryOver: 0, payable: 0, paid: 0, remaining: 0 }
  );
  const totals = timetableTuitionState.footerTotals
    ? {
        gross: Number(timetableTuitionState.footerTotals.gross) || computedTotals.gross,
        discount: Number(timetableTuitionState.footerTotals.discount) || computedTotals.discount,
        carryOver: computedTotals.carryOver,
        payable: Number(timetableTuitionState.footerTotals.payable) || computedTotals.payable,
        paid: Number(timetableTuitionState.footerTotals.paid) || computedTotals.paid,
        remaining: Number(timetableTuitionState.footerTotals.remaining) ?? computedTotals.remaining,
      }
    : computedTotals;

  // Group consecutive rows sharing the same STT + semester so we can render HUTECH-style rowspan for Đợt A / Đợt B
  const rowSpanMeta = rows.map(() => ({ skipGroupCols: false, span: 1 }));
  for (let i = 0; i < rows.length; i++) {
    if (rowSpanMeta[i].skipGroupCols) continue;
    let span = 1;
    for (let j = i + 1; j < rows.length; j++) {
      if (rows[j].semester === rows[i].semester && String(rows[j].stt || '') === String(rows[i].stt || '')) {
        span++;
        rowSpanMeta[j].skipGroupCols = true;
      } else {
        break;
      }
    }
    rowSpanMeta[i].span = span;
  }

  const renderInstallmentCell = (r) => {
    if (r.installmentBadge) {
      const isA = r.installmentBadge === 'A';
      return `
        <div class="flex flex-col items-center gap-1">
          <span class="inline-flex items-center justify-center w-6 h-6 rounded-md text-[11px] font-extrabold ${
            isA ? 'bg-amber-100 text-amber-800 border border-amber-200' : 'bg-slate-100 text-amber-800 border border-slate-200'
          }">${escapeHtml(r.installmentBadge)}</span>
          <span class="text-[11px] font-bold tabular-nums ${r.isUrgentInst || isA ? 'text-orange-600' : 'text-slate-600'}">${escapeHtml(r.installmentDate || '')}</span>
        </div>
      `;
    }
    if (Array.isArray(r.installmentMulti) && r.installmentMulti.length > 0) {
      return `<div class="space-y-0.5 text-[11px] text-slate-500 tabular-nums text-center">${r.installmentMulti
        .map((line) => {
          const m = line.match(/^([A-Z]:)\s*(.*)$/i);
          return m
            ? `<div><strong class="text-slate-700">${escapeHtml(m[1])}</strong> ${escapeHtml(m[2])}</div>`
            : `<div>${escapeHtml(line)}</div>`;
        })
        .join('')}</div>`;
    }
    if (r.installment) {
      return `<span class="text-[11px] text-slate-600">${escapeHtml(r.installment)}</span>`;
    }
    return `<span class="text-slate-400">-</span>`;
  };

  const syncedTimeLabel = timetableTuitionState.syncedAt
    ? new Date(timetableTuitionState.syncedAt).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '';

  const selectedRow = rows.find((r) => r.id === selectedTuitionDetailId) || null;
  let detailDrawerHtml = '';
  if (selectedRow) {
    const details = Array.isArray(selectedRow.details) ? selectedRow.details : [];
    const receipts = Array.isArray(selectedRow.receipts) ? selectedRow.receipts : [];
    detailDrawerHtml = `
      <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <div class="text-xs font-extrabold text-slate-900">Chi tiết học phí: ${escapeHtml(selectedRow.semester)}${selectedRow.installment ? ` · ${escapeHtml(selectedRow.installment)}` : ''}</div>
            <div class="text-[11px] text-slate-500">Phải thu: <strong>${fmtMoney(selectedRow.payable)}</strong> · Đã thu: <strong class="text-emerald-700">${fmtMoney(selectedRow.paid)}</strong> · Còn nợ: <strong class="${selectedRow.remaining > 0 ? 'text-rose-600' : 'text-emerald-700'}">${fmtMoney(selectedRow.remaining)}</strong></div>
          </div>
          <button type="button" onclick="selectTuitionDetailRow('')"
            class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-600">Đóng</button>
        </div>
        ${
          details.length > 0
            ? `<div class="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table class="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr class="bg-slate-100/80 text-slate-600 text-[11px] font-bold">
                      <th class="px-2.5 py-2">STT</th>
                      <th class="px-2.5 py-2">Mã MH</th>
                      <th class="px-2.5 py-2">Diễn giải</th>
                      <th class="px-2.5 py-2 text-right">TCHP</th>
                      <th class="px-2.5 py-2 text-right">Hệ số K</th>
                      <th class="px-2.5 py-2 text-right">Số tiền</th>
                      <th class="px-2.5 py-2 text-right">Miễn giảm</th>
                      <th class="px-2.5 py-2 text-right">Phải thu</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${details
                      .map(
                        (d, i) => `
                      <tr class="hover:bg-slate-50/70">
                        <td class="px-2.5 py-2 tabular-nums text-slate-500">${i + 1}</td>
                        <td class="px-2.5 py-2 font-mono font-bold text-slate-700">${escapeHtml(d.code || '—')}</td>
                        <td class="px-2.5 py-2 font-medium text-slate-800">${escapeHtml(d.name || '')}</td>
                        <td class="px-2.5 py-2 text-right tabular-nums">${d.credits || 0}</td>
                        <td class="px-2.5 py-2 text-right tabular-nums">${d.factorK || 1}</td>
                        <td class="px-2.5 py-2 text-right tabular-nums">${fmtMoney(d.amount)}</td>
                        <td class="px-2.5 py-2 text-right tabular-nums text-emerald-700">${fmtMoney(d.discount)}</td>
                        <td class="px-2.5 py-2 text-right tabular-nums font-bold text-slate-900">${fmtMoney(d.payable)}</td>
                      </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
            : `<div class="p-3 rounded-xl bg-white border border-dashed border-slate-200 text-xs text-slate-500">Không có danh sách học phần chi tiết trong học kỳ/đợt này (hoặc đồng bộ từ bảng tổng quan).</div>`
        }
        ${
          receipts.length > 0
            ? `<div class="space-y-1.5">
                <div class="text-[11px] font-extrabold text-slate-600 uppercase">Phiếu thu đã đóng (${receipts.length})</div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  ${receipts
                    .map(
                      (rc) => `
                    <div class="px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-2 text-xs">
                      <span class="font-semibold text-emerald-900">Phiếu ${escapeHtml(rc.no || '—')}${rc.date ? ` · ${escapeHtml(rc.date)}` : ''}</span>
                      <strong class="tabular-nums text-emerald-700">${fmtMoney(rc.amount)}</strong>
                    </div>`
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }
      </div>
    `;
  }

  return `
    <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 class="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
            <i data-lucide="receipt" class="w-4 h-4 text-emerald-600"></i>
            <span>Học phí sinh viên (Thu Học Phí)</span>
          </h4>
          <p class="text-[11px] text-slate-500 mt-0.5">
            ${timetableTuitionState.updatedNote ? escapeHtml(timetableTuitionState.updatedNote) : syncedTimeLabel ? `Đồng bộ gần nhất: ${escapeHtml(syncedTimeLabel)}` : 'Đồng bộ trực tiếp từ cổng học vụ điện tử HUTECH (dùng chung Extension với Thời khóa biểu).'}
          </p>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <button type="button" onclick="openSchoolPortalSyncModal('tuition')"
            class="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
            <span>Đồng bộ Học phí từ web</span>
          </button>
          ${
            rows.length > 0
              ? `<button type="button" onclick="clearTimetableTuitionData()" title="Xóa dữ liệu học phí đã đồng bộ"
                  class="inline-flex items-center gap-1 min-h-[38px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 text-xs font-bold transition">
                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  <span>Xóa</span>
                </button>`
              : ''
          }
        </div>
      </div>

      ${
        rows.length === 0
          ? `<div class="py-12 px-4 text-center rounded-2xl border border-dashed border-slate-300 space-y-3">
              <div class="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center">
                <i data-lucide="receipt" class="w-6 h-6"></i>
              </div>
              <div class="space-y-1">
                <div class="text-sm font-bold text-slate-800">Chưa có dữ liệu Học phí</div>
                <p class="text-xs text-slate-500 max-w-md mx-auto">Bấm <strong>Đồng bộ Học phí từ web</strong> để mở trang <code>hocvudientu.hutech.edu.vn/sinh-vien/hoc-phi</code> và đồng bộ tự động qua Extension Kano (dùng chung cơ chế với Thời khóa biểu).</p>
              </div>
              <button type="button" onclick="openSchoolPortalSyncModal('tuition')"
                class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition">
                <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                <span>Mở cổng Học phí HUTECH</span>
              </button>
            </div>`
          : `
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div class="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/80">
                <div class="text-[11px] font-bold text-blue-700">Tổng phải thu</div>
                <div class="text-base sm:text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">${fmtMoney(totals.payable)}</div>
              </div>
              <div class="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                <div class="text-[11px] font-bold text-emerald-700">Tổng đã đóng</div>
                <div class="text-base sm:text-lg font-extrabold text-emerald-700 tabular-nums mt-0.5">${fmtMoney(totals.paid)}</div>
              </div>
              <div class="p-3.5 rounded-xl ${totals.remaining > 0 ? 'bg-rose-50/70 border-rose-200/80' : 'bg-emerald-50/70 border-emerald-200/80'} border">
                <div class="text-[11px] font-bold ${totals.remaining > 0 ? 'text-rose-700' : 'text-emerald-700'}">${totals.remaining > 0 ? 'Còn phải đóng' : totals.remaining < 0 ? 'Tồn dư / Bảo lưu' : 'Công nợ hiện tại'}</div>
                <div class="text-base sm:text-lg font-extrabold tabular-nums mt-0.5 ${totals.remaining > 0 ? 'text-rose-700' : 'text-emerald-700'}">${fmtMoney(totals.remaining)}</div>
              </div>
            </div>

            <div class="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white">
              <div class="px-4 py-2.5 bg-amber-50/80 border-b border-amber-200/70 flex items-center gap-2 text-xs sm:text-sm font-extrabold text-amber-900">
                <i data-lucide="folder-open" class="w-4 h-4 text-amber-600"></i>
                <span>Thu Học Phí</span>
              </div>
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr class="bg-slate-50 text-slate-700 text-[11px] font-extrabold uppercase border-b border-slate-200/80">
                    <th class="px-3 py-2.5 text-center border-r border-slate-200/60">STT</th>
                    <th class="px-3 py-2.5 border-r border-slate-200/60">Niên học học kỳ</th>
                    <th class="px-3 py-2.5 text-center border-r border-slate-200/60">Đợt / Hạn đóng</th>
                    <th class="px-3 py-2.5 text-right border-r border-slate-200/60">HP chưa giảm</th>
                    <th class="px-3 py-2.5 text-right border-r border-slate-200/60">Miễn giảm</th>
                    <th class="px-3 py-2.5 text-right border-r border-slate-200/60">Tồn nợ HK trước</th>
                    <th class="px-3 py-2.5 text-right border-r border-slate-200/60">Phải thu</th>
                    <th class="px-3 py-2.5 text-right border-r border-slate-200/60">Đã thu</th>
                    <th class="px-3 py-2.5 text-right border-r border-slate-200/60">Còn nợ</th>
                    <th class="px-3 py-2.5 text-center">Chi tiết</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-200/70">
                  ${rows
                    .map((r, i) => {
                      const meta = rowSpanMeta[i];
                      const groupCells = meta.skipGroupCols
                        ? ''
                        : `<td rowspan="${meta.span}" class="px-3 py-3 text-center tabular-nums font-bold text-slate-600 border-r border-slate-200/60 align-middle">${escapeHtml(r.stt || String(i + 1))}</td>
                           <td rowspan="${meta.span}" class="px-3 py-3 font-semibold text-slate-800 border-r border-slate-200/60 align-middle">
                             <div class="flex items-center gap-1.5">
                               <i data-lucide="calendar" class="w-3.5 h-3.5 text-blue-600 shrink-0"></i>
                               <span>${escapeHtml(r.semester)}</span>
                             </div>
                           </td>`;
                      return `
                    <tr class="hover:bg-slate-50/70 ${selectedTuitionDetailId === r.id ? 'bg-blue-50/50' : ''}">
                      ${groupCells}
                      <td class="px-3 py-2.5 text-center border-r border-slate-200/60">${renderInstallmentCell(r)}</td>
                      <td class="px-3 py-2.5 text-right tabular-nums text-slate-800 border-r border-slate-200/60">${fmtNum(r.gross)}</td>
                      <td class="px-3 py-2.5 text-right tabular-nums text-emerald-600 font-medium border-r border-slate-200/60">${fmtNum(r.discount)}</td>
                      <td class="px-3 py-2.5 text-right tabular-nums border-r border-slate-200/60 ${Number(r.carryOver) > 0 ? 'text-rose-600 font-semibold' : 'text-slate-400'}">${fmtNum(r.carryOver)}</td>
                      <td class="px-3 py-2.5 text-right tabular-nums font-semibold text-slate-900 border-r border-slate-200/60">${fmtNum(r.payable)}</td>
                      <td class="px-3 py-2.5 text-right tabular-nums font-semibold text-blue-600 border-r border-slate-200/60">${fmtNum(r.paid)}</td>
                      <td class="px-3 py-2.5 text-right tabular-nums font-extrabold border-r border-slate-200/60 ${Number(r.remaining) > 0 ? 'text-rose-600' : 'text-slate-700'}">${fmtNum(r.remaining)}</td>
                      <td class="px-3 py-2.5 text-center whitespace-nowrap">
                        <div class="inline-flex items-center gap-1">
                          <button type="button" onclick="selectTuitionDetailRow('${escapeHtml(r.id)}')"
                            class="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold transition ${selectedTuitionDetailId === r.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white hover:bg-blue-50 text-blue-700 border-blue-300'}">
                            <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                            <span>${selectedTuitionDetailId === r.id ? 'Ẩn' : 'Xem'}</span>
                          </button>
                          <button type="button" onclick="addTuitionRowToMustKanban('${escapeHtml(r.id)}')"
                            title="Đưa đợt học phí này vào nhóm Sống còn (Kanban)"
                            class="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 text-[11px] font-bold transition">
                            <i data-lucide="plus" class="w-3 h-3"></i>
                            <span>Sống còn</span>
                          </button>
                        </div>
                      </td>
                    </tr>`;
                    })
                    .join('')}
                </tbody>
                <tfoot>
                  <tr class="bg-rose-50/75 font-extrabold text-rose-700 border-t border-rose-200/80">
                    <td colspan="3" class="px-3 py-3 text-center uppercase border-r border-rose-200/60">Tổng cộng</td>
                    <td class="px-3 py-3 text-right tabular-nums border-r border-rose-200/60">${fmtNum(totals.gross)}</td>
                    <td class="px-3 py-3 text-right tabular-nums border-r border-rose-200/60">${fmtNum(totals.discount)}</td>
                    <td class="px-3 py-3 border-r border-rose-200/60"></td>
                    <td class="px-3 py-3 text-right tabular-nums border-r border-rose-200/60">${fmtNum(totals.payable)}</td>
                    <td class="px-3 py-3 text-right tabular-nums border-r border-rose-200/60">${fmtNum(totals.paid)}</td>
                    <td class="px-3 py-3 text-right tabular-nums border-r border-rose-200/60">${fmtNum(totals.remaining)}</td>
                    <td class="px-3 py-3 text-center">
                      <span class="kano-help-tip">
                        <button type="button" class="kano-help-tip-btn border-rose-300 text-rose-600" aria-label="Ý nghĩa số tiền học phí" aria-expanded="false">?</button>
                        <span class="kano-help-tip-popover" role="tooltip"><strong>Số dương (+)</strong> là số tiền học phí còn phải đóng; <strong>Số âm (-)</strong> là số tiền tồn dư / bảo lưu cho học kỳ sau.</span>
                      </span>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            ${detailDrawerHtml}`
      }
    </div>
  `;
}

function setTimetableSemesterStatusFilter(statusVal) {
  timetableSemesterStatusFilter = statusVal || 'all';
  renderTimetableView();
}

function normalizeSemesterRow(r = {}) {
  return {
    code: String(r.code || '').trim(),
    name: String(r.name || '').trim(),
    group: String(r.group || '').trim(),
    labGroup: String(r.labGroup || '').trim(),
    credits: String(r.credits ?? '').trim(),
    status: String(r.status || 'Đã khóa').trim() || 'Đã khóa',
    day: String(r.day ?? '').trim(),
    startPeriod: String(r.startPeriod ?? '').trim(),
    periodCount: String(r.periodCount ?? '').trim(),
    room: String(r.room || '').trim(),
    dateRange: String(r.dateRange || '').trim(),
    note: String(r.note || '').trim(),
  };
}

function getEffectiveSemesterData() {
  if (Array.isArray(timetableSemesterState.rows) && timetableSemesterState.rows.length > 0) {
    return {
      isSynced: true,
      semesterLabel: timetableSemesterState.semesterLabel || 'Học kỳ hiện tại',
      rows: timetableSemesterState.rows.map(normalizeSemesterRow),
    };
  }

  // Fallback: synthesize semester overview from stored weekly timetables
  const weekEntries = Object.entries(timetableWeeks || {}).filter(([, arr]) => Array.isArray(arr) && arr.length > 0);
  const map = new Map();

  weekEntries.forEach(([wkIso, classes]) => {
    classes.forEach((c) => {
      const subjRaw = String(c.subject || '').trim();
      if (!subjRaw) return;
      const codeMatch = subjRaw.match(/^(.*?)\s*-\s*([A-Za-z]{2,6}\d{2,4}[A-Za-z]?)\s*$/);
      const name = codeMatch ? codeMatch[1].trim() : subjRaw;
      const code = codeMatch ? codeMatch[2].trim().toUpperCase() : '—';
      const noteRaw = String(c.note || '').trim();
      const groupMatch = noteRaw.match(/Nhóm\s*:?\s*([A-Za-z0-9]+)/i);
      const group = groupMatch ? groupMatch[1] : '';
      const sp = Number(c.startPeriod) || 2;
      const ep = Number(c.endPeriod) || sp;
      const pCount = Math.max(1, ep - sp + 1);
      const dayVal = Number(c.day) === 8 ? 'CN' : String(c.day || '');
      const room = String(c.room || '').trim();
      const key = `${code}|${name}|${group}|${dayVal}|${sp}|${pCount}|${room}`;

      if (!map.has(key)) {
        map.set(key, {
          code,
          name,
          group,
          labGroup: '',
          credits: '',
          status: 'Đã khóa',
          day: dayVal,
          startPeriod: String(sp),
          periodCount: String(pCount),
          room,
          minWk: wkIso,
          maxWk: wkIso,
          note: groupMatch ? noteRaw.replace(groupMatch[0], '').replace(/^[\s·,-]+/, '').trim() : noteRaw,
        });
      } else {
        const entry = map.get(key);
        if (wkIso < entry.minWk) entry.minWk = wkIso;
        if (wkIso > entry.maxWk) entry.maxWk = wkIso;
      }
    });
  });

  const rows = Array.from(map.values())
    .sort((a, b) => (a.code + a.name).localeCompare(b.code + b.name, 'vi') || Number(a.day) - Number(b.day))
    .map((item) => ({
      code: item.code,
      name: item.name,
      group: item.group,
      labGroup: item.labGroup,
      credits: item.credits,
      status: item.status,
      day: item.day,
      startPeriod: item.startPeriod,
      periodCount: item.periodCount,
      room: item.room,
      dateRange: item.minWk ? `${formatIsoVnFull(item.minWk)} - ${formatIsoVnFull(addDaysToIso(item.maxWk, 6))}` : '',
      note: item.note,
    }));

  return {
    isSynced: false,
    semesterLabel: 'Tự tổng hợp từ TKB các tuần',
    rows,
  };
}

function renderTimetableSemesterCardHtml() {
  const semData = getEffectiveSemesterData();
  const allRows = semData.rows || [];

  const filteredRows = allRows.filter((r) => {
    const st = (r.status || '').toLowerCase();
    if (timetableSemesterStatusFilter === 'locked') return st.includes('khóa') || st.includes('khoa');
    if (timetableSemesterStatusFilter === 'pending') return st.includes('xử lý') || st.includes('xu ly');
    return true;
  });

  // Group consecutive rows belonging to the same course (code + name + group + labGroup) for clean rowspan rendering
  const groups = [];
  filteredRows.forEach((r) => {
    const gKey = `${r.code}||${r.name}||${r.group}||${r.labGroup}`;
    const last = groups[groups.length - 1];
    if (last && last.key === gKey) {
      last.items.push(r);
    } else {
      groups.push({ key: gKey, meta: r, items: [r] });
    }
  });

  // Compute unique course count & total credits
  const uniqueCourseMap = new Map();
  allRows.forEach((r) => {
    const k = `${r.code}||${r.name}||${r.group}`;
    if (!uniqueCourseMap.has(k)) {
      uniqueCourseMap.set(k, parseFloat(r.credits) || 0);
    }
  });
  const totalCourses = uniqueCourseMap.size;
  const totalCredits = Array.from(uniqueCourseMap.values()).reduce((sum, v) => sum + v, 0);

  const renderStatusBadge = (statusText) => {
    const raw = String(statusText || 'Đã khóa').trim();
    const isPending = /xử lý|xu ly|chờ|pending/i.test(raw);
    if (isPending) {
      return `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200/80 text-amber-700 text-[11px] font-bold whitespace-nowrap">
        <span class="w-2 h-2 rounded-full bg-amber-400 shrink-0"></span>${escapeHtml(raw)}
      </span>`;
    }
    return `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200/80 text-rose-700 text-[11px] font-bold whitespace-nowrap">
      <span class="w-2 h-2 rounded-full bg-rose-500 shrink-0"></span>${escapeHtml(raw)}
    </span>`;
  };

  const tbodyHtml =
    groups.length === 0
      ? `<tr><td colspan="12" class="px-4 py-10 text-center text-xs text-slate-400">
          Chưa có dữ liệu TKB Học kỳ phù hợp. Hãy mở mục <strong>XEM TKB HỌC KỲ</strong> trên Học vụ điện tử HUTECH rồi bấm nút <strong>Đồng bộ TKB → Kano</strong> để nhập đầy đủ 12 cột.
        </td></tr>`
      : groups
          .map((grp, gIdx) => {
            const span = grp.items.length;
            const stripeBg = gIdx % 2 === 1 ? 'bg-slate-50' : 'bg-white';
            return grp.items
              .map((r, rIdx) => {
                const isFirst = rIdx === 0;
                const rowBorder = rIdx > 0 ? 'border-t border-slate-100' : 'border-t border-slate-200/80';
                const dayDisp = r.day === '8' || r.day.toUpperCase() === 'CN' ? 'CN' : r.day || '—';
                return `
                  <tr class="${stripeBg} ${rowBorder} hover:bg-slate-100 transition-colors">
                    ${
                      isFirst
                        ? `
                      <td rowspan="${span}" class="px-3 py-2.5 text-xs font-extrabold text-blue-700 whitespace-nowrap align-middle border-r border-slate-100">${escapeHtml(r.code || '—')}</td>
                      <td rowspan="${span}" class="px-3 py-2.5 text-xs font-bold text-slate-900 min-w-[180px] align-middle border-r border-slate-100">${escapeHtml(r.name || '—')}</td>
                      <td rowspan="${span}" class="px-2.5 py-2.5 text-xs font-semibold text-slate-700 text-center whitespace-nowrap align-middle border-r border-slate-100">${escapeHtml(r.group || '—')}</td>
                      <td rowspan="${span}" class="px-2.5 py-2.5 text-xs font-medium text-slate-500 text-center whitespace-nowrap align-middle border-r border-slate-100">${escapeHtml(r.labGroup || '')}</td>
                      <td rowspan="${span}" class="px-2.5 py-2.5 text-xs font-extrabold text-slate-800 text-center whitespace-nowrap align-middle border-r border-slate-100">${escapeHtml(r.credits || '—')}</td>
                      <td rowspan="${span}" class="px-3 py-2.5 text-center align-middle border-r border-slate-100">${renderStatusBadge(r.status)}</td>
                    `
                        : ''
                    }
                    <td class="px-2.5 py-2 text-xs font-bold text-slate-800 text-center whitespace-nowrap border-r border-slate-100">${escapeHtml(dayDisp)}</td>
                    <td class="px-2.5 py-2 text-xs font-semibold text-slate-700 text-center tabular-nums whitespace-nowrap border-r border-slate-100">${escapeHtml(r.startPeriod || '—')}</td>
                    <td class="px-2.5 py-2 text-xs font-semibold text-slate-700 text-center tabular-nums whitespace-nowrap border-r border-slate-100">${escapeHtml(r.periodCount || '—')}</td>
                    <td class="px-3 py-2 text-xs font-bold text-indigo-700 text-center whitespace-nowrap border-r border-slate-100">${escapeHtml(r.room || '—')}</td>
                    <td class="px-3 py-2 text-xs font-medium text-slate-600 text-center tabular-nums whitespace-nowrap border-r border-slate-100">${escapeHtml(r.dateRange || '—')}</td>
                    <td class="px-3 py-2 text-xs text-slate-500 min-w-[110px]">${escapeHtml(r.note || '')}</td>
                  </tr>
                `;
              })
              .join('');
          })
          .join('');

  return `
    <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
      <!-- Semester Summary & Filter Bar -->
      <div class="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex flex-wrap items-center gap-2">
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-blue-50 text-blue-700 border border-blue-200/80 text-xs font-extrabold">
            <i data-lucide="graduation-cap" class="w-3.5 h-3.5"></i>
            ${escapeHtml(semData.semesterLabel)}
          </span>
          <span class="px-2.5 py-1 rounded-xl bg-white border border-slate-200/80 text-xs font-bold text-slate-700">
            ${totalCourses} học phần
          </span>
          ${
            totalCredits > 0
              ? `<span class="px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200/80 text-xs font-extrabold text-emerald-700">${totalCredits} tín chỉ</span>`
              : ''
          }
          ${
            !semData.isSynced && allRows.length > 0
              ? `<span class="text-[11px] text-slate-400">· Đồng bộ từ tab "Xem TKB Học kỳ" trên HUTECH để hiện đủ Tổ TH &amp; Số TC</span>`
              : ''
          }
        </div>
        <div class="flex items-center gap-1.5">
          <select aria-label="Lọc tình trạng học phần" onchange="setTimetableSemesterStatusFilter(this.value)"
            class="min-h-[34px] px-2.5 py-1 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30">
            <option value="all" ${timetableSemesterStatusFilter === 'all' ? 'selected' : ''}>Tất cả tình trạng</option>
            <option value="locked" ${timetableSemesterStatusFilter === 'locked' ? 'selected' : ''}>● Đã khóa</option>
            <option value="pending" ${timetableSemesterStatusFilter === 'pending' ? 'selected' : ''}>● Đang xử lý</option>
          </select>
        </div>
      </div>

      <!-- 12-Column Responsive Semester Table -->
      <div data-smart-scroll class="overflow-x-auto study-scroll vp-scroll-main">
        <table class="w-full border-collapse text-left">
          <thead class="sticky top-0 z-10">
            <tr class="bg-blue-600 text-white text-[11px] font-extrabold uppercase tracking-wide">
              <th class="px-3 py-3 whitespace-nowrap border-r border-blue-500/50">Mã HP</th>
              <th class="px-3 py-3 whitespace-nowrap border-r border-blue-500/50">Tên HP</th>
              <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Nhóm</th>
              <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Tổ TH</th>
              <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Số TC</th>
              <th class="px-3 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Tình trạng</th>
              <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Thứ</th>
              <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Tiết BĐ</th>
              <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Số tiết</th>
              <th class="px-3 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Phòng</th>
              <th class="px-3 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Thời gian học</th>
              <th class="px-3 py-3 whitespace-nowrap">Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            ${tbodyHtml}
          </tbody>
        </table>
      </div>

      <!-- Status Legend Footer -->
      <div class="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-5 text-xs text-slate-600">
        <div class="flex items-center gap-2">
          <span class="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0"></span>
          <span><strong class="text-slate-800">Đã khóa</strong> (Học phần đã đăng ký)</span>
        </div>
        <div class="flex items-center gap-2">
          <span class="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0"></span>
          <span><strong class="text-slate-800">Đang xử lý</strong> (Học phần đăng ký bổ sung đang xử lý)</span>
        </div>
      </div>
    </div>
  `;
}

function selectTimetableWeek(mondayIso) {
  if (!mondayIso) return;
  selectedTimetableWeekStart = getMondayIso(mondayIso);
  timetableState = getActiveWeekTimetable();
  if (selectedTimetableWeekStart !== getMondayIso(new Date()) && (selectedTimetableDay === -1 || selectedTimetableDay === -2)) {
    selectedTimetableDay = 0;
  }
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
  renderTimetableView();
}

function shiftTimetableWeek(deltaWeeks) {
  const base = selectedTimetableWeekStart || getMondayIso(new Date());
  selectTimetableWeek(addDaysToIso(base, deltaWeeks * 7));
}

function goToCurrentTimetableWeek() {
  const currentMon = getMondayIso(new Date());
  selectedTimetableWeekStart = currentMon;
  timetableState = getActiveWeekTimetable();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  renderTimetableView();
}

function getTodayVnDayNum() {
  // JS getDay(): 0=Sun, 1=Mon..6=Sat -> Map to VN: 2=T2..7=T7, 8=CN
  const d = new Date().getDay();
  return d === 0 ? 8 : d + 1;
}

function getTomorrowVnDayNum() {
  const today = getTodayVnDayNum();
  return today === 8 ? 2 : today + 1;
}

function getDayLabelVn(dayNum) {
  return dayNum === 8 ? 'Chủ Nhật' : `Thứ ${dayNum}`;
}

function getTodayTimetableClasses() {
  const todayNum = getTodayVnDayNum();
  const currentMon = getMondayIso(new Date());
  const list = Array.isArray(timetableWeeks[currentMon]) ? timetableWeeks[currentMon] : timetableState;
  return (list || [])
    .filter((item) => Number(item.day) === todayNum)
    .sort((a, b) => (a.start || '').localeCompare(b.start || ''));
}

function addTimetableClass(e) {
  e.preventDefault();
  const editId = document.getElementById('ttEditId')?.value.trim() || '';
  const subject = document.getElementById('ttSubjectInput').value.trim();
  const day = parseInt(document.getElementById('ttDaySelect').value, 10) || 2;
  const startPeriod = parseInt(document.getElementById('ttStartPeriodSelect').value, 10) || 2;
  let endPeriod = parseInt(document.getElementById('ttEndPeriodSelect').value, 10) || startPeriod;
  if (endPeriod < startPeriod) endPeriod = startPeriod;

  const spMeta = getPeriodMeta(startPeriod) || TIMETABLE_PERIODS[1];
  const epMeta = getPeriodMeta(endPeriod) || spMeta;
  const start = spMeta.start;
  const end = epMeta.end;
  const room = document.getElementById('ttRoomInput').value.trim();
  const note = document.getElementById('ttNoteInput').value.trim();
  if (!subject) return;

  const pTxt = startPeriod === endPeriod ? `Tiết ${startPeriod}` : `Tiết ${startPeriod}–${endPeriod}`;

  if (editId) {
    const existing = timetableState.find((c) => c.id === editId);
    if (existing) {
      existing.day = day;
      existing.startPeriod = startPeriod;
      existing.endPeriod = endPeriod;
      existing.start = start;
      existing.end = end;
      existing.subject = subject;
      existing.room = room;
      existing.note = note;
    }
    saveTimetable();
    if (typeof closeTimetableAddModal === 'function') closeTimetableAddModal();
    renderTimetableView();
    if (typeof triggerHaptic === 'function') triggerHaptic(10);
    showToast(`Đã cập nhật "${subject}" (${getDayLabelVn(day)} · ${pTxt})`);
    return;
  }

  timetableState.push({
    id: 'tt_' + Date.now(),
    day,
    startPeriod,
    endPeriod,
    start,
    end,
    subject,
    room,
    note,
  });
  saveTimetable();
  e.target.reset();
  if (typeof closeTimetableAddModal === 'function') closeTimetableAddModal();

  renderTimetableView();
  if (typeof triggerHaptic === 'function') triggerHaptic(12);
  showToast(`Đã thêm "${subject}" (${getDayLabelVn(day)} · ${pTxt})`);
}

function openEditTimetableModal(id) {
  const item = timetableState.find((c) => c.id === id);
  const modal = document.getElementById('timetableAddModal');
  if (!item || !modal) return;
  renderTimetableAddFormInModal(item);
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => {
    const inp = document.getElementById('ttSubjectInput');
    if (inp) inp.focus();
  }, 60);
  lucide.createIcons();
}

function deleteTimetableClass(id) {
  const idx = timetableState.findIndex((c) => c.id === id);
  if (idx < 0) return;
  const removed = { ...timetableState[idx] };
  const removedWeekKey = selectedTimetableWeekStart || getMondayIso(new Date());
  if (typeof recordSyncDeletion === 'function') recordSyncDeletion(id);
  timetableState = timetableState.filter((c) => c.id !== id);
  saveTimetable();
  renderTimetableView();
  if (typeof pushUndoAction === 'function') {
    pushUndoAction(`Đã xóa "${removed.subject || 'ca học'}"`, () => {
      if (typeof clearSyncDeletion === 'function') clearSyncDeletion(id);
      if (removedWeekKey && selectedTimetableWeekStart !== removedWeekKey && typeof selectTimetableWeek === 'function') {
        selectTimetableWeek(removedWeekKey);
      }
      if (!timetableState.some((c) => c.id === removed.id)) {
        removed.updatedAt = Date.now();
        timetableState.splice(Math.min(idx, timetableState.length), 0, removed);
        saveTimetable();
        renderTimetableView();
      }
    });
  } else {
    showToast('Đã xóa tiết học khỏi thời khóa biểu');
  }
}

function pushClassToKanban(id) {
  const item = timetableState.find((c) => c.id === id);
  if (!item || typeof tasks === 'undefined') return;
  tasks.unshift({
    id: 't_' + Date.now(),
    title: `Ôn tập & bài tập: ${item.subject}`,
    hours: 2,
    category: 'perf',
    deadline: typeof getOffsetDateStr === 'function' ? getOffsetDateStr(2) : '',
    completed: false,
  });
  saveTasks();
  renderDashboard();
  showToast(`Đã đẩy "${item.subject}" sang bảng Kanban!`);
}

function pushClassToStudy(id) {
  const item = timetableState.find((c) => c.id === id);
  if (!item) return;
  if (typeof switchTab === 'function') switchTab('study');
  if (typeof openStudyAddModal === 'function') {
    openStudyAddModal(item.subject);
  }
  showToast(`Đã chuyển môn "${item.subject}" sang khung Tự học`);
}

function setTimetableDayFilter(dayNum) {
  selectedTimetableDay = dayNum;
  renderTimetableView();
}

// Shared Quick-Pick Combo Helper (reused by Timetable & Daily Activity Log)
function buildQuickPickOptionHtml(items = []) {
  const unique = [...new Set(items.map((s) => String(s || '').trim()).filter(Boolean))];
  return {
    items: unique,
    datalistHtml: unique.map((s) => `<option value="${escapeHtml(s)}"></option>`).join(''),
    selectOptionsHtml: unique.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join(''),
  };
}

function applyQuickPickSelection(inputId, selectId, val) {
  if (!val) return;
  const input = document.getElementById(inputId);
  if (input) {
    input.value = val;
    input.focus();
  }
  const sel = document.getElementById(selectId);
  if (sel) sel.value = '';
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
}

function syncQuickPickCombo(datalistId, selectId, items = [], labelPrefix = 'Đã có') {
  const { items: unique, datalistHtml, selectOptionsHtml } = buildQuickPickOptionHtml(items);
  const dl = document.getElementById(datalistId);
  if (dl) dl.innerHTML = datalistHtml;
  const sel = document.getElementById(selectId);
  if (sel) {
    sel.innerHTML = `<option value="">▾ ${labelPrefix} (${unique.length})</option>${selectOptionsHtml}`;
    sel.classList.toggle('hidden', unique.length === 0);
  }
}

function renderTimetableAddFormInModal(editItem = null, prefillDay = null) {
  const body = document.getElementById('timetableAddModalBody');
  if (!body) return;

  const isEdit = Boolean(editItem && editItem.id);
  const titleEl = document.getElementById('timetableAddModalTitle');
  if (titleEl) titleEl.textContent = isEdit ? 'Chỉnh sửa lịch học' : 'Thêm lịch học vào Thời khóa biểu';

  const todayNum = getTodayVnDayNum();
  const tomorrowNum = getTomorrowVnDayNum();
  const explicitDay = Number(prefillDay);
  const preDay = isEdit
    ? Number(editItem.day) || todayNum
    : explicitDay >= 2 && explicitDay <= 8
      ? explicitDay
      : selectedTimetableDay === -2
      ? tomorrowNum
      : selectedTimetableDay >= 2 && selectedTimetableDay <= 8
      ? selectedTimetableDay
      : todayNum;

  const preStartP = isEdit ? Number(editItem.startPeriod) || 2 : 2;
  const preEndP = isEdit ? Number(editItem.endPeriod) || preStartP : 4;

  const existingSubjects = [...new Set(timetableState.map((c) => (c.subject || '').trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'vi')
  );
  const { datalistHtml: subjectDatalistHtml, selectOptionsHtml: subjectQuickPickHtml } =
    buildQuickPickOptionHtml(existingSubjects);

  body.innerHTML = `
    <form onsubmit="addTimetableClass(event)" class="space-y-3.5">
      <input type="hidden" id="ttEditId" value="${isEdit ? escapeHtml(editItem.id) : ''}" />
      <div>
        <label for="ttSubjectInput" class="block text-xs font-semibold text-slate-700 mb-1">
          Tên môn học / lịch cố định <span class="text-red-500">*</span>
        </label>
        <div class="flex flex-col sm:flex-row gap-1.5">
          <input type="text" id="ttSubjectInput" list="ttSubjectDatalist" required value="${isEdit ? escapeHtml(editItem.subject || '') : ''}" placeholder="Nhập tên môn học hoặc chọn môn đã có..."
            class="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-xs font-medium" />
          <datalist id="ttSubjectDatalist">${subjectDatalistHtml}</datalist>
          ${
            existingSubjects.length > 0
              ? `<select id="ttSubjectQuickPick" aria-label="Chọn nhanh môn đã có" onchange="pickExistingTimetableSubject(this.value)"
                  title="Chọn nhanh từ các môn đã có trong thời khóa biểu"
                  class="sm:w-40 min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                  <option value="">▾ Môn đã có (${existingSubjects.length})</option>
                  ${subjectQuickPickHtml}
                </select>`
              : ''
          }
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label for="ttDaySelect" class="block text-xs font-semibold text-slate-700 mb-1">Thứ trong tuần</label>
          <select id="ttDaySelect" class="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-200 text-base sm:text-xs font-semibold">
            ${TIMETABLE_DAY_SELECT_ORDER.map((day) => `<option value="${day}" ${preDay === day ? 'selected' : ''}>${day === 8 ? 'Chủ Nhật' : `Thứ ${day}`}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="ttStartPeriodSelect" class="block text-xs font-semibold text-slate-700 mb-1">Từ tiết</label>
          <select id="ttStartPeriodSelect" aria-label="Từ tiết" onchange="syncTimetableEndPeriod()"
            class="w-full min-h-[42px] px-2 py-2 rounded-xl border border-slate-200 text-xs font-semibold">
            ${buildPeriodSelectOptions(preStartP)}
          </select>
        </div>
        <div>
          <label for="ttEndPeriodSelect" class="block text-xs font-semibold text-slate-700 mb-1">Đến tiết</label>
          <select id="ttEndPeriodSelect" aria-label="Đến tiết"
            class="w-full min-h-[42px] px-2 py-2 rounded-xl border border-slate-200 text-xs font-semibold">
            ${buildPeriodSelectOptions(preEndP)}
          </select>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label for="ttRoomInput" class="block text-xs font-semibold text-slate-700 mb-1">Phòng học</label>
          <input type="text" id="ttRoomInput" value="${isEdit ? escapeHtml(editItem.room || '') : ''}" placeholder="VD: P.302 - B1"
            class="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-xs" />
        </div>
        <div>
          <label for="ttNoteInput" class="block text-xs font-semibold text-slate-700 mb-1">Ghi chú (tùy chọn)</label>
          <input type="text" id="ttNoteInput" value="${isEdit ? escapeHtml(editItem.note || '') : ''}" placeholder="VD: Mang laptop, nộp bài..."
            class="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-xs" />
        </div>
      </div>

      <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-[11px] text-slate-500 space-y-0.5 leading-relaxed">
        <div><strong>Sáng:</strong> Tiết 2–6 (07:30–11:40 · Tiết 1 đặc biệt 06:40–07:30)</div>
        <div><strong>Chiều:</strong> Tiết 7–12 (12:30–17:30) · <strong>Tối:</strong> Tiết 13–15 (18:00–20:30)</div>
      </div>

      <div class="pt-1 flex justify-end gap-2">
        <button type="button" onclick="closeTimetableAddModal()"
          class="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition">Hủy</button>
        <button type="submit"
          class="min-h-[42px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition">
          ${isEdit ? 'Lưu thay đổi' : '+ Thêm lịch học'}
        </button>
      </div>
    </form>
  `;
}

function renderTimetableView() {
  const wrap = document.getElementById('timetableViewWrap');
  if (!wrap) return;

  const todayNum = getTodayVnDayNum();
  const tomorrowNum = getTomorrowVnDayNum();
  const isSmall = window.innerWidth < 1024;
  if (selectedTimetableDay === null) {
    selectedTimetableDay = isSmall ? -1 : 0; // Default once: 'Hôm nay' on mobile, 'Cả tuần' on desktop
  }

  const now = new Date();
  const currentMon = getMondayIso(now);
  if (!selectedTimetableWeekStart) selectedTimetableWeekStart = currentMon;
  timetableState = getActiveWeekTimetable();

  const isViewingCurrentWeek = selectedTimetableWeekStart === currentMon;
  const todayIso = formatDateToIsoLocal(now);
  const tomorrowIso = addDaysToIso(todayIso, 1);

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const toMin = (hhmm) => {
    if (!hhmm || !hhmm.includes(':')) return -1;
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };

  // Build week dropdown options (-4 weeks to +8 weeks around current week + any stored weeks)
  const weekSet = new Set();
  for (let offset = -4; offset <= 8; offset++) {
    weekSet.add(addDaysToIso(currentMon, offset * 7));
  }
  Object.keys(timetableWeeks || {}).forEach((wk) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(wk)) weekSet.add(getMondayIso(wk));
  });
  weekSet.add(selectedTimetableWeekStart);
  const sortedWeeks = Array.from(weekSet).sort();

  const weekOptionsHtml = sortedWeeks
    .map((wk) => {
      const cnt = Array.isArray(timetableWeeks[wk]) ? timetableWeeks[wk].length : 0;
      const suffix = cnt > 0 ? ` (${cnt} ca)` : '';
      const curTag = wk === currentMon ? ' · Tuần này' : '';
      return `<option value="${wk}" ${wk === selectedTimetableWeekStart ? 'selected' : ''}>${getWeekRangeLabelVn(wk)}${curTag}${suffix}</option>`;
    })
    .join('');

  const renderDayPillBtn = (p) => {
    const active = selectedTimetableDay === p.d;
    return `
      <button type="button" onclick="setTimetableDayFilter(${p.d})"
        class="inline-flex shrink-0 items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
          active
            ? 'bg-blue-600 text-white shadow-xs'
            : p.isTodayPill || p.isToday
            ? 'bg-blue-50 text-blue-700 border border-blue-200'
            : p.isTomorrowPill
            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
        }">
        <span>${p.label}</span>
        ${(p.isTodayPill || p.isToday) && !active ? '<span class="w-1.5 h-1.5 rounded-full bg-blue-600"></span>' : ''}
      </button>
    `;
  };

  // Row 1: Cả tuần · Hôm nay · Ngày mai (xuống dòng ngay sau Ngày mai)
  const quickDayPillsHtml = [
    { d: 0, label: 'Cả tuần' },
    ...(isViewingCurrentWeek
      ? [
          { d: -1, label: 'Hôm nay', isTodayPill: true },
          { d: -2, label: 'Ngày mai', isTomorrowPill: true },
        ]
      : []),
  ]
    .map(renderDayPillBtn)
    .join('');

  // Row 2: T2 · T3 · T4 · T5 · T6 · T7 · CN
  const weekdayPillsHtml = TIMETABLE_DAY_SELECT_ORDER
    .map((d) => ({ d, label: d === 8 ? 'CN' : `T${d}`, isToday: isViewingCurrentWeek && d === todayNum }))
    .map(renderDayPillBtn)
    .join('');

  const isDesktopTimetableGrid = typeof window !== 'undefined' && window.innerWidth >= 768;
  const effectiveTimetableDay = isDesktopTimetableGrid ? 0 : selectedTimetableDay;
  const daysToShow =
    effectiveTimetableDay === 0 || (!isViewingCurrentWeek && (effectiveTimetableDay === -1 || effectiveTimetableDay === -2))
      ? TIMETABLE_WEEK_DISPLAY_ORDER
      : effectiveTimetableDay === -1
      ? [todayNum]
      : effectiveTimetableDay === -2
      ? [tomorrowNum]
      : [effectiveTimetableDay];

  const columnsHtml = daysToShow
    .map((d) => {
      const colDateIso = addDaysToIso(selectedTimetableWeekStart, d - 2);
      const colDateShort = formatIsoVnShort(colDateIso);
      const isToday = colDateIso === todayIso;
      const isTomorrow = colDateIso === tomorrowIso;
      const items = timetableState
        .filter((c) => Number(c.day) === d)
        .sort((a, b) => (a.start || '').localeCompare(b.start || ''));

      const isEmptyDay = items.length === 0;
      const cards = isEmptyDay
        ? `<button type="button" onclick="openTimetableAddModal(${d})"
            class="w-full py-1.5 px-2.5 rounded-xl bg-white/80 hover:bg-blue-50 text-slate-500 hover:text-blue-700 border border-slate-200/80 text-[11px] font-semibold flex items-center justify-center gap-1 transition">
            <i data-lucide="plus" class="w-3 h-3"></i>
            <span>Thêm</span>
          </button>`
        : items
              .map((c) => {
                const startM = toMin(c.start);
                const endM = toMin(c.end);
                const isNow = isToday && startM >= 0 && nowMin >= startM && nowMin <= endM;
                const { periodLabel, timeLabel } = getPeriodInfoForClass(c);
                return `
                  <div class="hover-card bg-white rounded-xl border ${isNow ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200/80'} p-3 shadow-xs space-y-1.5">
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-extrabold ${
                          isNow ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-700 border border-blue-200/70'
                        }">
                          ${periodLabel || timeLabel}
                        </span>
                        ${periodLabel && timeLabel ? `<span class="text-[10px] font-medium text-slate-400 tabular-nums">${timeLabel}</span>` : ''}
                      </div>
                      ${isNow ? '<span class="text-[10px] font-extrabold text-blue-600 animate-pulse shrink-0">● Đang học</span>' : ''}
                    </div>
                    <h4 data-scroll-name class="text-sm font-bold text-slate-900 leading-snug break-words">${escapeHtml(c.subject)}</h4>
                    <div class="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      ${c.room ? `<span class="inline-flex items-center gap-1"><i data-lucide="map-pin" class="w-3 h-3"></i>${escapeHtml(c.room)}</span>` : ''}
                      ${c.note ? `<span class="truncate text-slate-400">· ${escapeHtml(c.note)}</span>` : ''}
                    </div>
                    <div class="hover-reveal-row mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5">
                      <div class="flex items-center gap-1">
                        <button type="button" onclick="pushClassToKanban('${c.id}')" title="Tạo việc ôn bài trên Kanban"
                          class="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-bold flex items-center gap-1 transition">
                          <i data-lucide="plus" class="w-3 h-3"></i> Kanban
                        </button>
                        <button type="button" onclick="pushClassToStudy('${c.id}')" title="Ghi chép tự học môn này"
                          class="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold flex items-center gap-1 transition">
                          <i data-lucide="brain" class="w-3 h-3"></i> Tự học
                        </button>
                      </div>
                      <div class="flex items-center gap-0.5">
                        <button type="button" onclick="openEditTimetableModal('${c.id}')" title="Chỉnh sửa lịch học"
                          class="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition">
                          <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                        </button>
                        <button type="button" onclick="deleteTimetableClass('${c.id}')" title="Xóa tiết học"
                          class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                        </button>
                      </div>
                    </div>
                  </div>
                `;
              })
              .join('');

      return `
        <div class="rounded-2xl border ${isEmptyDay ? 'p-2.5 space-y-2' : 'p-3.5 space-y-2.5'} ${
          isToday
            ? 'bg-blue-50/40 border-blue-200'
            : isTomorrow
            ? 'bg-indigo-50/30 border-indigo-200/80'
            : 'bg-slate-100/75 border-slate-200/80'
        }">
          <div class="flex items-center justify-between gap-2 px-1">
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <h3 class="text-sm font-extrabold text-slate-900">${getDayLabelVn(d)}</h3>
              <span class="text-[11px] font-semibold text-slate-400 tabular-nums">${colDateShort}</span>
              ${isToday ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-600 text-white">Hôm nay</span>' : ''}
              ${isTomorrow ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 text-indigo-700">Ngày mai</span>' : ''}
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <span class="text-xs font-bold text-slate-500">${items.length} ca</span>
              <button type="button" onclick="openTimetableAddModal(${d})"
                title="Thêm môn học · ${getDayLabelVn(d)}" aria-label="Thêm môn học · ${getDayLabelVn(d)}"
                class="inline-flex h-7 w-7 items-center justify-center rounded-lg text-blue-600 hover:bg-blue-100 focus-visible:ring-2 focus-visible:ring-blue-500 transition">
                <i data-lucide="plus" class="w-3.5 h-3.5" aria-hidden="true"></i>
              </button>
            </div>
          </div>
          ${isEmptyDay ? cards : `<div data-smart-scroll class="study-scroll vp-scroll-main space-y-2">${cards}</div>`}
        </div>
      `;
    })
    .join('');

  // 8th slot card for full-week 4x2 balanced grid: Weekly Summary (Ca học · Số tiết · Ngày trống)
  let weekSummaryCardHtml = '';
  if (daysToShow.length === 7) {
    const weekClassesCount = timetableState.length;
    const busyDaysSet = new Set(timetableState.map((c) => Number(c.day)));
    const busyDaysCount = busyDaysSet.size;
    const freeDaysCount = Math.max(0, 7 - busyDaysCount);
    let weekTotalPeriods = 0;
    timetableState.forEach((c) => {
      const sp = Number(c.startPeriod);
      const ep = Number(c.endPeriod);
      if (sp > 0 && ep >= sp) {
        weekTotalPeriods += ep - sp + 1;
      } else {
        const sm = toMin(c.start);
        const em = toMin(c.end);
        weekTotalPeriods += sm >= 0 && em > sm ? Math.max(1, Math.round((em - sm) / 45)) : 3;
      }
    });
    weekSummaryCardHtml = `
      <div class="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-3.5 space-y-2.5 flex flex-col justify-between">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 text-xs font-extrabold text-indigo-800">
            <i data-lucide="bar-chart-2" class="w-4 h-4 text-indigo-600 shrink-0"></i>
            <span>Tóm tắt tuần</span>
          </div>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 text-indigo-700 tabular-nums">${weekClassesCount} ca · ${weekTotalPeriods} tiết</span>
        </div>
        <div class="grid grid-cols-2 gap-2 text-center">
          <div class="p-2 rounded-xl bg-white/85 border border-indigo-100">
            <div class="text-sm font-extrabold text-slate-900 tabular-nums">${busyDaysCount}/7</div>
            <div class="text-[10px] font-semibold text-slate-500">Ngày có lịch</div>
          </div>
          <div class="p-2 rounded-xl bg-white/85 border border-indigo-100">
            <div class="text-sm font-extrabold text-emerald-700 tabular-nums">${freeDaysCount} ngày</div>
            <div class="text-[10px] font-semibold text-slate-500">Trống tự học</div>
          </div>
        </div>
        <button type="button" onclick="openTimetableAddModal()"
          class="w-full py-1.5 px-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition">
          <i data-lucide="plus" class="w-3.5 h-3.5"></i>
          <span>Thêm lịch học</span>
        </button>
      </div>
    `;
  }

  let hutechSyncBadge = '';
  try {
    const rawSync = localStorage.getItem('kano_sv_timetable_sync_v1');
    if (rawSync) {
      const meta = JSON.parse(rawSync);
      if (meta && meta.syncedAt) {
        const lbl = meta.weekLabel ? ` · ${escapeHtml(meta.weekLabel)}` : '';
        hutechSyncBadge = `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-bold">✓ HUTECH${lbl}</span>`;
      }
    }
  } catch (e) {}

  const isSemesterMode = timetableViewMode === 'semester';
  const mainContentHtml = isSemesterMode
    ? renderTimetableSemesterCardHtml()
    : `<div class="grid gap-3 items-start ${daysToShow.length === 7 ? 'timetable-week-grid' : 'grid-cols-1'}">
        ${columnsHtml}
        ${weekSummaryCardHtml}
      </div>`;

  wrap.innerHTML = `
    <div class="space-y-4">
      <!-- Timetable Controls Header -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3.5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="text-base font-bold text-slate-900 flex items-center gap-2">
                <i data-lucide="calendar-clock" class="w-4 h-4 text-blue-600"></i>
                ${escapeHtml(typeof getTabDisplayTitle === 'function' ? getTabDisplayTitle('timetable') : 'Thời khóa biểu sinh viên trong tuần')}
              </h3>
              <span class="kano-help-tip">
                <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả thời khóa biểu" aria-expanded="false">?</button>
                <span class="kano-help-tip-popover" role="tooltip">Hỗ trợ nhiều tuần, xem TKB học kỳ 12 cột, tự đánh dấu tiết đang học &amp; đồng bộ sang Kanban / Tự học.</span>
              </span>
              ${hutechSyncBadge}
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
            <div class="relative" id="timetableSyncDropdownWrap">
              <button type="button" id="timetableSyncDropdownBtn" onclick="toggleTimetableSyncDropdown(event)"
                aria-haspopup="menu" aria-expanded="false"
                title="Đồng bộ Thời khóa biểu từ web trường hoặc qua mã QR"
                class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 border border-slate-200/80 text-xs font-bold transition">
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5 text-indigo-600"></i>
                <span>Đồng bộ</span>
                <i data-lucide="chevron-down" class="w-3.5 h-3.5 opacity-70"></i>
              </button>
              <div id="timetableSyncDropdownMenu" role="menu"
                class="hidden absolute right-0 mt-1.5 w-60 rounded-2xl bg-white border border-slate-200/90 shadow-xl p-1.5 z-40 space-y-1">
                <button type="button" role="menuitem"
                  onclick="closeTimetableSyncDropdown(); openSchoolPortalSyncModal('timetable');"
                  class="w-full flex items-start gap-2.5 px-3 py-2 rounded-xl hover:bg-indigo-50 text-left transition">
                  <span class="mt-0.5 w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                  </span>
                  <span class="min-w-0">
                    <span class="block text-xs font-bold text-slate-800">Đồng bộ tại web trường</span>
                    <span class="block text-[11px] text-slate-500 leading-snug">Lấy TKB trực tiếp từ cổng sinh viên</span>
                  </span>
                </button>
                <button type="button" role="menuitem"
                  onclick="closeTimetableSyncDropdown(); openTimetableQrSyncModal();"
                  class="w-full flex items-start gap-2.5 px-3 py-2 rounded-xl hover:bg-emerald-50 text-left transition">
                  <span class="mt-0.5 w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    <i data-lucide="qr-code" class="w-3.5 h-3.5"></i>
                  </span>
                  <span class="min-w-0">
                    <span class="block text-xs font-bold text-slate-800">Đồng bộ QR</span>
                    <span class="block text-[11px] text-slate-500 leading-snug">Quét QR hoặc dán link giữa các máy</span>
                  </span>
                </button>
              </div>
            </div>
            <button type="button" onclick="openTimetableAddModal()"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-bold shadow-sm shadow-blue-600/20 transition">
              <i data-lucide="plus" class="w-4 h-4"></i>
              <span>Thêm lịch học</span>
            </button>
          </div>
        </div>

        <!-- View Mode Switcher: Xem TKB Tuần / Xem TKB Học kỳ -->
        <div class="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
          <div class="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70 gap-1 flex-wrap">
            <button type="button" onclick="setTimetableViewMode('weekly')"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                !isSemesterMode
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }">
              <i data-lucide="calendar-days" class="w-3.5 h-3.5"></i>
              <span>Xem TKB Tuần</span>
            </button>
            <button type="button" onclick="setTimetableViewMode('semester')"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                isSemesterMode
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }">
              <i data-lucide="table-properties" class="w-3.5 h-3.5"></i>
              <span>Xem TKB Học kỳ</span>
            </button>
          </div>

          ${
            !isSemesterMode
              ? `<div class="flex items-center gap-1.5 w-full md:w-auto justify-end shrink-0">
                  ${
                    !isViewingCurrentWeek
                      ? `<button type="button" onclick="goToCurrentTimetableWeek()"
                          title="Quay về tuần hiện tại"
                          class="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold transition shrink-0 bg-purple-600 hover:bg-purple-700 text-white shadow-xs shadow-purple-600/20 active:scale-[0.98]">
                          <i data-lucide="calendar-check" class="w-3.5 h-3.5"></i>
                          <span>Tuần hiện tại</span>
                        </button>`
                      : ''
                  }
                  <button type="button" onclick="shiftTimetableWeek(-1)" aria-label="Tuần trước" title="Tuần trước"
                    class="w-9 h-9 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white flex items-center justify-center shadow-xs shrink-0 transition">
                    <i data-lucide="chevron-left" class="w-4 h-4"></i>
                  </button>
                  <select aria-label="Chọn tuần học" onchange="selectTimetableWeek(this.value)"
                    class="flex-1 sm:flex-initial min-w-0 sm:min-w-[230px] max-w-full min-h-[36px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30">
                    ${weekOptionsHtml}
                  </select>
                  <button type="button" onclick="shiftTimetableWeek(1)" aria-label="Tuần sau" title="Tuần sau"
                    class="w-9 h-9 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white flex items-center justify-center shadow-xs shrink-0 transition">
                    <i data-lucide="chevron-right" class="w-4 h-4"></i>
                  </button>
                </div>`
              : ''
          }
        </div>

        ${
          !isSemesterMode
            ? `<!-- Mobile-only day filters (hidden on desktop grid >= 768px) -->
              <div class="timetable-mobile-day-filters space-y-1.5 pt-2 border-t border-slate-100">
                <div class="flex items-center gap-1.5 flex-wrap">${quickDayPillsHtml}</div>
                <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">${weekdayPillsHtml}</div>
              </div>`
            : ''
        }
      </div>

      <!-- Main Timetable Content (Weekly Grid or 12-Column Semester Table) -->
      ${mainContentHtml}
    </div>
  `;

  lucide.createIcons();
}

function toggleTimetableSyncDropdown(event) {
  if (event) event.stopPropagation();
  const menu = document.getElementById('timetableSyncDropdownMenu');
  const btn = document.getElementById('timetableSyncDropdownBtn');
  if (!menu) return;
  const willOpen = menu.classList.contains('hidden');
  menu.classList.toggle('hidden', !willOpen);
  if (btn) btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
}

function closeTimetableSyncDropdown() {
  const menu = document.getElementById('timetableSyncDropdownMenu');
  const btn = document.getElementById('timetableSyncDropdownBtn');
  if (menu) menu.classList.add('hidden');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

if (!window.__timetableUiListenersBound) {
  window.__timetableUiListenersBound = true;
  document.addEventListener('click', (e) => {
    const wrap = document.getElementById('timetableSyncDropdownWrap');
    if (wrap && !wrap.contains(e.target)) {
      closeTimetableSyncDropdown();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeTimetableSyncDropdown();
  });
  let lastTimetableWasDesktop = window.innerWidth >= 768;
  window.addEventListener('resize', () => {
    const nowDesktop = window.innerWidth >= 768;
    if (nowDesktop !== lastTimetableWasDesktop) {
      lastTimetableWasDesktop = nowDesktop;
      const tab = document.getElementById('tab-timetable');
      if (tab && !tab.classList.contains('hidden') && typeof renderTimetableTab === 'function') {
        renderTimetableTab();
      }
    }
  });
}

const TIMETABLE_SYNC_META_KEY = 'kano_sv_timetable_sync_v1';
let timetableSyncListenerBound = false;

const SCHOOL_PORTAL_PREF_KEY = 'kano_sv_school_portal_v1';
let schoolPortalSyncMode = 'timetable'; // 'timetable' | 'grades' | 'exams'

const SOUTHERN_VIETNAM_SCHOOLS = [
  {
    province: 'TP. Hồ Chí Minh',
    schools: [
      {
        id: 'hutech',
        name: 'ĐH Công nghệ TP.HCM (HUTECH)',
        shortName: 'HUTECH',
        supported: true,
        urls: {
          timetable: 'https://hocvudientu.hutech.edu.vn/sinh-vien/thoi-khoa-bieu',
          grades: 'https://hocvudientu.hutech.edu.vn/sinh-vien/bang-diem',
          exams: 'https://hocvudientu.hutech.edu.vn/sinh-vien/lich-thi',
          tuition: 'https://hocvudientu.hutech.edu.vn/sinh-vien/hoc-phi',
        },
        note: 'Hỗ trợ đồng bộ trực tiếp Thời khóa biểu, Học phí, Bảng điểm và Lịch thi qua Extension Kano.',
      },
      { id: 'hcmut', name: 'ĐH Bách khoa TP.HCM (HCMUT)', shortName: 'HCMUT', supported: false },
      { id: 'hcmus', name: 'ĐH Khoa học Tự nhiên TP.HCM (HCMUS)', shortName: 'HCMUS', supported: false },
      { id: 'uit', name: 'ĐH Công nghệ Thông tin (UIT)', shortName: 'UIT', supported: false },
      { id: 'ueh', name: 'ĐH Kinh tế TP.HCM (UEH)', shortName: 'UEH', supported: false },
      { id: 'hcmute', name: 'ĐH Sư phạm Kỹ thuật TP.HCM (HCMUTE)', shortName: 'HCMUTE', supported: false },
      { id: 'iuh', name: 'ĐH Công nghiệp TP.HCM (IUH)', shortName: 'IUH', supported: false },
      { id: 'tdtu', name: 'ĐH Tôn Đức Thắng (TDTU)', shortName: 'TDTU', supported: false },
      { id: 'sgu', name: 'ĐH Sài Gòn (SGU)', shortName: 'SGU', supported: false },
      { id: 'ou', name: 'ĐH Mở TP.HCM (OU)', shortName: 'OU', supported: false },
      { id: 'vlu', name: 'ĐH Văn Lang (VLU)', shortName: 'VLU', supported: false },
      { id: 'uef', name: 'ĐH Kinh tế – Tài chính TP.HCM (UEF)', shortName: 'UEF', supported: false },
      { id: 'fpt_hcm', name: 'ĐH FPT TP.HCM', shortName: 'FPT HCM', supported: false },
      { id: 'uth', name: 'ĐH Giao thông Vận tải TP.HCM (UTH)', shortName: 'UTH', supported: false },
      { id: 'nlu', name: 'ĐH Nông Lâm TP.HCM (NLU)', shortName: 'NLU', supported: false },
    ],
  },
  {
    province: 'Bình Dương',
    schools: [
      { id: 'tdmu', name: 'ĐH Thủ Dầu Một (TDMU)', shortName: 'TDMU', supported: false },
      { id: 'vgu', name: 'ĐH Việt Đức (VGU)', shortName: 'VGU', supported: false },
      { id: 'eiu', name: 'ĐH Quốc tế Miền Đông (EIU)', shortName: 'EIU', supported: false },
      { id: 'bdu', name: 'ĐH Bình Dương (BDU)', shortName: 'BDU', supported: false },
    ],
  },
  {
    province: 'Đồng Nai',
    schools: [
      { id: 'lhu', name: 'ĐH Lạc Hồng (LHU)', shortName: 'LHU', supported: false },
      { id: 'dnu', name: 'ĐH Đồng Nai (DNU)', shortName: 'DNU', supported: false },
      { id: 'dntu', name: 'ĐH Công nghệ Đồng Nai (DNTU)', shortName: 'DNTU', supported: false },
    ],
  },
  {
    province: 'Bà Rịa – Vũng Tàu',
    schools: [
      { id: 'bvu', name: 'ĐH Bà Rịa – Vũng Tàu (BVU)', shortName: 'BVU', supported: false },
      { id: 'pvu', name: 'ĐH Dầu khí Việt Nam (PVU)', shortName: 'PVU', supported: false },
    ],
  },
  {
    province: 'Tây Ninh',
    schools: [
      { id: 'cdsp_tn', name: 'CĐ Sư phạm Tây Ninh', shortName: 'CĐSP Tây Ninh', supported: false },
      { id: 'nlu_tn', name: 'Phân hiệu ĐH Nông Lâm tại Tây Ninh', shortName: 'NLU Tây Ninh', supported: false },
    ],
  },
  {
    province: 'Bình Phước',
    schools: [
      { id: 'cdbp', name: 'CĐ Bình Phước', shortName: 'CĐ Bình Phước', supported: false },
      { id: 'cdcs', name: 'CĐ Công nghiệp Cao su', shortName: 'CĐ CN Cao su', supported: false },
    ],
  },
  {
    province: 'Long An',
    schools: [
      { id: 'dla', name: 'ĐH Kinh tế Công nghiệp Long An (DLA)', shortName: 'DLA', supported: false },
      { id: 'ttu', name: 'ĐH Tân Tạo (TTU)', shortName: 'TTU', supported: false },
    ],
  },
  {
    province: 'Tiền Giang',
    schools: [
      { id: 'tgu', name: 'ĐH Tiền Giang (TGU)', shortName: 'TGU', supported: false },
    ],
  },
  {
    province: 'Bến Tre',
    schools: [
      { id: 'cdbt', name: 'CĐ Bến Tre', shortName: 'CĐ Bến Tre', supported: false },
      { id: 'cddk', name: 'CĐ Đồng Khởi', shortName: 'CĐ Đồng Khởi', supported: false },
    ],
  },
  {
    province: 'Vĩnh Long',
    schools: [
      { id: 'vlute', name: 'ĐH Sư phạm Kỹ thuật Vĩnh Long (VLUTE)', shortName: 'VLUTE', supported: false },
      { id: 'mtu', name: 'ĐH Xây dựng Miền Tây (MTU)', shortName: 'MTU', supported: false },
      { id: 'mku', name: 'ĐH Cửu Long (MKU)', shortName: 'MKU', supported: false },
    ],
  },
  {
    province: 'Trà Vinh',
    schools: [
      { id: 'tvu', name: 'ĐH Trà Vinh (TVU)', shortName: 'TVU', supported: false },
    ],
  },
  {
    province: 'Đồng Tháp',
    schools: [
      { id: 'dthu', name: 'ĐH Đồng Tháp (DThU)', shortName: 'DThU', supported: false },
    ],
  },
  {
    province: 'An Giang',
    schools: [
      { id: 'agu', name: 'ĐH An Giang (AGU – ĐHQG TP.HCM)', shortName: 'AGU', supported: false },
    ],
  },
  {
    province: 'Kiên Giang',
    schools: [
      { id: 'kgu', name: 'ĐH Kiên Giang (KGU)', shortName: 'KGU', supported: false },
    ],
  },
  {
    province: 'TP. Cần Thơ',
    schools: [
      { id: 'ctu', name: 'ĐH Cần Thơ (CTU)', shortName: 'CTU', supported: false },
      { id: 'ctump', name: 'ĐH Y Dược Cần Thơ (CTUMP)', shortName: 'CTUMP', supported: false },
      { id: 'ctut', name: 'ĐH Kỹ thuật – Công nghệ Cần Thơ (CTUT)', shortName: 'CTUT', supported: false },
      { id: 'dnc', name: 'ĐH Nam Cần Thơ (DNC)', shortName: 'DNC', supported: false },
      { id: 'tdu', name: 'ĐH Tây Đô (TDU)', shortName: 'TDU', supported: false },
      { id: 'fpt_ct', name: 'ĐH FPT Cần Thơ', shortName: 'FPT Cần Thơ', supported: false },
    ],
  },
  {
    province: 'Hậu Giang',
    schools: [
      { id: 'cdhg', name: 'CĐ Cộng đồng Hậu Giang', shortName: 'CĐ Hậu Giang', supported: false },
      { id: 'ctu_hg', name: 'Khu Hòa An – ĐH Cần Thơ', shortName: 'CTU Hòa An', supported: false },
    ],
  },
  {
    province: 'Sóc Trăng',
    schools: [
      { id: 'cdst', name: 'CĐ Cộng đồng Sóc Trăng', shortName: 'CĐ Sóc Trăng', supported: false },
    ],
  },
  {
    province: 'Bạc Liêu',
    schools: [
      { id: 'blu', name: 'ĐH Bạc Liêu (BLU)', shortName: 'BLU', supported: false },
    ],
  },
  {
    province: 'Cà Mau',
    schools: [
      { id: 'bdu_cm', name: 'Phân hiệu ĐH Bình Dương tại Cà Mau', shortName: 'BDU Cà Mau', supported: false },
      { id: 'cdcm', name: 'CĐ Cộng đồng Cà Mau', shortName: 'CĐ Cà Mau', supported: false },
    ],
  },
];

function getSchoolPortalPref() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SCHOOL_PORTAL_PREF_KEY) || '{}');
    const prov = SOUTHERN_VIETNAM_SCHOOLS.find((p) => p.province === parsed.province) || SOUTHERN_VIETNAM_SCHOOLS[0];
    const sch = prov.schools.find((s) => s.id === parsed.schoolId) || prov.schools[0];
    return { province: prov.province, schoolId: sch.id };
  } catch (e) {
    return { province: SOUTHERN_VIETNAM_SCHOOLS[0].province, schoolId: SOUTHERN_VIETNAM_SCHOOLS[0].schools[0].id };
  }
}

function saveSchoolPortalPref(province, schoolId) {
  try {
    localStorage.setItem(SCHOOL_PORTAL_PREF_KEY, JSON.stringify({ province, schoolId }));
  } catch (e) {}
}

function getSchoolPortalModeMeta(mode) {
  if (mode === 'tuition') return { label: 'Học phí', btnHint: '💰 Đồng bộ Học phí → Kano' };
  if (mode === 'grades') return { label: 'Bảng điểm', btnHint: '📊 Đồng bộ Bảng điểm → Kano' };
  if (mode === 'exams') return { label: 'Lịch thi', btnHint: '📝 Đồng bộ Lịch thi → Kano' };
  return { label: 'Thời khóa biểu', btnHint: 'Đồng bộ TKB → Kano' };
}

function renderSchoolPortalSyncModal() {
  const pref = getSchoolPortalPref();
  const provSel = document.getElementById('schoolPortalProvinceSelect');
  const schSel = document.getElementById('schoolPortalSchoolSelect');
  const statusBox = document.getElementById('schoolPortalStatusBox');
  const supList = document.getElementById('schoolPortalSupportedList');
  const unsupList = document.getElementById('schoolPortalUnsupportedList');
  const unsupTitle = document.getElementById('schoolPortalUnsupportedTitle');
  const subEl = document.getElementById('schoolPortalModalSub');
  if (!provSel || !schSel || !statusBox) return;

  const modeMeta = getSchoolPortalModeMeta(schoolPortalSyncMode);
  if (subEl) subEl.textContent = `Đồng bộ ${modeMeta.label} · Khu vực Miền Nam (${SOUTHERN_VIETNAM_SCHOOLS.length} tỉnh/thành)`;

  provSel.innerHTML = SOUTHERN_VIETNAM_SCHOOLS
    .map((p) => `<option value="${escapeHtml(p.province)}">${escapeHtml(p.province)} (${p.schools.length})</option>`)
    .join('');
  provSel.value = pref.province;

  const currentProv = SOUTHERN_VIETNAM_SCHOOLS.find((p) => p.province === pref.province) || SOUTHERN_VIETNAM_SCHOOLS[0];
  schSel.innerHTML = currentProv.schools
    .map(
      (s) =>
        `<option value="${escapeHtml(s.id)}">${s.supported ? '✅ ' : '⏳ '}${escapeHtml(s.name)}</option>`
    )
    .join('');
  schSel.value = pref.schoolId;

  const school = currentProv.schools.find((s) => s.id === pref.schoolId) || currentProv.schools[0];

  if (school.supported) {
    statusBox.innerHTML = `
      <div class="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 space-y-3">
        <div>
          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold mb-1">
            ✓ Đã hỗ trợ thực hiện
          </span>
          <h4 class="text-sm font-extrabold text-slate-900">${escapeHtml(school.name)}</h4>
          <p class="text-[11px] text-slate-600 mt-0.5 leading-relaxed">${escapeHtml(school.note || '')}</p>
        </div>
        <button type="button" onclick="launchSelectedSchoolPortal()"
          class="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition">
          <i data-lucide="external-link" class="w-4 h-4"></i>
          <span>Mở trang ${escapeHtml(modeMeta.label)} ${escapeHtml(school.shortName)}</span>
        </button>
      </div>
    `;
  } else {
    statusBox.innerHTML = `
      <div class="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-3">
        <div>
          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-extrabold mb-1">
            ⏳ Chưa hỗ trợ đồng bộ tự động
          </span>
          <h4 class="text-sm font-extrabold text-slate-900">${escapeHtml(school.name)}</h4>
          <p class="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
            Cổng sinh viên của trường tại <strong>${escapeHtml(currentProv.province)}</strong> hiện chưa được tích hợp đồng bộ tự động. Bạn vẫn có thể thêm ${escapeHtml(modeMeta.label.toLowerCase())} thủ công hoặc gửi đề xuất để Kano ưu tiên hỗ trợ trường bạn.
          </p>
        </div>
        <button type="button" onclick="requestSchoolPortalSupport('${escapeHtml(currentProv.province)}', '${escapeHtml(school.name)}')"
          class="w-full min-h-[40px] px-4 py-2 rounded-xl bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold flex items-center justify-center gap-1.5 transition">
          <i data-lucide="message-square-plus" class="w-4 h-4"></i>
          <span>Đề xuất hỗ trợ đồng bộ cho trường này</span>
        </button>
      </div>
    `;
  }

  if (supList) {
    const allSupported = [];
    SOUTHERN_VIETNAM_SCHOOLS.forEach((p) => {
      p.schools.forEach((s) => {
        if (s.supported) allSupported.push({ province: p.province, school: s });
      });
    });
    supList.innerHTML = allSupported
      .map(
        ({ province, school: s }) => `
        <button type="button" onclick="selectSchoolPortalQuick('${escapeHtml(province)}', '${escapeHtml(s.id)}')"
          class="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
            s.id === school.id
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white hover:bg-emerald-100 text-emerald-800 border-emerald-200'
          }">
          ✓ ${escapeHtml(s.shortName)} · ${escapeHtml(province)}
        </button>`
      )
      .join('');
  }

  if (unsupList) {
    const unsupInProv = currentProv.schools.filter((s) => !s.supported);
    if (unsupTitle) {
      unsupTitle.textContent = `Chưa hỗ trợ tại ${currentProv.province} (${unsupInProv.length})`;
    }
    unsupList.innerHTML =
      unsupInProv.length === 0
        ? `<span class="text-[11px] text-slate-400">Không có trường chờ hỗ trợ trong tỉnh này.</span>`
        : unsupInProv
            .map(
              (s) => `
              <button type="button" onclick="selectSchoolPortalQuick('${escapeHtml(currentProv.province)}', '${escapeHtml(s.id)}')"
                class="px-2 py-1 rounded-lg text-[10.5px] font-semibold border transition ${
                  s.id === school.id
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                }">
                ${escapeHtml(s.shortName)}
              </button>`
            )
            .join('');
  }

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function openSchoolPortalSyncModal(mode = 'timetable') {
  schoolPortalSyncMode = mode === 'grades' || mode === 'exams' ? mode : 'timetable';
  const modal = document.getElementById('schoolPortalSyncModal');
  if (!modal) return;
  renderSchoolPortalSyncModal();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
}

function closeSchoolPortalSyncModal() {
  const modal = document.getElementById('schoolPortalSyncModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function onSchoolPortalProvinceChange(province) {
  const prov = SOUTHERN_VIETNAM_SCHOOLS.find((p) => p.province === province) || SOUTHERN_VIETNAM_SCHOOLS[0];
  saveSchoolPortalPref(prov.province, prov.schools[0].id);
  renderSchoolPortalSyncModal();
}

function onSchoolPortalSchoolChange(schoolId) {
  const pref = getSchoolPortalPref();
  saveSchoolPortalPref(pref.province, schoolId);
  renderSchoolPortalSyncModal();
}

function selectSchoolPortalQuick(province, schoolId) {
  saveSchoolPortalPref(province, schoolId);
  renderSchoolPortalSyncModal();
}

function launchSelectedSchoolPortal() {
  const pref = getSchoolPortalPref();
  const prov = SOUTHERN_VIETNAM_SCHOOLS.find((p) => p.province === pref.province) || SOUTHERN_VIETNAM_SCHOOLS[0];
  const school = prov.schools.find((s) => s.id === pref.schoolId) || prov.schools[0];
  if (!school || !school.supported || !school.urls) return;
  const url = school.urls[schoolPortalSyncMode] || school.urls.timetable;
  const modeMeta = getSchoolPortalModeMeta(schoolPortalSyncMode);
  window.open(url, '_blank', 'noopener');
  closeSchoolPortalSyncModal();
  if (typeof showToast === 'function') {
    showToast(`Mở trang ${modeMeta.label} ${school.shortName} — bấm nút "${modeMeta.btnHint}" ở góc phải.`);
  }
}

function requestSchoolPortalSupport(province, schoolName) {
  closeSchoolPortalSyncModal();
  if (typeof switchTab === 'function') switchTab('feedback');
  setTimeout(() => {
    const msgEl = document.getElementById('feedbackMessageInput');
    if (msgEl) {
      msgEl.value = `Đề xuất hỗ trợ đồng bộ tại web trường: ${schoolName} (${province}).`;
      msgEl.focus();
    }
  }, 120);
  if (typeof showToast === 'function') {
    showToast('Đã điền sẵn đề xuất trường của bạn ở mục Phản hồi — bấm Gửi để tụi mình ưu tiên hỗ trợ!');
  }
}

function openHutechTimetablePortal() {
  openSchoolPortalSyncModal('timetable');
}

function decodeTimetableBase64Url(b64url) {
  const b64 = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json);
}

function normalizeHutechClassList(rawItems, baseId) {
  const normalized = [];
  (rawItems || []).forEach((raw, idx) => {
    const subject = String(raw.subject || '').trim();
    const day = parseInt(raw.day, 10);
    const startPeriod = Math.max(1, Math.min(15, parseInt(raw.startPeriod, 10) || 2));
    const endPeriod = Math.max(startPeriod, Math.min(15, parseInt(raw.endPeriod, 10) || startPeriod));
    if (!subject || !(day >= 2 && day <= 8)) return;

    const spMeta = getPeriodMeta(startPeriod) || TIMETABLE_PERIODS[1];
    const epMeta = getPeriodMeta(endPeriod) || spMeta;

    normalized.push({
      id: `tt_hutech_${baseId}_${idx}`,
      day,
      startPeriod,
      endPeriod,
      start: spMeta.start,
      end: epMeta.end,
      subject,
      room: String(raw.room || '').trim(),
      note: String(raw.note || '').trim(),
    });
  });
  return normalized;
}

function importTimetableFromHutechPayload(payload) {
  if (!payload) return false;
  const baseId = Date.now();
  const currentMon = getMondayIso(new Date());

  // Combined bundle payload (e.g. from PC -> Mobile QR / Share Link: contains BOTH weeks & semesterRows)
  if (
    payload.mode === 'bundle' ||
    (payload.weeks && typeof payload.weeks === 'object' && Array.isArray(payload.semesterRows) && payload.semesterRows.length > 0)
  ) {
    const importedWeekKeys = [];
    let totalClasses = 0;
    if (payload.weeks && typeof payload.weeks === 'object' && !Array.isArray(payload.weeks)) {
      Object.entries(payload.weeks).forEach(([wkRaw, rawList], wIdx) => {
        if (!Array.isArray(rawList) || rawList.length === 0) return;
        const monIso = getMondayIso(wkRaw);
        const list = normalizeHutechClassList(rawList, `${baseId}_b${wIdx}`);
        if (monIso && list.length > 0) {
          timetableWeeks[monIso] = list;
          importedWeekKeys.push(monIso);
          totalClasses += list.length;
        }
      });
    }

    let semCount = 0;
    if (Array.isArray(payload.semesterRows) && payload.semesterRows.length > 0) {
      const normalizedRows = payload.semesterRows.map(normalizeSemesterRow).filter((r) => r.code || r.name);
      if (normalizedRows.length > 0) {
        timetableSemesterState = {
          semesterLabel: String(payload.semesterLabel || 'Học kỳ hiện tại').trim() || 'Học kỳ hiện tại',
          rows: normalizedRows,
        };
        saveTimetableSemester();
        semCount = normalizedRows.length;
      }
    }

    if (importedWeekKeys.length === 0 && semCount === 0) return false;

    if (importedWeekKeys.length > 0) {
      importedWeekKeys.sort();
      selectedTimetableWeekStart = importedWeekKeys.includes(currentMon) ? currentMon : importedWeekKeys[0];
      timetableState = getActiveWeekTimetable();
      if (selectedTimetableWeekStart !== currentMon && (selectedTimetableDay === -1 || selectedTimetableDay === -2)) {
        selectedTimetableDay = 0;
      }
      saveTimetable();
    } else if (semCount > 0) {
      timetableViewMode = 'semester';
    }

    const summaryParts = [];
    if (importedWeekKeys.length > 0) summaryParts.push(`${importedWeekKeys.length} tuần (${totalClasses} ca)`);
    if (semCount > 0) summaryParts.push(`${semCount} dòng học kỳ`);
    const summaryText = summaryParts.join(' + ');

    try {
      localStorage.setItem(
        TIMETABLE_SYNC_META_KEY,
        JSON.stringify({
          source: payload.source || 'qr-sync',
          syncedAt: payload.syncedAt || new Date().toISOString(),
          weekLabel: summaryText,
          count: totalClasses + semCount,
        })
      );
    } catch (e) {}

    if (typeof switchTab === 'function') switchTab('timetable');
    else renderTimetableView();
    if (typeof triggerHaptic === 'function') triggerHaptic(15);
    if (typeof showToast === 'function') {
      showToast(`Đã nhận TKB: ${summaryText}!`);
    }
    return true;
  }

  // Semester 12-column table payload (from HUTECH "XEM TKB HỌC KỲ")
  if (payload.mode === 'semester' && Array.isArray(payload.semesterRows) && payload.semesterRows.length > 0) {
    const normalizedRows = payload.semesterRows.map(normalizeSemesterRow).filter((r) => r.code || r.name);
    if (normalizedRows.length === 0) return false;

    timetableSemesterState = {
      semesterLabel: String(payload.semesterLabel || 'Học kỳ hiện tại').trim() || 'Học kỳ hiện tại',
      rows: normalizedRows,
    };
    saveTimetableSemester();

    try {
      localStorage.setItem(
        TIMETABLE_SYNC_META_KEY,
        JSON.stringify({
          source: payload.source || 'hutech-semester',
          syncedAt: payload.syncedAt || new Date().toISOString(),
          weekLabel: `${timetableSemesterState.semesterLabel} (${normalizedRows.length} lịch)`,
          count: normalizedRows.length,
        })
      );
    } catch (e) {}

    timetableViewMode = 'semester';
    if (typeof switchTab === 'function') switchTab('timetable');
    else renderTimetableView();
    if (typeof triggerHaptic === 'function') triggerHaptic(15);
    if (typeof showToast === 'function') {
      showToast(`Đã đồng bộ ${normalizedRows.length} dòng TKB Học kỳ từ HUTECH!`);
    }
    return true;
  }

  // Multi-week batch payload (from HUTECH API capture or auto-scan)
  if (payload.weeks && typeof payload.weeks === 'object' && !Array.isArray(payload.weeks)) {
    const importedWeekKeys = [];
    let totalClasses = 0;

    Object.entries(payload.weeks).forEach(([wkRaw, rawList], wIdx) => {
      if (!Array.isArray(rawList) || rawList.length === 0) return;
      const monIso = getMondayIso(wkRaw);
      const list = normalizeHutechClassList(rawList, `${baseId}_w${wIdx}`);
      if (monIso && list.length > 0) {
        timetableWeeks[monIso] = list;
        importedWeekKeys.push(monIso);
        totalClasses += list.length;
      }
    });

    if (importedWeekKeys.length === 0) return false;

    importedWeekKeys.sort();
    selectedTimetableWeekStart = importedWeekKeys.includes(currentMon) ? currentMon : importedWeekKeys[0];
    timetableState = getActiveWeekTimetable();
    if (selectedTimetableWeekStart !== currentMon && (selectedTimetableDay === -1 || selectedTimetableDay === -2)) {
      selectedTimetableDay = 0;
    }
    saveTimetable();

    try {
      localStorage.setItem(
        TIMETABLE_SYNC_META_KEY,
        JSON.stringify({
          source: payload.source || 'hutech-api',
          syncedAt: payload.syncedAt || new Date().toISOString(),
          weekLabel: `${importedWeekKeys.length} tuần (${totalClasses} ca)`,
          count: totalClasses,
        })
      );
    } catch (e) {}

    if (typeof switchTab === 'function') switchTab('timetable');
    else renderTimetableView();
    if (typeof triggerHaptic === 'function') triggerHaptic(15);
    if (typeof showToast === 'function') {
      showToast(`Đã đồng bộ ${importedWeekKeys.length} tuần (${totalClasses} ca học) từ HUTECH!`);
    }
    return true;
  }

  // Single-week payload
  if (!Array.isArray(payload.items) || payload.items.length === 0) return false;
  const normalized = normalizeHutechClassList(payload.items, baseId);
  if (normalized.length === 0) return false;

  const targetWeekStart = payload.weekStart ? getMondayIso(payload.weekStart) : currentMon;
  selectedTimetableWeekStart = targetWeekStart;
  setActiveWeekTimetable(normalized);
  if (targetWeekStart !== currentMon && (selectedTimetableDay === -1 || selectedTimetableDay === -2)) {
    selectedTimetableDay = 0;
  }
  saveTimetable();

  try {
    localStorage.setItem(
      TIMETABLE_SYNC_META_KEY,
      JSON.stringify({
        source: payload.source || 'hutech-extension',
        syncedAt: payload.syncedAt || new Date().toISOString(),
        weekLabel: payload.weekLabel || '',
        weekStart: payload.weekStart || '',
        count: normalized.length,
      })
    );
  } catch (e) {}

  if (typeof switchTab === 'function') {
    switchTab('timetable');
  } else {
    renderTimetableView();
  }
  if (typeof triggerHaptic === 'function') triggerHaptic(15);
  if (typeof showToast === 'function') {
    const wk = payload.weekLabel ? ` (${payload.weekLabel})` : '';
    showToast(`Đã đồng bộ ${normalized.length} ca học từ HUTECH${wk}!`);
  }
  return true;
}

const KANO_PUBLIC_SHARE_URL = 'https://vuonghoawork.github.io/kano-sinh-vien/';
let lastGeneratedTimetableShareUrl = '';
let currentTimetableQrScope = 'bundle';

function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url) {
  const b64 = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

async function compressPayloadToHashToken(obj) {
  const rawBytes = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'function') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      writer.write(rawBytes);
      writer.close();
      const compressedBuf = await new Response(cs.readable).arrayBuffer();
      const compressedBytes = new Uint8Array(compressedBuf);
      if (compressedBytes.length < rawBytes.length) {
        return { token: 'z.' + bytesToBase64Url(compressedBytes), compressed: true };
      }
    } catch (e) {}
  }
  return { token: bytesToBase64Url(rawBytes), compressed: false };
}

async function decodeTimetableHashToken(encoded) {
  const str = String(encoded || '').trim();
  if (str.startsWith('z.') && typeof DecompressionStream === 'function') {
    const compressedBytes = base64UrlToBytes(str.slice(2));
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    const decompressedBuf = await new Response(ds.readable).arrayBuffer();
    const json = new TextDecoder().decode(decompressedBuf);
    return expandCompactTimetablePayload(JSON.parse(json));
  }
  return expandCompactTimetablePayload(decodeTimetableBase64Url(str));
}

function packTimetableCompactPayload(scope = 'bundle') {
  const packed = { v: 2 };
  if (scope === 'bundle' || scope === 'current_week') {
    const wkObj = {};
    if (scope === 'current_week') {
      const wk = selectedTimetableWeekStart || getMondayIso(new Date());
      const arr = getActiveWeekTimetable();
      if (arr.length > 0) {
        wkObj[wk] = arr.map((c) => [
          Number(c.day) || 2,
          Number(c.startPeriod) || 2,
          Number(c.endPeriod) || Number(c.startPeriod) || 2,
          String(c.subject || '').trim(),
          String(c.room || '').trim(),
          String(c.note || '').trim(),
        ]);
      }
    } else {
      Object.entries(timetableWeeks || {}).forEach(([wk, arr]) => {
        if (!Array.isArray(arr) || arr.length === 0) return;
        wkObj[wk] = arr.map((c) => [
          Number(c.day) || 2,
          Number(c.startPeriod) || 2,
          Number(c.endPeriod) || Number(c.startPeriod) || 2,
          String(c.subject || '').trim(),
          String(c.room || '').trim(),
          String(c.note || '').trim(),
        ]);
      });
    }
    if (Object.keys(wkObj).length > 0) packed.w = wkObj;
  }

  if (scope === 'bundle' || scope === 'semester') {
    const semRows = Array.isArray(timetableSemesterState.rows) ? timetableSemesterState.rows : [];
    if (semRows.length > 0) {
      packed.sl = timetableSemesterState.semesterLabel || 'Học kỳ hiện tại';
      packed.s = semRows.map((r) => [
        r.code || '',
        r.name || '',
        r.group || '',
        r.labGroup || '',
        r.credits || '',
        r.status || '',
        r.day || '',
        r.startPeriod || '',
        r.periodCount || '',
        r.room || '',
        r.dateRange || '',
        r.note || '',
      ]);
    }
  }
  return packed;
}

function expandCompactTimetablePayload(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== 2) return raw;
  const weeks = {};
  if (raw.w && typeof raw.w === 'object') {
    Object.entries(raw.w).forEach(([wk, tuples]) => {
      if (!Array.isArray(tuples)) return;
      weeks[wk] = tuples.map((t) => ({
        day: t[0],
        startPeriod: t[1],
        endPeriod: t[2],
        subject: t[3] || '',
        room: t[4] || '',
        note: t[5] || '',
      }));
    });
  }
  const semesterRows = Array.isArray(raw.s)
    ? raw.s.map((t) => ({
        code: t[0] || '',
        name: t[1] || '',
        group: t[2] || '',
        labGroup: t[3] || '',
        credits: t[4] || '',
        status: t[5] || 'Đã khóa',
        day: t[6] || '',
        startPeriod: t[7] || '',
        periodCount: t[8] || '',
        room: t[9] || '',
        dateRange: t[10] || '',
        note: t[11] || '',
      }))
    : [];

  return {
    mode: 'bundle',
    source: 'qr-sync',
    syncedAt: new Date().toISOString(),
    weeks: Object.keys(weeks).length > 0 ? weeks : null,
    semesterLabel: raw.sl || 'Học kỳ hiện tại',
    semesterRows,
  };
}

function getMobileShareBaseUrl() {
  try {
    const loc = window.location;
    if (
      loc &&
      loc.protocol === 'https:' &&
      loc.hostname &&
      loc.hostname !== 'localhost' &&
      loc.hostname !== '127.0.0.1'
    ) {
      return `${loc.origin}${loc.pathname}`;
    }
  } catch (e) {}
  return KANO_PUBLIC_SHARE_URL;
}

const TIMETABLE_QR_TAB_KEY = 'kano_sv_qr_tab_v1';
let currentTimetableQrTab = ''; // 'receive' | 'send'
let ttQrCameraStream = null;
let ttQrScanTimer = null;
let ttQrScanningActive = false;

function getSavedTimetableQrTab() {
  try {
    const saved = localStorage.getItem(TIMETABLE_QR_TAB_KEY);
    if (saved === 'send' || saved === 'receive') return saved;
  } catch (e) {}
  return 'receive';
}

function stopTimetableQrScanner() {
  ttQrScanningActive = false;
  if (ttQrScanTimer) {
    clearTimeout(ttQrScanTimer);
    ttQrScanTimer = null;
  }
  if (ttQrCameraStream) {
    try {
      ttQrCameraStream.getTracks().forEach((t) => t.stop());
    } catch (e) {}
    ttQrCameraStream = null;
  }
  const video = document.getElementById('ttQrVideo');
  if (video) {
    try {
      video.pause();
      video.srcObject = null;
    } catch (e) {}
  }
}

function openTimetableQrSyncModal(defaultTab = '') {
  const modal = document.getElementById('timetableQrSyncModal');
  if (!modal) return;
  stopTimetableQrScanner();
  currentTimetableQrTab = defaultTab || currentTimetableQrTab || getSavedTimetableQrTab();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  renderTimetableQrSyncBody(currentTimetableQrScope);
  lucide.createIcons();
}

function closeTimetableQrSyncModal() {
  stopTimetableQrScanner();
  const modal = document.getElementById('timetableQrSyncModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function setTimetableQrTab(tab) {
  stopTimetableQrScanner();
  currentTimetableQrTab = tab === 'send' ? 'send' : 'receive';
  try {
    localStorage.setItem(TIMETABLE_QR_TAB_KEY, currentTimetableQrTab);
  } catch (e) {}
  renderTimetableQrSyncBody(currentTimetableQrScope);
}

function extractTimetableTokenFromText(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return '';
  const hashIdx = txt.indexOf('#import-tkb=');
  if (hashIdx >= 0) {
    return txt
      .slice(hashIdx + '#import-tkb='.length)
      .trim()
      .split(/[\s"'<>]/)[0];
  }
  const paramIdx = txt.indexOf('import-tkb=');
  if (paramIdx >= 0) {
    return txt
      .slice(paramIdx + 'import-tkb='.length)
      .trim()
      .split(/[\s"'<>]/)[0];
  }
  return txt.split(/\s+/)[0];
}

function setQrReceiveStatus(msg, tone = 'info') {
  const el = document.getElementById('ttQrReceiveStatus');
  if (!el) return;
  const cls =
    tone === 'error'
      ? 'bg-rose-50 border-rose-200 text-rose-700'
      : tone === 'success'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
      : 'bg-blue-50 border-blue-200 text-blue-700';
  el.className = `p-2.5 rounded-xl border text-[11px] font-semibold text-center ${cls}`;
  el.textContent = msg;
  el.classList.remove('hidden');
}

function renderScannedQrContentBox(rawText, statusHtml = '', isSuccess = false) {
  const inp = document.getElementById('ttReceiveLinkInput');
  if (inp) inp.value = String(rawText || '');

  const box = document.getElementById('ttQrScannedResultBox');
  if (!box) return;
  box.className = `p-3 rounded-xl border space-y-2 ${
    isSuccess ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'
  }`;
  box.innerHTML = `
    <div class="flex items-center justify-between gap-2">
      <span class="text-[11px] font-extrabold ${isSuccess ? 'text-emerald-800' : 'text-amber-800'}">
        ${isSuccess ? '✓ Nội dung QR đã quét & nạp thành công' : 'Nội dung QR vừa quét được'}
      </span>
      ${
        isSuccess
          ? `<button type="button" onclick="closeTimetableQrSyncModal()"
              class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition">
              Xem TKB →
            </button>`
          : ''
      }
    </div>
    ${statusHtml ? `<div class="text-[11px] font-semibold ${isSuccess ? 'text-emerald-700' : 'text-amber-800'}">${statusHtml}</div>` : ''}
    <div class="p-2 rounded-lg bg-white/90 border border-slate-200/80 text-[11px] font-mono text-slate-700 break-all max-h-24 overflow-y-auto select-all">${escapeHtml(
      String(rawText || '')
    )}</div>
  `;
  box.classList.remove('hidden');
}

function summarizeTimetablePayloadForPreview(payload) {
  if (!payload || typeof payload !== 'object') return '';
  const parts = [];
  if (payload.weeks && typeof payload.weeks === 'object') {
    const wks = Object.values(payload.weeks).filter((a) => Array.isArray(a) && a.length > 0);
    const totalCa = wks.reduce((s, a) => s + a.length, 0);
    if (wks.length > 0) parts.push(`${wks.length} tuần (${totalCa} ca học)`);
  }
  if (Array.isArray(payload.semesterRows) && payload.semesterRows.length > 0) {
    parts.push(`${payload.semesterRows.length} dòng TKB Học kỳ`);
  }
  if (parts.length === 0 && Array.isArray(payload.items) && payload.items.length > 0) {
    parts.push(`${payload.items.length} ca học`);
  }
  return parts.join(' + ');
}

async function importTimetableFromRawText(rawText, options = {}) {
  const keepModalOpen = Boolean(options.keepModalOpen);
  const cleanedRaw = String(rawText || '').trim();
  const inp = document.getElementById('ttReceiveLinkInput');
  if (inp && cleanedRaw) inp.value = cleanedRaw;

  const token = extractTimetableTokenFromText(cleanedRaw);
  if (!token) {
    setQrReceiveStatus('Vui lòng dán link hoặc mã đồng bộ TKB hợp lệ.', 'error');
    if (cleanedRaw) renderScannedQrContentBox(cleanedRaw, 'Không tìm thấy mã đồng bộ TKB trong nội dung này.', false);
    return false;
  }
  try {
    const payload = await decodeTimetableHashToken(token);
    const ok = importTimetableFromHutechPayload(payload);
    if (ok) {
      stopTimetableQrScanner();
      const wrap = document.getElementById('ttQrCameraWrap');
      const startBtn = document.getElementById('ttStartCamBtn');
      const stopBtn = document.getElementById('ttStopCamBtn');
      if (wrap) wrap.classList.add('hidden');
      if (startBtn) startBtn.classList.remove('hidden');
      if (stopBtn) stopBtn.classList.add('hidden');

      const summary = summarizeTimetablePayloadForPreview(payload);
      if (keepModalOpen) {
        setQrReceiveStatus(`Đã nạp thành công: ${summary || 'Thời khóa biểu'}!`, 'success');
        renderScannedQrContentBox(cleanedRaw, summary ? `Dữ liệu đã nạp: ${escapeHtml(summary)}` : '', true);
      } else {
        closeTimetableQrSyncModal();
      }
      return true;
    }
    setQrReceiveStatus('Mã không chứa dữ liệu thời khóa biểu hợp lệ.', 'error');
    renderScannedQrContentBox(cleanedRaw, 'Nội dung không chứa lịch học hợp lệ.', false);
    return false;
  } catch (err) {
    setQrReceiveStatus('Không giải mã được link/QR này — hãy kiểm tra xem mã có đúng của Kano không.', 'error');
    renderScannedQrContentBox(cleanedRaw, 'Đây không phải mã đồng bộ TKB Kano (hoặc link bị thiếu ký tự).', false);
    return false;
  }
}

async function handleTimetableManualLinkImport(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  const inp = document.getElementById('ttReceiveLinkInput');
  if (!inp) return;
  await importTimetableFromRawText(inp.value);
}

async function pasteTimetableLinkFromClipboard() {
  const inp = document.getElementById('ttReceiveLinkInput');
  if (!inp) return;
  try {
    const txt = await navigator.clipboard.readText();
    if (txt) {
      inp.value = txt.trim();
      setQrReceiveStatus('Đã dán từ bộ nhớ tạm — bấm "Nạp TKB ngay" để nhập!', 'info');
    } else {
      setQrReceiveStatus('Bộ nhớ tạm đang trống.', 'error');
    }
  } catch (err) {
    inp.focus();
    setQrReceiveStatus('Hãy nhấn giữ vào ô nhập liệu bên trên và chọn "Dán (Paste)".', 'info');
  }
}

async function startTimetableQrScanner() {
  stopTimetableQrScanner();
  const wrap = document.getElementById('ttQrCameraWrap');
  const video = document.getElementById('ttQrVideo');
  const startBtn = document.getElementById('ttStartCamBtn');
  const stopBtn = document.getElementById('ttStopCamBtn');
  if (!wrap || !video) return;

  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    setQrReceiveStatus(
      'Trình duyệt không hỗ trợ bật Camera ở địa chỉ này (cần mở qua HTTPS). Bạn hãy chọn ảnh QR hoặc dán link bên dưới.',
      'error'
    );
    return;
  }

  setQrReceiveStatus('Đang mở Camera... Hãy cho phép quyền truy cập Camera nếu được hỏi.', 'info');

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    ttQrCameraStream = stream;
    video.srcObject = stream;
    video.setAttribute('playsinline', 'true');
    video.muted = true;
    await video.play();

    wrap.classList.remove('hidden');
    if (startBtn) startBtn.classList.add('hidden');
    if (stopBtn) stopBtn.classList.remove('hidden');
    setQrReceiveStatus('Đưa Mã QR từ màn hình máy tính vào giữa khung hình...', 'info');

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let detector = null;
    if (typeof window.BarcodeDetector === 'function') {
      try {
        detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      } catch (e) {
        detector = null;
      }
    }

    ttQrScanningActive = true;
    const scanTick = async () => {
      if (!ttQrScanningActive || !video || video.readyState < 2) {
        if (ttQrScanningActive) ttQrScanTimer = setTimeout(scanTick, 160);
        return;
      }

      let foundText = '';
      try {
        if (detector) {
          const codes = await detector.detect(video);
          if (codes && codes.length > 0 && codes[0].rawValue) {
            foundText = codes[0].rawValue;
          }
        }
        if (!foundText && typeof window.jsQR === 'function') {
          const vw = video.videoWidth || 640;
          const vh = video.videoHeight || 480;
          const scale = Math.min(1, 720 / Math.max(vw, vh));
          canvas.width = Math.max(1, Math.round(vw * scale));
          canvas.height = Math.max(1, Math.round(vh * scale));
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const res = window.jsQR(imgData.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
          if (res && res.data) foundText = res.data;
        }
      } catch (err) {}

      if (foundText) {
        stopTimetableQrScanner();
        if (wrap) wrap.classList.add('hidden');
        if (startBtn) startBtn.classList.remove('hidden');
        if (stopBtn) stopBtn.classList.add('hidden');

        if (foundText.includes('import-tkb=') || foundText.startsWith('z.')) {
          setQrReceiveStatus('Đã nhận diện Mã QR! Đang giải nén và nạp TKB...', 'success');
          await importTimetableFromRawText(foundText, { keepModalOpen: true });
        } else {
          setQrReceiveStatus('Đã quét thấy Mã QR (nhưng không phải mã TKB Kano).', 'error');
          renderScannedQrContentBox(foundText, 'Mã QR này không phải link đồng bộ TKB Kano.', false);
        }
        return;
      }

      if (ttQrScanningActive) {
        ttQrScanTimer = setTimeout(scanTick, 180);
      }
    };

    ttQrScanTimer = setTimeout(scanTick, 250);
  } catch (err) {
    stopTimetableQrScanner();
    setQrReceiveStatus(
      'Không mở được Camera (chưa cấp quyền hoặc thiết bị không có Camera). Bạn có thể chọn ảnh QR hoặc dán link bên dưới.',
      'error'
    );
  }
}

function handleStopTimetableQrScannerClick() {
  stopTimetableQrScanner();
  const wrap = document.getElementById('ttQrCameraWrap');
  const startBtn = document.getElementById('ttStartCamBtn');
  const stopBtn = document.getElementById('ttStopCamBtn');
  if (wrap) wrap.classList.add('hidden');
  if (startBtn) startBtn.classList.remove('hidden');
  if (stopBtn) stopBtn.classList.add('hidden');
  setQrReceiveStatus('Đã tắt Camera.', 'info');
}

function handleTimetableQrImageUpload(event) {
  const file = event && event.target && event.target.files ? event.target.files[0] : null;
  if (!file) return;
  setQrReceiveStatus('Đang đọc Mã QR từ ảnh...', 'info');

  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = async () => {
      try {
        const canvas = document.createElement('canvas');
        const maxSide = 1400;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        let decoded = '';
        if (typeof window.BarcodeDetector === 'function') {
          try {
            const det = new window.BarcodeDetector({ formats: ['qr_code'] });
            const codes = await det.detect(canvas);
            if (codes && codes.length > 0 && codes[0].rawValue) decoded = codes[0].rawValue;
          } catch (e) {}
        }
        if (!decoded && typeof window.jsQR === 'function') {
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const res = window.jsQR(imgData.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
          if (res && res.data) decoded = res.data;
        }

        if (decoded) {
          await importTimetableFromRawText(decoded, { keepModalOpen: true });
        } else {
          setQrReceiveStatus('Không tìm thấy Mã QR rõ nét trong ảnh này — hãy thử chụp gần hơn hoặc dán link.', 'error');
        }
      } catch (err) {
        setQrReceiveStatus('Không đọc được ảnh QR này.', 'error');
      } finally {
        if (event && event.target) event.target.value = '';
      }
    };
    img.onerror = () => {
      setQrReceiveStatus('File ảnh không hợp lệ.', 'error');
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

async function copyTimetableQrShareLink() {
  if (!lastGeneratedTimetableShareUrl) return;
  try {
    await navigator.clipboard.writeText(lastGeneratedTimetableShareUrl);
    if (typeof showToast === 'function') showToast('Đã sao chép link đồng bộ TKB — gửi qua Zalo/Messenger hoặc dán vào mục Nhận TKB!');
  } catch (err) {
    const inp = document.getElementById('ttShareLinkInput');
    if (inp) {
      inp.select();
      document.execCommand('copy');
      if (typeof showToast === 'function') showToast('Đã sao chép link đồng bộ TKB!');
    }
  }
}

async function renderTimetableQrSyncBody(scope = 'bundle') {
  currentTimetableQrScope = scope;
  const body = document.getElementById('timetableQrSyncModalBody');
  if (!body) return;

  const isReceive = currentTimetableQrTab === 'receive';
  const tabSwitcherHtml = `
    <div class="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200/70 gap-1">
      <button type="button" onclick="setTimetableQrTab('receive')"
        class="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-extrabold transition ${
          isReceive ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
        }">
        <i data-lucide="scan-line" class="w-3.5 h-3.5"></i>
        <span>Nhận TKB (Quét / Dán)</span>
      </button>
      <button type="button" onclick="setTimetableQrTab('send')"
        class="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-extrabold transition ${
          !isReceive ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
        }">
        <i data-lucide="qr-code" class="w-3.5 h-3.5"></i>
        <span>Gửi TKB (Tạo QR)</span>
      </button>
    </div>
  `;

  if (isReceive) {
    body.innerHTML = `
      <div class="space-y-3.5">
        ${tabSwitcherHtml}

        <!-- Camera QR Scanner Section -->
        <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h4 class="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <i data-lucide="camera" class="w-3.5 h-3.5 text-emerald-600"></i>
                Quét Mã QR trực tiếp bằng Camera
              </h4>
              <p class="text-[11px] text-slate-500 mt-0.5">Quét xong nạp thẳng vào app, không cần chuyển trình duyệt.</p>
            </div>
          </div>

          <div id="ttQrCameraWrap" class="hidden relative rounded-2xl overflow-hidden bg-slate-950 border-2 border-emerald-500/70 aspect-square max-h-[260px] mx-auto">
            <video id="ttQrVideo" class="w-full h-full object-cover" playsinline muted autoplay></video>
            <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div class="w-44 h-44 rounded-2xl border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]"></div>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="ttStartCamBtn" onclick="startTimetableQrScanner()"
              class="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs transition">
              <i data-lucide="camera" class="w-4 h-4"></i>
              <span>Bật Camera quét QR</span>
            </button>
            <button type="button" id="ttStopCamBtn" onclick="handleStopTimetableQrScannerClick()"
              class="hidden flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-xs transition">
              <i data-lucide="camera-off" class="w-4 h-4"></i>
              <span>Tắt Camera</span>
            </button>
            <label
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold cursor-pointer transition">
              <i data-lucide="image" class="w-3.5 h-3.5"></i>
              <span>Chọn ảnh QR</span>
              <input type="file" accept="image/*" class="hidden" onchange="handleTimetableQrImageUpload(event)" />
            </label>
          </div>

          <div id="ttQrReceiveStatus" class="hidden"></div>
          <div id="ttQrScannedResultBox" class="hidden"></div>
        </div>

        <!-- Manual Link / Token Paste Section -->
        <form onsubmit="handleTimetableManualLinkImport(event)" class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <label for="ttReceiveLinkInput" class="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
              <i data-lucide="link" class="w-3.5 h-3.5 text-blue-600"></i>
              Hoặc dán link đồng bộ (từ Zalo / Messenger)
            </label>
            <button type="button" onclick="pasteTimetableLinkFromClipboard()"
              class="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-bold transition">
              Dán nhanh
            </button>
          </div>
          <textarea id="ttReceiveLinkInput" rows="2"
            placeholder="Dán link https://vuonghoawork.github.io/kano-sinh-vien/#import-tkb=z.... vào đây"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30"></textarea>
          <button type="submit"
            class="w-full min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-extrabold shadow-xs transition">
            Nạp Thời khóa biểu ngay
          </button>
        </form>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  const packed = packTimetableCompactPayload(scope);
  const weekCount = packed.w ? Object.keys(packed.w).length : 0;
  const semCount = Array.isArray(packed.s) ? packed.s.length : 0;

  const scopeBtnsHtml = [
    { id: 'bundle', label: 'Tất cả (Tuần + HK)' },
    { id: 'current_week', label: 'Tuần đang xem' },
    { id: 'semester', label: 'Chỉ TKB Học kỳ' },
  ]
    .map(
      (b) => `
      <button type="button" onclick="renderTimetableQrSyncBody('${b.id}')"
        class="flex-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition ${
          scope === b.id ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
        }">
        ${b.label}
      </button>
    `
    )
    .join('');

  if (weekCount === 0 && semCount === 0) {
    body.innerHTML = `
      <div class="space-y-3.5">
        ${tabSwitcherHtml}
        <div class="flex items-center gap-1.5">${scopeBtnsHtml}</div>
        <div class="p-6 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-500">
          Chưa có dữ liệu TKB trong mục này để tạo Mã QR. Hãy đồng bộ từ HUTECH hoặc chuyển sang tab <strong>Nhận TKB</strong>.
        </div>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  const { token, compressed } = await compressPayloadToHashToken(packed);
  const baseUrl = getMobileShareBaseUrl().replace(/#.*$/, '');
  const shareUrl = `${baseUrl}#import-tkb=${token}`;
  lastGeneratedTimetableShareUrl = shareUrl;

  let qrHtml = '';
  let qrStatusNote = '';
  const qrMaxChars = 2300;

  if (shareUrl.length > qrMaxChars) {
    qrHtml = `
      <div class="p-5 rounded-2xl bg-amber-50 border border-amber-200 text-center space-y-2">
        <p class="text-xs font-bold text-amber-900">Dữ liệu (${shareUrl.length} ký tự) hơi lớn cho 1 Mã QR</p>
        <p class="text-[11px] text-amber-800">Bạn có thể bấm <strong>Sao chép link</strong> bên dưới gửi qua Zalo/Messenger, hoặc chọn <strong>Tuần đang xem / Chỉ TKB Học kỳ</strong> để quét QR nhanh hơn.</p>
      </div>
    `;
  } else if (typeof window.qrcode === 'function') {
    try {
      const qr = window.qrcode(0, 'L');
      qr.addData(shareUrl);
      qr.make();
      const svgTag = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
      qrHtml = `
        <div class="flex justify-center">
          <div class="w-56 h-56 sm:w-60 sm:h-60 p-3 bg-white rounded-2xl border-2 border-slate-200 shadow-xs flex items-center justify-center [&>svg]:w-full [&>svg]:h-full">
            ${svgTag}
          </div>
        </div>
      `;
      qrStatusNote = `${compressed ? 'Đã nén gzip' : 'Base64'} · ${shareUrl.length} ký tự · Mở tab "Nhận TKB" trên điện thoại để quét`;
    } catch (err) {
      qrHtml = `<div class="p-4 rounded-xl bg-amber-50 text-xs text-amber-800 text-center">Không tạo được QR cho độ dài này — hãy dùng nút <strong>Sao chép link</strong> bên dưới.</div>`;
    }
  } else {
    qrHtml = `<div class="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 text-center">Đang ngoại tuyến nên không tải được thư viện QR — bạn vẫn có thể bấm <strong>Sao chép link</strong> bên dưới để chuyển sang điện thoại.</div>`;
  }

  const summaryBits = [];
  if (weekCount > 0) summaryBits.push(`${weekCount} tuần`);
  if (semCount > 0) summaryBits.push(`${semCount} dòng TKB Học kỳ`);

  body.innerHTML = `
    <div class="space-y-3.5">
      ${tabSwitcherHtml}
      <div class="flex items-center gap-1.5">${scopeBtnsHtml}</div>

      <div class="text-center space-y-1">
        <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-bold">
          Đóng gói: ${summaryBits.join(' + ')}
        </div>
      </div>

      ${qrHtml}

      ${qrStatusNote ? `<p class="text-[11px] text-center text-slate-500 font-medium">${qrStatusNote}</p>` : ''}

      <div class="space-y-1.5 pt-1">
        <label for="ttShareLinkInput" class="block text-[11px] font-bold text-slate-600">Hoặc sao chép link gửi qua Zalo / Messenger:</label>
        <div class="flex items-center gap-1.5">
          <input id="ttShareLinkInput" type="text" readonly value="${escapeHtml(shareUrl)}"
            class="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-[11px] font-mono text-slate-600" />
          <button type="button" onclick="copyTimetableQrShareLink()"
            class="shrink-0 min-h-[36px] px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">
            Copy link
          </button>
        </div>
        <p class="text-[10.5px] text-slate-400 leading-relaxed">
          Trên điện thoại, mở app Kano → <strong>Thời khóa biểu → Đồng bộ QR → Nhận TKB</strong> để quét mã hoặc dán link này trực tiếp.
        </p>
      </div>
    </div>
  `;
  lucide.createIcons();
}

async function checkTimetableHashImport() {
  const hash = window.location.hash || '';
  if (hash.startsWith('#import-tuition=')) {
    try {
      const encoded = hash.slice('#import-tuition='.length);
      const payload = await decodeTimetableHashToken(encoded);
      importTuitionFromHutechPayload(payload);
    } catch (err) {
      if (typeof showToast === 'function') showToast('Không đọc được dữ liệu Học phí từ đường dẫn đồng bộ.');
    } finally {
      try {
        history.replaceState(null, '', window.location.pathname + window.location.search + '#timetable');
      } catch (e) {
        window.location.hash = '#timetable';
      }
    }
    return;
  }
  if (!hash.startsWith('#import-tkb=')) return;
  try {
    const encoded = hash.slice('#import-tkb='.length);
    const payload = await decodeTimetableHashToken(encoded);
    importTimetableFromHutechPayload(payload);
  } catch (err) {
    if (typeof showToast === 'function') showToast('Không đọc được dữ liệu TKB từ đường dẫn đồng bộ.');
  } finally {
    try {
      history.replaceState(null, '', window.location.pathname + window.location.search + '#timetable');
    } catch (e) {
      window.location.hash = '#timetable';
    }
  }
}

function initTimetableSyncReceiver() {
  if (!timetableSyncListenerBound) {
    timetableSyncListenerBound = true;
    window.addEventListener('message', (event) => {
      if (!event || !event.data) return;
      if (event.data.type === 'KANO_IMPORT_TUITION') {
        importTuitionFromHutechPayload(event.data.payload);
        return;
      }
      if (event.data.type !== 'KANO_IMPORT_TIMETABLE') return;
      importTimetableFromHutechPayload(event.data.payload);
    });
    window.addEventListener('hashchange', checkTimetableHashImport);
  }
  checkTimetableHashImport();
}

function saveHealth() {
  try { localStorage.setItem(HEALTH_KEY, JSON.stringify(healthState)); } catch (e) {}
}

function ensureHealthToday(today = getOffsetDateStr(0)) {
  if (!today || healthState.date === today) return false;
  if (healthState.date && Array.isArray(healthState.history) && healthState.history.length > 0) {
    if (!healthState.dailyArchive || typeof healthState.dailyArchive !== 'object') {
      healthState.dailyArchive = {};
    }
    healthState.dailyArchive[healthState.date] = healthState.history.map((h) => ({
      ...h,
      date: h.date || healthState.date,
    }));
    const keys = Object.keys(healthState.dailyArchive).sort();
    while (keys.length > 30) {
      delete healthState.dailyArchive[keys.shift()];
    }
  }
  healthState.date = today;
  resetDailyHealthCounters();
  healthState.dailyReset = true;
  saveHealth();
  return true;
}

function resetDailyHealthCounters() {
  healthState.sleepHours = 0;
  healthState.sleepUpdatedAt = 0;
  healthState.waterCups = 0;
  healthState.mealsCount = 0;
  healthState.exerciseMins = 0;
  healthState.energyLevel = 0;
  healthState.rewardedToday = false;
  healthState.history = [];
  for (const metric of Array.isArray(healthState.customMetrics) ? healthState.customMetrics : []) {
    if (metric) metric.value = 0;
  }
}
function saveFinance() {
  try { localStorage.setItem(FINANCE_KEY, JSON.stringify(financeState)); } catch (e) {}
}
function saveMindset() {
  try { localStorage.setItem(MINDSET_KEY, JSON.stringify(mindsetState)); } catch (e) {}
}

// ============================================================================
// MODULE 3: QUẢN LÝ SỨC KHỎE (Thể chất & Năng lượng phục hồi)
// ============================================================================
function mergeHealthSleepReading(local, remote) {
  const localRevision = Number(local.sleepUpdatedAt) || 0;
  const remoteRevision = Number(remote.sleepUpdatedAt) || 0;
  const sleepUpdatedAt = Math.max(localRevision, remoteRevision);
  if (!sleepUpdatedAt) {
    return {
      sleepHours: Math.max(Number(local.sleepHours) || 0, Number(remote.sleepHours) || 0),
      sleepUpdatedAt,
    };
  }
  const newest = localRevision > remoteRevision ? local : remote;
  return { sleepHours: Number(newest.sleepHours) || 0, sleepUpdatedAt };
}

function mergeHealthBackupState(local, remote, tombstones) {
  if (!local) return remote;
  if (!remote) return local;
  const localDate = String(local.date || '');
  const remoteDate = String(remote.date || '');
  if (localDate !== remoteDate) return localDate > remoteDate ? local : remote;

  const merged = {
    ...local,
    ...remote,
    ...mergeHealthSleepReading(local, remote),
    waterCups: Math.max(Number(local.waterCups) || 0, Number(remote.waterCups) || 0),
    exerciseMins: Math.max(Number(local.exerciseMins) || 0, Number(remote.exerciseMins) || 0),
    customMetrics: mergeItemListsById(local.customMetrics, remote.customMetrics, tombstones),
    deletedDefaultMetrics: Array.from(new Set([
      ...(local.deletedDefaultMetrics || []),
      ...(remote.deletedDefaultMetrics || []),
    ])),
    dailyReset: local.dailyReset === true && remote.dailyReset === true,
  };
  if ((local.dailyReset === true) !== (remote.dailyReset === true)) {
    const recorded = local.dailyReset === true ? remote : local;
    const metricValues = new Map((recorded.customMetrics || []).filter(Boolean).map((metric) => [metric.id, metric.value]));
    merged.energyLevel = recorded.energyLevel;
    merged.rewardedToday = recorded.rewardedToday;
    merged.history = recorded.history || [];
    merged.customMetrics = merged.customMetrics.map((metric) => ({
      ...metric,
      value: metricValues.get(metric.id) ?? 0,
    }));
  }
  return merged;
}

function getHealthJournalIntake() {
  return typeof getDailyLogIntakeForDate === 'function'
    ? getDailyLogIntakeForDate(getOffsetDateStr(0))
    : { meals: new Set(), waterCups: 0 };
}

function getHealthWaterCups(journalWater = getHealthJournalIntake().waterCups) {
  return (Number(healthState.waterCups) || 0) + journalWater;
}

function getHealthMealsCount(journalMeals = getHealthJournalIntake().meals) {
  const fromJournal = journalMeals && typeof journalMeals.size === 'number' ? journalMeals.size : 0;
  return (Number(healthState.mealsCount) || 0) + fromJournal;
}

function getLiveHealthNetScore() {
  const customList = Array.isArray(healthState.customMetrics) ? healthState.customMetrics : [];
  const sleepH = Math.max(0, Number(healthState.sleepHours) || 0);
  const sleepIsHarmful = sleepH > 0 && sleepH < 7;
  const mealGoal = Math.max(1, Number(healthState.mealGoal) || 2);
  const ratios = [
    sleepIsHarmful ? 0 : Math.min(1, sleepH / 7),
    Math.min(1, getHealthWaterCups() / Math.max(1, Number(healthState.waterGoal) || 8)),
    Math.min(1, getHealthMealsCount() / mealGoal),
    Math.min(1, Math.max(0, Number(healthState.exerciseMins) || 0) / Math.max(1, Number(healthState.exerciseGoal) || 30)),
  ];
  let penalty = sleepIsHarmful ? Math.min(20, Math.round((7 - sleepH) * 4)) : 0;
  let healthyBonus = 0;
  customList.forEach((m) => {
    const goal = Math.max(1, Number(m && m.goal) || 1);
    const step = Math.max(1, Number(m && m.step) || 1);
    const val = Math.max(0, Number(m && m.value) || 0);
    if (m && m.impact === 'harmful') {
      const unitPen = Math.max(1, Math.min(50, Number(m.penalty) || 12));
      if (val > 0) penalty += Math.min(60, Math.round((val / step) * unitPen));
    } else if (m && Number(m.points) > 0) {
      const unitPts = Math.max(1, Math.min(50, Number(m.points) || 10));
      if (val > 0) healthyBonus += Math.min(60, Math.round((val / step) * unitPts));
    } else {
      ratios.push(Math.min(1, val / goal));
    }
  });
  const base = Math.min(100, Math.round((ratios.reduce((a, b) => a + b, 0) / (ratios.length || 1)) * 100)) + healthyBonus;
  return Math.max(-100, Math.min(100, base - penalty));
}

function getLiveHealthScore() {
  if (typeof computeHealthModuleScore === 'function') return computeHealthModuleScore();
  return Math.max(0, getLiveHealthNetScore());
}

function recordHealthHistoryEvent(label, detail, impactHint, prevScore, metricKey = '', currentVal = null) {
  healthState.dailyReset = false;
  if (!Array.isArray(healthState.history)) healthState.history = [];
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const score = getLiveHealthNetScore();
  const scoreDiff = score - prevScore;

  // Update the existing point for this metric in place instead of appending duplicate points
  if (metricKey) {
    const existingIdx = healthState.history.findIndex((h) => h && h.metricKey === metricKey);
    if (existingIdx >= 0) {
      if (currentVal === 0 && existingIdx === healthState.history.length - 1) {
        healthState.history.pop();
        return;
      }
      const prevEntry = healthState.history[existingIdx];
      const nextDelta = (Number(prevEntry.delta) || 0) + scoreDiff;
      const prevPointScore = existingIdx > 0 ? Number(healthState.history[existingIdx - 1].score) || 0 : 0;
      const updatedScore =
        existingIdx === healthState.history.length - 1
          ? score
          : Math.max(-100, Math.min(100, prevPointScore + nextDelta));
      healthState.history[existingIdx] = {
        ...prevEntry,
        metricKey,
        time,
        label,
        detail,
        delta: nextDelta,
        score: updatedScore,
        impact: impactHint === 'harmful' && nextDelta <= 0 ? 'harmful' : nextDelta < 0 ? 'harmful' : nextDelta > 0 ? 'healthy' : impactHint || 'healthy',
      };
      // Shift subsequent points so the final point always matches the exact live net score
      if (existingIdx < healthState.history.length - 1) {
        for (let i = existingIdx + 1; i < healthState.history.length; i++) {
          const prevS = Number(healthState.history[i - 1].score) || 0;
          const d = Number(healthState.history[i].delta) || 0;
          healthState.history[i].score = i === healthState.history.length - 1 ? score : Math.max(-100, Math.min(100, prevS + d));
        }
      }
      return;
    }
  }

  healthState.history.push({
    ...(metricKey ? { metricKey } : {}),
    time,
    label,
    detail,
    delta: scoreDiff,
    score,
    impact: impactHint === 'harmful' && scoreDiff <= 0 ? 'harmful' : scoreDiff < 0 ? 'harmful' : scoreDiff > 0 ? 'healthy' : impactHint || 'healthy',
  });
  if (healthState.history.length > 40) {
    healthState.history = healthState.history.slice(-40);
  }
}

function hasAnyHealthDataToday() {
  const customList = Array.isArray(healthState.customMetrics) ? healthState.customMetrics : [];
  return Boolean(
    (Array.isArray(healthState.history) && healthState.history.length > 0) ||
    Number(healthState.sleepHours) > 0 ||
    Number(healthState.waterCups) > 0 ||
    Number(healthState.exerciseMins) > 0 ||
    Number(healthState.energyLevel) > 0 ||
    customList.some((m) => Number(m && m.value) > 0)
  );
}

function clearHealthTrendHistory() {
  ensureHealthToday();
  if (!hasAnyHealthDataToday()) {
    showToast('Dữ liệu & biểu đồ sức khỏe hôm nay đang trống.');
    return;
  }
  const snapshot = {
    date: healthState.date,
    sleepHours: healthState.sleepHours,
    sleepUpdatedAt: Number(healthState.sleepUpdatedAt) || 0,
    waterCups: healthState.waterCups,
    exerciseMins: healthState.exerciseMins,
    energyLevel: healthState.energyLevel,
    rewardedToday: healthState.rewardedToday,
    history: Array.isArray(healthState.history) ? healthState.history.map((h) => ({ ...h })) : [],
    customValues: (Array.isArray(healthState.customMetrics) ? healthState.customMetrics : []).map((m) => ({ id: m.id, value: m.value })),
  };

  resetDailyHealthCounters();
  healthState.dailyReset = false;
  healthState.sleepUpdatedAt = Math.max(Date.now(), snapshot.sleepUpdatedAt + 1);

  saveHealth();
  renderHealthTab();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  if (typeof triggerHaptic === 'function') triggerHaptic(12);
  if (typeof pushUndoAction === 'function') {
    pushUndoAction('Đã xóa toàn bộ biểu đồ & dữ liệu sức khỏe hôm nay', () => {
      if (snapshot.date !== getOffsetDateStr(0)) return;
      healthState.sleepHours = snapshot.sleepHours;
      healthState.sleepUpdatedAt = Math.max(Date.now(), (Number(healthState.sleepUpdatedAt) || 0) + 1);
      healthState.waterCups = snapshot.waterCups;
      healthState.exerciseMins = snapshot.exerciseMins;
      healthState.energyLevel = snapshot.energyLevel;
      healthState.rewardedToday = snapshot.rewardedToday;
      healthState.history = snapshot.history;
      if (Array.isArray(healthState.customMetrics)) {
        const valMap = new Map(snapshot.customValues.map((x) => [x.id, x.value]));
        healthState.customMetrics.forEach((m) => {
          if (valMap.has(m.id)) m.value = valMap.get(m.id);
        });
      }
      saveHealth();
      renderHealthTab();
      if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
    });
  } else {
    showToast('Đã xóa toàn bộ biểu đồ & dữ liệu sức khỏe hôm nay');
  }
}

function updateHealthMetric(key, val, relative = false) {
  ensureHealthToday();
  const prevScore = getLiveHealthNetScore();
  const prevVal = healthState[key];
  const num = relative ? (Number(prevVal) || 0) + Number(val) : Number(val);
  if (key === 'sleepHours') {
    healthState.sleepHours = Math.max(0, Math.min(14, Math.round(num * 60) / 60));
    healthState.sleepUpdatedAt = Math.max(Date.now(), (Number(healthState.sleepUpdatedAt) || 0) + 1);
  }
  if (key === 'waterCups') healthState.waterCups = Math.max(0, Math.min(20, num));
  if (key === 'mealsCount') healthState.mealsCount = Math.max(0, Math.min(2, num));
  if (key === 'exerciseMins') healthState.exerciseMins = Math.max(0, Math.min(240, num));
  if (key === 'energyLevel') healthState.energyLevel = Math.max(1, Math.min(5, num));
  if (healthState[key] !== prevVal || key === 'sleepHours') healthState.dailyReset = false;

  if (key !== 'energyLevel' && healthState[key] !== prevVal) {
    if (key === 'sleepHours') {
      const sleepHarmful = healthState.sleepHours > 0 && healthState.sleepHours < 7;
      recordHealthHistoryEvent(
        `Giấc ngủ (${formatDurationMinutes(Math.round(healthState.sleepHours * 60))})`,
        sleepHarmful ? 'Gây hại (< 7h)' : 'Khỏe mạnh',
        sleepHarmful ? 'harmful' : 'healthy',
        prevScore,
        'sleepHours',
        healthState.sleepHours
      );
    } else {
      const waterTotal = key === 'waterCups' ? getHealthWaterCups() : 0;
      const mealsTotal = key === 'mealsCount' ? getHealthMealsCount() : 0;
      const labelMap = {
        waterCups: `Nước uống (${waterTotal} ly)`,
        mealsCount: `Ăn uống (${mealsTotal} bữa)`,
        exerciseMins: `Vận động (${healthState.exerciseMins}p)`,
      };
      recordHealthHistoryEvent(labelMap[key] || 'Cập nhật sức khỏe', 'Khỏe mạnh', 'healthy', prevScore, key,
        key === 'waterCups' ? waterTotal : key === 'mealsCount' ? mealsTotal : healthState[key]);
    }
  }

  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  checkDailyHealthGoals();
  saveHealth();
  renderHealthTab();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
}

function checkDailyHealthGoals() {
  // Reward once per day when ALL healthy categories hit 100% and ALL harmful categories are 0
  const customList = Array.isArray(healthState.customMetrics) ? healthState.customMetrics : [];
  const allCustomMet = customList.every((m) =>
    m.impact === 'harmful' ? (Number(m.value) || 0) === 0 : (Number(m.value) || 0) >= Math.max(1, Number(m.goal) || 1)
  );
  const allMet =
    healthState.sleepHours >= 7 &&
    getHealthWaterCups() >= healthState.waterGoal &&
    healthState.exerciseMins >= healthState.exerciseGoal &&
    allCustomMet;

  if (allMet && !healthState.rewardedToday) {
    healthState.rewardedToday = true;
    healthState.dailyReset = false;
    if (typeof recordGamificationEvent === 'function') {
      recordGamificationEvent('health_goal');
    }
  }
}

function refreshHealthAfterJournalIntake(previousWater, previousScore, hasWater) {
  ensureHealthToday();
  if (hasWater) {
    const waterCups = getHealthWaterCups();
    if (waterCups !== previousWater) {
      recordHealthHistoryEvent(`Nước uống (${waterCups} ly)`, 'Khỏe mạnh', 'healthy', previousScore, 'waterCups', waterCups);
    }
    checkDailyHealthGoals();
    saveHealth();
  }
  renderHealthTab();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
}

function openHealthCategoryModal(editId = '', defaultImpact = 'healthy') {
  const modal = document.getElementById('healthCategoryModal');
  const form = document.getElementById('healthCategoryForm');
  if (!modal) return;
  if (form) form.reset();

  const editEl = document.getElementById('healthCatEditId');
  const titleEl = document.getElementById('healthCatModalTitle');
  const submitEl = document.getElementById('healthCatSubmitBtn');
  const existing = editId && Array.isArray(healthState.customMetrics)
    ? healthState.customMetrics.find((m) => m.id === editId)
    : null;

  const impactEl = document.getElementById('healthCatImpactSelect');
  const penaltyEl = document.getElementById('healthCatPenaltyInput');
  if (existing) {
    if (editEl) editEl.value = existing.id;
    if (titleEl) titleEl.textContent = 'Chỉnh sửa danh mục Sức khỏe';
    if (submitEl) submitEl.textContent = 'Lưu thay đổi';
    document.getElementById('healthCatNameInput').value = existing.name || '';
    document.getElementById('healthCatUnitInput').value = existing.unit || 'phút';
    document.getElementById('healthCatGoalInput').value = existing.goal || 15;
    document.getElementById('healthCatStepInput').value = existing.step || 5;
    document.getElementById('healthCatColorSelect').value = existing.color || 'emerald';
    if (impactEl) impactEl.value = existing.impact === 'harmful' ? 'harmful' : 'healthy';
    if (penaltyEl) {
      penaltyEl.value = existing.impact === 'harmful'
        ? Math.max(1, Math.min(50, Number(existing.penalty) || 12))
        : Math.max(1, Math.min(50, Number(existing.points) || 10));
    }
  } else {
    if (editEl) editEl.value = '';
    if (titleEl) titleEl.textContent = 'Thêm danh mục Sức khỏe';
    if (submitEl) submitEl.textContent = 'Thêm danh mục';
    const isHarmfulDef = defaultImpact === 'harmful';
    document.getElementById('healthCatUnitInput').value = isHarmfulDef ? 'lần' : 'phút';
    document.getElementById('healthCatGoalInput').value = isHarmfulDef ? 1 : 15;
    document.getElementById('healthCatStepInput').value = isHarmfulDef ? 1 : 5;
    document.getElementById('healthCatColorSelect').value = isHarmfulDef ? 'rose' : 'emerald';
    if (impactEl) impactEl.value = isHarmfulDef ? 'harmful' : 'healthy';
    if (penaltyEl) penaltyEl.value = isHarmfulDef ? 12 : 10;
  }
  syncHealthCatImpactFields();

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => document.getElementById('healthCatColorSelect')?.focus(), 60);
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeHealthCategoryModal() {
  const modal = document.getElementById('healthCategoryModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function syncHealthCatImpactFields() {
  const isHarmful = (document.getElementById('healthCatImpactSelect')?.value || 'healthy') === 'harmful';
  const wrap = document.getElementById('healthCatPenaltyWrap');
  const label = document.getElementById('healthCatPointsLabel');
  const input = document.getElementById('healthCatPenaltyInput');
  const unit = document.getElementById('healthCatPointsUnit');
  if (wrap) {
    wrap.classList.remove('hidden');
    wrap.className = `p-3 rounded-xl border space-y-2 transition-colors ${
      isHarmful ? 'bg-rose-50/70 border-rose-200' : 'bg-emerald-50/70 border-emerald-200'
    }`;
  }
  if (label) {
    label.textContent = isHarmful ? 'Số điểm trừ mỗi lần bấm' : 'Số điểm cộng mỗi lần bấm';
    label.className = `text-xs font-bold ${isHarmful ? 'text-rose-800' : 'text-emerald-800'}`;
  }
  if (input) {
    input.className = `w-20 min-h-[36px] px-2.5 py-1 rounded-lg border bg-white text-xs font-extrabold text-center ${
      isHarmful ? 'border-rose-200 text-rose-700' : 'border-emerald-200 text-emerald-700'
    }`;
  }
  if (unit) {
    unit.className = `text-xs font-bold ${isHarmful ? 'text-rose-700' : 'text-emerald-700'}`;
  }
  document.querySelectorAll('[data-health-pts-btn]').forEach((btn) => {
    const v = btn.getAttribute('data-health-pts-btn');
    btn.textContent = `${isHarmful ? '-' : '+'}${v}đ`;
    btn.className = `px-2 py-0.5 rounded-lg bg-white border text-[11px] font-bold transition ${
      isHarmful
        ? 'hover:bg-rose-100 text-rose-700 border-rose-200'
        : 'hover:bg-emerald-100 text-emerald-700 border-emerald-200'
    }`;
  });
}

function setHealthCatPenaltyPreset(pts) {
  const el = document.getElementById('healthCatPenaltyInput');
  if (el) el.value = Math.max(1, Math.min(50, Number(pts) || 10));
  if (typeof triggerHaptic === 'function') triggerHaptic(6);
}

function fillHealthCatPreset(name, unit, goal, step, color, impact = 'healthy', pts = 10) {
  const nEl = document.getElementById('healthCatNameInput');
  const uEl = document.getElementById('healthCatUnitInput');
  const gEl = document.getElementById('healthCatGoalInput');
  const sEl = document.getElementById('healthCatStepInput');
  const cEl = document.getElementById('healthCatColorSelect');
  const iEl = document.getElementById('healthCatImpactSelect');
  const pEl = document.getElementById('healthCatPenaltyInput');
  if (nEl) nEl.value = name;
  if (uEl) uEl.value = unit;
  if (gEl) gEl.value = goal;
  if (sEl) sEl.value = step;
  if (cEl) cEl.value = color;
  if (iEl) iEl.value = impact === 'harmful' ? 'harmful' : 'healthy';
  if (pEl) pEl.value = Math.max(1, Math.min(50, Number(pts) || 10));
  syncHealthCatImpactFields();
}

function saveHealthCategory(e) {
  e.preventDefault();
  const editId = document.getElementById('healthCatEditId')?.value.trim() || '';
  const name = document.getElementById('healthCatNameInput')?.value.trim() || '';
  const unit = document.getElementById('healthCatUnitInput')?.value.trim() || 'lần';
  const goal = Math.max(1, parseInt(document.getElementById('healthCatGoalInput')?.value, 10) || 1);
  const step = Math.max(1, parseInt(document.getElementById('healthCatStepInput')?.value, 10) || 1);
  const color = document.getElementById('healthCatColorSelect')?.value || 'emerald';
  const impact = document.getElementById('healthCatImpactSelect')?.value === 'harmful' ? 'harmful' : 'healthy';
  const rawPts = parseInt(document.getElementById('healthCatPenaltyInput')?.value, 10);
  const ptsValue = Math.max(1, Math.min(50, rawPts || (impact === 'harmful' ? 12 : 10)));
  if (!name) return;

  if (!Array.isArray(healthState.customMetrics)) healthState.customMetrics = [];
  if (editId) {
    const item = healthState.customMetrics.find((m) => m.id === editId);
    if (item) {
      item.name = name;
      item.unit = unit;
      item.goal = goal;
      item.step = step;
      item.color = color;
      item.impact = impact;
      if (impact === 'harmful') {
        item.penalty = ptsValue;
        delete item.points;
      } else {
        item.points = ptsValue;
        delete item.penalty;
      }
    }
    showToast(`Đã cập nhật danh mục "${name}" (${impact === 'harmful' ? `-${ptsValue}đ` : `+${ptsValue}đ`})`);
  } else {
    healthState.customMetrics.push({
      id: 'hm_' + Date.now(),
      name,
      unit,
      goal,
      step,
      value: 0,
      color,
      impact,
      ...(impact === 'harmful' ? { penalty: ptsValue } : { points: ptsValue }),
    });
    showToast(
      impact === 'harmful'
        ? `Đã thêm danh mục sức khỏe "${name}" (Gây hại · -${ptsValue}đ)`
        : `Đã thêm danh mục sức khỏe "${name}" (Khỏe mạnh · +${ptsValue}đ)`
    );
  }

  saveHealth();
  closeHealthCategoryModal();
  renderHealthTab();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
}

function updateCustomHealthMetric(id, delta) {
  ensureHealthToday();
  if (!Array.isArray(healthState.customMetrics)) return;
  const item = healthState.customMetrics.find((m) => m.id === id);
  if (!item) return;
  const prevScore = getLiveHealthNetScore();
  const prevVal = Number(item.value) || 0;
  const maxVal = Math.max(item.goal * 5, item.step * 20, 100);
  item.value = Math.max(0, Math.min(maxVal, prevVal + Number(delta)));
  if (item.value !== prevVal) {
    const isHarmful = item.impact === 'harmful';
    recordHealthHistoryEvent(
      `${item.name} (${item.value} ${item.unit})`,
      isHarmful ? 'Gây hại' : 'Khỏe mạnh',
      isHarmful ? 'harmful' : 'healthy',
      prevScore,
      item.id,
      item.value
    );
  }
  if (typeof triggerHaptic === 'function') triggerHaptic(10);

  checkDailyHealthGoals();

  saveHealth();
  renderHealthTab();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
}

function deleteHealthCategory(id) {
  if (!Array.isArray(healthState.customMetrics)) return;
  const item = healthState.customMetrics.find((m) => m.id === id);
  if (DEFAULT_HARMFUL_HEALTH_METRICS.some((d) => d.id === id)) {
    if (!Array.isArray(healthState.deletedDefaultMetrics)) healthState.deletedDefaultMetrics = [];
    if (!healthState.deletedDefaultMetrics.includes(id)) healthState.deletedDefaultMetrics.push(id);
  }
  if (typeof recordSyncDeletion === 'function') recordSyncDeletion(id);
  healthState.customMetrics = healthState.customMetrics.filter((m) => m.id !== id);
  saveHealth();
  renderHealthTab();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  showToast(`Đã xóa danh mục "${item ? item.name : 'sức khỏe'}"`);
}

function addHealthHabitToKanban(title, cat = 'must', hours = 0.5) {
  if (typeof tasks === 'undefined') return;
  tasks.unshift({
    id: 't_' + Date.now(),
    title,
    hours,
    category: cat,
    deadline: typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '',
    completed: false,
  });
  saveTasks();
  renderDashboard();
  showToast(`Đã đưa "${title}" vào bảng Quản lý thời gian`);
}

function renderHealthTab() {
  const container = document.getElementById('healthModuleContainer');
  if (!container) return;

  ensureDefaultHarmfulHealthMetrics();
  ensureHealthToday();
  const customList = Array.isArray(healthState.customMetrics) ? healthState.customMetrics : [];
  const healthyCustomCount = customList.filter((m) => m.impact !== 'harmful').length;
  const harmfulList = customList.filter((m) => m.impact === 'harmful');
  const sleepIsHarmful = healthState.sleepHours > 0 && healthState.sleepHours < 7;
  const sleepPenalty = sleepIsHarmful ? Math.min(20, Math.round((7 - healthState.sleepHours) * 4)) : 0;
  const harmfulCount = harmfulList.reduce((sum, m) => sum + (Number(m.value) || 0), 0) + (sleepIsHarmful ? 1 : 0);
  const totalHealthCats = 4 + healthyCustomCount;
  const intake = getHealthJournalIntake();
  const waterCups = getHealthWaterCups(intake.waterCups);
  const waterPct = Math.min(100, Math.round((waterCups / healthState.waterGoal) * 100));
  const mealGoal = 2;
  const mealsCount = Math.min(mealGoal, getHealthMealsCount(intake.meals));
  const mealsPct = Math.min(100, Math.round((mealsCount / mealGoal) * 100));
  const exPct = Math.min(100, Math.round((healthState.exerciseMins / healthState.exerciseGoal) * 100));
  const score = getLiveHealthScore();
  const netScore = getLiveHealthNetScore();

  const energyLabels = ['', 'Kiệt sức', 'Hơi mệt', 'Ổn định', 'Khá tốt', 'Sung mãn'];
  const energyBtns = [1, 2, 3, 4, 5]
    .map(
      (lvl) => `
      <button type="button" onclick="updateHealthMetric('energyLevel', ${lvl})"
        class="flex-1 py-2 rounded-xl text-xs font-bold border transition ${
          healthState.energyLevel === lvl
            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
        }">
        ${lvl}★
      </button>
    `
    )
    .join('');

  let alertHtml = '';
  if (healthState.sleepHours > 0 && healthState.sleepHours < 7) {
    alertHtml = `
      <div class="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm">
        <i data-lucide="alert-triangle" class="w-4 h-4 shrink-0 mt-0.5"></i>
        <div><strong>Cảnh báo Phản tác dụng:</strong> Bạn ngủ dưới 7 giờ hôm nay. Khả năng ghi nhớ Active Recall giảm mạnh — hãy ưu tiên ngủ bù sớm 30–60 phút tối nay thay vì cố thức khuya!</div>
      </div>
    `;
  } else if (score >= 85) {
    alertHtml = `
      <div class="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm">
        <i data-lucide="sparkles" class="w-4 h-4 shrink-0 mt-0.5"></i>
        <div><strong>Thể chất sung mãn (${score}/100):</strong> Nền tảng năng lượng hôm nay rất tốt để bạn giải quyết các nhiệm vụ <strong>Tích lũy &amp; Đột phá</strong>.</div>
      </div>
    `;
  }

  const renderCustomHealthCardHtml = (m) => {
    const isHarmful = m.impact === 'harmful';
    const pal = CUSTOM_MODULE_COLOR_PALETTE[m.color] || (isHarmful ? CUSTOM_MODULE_COLOR_PALETTE.rose : CUSTOM_MODULE_COLOR_PALETTE.emerald);
    const curVal = Number(m.value) || 0;
    const goalVal = Math.max(1, Number(m.goal) || 1);
    const stepVal = Math.max(1, Number(m.step) || 1);
    const pct = Math.min(100, Math.round((curVal / goalVal) * 100));
    const unitPen = Math.max(1, Math.min(50, Number(m.penalty) || 12));
    const unitPts = !isHarmful && Number(m.points) > 0 ? Math.max(1, Math.min(50, Number(m.points))) : 0;
    const penaltyPts = isHarmful && curVal > 0 ? Math.min(60, Math.round((curVal / stepVal) * unitPen)) : 0;
    const bonusPts = !isHarmful && unitPts > 0 && curVal > 0 ? Math.min(60, Math.round((curVal / stepVal) * unitPts)) : 0;
    const iconName = m.icon || (isHarmful ? 'alert-triangle' : 'sparkles');
    return `
      <div class="hover-card p-4 rounded-2xl ${pal.bgSoft} border ${pal.borderSoft} space-y-3">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0 space-y-1">
            <div class="text-xs font-extrabold ${pal.textDark} flex items-center gap-1.5">
              <i data-lucide="${iconName}" class="w-4 h-4 shrink-0"></i>
              <span class="truncate">${escapeHtml(m.name)}</span>
            </div>
            <div>
              <span class="inline-block px-1.5 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${
                isHarmful ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
              }">${isHarmful ? `Gây hại · -${unitPen}đ` : unitPts > 0 ? `Khỏe mạnh · +${unitPts}đ` : 'Khỏe mạnh'}</span>
            </div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <span class="text-sm font-extrabold ${isHarmful && curVal > 0 ? 'text-rose-700' : bonusPts > 0 ? 'text-emerald-700' : 'text-slate-900'} mr-0.5 tabular-nums">
              ${isHarmful
                ? (curVal > 0 ? `${curVal} ${escapeHtml(m.unit)} (-${penaltyPts}đ)` : `0 ${escapeHtml(m.unit)}`)
                : `${curVal} / ${goalVal} ${escapeHtml(m.unit)}${bonusPts > 0 ? ` (+${bonusPts}đ)` : ''}`}
            </span>
            <button type="button" onclick="openHealthCategoryModal('${m.id}')" title="Sửa danh mục"
              class="hover-reveal-inline p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-white/80 transition">
              <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" onclick="deleteHealthCategory('${m.id}')" title="Xóa danh mục"
              class="hover-reveal-inline p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white/80 transition">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
        <div class="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
          <div class="h-full ${isHarmful ? 'bg-rose-500' : pal.barBg} rounded-full transition-all duration-300" style="width:${pct}%"></div>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" onclick="updateCustomHealthMetric('${m.id}', ${-stepVal})"
            class="min-h-[36px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100">-${stepVal}</button>
          <button type="button" onclick="updateCustomHealthMetric('${m.id}', ${stepVal})"
            class="flex-1 min-h-[36px] px-3 rounded-xl ${pal.btnBg} text-white text-xs font-bold">+${stepVal} ${escapeHtml(m.unit)}</button>
        </div>
      </div>
    `;
  };
  const healthyCustomList = customList.filter((m) => m && m.impact !== 'harmful');
  const harmfulCustomList = customList.filter((m) => m && m.impact === 'harmful');

  container.innerHTML = `
    <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 mb-1.5">
            <i data-lucide="activity" class="w-3.5 h-3.5"></i>
            ${escapeHtml(typeof getThemeModuleText === 'function' ? getThemeModuleText('healthBadge') : 'Phân hệ 3 · Thể chất & Năng lượng')}
          </span>
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-base sm:text-xl font-bold text-slate-900">${escapeHtml(typeof getThemeModuleText === 'function' ? getThemeModuleText('healthTitle') : 'Quản lý Sức khỏe & Phục hồi')}</h2>
            <span class="kano-help-tip">
              <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả sức khỏe" aria-expanded="false">?</button>
              <span class="kano-help-tip-popover" role="tooltip">Sức khỏe là nhóm <strong>Sống còn</strong> gốc rễ — giữ năng lượng ổn định giúp hiệu suất học tập tăng gấp đôi.</span>
            </span>
          </div>
        </div>
        <div class="flex items-center gap-2.5 flex-wrap self-start sm:self-auto shrink-0">
          <button type="button" onclick="openAiAdvisorModal('health')" title="Trợ lý AI phân tích nhịp sinh học & gợi ý thói quen sức khỏe"
            class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold shrink-0 transition">
            <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
            <span>Phân tích AI</span>
          </button>
          <button type="button" onclick="openHealthCategoryModal()"
            class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-bold shadow-sm shadow-blue-600/20 shrink-0 transition">
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span>Thêm danh mục</span>
          </button>
          <button type="button" onclick="openScoreGuideModal('health')" title="Ấn để xem các hành động giúp tăng điểm Thể chất"
            class="px-4 py-2.5 rounded-2xl bg-slate-50 hover:bg-emerald-50 border border-slate-200/80 hover:border-emerald-300 text-center shrink-0 transition">
            <div class="text-[11px] font-semibold text-slate-500 flex items-center justify-center gap-1">
              <span>Chỉ số ${escapeHtml(typeof getThemeAxisLabel === 'function' ? getThemeAxisLabel('health') : 'thể chất')}</span>
              <i data-lucide="help-circle" class="w-3.5 h-3.5 text-emerald-600"></i>
            </div>
            <div id="healthModuleScoreVal" class="text-2xl font-extrabold text-emerald-600">${score}<span class="text-xs text-slate-400">/100</span></div>
          </button>
        </div>
      </div>

      ${alertHtml}

      <!-- Health Variation Chart (Healthy increases, Harmful decreases) -->
      <div class="p-4 sm:p-5 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <i data-lucide="${score >= 50 ? 'trending-up' : 'trending-down'}" class="w-4 h-4 ${score >= 50 ? 'text-emerald-600' : 'text-rose-600'}"></i>
              Biểu đồ biến động sức khỏe hôm nay
            </h3>
            <span class="kano-help-tip">
              <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả biểu đồ sức khỏe" aria-expanded="false">?</button>
              <span class="kano-help-tip-popover" role="tooltip">Tự động đi lên khi bạn thực hiện mục <strong>Khỏe mạnh (+)</strong> và đi xuống khi phát sinh mục <strong>Gây hại (-)</strong>.<br /><br />💡 <strong>Mẹo:</strong> Bấm vào nét/mốc của một ngày trên biểu đồ để xem chi tiết hoạt động sức khỏe ngày đó.</span>
            </span>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <span id="healthChartCurrentScoreBadge" class="px-2.5 py-1 rounded-xl text-xs font-extrabold tabular-nums border ${
              netScore >= 60
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : netScore >= 0
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
            }">
              Điểm: ${netScore}/100${harmfulCount > 0 ? ` · ${harmfulCount} cảnh báo` : ''}
            </span>
            ${
              hasAnyHealthDataToday()
                ? `<button type="button" onclick="clearHealthTrendHistory()" title="Xóa biểu đồ, lịch sử và chỉ số lưu trực tiếp trong mục Sức khỏe"
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 text-[11px] font-bold transition">
                    <i data-lucide="trash-2" class="w-3 h-3"></i>
                    <span>Xóa biểu đồ</span>
                  </button>`
                : ''
            }
          </div>
        </div>
        <div class="relative w-full" style="height: clamp(240px, 34vh, 320px);">
          <canvas id="healthTrendCanvas"></canvas>
        </div>
      </div>

      <!-- Nhóm 1: Khỏe mạnh (+) -->
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"></span>
            <h3 class="text-sm font-extrabold text-slate-900">Nhóm Khỏe mạnh (+)</h3>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 tabular-nums">${4 + healthyCustomList.length} mục</span>
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <!-- Sleep Card -->
        <div class="p-4 rounded-2xl ${sleepIsHarmful ? 'bg-rose-50/70 border-rose-200' : 'bg-indigo-50/50 border-indigo-200/80'} border space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 space-y-1">
              <div class="text-xs font-extrabold ${sleepIsHarmful ? 'text-rose-800' : 'text-indigo-800'} flex items-center gap-1.5">
                <i data-lucide="moon" class="w-4 h-4 shrink-0"></i>
                <span class="truncate">Giấc ngủ hôm qua</span>
              </div>
              <div>
                <span class="inline-block px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                  sleepIsHarmful ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                }">${sleepIsHarmful ? 'Gây hại (< 7h)' : 'Khỏe mạnh'}</span>
              </div>
            </div>
            <span class="text-sm font-extrabold ${sleepIsHarmful ? 'text-rose-700' : 'text-slate-900'} shrink-0 tabular-nums">
              ${healthState.sleepHours ? formatDurationMinutes(Math.round(healthState.sleepHours * 60)) : '0 giờ'}${sleepIsHarmful ? ` (-${sleepPenalty}đ)` : ''}
            </span>
          </div>
          <input type="range" min="0" max="14" step="0.5" value="${healthState.sleepHours}"
            onchange="updateHealthMetric('sleepHours', this.value)" class="w-full" />
          <div class="flex justify-between text-[11px] text-slate-500 font-medium">
            <span>0h</span>
            <span>7–8h (Chuẩn)</span>
            <span>14h</span>
          </div>
        </div>

        <!-- Water Card -->
        <div class="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 space-y-1">
              <div class="text-xs font-extrabold text-blue-800 flex items-center gap-1.5">
                <i data-lucide="droplets" class="w-4 h-4 shrink-0"></i>
                <span class="truncate">Nước uống</span>
              </div>
              <div>
                <span class="inline-block px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800">Khỏe mạnh</span>
              </div>
            </div>
            <span class="text-sm font-extrabold text-slate-900 shrink-0 tabular-nums">${waterCups} / ${healthState.waterGoal} ly</span>
          </div>
          <div class="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
            <div class="h-full bg-blue-600 rounded-full transition-all duration-300" style="width:${waterPct}%"></div>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" onclick="updateHealthMetric('waterCups', -1, true)" aria-label="Bớt một ly nhập tay"
              ${healthState.waterCups > 0 ? '' : 'disabled'}
              class="min-h-[36px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50">-1</button>
            <button type="button" onclick="updateHealthMetric('waterCups', 1, true)"
              class="flex-1 min-h-[36px] px-3 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700">+1 ly nước (250ml)</button>
          </div>
          ${intake.waterCups ? `<p class="text-[11px] text-slate-600">${intake.waterCups} ly từ Nhật ký</p>` : ''}
        </div>

        <!-- Meals Card (Goal: 2 meals/day) -->
        <div class="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 space-y-1">
              <div class="text-xs font-extrabold text-amber-800 flex items-center gap-1.5">
                <i data-lucide="utensils" class="w-4 h-4 shrink-0"></i>
                <span class="truncate">Ăn uống</span>
              </div>
              <div>
                <span class="inline-block px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800">Khỏe mạnh</span>
              </div>
            </div>
            <span class="text-sm font-extrabold text-slate-900 shrink-0 tabular-nums">${mealsCount} / ${mealGoal} bữa</span>
          </div>
          <div class="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
            <div class="h-full bg-amber-500 rounded-full transition-all duration-300" style="width:${mealsPct}%"></div>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" onclick="updateHealthMetric('mealsCount', -1, true)" aria-label="Bớt một bữa nhập tay"
              ${Number(healthState.mealsCount) > 0 ? '' : 'disabled'}
              class="min-h-[36px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50">-1</button>
            <button type="button" onclick="updateHealthMetric('mealsCount', 1, true)"
              ${mealsCount >= mealGoal ? 'disabled' : ''}
              class="flex-1 min-h-[36px] px-3 rounded-xl bg-amber-500 text-white text-xs font-bold hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed">${mealsCount >= mealGoal ? '✓ Đạt 2/2 bữa' : '+1 bữa ăn'}</button>
          </div>
          ${intake.meals.size ? `<p class="text-[11px] text-slate-600">${intake.meals.size} bữa từ Nhật ký</p>` : ''}
        </div>

        <!-- Exercise Card -->
        <div class="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 space-y-1">
              <div class="text-xs font-extrabold text-emerald-800 flex items-center gap-1.5">
                <i data-lucide="dumbbell" class="w-4 h-4 shrink-0"></i>
                <span class="truncate">Vận động</span>
              </div>
              <div>
                <span class="inline-block px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800">Khỏe mạnh</span>
              </div>
            </div>
            <span class="text-sm font-extrabold text-slate-900 shrink-0 tabular-nums">${healthState.exerciseMins} / ${healthState.exerciseGoal} phút</span>
          </div>
          <div class="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
            <div class="h-full bg-emerald-500 rounded-full transition-all duration-300" style="width:${exPct}%"></div>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" onclick="updateHealthMetric('exerciseMins', 15, true)"
              class="flex-1 min-h-[36px] px-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">+15p</button>
            <button type="button" onclick="updateHealthMetric('exerciseMins', 30, true)"
              class="flex-1 min-h-[36px] px-2.5 rounded-xl bg-white border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100">+30p</button>
          </div>
        </div>

        ${healthyCustomList.map(renderCustomHealthCardHtml).join('')}
        <!-- Add Healthy Category Card -->
        <button type="button" onclick="openHealthCategoryModal('', 'healthy')"
          class="p-4 rounded-2xl border-2 border-dashed border-emerald-300/80 hover:border-emerald-500 hover:bg-emerald-50/40 text-emerald-700 flex flex-col items-center justify-center gap-1 min-h-[144px] transition">
          <span class="text-xs sm:text-sm font-bold flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i> Thêm mục Khỏe mạnh</span>
          <span class="text-[11px] text-slate-500">Thói quen tốt cộng điểm (+)</span>
        </button>
        </div>
      </div>

      <!-- Nhóm 2: Gây hại (-) -->
      <div class="space-y-3 pt-2 border-t border-slate-100">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0"></span>
            <h3 class="text-sm font-extrabold text-slate-900">Nhóm Gây hại (-)</h3>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 tabular-nums">${harmfulCustomList.length} mục</span>
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          ${harmfulCustomList.map(renderCustomHealthCardHtml).join('')}
          <!-- Add Harmful Category Card -->
          <button type="button" onclick="openHealthCategoryModal('', 'harmful')"
            class="p-4 rounded-2xl border-2 border-dashed border-rose-300/80 hover:border-rose-500 hover:bg-rose-50/40 text-rose-700 flex flex-col items-center justify-center gap-1 min-h-[144px] transition">
            <span class="text-xs sm:text-sm font-bold flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i> Thêm mục Gây hại</span>
            <span class="text-[11px] text-slate-500">Thói quen cần hạn chế (-)</span>
          </button>
        </div>
      </div>

      <!-- Energy Level + Quick Push to Kanban -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
        <div class="space-y-2">
          <div class="flex items-center justify-between text-xs font-bold text-slate-700">
            <span>Trạng thái năng lượng hiện tại:</span>
            <span class="text-blue-600">${energyLabels[healthState.energyLevel]}</span>
          </div>
          <div class="flex gap-1.5">${energyBtns}</div>
        </div>

        <div class="space-y-2">
          <div class="text-xs font-bold text-slate-700">Đưa nhanh vào lịch Quản lý thời gian:</div>
          <div class="flex flex-wrap gap-2">
            <button type="button" onclick="addHealthHabitToKanban('Tập thể dục / Chạy bộ 30 phút', 'perf', 0.5)"
              class="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i> Vận động 30p
            </button>
            <button type="button" onclick="addHealthHabitToKanban('Ngủ sớm trước 23h30 (Phục hồi)', 'must', 0.5)"
              class="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i> Ngủ sớm 23h30
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
  lucide.createIcons();
  requestAnimationFrame(() => renderHealthTrendChart(netScore));
}

function renderHealthTrendChart(currentScore) {
  if (healthTrendChart) {
    healthTrendChart.destroy();
    healthTrendChart = null;
  }
  const canvas = document.getElementById('healthTrendCanvas');
  if (!canvas || typeof Chart === 'undefined') return;

  const today = healthState.date || (typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '');
  const archivedEvents = [];
  if (healthState.dailyArchive && typeof healthState.dailyArchive === 'object') {
    Object.keys(healthState.dailyArchive)
      .sort()
      .forEach((dKey) => {
        if (dKey === today) return;
        const arr = healthState.dailyArchive[dKey];
        if (Array.isArray(arr)) {
          arr.forEach((h) => archivedEvents.push({ ...h, date: h.date || dKey }));
        }
      });
  }
  const todayEvents = (Array.isArray(healthState.history) ? healthState.history : []).map((h) => ({
    ...h,
    date: h.date || today,
  }));
  const allEvents = [...archivedEvents, ...todayEvents];

  const points = typeof buildFinanceStyleScorePoints === 'function'
    ? buildFinanceStyleScorePoints(allEvents, currentScore, currentScore > 0 ? 'Khỏe mạnh' : currentScore < 0 ? 'Gây hại' : '')
    : [{ label: 'Khởi đầu', fullDateTime: '', score: 0, delta: 0, title: 'Mốc khởi đầu', detail: '', type: 'start', date: '' }];

  const minVal = Math.min(...points.map((p) => p.score), 0);
  const maxVal = Math.max(...points.map((p) => p.score), 0);
  const dark = typeof isDarkMode === 'function' ? isDarkMode() : false;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.parentElement?.clientHeight || 300);
  if (currentScore >= 0) {
    grad.addColorStop(0, dark ? 'rgba(16, 185, 129, 0.28)' : 'rgba(16, 185, 129, 0.22)');
    grad.addColorStop(1, 'rgba(16, 185, 129, 0.01)');
  } else {
    grad.addColorStop(0, dark ? 'rgba(244, 63, 94, 0.26)' : 'rgba(244, 63, 94, 0.20)');
    grad.addColorStop(1, 'rgba(244, 63, 94, 0.01)');
  }

  const lastIdx = points.length - 1;
  healthTrendChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: points.map((p) => p.label),
      datasets: [
        {
          label: 'Điểm sức khỏe',
          data: points.map((p) => p.score),
          fill: true,
          backgroundColor: grad,
          borderColor: currentScore >= 0 ? '#10b981' : '#f43f5e',
          borderWidth: 2.5,
          tension: 0.28,
          segment: {
            borderColor: (segCtx) => {
              const y0 = segCtx.p0?.parsed?.y ?? 0;
              const y1 = segCtx.p1?.parsed?.y ?? 0;
              return y1 >= y0 ? '#10b981' : '#f43f5e';
            },
          },
          pointBackgroundColor: points.map((p) =>
            p.type === 'negative' ? '#f43f5e' : p.type === 'positive' ? '#10b981' : '#94a3b8'
          ),
          pointBorderColor: dark ? '#0f172a' : '#ffffff',
          pointBorderWidth: points.map((_, i) => (i === lastIdx ? 2.5 : 1.5)),
          pointRadius: points.map((_, i) => (i === lastIdx ? 5.5 : points.length > 20 ? 2.5 : 4)),
          pointHoverRadius: 6.5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      onHover: (event, elements) => {
        if (event?.native?.target) {
          event.native.target.style.cursor = elements.length ? 'pointer' : 'default';
        }
      },
      onClick: (event, _elements, chart) => {
        const hits = chart.getElementsAtEventForMode(event, 'index', { intersect: false }, true);
        if (!hits.length) return;
        const p = points[hits[0].index];
        const targetDate = p?.date || points.find((x) => x.date)?.date || today;
        if (typeof openChartDayDetailModal === 'function') openChartDayDetailModal('health', targetDate);
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.94)',
          padding: 10,
          cornerRadius: 10,
          callbacks: {
            title: (items) => {
              const p = points[items[0]?.dataIndex ?? 0];
              if (!p) return '';
              if (p.type === 'start') return 'Mốc khởi đầu';
              return `${p.title}${p.fullDateTime ? ` (${p.fullDateTime})` : ''}`;
            },
            label: (item) => {
              if (typeof isPrivacyModeEnabled === 'function' && isPrivacyModeEnabled()) {
                return ' 🔒 Đang ẩn (Chế độ Riêng tư)';
              }
              const p = points[item.dataIndex];
              if (!p) return '';
              const lines = [];
              if (p.type === 'positive' || p.type === 'negative') {
                const sign = p.delta >= 0 ? '+' : '';
                lines.push(` Biến động: ${sign}${p.delta}đ${p.detail ? ` · ${p.detail}` : ''}`);
              }
              lines.push(` Điểm sức khỏe: ${p.score}/100`);
              if (p.date) lines.push(' 👆 Bấm để xem hoạt động ngày này');
              return lines;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: dark ? '#94a3b8' : '#64748b',
            font: { size: 10, weight: '600' },
            autoSkip: false,
            maxRotation: 0,
            callback: function (_val, index) {
              return points[index]?.label || '';
            },
          },
        },
        y: {
          suggestedMin: minVal < 0 ? Math.max(-100, Math.floor(minVal / 10) * 10 - 10) : 0,
          suggestedMax: Math.min(100, Math.max(maxVal + 10, minVal < 0 ? 25 : 100)),
          grid: {
            color: (gridCtx) =>
              gridCtx.tick?.value === 0
                ? dark ? 'rgba(148, 163, 184, 0.5)' : 'rgba(100, 116, 139, 0.4)'
                : dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.18)',
          },
          ticks: {
            color: dark ? '#94a3b8' : '#64748b',
            font: { size: 10, weight: '600' },
            maxTicksLimit: 6,
            callback: (val) => `${val}đ`,
          },
        },
      },
    },
  });
}

// ============================================================================
// MODULE 4: QUẢN LÝ TÀI CHÍNH (Nguồn lực & Đầu tư học tập theo 50-20-20-10)
// ============================================================================
function openFinanceCategoryModal(editId = '') {
  const modal = document.getElementById('financeCategoryModal');
  const form = document.getElementById('financeCategoryForm');
  if (!modal) return;
  if (form) form.reset();

  const editEl = document.getElementById('finCatEditId');
  const titleEl = document.getElementById('finCatModalTitle');
  const submitEl = document.getElementById('finCatSubmitBtn');
  const allCats = getAllFinanceCategories();
  const existing = editId && allCats[editId] ? allCats[editId] : null;

  if (existing) {
    if (editEl) editEl.value = editId;
    if (titleEl) titleEl.textContent = 'Chỉnh sửa danh mục Tài chính';
    if (submitEl) submitEl.textContent = 'Lưu thay đổi';
    document.getElementById('finCatNameInput').value = existing.name || '';
    document.getElementById('finCatTargetInput').value = existing.target ?? 10;
    document.getElementById('finCatColorSelect').value = existing.color || 'indigo';
  } else {
    if (editEl) editEl.value = '';
    if (titleEl) titleEl.textContent = 'Thêm danh mục Tài chính';
    if (submitEl) submitEl.textContent = 'Thêm danh mục';
    document.getElementById('finCatTargetInput').value = 10;
    document.getElementById('finCatColorSelect').value = 'indigo';
  }

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => document.getElementById('finCatNameInput')?.focus(), 60);
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeFinanceCategoryModal() {
  const modal = document.getElementById('financeCategoryModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function fillFinanceCatPreset(name, target, color) {
  const nEl = document.getElementById('finCatNameInput');
  const tEl = document.getElementById('finCatTargetInput');
  const cEl = document.getElementById('finCatColorSelect');
  if (nEl) nEl.value = name;
  if (tEl) tEl.value = target;
  if (cEl) cEl.value = color;
}

function saveFinanceCategory(e) {
  e.preventDefault();
  const editId = document.getElementById('finCatEditId')?.value.trim() || '';
  const name = document.getElementById('finCatNameInput')?.value.trim() || '';
  const target = Math.max(0, Math.min(100, parseInt(document.getElementById('finCatTargetInput')?.value, 10) || 0));
  const color = document.getElementById('finCatColorSelect')?.value || 'indigo';
  if (!name) return;

  if (!Array.isArray(financeState.customCategories)) financeState.customCategories = [];
  if (!financeState.categoryOverrides || typeof financeState.categoryOverrides !== 'object') {
    financeState.categoryOverrides = {};
  }
  if (!Array.isArray(financeState.deletedDefaultCategories)) financeState.deletedDefaultCategories = [];

  if (editId && Object.prototype.hasOwnProperty.call(FINANCE_CATEGORIES, editId)) {
    financeState.categoryOverrides[editId] = {
      name,
      target,
      color,
      updatedAt: Date.now(),
    };
    financeState.deletedDefaultCategories = financeState.deletedDefaultCategories.filter((x) => x !== editId);
    showToast(`Đã cập nhật danh mục "${name}"`);
  } else if (editId) {
    const item = financeState.customCategories.find((c) => c.id === editId);
    if (item) {
      item.name = name;
      item.target = target;
      item.color = color;
      item.updatedAt = Date.now();
    }
    showToast(`Đã cập nhật danh mục "${name}"`);
  } else {
    financeState.customCategories.push({
      id: 'fc_' + Date.now(),
      name,
      target,
      color,
      updatedAt: Date.now(),
    });
    showToast(`Đã thêm danh mục tài chính "${name}"`);
  }

  saveFinance();
  populateFinanceCategorySelect();
  closeFinanceCategoryModal();
  renderFinanceTab();
  if (typeof window.kanoNotifyOsEvent === 'function') window.kanoNotifyOsEvent('finance_action');
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
}

function deleteFinanceCategory(id) {
  const allCats = getAllFinanceCategories();
  const targetCat = allCats[id];
  if (!targetCat) return;
  const remainingIds = Object.keys(allCats).filter((k) => k !== id);
  if (remainingIds.length === 0) {
    showToast('Cần giữ lại ít nhất 1 danh mục tài chính!');
    return;
  }

  const fallbackId = getFallbackFinanceCategoryId(allCats, id);
  const isDefault = Object.prototype.hasOwnProperty.call(FINANCE_CATEGORIES, id);
  const prevOverride = isDefault && financeState.categoryOverrides ? financeState.categoryOverrides[id] : null;
  const prevCustomIdx = !isDefault && Array.isArray(financeState.customCategories)
    ? financeState.customCategories.findIndex((c) => c.id === id)
    : -1;
  const prevCustomItem = prevCustomIdx >= 0 ? financeState.customCategories[prevCustomIdx] : null;
  const movedTxIds = [];

  if (isDefault) {
    if (!Array.isArray(financeState.deletedDefaultCategories)) financeState.deletedDefaultCategories = [];
    if (!financeState.deletedDefaultCategories.includes(id)) {
      financeState.deletedDefaultCategories.push(id);
    }
    if (financeState.categoryOverrides && financeState.categoryOverrides[id]) {
      delete financeState.categoryOverrides[id];
    }
  } else {
    if (typeof recordSyncDeletion === 'function') recordSyncDeletion(id);
    financeState.customCategories = (financeState.customCategories || []).filter((c) => c.id !== id);
  }

  financeState.transactions.forEach((tx) => {
    if (tx.category === id) {
      movedTxIds.push(tx.id);
      tx.category = fallbackId;
    }
  });

  saveFinance();
  populateFinanceCategorySelect();
  renderFinanceTab();
  if (typeof window.kanoNotifyOsEvent === 'function') window.kanoNotifyOsEvent('finance_action');
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();

  if (typeof pushUndoAction === 'function') {
    pushUndoAction(`Đã xóa danh mục "${targetCat.name}"`, () => {
      if (isDefault) {
        financeState.deletedDefaultCategories = (financeState.deletedDefaultCategories || []).filter((x) => x !== id);
        if (prevOverride) {
          if (!financeState.categoryOverrides) financeState.categoryOverrides = {};
          financeState.categoryOverrides[id] = prevOverride;
        }
      } else if (prevCustomItem) {
        if (typeof clearSyncDeletion === 'function') clearSyncDeletion(id);
        prevCustomItem.updatedAt = Date.now();
        if (!Array.isArray(financeState.customCategories)) financeState.customCategories = [];
        financeState.customCategories.splice(Math.min(prevCustomIdx, financeState.customCategories.length), 0, prevCustomItem);
      }
      if (movedTxIds.length > 0) {
        const movedSet = new Set(movedTxIds);
        financeState.transactions.forEach((tx) => {
          if (movedSet.has(tx.id)) tx.category = id;
        });
      }
      saveFinance();
      populateFinanceCategorySelect();
      renderFinanceTab();
      if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
    });
  } else {
    showToast(`Đã xóa danh mục "${targetCat.name}"`);
  }
}

function restoreDefaultFinanceCategories() {
  financeState.categoryOverrides = {};
  financeState.deletedDefaultCategories = [];
  saveFinance();
  populateFinanceCategorySelect();
  renderFinanceTab();
  if (typeof window.kanoNotifyOsEvent === 'function') window.kanoNotifyOsEvent('finance_action');
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  showToast('Đã khôi phục 4 danh mục tài chính gốc!');
}

function openEditFinanceModal(id) {
  const tx = financeState.transactions.find((t) => t.id === id);
  const modal = document.getElementById('financeAddModal');
  if (!tx || !modal) return;
  const editEl = document.getElementById('finEditId');
  if (editEl) editEl.value = tx.id;
  const titleEl = document.getElementById('finModalTitleText');
  if (titleEl) titleEl.textContent = 'Chỉnh sửa giao dịch';
  const submitEl = document.getElementById('finModalSubmitText');
  if (submitEl) submitEl.textContent = 'Lưu thay đổi';

  populateFinanceCategorySelect(tx.category || 'essential');
  document.getElementById('finTypeSelect').value = tx.type || 'expense';
  document.getElementById('finAmountInput').value = tx.amount || '';
  document.getElementById('finTitleInput').value = tx.title || '';
  document.getElementById('finCategorySelect').value = tx.category || 'essential';

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => {
    const inp = document.getElementById('finCategorySelect');
    if (inp) inp.focus();
  }, 60);
  lucide.createIcons();
}

function addFinanceTransaction(e) {
  e.preventDefault();
  const editId = document.getElementById('finEditId')?.value.trim() || '';
  const type = document.getElementById('finTypeSelect').value;
  const title = document.getElementById('finTitleInput').value.trim();
  const amount = parseInt(document.getElementById('finAmountInput').value, 10) || 0;
  const category = document.getElementById('finCategorySelect').value;
  if (!title || amount <= 0) return;

  if (editId) {
    const existing = financeState.transactions.find((t) => t.id === editId);
    if (existing) {
      existing.updatedAt = Math.max(Date.now(), getBackupItemRevision(existing) + 1);
      existing.type = type;
      existing.title = title;
      existing.amount = amount;
      existing.category = category;
    }
    saveFinance();
    e.target.reset();
    if (document.getElementById('finEditId')) document.getElementById('finEditId').value = '';
    if (typeof closeFinanceAddModal === 'function') closeFinanceAddModal();
    renderFinanceTab();
    if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
    if (typeof triggerHaptic === 'function') triggerHaptic(10);
    showToast(`Đã cập nhật giao dịch "${title}" (${formatVnd(amount)})`);
    return;
  }

  const createdAt = Date.now();
  financeState.transactions.unshift({
    id: 'f_' + createdAt,
    createdAt,
    type,
    title,
    amount,
    category,
    date: typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '',
  });
  saveFinance();
  e.target.reset();
  if (typeof closeFinanceAddModal === 'function') closeFinanceAddModal();
  renderFinanceTab();
  if (typeof window.kanoNotifyOsEvent === 'function') window.kanoNotifyOsEvent('finance_action');
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  if (typeof triggerHaptic === 'function') triggerHaptic(12);
  const catLabel = getAllFinanceCategories()[category]?.name || '';
  showToast(
    type === 'income'
      ? `Đã ghi nhận khoản thu ${formatVnd(amount)}${catLabel ? ` (${catLabel})` : ''}`
      : `Đã ghi nhận khoản chi ${formatVnd(amount)}${catLabel ? ` (${catLabel})` : ''}`
  );
}

function deleteFinanceTransaction(id) {
  const idx = financeState.transactions.findIndex((tx) => tx.id === id);
  if (idx < 0) return;
  const removed = financeState.transactions[idx];
  const syncIds = new Set([id, getFinanceBankSyncId(removed)].filter(Boolean));
  const revision = getBackupItemRevision(removed);
  syncIds.forEach((syncId) => recordSyncDeletion(syncId, revision));
  financeState.transactions = financeState.transactions.filter((tx) => tx.id !== id);
  saveFinance();
  renderFinanceTab();
  if (typeof window.kanoNotifyOsEvent === 'function') window.kanoNotifyOsEvent('finance_action');
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  if (typeof pushUndoAction === 'function') {
    pushUndoAction(`Đã xóa giao dịch "${removed.title || ''}"`, () => {
      syncIds.forEach(clearSyncDeletion);
      removed.updatedAt = Math.max(Date.now(), revision + 1);
      financeState.transactions.splice(Math.min(idx, financeState.transactions.length), 0, removed);
      saveFinance();
      renderFinanceTab();
      if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
    });
  } else {
    showToast('Đã xóa giao dịch');
  }
}

function getFinanceBankSyncId(tx) {
  if (tx.bankTxId) return `fin_bk_${tx.bankTxId}`;
  return String(tx.id || '').startsWith('fin_bk_') ? tx.id : '';
}

function getVisibleFinanceChartTransactions() {
  const hidden = new Set(Array.isArray(financeState.chartHiddenTxIds) ? financeState.chartHiddenTxIds : []);
  return (Array.isArray(financeState.transactions) ? financeState.transactions : []).filter((tx) => tx && !hidden.has(tx.id));
}

function clearFinanceBalanceChart() {
  const prevTxs = Array.isArray(financeState.transactions) ? financeState.transactions.map((tx) => ({ ...tx })) : [];
  if (prevTxs.length === 0) {
    showToast('Biểu đồ & dữ liệu dòng tiền đang trống.');
    return;
  }
  const prevHidden = Array.isArray(financeState.chartHiddenTxIds) ? [...financeState.chartHiddenTxIds] : [];
  if (typeof recordSyncDeletion === 'function') {
    prevTxs.forEach((tx) => {
      if (!tx?.id) return;
      recordSyncDeletion(tx.id, getBackupItemRevision(tx));
      const bankId = getFinanceBankSyncId(tx);
      if (bankId && bankId !== tx.id) recordSyncDeletion(bankId, getBackupItemRevision(tx));
    });
  }
  financeState.transactions = [];
  financeState.chartHiddenTxIds = [];
  saveFinance();
  renderFinanceTab();
  if (typeof window.kanoNotifyOsEvent === 'function') window.kanoNotifyOsEvent('finance_action');
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  if (typeof triggerHaptic === 'function') triggerHaptic(12);
  if (typeof pushUndoAction === 'function') {
    pushUndoAction(`Đã xóa toàn bộ biểu đồ & ${prevTxs.length} giao dịch tài chính`, () => {
      if (typeof clearSyncDeletion === 'function') {
        prevTxs.forEach((tx) => {
          if (!tx?.id) return;
          clearSyncDeletion(tx.id);
          const bankId = getFinanceBankSyncId(tx);
          if (bankId && bankId !== tx.id) clearSyncDeletion(bankId);
          tx.updatedAt = Math.max(Date.now(), getBackupItemRevision(tx) + 1);
        });
      }
      financeState.transactions = prevTxs;
      financeState.chartHiddenTxIds = prevHidden;
      saveFinance();
      renderFinanceTab();
      if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
    });
  } else {
    showToast('Đã xóa toàn bộ biểu đồ & dữ liệu tài chính');
  }
}

function updateFinanceBudget() {
  const input = document.getElementById('finBudgetInput');
  const val = parseInt(input.value, 10);
  if (val >= 100000) {
    financeState.monthlyBudget = val;
    saveFinance();
    renderFinanceTab();
    if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
    showToast(`Đã đặt hạn mức chi tháng: ${formatVnd(val)}`);
  }
}

function compareFinanceTransactionDates(a, b) {
  const dateOrder = String(b.date || '').localeCompare(String(a.date || ''));
  if (dateOrder) return dateOrder;
  const timestamp = (tx) => Number(tx.createdAt) || Number(/^f_(\d+)$/.exec(tx.id)?.[1]) || 0;
  return timestamp(b) - timestamp(a);
}

function renderFinanceTab() {
  const container = document.getElementById('financeModuleContainer');
  if (!container) return;

  const allCats = getAllFinanceCategories();
  let totalIncome = 0;
  let totalExpense = 0;
  const byCat = {};
  const incomeByCat = {};
  Object.keys(allCats).forEach((cid) => {
    byCat[cid] = 0;
    incomeByCat[cid] = 0;
  });

  const fallbackCatId = getFallbackFinanceCategoryId(allCats);
  financeState.transactions.forEach((tx) => {
    const amt = Number(tx.amount) || 0;
    const resolvedCat = allCats[tx.category] ? tx.category : fallbackCatId;
    if (tx.type === 'income') {
      totalIncome += amt;
      if (resolvedCat) incomeByCat[resolvedCat] = (incomeByCat[resolvedCat] || 0) + amt;
    } else {
      totalExpense += amt;
      if (resolvedCat) byCat[resolvedCat] = (byCat[resolvedCat] || 0) + amt;
    }
  });

  const balance = totalIncome - totalExpense;
  const budgetLeft = financeState.monthlyBudget - totalExpense;
  const impulsePct = allCats.impulse && totalExpense > 0 ? Math.round(((byCat.impulse || 0) / totalExpense) * 100) : 0;

  // Today's income & expense summary
  const todayIso = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : new Date().toISOString().slice(0, 10);
  let todayIncome = 0;
  let todayExpense = 0;
  let todayTxCount = 0;
  financeState.transactions.forEach((tx) => {
    if (!tx || String(tx.date || '').slice(0, 10) !== todayIso) return;
    const amt = Number(tx.amount) || 0;
    todayTxCount += 1;
    if (tx.type === 'income') todayIncome += amt;
    else todayExpense += amt;
  });
  const todayNet = todayIncome - todayExpense;

  const barSegs = Object.keys(allCats)
    .map((cid) => {
      const pct = totalExpense > 0 ? Math.round(((byCat[cid] || 0) / totalExpense) * 100) : 0;
      return pct > 0 ? `<div class="${allCats[cid].barBg} h-full" style="width:${pct}%" title="${escapeHtml(allCats[cid].name)}: ${pct}%"></div>` : '';
    })
    .join('');

  const catCards = Object.keys(allCats)
    .map((cid) => {
      const c = allCats[cid];
      const pct = totalExpense > 0 ? Math.round(((byCat[cid] || 0) / totalExpense) * 100) : 0;
      return `
        <div class="hover-card p-3 rounded-xl border ${c.borderSoft} ${c.bgSoft}">
          <div class="flex items-center justify-between gap-1 text-[11px] font-bold ${c.textDark}">
            <span class="truncate">${escapeHtml(c.name)}</span>
            <div class="flex items-center gap-1 shrink-0">
              <span class="text-slate-500">MT ${c.target}%</span>
              <button type="button" onclick="openFinanceCategoryModal('${cid}')" title="Sửa danh mục"
                class="hover-reveal-inline p-0.5 rounded text-slate-400 hover:text-blue-600 transition">
                <i data-lucide="pencil" class="w-3 h-3"></i>
              </button>
              <button type="button" onclick="deleteFinanceCategory('${cid}')" title="Xóa danh mục"
                class="hover-reveal-inline p-0.5 rounded text-slate-400 hover:text-rose-600 transition">
                <i data-lucide="trash-2" class="w-3 h-3"></i>
              </button>
            </div>
          </div>
          <div class="mt-1 flex items-baseline justify-between gap-1">
            <span class="text-base font-extrabold text-slate-900">${pct}%</span>
            <div class="text-right">
              <span class="privacy-sensitive text-xs font-semibold text-slate-600">${formatVnd(byCat[cid] || 0)}</span>
              ${incomeByCat[cid] > 0 ? `<div class="privacy-sensitive text-[10px] font-bold text-emerald-600 tabular-nums">+${formatVnd(incomeByCat[cid])}</div>` : ''}
            </div>
          </div>
        </div>
      `;
    })
    .join('') + `
      <button type="button" onclick="openFinanceCategoryModal()"
        class="p-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/40 text-slate-500 hover:text-blue-700 flex flex-col items-center justify-center gap-0.5 min-h-[68px] transition">
        <span class="text-xs font-bold flex items-center gap-1"><i data-lucide="plus" class="w-3.5 h-3.5"></i> Thêm danh mục</span>
        <span class="text-[10px] text-slate-400">Tùy chọn phân bổ %</span>
      </button>
      ${hasModifiedDefaultFinanceCategories() ? `
        <button type="button" onclick="restoreDefaultFinanceCategories()"
          class="p-3 rounded-xl border border-dashed border-amber-300 bg-amber-50/50 hover:bg-amber-100/60 text-amber-800 flex flex-col items-center justify-center gap-0.5 min-h-[68px] transition">
          <span class="text-xs font-bold flex items-center gap-1"><i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Khôi phục mục gốc</span>
          <span class="text-[10px] text-amber-700/80">Đặt lại 4 nhóm mặc định</span>
        </button>
      ` : ''}
    `;

  const txRows =
    financeState.transactions.length === 0
      ? `<div class="py-8 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">Chưa có giao dịch nào.</div>`
      : [...financeState.transactions]
          .sort(compareFinanceTransactionDates)
          .map((tx) => {
            const c = allCats[tx.category] || (fallbackCatId ? allCats[fallbackCatId] : null) || FINANCE_CATEGORIES.essential;
            const isInc = tx.type === 'income';
            return `
              <div class="hover-card p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2.5">
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${c.badgeBg}">
                      ${escapeHtml(c.name)}
                    </span>
                    ${
                      tx.source === 'bank_webhook'
                        ? `<span title="Tự động ghi từ biến động ngân hàng (SePay)" class="px-1.5 py-0.5 rounded-md text-[9.5px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200/80">🏦 Bank</span>`
                        : ''
                    }
                    <span class="text-[11px] text-slate-400">${formatShortDate(tx.date)}</span>
                  </div>
                  <p class="text-xs sm:text-sm font-bold text-slate-800 truncate mt-1">${escapeHtml(tx.title)}</p>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <span class="privacy-sensitive text-xs sm:text-sm font-extrabold ${isInc ? 'text-emerald-600' : 'text-rose-600'} mr-0.5">
                    ${isInc ? '+' : '-'}${formatVnd(tx.amount)}
                  </span>
                  <button type="button" onclick="openEditFinanceModal('${tx.id}')" title="Chỉnh sửa giao dịch"
                    class="hover-reveal-inline p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition">
                    <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                  </button>
                  <button type="button" onclick="deleteFinanceTransaction('${tx.id}')" title="Xóa"
                    class="hover-reveal-inline p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
              </div>
            `;
          })
          .join('');

  let finAlert = '';
  if (budgetLeft < 0) {
    finAlert = `<div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm"><strong>Vượt ngân sách tháng:</strong> Bạn đã chi vượt <strong class="privacy-sensitive">${formatVnd(Math.abs(budgetLeft))}</strong> so với hạn mức <span class="privacy-sensitive">${formatVnd(financeState.monthlyBudget)}</span>.</div>`;
  } else if (impulsePct > 15) {
    finAlert = `<div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm"><strong>Cảnh báo chi tiêu cảm tính (${impulsePct}%):</strong> Nên giữ nhóm cảm tính dưới 10% để ưu tiên nguồn lực cho học tập &amp; dự phòng.</div>`;
  }

  const finScore = typeof getModuleScore === 'function' ? getModuleScore('finance') : 60;
  const chartTxs = getVisibleFinanceChartTransactions();

  container.innerHTML = `
    <div class="space-y-5">
      <!-- Finance Summary Card -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 mb-1.5">
              <i data-lucide="wallet" class="w-3.5 h-3.5"></i>
              ${escapeHtml(typeof getThemeModuleText === 'function' ? getThemeModuleText('financeBadge') : 'Phân hệ 4 · Nguồn lực tài chính')}
            </span>
            <div class="flex items-center gap-2 flex-wrap">
              <h2 class="text-base sm:text-xl font-bold text-slate-900">${escapeHtml(typeof getThemeModuleText === 'function' ? getThemeModuleText('financeTitle') : 'Quản lý Tài chính Sinh viên')}</h2>
              <span class="kano-help-tip">
                <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả quản lý tài chính" aria-expanded="false">?</button>
                <span class="kano-help-tip-popover" role="tooltip">Kiểm soát dòng tiền theo chuẩn <strong>50% Thiết yếu · 20% Học tập · 20% Dự phòng · ≤10% Cảm tính</strong>.</span>
              </span>
            </div>
          </div>
          <div class="flex items-center gap-2.5 flex-wrap self-start sm:self-auto">
            <button type="button" onclick="openUserBankWebhookModal()" title="Đặc quyền Kano Pro: Kết nối SePay hoặc Shortcut điện thoại để tự động ghi biến động ngân hàng vào Tài chính"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-xs font-bold shrink-0 transition">
              <i data-lucide="landmark" class="w-3.5 h-3.5"></i>
              <span>Tự ghi ngân hàng</span>
              ${
                !isUserEligibleForBankAutoSync()
                  ? '<span class="px-1.5 py-0.5 rounded-md text-[9px] font-extrabold bg-amber-100 text-amber-800 border border-amber-200/80 leading-none">PRO</span>'
                  : userBankWebhookConfig && userBankWebhookConfig.webhookToken && userBankWebhookConfig.enabled !== false
                  ? '<span class="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Đang bật tự động ghi"></span>'
                  : ''
              }
            </button>
            <button type="button" onclick="openAiAdvisorModal('finance')" title="Trợ lý AI tính hạn mức chi an toàn mỗi ngày & phát hiện chi tiêu cảm tính"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold shrink-0 transition">
              <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
              <span>Cố vấn AI</span>
            </button>
            <button type="button" onclick="openScoreGuideModal('finance')" title="Ấn để xem các hành động giúp tăng điểm Tài chính"
              class="px-3.5 py-2 rounded-2xl bg-slate-50 hover:bg-amber-50 border border-slate-200/80 hover:border-amber-300 text-center shrink-0 transition">
              <div class="text-[10px] font-semibold text-slate-500 flex items-center justify-center gap-1">
                <span>Chỉ số ${escapeHtml(typeof getThemeAxisLabel === 'function' ? getThemeAxisLabel('finance') : 'tài chính')}</span>
                <i data-lucide="help-circle" class="w-3.5 h-3.5 text-amber-600"></i>
              </div>
              <div id="financeModuleScoreVal" class="text-lg font-extrabold text-amber-600 leading-tight">${finScore}<span class="text-xs text-slate-400">/100</span></div>
            </button>
            <div class="flex items-center gap-2 bg-slate-50 border border-slate-200/80 p-2 rounded-xl">
              <span class="text-[11px] font-semibold text-slate-500 pl-1">Hạn mức:</span>
              <input type="number" id="finBudgetInput" value="${financeState.monthlyBudget}" step="100000" min="100000"
                class="privacy-sensitive-input w-28 px-2 py-1 rounded-lg border border-slate-200 text-xs font-bold" />
              <button type="button" onclick="updateFinanceBudget()" class="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold">Lưu</button>
            </div>
          </div>
        </div>

        ${finAlert}

        <!-- Running Balance Chart (First, synced with Health tab layout) -->
        <div class="p-4 sm:p-5 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-3">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <i data-lucide="${balance >= 0 ? 'trending-up' : 'trending-down'}" class="w-4 h-4 ${balance >= 0 ? 'text-emerald-600' : 'text-rose-600'}"></i>
                Biểu đồ biến động số dư
              </h3>
              <span class="kano-help-tip">
                <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả biểu đồ số dư" aria-expanded="false">?</button>
                <span class="kano-help-tip-popover" role="tooltip">Tự động tăng khi thêm khoản thu và giảm khi thêm khoản chi theo trình tự giao dịch.<br /><br />💡 <strong>Mẹo:</strong> Bấm vào nét/mốc của một ngày trên biểu đồ để xem chi tiết giao dịch ngày đó.</span>
              </span>
            </div>
            <div class="flex items-center gap-2 flex-wrap">
              <span id="financeChartCurrentBalanceBadge" class="px-2.5 py-1 rounded-xl text-xs font-extrabold tabular-nums border ${
                balance >= 0
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }">
                Số dư: <span class="privacy-sensitive">${formatVnd(balance)}</span>
                <button type="button" onclick="togglePrivacyMode()"
                  aria-label="Ẩn hoặc hiện số dư và điểm số"
                  aria-pressed="${document.documentElement.classList.contains('privacy-mode') ? 'true' : 'false'}"
                  title="${document.documentElement.classList.contains('privacy-mode') ? 'Đang ẩn số dư & điểm số · Bấm để hiện lại (Alt + P)' : 'Ẩn/làm mờ số dư & điểm số (Alt + P)'}"
                  class="privacy-eye-toggle-btn inline-flex items-center justify-center ml-1 p-0.5 rounded-md hover:bg-black/10 dark:hover:bg-white/10 transition align-middle">
                  <i data-lucide="${document.documentElement.classList.contains('privacy-mode') ? 'eye-off' : 'eye'}" class="w-3.5 h-3.5"></i>
                </button>
              </span>
              ${
                financeState.transactions.length > 0
                  ? `<button type="button" onclick="clearFinanceBalanceChart()" title="Xóa toàn bộ biểu đồ, dòng tiền gần đây và số liệu thu chi"
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 text-[11px] font-bold transition">
                      <i data-lucide="trash-2" class="w-3 h-3"></i>
                      <span>Xóa biểu đồ</span>
                    </button>`
                  : ''
              }
            </div>
          </div>
          ${
            chartTxs.length === 0
              ? `<div class="py-16 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">Thêm giao dịch Thu hoặc Chi mới để xem biểu đồ biến động số dư.</div>`
              : `<div class="relative w-full" style="height: clamp(300px, 42vh, 380px);">
                  <canvas id="financeBalanceCanvas" class="privacy-sensitive-chart"></canvas>
                </div>`
          }
        </div>

        <div class="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 sm:p-3 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 text-xs font-bold text-slate-700">
              <i data-lucide="wallet" class="w-3.5 h-3.5 text-blue-600"></i>
              <span>Tổng thu · Tổng chi · Số dư hiện có</span>
            </div>
            <button type="button" onclick="toggleFinanceKpiStrip()"
              class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-600 transition">
              ${window._financeKpiStripExpanded ? 'Thu gọn ▴' : 'Mở ▾'}
            </button>
          </div>
          ${
            window._financeKpiStripExpanded
              ? `<div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1.5">
                    <div class="flex items-center justify-between gap-1">
                      <span class="text-[11px] font-semibold text-emerald-700">Tổng thu</span>
                      <span class="text-[10px] font-bold text-emerald-700/75">${formatShortDate(todayIso)}</span>
                    </div>
                    <div class="privacy-sensitive text-base sm:text-lg font-extrabold text-emerald-800 leading-tight truncate tabular-nums">${formatVnd(totalIncome)}</div>
                    <div class="pt-1.5 border-t border-emerald-200/70 flex items-center justify-between gap-1 text-[11px]">
                      <span class="font-semibold text-emerald-700/90">Thu hôm nay</span>
                      <strong class="privacy-sensitive font-extrabold text-emerald-700 tabular-nums">+${formatVnd(todayIncome)}</strong>
                    </div>
                  </div>
                  <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-1.5">
                    <div class="flex items-center justify-between gap-1">
                      <span class="text-[11px] font-semibold text-rose-700">Tổng chi</span>
                      <span class="text-[10px] font-bold text-rose-700/75">${formatShortDate(todayIso)}</span>
                    </div>
                    <div class="privacy-sensitive text-base sm:text-lg font-extrabold text-rose-800 leading-tight truncate tabular-nums">${formatVnd(totalExpense)}</div>
                    <div class="pt-1.5 border-t border-rose-200/70 flex items-center justify-between gap-1 text-[11px]">
                      <span class="font-semibold text-rose-700/90">Chi hôm nay</span>
                      <strong class="privacy-sensitive font-extrabold text-rose-700 tabular-nums">-${formatVnd(todayExpense)}</strong>
                    </div>
                  </div>
                  <div class="p-3 rounded-xl bg-blue-50 border border-blue-200 space-y-1.5">
                    <div class="flex items-center justify-between gap-1">
                      <span class="text-[11px] font-semibold text-blue-700">Số dư hiện có</span>
                      <span class="text-[10px] font-bold text-blue-700/80">${todayTxCount} GD hôm nay</span>
                    </div>
                    <div class="privacy-sensitive text-base sm:text-lg font-extrabold ${balance >= 0 ? 'text-blue-900' : 'text-rose-700'} leading-tight truncate tabular-nums">${formatVnd(balance)}</div>
                    <div class="pt-1.5 border-t border-blue-200/70 flex items-center justify-between gap-1 text-[11px]">
                      <span class="font-semibold text-blue-700/90">Chênh lệch hôm nay</span>
                      <strong class="privacy-sensitive font-extrabold ${todayNet >= 0 ? 'text-emerald-700' : 'text-rose-700'} tabular-nums">${todayNet >= 0 ? '+' : '-'}${formatVnd(Math.abs(todayNet))}</strong>
                    </div>
                  </div>
                </div>`
              : ''
          }
        </div>

        <div class="w-full h-4 rounded-full bg-slate-100 overflow-hidden flex shadow-inner">${barSegs}</div>
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5">${catCards}</div>
      </div>

      <!-- Recent Transactions History (Collapsible; click header to expand) -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <button type="button" id="financeTxToggleBtn" onclick="toggleFinanceTxList()"
            aria-expanded="${financeTxListExpanded ? 'true' : 'false'}"
            class="flex items-center justify-between sm:justify-start gap-2.5 text-left group min-w-0 flex-1 py-0.5 rounded-xl focus:outline-none">
            <span class="flex items-center gap-2 min-w-0">
              <i data-lucide="receipt" class="w-4 h-4 text-emerald-600 shrink-0"></i>
              <span class="text-sm sm:text-base font-bold text-slate-900 group-hover:text-blue-700 transition truncate">
                Dòng tiền gần đây (${financeState.transactions.length})
              </span>
            </span>
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 group-hover:bg-blue-50 text-[11px] font-bold text-slate-600 group-hover:text-blue-700 shrink-0 transition">
              <span id="financeTxToggleHint">${financeTxListExpanded ? 'Thu gọn' : 'Bấm để xem'}</span>
              <i id="financeTxToggleChevron" data-lucide="chevron-down" class="w-3.5 h-3.5 transition-transform duration-200 ${financeTxListExpanded ? 'rotate-180' : ''}"></i>
            </span>
          </button>
          <button type="button" onclick="openFinanceAddModal()"
            class="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-bold shadow-sm shadow-blue-600/20 self-start sm:self-auto shrink-0 transition">
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span>Ghi Thu / Chi</span>
          </button>
        </div>
        <div id="financeTxListBody" class="${financeTxListExpanded ? '' : 'hidden'} mt-3.5 pt-3 border-t border-slate-100">
          <div data-smart-scroll class="study-scroll space-y-2.5 max-h-[324px] overflow-y-auto pr-1">${txRows}</div>
        </div>
      </div>
    </div>
  `;
  lucide.createIcons();
  requestAnimationFrame(() => renderFinanceBalanceChart(allCats, balance));
  if (typeof window.renderFinanceSmartToolkit === 'function') {
    window.renderFinanceSmartToolkit();
  }
}

// ============================================================================
// MULTI-TENANT AUTO BANK FINANCE SYNC
// - Personal feed: user_bank_feeds/{uid} (BYO-SePay + iOS Shortcut / MacroDroid)
// - Admin legacy feed: bank_finance_feed (Admin SePay)
// ============================================================================
const BANK_FINANCE_AUTO_KEY = 'kano_sv_bank_auto_finance_v1';
const BANK_FINANCE_SEEN_KEY = 'kano_sv_bank_finance_seen_v1';
const USER_BANK_WEBHOOK_BASE = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/user-bank-webhook';
let bankFinanceFeedRef = null;
let bankFinanceFeedListener = null;
let userBankFeedRef = null;
let userBankFeedListener = null;
let userBankConfigRef = null;
let userBankConfigListener = null;
let userBankWebhookConfig = null; // { enabled, webhookToken, updatedAt }
let userBankGuideTab = 'sepay'; // 'sepay' | 'shortcut'

function isUserEligibleForBankAutoSync() {
  if (typeof window.isCurrentUserSuperAdmin === 'function' && window.isCurrentUserSuperAdmin()) return true;
  if (typeof window.isKanoProActive === 'function' && window.isKanoProActive()) return true;
  return false;
}

function isBankFinanceAutoSyncEnabled() {
  try {
    const raw = localStorage.getItem(BANK_FINANCE_AUTO_KEY);
    return raw === null ? true : raw !== '0';
  } catch (_) {
    return true;
  }
}

function getKanoBankSyncDbAndUser() {
  let db = null;
  let user = null;
  if (typeof window.getKanoFirebaseDb === 'function') {
    db = window.getKanoFirebaseDb();
  }
  if (typeof window.getKanoFirebaseUser === 'function') {
    user = window.getKanoFirebaseUser();
  }
  try {
    if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
      const app = firebase.apps.find((a) => a.name === 'kano-cloud') || firebase.apps[0];
      if (!db && app && typeof app.database === 'function') db = app.database();
      if (!user && app && typeof app.auth === 'function') user = app.auth().currentUser;
    }
  } catch (_) {}
  return { db, user };
}

function generateSecureWebhookToken(len = 28) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = '';
  try {
    const bytes = new Uint8Array(len);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
    return out;
  } catch (_) {
    for (let i = 0; i < len; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
    return out;
  }
}

function buildUserBankWebhookUrl(uid, token) {
  if (!uid || !token) return '';
  return `${USER_BANK_WEBHOOK_BASE}/${encodeURIComponent(uid)}/${encodeURIComponent(token)}`;
}

function detachBankFinanceAutoSync() {
  if (bankFinanceFeedRef && bankFinanceFeedListener) {
    try { bankFinanceFeedRef.off('value', bankFinanceFeedListener); } catch (_) {}
  }
  if (userBankFeedRef && userBankFeedListener) {
    try { userBankFeedRef.off('value', userBankFeedListener); } catch (_) {}
  }
  if (userBankConfigRef && userBankConfigListener) {
    try { userBankConfigRef.off('value', userBankConfigListener); } catch (_) {}
  }
  bankFinanceFeedRef = null;
  bankFinanceFeedListener = null;
  userBankFeedRef = null;
  userBankFeedListener = null;
  userBankConfigRef = null;
  userBankConfigListener = null;
}

function applyBankFeedSnapshotToFinance(val, isInitialBatch) {
  if (!val || typeof val !== 'object') return;

  const txList = Array.isArray(financeState.transactions) ? financeState.transactions : [];
  const existingIds = new Set(txList.map((t) => t && t.id).filter(Boolean));
  const existingBankIds = new Set(txList.map((t) => t && t.bankTxId).filter(Boolean));
  const allCats = typeof getAllFinanceCategories === 'function' ? getAllFinanceCategories() : FINANCE_CATEGORIES;
  const fallbackCat = Object.keys(allCats)[0] || 'essential';

  const items = Object.entries(val)
    .map(([k, v]) => ({ ...(v || {}), id: String(v?.id || k) }))
    .filter((x) => x.id && Number(x.amount) > 0)
    .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));

  let addedCount = 0;
  let lastAdded = null;

  items.forEach((entry) => {
    const detId = `fin_bk_${entry.id}`;
    if (
      existingIds.has(detId) ||
      existingBankIds.has(entry.id) ||
      isSyncDeleted(detId) ||
      isSyncDeleted(entry.id)
    ) {
      return;
    }
    const type = entry.type === 'income' ? 'income' : 'expense';
    const catId = allCats[entry.category] ? entry.category : fallbackCat;
    const txObj = {
      id: detId,
      bankTxId: entry.id,
      source: 'bank_webhook',
      type,
      category: catId,
      title: String(entry.title || (type === 'income' ? 'Nhận chuyển khoản' : 'Chi chuyển khoản')).slice(0, 80),
      amount: Math.round(Number(entry.amount) || 0),
      date: String(entry.date || getOffsetDateStr(0)),
      createdAt: Number(entry.createdAt) || Date.now(),
    };
    financeState.transactions.unshift(txObj);
    existingIds.add(detId);
    existingBankIds.add(entry.id);
    addedCount += 1;
    lastAdded = txObj;
  });

  if (addedCount > 0) {
    saveFinance();
    renderFinanceTab();
    if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
    if (typeof window.refreshKanoActivityTicker === 'function') window.refreshKanoActivityTicker();
    if (!isInitialBatch && lastAdded && typeof showToast === 'function') {
      const sign = lastAdded.type === 'income' ? '+' : '-';
      const label = lastAdded.type === 'income' ? 'thu nhập' : 'chi tiêu';
      showToast(
        addedCount === 1
          ? `🏦 Tự ghi ${label}: ${sign}${formatVnd(lastAdded.amount)} · ${lastAdded.title}`
          : `🏦 Đã tự động ghi ${addedCount} giao dịch ngân hàng vào Tài chính!`
      );
    }
  }
}

function toggleBankFinanceAutoSync() {
  const next = !isBankFinanceAutoSyncEnabled();
  try {
    localStorage.setItem(BANK_FINANCE_AUTO_KEY, next ? '1' : '0');
  } catch (_) {}
  if (next) initBankFinanceAutoSync();
  else detachBankFinanceAutoSync();
  renderFinanceTab();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  if (typeof showToast === 'function') {
    showToast(
      next
        ? '🏦 Đã bật tự động ghi giao dịch ngân hàng vào Tài chính'
        : 'Đã tạm tắt tự động ghi giao dịch ngân hàng'
    );
  }
}

function initBankFinanceAutoSync() {
  if (!isBankFinanceAutoSyncEnabled() || !isUserEligibleForBankAutoSync()) {
    userBankWebhookConfig = null;
    detachBankFinanceAutoSync();
    return;
  }
  const { db, user } = getKanoBankSyncDbAndUser();
  if (!db || !user || !user.uid) {
    userBankWebhookConfig = null;
    detachBankFinanceAutoSync();
    return;
  }

  // 1. Subscribe to personal user_bank_configs/{uid}
  if (!userBankConfigRef) {
    const cfgRef = db.ref(`user_bank_configs/${user.uid}`);
    const cfgListener = (snap) => {
      if (userBankConfigRef !== cfgRef) return;
      const val = snap && typeof snap.val === 'function' ? snap.val() : null;
      userBankWebhookConfig = val && typeof val === 'object' ? val : null;
      if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'finance') {
        renderFinanceTab();
      }
      const modal = document.getElementById('userBankWebhookModal');
      if (modal && !modal.classList.contains('hidden')) {
        renderUserBankWebhookModalBody();
      }
    };
    userBankConfigRef = cfgRef;
    userBankConfigListener = cfgListener;
    cfgRef.on('value', cfgListener, () => {});
  }

  // 2. Subscribe to personal multi-tenant feed: user_bank_feeds/{uid}
  if (!userBankFeedRef) {
    const uRef = db.ref(`user_bank_feeds/${user.uid}`);
    let isInitialUserBatch = true;
    const uListener = (snap) => {
      if (userBankFeedRef !== uRef) return;
      if (!isBankFinanceAutoSyncEnabled()) return;
      const val = snap && typeof snap.val === 'function' ? snap.val() : null;
      applyBankFeedSnapshotToFinance(val, isInitialUserBatch);
      isInitialUserBatch = false;
    };
    userBankFeedRef = uRef;
    userBankFeedListener = uListener;
    uRef.on('value', uListener, () => {});
  }

  // 3. Super Admin also keeps listening to owner's legacy bank_finance_feed
  const isSuperAdmin = typeof window.isCurrentUserSuperAdmin === 'function' && window.isCurrentUserSuperAdmin();
  if (isSuperAdmin && !bankFinanceFeedRef) {
    const ref = db.ref('bank_finance_feed');
    let isInitialBatch = true;
    const listener = (snap) => {
      if (bankFinanceFeedRef !== ref) return;
      if (!isBankFinanceAutoSyncEnabled()) return;
      const val = snap && typeof snap.val === 'function' ? snap.val() : null;
      applyBankFeedSnapshotToFinance(val, isInitialBatch);
      isInitialBatch = false;
    };
    bankFinanceFeedRef = ref;
    bankFinanceFeedListener = listener;
    ref.on('value', listener, () => {});
  }
}

function refreshBankFinanceFeedNow() {
  if (!isBankFinanceAutoSyncEnabled()) return;
  if (userBankFeedRef && userBankFeedListener) {
    const r = userBankFeedRef;
    const l = userBankFeedListener;
    r.once('value').then((snap) => {
      if (userBankFeedRef === r && userBankFeedListener === l) l(snap);
    }).catch(() => {});
  }
  if (bankFinanceFeedRef && bankFinanceFeedListener) {
    const r = bankFinanceFeedRef;
    const l = bankFinanceFeedListener;
    r.once('value').then((snap) => {
      if (bankFinanceFeedRef === r && bankFinanceFeedListener === l) l(snap);
    }).catch(() => {});
  }
}

// ============================================================================
// PERSONAL BANK WEBHOOK SETUP MODAL (BYO-SePay + iOS Shortcut / MacroDroid)
// ============================================================================
async function ensureUserBankWebhookConfig() {
  if (!isUserEligibleForBankAutoSync()) return null;
  const { db, user } = getKanoBankSyncDbAndUser();
  if (!db || !user || !user.uid) return null;
  if (userBankWebhookConfig && userBankWebhookConfig.webhookToken) {
    return userBankWebhookConfig;
  }
  const ref = db.ref(`user_bank_configs/${user.uid}`);
  try {
    const snap = await ref.once('value');
    const existing = snap && typeof snap.val === 'function' ? snap.val() : null;
    if (existing && existing.webhookToken) {
      userBankWebhookConfig = existing;
      return existing;
    }
    const fresh = {
      enabled: true,
      webhookToken: generateSecureWebhookToken(28),
      updatedAt: Date.now(),
    };
    await ref.set(fresh);
    userBankWebhookConfig = fresh;
    return fresh;
  } catch (err) {
    if (typeof showToast === 'function') {
      showToast('Chưa thể tạo cấu hình Webhook (hãy kiểm tra Firebase Rules cho user_bank_configs).', 'error');
    }
    return null;
  }
}

async function toggleUserBankWebhookEnabled() {
  const { db, user } = getKanoBankSyncDbAndUser();
  if (!db || !user || !user.uid) return;
  const current = await ensureUserBankWebhookConfig();
  if (!current) return;
  const nextEnabled = current.enabled === false;
  const updated = { ...current, enabled: nextEnabled, updatedAt: Date.now() };
  try {
    await db.ref(`user_bank_configs/${user.uid}`).set(updated);
    userBankWebhookConfig = updated;
    renderUserBankWebhookModalBody();
    renderFinanceTab();
    if (typeof showToast === 'function') {
      showToast(nextEnabled ? '✅ Đã bật nhận biến động ngân hàng tự động' : '⏸ Đã tạm tắt nhận biến động ngân hàng');
    }
  } catch (_) {
    if (typeof showToast === 'function') showToast('Không thể cập nhật trạng thái Webhook.', 'error');
  }
}

async function rotateUserBankWebhookToken() {
  const { db, user } = getKanoBankSyncDbAndUser();
  if (!db || !user || !user.uid) return;
  const confirmed = window.confirm('Đổi mã bảo mật sẽ vô hiệu hóa đường link Webhook cũ (bạn cần dán link mới vào SePay / Shortcut). Tiếp tục?');
  if (!confirmed) return;
  const updated = {
    enabled: userBankWebhookConfig ? userBankWebhookConfig.enabled !== false : true,
    webhookToken: generateSecureWebhookToken(28),
    updatedAt: Date.now(),
  };
  try {
    await db.ref(`user_bank_configs/${user.uid}`).set(updated);
    userBankWebhookConfig = updated;
    renderUserBankWebhookModalBody();
    if (typeof showToast === 'function') showToast('🔑 Đã tạo mã bảo mật Webhook mới!');
  } catch (_) {
    if (typeof showToast === 'function') showToast('Không thể đổi mã bảo mật.', 'error');
  }
}

async function copyUserBankWebhookUrl() {
  const { user } = getKanoBankSyncDbAndUser();
  const url = buildUserBankWebhookUrl(user?.uid, userBankWebhookConfig?.webhookToken);
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    if (typeof showToast === 'function') showToast('📋 Đã sao chép Link Webhook cá nhân!');
  } catch (_) {
    const input = document.getElementById('userBankWebhookUrlInput');
    if (input) {
      input.select();
      document.execCommand('copy');
      if (typeof showToast === 'function') showToast('📋 Đã sao chép Link Webhook cá nhân!');
    }
  }
}

async function testUserBankWebhook() {
  const { user } = getKanoBankSyncDbAndUser();
  const url = buildUserBankWebhookUrl(user?.uid, userBankWebhookConfig?.webhookToken);
  if (!url) return;
  const btn = document.getElementById('userBankWebhookTestBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Đang gửi thử...';
  }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transferType: 'in',
        transferAmount: 50000,
        content: 'Test tự ghi ngân hàng Kano Sinh Viên',
        gateway: 'Kano Test',
        referenceCode: `TEST_${Date.now()}`,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      refreshBankFinanceFeedNow();
      if (typeof showToast === 'function') {
        showToast('🎉 Gửi thử thành công! Giao dịch +50.000đ đã tự đổ vào Tài chính.');
      }
    } else {
      if (typeof showToast === 'function') {
        showToast(`Lỗi gửi thử: ${data.error || `HTTP ${res.status}`}`, 'error');
      }
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast(`Không thể kết nối Webhook: ${err.message}`, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Gửi thử giao dịch mẫu';
    }
  }
}

function setUserBankGuideTab(tab) {
  userBankGuideTab = tab === 'shortcut' ? 'shortcut' : 'sepay';
  renderUserBankWebhookModalBody();
}

function closeUserBankWebhookModal() {
  const modal = document.getElementById('userBankWebhookModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function renderUserBankWebhookModalBody() {
  const body = document.getElementById('userBankWebhookModalBody');
  if (!body) return;
  const { user } = getKanoBankSyncDbAndUser();

  if (!user || !user.uid) {
    body.innerHTML = `
      <div class="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 space-y-3 text-center">
        <p class="text-xs sm:text-sm font-semibold">Bạn cần đăng nhập tài khoản Kano Pro để cấp đường link Webhook ngân hàng riêng và đồng bộ Realtime.</p>
        <button type="button" onclick="closeUserBankWebhookModal(); if (typeof openFirebaseCloudModal === 'function') openFirebaseCloudModal();"
          class="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition">
          <i data-lucide="log-in" class="w-3.5 h-3.5"></i>
          <span>Đăng nhập ngay</span>
        </button>
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
    return;
  }

  if (!isUserEligibleForBankAutoSync()) {
    body.innerHTML = `
      <div class="p-5 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200/90 text-amber-950 space-y-3.5 text-center">
        <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-extrabold">
          <span>👑 Đặc quyền Kano Pro</span>
        </div>
        <h4 class="text-sm sm:text-base font-extrabold text-slate-900">Tự động ghi biến động ngân hàng 24/7</h4>
        <p class="text-xs text-slate-600 leading-relaxed">
          Cấp <strong>Link Webhook cá nhân riêng biệt</strong> để tự động đổ mọi giao dịch <strong>Thu / Chi</strong> từ <strong>SePay</strong>, <strong>iOS Shortcut</strong> hoặc <strong>Android MacroDroid</strong> (Ngân hàng · MoMo · ZaloPay) thẳng vào biểu đồ Tài chính theo thời gian thực.
        </p>
        <div class="pt-1 flex items-center justify-center gap-2">
          <button type="button" onclick="closeUserBankWebhookModal(); if (typeof openProUpgradeModal === 'function') openProUpgradeModal({ reason: 'bank_auto_sync' });"
            class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold shadow-sm transition">
            <span>👑 Nâng cấp Kano Pro ngay</span>
          </button>
        </div>
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
    return;
  }

  const cfg = userBankWebhookConfig;
  const url = buildUserBankWebhookUrl(user.uid, cfg?.webhookToken);
  const isEnabled = cfg ? cfg.enabled !== false : true;
  const shortcutJson = JSON.stringify({ text: '[Nội dung thông báo ngân hàng / MoMo / ZaloPay]' }, null, 2);

  body.innerHTML = `
    <div class="space-y-4">
      <!-- Status Row -->
      <div class="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full ${isEnabled && url ? 'bg-emerald-500' : 'bg-slate-400'}"></span>
            <span class="text-xs sm:text-sm font-bold text-slate-900">${isEnabled ? 'Đang bật tự động ghi giao dịch' : 'Đang tạm tắt Webhook'}</span>
          </div>
          <p class="text-[11px] text-slate-500 mt-0.5">Dữ liệu lưu riêng theo tài khoản của bạn, không ai khác xem được.</p>
        </div>
        <button type="button" onclick="toggleUserBankWebhookEnabled()"
          class="px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition ${isEnabled ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'bg-emerald-600 hover:bg-emerald-700 text-white'}">
          ${isEnabled ? 'Tạm tắt' : 'Bật lại'}
        </button>
      </div>

      <!-- Personal Webhook URL -->
      <div class="space-y-1.5">
        <label class="text-xs font-bold text-slate-700 flex items-center justify-between gap-2">
          <span>Link Webhook cá nhân của bạn</span>
          <span class="text-[10px] font-semibold text-rose-600">Giữ bí mật link này</span>
        </label>
        <div class="flex items-center gap-2">
          <input id="userBankWebhookUrlInput" type="text" readonly value="${escapeHtml(url || 'Đang khởi tạo mã bảo mật...')}"
            class="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-[11px] font-mono text-slate-700 select-all" />
          <button type="button" onclick="copyUserBankWebhookUrl()" ${url ? '' : 'disabled'}
            class="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0 transition">
            <i data-lucide="copy" class="w-3.5 h-3.5"></i>
            <span>Sao chép</span>
          </button>
        </div>
        <div class="flex items-center justify-between gap-2 pt-1 flex-wrap">
          <button type="button" onclick="rotateUserBankWebhookToken()"
            class="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-rose-600 transition">
            <i data-lucide="refresh-cw" class="w-3 h-3"></i>
            <span>Đổi mã bảo mật mới</span>
          </button>
          <button type="button" id="userBankWebhookTestBtn" onclick="testUserBankWebhook()" ${url && isEnabled ? '' : 'disabled'}
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-[11px] font-bold transition disabled:opacity-50">
            <i data-lucide="send" class="w-3 h-3"></i>
            <span>Gửi thử giao dịch mẫu</span>
          </button>
        </div>
      </div>

      <!-- 2-Method Setup Guide -->
      <div class="space-y-2.5 pt-2 border-t border-slate-100">
        <div class="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70 gap-1">
          <button type="button" onclick="setUserBankGuideTab('sepay')"
            class="px-3 py-1.5 rounded-lg text-xs font-bold transition ${userBankGuideTab === 'sepay' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
            Cách 1 · SePay (Chuẩn nhất)
          </button>
          <button type="button" onclick="setUserBankGuideTab('shortcut')"
            class="px-3 py-1.5 rounded-lg text-xs font-bold transition ${userBankGuideTab === 'shortcut' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
            Cách 2 · Shortcut / MacroDroid
          </button>
        </div>

        ${
          userBankGuideTab === 'sepay'
            ? `<ol class="text-xs text-slate-600 space-y-1.5 list-decimal pl-4 leading-relaxed">
                <li>Tạo tài khoản miễn phí tại <strong>my.sepay.vn</strong> và liên kết tài khoản ngân hàng của bạn (MBBank, Vietcombank, ACB, TPBank, BIDV, Techcombank...).</li>
                <li>Vào mục <strong>Tích hợp Webhooks → Thêm Webhook</strong>, chọn sự kiện <strong>Có tiền vào &amp; Có tiền ra</strong>.</li>
                <li>Dán <strong>Link Webhook cá nhân</strong> ở trên vào ô <em>Gọi đến URL</em>, chọn <em>Kiểu chứng thực: Không cần chứng thực</em> (vì link đã có mã bảo mật riêng) rồi bấm <strong>Lưu</strong>.</li>
              </ol>`
            : `<div class="space-y-2 text-xs text-slate-600 leading-relaxed">
                <p>Không cần đăng ký SePay — dùng <strong>Phím tắt (iOS)</strong> hoặc <strong>MacroDroid (Android)</strong> tự bắt thông báo từ app Ngân hàng / MoMo / ZaloPay và gửi <code>POST</code> JSON về Link Webhook ở trên:</p>
                <pre class="p-2.5 rounded-xl bg-slate-900 text-emerald-300 text-[11px] overflow-x-auto font-mono">${escapeHtml(shortcutJson)}</pre>
                <p class="text-[11px] text-slate-500">Hệ thống sẽ tự nhận diện dấu <strong>+/-</strong>, số tiền VNĐ, tên ngân hàng/ví và tự phân loại vào 4 nhóm (Thiết yếu · Học tập · Dự phòng · Cảm tính).</p>
              </div>`
        }
      </div>
    </div>
  `;
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function openUserBankWebhookModal() {
  let modal = document.getElementById('userBankWebhookModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'userBankWebhookModal';
    modal.className = 'hidden fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs items-end sm:items-center justify-center p-0 sm:p-4';
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeUserBankWebhookModal();
    });
    modal.innerHTML = `
      <div class="modal-sheet w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200/80 shadow-2xl p-5 space-y-4">
        <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <i data-lucide="landmark" class="w-4 h-4"></i>
            </span>
            <h3 class="text-base font-extrabold text-slate-900 truncate">Tự ghi biến động ngân hàng</h3>
          </div>
          <button type="button" onclick="closeUserBankWebhookModal()" aria-label="Đóng"
            class="w-8 h-8 rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center transition">✕</button>
        </div>
        <div id="userBankWebhookModalBody"></div>
      </div>
    `;
    document.body.appendChild(modal);
  }
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  renderUserBankWebhookModalBody();
  await ensureUserBankWebhookConfig();
  renderUserBankWebhookModalBody();
}

window.openUserBankWebhookModal = openUserBankWebhookModal;
window.closeUserBankWebhookModal = closeUserBankWebhookModal;
window.toggleUserBankWebhookEnabled = toggleUserBankWebhookEnabled;
window.rotateUserBankWebhookToken = rotateUserBankWebhookToken;
window.copyUserBankWebhookUrl = copyUserBankWebhookUrl;
window.testUserBankWebhook = testUserBankWebhook;
window.setUserBankGuideTab = setUserBankGuideTab;

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshBankFinanceFeedNow();
  });
  window.addEventListener('focus', refreshBankFinanceFeedNow);
}

window.toggleBankFinanceAutoSync = toggleBankFinanceAutoSync;
window.onKanoAuthChangedForBankFinance = function () {
  userBankWebhookConfig = null;
  detachBankFinanceAutoSync();
  initBankFinanceAutoSync();
  if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'finance') {
    renderFinanceTab();
  }
};

function formatCompactVndAxis(value) {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '')}tr`;
  }
  if (abs >= 1_000) {
    const k = Math.round(abs / 1_000);
    return `${sign}${k}k`;
  }
  return `${sign}${abs}đ`;
}

function renderFinanceBalanceChart(allCats, currentBalance) {
  if (financeBalanceChart) {
    financeBalanceChart.destroy();
    financeBalanceChart = null;
  }
  const canvas = document.getElementById('financeBalanceCanvas');
  const visibleTxs = getVisibleFinanceChartTransactions();
  if (!canvas || typeof Chart === 'undefined' || visibleTxs.length === 0) {
    return;
  }

  const fallbackCatId = getFallbackFinanceCategoryId(allCats);
  const chrono = visibleTxs.sort(compareFinanceTransactionDates).reverse();
  const today = getOffsetDateStr(0);

  const formatFullFinanceDateTime = (isoDate, tsVal) => {
    const datePart = isoDate ? String(isoDate).slice(0, 10).split('-').reverse().join('/') : '';
    const tsNum = Number(tsVal);
    if (tsNum && !Number.isNaN(tsNum)) {
      const d = new Date(tsNum);
      if (!Number.isNaN(d.getTime())) {
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        const mo = String(d.getMonth() + 1).padStart(2, '0');
        const yyyy = d.getFullYear();
        return `${datePart || `${dd}/${mo}/${yyyy}`} · ${hh}:${mm}`;
      }
    }
    return datePart;
  };

  const seenXDates = new Set();
  const points = [
    {
      label: 'Khởi đầu',
      fullDateTime: '',
      balance: 0,
      delta: 0,
      title: 'Mốc khởi đầu',
      categoryName: '',
      type: 'start',
      date: '',
    },
  ];
  let running = 0;
  chrono.forEach((tx, index) => {
    const amt = Math.max(0, Number(tx.amount) || 0);
    const isInc = tx.type === 'income';
    const delta = isInc ? amt : -amt;
    running += delta;
    if (tx.date && tx.date < today) {
      if (chrono[index + 1]?.date !== tx.date) {
        const xLbl = seenXDates.has(tx.date) ? '' : formatShortDate(tx.date);
        seenXDates.add(tx.date);
        points.push({
          label: xLbl,
          fullDateTime: formatFullFinanceDateTime(tx.date, tx.createdAt || tx.updatedAt),
          balance: running,
          title: 'Cuối ngày',
          type: 'closing',
          date: tx.date,
        });
      }
      return;
    }
    const cat = allCats[tx.category] || (fallbackCatId ? allCats[fallbackCatId] : null);
    let xLbl = '';
    if (tx.date) {
      if (!seenXDates.has(tx.date)) {
        seenXDates.add(tx.date);
        xLbl = formatShortDate(tx.date);
      }
    } else {
      xLbl = `#${points.length}`;
    }
    points.push({
      label: xLbl,
      fullDateTime: formatFullFinanceDateTime(tx.date, tx.createdAt || tx.updatedAt),
      balance: running,
      delta,
      title: tx.title || (isInc ? 'Khoản thu' : 'Khoản chi'),
      categoryName: cat ? cat.name : '',
      type: isInc ? 'income' : 'expense',
      date: tx.date || '',
    });
  });

  const dark = typeof isDarkMode === 'function' ? isDarkMode() : false;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.parentElement?.clientHeight || 380);
  if (currentBalance >= 0) {
    grad.addColorStop(0, dark ? 'rgba(16, 185, 129, 0.28)' : 'rgba(16, 185, 129, 0.22)');
    grad.addColorStop(1, 'rgba(16, 185, 129, 0.01)');
  } else {
    grad.addColorStop(0, dark ? 'rgba(244, 63, 94, 0.26)' : 'rgba(244, 63, 94, 0.20)');
    grad.addColorStop(1, 'rgba(244, 63, 94, 0.01)');
  }

  const lastIdx = points.length - 1;
  financeBalanceChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: points.map((p) => p.label),
      datasets: [
        {
          label: 'Số dư',
          data: points.map((p) => p.balance),
          fill: true,
          backgroundColor: grad,
          borderColor: currentBalance >= 0 ? '#10b981' : '#f43f5e',
          borderWidth: 2.5,
          tension: 0.28,
          segment: {
            borderColor: (segCtx) => {
              const y0 = segCtx.p0?.parsed?.y ?? 0;
              const y1 = segCtx.p1?.parsed?.y ?? 0;
              return y1 >= y0 ? '#10b981' : '#f43f5e';
            },
          },
          pointBackgroundColor: points.map((p) =>
            p.type === 'income' ? '#10b981' : p.type === 'expense' ? '#f43f5e' : '#94a3b8'
          ),
          pointBorderColor: dark ? '#0f172a' : '#ffffff',
          pointBorderWidth: points.map((_, i) => (i === lastIdx ? 2.5 : 1.5)),
          pointRadius: points.map((_, i) => (i === lastIdx ? 5.5 : points.length > 20 ? 2.5 : 4)),
          pointHoverRadius: 6.5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      onHover: (event, elements) => {
        if (event?.native?.target) {
          event.native.target.style.cursor = elements.length ? 'pointer' : 'default';
        }
      },
      onClick: (event, _elements, chart) => {
        const hits = chart.getElementsAtEventForMode(event, 'index', { intersect: false }, true);
        if (!hits.length) return;
        const p = points[hits[0].index];
        const targetDate = p?.date || points.find((x) => x.date)?.date || today;
        if (typeof openChartDayDetailModal === 'function') openChartDayDetailModal('finance', targetDate);
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.94)',
          padding: 10,
          cornerRadius: 10,
          callbacks: {
            title: (items) => {
              const p = points[items[0]?.dataIndex ?? 0];
              if (!p) return '';
              if (p.type === 'start') return 'Mốc khởi đầu';
              const dt = p.fullDateTime || (p.date ? formatShortDate(p.date) : '');
              return `${p.title}${dt ? ` (${dt})` : ''}`;
            },
            label: (item) => {
              if (typeof isPrivacyModeEnabled === 'function' && isPrivacyModeEnabled()) {
                return ' 🔒 Đang ẩn (Chế độ Riêng tư)';
              }
              const p = points[item.dataIndex];
              if (!p) return '';
              const lines = [];
              if (p.type === 'income' || p.type === 'expense') {
                const sign = p.delta >= 0 ? '+' : '-';
                lines.push(` Biến động: ${sign}${formatVnd(Math.abs(p.delta))}${p.categoryName ? ` · ${p.categoryName}` : ''}`);
              }
              lines.push(` Số dư: ${formatVnd(p.balance)}`);
              if (p.date) lines.push(' 👆 Bấm để xem giao dịch ngày này');
              return lines;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: dark ? '#94a3b8' : '#64748b',
            font: { size: 10, weight: '600' },
            autoSkip: false,
            maxRotation: 0,
            callback: function (_val, index) {
              return points[index]?.label || '';
            },
          },
        },
        y: {
          grid: {
            color: (gridCtx) =>
              gridCtx.tick?.value === 0
                ? dark ? 'rgba(148, 163, 184, 0.45)' : 'rgba(100, 116, 139, 0.35)'
                : dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.18)',
          },
          ticks: {
            color: dark ? '#94a3b8' : '#64748b',
            font: { size: 10, weight: '600' },
            maxTicksLimit: 5,
            callback: (val) => formatCompactVndAxis(val),
          },
        },
      },
    },
  });
}

// ============================================================================
// MODULE 5: TƯ DUY & THÓI QUEN THÀNH CÔNG (Phẩm chất, Kỷ luật & Phản tư)
// ============================================================================
function toggleHabitToday(habitId) {
  const today = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '';
  const habit = mindsetState.habits.find((h) => h.id === habitId);
  if (!habit) return;
  if (!Array.isArray(habit.dates)) habit.dates = [];

  const idx = habit.dates.indexOf(today);
  if (idx >= 0) {
    habit.dates.splice(idx, 1);
  } else {
    habit.dates.push(today);
    if (typeof triggerHaptic === 'function') triggerHaptic(14);
    if (typeof recordGamificationEvent === 'function') recordGamificationEvent('habit_done');
  }
  saveMindset();
  renderMindsetModule();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
}

function openEditHabitModal(habitId) {
  const habit = mindsetState.habits.find((h) => h.id === habitId);
  const modal = document.getElementById('habitAddModal');
  if (!habit || !modal) return;
  const editEl = document.getElementById('habitEditId');
  if (editEl) editEl.value = habit.id;
  const titleEl = document.getElementById('habitModalTitleText');
  if (titleEl) titleEl.textContent = 'Chỉnh sửa thói quen';
  const submitEl = document.getElementById('habitModalSubmitText');
  if (submitEl) submitEl.textContent = 'Lưu thay đổi';

  const input = document.getElementById('newHabitInput');
  if (input) input.value = habit.title || '';
  const prinInput = document.getElementById('newHabitPrincipleInput');
  if (prinInput) prinInput.value = habit.principle || '';

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => {
    if (input) input.focus();
  }, 60);
  lucide.createIcons();
}

function addNewHabit(e) {
  e.preventDefault();
  const editId = document.getElementById('habitEditId')?.value.trim() || '';
  const input = document.getElementById('newHabitInput');
  const prinInput = document.getElementById('newHabitPrincipleInput');
  const title = input.value.trim();
  const principle = (prinInput ? prinInput.value.trim() : '') || 'Thói quen mới';
  if (!title) return;

  if (editId) {
    const existing = mindsetState.habits.find((h) => h.id === editId);
    if (existing) {
      existing.title = title;
      existing.principle = principle;
    }
    saveMindset();
    e.target.reset();
    if (document.getElementById('habitEditId')) document.getElementById('habitEditId').value = '';
    if (typeof closeHabitAddModal === 'function') closeHabitAddModal();
    renderMindsetModule();
    showToast(`Đã cập nhật thói quen "${title}"!`);
    return;
  }

  mindsetState.habits.unshift({
    id: 'h_' + Date.now(),
    title,
    principle,
    dates: [],
  });
  saveMindset();
  input.value = '';
  if (prinInput) prinInput.value = '';
  if (typeof closeHabitAddModal === 'function') closeHabitAddModal();
  renderMindsetModule();
  showToast('Đã thêm thói quen kỷ luật mới!');
}

function deleteHabit(habitId) {
  if (typeof recordSyncDeletion === 'function') recordSyncDeletion(habitId);
  mindsetState.habits = mindsetState.habits.filter((h) => h.id !== habitId);
  saveMindset();
  renderMindsetModule();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
}

let mindsetReflectionExpanded = true;
let mindsetReflListExpanded = false;
let mindsetHabitsListExpanded = false;
let mindsetHubTab = 'weekly'; // 'weekly' | 'badges'
let mindsetHubExpanded = false;

function toggleMindsetReflectionPanel() {
  renderMindsetModule();
  requestAnimationFrame(() => {
    const inp = document.getElementById('reflectWinInput');
    if (inp) inp.focus();
  });
}

function syncMindsetHubUi() {
  const body = document.getElementById('mindsetHubBody');
  const weeklyBtn = document.getElementById('mindsetHubTabWeekly');
  const badgesBtn = document.getElementById('mindsetHubTabBadges');
  const weeklyPanel = document.getElementById('mindsetHubPanelWeekly');
  const badgesPanel = document.getElementById('mindsetHubPanelBadges');
  const expandBtn = document.getElementById('mindsetHubExpandBtn');
  const expandLabel = document.getElementById('mindsetHubExpandLabel');
  const expandIcon = document.getElementById('mindsetHubExpandIcon');
  const summaryEl = document.getElementById('mindsetHubSummaryText');

  if (body) body.classList.toggle('hidden', !mindsetHubExpanded);
  if (weeklyPanel) weeklyPanel.classList.toggle('hidden', mindsetHubTab !== 'weekly');
  if (badgesPanel) badgesPanel.classList.toggle('hidden', mindsetHubTab !== 'badges');
  if (expandBtn) expandBtn.setAttribute('aria-expanded', mindsetHubExpanded ? 'true' : 'false');
  if (expandLabel) expandLabel.textContent = mindsetHubExpanded ? 'Thu gọn' : 'Mở rộng';
  if (expandIcon) expandIcon.classList.toggle('rotate-180', mindsetHubExpanded);

  if (weeklyBtn) {
    weeklyBtn.className = `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
      mindsetHubTab === 'weekly' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
    }`;
  }
  if (badgesBtn) {
    badgesBtn.className = `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
      mindsetHubTab === 'badges' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
    }`;
  }
  if (summaryEl) {
    const weeksCount = typeof weeklyHistory !== 'undefined' && Array.isArray(weeklyHistory) ? weeklyHistory.length : 0;
    const unlockedCount =
      typeof gamificationState !== 'undefined' && Array.isArray(gamificationState?.unlockedAchievements)
        ? gamificationState.unlockedAchievements.length
        : 0;
    summaryEl.textContent = `${weeksCount} tuần đã chốt · ${unlockedCount} huy hiệu`;
  }
}

function selectMindsetHubTab(tab) {
  const nextTab = tab === 'badges' ? 'badges' : 'weekly';
  if (mindsetHubTab === nextTab && mindsetHubExpanded) {
    mindsetHubExpanded = false;
  } else {
    mindsetHubTab = nextTab;
    mindsetHubExpanded = true;
  }
  syncMindsetHubUi();
}

function toggleMindsetHubExpanded(forceVal) {
  mindsetHubExpanded = typeof forceVal === 'boolean' ? forceVal : !mindsetHubExpanded;
  syncMindsetHubUi();
}

window.toggleMindsetReflectionPanel = toggleMindsetReflectionPanel;
window.selectMindsetHubTab = selectMindsetHubTab;
window.toggleMindsetHubExpanded = toggleMindsetHubExpanded;

function openEditDailyReflection(reflId) {
  const r = mindsetState.reflections.find((item) => item.id === reflId);
  if (!r) return;
  if (!mindsetReflectionExpanded) {
    mindsetReflectionExpanded = true;
    renderMindsetModule();
  }
  const editEl = document.getElementById('reflectEditId');
  const winEl = document.getElementById('reflectWinInput');
  const impEl = document.getElementById('reflectImproveInput');
  const btnEl = document.getElementById('reflectSubmitBtn');
  const cancelEl = document.getElementById('reflectCancelEditBtn');
  if (editEl) editEl.value = r.id;
  if (winEl) winEl.value = r.win || '';
  if (impEl) impEl.value = r.improve || '';
  if (btnEl) btnEl.textContent = 'Lưu chỉnh sửa phản tư';
  if (cancelEl) cancelEl.classList.remove('hidden');
  if (winEl) winEl.focus();
}

function cancelEditDailyReflection() {
  const editEl = document.getElementById('reflectEditId');
  const winEl = document.getElementById('reflectWinInput');
  const impEl = document.getElementById('reflectImproveInput');
  const btnEl = document.getElementById('reflectSubmitBtn');
  const cancelEl = document.getElementById('reflectCancelEditBtn');
  if (editEl) editEl.value = '';
  if (winEl) winEl.value = '';
  if (impEl) impEl.value = '';
  if (btnEl) btnEl.textContent = 'Lưu phản tư (+10 điểm)';
  if (cancelEl) cancelEl.classList.add('hidden');
}

function deleteDailyReflection(reflId) {
  mindsetState.reflections = mindsetState.reflections.filter((item) => item.id !== reflId);
  saveMindset();
  renderMindsetModule();
  showToast('Đã xóa dòng phản tư');
}

function saveDailyReflection(e) {
  e.preventDefault();
  const editId = document.getElementById('reflectEditId')?.value.trim() || '';
  const win = document.getElementById('reflectWinInput').value.trim();
  const improve = document.getElementById('reflectImproveInput').value.trim();
  if (!win && !improve) return;

  if (editId) {
    const existing = mindsetState.reflections.find((item) => item.id === editId);
    if (existing) {
      existing.win = win;
      existing.improve = improve;
    }
    saveMindset();
    e.target.reset();
    renderMindsetModule();
    showToast('Đã cập nhật nhật ký phản tư!');
    return;
  }

  mindsetState.reflections.unshift({
    id: 'r_' + Date.now(),
    date: typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '',
    win,
    improve,
  });
  saveMindset();
  e.target.reset();
  renderMindsetModule();
  if (typeof recordGamificationEvent === 'function') recordGamificationEvent('habit_done');
  showToast('Đã lưu nhật ký phản tư hôm nay!');
}

function renderMindsetModule() {
  const el = document.getElementById('mindsetHabitsContainer');
  if (!el) return;

  const today = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '';
  const doneToday = mindsetState.habits.filter((h) => (h.dates || []).includes(today)).length;
  const discScore = typeof getModuleScore === 'function' ? getModuleScore('discipline') : 45;

  const habitsHtml = mindsetState.habits
    .map((h) => {
      const checked = (h.dates || []).includes(today);
      const count = (h.dates || []).length;
      return `
        <div class="hover-card p-3 rounded-xl border flex items-center justify-between gap-2.5 transition ${
          checked ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-200/80'
        }">
          <label class="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
            <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleHabitToday('${h.id}')"
              class="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 shrink-0" />
            <div class="min-w-0">
              <div class="text-xs sm:text-sm font-bold text-slate-900 ${checked ? 'line-through opacity-75' : ''}">${escapeHtml(h.title)}</div>
              <div class="text-[11px] text-slate-500">${escapeHtml(h.principle)} · Đã giữ ${count} ngày</div>
            </div>
          </label>
          <div class="flex items-center gap-0.5 shrink-0">
            <button type="button" onclick="openEditHabitModal('${h.id}')" title="Chỉnh sửa thói quen"
              class="hover-reveal-inline p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition">
              <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" onclick="deleteHabit('${h.id}')" title="Xóa"
              class="hover-reveal-inline p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
      `;
    })
    .join('');

  const reflHtml =
    mindsetState.reflections.length === 0
      ? `<p class="text-xs text-slate-400 text-center py-3">Chưa có dòng phản tư nào.</p>`
      : mindsetState.reflections
          .slice(0, 6)
          .map(
            (r) => `
            <div class="hover-card p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1">
              <div class="flex items-center justify-between gap-2">
                <div class="font-bold text-blue-600">${formatShortDate(r.date)}</div>
                <div class="flex items-center gap-0.5 shrink-0">
                  <button type="button" onclick="openEditDailyReflection('${r.id}')" title="Chỉnh sửa phản tư"
                    class="hover-reveal-inline p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition">
                    <i data-lucide="pencil" class="w-3 h-3"></i>
                  </button>
                  <button type="button" onclick="deleteDailyReflection('${r.id}')" title="Xóa phản tư"
                    class="hover-reveal-inline p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                    <i data-lucide="trash-2" class="w-3 h-3"></i>
                  </button>
                </div>
              </div>
              ${r.win ? `<p class="text-slate-700"><strong>Điểm sáng:</strong> ${escapeHtml(r.win)}</p>` : ''}
              ${r.improve ? `<p class="text-slate-600"><strong>Cải thiện:</strong> ${escapeHtml(r.improve)}</p>` : ''}
            </div>
          `
          )
          .join('');

  const totalHabits = mindsetState.habits.length;
  const habitPct = totalHabits > 0 ? Math.round((doneToday / totalHabits) * 100) : 0;
  const latestRefl = mindsetState.reflections[0] || null;
  const reflectedToday = Boolean(latestRefl && latestRefl.date === today);
  const reflPreviewLine = latestRefl
    ? `${formatShortDate(latestRefl.date)}: ${escapeHtml((latestRefl.win || latestRefl.improve || '').slice(0, 88))}`
    : 'Hôm nay chưa ghi phản tư · Ghi 2 dòng cuối ngày để nhận +10 điểm';

  el.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
      <div id="mindsetHabitsCard" class="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-3.5">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 mb-1">
              ${escapeHtml(typeof getThemeModuleText === 'function' ? getThemeModuleText('mindsetBadge') : 'Phân hệ 5 · Phẩm chất & Kỷ luật')}
            </span>
            <h3 class="text-base sm:text-lg font-bold text-slate-900">${escapeHtml(typeof getThemeModuleText === 'function' ? getThemeModuleText('mindsetTitle') : 'Thói quen thành công hàng ngày')}</h3>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button type="button" onclick="openScoreGuideModal('discipline')" title="Ấn để xem các hành động giúp tăng điểm Kỷ luật"
              class="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200/80 hover:border-blue-300 text-center transition">
              <div class="text-[10px] font-semibold text-slate-500 flex items-center gap-1">
                <span>${escapeHtml(typeof getThemeAxisLabel === 'function' ? getThemeAxisLabel('discipline') : 'Kỷ luật')}</span>
                <i data-lucide="help-circle" class="w-3.5 h-3.5 text-blue-600"></i>
              </div>
              <div id="mindsetModuleScoreVal" class="text-sm font-extrabold text-blue-600 leading-tight">${discScore}<span class="text-[10px] text-slate-400">/100</span></div>
            </button>
            <span class="px-2.5 py-1 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 tabular-nums">${doneToday}/${totalHabits}</span>
            <button type="button" onclick="openHabitAddModal()"
              class="inline-flex items-center gap-1 min-h-[34px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span class="hidden sm:inline">Thêm thói quen</span>
            </button>
          </div>
        </div>

        <div class="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
          <div class="h-full rounded-full bg-emerald-500 transition-all duration-300" style="width:${habitPct}%"></div>
        </div>

        <div class="kano-clamp-wrap">
          <div id="mindsetHabitsList" class="study-scroll space-y-2 pr-1">${habitsHtml}</div>
          <div id="mindsetHabitsFade" class="kano-clamp-fade hidden"></div>
        </div>
        <button type="button" id="mindsetHabitsExpandBtn" onclick="toggleMindsetHabitsListExpand()" class="kano-expand-toggle-btn hidden">
          <span>Xem thêm</span>
          <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
        </button>
      </div>

      <div id="mindsetReflectionCard" class="kano-sticky-side lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3">
        <div id="mindsetReflHeader" class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <i data-lucide="feather" class="w-4 h-4 text-blue-600 shrink-0"></i>
            <h3 class="text-sm sm:text-base font-bold text-slate-900 truncate">Phản tư 2 phút cuối ngày</h3>
            ${reflectedToday ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700 shrink-0">Đã ghi ✓</span>' : ''}
          </div>
          ${mindsetState.reflections.length > 0 ? `<span class="text-[11px] font-bold text-slate-400 tabular-nums shrink-0">${mindsetState.reflections.length} mục</span>` : ''}
        </div>

        <form id="mindsetReflForm" onsubmit="saveDailyReflection(event)" class="space-y-2.5 pt-1">
          <input type="hidden" id="reflectEditId" value="" />
          <input type="text" id="reflectWinInput" placeholder="1 việc làm tốt nhất hôm nay..."
            class="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-xs" />
          <input type="text" id="reflectImproveInput" placeholder="1 điều nhỏ cần cải thiện ngày mai..."
            class="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-xs" />
          <div class="flex items-center gap-2">
            <button type="submit" id="reflectSubmitBtn" class="flex-1 min-h-[40px] py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">
              Lưu phản tư (+10 điểm)
            </button>
            <button type="button" id="reflectCancelEditBtn" onclick="cancelEditDailyReflection()"
              class="hidden min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold transition">
              Hủy
            </button>
          </div>
        </form>
        ${
          mindsetState.reflections.length > 0
            ? `<div class="kano-clamp-wrap pt-1">
                 <div id="mindsetReflList" class="study-scroll space-y-2 pr-1">${reflHtml}</div>
                 <div id="mindsetReflFade" class="kano-clamp-fade hidden"></div>
               </div>
               <button type="button" id="mindsetReflExpandBtn" onclick="toggleMindsetReflListExpand()" class="kano-expand-toggle-btn hidden">
                 <span>Xem thêm</span>
                 <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
               </button>`
            : ''
        }
      </div>
    </div>
  `;
  syncMindsetHubUi();
  lucide.createIcons();
  requestAnimationFrame(() => {
    syncMindsetHabitsClamp();
    if (mindsetState.reflections.length > 0) {
      syncMindsetReflectionClamp();
    }
  });
}

function syncMindsetHabitsClamp() {
  const listEl = document.getElementById('mindsetHabitsList');
  const fadeEl = document.getElementById('mindsetHabitsFade');
  const btnEl = document.getElementById('mindsetHabitsExpandBtn');
  if (!listEl || !fadeEl || !btnEl) return;

  const targetH = 360;
  listEl.style.maxHeight = 'none';
  listEl.style.overflow = 'visible';
  const fullH = listEl.scrollHeight;
  const needsClamp = fullH > targetH + 10;

  if (!needsClamp) {
    fadeEl.classList.add('hidden');
    btnEl.classList.add('hidden');
    return;
  }

  btnEl.classList.remove('hidden');
  if (mindsetHabitsListExpanded) {
    listEl.style.maxHeight = `${Math.round(targetH * 1.5)}px`;
    listEl.style.overflowY = 'auto';
    fadeEl.classList.add('hidden');
    btnEl.innerHTML = '<span>Thu gọn</span><i data-lucide="chevron-up" class="w-3.5 h-3.5"></i>';
  } else {
    listEl.style.maxHeight = `${targetH}px`;
    listEl.scrollTop = 0;
    listEl.style.overflow = 'hidden';
    fadeEl.classList.remove('hidden');
    btnEl.innerHTML = '<span>Xem thêm</span><i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>';
  }
  if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
    try { lucide.createIcons(); } catch (_) {}
  }
}
window.toggleMindsetHabitsListExpand = () => {
  mindsetHabitsListExpanded = !mindsetHabitsListExpanded;
  syncMindsetHabitsClamp();
  if (mindsetState.reflections.length > 0) syncMindsetReflectionClamp();
};

function syncMindsetReflectionClamp() {
  const habitsCard = document.getElementById('mindsetHabitsCard');
  const reflCard = document.getElementById('mindsetReflectionCard');
  const headerEl = document.getElementById('mindsetReflHeader');
  const formEl = document.getElementById('mindsetReflForm');
  const listEl = document.getElementById('mindsetReflList');
  const fadeEl = document.getElementById('mindsetReflFade');
  const btnEl = document.getElementById('mindsetReflExpandBtn');
  if (!reflCard || !listEl || !fadeEl || !btnEl) return;

  const habitsListEl = document.getElementById('mindsetHabitsList');
  const habitsExtraH =
    mindsetHabitsListExpanded && habitsListEl
      ? Math.max(0, Math.round(habitsListEl.getBoundingClientRect().height) - 360)
      : 0;
  const baseSiblingH = habitsCard ? Math.round(habitsCard.getBoundingClientRect().height) - habitsExtraH : 440;
  const headerH = headerEl ? Math.round(headerEl.getBoundingClientRect().height) : 36;
  const formH = formEl ? Math.round(formEl.getBoundingClientRect().height) : 144;
  // Base collapsed height matches #mindsetHabitsCard; expanded adds +0.5x height with scroll
  const targetListH = Math.max(96, baseSiblingH - headerH - formH - 110);

  listEl.style.maxHeight = 'none';
  listEl.style.overflow = 'visible';
  const fullH = listEl.scrollHeight;
  const needsClamp = fullH > targetListH + 10;

  if (!needsClamp) {
    fadeEl.classList.add('hidden');
    btnEl.classList.add('hidden');
    return;
  }

  btnEl.classList.remove('hidden');
  if (mindsetReflListExpanded) {
    listEl.style.maxHeight = `${Math.round(targetListH * 1.5)}px`;
    listEl.style.overflowY = 'auto';
    fadeEl.classList.add('hidden');
    btnEl.innerHTML = '<span>Thu gọn</span><i data-lucide="chevron-up" class="w-3.5 h-3.5"></i>';
  } else {
    listEl.style.maxHeight = `${targetListH}px`;
    listEl.scrollTop = 0;
    listEl.style.overflow = 'hidden';
    fadeEl.classList.remove('hidden');
    btnEl.innerHTML = '<span>Xem thêm</span><i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>';
  }
  if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
    try { lucide.createIcons(); } catch (_) {}
  }
}
window.toggleMindsetReflListExpand = () => {
  mindsetReflListExpanded = !mindsetReflListExpanded;
  syncMindsetReflectionClamp();
};
