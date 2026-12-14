// ============================================================================
// KANO SINH VIÊN — GRADES / BẢNG ĐIỂM SINH VIÊN (12 COLUMNS + HUTECH SYNC)
// Syncs with HUTECH Portal (/sinh-vien/bang-diem), IndexedDB, JSON, Gist & Firebase
// ============================================================================

const GRADES_KEY = 'kano_sv_grades_v1';
const GRADES_SYNC_META_KEY = 'kano_sv_grades_sync_v1';

let gradesState = {
  activeSemester: '',
  semesters: {}, // { [semLabel]: { label, rows: [...], summary: { gpaSem4, gpaCum4, creditsEarned, creditsCum } } }
};
let gradesSearchQuery = '';
let gradesSyncListenerBound = false;
let gpaSimOpen = false;
let gpaSimTarget = 3.2;
let gpaSimPicks = {}; // { [code_sem]: 4.0 | 3.5 | 3.0 | 2.5 | 2.0 | 1.5 | 1.0 }

function toggleGpaSimulator() {
  gpaSimOpen = !gpaSimOpen;
  renderGradesView();
}

function setGpaSimTarget(val) {
  const n = parseFloat(val);
  if (!Number.isNaN(n)) {
    gpaSimTarget = Math.max(1.0, Math.min(4.0, Math.round(n * 100) / 100));
    renderGradesView();
  }
}

function setGpaSimPick(courseKey, g4Val) {
  const n = parseFloat(g4Val);
  if (!Number.isNaN(n)) {
    gpaSimPicks[courseKey] = n;
    renderGradesView();
  }
}

function mapGpa4ToLetterHint(g4) {
  if (g4 <= 0) return 'Đã vượt mục tiêu 🎉';
  if (g4 > 4.0) return 'Vượt 4.0 (cần học cải thiện thêm môn cũ)';
  if (g4 >= 3.75) return 'A (4.0)';
  if (g4 >= 3.25) return 'B+ (3.5) – A (4.0)';
  if (g4 >= 2.75) return 'B (3.0) – B+ (3.5)';
  if (g4 >= 2.25) return 'C+ (2.5) – B (3.0)';
  if (g4 >= 1.75) return 'C (2.0) – C+ (2.5)';
  return 'D+ (1.5) – C (2.0)';
}

function buildGpaSimulatorAndAlertsHtml(semKeys, latestCumGpaRaw, latestCumCreditsRaw) {
  if (!semKeys || semKeys.length === 0) return '';

  // 1. Collect all F / F+ courses across all semesters that need retaking/improvement
  const fCourses = [];
  const seenF = new Set();
  semKeys.forEach((sk) => {
    const rows = gradesState.semesters[sk]?.rows || [];
    rows.forEach((r) => {
      const ch = String(r.tkCh || '').trim().toUpperCase();
      if (ch.startsWith('F') && !seenF.has(r.code || r.name)) {
        seenF.add(r.code || r.name);
        fCourses.push({ ...r, semKey: sk });
      }
    });
  });

  const fAlertHtml =
    fCourses.length > 0
      ? `<div class="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-2">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="font-extrabold flex items-center gap-1.5">
              <i data-lucide="alert-triangle" class="w-4 h-4 text-rose-600 shrink-0"></i>
              Cảnh báo ${fCourses.length} học phần điểm F/F+ cần học lại hoặc cải thiện:
            </span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            ${fCourses
              .map(
                (fc) => `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-[11px] font-bold text-rose-800">
                  <span>${escapeHtml(fc.code)}</span>
                  <span class="font-medium text-slate-600 truncate max-w-[180px]">${escapeHtml(fc.name)}</span>
                  <span class="px-1.5 py-0.2 rounded bg-rose-100 text-rose-800 font-extrabold">${escapeHtml(fc.tkCh)} (${escapeHtml(fc.credits || '?')} TC)</span>
                </span>`
              )
              .join('')}
          </div>
        </div>`
      : '';

  if (!gpaSimOpen) return fAlertHtml;

  // 2. Parse current cumulative GPA & credits
  const parseFirstNum = (s) => {
    const m = String(s || '').match(/\d+([.,]\d+)?/);
    return m ? parseFloat(m[0].replace(',', '.')) : NaN;
  };
  let currGpa = parseFirstNum(latestCumGpaRaw);
  let currCredits = parseFirstNum(latestCumCreditsRaw);
  if (Number.isNaN(currGpa) || Number.isNaN(currCredits) || currCredits <= 0) {
    let wSum = 0;
    let cSum = 0;
    semKeys.forEach((sk) => {
      (gradesState.semesters[sk]?.rows || []).forEach((r) => {
        if (r.tichLuy === false) return;
        const stc = parseFloat(r.credits);
        const g4 = parseFloat(r.tk4);
        if (!Number.isNaN(stc) && stc > 0 && !Number.isNaN(g4)) {
          wSum += g4 * stc;
          cSum += stc;
        }
      });
    });
    currGpa = cSum > 0 ? wSum / cSum : 0;
    currCredits = cSum;
  }

  // 3. Collect pending (ungraded) courses from the latest semester
  const latestSemKey = semKeys[0];
  const pendingCourses = (gradesState.semesters[latestSemKey]?.rows || []).filter((r) => {
    if (r.tichLuy === false) return false;
    const stc = parseFloat(r.credits);
    const hasScore = r.tk4 !== '' && !Number.isNaN(parseFloat(r.tk4));
    return !hasScore && !Number.isNaN(stc) && stc > 0;
  });

  const pendingCredits = pendingCourses.reduce((s, r) => s + (parseFloat(r.credits) || 0), 0);
  const totalCreditsAfter = currCredits + pendingCredits;
  const neededAvg4 =
    pendingCredits > 0
      ? (gpaSimTarget * totalCreditsAfter - currGpa * currCredits) / pendingCredits
      : null;

  // Calculate projected GPA based on user's simulated picks
  let simAddedPoints = 0;
  pendingCourses.forEach((r) => {
    const key = `${latestSemKey}__${r.code || r.id}`;
    const pick = gpaSimPicks[key] !== undefined ? gpaSimPicks[key] : 3.5;
    simAddedPoints += pick * (parseFloat(r.credits) || 0);
  });
  const projectedCumGpa =
    totalCreditsAfter > 0 ? (currGpa * currCredits + simAddedPoints) / totalCreditsAfter : currGpa;
  const projectedPendingAvg = pendingCredits > 0 ? simAddedPoints / pendingCredits : 0;

  const gradeOptions = [
    [4.0, 'A (4.0)'],
    [3.5, 'B+ (3.5)'],
    [3.0, 'B (3.0)'],
    [2.5, 'C+ (2.5)'],
    [2.0, 'C (2.0)'],
    [1.5, 'D+ (1.5)'],
    [1.0, 'D (1.0)'],
  ];

  const pendingListHtml =
    pendingCourses.length === 0
      ? `<div class="p-3 rounded-xl bg-white border border-slate-200/80 text-xs text-slate-500">
          Kỳ gần nhất (<strong>${escapeHtml(latestSemKey)}</strong>) hiện chưa có môn trống điểm để mô phỏng. Bạn có thể thêm môn dự kiến bằng nút <strong>+ Thêm điểm môn</strong> (để trống cột điểm).
        </div>`
      : `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          ${pendingCourses
            .map((r) => {
              const key = `${latestSemKey}__${r.code || r.id}`;
              const pick = gpaSimPicks[key] !== undefined ? gpaSimPicks[key] : 3.5;
              return `
                <div class="p-2.5 rounded-xl bg-white border border-slate-200/80 flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-slate-800 truncate">${escapeHtml(r.code)} · ${escapeHtml(r.name)}</div>
                    <div class="text-[10px] font-semibold text-slate-400">${escapeHtml(r.credits)} tín chỉ</div>
                  </div>
                  <select onchange="setGpaSimPick('${escapeHtml(key).replace(/'/g, "\\'")}', this.value)"
                    class="px-2 py-1 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-xs font-extrabold shrink-0">
                    ${gradeOptions.map(([v, lbl]) => `<option value="${v}" ${pick === v ? 'selected' : ''}>${lbl}</option>`).join('')}
                  </select>
                </div>
              `;
            })
            .join('')}
        </div>`;

  const simCardHtml = `
    <div class="p-4 sm:p-5 rounded-2xl bg-indigo-50 border border-indigo-200 space-y-3.5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h4 class="text-sm font-extrabold text-indigo-900 flex items-center gap-1.5">
            <i data-lucide="target" class="w-4 h-4 text-indigo-600"></i>
            Bộ mô phỏng GPA tích lũy (Hệ 4)
          </h4>
          <p class="text-[11px] text-indigo-800/80 mt-0.5">
            Hiện tại: <strong class="privacy-sensitive">${currGpa.toFixed(2)} / 4.00</strong> (${currCredits} TC tích lũy) · Đang chờ điểm: <strong>${pendingCourses.length} môn (${pendingCredits} TC)</strong>
          </p>
        </div>
        <div class="flex items-center gap-1.5 flex-wrap">
          ${[
            [2.5, 'Khá 2.5'],
            [3.2, 'Giỏi 3.2'],
            [3.6, 'Xuất sắc 3.6'],
          ]
            .map(
              ([v, lbl]) => `<button type="button" onclick="setGpaSimTarget(${v})"
                class="px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                  Math.abs(gpaSimTarget - v) < 0.01
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                }">${lbl}</button>`
            )
            .join('')}
          <input type="number" min="1.0" max="4.0" step="0.05" value="${gpaSimTarget.toFixed(2)}"
            onchange="setGpaSimTarget(this.value)" title="Mục tiêu GPA tích lũy"
            class="w-16 px-2 py-1 rounded-lg border border-indigo-200 bg-white text-xs font-extrabold text-indigo-800 text-center" />
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div class="p-3 rounded-xl bg-white border border-indigo-200/80">
          <div class="text-[11px] font-semibold text-slate-500">Để đạt mục tiêu GPA <strong>${gpaSimTarget.toFixed(2)}</strong></div>
          <div class="privacy-sensitive text-sm sm:text-base font-extrabold ${neededAvg4 !== null && neededAvg4 > 4.0 ? 'text-rose-600' : 'text-indigo-700'} mt-0.5">
            ${
              neededAvg4 === null
                ? 'Không có môn đang chờ điểm'
                : neededAvg4 <= 0
                ? 'Đã đạt mục tiêu 🎉'
                : neededAvg4 > 4.0
                ? `Cần TB ${neededAvg4.toFixed(2)}/4.0 (nên học cải thiện môn cũ)`
                : `Cần TB ${neededAvg4.toFixed(2)}/4.0 · Mức ${mapGpa4ToLetterHint(neededAvg4)}`
            }
          </div>
        </div>
        <div class="p-3 rounded-xl bg-white border border-emerald-200/80">
          <div class="text-[11px] font-semibold text-slate-500">GPA dự kiến theo điểm bạn chọn bên dưới</div>
          <div class="privacy-sensitive text-sm sm:text-base font-extrabold ${projectedCumGpa >= gpaSimTarget ? 'text-emerald-700' : 'text-amber-700'} mt-0.5">
            ${projectedCumGpa.toFixed(2)} / 4.00
            <span class="text-[11px] font-semibold text-slate-500">(TB các môn chờ: ${projectedPendingAvg.toFixed(2)})</span>
          </div>
        </div>
      </div>

      ${pendingListHtml}
    </div>
  `;

  return `<div class="space-y-3">${fAlertHtml}${simCardHtml}</div>`;
}

function normalizeGradeRow(r = {}, idx = 0) {
  return {
    id: String(r.id || `gr_${Date.now()}_${idx}`),
    code: String(r.code || '').trim().toUpperCase(),
    name: String(r.name || '').trim(),
    credits: String(r.credits ?? '').trim(),
    pctKt: String(r.pctKt ?? '').trim(),
    pctThi: String(r.pctThi ?? '').trim(),
    kt1: String(r.kt1 ?? '').trim(),
    kt2: String(r.kt2 ?? '').trim(),
    thi1: String(r.thi1 ?? '').trim(),
    tk10: String(r.tk10 ?? '').trim(),
    tkCh: String(r.tkCh ?? '').trim().toUpperCase(),
    tk4: String(r.tk4 ?? '').trim(),
    inProgram: String(r.inProgram || 'Trong CTĐT').trim() || 'Trong CTĐT',
    nhom: String(r.nhom ?? '').trim(),
    to: String(r.to ?? '').trim(),
    tichLuy: r.tichLuy === undefined ? true : Boolean(r.tichLuy),
    daCoDiem: r.daCoDiem === undefined ? Boolean(r.tk10 || r.tkCh || r.tk4) : Boolean(r.daCoDiem),
    daChuyen: Boolean(r.daChuyen),
    maHocKy: String(r.maHocKy ?? '').trim(),
  };
}

function loadGradesState() {
  try {
    const raw = localStorage.getItem(GRADES_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && parsed.semesters && typeof parsed.semesters === 'object') {
      gradesState = {
        activeSemester: typeof parsed.activeSemester === 'string' ? parsed.activeSemester : '',
        semesters: parsed.semesters,
      };
    } else {
      gradesState = { activeSemester: '', semesters: {} };
    }
  } catch (e) {
    gradesState = { activeSemester: '', semesters: {} };
  }
}

function saveGradesState() {
  try {
    localStorage.setItem(GRADES_KEY, JSON.stringify(gradesState));
  } catch (e) {}
}

function getSortedGradeSemesterKeys() {
  const keys = Object.keys(gradesState.semesters || {}).filter(
    (k) => gradesState.semesters[k] && Array.isArray(gradesState.semesters[k].rows)
  );
  // Sort newest academic year & semester first (e.g. 2026-2027 HK1 > 2025-2026 HK2 > 2025-2026 HK1)
  const parseRank = (lbl) => {
    const yr = lbl.match(/(\d{4})\s*[-–]\s*(\d{4})/);
    const hk = lbl.match(/Học kỳ\s*(\d+)/i);
    const yNum = yr ? parseInt(yr[1], 10) : 0;
    const hNum = hk ? parseInt(hk[1], 10) : 0;
    return yNum * 10 + hNum;
  };
  return keys.sort((a, b) => parseRank(b) - parseRank(a) || b.localeCompare(a, 'vi'));
}

function computeDerivedSemesterSummary(rows = []) {
  let weightedSum = 0;
  let gradedCredits = 0;
  let earnedCredits = 0;

  rows.forEach((r) => {
    if (r.tichLuy === false) return;
    const stc = parseFloat(r.credits);
    const g4 = parseFloat(r.tk4);
    const ch = String(r.tkCh || '').trim().toUpperCase();
    if (!Number.isNaN(stc) && stc > 0 && !Number.isNaN(g4)) {
      weightedSum += g4 * stc;
      gradedCredits += stc;
      if (g4 >= 1.0 && !ch.startsWith('F')) {
        earnedCredits += stc;
      }
    }
  });

  return {
    gpaSem4: gradedCredits > 0 ? `${(weightedSum / gradedCredits).toFixed(2)} / 4.00` : '—',
    creditsEarned: gradedCredits > 0 ? String(earnedCredits) : '0',
  };
}

function formatGradeDisplayScore(val) {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (/^[+-]?\d+([.,]\d+)?$/.test(s)) {
    const n = parseFloat(s.replace(',', '.'));
    if (!Number.isNaN(n)) return n.toFixed(1);
  }
  return s;
}

function getLetterGradeBadgeHtml(tkCh) {
  const ch = String(tkCh || '').trim().toUpperCase();
  if (!ch) return '';
  let cls = 'bg-slate-100 text-slate-700 border-slate-200';
  if (ch.startsWith('A')) cls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  else if (ch.startsWith('B')) cls = 'bg-blue-50 text-blue-700 border-blue-200';
  else if (ch.startsWith('C')) cls = 'bg-indigo-50 text-indigo-700 border-indigo-200';
  else if (ch.startsWith('D')) cls = 'bg-amber-50 text-amber-700 border-amber-200';
  else if (ch.startsWith('F') || ch === 'V') cls = 'bg-rose-50 text-rose-700 border-rose-200';
  return `<span class="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-lg border text-[11px] font-extrabold ${cls}">${escapeHtml(ch)}</span>`;
}

function openHutechGradesPortal() {
  if (typeof openSchoolPortalSyncModal === 'function') {
    openSchoolPortalSyncModal('grades');
    return;
  }
  window.open('https://hocvudientu.hutech.edu.vn/sinh-vien/bang-diem', '_blank', 'noopener');
}

function selectGradesSemester(val) {
  gradesState.activeSemester = val || 'Tất cả';
  saveGradesState();
  renderGradesView();
}

function setGradesSearchQuery(q) {
  gradesSearchQuery = String(q || '');
  renderGradesView();
}

function renderGradesView() {
  const wrap = document.getElementById('gradesViewWrap');
  if (!wrap) return;

  const semKeys = getSortedGradeSemesterKeys();
  const activeSem =
    gradesState.activeSemester &&
    (gradesState.activeSemester === 'Tất cả' || gradesState.semesters[gradesState.activeSemester])
      ? gradesState.activeSemester
      : semKeys[0] || 'Tất cả';

  // Pick KPI values from active semester (or latest semester when viewing "Tất cả")
  const primarySemKey = activeSem !== 'Tất cả' && gradesState.semesters[activeSem] ? activeSem : semKeys[0];
  const primarySem = primarySemKey ? gradesState.semesters[primarySemKey] : null;
  const primaryDerived = primarySem ? computeDerivedSemesterSummary(primarySem.rows) : { gpaSem4: '—', creditsEarned: '0' };
  const primarySummary = primarySem && primarySem.summary ? primarySem.summary : {};

  // Find latest cumulative GPA & cumulative credits across stored semesters
  let latestCumGpa = primarySummary.gpaCum4 || '';
  let latestCumCredits = primarySummary.creditsCum || '';
  if (!latestCumGpa || !latestCumCredits) {
    for (const k of semKeys) {
      const sm = gradesState.semesters[k]?.summary || {};
      if (!latestCumGpa && sm.gpaCum4) latestCumGpa = sm.gpaCum4;
      if (!latestCumCredits && sm.creditsCum) latestCumCredits = sm.creditsCum;
    }
  }
  const kpiSemGpa = primarySummary.gpaSem4 || primaryDerived.gpaSem4 || '—';
  const kpiCumGpa = latestCumGpa || kpiSemGpa || '—';
  const kpiSemCredits = primarySummary.creditsEarned || primaryDerived.creditsEarned || '0';
  const kpiCumCredits = latestCumCredits || kpiSemCredits || '0';

  let syncBadgeHtml = '';
  try {
    const rawSync = localStorage.getItem(GRADES_SYNC_META_KEY);
    if (rawSync) {
      const meta = JSON.parse(rawSync);
      if (meta && meta.syncedAt) {
        syncBadgeHtml = `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-bold">✓ HUTECH · ${meta.count || 0} môn</span>`;
      }
    }
  } catch (e) {}

  const semOptionsHtml = [
    ...semKeys.map(
      (k) => `<option value="${escapeHtml(k)}" ${activeSem === k ? 'selected' : ''}>${escapeHtml(k)}</option>`
    ),
    `<option value="Tất cả" ${activeSem === 'Tất cả' ? 'selected' : ''}>Tất cả (${semKeys.length} học kỳ — Hiển thị đầy đủ)</option>`,
  ].join('');

  const formatShortSemPill = (lbl) => {
    const m = String(lbl || '').match(/Học kỳ\s*(\d+)\s*[-–,]?\s*năm học\s*(\d{4})\s*[-–]\s*(\d{4})/i);
    if (m) return `HK${m[1]} · ${m[2]}-${m[3]}`;
    return lbl;
  };

  const semPillsHtml = semKeys.length > 0
    ? [
        ...semKeys.map((k) => {
          const isAct = activeSem === k;
          const cnt = Array.isArray(gradesState.semesters[k]?.rows) ? gradesState.semesters[k].rows.length : 0;
          return `<button type="button" onclick="selectGradesSemester('${escapeHtml(k).replace(/'/g, "\\'")}')"
            class="px-3 py-1.5 rounded-xl border text-[11px] font-bold whitespace-nowrap transition ${
              isAct
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
            }">${escapeHtml(formatShortSemPill(k))} <span class="opacity-75">(${cnt})</span></button>`;
        }),
        `<button type="button" onclick="selectGradesSemester('Tất cả')"
          class="px-3 py-1.5 rounded-xl border text-[11px] font-bold whitespace-nowrap transition ${
            activeSem === 'Tất cả'
              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
              : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
          }">📚 Tất cả (${semKeys.length} HK)</button>`,
      ].join('')
    : '';

  const semsToShow = activeSem === 'Tất cả' ? semKeys : primarySemKey ? [primarySemKey] : [];
  const qLower = gradesSearchQuery.trim().toLowerCase();

  const tablesHtml =
    semsToShow.length === 0
      ? `<div class="bg-white rounded-2xl border border-dashed border-slate-300 p-8 sm:p-10 text-center space-y-3">
          <div class="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 mx-auto flex items-center justify-center">
            <i data-lucide="graduation-cap" class="w-6 h-6"></i>
          </div>
          <div class="flex items-center justify-center gap-1.5 flex-wrap">
            <h4 class="text-sm font-extrabold text-slate-900">Chưa có dữ liệu Bảng điểm</h4>
            <span class="kano-help-tip">
              <button type="button" class="kano-help-tip-btn" aria-label="Xem hướng dẫn đồng bộ bảng điểm" aria-expanded="false">?</button>
              <span class="kano-help-tip-popover" role="tooltip">Bấm <strong>Đồng bộ tại web trường</strong> để chọn trường khu vực Miền Nam và mở cổng sinh viên (hiện đã hỗ trợ HUTECH với nút nổi <strong>📊 Đồng bộ Bảng điểm → Kano</strong>), hoặc tự thêm môn học thủ công.</span>
            </span>
          </div>
          <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button type="button" onclick="openSchoolPortalSyncModal('grades')"
              class="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
              <span>Đồng bộ tại web trường</span>
            </button>
            <button type="button" onclick="openGradeAddModal()"
              class="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition">
              <i data-lucide="plus" class="w-4 h-4"></i>
              <span>Thêm điểm thủ công</span>
            </button>
          </div>
        </div>`
      : semsToShow
          .map((semKey) => {
            const sem = gradesState.semesters[semKey];
            const allRows = Array.isArray(sem.rows) ? sem.rows : [];
            const rows = qLower
              ? allRows.filter(
                  (r) =>
                    (r.code || '').toLowerCase().includes(qLower) ||
                    (r.name || '').toLowerCase().includes(qLower)
                )
              : allRows;
            const derived = computeDerivedSemesterSummary(allRows);
            const sum = sem.summary || {};

            const rowsHtml =
              rows.length === 0
                ? `<tr><td colspan="13" class="px-4 py-6 text-center text-xs text-slate-400">Không có học phần nào khớp từ khóa "${escapeHtml(gradesSearchQuery)}".</td></tr>`
                : rows
                    .map((r, idx) => {
                      const stripeBg = idx % 2 === 1 ? 'bg-slate-50' : 'bg-white';
                      const isInProg = !/ngoài/i.test(r.inProgram || '');
                      const metaParts = [];
                      if (r.nhom) metaParts.push(`Nhóm ${r.nhom}`);
                      if (r.to) metaParts.push(`Tổ ${r.to}`);
                      const metaTagsHtml = [
                        metaParts.length > 0 ? `<span class="text-[10px] font-medium text-slate-400">${escapeHtml(metaParts.join(' · '))}</span>` : '',
                        r.daCoDiem === false ? `<span class="px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold">Chưa có điểm</span>` : '',
                        r.tichLuy === false ? `<span class="px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 text-[10px] font-semibold">Không tính TL</span>` : '',
                        r.daChuyen ? `<span class="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">Chuyển điểm</span>` : '',
                      ].filter(Boolean).join('');
                      return `
                        <tr class="${stripeBg} border-t border-slate-200/80 hover:bg-slate-100 transition-colors">
                          <td class="px-3 py-2.5 text-xs font-extrabold text-blue-700 whitespace-nowrap border-r border-slate-100">${escapeHtml(r.code || '—')}</td>
                          <td class="px-3 py-2.5 text-xs font-bold text-slate-900 min-w-[200px] border-r border-slate-100">
                            <div>${escapeHtml(r.name || '—')}</div>
                            ${metaTagsHtml ? `<div class="flex items-center gap-1.5 flex-wrap mt-0.5">${metaTagsHtml}</div>` : ''}
                          </td>
                          <td class="px-2.5 py-2.5 text-xs font-extrabold text-slate-800 text-center tabular-nums whitespace-nowrap border-r border-slate-100">${escapeHtml(r.credits)}</td>
                          <td class="px-2.5 py-2.5 text-xs font-medium text-slate-600 text-center tabular-nums whitespace-nowrap border-r border-slate-100">${escapeHtml(r.pctKt)}</td>
                          <td class="px-2.5 py-2.5 text-xs font-medium text-slate-600 text-center tabular-nums whitespace-nowrap border-r border-slate-100">${escapeHtml(r.pctThi)}</td>
                          <td class="px-2.5 py-2.5 text-xs font-semibold text-slate-700 text-center tabular-nums whitespace-nowrap border-r border-slate-100"><span class="privacy-sensitive inline-block">${escapeHtml(formatGradeDisplayScore(r.kt1))}</span></td>
                          <td class="px-2.5 py-2.5 text-xs font-semibold text-slate-700 text-center tabular-nums whitespace-nowrap border-r border-slate-100"><span class="privacy-sensitive inline-block">${escapeHtml(formatGradeDisplayScore(r.kt2))}</span></td>
                          <td class="px-2.5 py-2.5 text-xs font-semibold ${String(r.thi1).toUpperCase() === 'V' ? 'text-rose-600 font-extrabold' : 'text-slate-700'} text-center tabular-nums whitespace-nowrap border-r border-slate-100"><span class="privacy-sensitive inline-block">${escapeHtml(formatGradeDisplayScore(r.thi1))}</span></td>
                          <td class="px-2.5 py-2.5 text-xs font-extrabold text-slate-900 text-center tabular-nums whitespace-nowrap border-r border-slate-100"><span class="privacy-sensitive inline-block">${escapeHtml(formatGradeDisplayScore(r.tk10))}</span></td>
                          <td class="px-2.5 py-2.5 text-center whitespace-nowrap border-r border-slate-100"><span class="privacy-sensitive inline-block">${getLetterGradeBadgeHtml(r.tkCh)}</span></td>
                          <td class="px-2.5 py-2.5 text-xs font-extrabold text-indigo-700 text-center tabular-nums whitespace-nowrap border-r border-slate-100"><span class="privacy-sensitive inline-block">${escapeHtml(formatGradeDisplayScore(r.tk4))}</span></td>
                          <td class="px-3 py-2.5 text-xs whitespace-nowrap border-r border-slate-100">
                            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              isInProg ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80' : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }">
                              <i data-lucide="${isInProg ? 'shield-check' : 'shield'}" class="w-3 h-3 shrink-0"></i>
                              <span>${escapeHtml(r.inProgram || 'Trong CTĐT')}</span>
                            </span>
                          </td>
                          <td class="px-2 py-2 text-center whitespace-nowrap">
                            <div class="inline-flex items-center gap-0.5">
                              <button type="button" onclick="openEditGradeModal('${escapeHtml(semKey)}', '${escapeHtml(r.id)}')" title="Chỉnh sửa điểm môn này"
                                class="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition">
                                <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                              </button>
                              <button type="button" onclick="deleteGradeRow('${escapeHtml(semKey)}', '${escapeHtml(r.id)}')" title="Xóa môn này"
                                class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                              </button>
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('');

            return `
              <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div class="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-blue-50 text-blue-700 border border-blue-200/80 text-xs font-extrabold">
                      <i data-lucide="calendar" class="w-3.5 h-3.5"></i>
                      ${escapeHtml(sem.label || semKey)}
                    </span>
                    <span class="px-2.5 py-1 rounded-xl bg-white border border-slate-200/80 text-xs font-bold text-slate-700">
                      ${allRows.length} học phần
                    </span>
                  </div>
                  <button type="button" onclick="openGradeAddModal('${escapeHtml(semKey)}')"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-slate-200 text-[11px] font-bold transition">
                    <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                    <span>Thêm môn vào kỳ này</span>
                  </button>
                </div>

                <div class="overflow-x-auto study-scroll">
                  <table class="w-full border-collapse text-left">
                    <thead>
                      <tr class="bg-blue-600 text-white text-[11px] font-extrabold uppercase tracking-wide">
                        <th class="px-3 py-3 whitespace-nowrap border-r border-blue-500/50">Mã HP</th>
                        <th class="px-3 py-3 whitespace-nowrap border-r border-blue-500/50">Tên HP</th>
                        <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">STC</th>
                        <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">%KT</th>
                        <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">%Thi</th>
                        <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Điểm KT1</th>
                        <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Điểm KT2</th>
                        <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Thi L1</th>
                        <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">TK(10)</th>
                        <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">TK(CH)</th>
                        <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">TK(4)</th>
                        <th class="px-3 py-3 whitespace-nowrap border-r border-blue-500/50">HP trong CTĐT</th>
                        <th class="px-2 py-3 text-center whitespace-nowrap">Sửa</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${rowsHtml}
                    </tbody>
                  </table>
                </div>

                <!-- 4-Row Semester Summary Footer (Exact HUTECH Metrics) -->
                <div class="divide-y divide-slate-200/80 border-t border-slate-200/80 bg-slate-50 text-xs">
                  <div class="px-4 sm:px-5 py-2.5 flex items-center justify-between sm:justify-start sm:gap-8">
                    <span class="font-bold text-blue-700 sm:w-64">Điểm trung bình học kỳ hệ 4:</span>
                    <span class="privacy-sensitive font-extrabold text-slate-900 tabular-nums">${escapeHtml(sum.gpaSem4 || derived.gpaSem4)}</span>
                  </div>
                  <div class="px-4 sm:px-5 py-2.5 flex items-center justify-between sm:justify-start sm:gap-8">
                    <span class="font-bold text-blue-700 sm:w-64">Điểm trung bình tích lũy (hệ 4):</span>
                    <span class="privacy-sensitive font-extrabold text-emerald-700 tabular-nums">${escapeHtml(sum.gpaCum4 || latestCumGpa || '—')}</span>
                  </div>
                  <div class="px-4 sm:px-5 py-2.5 flex items-center justify-between sm:justify-start sm:gap-8">
                    <span class="font-bold text-blue-700 sm:w-64">Số tín chỉ đạt:</span>
                    <span class="font-extrabold text-slate-900 tabular-nums">${escapeHtml(sum.creditsEarned || derived.creditsEarned)}</span>
                  </div>
                  <div class="px-4 sm:px-5 py-2.5 flex items-center justify-between sm:justify-start sm:gap-8">
                    <span class="font-bold text-blue-700 sm:w-64">Số tín chỉ tích lũy:</span>
                    <span class="font-extrabold text-slate-900 tabular-nums">${escapeHtml(sum.creditsCum || latestCumCredits || '—')}</span>
                  </div>
                </div>
              </div>
            `;
          })
          .join('');

  wrap.innerHTML = `
    <div class="space-y-4">
      <!-- Header & Controls -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3.5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="text-base font-bold text-slate-900 flex items-center gap-2">
                <i data-lucide="bar-chart-3" class="w-4 h-4 text-blue-600"></i>
                ${escapeHtml(typeof getTabDisplayTitle === 'function' ? getTabDisplayTitle('grades') : 'Bảng điểm sinh viên')}
              </h3>
              <span class="kano-help-tip">
                <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả bảng điểm" aria-expanded="false">?</button>
                <span class="kano-help-tip-popover" role="tooltip">Theo dõi điểm từng học phần (12 cột), GPA hệ 4 &amp; tín chỉ tích lũy — đồng bộ 1 chạm từ HUTECH.</span>
              </span>
              ${syncBadgeHtml}
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
            <button type="button" onclick="openAiAdvisorModal()"
              title="Trợ lý AI phân tích bảng điểm, lịch thi & xếp lịch ôn vào khung giờ trống TKB"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold transition">
              <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
              <span>Phân tích lộ trình AI</span>
            </button>
            ${
              semKeys.length > 0
                ? `<button type="button" onclick="toggleGpaSimulator()"
                    class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl ${
                      gpaSimOpen
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
                    } text-xs font-bold transition">
                    <i data-lucide="target" class="w-3.5 h-3.5"></i>
                    <span>Mô phỏng GPA</span>
                  </button>`
                : ''
            }
            <button type="button" onclick="openSchoolPortalSyncModal('grades')"
              title="Chọn trường để đồng bộ Bảng điểm trực tiếp từ cổng sinh viên"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold transition">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
              <span>Đồng bộ tại web trường</span>
            </button>
            <button type="button" onclick="openGradeAddModal()"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-bold shadow-sm shadow-blue-600/20 transition">
              <i data-lucide="plus" class="w-4 h-4"></i>
              <span>Thêm điểm môn</span>
            </button>
          </div>
        </div>

        <!-- 4 KPI Cards -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200/80">
            <div class="flex items-center justify-between gap-1.5">
              <div class="text-[11px] font-semibold text-emerald-700">GPA tích lũy (Hệ 4)</div>
              <button type="button" onclick="togglePrivacyMode()"
                aria-label="Ẩn hoặc hiện điểm số và số dư"
                aria-pressed="${document.documentElement.classList.contains('privacy-mode') ? 'true' : 'false'}"
                title="${document.documentElement.classList.contains('privacy-mode') ? 'Đang ẩn điểm số & số dư · Bấm để hiện lại (Alt + P)' : 'Ẩn/làm mờ điểm số & số dư (Alt + P)'}"
                class="privacy-eye-toggle-btn inline-flex items-center justify-center p-0.5 rounded-md text-emerald-700/80 hover:text-emerald-900 hover:bg-emerald-200/50 transition shrink-0">
                <i data-lucide="${document.documentElement.classList.contains('privacy-mode') ? 'eye-off' : 'eye'}" class="w-3.5 h-3.5"></i>
              </button>
            </div>
            <div class="privacy-sensitive text-base sm:text-lg font-extrabold text-emerald-800 mt-0.5 tabular-nums">${escapeHtml(kpiCumGpa)}</div>
          </div>
          <div class="p-3 rounded-xl bg-blue-50 border border-blue-200/80">
            <div class="text-[11px] font-semibold text-blue-700">GPA học kỳ (Hệ 4)</div>
            <div class="privacy-sensitive text-base sm:text-lg font-extrabold text-blue-800 mt-0.5 tabular-nums">${escapeHtml(kpiSemGpa)}</div>
          </div>
          <div class="p-3 rounded-xl bg-indigo-50 border border-indigo-200/80">
            <div class="text-[11px] font-semibold text-indigo-700">Số tín chỉ đạt (kỳ)</div>
            <div class="text-base sm:text-lg font-extrabold text-indigo-800 mt-0.5 tabular-nums">${escapeHtml(kpiSemCredits)} TC</div>
          </div>
          <div class="p-3 rounded-xl bg-amber-50 border border-amber-200/80">
            <div class="text-[11px] font-semibold text-amber-800">Tổng tín chỉ tích lũy</div>
            <div class="text-base sm:text-lg font-extrabold text-amber-900 mt-0.5 tabular-nums">${escapeHtml(kpiCumCredits)} TC</div>
          </div>
        </div>

        <!-- Semester Quick Pills, Dropdown & Search -->
        ${
          semKeys.length > 0
            ? `<div class="space-y-2.5 pt-2.5 border-t border-slate-100">
                <div class="flex items-center gap-1.5 overflow-x-auto pb-0.5 study-scroll">
                  ${semPillsHtml}
                </div>
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div class="relative flex-1 max-w-sm">
                    <input type="text" value="${escapeHtml(gradesSearchQuery)}" oninput="setGradesSearchQuery(this.value)"
                      placeholder="Tìm theo Mã HP hoặc Tên học phần..."
                      class="w-full min-h-[36px] pl-3 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
                  </div>
                  <select aria-label="Chọn học kỳ bảng điểm" onchange="selectGradesSemester(this.value)"
                    class="min-h-[38px] sm:min-w-[260px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30">
                    ${semOptionsHtml}
                  </select>
                </div>
              </div>`
            : ''
        }
      </div>

      <!-- GPA Simulator & F/F+ Course Alerts -->
      ${buildGpaSimulatorAndAlertsHtml(semKeys, latestCumGpa, latestCumCredits)}

      <!-- Semester Tables -->
      <div class="space-y-4">
        ${tablesHtml}
      </div>
    </div>
  `;

  lucide.createIcons();
}

// ============================================================================
// ADD / EDIT / DELETE GRADE ROW MODAL
// ============================================================================
function openGradeAddModal(prefillSem = '') {
  const modal = document.getElementById('gradeAddModal');
  if (!modal) return;
  const form = document.getElementById('gradeEntryForm');
  if (form) form.reset();
  document.getElementById('gradeEditId').value = '';
  document.getElementById('gradeEditOrigSem').value = '';
  document.getElementById('gradeModalTitleText').textContent = 'Thêm học phần vào Bảng điểm';
  document.getElementById('gradeModalSubmitText').textContent = 'Lưu điểm môn';

  const semKeys = getSortedGradeSemesterKeys();
  const defSem =
    prefillSem ||
    (gradesState.activeSemester && gradesState.activeSemester !== 'Tất cả'
      ? gradesState.activeSemester
      : semKeys[0] || 'Học kỳ 1 năm học 2026 - 2027');
  document.getElementById('gradeSemesterInput').value = defSem;
  document.getElementById('gradePctKtInput').value = '50';
  document.getElementById('gradePctThiInput').value = '50';
  document.getElementById('gradeInProgramSelect').value = 'Trong CTĐT';

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => document.getElementById('gradeCodeInput')?.focus(), 60);
  lucide.createIcons();
}

function openEditGradeModal(semKey, rowId) {
  const sem = gradesState.semesters[semKey];
  if (!sem || !Array.isArray(sem.rows)) return;
  const row = sem.rows.find((r) => r.id === rowId);
  const modal = document.getElementById('gradeAddModal');
  if (!row || !modal) return;

  document.getElementById('gradeEditId').value = row.id;
  document.getElementById('gradeEditOrigSem').value = semKey;
  document.getElementById('gradeModalTitleText').textContent = 'Chỉnh sửa điểm học phần';
  document.getElementById('gradeModalSubmitText').textContent = 'Lưu thay đổi';

  document.getElementById('gradeSemesterInput').value = sem.label || semKey;
  document.getElementById('gradeCodeInput').value = row.code || '';
  document.getElementById('gradeNameInput').value = row.name || '';
  document.getElementById('gradeCreditsInput').value = row.credits || '';
  document.getElementById('gradePctKtInput').value = row.pctKt || '';
  document.getElementById('gradePctThiInput').value = row.pctThi || '';
  document.getElementById('gradeKt1Input').value = row.kt1 || '';
  document.getElementById('gradeKt2Input').value = row.kt2 || '';
  document.getElementById('gradeThi1Input').value = row.thi1 || '';
  document.getElementById('gradeTk10Input').value = row.tk10 || '';
  document.getElementById('gradeTkChInput').value = row.tkCh || '';
  document.getElementById('gradeTk4Input').value = row.tk4 || '';
  document.getElementById('gradeInProgramSelect').value = /ngoài/i.test(row.inProgram || '') ? 'Ngoài CTĐT' : 'Trong CTĐT';

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => document.getElementById('gradeNameInput')?.focus(), 60);
  lucide.createIcons();
}

function closeGradeAddModal() {
  const modal = document.getElementById('gradeAddModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function saveGradeEntry(e) {
  e.preventDefault();
  const editId = document.getElementById('gradeEditId').value.trim();
  const origSem = document.getElementById('gradeEditOrigSem').value.trim();
  const semLabel = document.getElementById('gradeSemesterInput').value.trim() || 'Học kỳ hiện tại';
  const row = normalizeGradeRow({
    id: editId || `gr_${Date.now()}`,
    code: document.getElementById('gradeCodeInput').value,
    name: document.getElementById('gradeNameInput').value,
    credits: document.getElementById('gradeCreditsInput').value,
    pctKt: document.getElementById('gradePctKtInput').value,
    pctThi: document.getElementById('gradePctThiInput').value,
    kt1: document.getElementById('gradeKt1Input').value,
    kt2: document.getElementById('gradeKt2Input').value,
    thi1: document.getElementById('gradeThi1Input').value,
    tk10: document.getElementById('gradeTk10Input').value,
    tkCh: document.getElementById('gradeTkChInput').value,
    tk4: document.getElementById('gradeTk4Input').value,
    inProgram: document.getElementById('gradeInProgramSelect').value,
  });
  if (!row.code && !row.name) return;

  if (!gradesState.semesters[semLabel]) {
    gradesState.semesters[semLabel] = {
      label: semLabel,
      rows: [],
      summary: { gpaSem4: '', gpaCum4: '', creditsEarned: '', creditsCum: '' },
    };
  }

  if (editId && origSem && gradesState.semesters[origSem]) {
    if (origSem === semLabel) {
      const idx = gradesState.semesters[origSem].rows.findIndex((r) => r.id === editId);
      if (idx >= 0) gradesState.semesters[origSem].rows[idx] = row;
      else gradesState.semesters[semLabel].rows.push(row);
    } else {
      gradesState.semesters[origSem].rows = gradesState.semesters[origSem].rows.filter((r) => r.id !== editId);
      gradesState.semesters[semLabel].rows.push(row);
    }
  } else {
    gradesState.semesters[semLabel].rows.push(row);
  }

  gradesState.activeSemester = semLabel;
  saveGradesState();
  closeGradeAddModal();
  renderGradesView();
  if (typeof showToast === 'function') {
    showToast(editId ? `Đã cập nhật điểm "${row.name || row.code}"!` : `Đã thêm "${row.name || row.code}" vào Bảng điểm!`);
  }
}

function deleteGradeRow(semKey, rowId) {
  const sem = gradesState.semesters[semKey];
  if (!sem || !Array.isArray(sem.rows)) return;
  const idx = sem.rows.findIndex((r) => r.id === rowId);
  if (idx < 0) return;
  const removed = sem.rows[idx];
  const savedSemMeta = { label: sem.label || semKey, summary: { ...(sem.summary || {}) } };
  if (typeof recordSyncDeletion === 'function') recordSyncDeletion(rowId);
  sem.rows = sem.rows.filter((r) => r.id !== rowId);
  if (sem.rows.length === 0) {
    delete gradesState.semesters[semKey];
  }
  saveGradesState();
  renderGradesView();
  if (typeof pushUndoAction === 'function') {
    pushUndoAction(`Đã xóa môn "${removed.name || removed.code}" khỏi Bảng điểm`, () => {
      if (typeof clearSyncDeletion === 'function') clearSyncDeletion(rowId);
      removed.updatedAt = Date.now();
      if (!gradesState.semesters[semKey]) {
        gradesState.semesters[semKey] = { label: savedSemMeta.label, rows: [], summary: savedSemMeta.summary };
      }
      gradesState.semesters[semKey].rows.splice(Math.min(idx, gradesState.semesters[semKey].rows.length), 0, removed);
      saveGradesState();
      renderGradesView();
    });
  } else if (typeof showToast === 'function') {
    showToast('Đã xóa học phần khỏi Bảng điểm');
  }
}

// ============================================================================
// HUTECH GRADES SYNC RECEIVER (postMessage + #import-grades= Hash)
// ============================================================================
function importGradesFromHutechPayload(payload) {
  if (!payload || !payload.semesters || typeof payload.semesters !== 'object') return false;
  const importedSems = Object.entries(payload.semesters);
  if (importedSems.length === 0) return false;

  let totalRows = 0;
  let firstSemKey = '';

  importedSems.forEach(([semKeyRaw, semData]) => {
    if (!semData || !Array.isArray(semData.rows) || semData.rows.length === 0) return;
    const semKey = String(semData.label || semKeyRaw).replace(/\s+/g, ' ').trim();
    const rows = semData.rows.map((r, i) => normalizeGradeRow(r, i)).filter((r) => r.code || r.name);
    if (rows.length === 0) return;

    const prevSummary = gradesState.semesters[semKey]?.summary || {};
    const incomingSummary = semData.summary || {};
    gradesState.semesters[semKey] = {
      label: semKey,
      rows,
      summary: {
        gpaSem4: incomingSummary.gpaSem4 || prevSummary.gpaSem4 || '',
        gpaCum4: incomingSummary.gpaCum4 || prevSummary.gpaCum4 || '',
        creditsEarned: incomingSummary.creditsEarned || prevSummary.creditsEarned || '',
        creditsCum: incomingSummary.creditsCum || prevSummary.creditsCum || '',
      },
    };
    totalRows += rows.length;
    if (!firstSemKey) firstSemKey = semKey;
  });

  if (totalRows === 0) return false;

  // Keep user's previously saved semester choice if still valid; otherwise default to the most recent semester
  const sortedKeys = getSortedGradeSemesterKeys();
  const hasSavedChoice =
    gradesState.activeSemester &&
    (gradesState.activeSemester === 'Tất cả' || Boolean(gradesState.semesters[gradesState.activeSemester]));
  if (!hasSavedChoice) {
    gradesState.activeSemester = sortedKeys[0] || firstSemKey || 'Tất cả';
  }
  saveGradesState();

  try {
    localStorage.setItem(
      GRADES_SYNC_META_KEY,
      JSON.stringify({
        source: payload.source || 'hutech-grades',
        syncedAt: payload.syncedAt || new Date().toISOString(),
        count: totalRows,
        semesterCount: Object.keys(gradesState.semesters).length,
      })
    );
  } catch (e) {}

  if (typeof switchTab === 'function') switchTab('grades');
  else renderGradesView();
  if (typeof triggerHaptic === 'function') triggerHaptic(15);
  if (typeof showToast === 'function') {
    showToast(`Đã đồng bộ ${totalRows} học phần Bảng điểm từ HUTECH!`);
  }
  return true;
}

function checkGradesHashImport() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#import-grades=')) return;
  try {
    const encoded = hash.slice('#import-grades='.length);
    const payload = typeof decodeTimetableBase64Url === 'function' ? decodeTimetableBase64Url(encoded) : null;
    if (payload) importGradesFromHutechPayload(payload);
  } catch (err) {
    if (typeof showToast === 'function') showToast('Không đọc được dữ liệu Bảng điểm từ đường dẫn đồng bộ.');
  } finally {
    try {
      history.replaceState(null, '', window.location.pathname + window.location.search + '#grades');
    } catch (e) {
      window.location.hash = '#grades';
    }
  }
}

function initGradesSyncReceiver() {
  loadGradesState();
  if (!gradesSyncListenerBound) {
    gradesSyncListenerBound = true;
    window.addEventListener('message', (event) => {
      if (!event || !event.data || event.data.type !== 'KANO_IMPORT_GRADES') return;
      importGradesFromHutechPayload(event.data.payload);
    });
    window.addEventListener('hashchange', checkGradesHashImport);
  }
  checkGradesHashImport();
}

if (document.readyState === 'complete') {
  setTimeout(initGradesSyncReceiver, 120);
} else {
  window.addEventListener('load', () => setTimeout(initGradesSyncReceiver, 120));
}
