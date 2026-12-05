// ============================================================================
// KANO SINH VIÊN — LIFE MODULES (3: SỨC KHỎE, 4: TÀI CHÍNH, 5: TƯ DUY & THÓI QUEN)
// Syncs with localStorage, 10 Themes, Gamification XP & JSON Backup
// ============================================================================

const HEALTH_KEY = 'kano_sv_health_v1';
const FINANCE_KEY = 'kano_sv_finance_v1';
const MINDSET_KEY = 'kano_sv_mindset_v1';
const TIMETABLE_KEY = 'kano_sv_timetable_v1';
const TIMETABLE_WEEKS_KEY = 'kano_sv_timetable_weeks_v1';
const TIMETABLE_SEMESTER_KEY = 'kano_sv_timetable_semester_v1';

// Default States
let timetableState = [];
let timetableWeeks = {}; // { 'YYYY-MM-DD' (Monday): [classes...] }
let timetableSemesterState = { semesterLabel: 'Học kỳ hiện tại', rows: [] };
let timetableViewMode = 'weekly'; // 'weekly' | 'semester'
let timetableSemesterStatusFilter = 'all'; // 'all' | 'locked' | 'pending'
let selectedTimetableWeekStart = '';
let selectedTimetableDay = null; // null = auto-init (0 on desktop, -1 today on mobile); 0=All, -1=Today, -2=Tomorrow, 2..8=T2..CN
let healthState = {
  date: '',
  sleepHours: 0,
  waterCups: 0,
  waterGoal: 8,
  exerciseMins: 0,
  exerciseGoal: 30,
  energyLevel: 0, // 0..5
  rewardedToday: false,
  customMetrics: [], // [{ id, name, unit, goal, step, value, color }]
};

let financeState = {
  monthlyBudget: 3500000,
  transactions: [],
  customCategories: [], // [{ id, name, target, color }]
};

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
  Object.keys(FINANCE_CATEGORIES).forEach((k) => {
    merged[k] = { ...FINANCE_CATEGORIES[k], isCustom: false };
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
    };
  });
  return merged;
}

function populateFinanceCategorySelect(selectedVal) {
  const sel = document.getElementById('finCategorySelect');
  if (!sel) return;
  const current = selectedVal !== undefined ? selectedVal : sel.value || 'essential';
  const allCats = getAllFinanceCategories();
  const defaultDots = { essential: '🔴', invest: '🔵', saving: '🟢', impulse: '⚪' };
  sel.innerHTML = Object.keys(allCats)
    .map((cid) => {
      const c = allCats[cid];
      const dot = c.dot || defaultDots[cid] || '🟣';
      const targetTxt = cid === 'impulse' ? `≤${c.target}%` : `${c.target}%`;
      return `<option value="${escapeHtml(cid)}">${dot} ${escapeHtml(c.name)} (${targetTxt})</option>`;
    })
    .join('');
  sel.value = allCats[current] ? current : 'essential';
}

let mindsetState = {
  habits: [],
  reflections: [],
};

const FINANCE_CATEGORIES = {
  essential: {
    name: 'Thiết yếu (Sống còn)',
    target: 50,
    barBg: 'bg-orange-500',
    badgeBg: 'bg-orange-100 text-orange-800',
    bgSoft: 'bg-orange-50',
    borderSoft: 'border-orange-200',
    textDark: 'text-orange-800',
  },
  invest: {
    name: 'Học tập & Công cụ (Tích lũy)',
    target: 20,
    barBg: 'bg-blue-600',
    badgeBg: 'bg-blue-100 text-blue-800',
    bgSoft: 'bg-blue-50',
    borderSoft: 'border-blue-200',
    textDark: 'text-blue-800',
  },
  saving: {
    name: 'Tiết kiệm / Dự phòng (Đột phá)',
    target: 20,
    barBg: 'bg-emerald-500',
    badgeBg: 'bg-emerald-100 text-emerald-800',
    bgSoft: 'bg-emerald-50',
    borderSoft: 'border-emerald-200',
    textDark: 'text-emerald-800',
  },
  impulse: {
    name: 'Cảm tính / Lãng phí',
    target: 10,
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
      if (parsed.date === today) {
        healthState = {
          ...healthState,
          ...parsed,
          customMetrics: Array.isArray(parsed.customMetrics) ? parsed.customMetrics : [],
        };
      } else {
        // New day reset for all daily counters while keeping goals & custom categories (starts from 0/100)
        const preservedCustom = Array.isArray(parsed.customMetrics)
          ? parsed.customMetrics.map((m) => ({ ...m, value: 0 }))
          : [];
        healthState = {
          ...healthState,
          date: today,
          sleepHours: 0,
          waterCups: 0,
          exerciseMins: 0,
          energyLevel: 0,
          rewardedToday: false,
          waterGoal: parsed.waterGoal || 8,
          exerciseGoal: parsed.exerciseGoal || 30,
          customMetrics: preservedCustom,
        };
      }
    } else {
      healthState.date = today;
    }
  } catch (err) {
    healthState.date = today;
  }

  try {
    const rawF = localStorage.getItem(FINANCE_KEY);
    if (rawF) {
      const parsedF = JSON.parse(rawF);
      financeState = {
        ...financeState,
        ...parsedF,
        customCategories: Array.isArray(parsedF.customCategories) ? parsedF.customCategories : [],
      };
    } else {
      financeState.transactions = getDefaultFinanceTransactions();
      financeState.customCategories = [];
    }
  } catch (err) {
    financeState.transactions = getDefaultFinanceTransactions();
    financeState.customCategories = [];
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

function setTimetableViewMode(mode) {
  timetableViewMode = mode === 'semester' ? 'semester' : 'weekly';
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
  renderTimetableView();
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
  timetableState = timetableState.filter((c) => c.id !== id);
  saveTimetable();
  renderTimetableView();
  showToast('Đã xóa tiết học khỏi thời khóa biểu');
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
            <option value="8" ${preDay === 8 ? 'selected' : ''}>Chủ Nhật</option>
            <option value="2" ${preDay === 2 ? 'selected' : ''}>Thứ 2</option>
            <option value="3" ${preDay === 3 ? 'selected' : ''}>Thứ 3</option>
            <option value="4" ${preDay === 4 ? 'selected' : ''}>Thứ 4</option>
            <option value="5" ${preDay === 5 ? 'selected' : ''}>Thứ 5</option>
            <option value="6" ${preDay === 6 ? 'selected' : ''}>Thứ 6</option>
            <option value="7" ${preDay === 7 ? 'selected' : ''}>Thứ 7</option>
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

  const days = [2, 3, 4, 5, 6, 7, 8];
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
  const weekdayPillsHtml = days
    .map((d) => ({ d, label: d === 8 ? 'CN' : `T${d}`, isToday: isViewingCurrentWeek && d === todayNum }))
    .map(renderDayPillBtn)
    .join('');

  const daysToShow =
    selectedTimetableDay === 0 || (!isViewingCurrentWeek && (selectedTimetableDay === -1 || selectedTimetableDay === -2))
      ? days
      : selectedTimetableDay === -1
      ? [todayNum]
      : selectedTimetableDay === -2
      ? [tomorrowNum]
      : [selectedTimetableDay];

  const columnsHtml = daysToShow
    .map((d) => {
      const colDateIso = addDaysToIso(selectedTimetableWeekStart, d - 2);
      const colDateShort = formatIsoVnShort(colDateIso);
      const isToday = colDateIso === todayIso;
      const isTomorrow = colDateIso === tomorrowIso;
      const items = timetableState
        .filter((c) => Number(c.day) === d)
        .sort((a, b) => (a.start || '').localeCompare(b.start || ''));

      const cards =
        items.length === 0
          ? `<div class="py-4 px-3 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50 space-y-2">
              <div class="text-xs text-slate-500">Trống lịch — thích hợp để tự học</div>
              <button type="button" onclick="openTimetableAddModal(${d})"
                class="inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 text-xs font-bold transition">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>Tự thêm lịch học</span>
              </button>
            </div>`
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
                    <h4 class="text-sm font-bold text-slate-900 leading-snug">${escapeHtml(c.subject)}</h4>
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
        <div class="rounded-2xl border p-3.5 space-y-2.5 ${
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
          <div data-smart-scroll class="study-scroll vp-scroll-main space-y-2">${cards}</div>
        </div>
      `;
    })
    .join('');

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
    : `<div class="grid grid-cols-1 ${selectedTimetableDay === 0 ? 'md:grid-cols-2 xl:grid-cols-3' : ''} gap-4 items-start">
        ${columnsHtml}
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
              ${hutechSyncBadge}
            </div>
            <p class="text-xs text-slate-500 mt-0.5">Hỗ trợ nhiều tuần, xem TKB học kỳ 12 cột, tự đánh dấu tiết đang học &amp; đồng bộ sang Kanban / Tự học.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
            <button type="button" onclick="openTimetableQrSyncModal()"
              title="Tạo Mã QR, bật Camera quét QR hoặc dán link để đồng bộ TKB giữa máy tính và điện thoại"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-xs font-bold transition">
              <i data-lucide="qr-code" class="w-3.5 h-3.5"></i>
              <span>Đồng bộ QR</span>
            </button>
            <button type="button" onclick="openHutechTimetablePortal()"
              title="Mở Học vụ điện tử HUTECH để đồng bộ TKB qua Extension"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold transition">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
              <span>Đồng bộ HUTECH</span>
            </button>
            <button type="button" onclick="openTimetableAddModal()"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-bold shadow-sm shadow-blue-600/20 transition">
              <i data-lucide="plus" class="w-4 h-4"></i>
              <span>Thêm lịch học</span>
            </button>
          </div>
        </div>

        <!-- View Mode Switcher: Xem TKB Tuần / Xem TKB Học kỳ -->
        <div class="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
          <div class="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70 gap-1">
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
              ? `<div class="flex items-center gap-1.5 w-full lg:w-auto justify-end shrink-0">
                  <button type="button" onclick="goToCurrentTimetableWeek()"
                    ${isViewingCurrentWeek ? 'disabled' : ''}
                    title="Quay về tuần hiện tại"
                    class="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-extrabold transition shrink-0 ${
                      isViewingCurrentWeek
                        ? 'bg-slate-100 text-slate-400 cursor-default'
                        : 'bg-purple-600 hover:bg-purple-700 text-white shadow-xs shadow-purple-600/20 active:scale-[0.98]'
                    }">
                    <i data-lucide="calendar-check" class="w-3.5 h-3.5"></i>
                    <span>Tuần hiện tại</span>
                  </button>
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
            ? `<!-- 2-Row Day Filter: Row 1 (Cả tuần / Hôm nay / Ngày mai) -> xuống dòng -> Row 2 (T2..CN) -->
              <div class="space-y-1.5 pt-2 border-t border-slate-100">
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

const TIMETABLE_SYNC_META_KEY = 'kano_sv_timetable_sync_v1';
let timetableSyncListenerBound = false;

function openHutechTimetablePortal() {
  window.open('https://hocvudientu.hutech.edu.vn/sinh-vien/thoi-khoa-bieu', '_blank', 'noopener');
  if (typeof showToast === 'function') {
    showToast('Mở trang TKB HUTECH — bấm nút "Đồng bộ TKB → Kano" ở góc phải (cài Extension trong thư mục hutech-extension).');
  }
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
      if (!event || !event.data || event.data.type !== 'KANO_IMPORT_TIMETABLE') return;
      importTimetableFromHutechPayload(event.data.payload);
    });
    window.addEventListener('hashchange', checkTimetableHashImport);
  }
  checkTimetableHashImport();
}

function saveHealth() {
  try { localStorage.setItem(HEALTH_KEY, JSON.stringify(healthState)); } catch (e) {}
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
function updateHealthMetric(key, val) {
  const today = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '';
  if (today && healthState.date !== today) {
    healthState.date = today;
  }
  const num = Number(val);
  if (key === 'sleepHours') healthState.sleepHours = Math.max(0, Math.min(14, num));
  if (key === 'waterCups') healthState.waterCups = Math.max(0, Math.min(20, num));
  if (key === 'exerciseMins') healthState.exerciseMins = Math.max(0, Math.min(240, num));
  if (key === 'energyLevel') healthState.energyLevel = Math.max(1, Math.min(5, num));

  if (typeof triggerHaptic === 'function') triggerHaptic(10);

  // Reward once per day when ALL current health categories (3 core + custom) hit 100%
  const customList = Array.isArray(healthState.customMetrics) ? healthState.customMetrics : [];
  const allCustomMet = customList.every((m) => (Number(m.value) || 0) >= Math.max(1, Number(m.goal) || 1));
  const allMet =
    healthState.sleepHours >= 7 &&
    healthState.waterCups >= healthState.waterGoal &&
    healthState.exerciseMins >= healthState.exerciseGoal &&
    allCustomMet;

  if (allMet && !healthState.rewardedToday) {
    healthState.rewardedToday = true;
    if (typeof recordGamificationEvent === 'function') {
      recordGamificationEvent('health_goal');
    }
  }

  saveHealth();
  renderHealthTab();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
}

function openHealthCategoryModal(editId = '') {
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

  if (existing) {
    if (editEl) editEl.value = existing.id;
    if (titleEl) titleEl.textContent = 'Chỉnh sửa danh mục Sức khỏe';
    if (submitEl) submitEl.textContent = 'Lưu thay đổi';
    document.getElementById('healthCatNameInput').value = existing.name || '';
    document.getElementById('healthCatUnitInput').value = existing.unit || 'phút';
    document.getElementById('healthCatGoalInput').value = existing.goal || 15;
    document.getElementById('healthCatStepInput').value = existing.step || 5;
    document.getElementById('healthCatColorSelect').value = existing.color || 'emerald';
  } else {
    if (editEl) editEl.value = '';
    if (titleEl) titleEl.textContent = 'Thêm danh mục Sức khỏe';
    if (submitEl) submitEl.textContent = 'Thêm danh mục';
    document.getElementById('healthCatUnitInput').value = 'phút';
    document.getElementById('healthCatGoalInput').value = 15;
    document.getElementById('healthCatStepInput').value = 5;
    document.getElementById('healthCatColorSelect').value = 'emerald';
  }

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

function fillHealthCatPreset(name, unit, goal, step, color) {
  const nEl = document.getElementById('healthCatNameInput');
  const uEl = document.getElementById('healthCatUnitInput');
  const gEl = document.getElementById('healthCatGoalInput');
  const sEl = document.getElementById('healthCatStepInput');
  const cEl = document.getElementById('healthCatColorSelect');
  if (nEl) nEl.value = name;
  if (uEl) uEl.value = unit;
  if (gEl) gEl.value = goal;
  if (sEl) sEl.value = step;
  if (cEl) cEl.value = color;
}

function saveHealthCategory(e) {
  e.preventDefault();
  const editId = document.getElementById('healthCatEditId')?.value.trim() || '';
  const name = document.getElementById('healthCatNameInput')?.value.trim() || '';
  const unit = document.getElementById('healthCatUnitInput')?.value.trim() || 'lần';
  const goal = Math.max(1, parseInt(document.getElementById('healthCatGoalInput')?.value, 10) || 1);
  const step = Math.max(1, parseInt(document.getElementById('healthCatStepInput')?.value, 10) || 1);
  const color = document.getElementById('healthCatColorSelect')?.value || 'emerald';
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
    }
    showToast(`Đã cập nhật danh mục "${name}"`);
  } else {
    healthState.customMetrics.push({
      id: 'hm_' + Date.now(),
      name,
      unit,
      goal,
      step,
      value: 0,
      color,
    });
    showToast(`Đã thêm danh mục sức khỏe "${name}"`);
  }

  saveHealth();
  closeHealthCategoryModal();
  renderHealthTab();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
}

function updateCustomHealthMetric(id, delta) {
  const today = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '';
  if (today && healthState.date !== today) {
    healthState.date = today;
  }
  if (!Array.isArray(healthState.customMetrics)) return;
  const item = healthState.customMetrics.find((m) => m.id === id);
  if (!item) return;
  const maxVal = Math.max(item.goal * 5, item.step * 20, 100);
  item.value = Math.max(0, Math.min(maxVal, (Number(item.value) || 0) + Number(delta)));
  if (typeof triggerHaptic === 'function') triggerHaptic(10);

  const customList = Array.isArray(healthState.customMetrics) ? healthState.customMetrics : [];
  const allCustomMet = customList.every((m) => (Number(m.value) || 0) >= Math.max(1, Number(m.goal) || 1));
  const allMet =
    healthState.sleepHours >= 7 &&
    healthState.waterCups >= healthState.waterGoal &&
    healthState.exerciseMins >= healthState.exerciseGoal &&
    allCustomMet;
  if (allMet && !healthState.rewardedToday) {
    healthState.rewardedToday = true;
    if (typeof recordGamificationEvent === 'function') {
      recordGamificationEvent('health_goal');
    }
  }

  saveHealth();
  renderHealthTab();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
}

function deleteHealthCategory(id) {
  if (!Array.isArray(healthState.customMetrics)) return;
  const item = healthState.customMetrics.find((m) => m.id === id);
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

  const customList = Array.isArray(healthState.customMetrics) ? healthState.customMetrics : [];
  const totalHealthCats = 3 + customList.length;
  const waterPct = Math.min(100, Math.round((healthState.waterCups / healthState.waterGoal) * 100));
  const exPct = Math.min(100, Math.round((healthState.exerciseMins / healthState.exerciseGoal) * 100));
  const score =
    typeof computeHealthModuleScore === 'function'
      ? computeHealthModuleScore()
      : Math.min(
          100,
          Math.round(
            (([
              Math.min(1, Math.max(0, healthState.sleepHours) / 7),
              waterPct / 100,
              exPct / 100,
              ...customList.map((m) => Math.min(1, (Number(m.value) || 0) / Math.max(1, Number(m.goal) || 1))),
            ].reduce((a, b) => a + b, 0)) / totalHealthCats) * 100
          )
        );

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
  if (healthState.sleepHours < 6) {
    alertHtml = `
      <div class="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm">
        <i data-lucide="alert-triangle" class="w-4 h-4 shrink-0 mt-0.5"></i>
        <div><strong>Cảnh báo Phản tác dụng:</strong> Bạn ngủ dưới 6 giờ hôm nay. Khả năng ghi nhớ Active Recall giảm mạnh — hãy ưu tiên ngủ bù sớm 30–60 phút tối nay thay vì cố thức khuya!</div>
      </div>
    `;
  } else if (score >= 85) {
    alertHtml = `
      <div class="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm">
        <i data-lucide="sparkles" class="w-4 h-4 shrink-0 mt-0.5"></i>
        <div><strong>Thể chất sung mãn (${score}/100):</strong> Nền tảng năng lượng hôm nay rất tốt để bạn giải quyết các nhiệm vụ <strong>Tích lũy &amp; Đột phá</strong>.</div>
      </div>
    `;
  } else {
    alertHtml = `
      <div class="flex items-start gap-2.5 p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs sm:text-sm">
        <i data-lucide="heart-pulse" class="w-4 h-4 shrink-0 mt-0.5"></i>
        <div><strong>Điểm thể chất hôm nay: ${score}/100.</strong> Chia đều trên <strong>${totalHealthCats} danh mục</strong> hiện có — hoàn thành đủ mục tiêu tất cả các mục để đạt <strong>100/100 điểm</strong> (+25 điểm thưởng)!</div>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 mb-1.5">
            <i data-lucide="activity" class="w-3.5 h-3.5"></i>
            ${escapeHtml(typeof getThemeModuleText === 'function' ? getThemeModuleText('healthBadge') : 'Phân hệ 3 · Thể chất & Năng lượng')}
          </span>
          <h2 class="text-base sm:text-xl font-bold text-slate-900">${escapeHtml(typeof getThemeModuleText === 'function' ? getThemeModuleText('healthTitle') : 'Quản lý Sức khỏe & Phục hồi')}</h2>
          <p class="text-xs sm:text-sm text-slate-500 mt-0.5">
            Sức khỏe là nhóm <strong>Sống còn</strong> gốc rễ — giữ năng lượng ổn định giúp hiệu suất học tập tăng gấp đôi.
          </p>
        </div>
        <div class="flex items-center gap-2.5 flex-wrap self-start sm:self-auto shrink-0">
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

      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <!-- Sleep Card -->
        <div class="p-4 rounded-2xl bg-indigo-50/50 border border-indigo-200/80 space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold text-indigo-800 flex items-center gap-1.5">
              <i data-lucide="moon" class="w-4 h-4"></i> Giấc ngủ hôm qua
            </span>
            <span class="text-sm font-extrabold text-slate-900">${healthState.sleepHours} giờ</span>
          </div>
          <input type="range" min="3" max="11" step="0.5" value="${healthState.sleepHours}"
            onchange="updateHealthMetric('sleepHours', this.value)" class="w-full" />
          <div class="flex justify-between text-[11px] text-slate-500 font-medium">
            <span>3h (Thiếu)</span>
            <span>7–8h (Chuẩn)</span>
            <span>11h</span>
          </div>
        </div>

        <!-- Water Card -->
        <div class="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold text-blue-800 flex items-center gap-1.5">
              <i data-lucide="droplets" class="w-4 h-4"></i> Nước uống
            </span>
            <span class="text-sm font-extrabold text-slate-900">${healthState.waterCups} / ${healthState.waterGoal} ly</span>
          </div>
          <div class="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
            <div class="h-full bg-blue-600 rounded-full transition-all duration-300" style="width:${waterPct}%"></div>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" onclick="updateHealthMetric('waterCups', ${healthState.waterCups - 1})"
              class="min-h-[36px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100">-1</button>
            <button type="button" onclick="updateHealthMetric('waterCups', ${healthState.waterCups + 1})"
              class="flex-1 min-h-[36px] px-3 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700">+1 ly nước (250ml)</button>
          </div>
        </div>

        <!-- Exercise Card -->
        <div class="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold text-emerald-800 flex items-center gap-1.5">
              <i data-lucide="dumbbell" class="w-4 h-4"></i> Vận động
            </span>
            <span class="text-sm font-extrabold text-slate-900">${healthState.exerciseMins} / ${healthState.exerciseGoal} phút</span>
          </div>
          <div class="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
            <div class="h-full bg-emerald-500 rounded-full transition-all duration-300" style="width:${exPct}%"></div>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" onclick="updateHealthMetric('exerciseMins', ${healthState.exerciseMins + 15})"
              class="flex-1 min-h-[36px] px-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">+15p</button>
            <button type="button" onclick="updateHealthMetric('exerciseMins', ${healthState.exerciseMins + 30})"
              class="flex-1 min-h-[36px] px-2.5 rounded-xl bg-white border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100">+30p</button>
          </div>
        </div>

        ${(Array.isArray(healthState.customMetrics) ? healthState.customMetrics : [])
          .map((m) => {
            const pal = CUSTOM_MODULE_COLOR_PALETTE[m.color] || CUSTOM_MODULE_COLOR_PALETTE.emerald;
            const curVal = Number(m.value) || 0;
            const goalVal = Math.max(1, Number(m.goal) || 1);
            const stepVal = Math.max(1, Number(m.step) || 1);
            const pct = Math.min(100, Math.round((curVal / goalVal) * 100));
            return `
              <div class="hover-card p-4 rounded-2xl ${pal.bgSoft} border ${pal.borderSoft} space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs font-extrabold ${pal.textDark} flex items-center gap-1.5 min-w-0 truncate">
                    <i data-lucide="sparkles" class="w-4 h-4 shrink-0"></i>
                    <span class="truncate">${escapeHtml(m.name)}</span>
                  </span>
                  <div class="flex items-center gap-1 shrink-0">
                    <span class="text-sm font-extrabold text-slate-900 mr-0.5">${curVal} / ${goalVal} ${escapeHtml(m.unit)}</span>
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
                  <div class="h-full ${pal.barBg} rounded-full transition-all duration-300" style="width:${pct}%"></div>
                </div>
                <div class="flex items-center gap-2">
                  <button type="button" onclick="updateCustomHealthMetric('${m.id}', ${-stepVal})"
                    class="min-h-[36px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100">-${stepVal}</button>
                  <button type="button" onclick="updateCustomHealthMetric('${m.id}', ${stepVal})"
                    class="flex-1 min-h-[36px] px-3 rounded-xl ${pal.btnBg} text-white text-xs font-bold">+${stepVal} ${escapeHtml(m.unit)}</button>
                </div>
              </div>
            `;
          })
          .join('')}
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
  const existing = editId && Array.isArray(financeState.customCategories)
    ? financeState.customCategories.find((c) => c.id === editId)
    : null;

  if (existing) {
    if (editEl) editEl.value = existing.id;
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
  if (editId) {
    const item = financeState.customCategories.find((c) => c.id === editId);
    if (item) {
      item.name = name;
      item.target = target;
      item.color = color;
    }
    showToast(`Đã cập nhật danh mục "${name}"`);
  } else {
    financeState.customCategories.push({
      id: 'fc_' + Date.now(),
      name,
      target,
      color,
    });
    showToast(`Đã thêm danh mục tài chính "${name}"`);
  }

  saveFinance();
  populateFinanceCategorySelect();
  closeFinanceCategoryModal();
  renderFinanceTab();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
}

function deleteFinanceCategory(id) {
  if (!Array.isArray(financeState.customCategories)) return;
  const item = financeState.customCategories.find((c) => c.id === id);
  if (typeof recordSyncDeletion === 'function') recordSyncDeletion(id);
  financeState.customCategories = financeState.customCategories.filter((c) => c.id !== id);
  // Safely fallback any transactions using this deleted category to 'essential'
  financeState.transactions.forEach((tx) => {
    if (tx.category === id) tx.category = 'essential';
  });
  saveFinance();
  populateFinanceCategorySelect();
  renderFinanceTab();
  showToast(`Đã xóa danh mục "${item ? item.name : 'tài chính'}"`);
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

  financeState.transactions.unshift({
    id: 'f_' + Date.now(),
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
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  if (typeof triggerHaptic === 'function') triggerHaptic(12);
  showToast(type === 'income' ? `Đã ghi nhận khoản thu ${formatVnd(amount)}` : `Đã ghi nhận khoản chi ${formatVnd(amount)}`);
}

function deleteFinanceTransaction(id) {
  const idx = financeState.transactions.findIndex((tx) => tx.id === id);
  if (idx < 0) return;
  const removed = financeState.transactions[idx];
  if (typeof recordSyncDeletion === 'function') recordSyncDeletion(id);
  financeState.transactions = financeState.transactions.filter((tx) => tx.id !== id);
  saveFinance();
  renderFinanceTab();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  if (typeof pushUndoAction === 'function') {
    pushUndoAction(`Đã xóa giao dịch "${removed.title || ''}"`, () => {
      if (typeof clearSyncDeletion === 'function') clearSyncDeletion(id);
      removed.updatedAt = Date.now();
      financeState.transactions.splice(Math.min(idx, financeState.transactions.length), 0, removed);
      saveFinance();
      renderFinanceTab();
      if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
    });
  } else {
    showToast('Đã xóa giao dịch');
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

function renderFinanceTab() {
  const container = document.getElementById('financeModuleContainer');
  if (!container) return;

  const allCats = getAllFinanceCategories();
  let totalIncome = 0;
  let totalExpense = 0;
  const byCat = {};
  Object.keys(allCats).forEach((cid) => { byCat[cid] = 0; });

  financeState.transactions.forEach((tx) => {
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'income') {
      totalIncome += amt;
    } else {
      totalExpense += amt;
      if (byCat[tx.category] !== undefined) byCat[tx.category] += amt;
      else byCat.essential = (byCat.essential || 0) + amt;
    }
  });

  const balance = totalIncome - totalExpense;
  const budgetLeft = financeState.monthlyBudget - totalExpense;
  const impulsePct = totalExpense > 0 ? Math.round(((byCat.impulse || 0) / totalExpense) * 100) : 0;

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
              ${c.isCustom ? `
                <button type="button" onclick="openFinanceCategoryModal('${cid}')" title="Sửa danh mục"
                  class="hover-reveal-inline p-0.5 rounded text-slate-400 hover:text-blue-600 transition">
                  <i data-lucide="pencil" class="w-3 h-3"></i>
                </button>
                <button type="button" onclick="deleteFinanceCategory('${cid}')" title="Xóa danh mục"
                  class="hover-reveal-inline p-0.5 rounded text-slate-400 hover:text-rose-600 transition">
                  <i data-lucide="trash-2" class="w-3 h-3"></i>
                </button>
              ` : ''}
            </div>
          </div>
          <div class="mt-1 flex items-baseline justify-between gap-1">
            <span class="text-base font-extrabold text-slate-900">${pct}%</span>
            <span class="text-xs font-semibold text-slate-600">${formatVnd(byCat[cid] || 0)}</span>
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
    `;

  const txRows =
    financeState.transactions.length === 0
      ? `<div class="py-8 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">Chưa có giao dịch nào.</div>`
      : financeState.transactions
          .slice(0, 12)
          .map((tx) => {
            const c = allCats[tx.category] || allCats.essential;
            const isInc = tx.type === 'income';
            return `
              <div class="hover-card p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2.5">
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${isInc ? 'bg-emerald-100 text-emerald-800' : c.badgeBg}">
                      ${isInc ? 'Thu nhập' : escapeHtml(c.name)}
                    </span>
                    <span class="text-[11px] text-slate-400">${formatShortDate(tx.date)}</span>
                  </div>
                  <p class="text-xs sm:text-sm font-bold text-slate-800 truncate mt-1">${escapeHtml(tx.title)}</p>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <span class="text-xs sm:text-sm font-extrabold ${isInc ? 'text-emerald-600' : 'text-rose-600'} mr-0.5">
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
    finAlert = `<div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm"><strong>Vượt ngân sách tháng:</strong> Bạn đã chi vượt <strong>${formatVnd(Math.abs(budgetLeft))}</strong> so với hạn mức ${formatVnd(financeState.monthlyBudget)}.</div>`;
  } else if (impulsePct > 15) {
    finAlert = `<div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm"><strong>Cảnh báo chi tiêu cảm tính (${impulsePct}%):</strong> Nên giữ nhóm cảm tính dưới 10% để ưu tiên nguồn lực cho học tập &amp; dự phòng.</div>`;
  }

  const finScore = typeof getModuleScore === 'function' ? getModuleScore('finance') : 60;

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
            <h2 class="text-base sm:text-xl font-bold text-slate-900">${escapeHtml(typeof getThemeModuleText === 'function' ? getThemeModuleText('financeTitle') : 'Quản lý Tài chính Sinh viên')}</h2>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Kiểm soát dòng tiền theo chuẩn <strong>50% Thiết yếu · 20% Học tập · 20% Dự phòng · ≤10% Cảm tính</strong>.</p>
          </div>
          <div class="flex items-center gap-2.5 flex-wrap self-start sm:self-auto">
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
                class="w-28 px-2 py-1 rounded-lg border border-slate-200 text-xs font-bold" />
              <button type="button" onclick="updateFinanceBudget()" class="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold">Lưu</button>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-3 gap-2.5 sm:gap-3">
          <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
            <div class="text-[11px] font-semibold text-emerald-700">Tổng thu</div>
            <div class="text-sm sm:text-lg font-extrabold text-emerald-800 mt-0.5 truncate">${formatVnd(totalIncome)}</div>
          </div>
          <div class="p-3 rounded-xl bg-rose-50 border border-rose-200">
            <div class="text-[11px] font-semibold text-rose-700">Tổng chi</div>
            <div class="text-sm sm:text-lg font-extrabold text-rose-800 mt-0.5 truncate">${formatVnd(totalExpense)}</div>
          </div>
          <div class="p-3 rounded-xl bg-blue-50 border border-blue-200">
            <div class="text-[11px] font-semibold text-blue-700">Số dư hiện có</div>
            <div class="text-sm sm:text-lg font-extrabold ${balance >= 0 ? 'text-blue-900' : 'text-rose-700'} mt-0.5 truncate">${formatVnd(balance)}</div>
          </div>
        </div>

        <div class="w-full h-4 rounded-full bg-slate-100 overflow-hidden flex shadow-inner">${barSegs}</div>
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5">${catCards}</div>
        ${finAlert}
      </div>

      <!-- Recent Transactions History (Full Width, Add via Modal Button) -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3.5">
          <h3 class="text-base font-bold text-slate-900 flex items-center gap-2">
            <i data-lucide="receipt" class="w-4 h-4 text-emerald-600"></i>
            Dòng tiền gần đây (${financeState.transactions.length})
          </h3>
          <button type="button" onclick="openFinanceAddModal()"
            class="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-bold shadow-sm shadow-blue-600/20 self-start sm:self-auto shrink-0 transition">
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span>Ghi Thu / Chi</span>
          </button>
        </div>
        <div data-smart-scroll class="study-scroll space-y-2.5 max-h-[324px] overflow-y-auto pr-1">${txRows}</div>
      </div>
    </div>
  `;
  lucide.createIcons();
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

function openEditDailyReflection(reflId) {
  const r = mindsetState.reflections.find((item) => item.id === reflId);
  if (!r) return;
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

  el.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
      <div class="vp-card-primary lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-3.5">
        <div class="flex items-center justify-between gap-2 shrink-0">
          <div>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 mb-1">
              ${escapeHtml(typeof getThemeModuleText === 'function' ? getThemeModuleText('mindsetBadge') : 'Phân hệ 5 · Phẩm chất & Kỷ luật')}
            </span>
            <h3 class="text-base font-bold text-slate-900">${escapeHtml(typeof getThemeModuleText === 'function' ? getThemeModuleText('mindsetTitle') : 'Thói quen thành công hàng ngày')}</h3>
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
            <span class="px-2.5 py-1 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800">${doneToday}/${mindsetState.habits.length}</span>
            <button type="button" onclick="openHabitAddModal()"
              class="inline-flex items-center gap-1 min-h-[34px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span class="hidden sm:inline">Thêm thói quen</span>
            </button>
          </div>
        </div>

        <div data-smart-scroll class="study-scroll vp-scroll-fill vp-scroll-main space-y-2">${habitsHtml}</div>
      </div>

      <div class="vp-card-primary lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-3.5">
        <h3 class="text-base font-bold text-slate-900 flex items-center gap-2 shrink-0">
          <i data-lucide="feather" class="w-4 h-4 text-blue-600"></i>
          Phản tư 2 phút cuối ngày
        </h3>
        <form onsubmit="saveDailyReflection(event)" class="space-y-2.5 shrink-0">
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
        <div data-smart-scroll class="study-scroll vp-scroll-fill space-y-2 pt-1">${reflHtml}</div>
      </div>
    </div>
  `;
  lucide.createIcons();
}
