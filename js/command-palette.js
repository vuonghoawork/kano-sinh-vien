// ============================================================================
// KANO SINH VIÊN — COMMAND PALETTE (Ctrl+K) & 5-SECOND UNDO MANAGER
// Instant global search across tabs, tasks, exams, grades, timetable, finance, study
// ============================================================================

let cmdPaletteOpen = false;
let cmdPaletteItems = [];
let cmdPaletteSelectedIdx = 0;
let cmdPaletteOpener = null;

let activeUndoEntry = null; // { label, restoreFn, timer }

// ============================================================================
// 1. GLOBAL 5-SECOND UNDO MANAGER
// ============================================================================
function pushUndoAction(label, restoreFn) {
  if (typeof restoreFn !== 'function') return;
  if (activeUndoEntry && activeUndoEntry.timer) {
    clearTimeout(activeUndoEntry.timer);
  }

  let host = document.getElementById('kanoUndoToast');
  if (!host) {
    host = document.createElement('div');
    host.id = 'kanoUndoToast';
    host.className =
      'fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[80] w-[calc(100%-2rem)] max-w-md pointer-events-auto';
    document.body.appendChild(host);
  }

  activeUndoEntry = {
    label,
    restoreFn,
    timer: setTimeout(() => dismissUndoToast(), 5200),
  };

  host.innerHTML = `
    <div class="rounded-2xl bg-slate-900 text-white border border-slate-700/80 shadow-2xl overflow-hidden">
      <div class="px-4 py-3 flex items-center justify-between gap-3">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-2 h-2 rounded-full bg-amber-400 shrink-0"></span>
          <span class="text-xs font-semibold truncate">${escapeHtml(label)}</span>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" onclick="triggerGlobalUndo()"
            class="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold transition">
            ↩ Hoàn tác
          </button>
          <button type="button" onclick="dismissUndoToast()" title="Đóng"
            class="p-1 rounded-lg text-slate-400 hover:text-white transition">✕</button>
        </div>
      </div>
      <div class="h-1 bg-slate-800 w-full">
        <div class="h-full bg-blue-500 undo-countdown-bar"></div>
      </div>
    </div>
  `;
  host.classList.remove('hidden');
}

function dismissUndoToast() {
  if (activeUndoEntry && activeUndoEntry.timer) {
    clearTimeout(activeUndoEntry.timer);
  }
  activeUndoEntry = null;
  const host = document.getElementById('kanoUndoToast');
  if (host) {
    host.classList.add('hidden');
    host.innerHTML = '';
  }
}

function triggerGlobalUndo() {
  if (!activeUndoEntry || typeof activeUndoEntry.restoreFn !== 'function') return;
  const fn = activeUndoEntry.restoreFn;
  dismissUndoToast();
  try {
    fn();
    if (typeof triggerHaptic === 'function') triggerHaptic(12);
    if (typeof showToast === 'function') showToast('↩ Đã hoàn tác khôi phục dữ liệu!');
  } catch (e) {}
}

// ============================================================================
// 2. COMMAND PALETTE (Ctrl+K / Cmd+K)
// ============================================================================
function normalizeSearchStr(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

function buildCommandPaletteCatalog() {
  const catalog = [];

  // A. Navigation & Quick Actions
  const navItems = [
    { group: 'Điều hướng', icon: '⚡', title: 'Quản lý thời gian (Kanban)', sub: 'Bảng nhiệm vụ 5 nhóm Kano', run: () => switchTab('dashboard') },
    { group: 'Điều hướng', icon: '📚', title: 'Kỹ năng tự học (Active Recall)', sub: 'Checklist 60s, Feynman & Spaced Repetition', run: () => switchTab('study') },
    { group: 'Điều hướng', icon: '💚', title: 'Quản lý sức khỏe', sub: 'Giấc ngủ, nước uống, vận động & danh mục tùy chỉnh', run: () => switchTab('health') },
    { group: 'Điều hướng', icon: '💰', title: 'Quản lý tài chính', sub: 'Thu/chi 50-20-20-10 & hạn mức tháng', run: () => switchTab('finance') },
    { group: 'Điều hướng', icon: '🔥', title: 'Tư duy & Thói quen', sub: 'Chuỗi thói quen & nhật ký phản chiếu', run: () => switchTab('mindset') },
    { group: 'Điều hướng', icon: '📅', title: 'Thời khóa biểu', sub: 'Lịch học tuần & học kỳ HUTECH', run: () => switchTab('timetable') },
    { group: 'Điều hướng', icon: '📝', title: 'Lịch thi sinh viên', sub: 'Ngày giờ thi, phòng thi & lộ trình ôn tập', run: () => switchTab('exams') },
    { group: 'Điều hướng', icon: '📊', title: 'Bảng điểm sinh viên', sub: '12 cột điểm, GPA hệ 4 & Mô phỏng GPA', run: () => switchTab('grades') },
    { group: 'Điều hướng', icon: '🕒', title: 'Nhật ký sinh hoạt 24h', sub: 'Kế hoạch ngày, biểu đồ tròn & đổ TKB', run: () => switchTab('dailylog') },
    { group: 'Điều hướng', icon: '📈', title: 'Tiến bộ của bạn', sub: 'So sánh biểu đồ & điểm Ngày trước kia và Ngày trước', run: () => switchTab('progress') },
    { group: 'Điều hướng', icon: '⭐', title: 'Phản hồi & Đánh giá', sub: 'Đánh giá 1 – 5 sao và gửi góp ý về ứng dụng', run: () => switchTab('feedback') },
    { group: 'Điều hướng', icon: '📖', title: 'Cẩm nang Kano', sub: 'Biểu đồ tương tác & lộ trình 4 năm đại học', run: () => switchTab('guide') },
  ];
  navItems.forEach((n) => catalog.push(n));

  const actions = [
    { group: 'Thao tác nhanh', icon: '➕', title: 'Thêm công việc mới', sub: 'Mở popup tạo công việc Kanban', run: () => { switchTab('dashboard'); if (typeof openQuickAddModal === 'function') openQuickAddModal(); } },
    { group: 'Thao tác nhanh', icon: '💸', title: 'Ghi Thu / Chi nhanh', sub: 'Thêm giao dịch tài chính mới', run: () => { switchTab('finance'); if (typeof openFinanceAddModal === 'function') openFinanceAddModal(); } },
    { group: 'Thao tác nhanh', icon: '🎯', title: 'Mở Bộ mô phỏng GPA', sub: 'Tính điểm cần đạt để lên Khá / Giỏi / Xuất sắc', run: () => { switchTab('grades'); if (typeof toggleGpaSimulator === 'function' && !gpaSimOpen) toggleGpaSimulator(); } },
    { group: 'Thao tác nhanh', icon: '✨', title: 'Mở Trợ lý AI Kano (6 chế độ)', sub: 'Học vụ · Tạo thẻ Tự học · Tài chính · Xếp Kanban · Nhật ký 24h · Sức khỏe', run: () => { if (typeof openAiAdvisorModal === 'function') openAiAdvisorModal(); } },
    { group: 'Thao tác nhanh', icon: '🔔', title: 'Cài đặt Nhắc việc thông minh', sub: 'Ca học 15p · Lịch thi · Uống nước · Ngủ sớm', run: () => { if (typeof openSmartReminderModal === 'function') openSmartReminderModal(); } },
    { group: 'Thao tác nhanh', icon: '🎨', title: 'Mở Studio giao diện', sub: 'Đổi phong cách & hiệu ứng 4 mùa', run: () => { if (typeof openThemeStudioModal === 'function') openThemeStudioModal(); } },
    { group: 'Thao tác nhanh', icon: '🌗', title: 'Chuyển chế độ Sáng / Tối', sub: 'Bật hoặc tắt Dark Mode ngay lập tức', run: () => { if (typeof toggleTheme === 'function') toggleTheme(); } },
    { group: 'Thao tác nhanh', icon: (typeof isPrivacyModeEnabled === 'function' && isPrivacyModeEnabled()) ? '👁️' : '🔒', title: (typeof isPrivacyModeEnabled === 'function' && isPrivacyModeEnabled()) ? 'Tắt Chế độ Riêng tư (Hiện số dư & điểm)' : 'Bật Chế độ Riêng tư (Ẩn số dư & điểm)', sub: 'Ẩn/làm mờ nhanh số dư tài chính và điểm số khi ở nơi công cộng (Alt + P)', run: () => { if (typeof togglePrivacyMode === 'function') togglePrivacyMode(); } },
    { group: 'Thao tác nhanh', icon: '👑', title: 'Nâng cấp Kano Pro (So sánh gói)', sub: 'Tự ghi TKB & Thi + 2 giao diện Kiếm hiệp & Hoài cổ 90s', run: () => { if (typeof openProUpgradeModal === 'function') openProUpgradeModal(); } },
    { group: 'Thao tác nhanh', icon: '🎓', title: 'Mở Hồ sơ cá nhân & Sơ đồ Lục giác', sub: 'Xem 6 chỉ số năng lực hôm nay', run: () => { if (typeof openProfileModal === 'function') openProfileModal('view', 'profileRadarSection'); } },
  ];
  actions.forEach((a) => catalog.push(a));

  // B. Kanban Tasks
  if (typeof tasks !== 'undefined' && Array.isArray(tasks)) {
    tasks.forEach((t) => {
      catalog.push({
        group: 'Công việc Kanban',
        icon: t.completed ? '✅' : '📌',
        title: t.title || 'Công việc',
        sub: `${t.hours || 0}h${t.deadline ? ` · Hạn ${t.deadline}` : ''}${t.completed ? ' · Đã xong' : ''}`,
        run: () => {
          switchTab('dashboard');
          if (typeof openEditTaskModal === 'function') openEditTaskModal(t.id);
        },
      });
    });
  }

  // C. Exams
  if (typeof examsState !== 'undefined' && examsState && examsState.semesters) {
    Object.entries(examsState.semesters).forEach(([semKey, sem]) => {
      (sem.rows || []).forEach((ex) => {
        catalog.push({
          group: 'Lịch thi',
          icon: '📝',
          title: `${ex.code || ''} · ${ex.name || ''}`.trim(),
          sub: `Thi ${ex.examDate || '?'} lúc ${ex.startTime || '?'} · Phòng ${ex.room || '?'}${ex.format ? ` · ${ex.format}` : ''}`,
          run: () => {
            if (typeof selectExamsSemester === 'function') selectExamsSemester(semKey);
            if (typeof setExamsSearchQuery === 'function') setExamsSearchQuery(ex.code || ex.name || '');
            switchTab('exams');
          },
        });
      });
    });
  }

  // D. Grades
  if (typeof gradesState !== 'undefined' && gradesState && gradesState.semesters) {
    Object.entries(gradesState.semesters).forEach(([semKey, sem]) => {
      (sem.rows || []).forEach((gr) => {
        const isPrivacy = typeof isPrivacyModeEnabled === 'function' && isPrivacyModeEnabled();
        catalog.push({
          group: 'Bảng điểm',
          icon: '📊',
          title: `${gr.code || ''} · ${gr.name || ''}`.trim(),
          sub: isPrivacy
            ? `${gr.credits || '?'} TC · Điểm đang ẩn (Chế độ Riêng tư)`
            : `${gr.credits || '?'} TC · TK(10): ${gr.tk10 || '—'} · Chữ: ${gr.tkCh || '—'} · TK(4): ${gr.tk4 || '—'}`,
          run: () => {
            if (typeof selectGradesSemester === 'function') selectGradesSemester(semKey);
            if (typeof setGradesSearchQuery === 'function') setGradesSearchQuery(gr.code || gr.name || '');
            switchTab('grades');
          },
        });
      });
    });
  }

  // E. Timetable classes (unique by subject + room)
  const seenTkb = new Set();
  const pushTkbList = (list) => {
    (list || []).forEach((c) => {
      const k = `${c.subject || ''}__${c.room || ''}__${c.day || ''}`;
      if (!c.subject || seenTkb.has(k)) return;
      seenTkb.add(k);
      catalog.push({
        group: 'Thời khóa biểu',
        icon: '🏫',
        title: c.subject,
        sub: `Thứ ${c.day || '?'}${c.start ? ` · ${c.start}-${c.end || ''}` : ''}${c.room ? ` · Phòng ${c.room}` : ''}`,
        run: () => switchTab('timetable'),
      });
    });
  };
  if (typeof timetableWeeks !== 'undefined' && timetableWeeks) {
    Object.values(timetableWeeks).forEach(pushTkbList);
  }
  if (typeof timetableState !== 'undefined' && Array.isArray(timetableState)) {
    pushTkbList(timetableState);
  }

  // F. Finance transactions (recent 20)
  if (typeof financeState !== 'undefined' && Array.isArray(financeState.transactions)) {
    const finCats = typeof getAllFinanceCategories === 'function' ? getAllFinanceCategories() : {};
    financeState.transactions.slice(0, 20).forEach((tx) => {
      const catName = finCats[tx.category]?.name || '';
      const isPrivacy = typeof isPrivacyModeEnabled === 'function' && isPrivacyModeEnabled();
      catalog.push({
        group: 'Tài chính',
        icon: tx.type === 'income' ? '💵' : '🧾',
        title: tx.title || 'Giao dịch',
        sub: `${isPrivacy ? '•••đ' : `${tx.type === 'income' ? '+' : '-'}${typeof formatVnd === 'function' ? formatVnd(tx.amount) : tx.amount + 'đ'}`}${catName ? ` · ${catName}` : ''} · ${tx.date || ''}`,
        run: () => {
          switchTab('finance');
          if (typeof openEditFinanceModal === 'function') openEditFinanceModal(tx.id);
        },
      });
    });
  }

  // G. Study logs
  if (typeof studyLogs !== 'undefined' && Array.isArray(studyLogs)) {
    studyLogs.forEach((s) => {
      catalog.push({
        group: 'Tự học (Active Recall)',
        icon: '🧠',
        title: s.topic || 'Chủ đề ôn tập',
        sub: s.nextReview ? `Lịch ôn tiếp: ${s.nextReview}` : 'Ghi chú Feynman',
        run: () => switchTab('study'),
      });
    });
  }

  return catalog;
}

function openCommandPalette() {
  const modal = document.getElementById('commandPaletteModal');
  const inp = document.getElementById('cmdPaletteInput');
  if (!modal || !inp) return;
  if (!cmdPaletteOpen) cmdPaletteOpener = document.activeElement;
  cmdPaletteOpen = true;
  cmdPaletteSelectedIdx = 0;
  inp.value = '';
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  renderCommandPaletteResults('');
  setTimeout(() => {
    if (cmdPaletteOpen) inp.focus();
  }, 30);
}

function closeCommandPalette(restoreFocus = true) {
  const modal = document.getElementById('commandPaletteModal');
  const opener = cmdPaletteOpener;
  cmdPaletteOpen = false;
  cmdPaletteOpener = null;
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  if (restoreFocus && opener?.isConnected) opener.focus({ preventScroll: true });
}

function renderCommandPaletteResults(query) {
  const listEl = document.getElementById('cmdPaletteResults');
  if (!listEl) return;
  const q = normalizeSearchStr(query);
  const all = buildCommandPaletteCatalog();

  cmdPaletteItems = q
    ? all.filter((item) => normalizeSearchStr(`${item.title} ${item.sub} ${item.group}`).includes(q)).slice(0, 30)
    : all.slice(0, 17);

  if (cmdPaletteSelectedIdx >= cmdPaletteItems.length) cmdPaletteSelectedIdx = 0;

  if (cmdPaletteItems.length === 0) {
    listEl.innerHTML = `<div class="quick-pick-detail py-10 text-center text-xs">Không tìm thấy kết quả nào cho "<strong>${escapeHtml(query)}</strong>".</div>`;
    return;
  }

  let lastGroup = '';
  listEl.innerHTML = cmdPaletteItems
    .map((item, idx) => {
      const groupHdr =
        item.group !== lastGroup
          ? `<div class="quick-pick-detail px-3 pt-2.5 pb-1 text-[10px] font-extrabold uppercase tracking-wider">${escapeHtml(item.group)}</div>`
          : '';
      lastGroup = item.group;
      const active = idx === cmdPaletteSelectedIdx;
      return `
        ${groupHdr}
        <button type="button" data-cmd-idx="${idx}" onclick="executeCommandPaletteItem(${idx})"
          ${active ? 'data-quick-pick-highlight' : ''}
          onmouseenter="cmdPaletteSelectedIdx=${idx}; highlightCommandPaletteActive()"
          class="theme-studio-option cmd-item w-full px-3 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-left transition">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="text-base leading-none shrink-0">${item.icon}</span>
            <div class="min-w-0">
              <div class="text-xs font-bold truncate">${escapeHtml(item.title)}</div>
              <div class="quick-pick-detail text-[11px] truncate">${escapeHtml(item.sub || '')}</div>
            </div>
          </div>
          <span class="quick-pick-detail text-[10px] font-bold shrink-0" aria-hidden="true">↵</span>
        </button>
      `;
    })
    .join('');
}

function highlightCommandPaletteActive() {
  const btns = document.querySelectorAll('#cmdPaletteResults .cmd-item');
  btns.forEach((b) => {
    const idx = parseInt(b.getAttribute('data-cmd-idx'), 10);
    const active = idx === cmdPaletteSelectedIdx;
    b.toggleAttribute('data-quick-pick-highlight', active);
    if (active) b.scrollIntoView({ block: 'nearest' });
  });
}

function executeCommandPaletteItem(idx) {
  const item = cmdPaletteItems[idx];
  if (!item || typeof item.run !== 'function') return;
  closeCommandPalette(false);
  item.run();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
}

// Let the search overlay handle Escape before the app's global dialog closer.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !cmdPaletteOpen || e.isComposing) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  closeCommandPalette();
}, { capture: true });

// Global keyboard shortcuts: Ctrl+K / Cmd+K (Command Palette) & Ctrl+Z (Undo delete)
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (cmdPaletteOpen) closeCommandPalette();
    else openCommandPalette();
    return;
  }

  if (cmdPaletteOpen) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (cmdPaletteItems.length > 0) {
        cmdPaletteSelectedIdx = (cmdPaletteSelectedIdx + 1) % cmdPaletteItems.length;
        highlightCommandPaletteActive();
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdPaletteItems.length > 0) {
        cmdPaletteSelectedIdx = (cmdPaletteSelectedIdx - 1 + cmdPaletteItems.length) % cmdPaletteItems.length;
        highlightCommandPaletteActive();
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      executeCommandPaletteItem(cmdPaletteSelectedIdx);
      return;
    }
    return;
  }

  // Ctrl+Z triggers 5-second Undo bar if active and user is not typing in a text field
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && activeUndoEntry) {
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !document.activeElement?.isContentEditable) {
      e.preventDefault();
      triggerGlobalUndo();
    }
  }
});
