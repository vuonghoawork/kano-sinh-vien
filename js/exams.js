// ============================================================================
// KANO SINH VIÊN — EXAMS / LỊCH THI SINH VIÊN (10 COLUMNS + DAY/LIST + HUTECH SYNC)
// Syncs with HUTECH Portal (/sinh-vien/lich-thi), localStorage, JSON, Gist & Firebase
// ============================================================================

const EXAMS_KEY = 'kano_sv_exams_v1';
const EXAMS_SYNC_META_KEY = 'kano_sv_exams_sync_v1';

let examsState = {
  activeSemester: '',
  viewMode: 'list', // 'list' | 'day'
  semesters: {}, // { [semLabel]: { label, maHocKy, rows: [...] } }
};
let examsSearchQuery = '';
let examsSyncListenerBound = false;

function normalizeExamRow(r = {}, idx = 0) {
  return {
    id: String(r.id || r.maLichThi || `ex_${Date.now()}_${idx}`),
    code: String(r.code || r.ma_hp || '').trim().toUpperCase(),
    name: String(r.name || r.ten_hp || '').trim(),
    group: String(r.group ?? r.nhom ?? '').trim(),
    labGroup: String(r.labGroup ?? r.to ?? '').trim(),
    examDate: String(r.examDate ?? r.ngay_thi ?? '').trim(),
    startTime: String(r.startTime ?? r.gio_thi ?? '').trim(),
    duration: String(r.duration ?? r.so_phut ?? '').trim(),
    room: String(r.room ?? r.phong_thi ?? '').trim(),
    format: String(r.format ?? r.hinh_thuc_thi ?? '').trim(),
    status: String(r.status ?? r.tinh_trang_don ?? '').trim(),
    maHocKy: String(r.maHocKy ?? r.ma_hoc_ky ?? '').trim(),
  };
}

function loadExamsState() {
  try {
    const raw = localStorage.getItem(EXAMS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && parsed.semesters && typeof parsed.semesters === 'object') {
      examsState = {
        activeSemester: typeof parsed.activeSemester === 'string' ? parsed.activeSemester : '',
        viewMode: parsed.viewMode === 'day' ? 'day' : 'list',
        semesters: parsed.semesters,
      };
    } else {
      examsState = { activeSemester: '', viewMode: 'list', semesters: {} };
    }
  } catch (e) {
    examsState = { activeSemester: '', viewMode: 'list', semesters: {} };
  }
}

function saveExamsState() {
  try {
    localStorage.setItem(EXAMS_KEY, JSON.stringify(examsState));
  } catch (e) {}
}

function getSortedExamSemesterKeys() {
  const keys = Object.keys(examsState.semesters || {}).filter(
    (k) => examsState.semesters[k] && Array.isArray(examsState.semesters[k].rows)
  );
  const parseRank = (lbl) => {
    const yr = lbl.match(/(\d{4})\s*[-–]\s*(\d{4})/);
    const hk = lbl.match(/Học kỳ\s*(\d+)/i);
    const yNum = yr ? parseInt(yr[1], 10) : 0;
    const hNum = hk ? parseInt(hk[1], 10) : 0;
    return yNum * 10 + hNum;
  };
  return keys.sort((a, b) => parseRank(b) - parseRank(a) || b.localeCompare(a, 'vi'));
}

function parseVnExamDate(dateStr, timeStr = '') {
  const s = String(dateStr || '').trim();
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  let yr, mo, dy;
  if (m) {
    dy = parseInt(m[1], 10);
    mo = parseInt(m[2], 10) - 1;
    yr = parseInt(m[3], 10);
  } else {
    const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!iso) return null;
    yr = parseInt(iso[1], 10);
    mo = parseInt(iso[2], 10) - 1;
    dy = parseInt(iso[3], 10);
  }
  let hh = 0;
  let mm = 0;
  const tm = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (tm) {
    hh = parseInt(tm[1], 10);
    mm = parseInt(tm[2], 10);
  }
  const dt = new Date(yr, mo, dy, hh, mm, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function getExamCountdownInfo(dateStr, timeStr = '') {
  const dt = parseVnExamDate(dateStr, timeStr);
  if (!dt) return { diffDays: null, label: '', badgeCls: '' };
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const examStart = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 0, 0, 0, 0);
  const diffDays = Math.round((examStart - todayStart) / 86400000);
  if (diffDays < 0) {
    return { diffDays, label: 'Đã thi', badgeCls: 'bg-slate-100 text-slate-500 border-slate-200' };
  }
  if (diffDays === 0) {
    return { diffDays, label: 'Thi hôm nay!', badgeCls: 'bg-rose-50 text-rose-700 border-rose-200' };
  }
  if (diffDays === 1) {
    return { diffDays, label: 'Ngày mai', badgeCls: 'bg-orange-50 text-orange-800 border-orange-200' };
  }
  if (diffDays <= 7) {
    return { diffDays, label: `Còn ${diffDays} ngày`, badgeCls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  return { diffDays, label: `Còn ${diffDays} ngày`, badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
}

function openHutechExamsPortal() {
  if (typeof openSchoolPortalSyncModal === 'function') {
    openSchoolPortalSyncModal('exams');
    return;
  }
  window.open('https://hocvudientu.hutech.edu.vn/sinh-vien/lich-thi', '_blank', 'noopener');
}

function selectExamsSemester(val) {
  examsState.activeSemester = val || '';
  saveExamsState();
  renderExamsView();
}

function setExamsViewMode(mode) {
  examsState.viewMode = mode === 'day' ? 'day' : 'list';
  saveExamsState();
  renderExamsView();
}

function setExamsSearchQuery(q) {
  examsSearchQuery = String(q || '');
  renderExamsView();
}

function getExamFormatBadgeHtml(fmt) {
  const f = String(fmt || '').trim();
  if (!f) return '';
  let cls = 'bg-slate-100 text-slate-700 border-slate-200';
  if (/máy tính|trắc nghiệm|tn/i.test(f)) cls = 'bg-indigo-50 text-indigo-700 border-indigo-200';
  else if (/tự luận/i.test(f)) cls = 'bg-blue-50 text-blue-700 border-blue-200';
  else if (/vấn đáp|thực hành|đồ án|tiểu luận/i.test(f)) cls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  return `<span class="inline-flex items-center px-2 py-0.5 rounded-lg border text-[11px] font-bold whitespace-nowrap ${cls}">${escapeHtml(f)}</span>`;
}

function renderExamsView() {
  const wrap = document.getElementById('examsViewWrap');
  if (!wrap) return;

  const semKeys = getSortedExamSemesterKeys();
  const activeSem =
    examsState.activeSemester &&
    (examsState.activeSemester === 'Tất cả' || examsState.semesters[examsState.activeSemester])
      ? examsState.activeSemester
      : semKeys[0] || '';
  const viewMode = examsState.viewMode === 'day' ? 'day' : 'list';

  const semsToShow = activeSem === 'Tất cả' ? semKeys : activeSem && examsState.semesters[activeSem] ? [activeSem] : [];
  const allVisibleRows = [];
  semsToShow.forEach((sk) => {
    const arr = Array.isArray(examsState.semesters[sk]?.rows) ? examsState.semesters[sk].rows : [];
    arr.forEach((r) => allVisibleRows.push({ ...r, _semKey: sk }));
  });

  // KPI calculations
  let upcomingCount = 0;
  let pastCount = 0;
  let nearestExam = null;
  let nearestDiff = Infinity;
  allVisibleRows.forEach((r) => {
    const info = getExamCountdownInfo(r.examDate, r.startTime);
    if (info.diffDays !== null) {
      if (info.diffDays >= 0) {
        upcomingCount++;
        if (info.diffDays < nearestDiff) {
          nearestDiff = info.diffDays;
          nearestExam = { ...r, _cd: info };
        }
      } else {
        pastCount++;
      }
    }
  });

  let syncBadgeHtml = '';
  try {
    const rawSync = localStorage.getItem(EXAMS_SYNC_META_KEY);
    if (rawSync) {
      const meta = JSON.parse(rawSync);
      if (meta && meta.syncedAt) {
        syncBadgeHtml = `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-bold">✓ HUTECH · ${meta.count || 0} môn thi</span>`;
      }
    }
  } catch (e) {}

  const formatShortSemPill = (lbl) => {
    const m = String(lbl || '').match(/Học kỳ\s*(\d+)\s*[-–,]?\s*năm học\s*(\d{4})\s*[-–]\s*(\d{4})/i);
    if (m) return `HK${m[1]} · ${m[2]}-${m[3]}`;
    return lbl;
  };

  const semOptionsHtml = [
    ...semKeys.map(
      (k) => `<option value="${escapeHtml(k)}" ${activeSem === k ? 'selected' : ''}>${escapeHtml(k)}</option>`
    ),
    `<option value="Tất cả" ${activeSem === 'Tất cả' ? 'selected' : ''}>Tất cả (${semKeys.length} học kỳ)</option>`,
  ].join('');

  const semPillsHtml =
    semKeys.length > 0
      ? [
          ...semKeys.map((k) => {
            const isAct = activeSem === k;
            const cnt = Array.isArray(examsState.semesters[k]?.rows) ? examsState.semesters[k].rows.length : 0;
            return `<button type="button" onclick="selectExamsSemester('${escapeHtml(k).replace(/'/g, "\\'")}')"
              class="px-3 py-1.5 rounded-xl border text-[11px] font-bold whitespace-nowrap transition ${
                isAct
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }">${escapeHtml(formatShortSemPill(k))} <span class="opacity-75">(${cnt})</span></button>`;
          }),
          `<button type="button" onclick="selectExamsSemester('Tất cả')"
            class="px-3 py-1.5 rounded-xl border text-[11px] font-bold whitespace-nowrap transition ${
              activeSem === 'Tất cả'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
            }">📚 Tất cả (${semKeys.length} HK)</button>`,
        ].join('')
      : '';

  const qLower = examsSearchQuery.trim().toLowerCase();

  const contentHtml =
    semsToShow.length === 0
      ? `<div class="bg-white rounded-2xl border border-dashed border-slate-300 p-8 sm:p-10 text-center space-y-3">
          <div class="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 mx-auto flex items-center justify-center">
            <i data-lucide="calendar-clock" class="w-6 h-6"></i>
          </div>
          <div class="flex items-center justify-center gap-1.5 flex-wrap">
            <h4 class="text-sm font-extrabold text-slate-900">Chưa có dữ liệu Lịch thi</h4>
            <span class="kano-help-tip">
              <button type="button" class="kano-help-tip-btn" aria-label="Xem hướng dẫn đồng bộ lịch thi" aria-expanded="false">?</button>
              <span class="kano-help-tip-popover" role="tooltip">Bấm <strong>Đồng bộ tại web trường</strong> để chọn trường khu vực Miền Nam và mở cổng sinh viên (hiện đã hỗ trợ HUTECH với nút nổi <strong>📝 Đồng bộ Lịch thi → Kano</strong>), hoặc tự thêm môn thi thủ công.</span>
            </span>
          </div>
          <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button type="button" onclick="openAiAdvisorModal()"
              title="Trợ lý AI cảnh báo dồn lịch thi & xếp khung giờ ôn tập theo TKB"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold transition">
              <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
              <span>Lập lịch ôn AI</span>
            </button>
            <button type="button" onclick="openSchoolPortalSyncModal('exams')"
              class="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
              <span>Đồng bộ tại web trường</span>
            </button>
            <button type="button" onclick="openExamAddModal()"
              class="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition">
              <i data-lucide="plus" class="w-4 h-4"></i>
              <span>Thêm lịch thi thủ công</span>
            </button>
          </div>
        </div>`
      : semsToShow
          .map((semKey) => {
            const sem = examsState.semesters[semKey];
            const rawRows = Array.isArray(sem.rows) ? [...sem.rows] : [];
            // Sort chronologically by exam date & start time
            rawRows.sort((a, b) => {
              const da = parseVnExamDate(a.examDate, a.startTime);
              const db = parseVnExamDate(b.examDate, b.startTime);
              if (da && db) return da - db;
              if (da) return -1;
              if (db) return 1;
              return (a.code || '').localeCompare(b.code || '');
            });

            const rows = qLower
              ? rawRows.filter(
                  (r) =>
                    (r.code || '').toLowerCase().includes(qLower) ||
                    (r.name || '').toLowerCase().includes(qLower) ||
                    (r.room || '').toLowerCase().includes(qLower) ||
                    (r.format || '').toLowerCase().includes(qLower)
                )
              : rawRows;

            let bodyBlock = '';
            if (viewMode === 'day') {
              if (rows.length === 0) {
                bodyBlock = `<div class="p-6 text-center text-xs text-slate-400">Không có lịch thi nào khớp từ khóa "${escapeHtml(examsSearchQuery)}".</div>`;
              } else {
                const byDate = {};
                rows.forEach((r) => {
                  const dKey = r.examDate || 'Chưa có ngày thi';
                  if (!byDate[dKey]) byDate[dKey] = [];
                  byDate[dKey].push(r);
                });
                bodyBlock = `<div class="p-4 space-y-3.5">` + Object.entries(byDate)
                  .map(([dKey, items]) => {
                    const cd = getExamCountdownInfo(dKey, items[0]?.startTime);
                    const dt = parseVnExamDate(dKey);
                    const dayNames = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
                    const dayPrefix = dt ? `${dayNames[dt.getDay()]}, ` : '';
                    return `
                      <div class="rounded-xl border border-slate-200/80 overflow-hidden bg-slate-50">
                        <div class="px-3.5 py-2 bg-white border-b border-slate-200/80 flex items-center justify-between gap-2 flex-wrap">
                          <span class="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                            <i data-lucide="calendar" class="w-3.5 h-3.5 text-blue-600"></i>
                            ${escapeHtml(dayPrefix + dKey)}
                          </span>
                          ${cd.label ? `<span class="px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${cd.badgeCls}">${escapeHtml(cd.label)}</span>` : ''}
                        </div>
                        <div class="p-3 space-y-2">
                          ${items
                            .map(
                              (r) => `
                            <div class="hover-card p-3 rounded-xl bg-white border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <div class="min-w-0 space-y-1">
                                <div class="flex items-center gap-1.5 flex-wrap">
                                  <span class="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200/80 text-[10px] font-extrabold">${escapeHtml(r.code || '—')}</span>
                                  ${getExamFormatBadgeHtml(r.format)}
                                  ${r.group ? `<span class="text-[10px] font-semibold text-slate-500">Nhóm ${escapeHtml(r.group)}${r.labGroup ? ` · Tổ ${escapeHtml(r.labGroup)}` : ''}</span>` : ''}
                                </div>
                                <div class="text-xs sm:text-sm font-bold text-slate-900">${escapeHtml(r.name || '—')}</div>
                                ${r.status ? `<div class="text-[11px] font-semibold text-amber-800">Tình trạng: ${escapeHtml(r.status)}</div>` : ''}
                              </div>
                              <div class="flex items-center gap-2 shrink-0 flex-wrap">
                                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-xs font-extrabold tabular-nums">
                                  <i data-lucide="clock" class="w-3.5 h-3.5"></i> ${escapeHtml(r.startTime || '--:--')}${r.duration ? ` (${escapeHtml(r.duration)}p)` : ''}
                                </span>
                                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-xs font-extrabold">
                                  <i data-lucide="map-pin" class="w-3.5 h-3.5"></i> ${escapeHtml(r.room || 'Chưa xếp phòng')}
                                </span>
                                <button type="button" onclick="addExamToMustKanban('${escapeHtml(semKey).replace(/'/g, "\\'")}', '${escapeHtml(r.id)}')" title="Đưa môn thi này vào nhóm Sống còn (Kanban)"
                                  class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 text-[11px] font-bold transition">
                                  <i data-lucide="plus" class="w-3 h-3"></i>
                                  <span>Sống còn</span>
                                </button>
                                <button type="button" onclick="generateExamStudyPlan('${escapeHtml(semKey).replace(/'/g, "\\'")}', '${escapeHtml(r.id)}')" title="Tạo lộ trình ôn thi 14-7-3-1 ngày vào Kanban & Tự học"
                                  class="p-1.5 rounded-lg text-amber-600 hover:text-amber-700 hover:bg-amber-50 transition">
                                  <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                                </button>
                                <button type="button" onclick="openEditExamModal('${escapeHtml(semKey).replace(/'/g, "\\'")}', '${escapeHtml(r.id)}')" title="Chỉnh sửa"
                                  class="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition">
                                  <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                                </button>
                                <button type="button" onclick="deleteExamRow('${escapeHtml(semKey).replace(/'/g, "\\'")}', '${escapeHtml(r.id)}')" title="Xóa"
                                  class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                                </button>
                              </div>
                            </div>
                          `
                            )
                            .join('')}
                        </div>
                      </div>
                    `;
                  })
                  .join('') + `</div>`;
              }
            } else {
              const rowsHtml =
                rows.length === 0
                  ? `<tr><td colspan="11" class="px-4 py-6 text-center text-xs text-slate-400">Không có lịch thi nào khớp từ khóa "${escapeHtml(examsSearchQuery)}".</td></tr>`
                  : rows
                      .map((r, idx) => {
                        const stripeBg = idx % 2 === 1 ? 'bg-slate-50' : 'bg-white';
                        const cd = getExamCountdownInfo(r.examDate, r.startTime);
                        return `
                          <tr class="${stripeBg} border-t border-slate-200/80 hover:bg-slate-100 transition-colors">
                            <td class="px-3 py-2.5 text-xs font-extrabold text-blue-700 whitespace-nowrap border-r border-slate-100">${escapeHtml(r.code || '—')}</td>
                            <td class="px-3 py-2.5 text-xs font-bold text-slate-900 min-w-[190px] border-r border-slate-100">
                              <div>${escapeHtml(r.name || '—')}</div>
                              ${cd.label ? `<span class="inline-block mt-1 px-1.5 py-0.2 rounded border text-[10px] font-bold ${cd.badgeCls}">${escapeHtml(cd.label)}</span>` : ''}
                            </td>
                            <td class="px-2.5 py-2.5 text-xs font-semibold text-slate-700 text-center tabular-nums whitespace-nowrap border-r border-slate-100">${escapeHtml(r.group)}</td>
                            <td class="px-2.5 py-2.5 text-xs font-semibold text-slate-700 text-center tabular-nums whitespace-nowrap border-r border-slate-100">${escapeHtml(r.labGroup)}</td>
                            <td class="px-3 py-2.5 text-xs font-extrabold text-slate-900 text-center tabular-nums whitespace-nowrap border-r border-slate-100">${escapeHtml(r.examDate)}</td>
                            <td class="px-2.5 py-2.5 text-xs font-extrabold text-indigo-700 text-center tabular-nums whitespace-nowrap border-r border-slate-100">${escapeHtml(r.startTime)}</td>
                            <td class="px-2.5 py-2.5 text-xs font-semibold text-slate-700 text-center tabular-nums whitespace-nowrap border-r border-slate-100">${escapeHtml(r.duration)}</td>
                            <td class="px-3 py-2.5 text-xs font-extrabold text-emerald-700 text-center whitespace-nowrap border-r border-slate-100">${escapeHtml(r.room)}</td>
                            <td class="px-3 py-2.5 text-center whitespace-nowrap border-r border-slate-100">${getExamFormatBadgeHtml(r.format)}</td>
                            <td class="px-3 py-2.5 text-xs font-medium text-slate-600 min-w-[110px] border-r border-slate-100">${escapeHtml(r.status)}</td>
                            <td class="px-2 py-2 text-center whitespace-nowrap">
                              <div class="inline-flex items-center gap-0.5">
                                <button type="button" onclick="addExamToMustKanban('${escapeHtml(semKey).replace(/'/g, "\\'")}', '${escapeHtml(r.id)}')" title="Đưa môn thi này vào nhóm Sống còn (Kanban)"
                                  class="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 text-[10px] font-bold transition">
                                  <i data-lucide="plus" class="w-3 h-3"></i>
                                  <span>Sống còn</span>
                                </button>
                                <button type="button" onclick="generateExamStudyPlan('${escapeHtml(semKey).replace(/'/g, "\\'")}', '${escapeHtml(r.id)}')" title="Tạo lộ trình ôn thi 14-7-3-1 ngày vào Kanban & Tự học"
                                  class="p-1.5 rounded-lg text-amber-600 hover:text-amber-700 hover:bg-amber-50 transition">
                                  <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                                </button>
                                <button type="button" onclick="openEditExamModal('${escapeHtml(semKey).replace(/'/g, "\\'")}', '${escapeHtml(r.id)}')" title="Chỉnh sửa lịch thi"
                                  class="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition">
                                  <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                                </button>
                                <button type="button" onclick="deleteExamRow('${escapeHtml(semKey).replace(/'/g, "\\'")}', '${escapeHtml(r.id)}')" title="Xóa lịch thi"
                                  class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                                </button>
                              </div>
                            </td>
                          </tr>
                        `;
                      })
                      .join('');

              bodyBlock = `
                <div class="overflow-x-auto study-scroll">
                  <table class="w-full border-collapse text-left">
                    <thead>
                      <tr class="bg-blue-600 text-white text-[11px] font-extrabold uppercase tracking-wide">
                        <th class="px-3 py-3 whitespace-nowrap border-r border-blue-500/50">Mã HP</th>
                        <th class="px-3 py-3 whitespace-nowrap border-r border-blue-500/50">Tên HP</th>
                        <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Nhóm thi</th>
                        <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Tổ thi</th>
                        <th class="px-3 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Ngày thi</th>
                        <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Giờ BĐ</th>
                        <th class="px-2.5 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Số phút</th>
                        <th class="px-3 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Phòng</th>
                        <th class="px-3 py-3 text-center whitespace-nowrap border-r border-blue-500/50">Hình thức thi</th>
                        <th class="px-3 py-3 whitespace-nowrap border-r border-blue-500/50">Tình trạng lịch thi</th>
                        <th class="px-2 py-3 text-center whitespace-nowrap">Sửa</th>
                      </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                  </table>
                </div>
              `;
            }

            return `
              <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div class="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-blue-50 text-blue-700 border border-blue-200/80 text-xs font-extrabold">
                      <i data-lucide="calendar-clock" class="w-3.5 h-3.5"></i>
                      ${escapeHtml(sem.label || semKey)}
                    </span>
                    <span class="px-2.5 py-1 rounded-xl bg-white border border-slate-200/80 text-xs font-bold text-slate-700">
                      ${rawRows.length} môn thi
                    </span>
                  </div>
                  <button type="button" onclick="openExamAddModal('${escapeHtml(semKey).replace(/'/g, "\\'")}')"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-slate-200 text-[11px] font-bold transition">
                    <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                    <span>Thêm môn thi</span>
                  </button>
                </div>
                ${bodyBlock}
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
                <i data-lucide="calendar-clock" class="w-4 h-4 text-blue-600"></i>
                ${escapeHtml(typeof getTabDisplayTitle === 'function' ? getTabDisplayTitle('exams') : 'Lịch thi sinh viên')}
              </h3>
              <span class="kano-help-tip">
                <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả lịch thi" aria-expanded="false">?</button>
                <span class="kano-help-tip-popover" role="tooltip">Theo dõi ngày giờ thi, phòng thi, hình thức thi &amp; đếm ngược — đồng bộ 1 chạm từ HUTECH.</span>
              </span>
              ${syncBadgeHtml}
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
            ${
              upcomingCount > 0
                ? `<button type="button" onclick="generateAllUpcomingExamPlans()"
                    title="Tự động tạo chuỗi task ôn thi 14–7–3–1 ngày vào Kanban & Spaced Repetition cho tất cả môn sắp thi"
                    class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold transition">
                    <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                    <span>Lộ trình ôn thi (${upcomingCount})</span>
                  </button>`
                : ''
            }
            <button type="button" onclick="openAiAdvisorModal()"
              title="Trợ lý AI cảnh báo dồn lịch thi & xếp khung giờ ôn tập theo TKB"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold transition">
              <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
              <span>Lập lịch ôn AI</span>
            </button>
            <button type="button" onclick="openSchoolPortalSyncModal('exams')"
              title="Chọn trường để đồng bộ Lịch thi trực tiếp từ cổng sinh viên"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold transition">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
              <span>Đồng bộ tại web trường</span>
            </button>
            <button type="button" onclick="openExamAddModal()"
              class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-bold shadow-sm shadow-blue-600/20 transition">
              <i data-lucide="plus" class="w-4 h-4"></i>
              <span>Thêm lịch thi</span>
            </button>
          </div>
        </div>

        <!-- 4 KPI Cards -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div class="p-3 rounded-xl bg-blue-50 border border-blue-200/80">
            <div class="text-[11px] font-semibold text-blue-700">Tổng môn thi</div>
            <div class="text-base sm:text-lg font-extrabold text-blue-800 mt-0.5 tabular-nums">${allVisibleRows.length} môn</div>
          </div>
          <div class="p-3 rounded-xl bg-amber-50 border border-amber-200/80">
            <div class="text-[11px] font-semibold text-amber-800">Môn sắp thi</div>
            <div class="text-base sm:text-lg font-extrabold text-amber-900 mt-0.5 tabular-nums">${upcomingCount} môn</div>
          </div>
          <div class="p-3 rounded-xl bg-indigo-50 border border-indigo-200/80">
            <div class="text-[11px] font-semibold text-indigo-700">Môn thi gần nhất</div>
            <div class="text-xs sm:text-sm font-extrabold text-indigo-800 mt-0.5 truncate" title="${escapeHtml(nearestExam ? `${nearestExam.code} - ${nearestExam.name}` : '')}">
              ${nearestExam ? `${escapeHtml(nearestExam.code)} · ${escapeHtml(nearestExam.examDate)}` : 'Không có'}
            </div>
          </div>
          <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200/80">
            <div class="text-[11px] font-semibold text-emerald-700">Đã hoàn thành</div>
            <div class="text-base sm:text-lg font-extrabold text-emerald-800 mt-0.5 tabular-nums">${pastCount} môn</div>
          </div>
        </div>

        <!-- View Mode Toggle (Xem theo ngày / Xem theo danh sách), Semester Pills & Search -->
        ${
          semKeys.length > 0
            ? `<div class="space-y-2.5 pt-2.5 border-t border-slate-100">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80">
                    <button type="button" onclick="setExamsViewMode('day')"
                      class="px-3 py-1.5 rounded-lg text-[11px] font-bold transition ${
                        viewMode === 'day' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }">📅 Xem theo ngày</button>
                    <button type="button" onclick="setExamsViewMode('list')"
                      class="px-3 py-1.5 rounded-lg text-[11px] font-bold transition ${
                        viewMode === 'list' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }">📋 Xem theo danh sách</button>
                  </div>
                  <div class="flex items-center gap-1.5 overflow-x-auto pb-0.5 study-scroll">
                    ${semPillsHtml}
                  </div>
                </div>
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div class="relative flex-1 max-w-sm">
                    <input type="text" value="${escapeHtml(examsSearchQuery)}" oninput="setExamsSearchQuery(this.value)"
                      placeholder="Tìm theo Mã HP, Tên môn, Phòng thi, Hình thức..."
                      class="w-full min-h-[36px] pl-3 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
                  </div>
                  <select aria-label="Chọn học kỳ lịch thi" onchange="selectExamsSemester(this.value)"
                    class="min-h-[38px] sm:min-w-[260px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30">
                    ${semOptionsHtml}
                  </select>
                </div>
              </div>`
            : ''
        }
      </div>

      <!-- Exam Tables / Day Cards -->
      <div class="space-y-4">
        ${contentHtml}
      </div>
    </div>
  `;

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

// ============================================================================
// ADD / EDIT / DELETE EXAM MODAL
// ============================================================================
function openExamAddModal(prefillSem = '') {
  const modal = document.getElementById('examAddModal');
  if (!modal) return;
  const form = document.getElementById('examEntryForm');
  if (form) form.reset();
  document.getElementById('examEditId').value = '';
  document.getElementById('examEditOrigSem').value = '';
  document.getElementById('examModalTitleText').textContent = 'Thêm môn vào Lịch thi';
  document.getElementById('examModalSubmitText').textContent = 'Lưu lịch thi';

  const semKeys = getSortedExamSemesterKeys();
  const defSem =
    prefillSem ||
    (examsState.activeSemester && examsState.activeSemester !== 'Tất cả'
      ? examsState.activeSemester
      : semKeys[0] || 'Học kỳ 1 năm học 2026 - 2027');
  document.getElementById('examSemesterInput').value = defSem;
  document.getElementById('examDurationInput').value = '90';
  document.getElementById('examFormatInput').value = 'Tự luận';

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => document.getElementById('examCodeInput')?.focus(), 60);
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function addExamToMustKanban(semKey, rowId) {
  const sem = examsState && examsState.semesters ? examsState.semesters[semKey] : null;
  const r = sem && Array.isArray(sem.rows) ? sem.rows.find((x) => x.id === rowId) : null;
  if (!r || typeof tasks === 'undefined' || !Array.isArray(tasks)) return;

  const title = `Thi: ${r.name || r.code || 'Môn thi'}`;
  let deadline = '';
  const m = String(r.examDate || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) deadline = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  else if (/^\d{4}-\d{2}-\d{2}$/.test(String(r.examDate || '').trim())) deadline = String(r.examDate).trim();

  const contentLines = [
    r.code ? `Mã học phần: ${r.code}${r.group ? ` · Nhóm ${r.group}` : ''}` : '',
    `Ngày thi: ${r.examDate || 'Chưa rõ'} · Giờ: ${r.startTime || '--:--'}${r.duration ? ` (${r.duration} phút)` : ''}`,
    `Phòng thi: ${r.room || 'Chưa xếp phòng'}${r.format ? ` · Hình thức: ${r.format}` : ''}`,
    r.status ? `Ghi chú: ${r.status}` : '',
  ].filter(Boolean);

  const dup = tasks.find((t) => t.category === 'must' && t.title === title && t.deadline === deadline);
  if (dup) {
    if (typeof showToast === 'function') showToast(`"${title}" đã có sẵn trong nhóm Sống còn!`);
    return;
  }

  const now = Date.now();
  tasks.unshift({
    id: `t_exam_${now}_${Math.random().toString(36).slice(2, 5)}`,
    title,
    content: contentLines.join('\n'),
    hours: 2,
    category: 'must',
    deadline,
    completed: false,
    consequenceLevel: 'high',
    consequence: 'Bỏ lỡ hoặc không chuẩn bị kịp kỳ thi sẽ bị 0 điểm học phần và phải học lại.',
    createdAt: now,
    updatedAt: now,
  });

  if (typeof saveTasks === 'function') saveTasks();
  if (typeof renderDashboard === 'function') renderDashboard();
  if (typeof triggerHaptic === 'function') triggerHaptic(12);
  if (typeof showToast === 'function') showToast(`Đã thêm "${title}" vào nhóm Sống còn!`);
}
window.addExamToMustKanban = addExamToMustKanban;

function openEditExamModal(semKey, rowId) {
  const sem = examsState.semesters[semKey];
  if (!sem || !Array.isArray(sem.rows)) return;
  const row = sem.rows.find((r) => r.id === rowId);
  const modal = document.getElementById('examAddModal');
  if (!row || !modal) return;

  document.getElementById('examEditId').value = row.id;
  document.getElementById('examEditOrigSem').value = semKey;
  document.getElementById('examModalTitleText').textContent = 'Chỉnh sửa Lịch thi';
  document.getElementById('examModalSubmitText').textContent = 'Lưu thay đổi';

  document.getElementById('examSemesterInput').value = sem.label || semKey;
  document.getElementById('examCodeInput').value = row.code || '';
  document.getElementById('examNameInput').value = row.name || '';
  document.getElementById('examGroupInput').value = row.group || '';
  document.getElementById('examLabGroupInput').value = row.labGroup || '';
  document.getElementById('examDateInput').value = row.examDate || '';
  document.getElementById('examTimeInput').value = row.startTime || '';
  document.getElementById('examDurationInput').value = row.duration || '';
  document.getElementById('examRoomInput').value = row.room || '';
  document.getElementById('examFormatInput').value = row.format || '';
  document.getElementById('examStatusInput').value = row.status || '';

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => document.getElementById('examNameInput')?.focus(), 60);
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeExamAddModal() {
  const modal = document.getElementById('examAddModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function saveExamEntry(e) {
  e.preventDefault();
  const editId = document.getElementById('examEditId').value.trim();
  const origSem = document.getElementById('examEditOrigSem').value.trim();
  const semLabel = document.getElementById('examSemesterInput').value.trim() || 'Học kỳ hiện tại';
  const row = normalizeExamRow({
    id: editId || `ex_${Date.now()}`,
    code: document.getElementById('examCodeInput').value,
    name: document.getElementById('examNameInput').value,
    group: document.getElementById('examGroupInput').value,
    labGroup: document.getElementById('examLabGroupInput').value,
    examDate: document.getElementById('examDateInput').value,
    startTime: document.getElementById('examTimeInput').value,
    duration: document.getElementById('examDurationInput').value,
    room: document.getElementById('examRoomInput').value,
    format: document.getElementById('examFormatInput').value,
    status: document.getElementById('examStatusInput').value,
  });
  if (!row.code && !row.name) return;

  if (!examsState.semesters[semLabel]) {
    examsState.semesters[semLabel] = { label: semLabel, rows: [] };
  }

  if (editId && origSem && examsState.semesters[origSem]) {
    if (origSem === semLabel) {
      const idx = examsState.semesters[origSem].rows.findIndex((r) => r.id === editId);
      if (idx >= 0) examsState.semesters[origSem].rows[idx] = row;
      else examsState.semesters[semLabel].rows.push(row);
    } else {
      examsState.semesters[origSem].rows = examsState.semesters[origSem].rows.filter((r) => r.id !== editId);
      examsState.semesters[semLabel].rows.push(row);
    }
  } else {
    examsState.semesters[semLabel].rows.push(row);
  }

  examsState.activeSemester = semLabel;
  saveExamsState();
  closeExamAddModal();
  renderExamsView();
  if (typeof showToast === 'function') {
    showToast(editId ? `Đã cập nhật lịch thi "${row.name || row.code}"!` : `Đã thêm "${row.name || row.code}" vào Lịch thi!`);
  }
}

function deleteExamRow(semKey, rowId) {
  const sem = examsState.semesters[semKey];
  if (!sem || !Array.isArray(sem.rows)) return;
  const idx = sem.rows.findIndex((r) => r.id === rowId);
  if (idx < 0) return;
  const removed = sem.rows[idx];
  const savedSemMeta = { label: sem.label || semKey, maHocKy: sem.maHocKy || '' };
  if (typeof recordSyncDeletion === 'function') recordSyncDeletion(rowId);
  sem.rows = sem.rows.filter((r) => r.id !== rowId);
  if (sem.rows.length === 0) {
    delete examsState.semesters[semKey];
  }
  saveExamsState();
  renderExamsView();
  if (typeof pushUndoAction === 'function') {
    pushUndoAction(`Đã xóa lịch thi "${removed.name || removed.code}"`, () => {
      if (typeof clearSyncDeletion === 'function') clearSyncDeletion(rowId);
      removed.updatedAt = Date.now();
      if (!examsState.semesters[semKey]) {
        examsState.semesters[semKey] = { label: savedSemMeta.label, maHocKy: savedSemMeta.maHocKy, rows: [] };
      }
      examsState.semesters[semKey].rows.splice(Math.min(idx, examsState.semesters[semKey].rows.length), 0, removed);
      saveExamsState();
      renderExamsView();
    });
  } else if (typeof showToast === 'function') {
    showToast('Đã xóa môn khỏi Lịch thi');
  }
}

// ============================================================================
// SMART CROSS-MODULE: EXAM -> AUTO REVISION PLAN (14-7-3-1 DAYS) TO KANBAN + STUDY
// ============================================================================
function formatIsoDateLocalSimple(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function buildRevisionMilestonesForExam(row) {
  const examDt = parseVnExamDate(row.examDate, row.startTime);
  if (!examDt) return { tasksCreated: 0, studyCreated: 0 };

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const examStart = new Date(examDt.getFullYear(), examDt.getMonth(), examDt.getDate(), 0, 0, 0, 0);
  const diffDays = Math.round((examStart - todayStart) / 86400000);
  if (diffDays < 0) return { tasksCreated: 0, studyCreated: 0 };

  const code = row.code || 'HP';
  const name = row.name || code;
  const timeTxt = row.startTime ? `${row.startTime}` : 'theo lịch';
  const roomTxt = row.room || 'xem phòng thi';

  const templates = [
    {
      offset: 14,
      category: 'perf',
      hours: 2,
      title: `[Ôn thi ${code}] Tổng hợp đề cương & kiến thức cốt lõi (${name})`,
      steps: [
        { text: `Liệt kê toàn bộ chương/chủ đề trọng tâm môn ${name}`, done: false },
        { text: 'Tóm tắt sơ đồ tư duy / ghi chú Feynman các khái niệm khó', done: false },
      ],
    },
    {
      offset: 7,
      category: 'perf',
      hours: 2,
      title: `[Ôn thi ${code}] Luyện đề mẫu & bài tập trọng tâm (${name})`,
      steps: [
        { text: `Tự giải ít nhất 1 đề thi mẫu (${row.format || 'theo hình thức thi'})`, done: false },
        { text: 'Đánh dấu các câu sai/chưa chắc để ôn sâu ở mốc 3 ngày', done: false },
      ],
    },
    {
      offset: 3,
      category: 'must',
      hours: 2,
      consequenceLevel: 'high',
      consequence: `Bỏ qua tổng ôn trước thi 3 ngày dễ mất điểm phần kiến thức trọng tâm môn ${name} (${row.examDate}).`,
      title: `[Ôn thi ${code}] Tổng ôn Active Recall & vá lỗ hổng (${name})`,
      steps: [
        { text: 'Ôn lại toàn bộ phần đánh dấu sai & câu hỏi lý thuyết cốt lõi', done: false },
        { text: 'Tự kiểm tra nhanh không nhìn tài liệu (Active Recall)', done: false },
      ],
    },
    {
      offset: 1,
      category: 'must',
      hours: 1,
      consequenceLevel: 'high',
      consequence: `Nguy cơ quên giờ thi (${timeTxt}), phòng thi (${roomTxt}) hoặc giấy tờ dự thi môn ${name}!`,
      title: `[Ôn thi ${code}] Rà soát nhanh & chuẩn bị thi ${row.examDate} (${timeTxt} · ${roomTxt})`,
      steps: [
        { text: `Kiểm tra thẻ sinh viên, dụng cụ & phòng thi ${roomTxt} lúc ${timeTxt}`, done: false },
        { text: 'Xem lướt lại công thức/ý chính 30 phút rồi ngủ sớm trước 23h', done: false },
      ],
    },
  ];

  let tasksCreated = 0;
  let earliestDeadline = '';

  if (typeof tasks !== 'undefined' && Array.isArray(tasks)) {
    templates.forEach((tpl, idx) => {
      let targetDt = new Date(examStart.getTime() - tpl.offset * 86400000);
      if (targetDt < todayStart) {
        // If exam is closer than 14/7/3 days, still keep the final milestone on today
        if (tpl.offset === 1 || (diffDays <= 3 && tpl.offset === 3)) {
          targetDt = new Date(todayStart.getTime());
        } else {
          return;
        }
      }
      const dlIso = formatIsoDateLocalSimple(targetDt);
      if (!earliestDeadline || dlIso < earliestDeadline) earliestDeadline = dlIso;

      const exists = tasks.some((t) => String(t.title || '').trim() === tpl.title);
      if (exists) return;

      const newTask = {
        id: `t_ex_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
        title: tpl.title,
        hours: tpl.hours,
        category: tpl.category,
        deadline: dlIso,
        completed: false,
        steps: tpl.steps,
      };
      if (tpl.category === 'must') {
        newTask.consequenceLevel = tpl.consequenceLevel || 'high';
        newTask.consequence = tpl.consequence;
      }
      tasks.unshift(newTask);
      tasksCreated++;
    });
    if (tasksCreated > 0 && typeof saveTasks === 'function') {
      saveTasks();
      if (typeof renderDashboard === 'function') renderDashboard();
    }
  }

  let studyCreated = 0;
  if (typeof studyLogs !== 'undefined' && Array.isArray(studyLogs)) {
    const topicTitle = `Ôn thi ${code} — ${name}`;
    const already = studyLogs.some((s) => String(s.topic || '').trim().toLowerCase() === topicTitle.toLowerCase());
    if (!already) {
      studyLogs.unshift({
        id: `s_ex_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        topic: topicTitle,
        note: `Thi ngày ${row.examDate} lúc ${timeTxt} · Phòng ${roomTxt}${row.format ? ` · ${row.format}` : ''}. Ôn theo chu kỳ 14–7–3–1 ngày.`,
        stage: 0,
        nextReview: earliestDeadline || formatIsoDateLocalSimple(todayStart),
        createdAt: new Date().toISOString(),
      });
      studyCreated = 1;
      if (typeof saveStudyLogs === 'function') saveStudyLogs();
      if (typeof renderStudyTab === 'function') renderStudyTab();
    }
  }

  return { tasksCreated, studyCreated };
}

function generateExamStudyPlan(semKey, rowId) {
  const sem = examsState.semesters[semKey];
  if (!sem || !Array.isArray(sem.rows)) return;
  const row = sem.rows.find((r) => r.id === rowId);
  if (!row) return;
  const { tasksCreated, studyCreated } = buildRevisionMilestonesForExam(row);
  if (tasksCreated === 0 && studyCreated === 0) {
    if (typeof showToast === 'function') showToast(`Lộ trình ôn thi "${row.code}" đã tồn tại hoặc môn đã thi xong.`);
    return;
  }
  if (typeof triggerHaptic === 'function') triggerHaptic(14);
  if (typeof showToast === 'function') {
    showToast(`✨ Đã tạo ${tasksCreated} mốc ôn thi vào Kanban${studyCreated ? ' + 1 chủ đề Active Recall' : ''} cho ${row.code}!`);
  }
}

function generateAllUpcomingExamPlans() {
  const semKeys = getSortedExamSemesterKeys();
  let totalTasks = 0;
  let totalStudy = 0;
  semKeys.forEach((sk) => {
    const rows = examsState.semesters[sk]?.rows || [];
    rows.forEach((r) => {
      const res = buildRevisionMilestonesForExam(r);
      totalTasks += res.tasksCreated;
      totalStudy += res.studyCreated;
    });
  });
  if (totalTasks === 0 && totalStudy === 0) {
    if (typeof showToast === 'function') showToast('Tất cả môn sắp thi đều đã có lộ trình ôn tập trong Kanban!');
    return;
  }
  if (typeof triggerHaptic === 'function') triggerHaptic(15);
  if (typeof showToast === 'function') {
    showToast(`✨ Đã lập lộ trình ôn thi: +${totalTasks} task Kanban & +${totalStudy} chủ đề Tự học!`);
  }
}

// ============================================================================
// HUTECH EXAMS SYNC RECEIVER (postMessage + #import-exams= Hash)
// ============================================================================
function importExamsFromHutechPayload(payload) {
  if (!payload || !payload.semesters || typeof payload.semesters !== 'object') return false;
  const importedSems = Object.entries(payload.semesters);
  if (importedSems.length === 0) return false;

  let totalRows = 0;
  let firstSemKey = '';

  importedSems.forEach(([semKeyRaw, semData]) => {
    if (!semData || !Array.isArray(semData.rows) || semData.rows.length === 0) return;
    const semKey = String(semData.label || semKeyRaw).replace(/\s+/g, ' ').trim();
    const rows = semData.rows.map((r, i) => normalizeExamRow(r, i)).filter((r) => r.code || r.name);
    if (rows.length === 0) return;

    examsState.semesters[semKey] = {
      label: semKey,
      maHocKy: semData.maHocKy || '',
      rows,
    };
    totalRows += rows.length;
    if (!firstSemKey) firstSemKey = semKey;
  });

  if (totalRows === 0) return false;

  const sortedKeys = getSortedExamSemesterKeys();
  const hasSavedChoice =
    examsState.activeSemester &&
    (examsState.activeSemester === 'Tất cả' || Boolean(examsState.semesters[examsState.activeSemester]));
  if (!hasSavedChoice) {
    examsState.activeSemester = sortedKeys[0] || firstSemKey || 'Tất cả';
  }
  saveExamsState();

  try {
    localStorage.setItem(
      EXAMS_SYNC_META_KEY,
      JSON.stringify({
        source: payload.source || 'hutech-exams',
        syncedAt: payload.syncedAt || new Date().toISOString(),
        count: totalRows,
        semesterCount: Object.keys(examsState.semesters).length,
      })
    );
  } catch (e) {}

  if (typeof switchTab === 'function') switchTab('exams');
  else renderExamsView();
  if (typeof triggerHaptic === 'function') triggerHaptic(15);
  if (typeof showToast === 'function') {
    showToast(`Đã đồng bộ ${totalRows} môn Lịch thi từ HUTECH!`);
  }
  return true;
}

function checkExamsHashImport() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#import-exams=')) return;
  try {
    const encoded = hash.slice('#import-exams='.length);
    const payload = typeof decodeTimetableBase64Url === 'function' ? decodeTimetableBase64Url(encoded) : null;
    if (payload) importExamsFromHutechPayload(payload);
  } catch (err) {
    if (typeof showToast === 'function') showToast('Không đọc được dữ liệu Lịch thi từ đường dẫn đồng bộ.');
  } finally {
    try {
      history.replaceState(null, '', window.location.pathname + window.location.search + '#exams');
    } catch (e) {
      window.location.hash = '#exams';
    }
  }
}

function initExamsSyncReceiver() {
  loadExamsState();
  if (!examsSyncListenerBound) {
    examsSyncListenerBound = true;
    window.addEventListener('message', (event) => {
      if (!event || !event.data || event.data.type !== 'KANO_IMPORT_EXAMS') return;
      importExamsFromHutechPayload(event.data.payload);
    });
    window.addEventListener('hashchange', checkExamsHashImport);
  }
  checkExamsHashImport();
}

if (document.readyState === 'complete') {
  setTimeout(initExamsSyncReceiver, 130);
} else {
  window.addEventListener('load', () => setTimeout(initExamsSyncReceiver, 130));
}
