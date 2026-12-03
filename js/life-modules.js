// ============================================================================
// KANO SINH VIÊN — LIFE MODULES (3: SỨC KHỎE, 4: TÀI CHÍNH, 5: TƯ DUY & THÓI QUEN)
// Syncs with localStorage, 10 Themes, Gamification XP & JSON Backup
// ============================================================================

const HEALTH_KEY = 'kano_sv_health_v1';
const FINANCE_KEY = 'kano_sv_finance_v1';
const MINDSET_KEY = 'kano_sv_mindset_v1';
const TIMETABLE_KEY = 'kano_sv_timetable_v1';

// Default States
let timetableState = [];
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
};

let financeState = {
  monthlyBudget: 3500000,
  transactions: [],
};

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
        healthState = { ...healthState, ...parsed };
      } else {
        // New day reset for all daily counters while keeping goals (starts from 0/100)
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
      financeState = { ...financeState, ...JSON.parse(rawF) };
    } else {
      financeState.transactions = getDefaultFinanceTransactions();
    }
  } catch (err) {
    financeState.transactions = getDefaultFinanceTransactions();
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

function saveTimetable() {
  try { localStorage.setItem(TIMETABLE_KEY, JSON.stringify(timetableState)); } catch (e) {}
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
  return timetableState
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

function renderTimetableAddFormInModal(editItem = null) {
  const body = document.getElementById('timetableAddModalBody');
  if (!body) return;

  const isEdit = Boolean(editItem && editItem.id);
  const titleEl = document.getElementById('timetableAddModalTitle');
  if (titleEl) titleEl.textContent = isEdit ? 'Chỉnh sửa lịch học' : 'Thêm lịch học vào Thời khóa biểu';

  const todayNum = getTodayVnDayNum();
  const tomorrowNum = getTomorrowVnDayNum();
  const preDay = isEdit
    ? Number(editItem.day) || todayNum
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
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const toMin = (hhmm) => {
    if (!hhmm || !hhmm.includes(':')) return -1;
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };

  const days = [8, 2, 3, 4, 5, 6, 7];
  const dayPillsHtml = [
    { d: 0, label: 'Cả tuần' },
    { d: -1, label: 'Hôm nay', isTodayPill: true },
    { d: -2, label: 'Ngày mai', isTomorrowPill: true },
    ...days.map((d) => ({ d, label: d === 8 ? 'CN' : `T${d}`, isToday: d === todayNum })),
  ]
    .map((p) => {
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
    })
    .join('');

  const daysToShow =
    selectedTimetableDay === 0
      ? days
      : selectedTimetableDay === -1
      ? [todayNum]
      : selectedTimetableDay === -2
      ? [tomorrowNum]
      : [selectedTimetableDay];

  const columnsHtml = daysToShow
    .map((d) => {
      const isToday = d === todayNum;
      const isTomorrow = d === tomorrowNum;
      const items = timetableState
        .filter((c) => Number(c.day) === d)
        .sort((a, b) => (a.start || '').localeCompare(b.start || ''));

      const cards =
        items.length === 0
          ? `<div class="py-5 text-center rounded-xl border border-dashed border-slate-300/80 text-xs text-slate-400">Trống lịch — thích hợp để tự học</div>`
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
            <div class="flex items-center gap-2">
              <h3 class="text-sm font-extrabold text-slate-900">${getDayLabelVn(d)}</h3>
              ${isToday ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-600 text-white">Hôm nay</span>' : ''}
              ${isTomorrow ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 text-indigo-700">Ngày mai</span>' : ''}
            </div>
            <span class="text-xs font-bold text-slate-500">${items.length} ca</span>
          </div>
          <div class="study-scroll vp-scroll-main space-y-2">${cards}</div>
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
            <p class="text-xs text-slate-500 mt-0.5">Tự động đánh dấu tiết đang học &amp; đồng bộ 1 chạm sang Kanban hoặc Tự học.</p>
          </div>
          <div class="flex items-center gap-2 self-start sm:self-auto shrink-0">
            <button type="button" onclick="openHutechTimetablePortal()"
              title="Mở Học vụ điện tử HUTECH để đồng bộ TKB qua Extension"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold transition">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
              <span>Đồng bộ HUTECH</span>
            </button>
            <button type="button" onclick="openTimetableAddModal()"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-bold shadow-sm shadow-blue-600/20 transition">
              <i data-lucide="plus" class="w-4 h-4"></i>
              <span>Thêm lịch học</span>
            </button>
          </div>
        </div>

        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 border-t border-slate-100 pb-0.5">${dayPillsHtml}</div>
      </div>

      <!-- Timetable Grid -->
      <div class="grid grid-cols-1 ${selectedTimetableDay === 0 ? 'md:grid-cols-2 xl:grid-cols-3' : ''} gap-4 items-start">
        ${columnsHtml}
      </div>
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

function importTimetableFromHutechPayload(payload) {
  if (!payload || !Array.isArray(payload.items) || payload.items.length === 0) return false;

  const baseId = Date.now();
  const normalized = [];

  payload.items.forEach((raw, idx) => {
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

  if (normalized.length === 0) return false;

  timetableState = normalized;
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

function checkTimetableHashImport() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#import-tkb=')) return;
  try {
    const encoded = hash.slice('#import-tkb='.length);
    const payload = decodeTimetableBase64Url(encoded);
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
  const num = Number(val);
  if (key === 'sleepHours') healthState.sleepHours = Math.max(0, Math.min(14, num));
  if (key === 'waterCups') healthState.waterCups = Math.max(0, Math.min(20, num));
  if (key === 'exerciseMins') healthState.exerciseMins = Math.max(0, Math.min(240, num));
  if (key === 'energyLevel') healthState.energyLevel = Math.max(1, Math.min(5, num));

  if (typeof triggerHaptic === 'function') triggerHaptic(10);

  // Reward once per day when all 3 core pillars hit healthy baseline
  const allMet =
    healthState.sleepHours >= 7 &&
    healthState.waterCups >= healthState.waterGoal &&
    healthState.exerciseMins >= healthState.exerciseGoal;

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

  const sleepOk = healthState.sleepHours >= 7;
  const waterPct = Math.min(100, Math.round((healthState.waterCups / healthState.waterGoal) * 100));
  const exPct = Math.min(100, Math.round((healthState.exerciseMins / healthState.exerciseGoal) * 100));
  const score = Math.round(
    ((sleepOk ? 1 : healthState.sleepHours / 7) * 40) +
    (waterPct * 0.3) +
    (exPct * 0.3)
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
        <div><strong>Điểm thể chất hôm nay: ${score}/100.</strong> Hoàn thành đủ 7h ngủ, ${healthState.waterGoal} ly nước và ${healthState.exerciseGoal}p vận động để đạt <strong>100/100 điểm</strong> (+25 điểm thưởng)!</div>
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
        <button type="button" onclick="openScoreGuideModal('health')" title="Ấn để xem các hành động giúp tăng điểm Thể chất"
          class="px-4 py-2.5 rounded-2xl bg-slate-50 hover:bg-emerald-50 border border-slate-200/80 hover:border-emerald-300 text-center shrink-0 transition">
          <div class="text-[11px] font-semibold text-slate-500 flex items-center justify-center gap-1">
            <span>Chỉ số ${escapeHtml(typeof getThemeAxisLabel === 'function' ? getThemeAxisLabel('health') : 'thể chất')}</span>
            <i data-lucide="help-circle" class="w-3.5 h-3.5 text-emerald-600"></i>
          </div>
          <div id="healthModuleScoreVal" class="text-2xl font-extrabold text-emerald-600">${score}<span class="text-xs text-slate-400">/100</span></div>
        </button>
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
function addFinanceTransaction(e) {
  e.preventDefault();
  const type = document.getElementById('finTypeSelect').value;
  const title = document.getElementById('finTitleInput').value.trim();
  const amount = parseInt(document.getElementById('finAmountInput').value, 10) || 0;
  const category = document.getElementById('finCategorySelect').value;
  if (!title || amount <= 0) return;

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
  financeState.transactions = financeState.transactions.filter((tx) => tx.id !== id);
  saveFinance();
  renderFinanceTab();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  showToast('Đã xóa giao dịch');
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

  let totalIncome = 0;
  let totalExpense = 0;
  const byCat = { essential: 0, invest: 0, saving: 0, impulse: 0 };

  financeState.transactions.forEach((tx) => {
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'income') {
      totalIncome += amt;
    } else {
      totalExpense += amt;
      if (byCat[tx.category] !== undefined) byCat[tx.category] += amt;
    }
  });

  const balance = totalIncome - totalExpense;
  const budgetLeft = financeState.monthlyBudget - totalExpense;
  const impulsePct = totalExpense > 0 ? Math.round((byCat.impulse / totalExpense) * 100) : 0;

  const barSegs = Object.keys(FINANCE_CATEGORIES)
    .map((cid) => {
      const pct = totalExpense > 0 ? Math.round((byCat[cid] / totalExpense) * 100) : 0;
      return pct > 0 ? `<div class="${FINANCE_CATEGORIES[cid].barBg} h-full" style="width:${pct}%" title="${FINANCE_CATEGORIES[cid].name}: ${pct}%"></div>` : '';
    })
    .join('');

  const catCards = Object.keys(FINANCE_CATEGORIES)
    .map((cid) => {
      const c = FINANCE_CATEGORIES[cid];
      const pct = totalExpense > 0 ? Math.round((byCat[cid] / totalExpense) * 100) : 0;
      return `
        <div class="p-3 rounded-xl border ${c.borderSoft} ${c.bgSoft}">
          <div class="flex items-center justify-between gap-1 text-[11px] font-bold ${c.textDark}">
            <span class="truncate">${c.name}</span>
            <span class="text-slate-500 shrink-0">MT ${c.target}%</span>
          </div>
          <div class="mt-1 flex items-baseline justify-between gap-1">
            <span class="text-base font-extrabold text-slate-900">${pct}%</span>
            <span class="text-xs font-semibold text-slate-600">${formatVnd(byCat[cid])}</span>
          </div>
        </div>
      `;
    })
    .join('');

  const txRows =
    financeState.transactions.length === 0
      ? `<div class="py-8 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">Chưa có giao dịch nào.</div>`
      : financeState.transactions
          .slice(0, 12)
          .map((tx) => {
            const c = FINANCE_CATEGORIES[tx.category] || FINANCE_CATEGORIES.essential;
            const isInc = tx.type === 'income';
            return `
              <div class="hover-card p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2.5">
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${isInc ? 'bg-emerald-100 text-emerald-800' : c.badgeBg}">
                      ${isInc ? 'Thu nhập' : c.name}
                    </span>
                    <span class="text-[11px] text-slate-400">${formatShortDate(tx.date)}</span>
                  </div>
                  <p class="text-xs sm:text-sm font-bold text-slate-800 truncate mt-1">${escapeHtml(tx.title)}</p>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <span class="text-xs sm:text-sm font-extrabold ${isInc ? 'text-emerald-600' : 'text-rose-600'}">
                    ${isInc ? '+' : '-'}${formatVnd(tx.amount)}
                  </span>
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
        <div class="study-scroll space-y-2.5 max-h-[324px] overflow-y-auto pr-1">${txRows}</div>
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

function addNewHabit(e) {
  e.preventDefault();
  const input = document.getElementById('newHabitInput');
  const title = input.value.trim();
  if (!title) return;
  mindsetState.habits.unshift({
    id: 'h_' + Date.now(),
    title,
    principle: 'Thói quen mới',
    dates: [],
  });
  saveMindset();
  input.value = '';
  if (typeof closeHabitAddModal === 'function') closeHabitAddModal();
  renderMindsetModule();
  showToast('Đã thêm thói quen kỷ luật mới!');
}

function deleteHabit(habitId) {
  mindsetState.habits = mindsetState.habits.filter((h) => h.id !== habitId);
  saveMindset();
  renderMindsetModule();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
}

function saveDailyReflection(e) {
  e.preventDefault();
  const win = document.getElementById('reflectWinInput').value.trim();
  const improve = document.getElementById('reflectImproveInput').value.trim();
  if (!win && !improve) return;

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
          <button type="button" onclick="deleteHabit('${h.id}')" title="Xóa"
            class="hover-reveal-inline p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      `;
    })
    .join('');

  const reflHtml =
    mindsetState.reflections.length === 0
      ? `<p class="text-xs text-slate-400 text-center py-3">Chưa có dòng phản tư nào.</p>`
      : mindsetState.reflections
          .slice(0, 4)
          .map(
            (r) => `
            <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1">
              <div class="font-bold text-blue-600">${formatShortDate(r.date)}</div>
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

        <div class="study-scroll vp-scroll-fill vp-scroll-main space-y-2">${habitsHtml}</div>
      </div>

      <div class="vp-card-primary lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-3.5">
        <h3 class="text-base font-bold text-slate-900 flex items-center gap-2 shrink-0">
          <i data-lucide="feather" class="w-4 h-4 text-blue-600"></i>
          Phản tư 2 phút cuối ngày
        </h3>
        <form onsubmit="saveDailyReflection(event)" class="space-y-2.5 shrink-0">
          <input type="text" id="reflectWinInput" placeholder="1 việc làm tốt nhất hôm nay..."
            class="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-xs" />
          <input type="text" id="reflectImproveInput" placeholder="1 điều nhỏ cần cải thiện ngày mai..."
            class="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-xs" />
          <button type="submit" class="w-full min-h-[40px] py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">
            Lưu phản tư (+10 điểm)
          </button>
        </form>
        <div class="study-scroll vp-scroll-fill space-y-2 pt-1">${reflHtml}</div>
      </div>
    </div>
  `;
  lucide.createIcons();
}
