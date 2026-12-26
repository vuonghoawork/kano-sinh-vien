// ============================================================================
// KANO SINH VIÊN — SELF-STUDY, CHECKLIST 60S & SPACED REPETITION MODULE
// ============================================================================

// =========================================================================
// 7. SELF-STUDY TAB (FEYNMAN, ACTIVE RECALL, SPACED REPETITION)
// =========================================================================
function updatePreStudyProgress() {
  const checks = document.querySelectorAll('.pre-study-check');
  const total = checks.length;
  const checked = Array.from(checks).filter((c) => c.checked).length;
  const allDone = total > 0 && checked === total;

  const prog = document.getElementById('preStudyProgress');
  if (prog) {
    prog.textContent = `${checked}/${total}`;
    prog.className = allDone
      ? 'text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-300'
      : 'text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-indigo-200';
  }

  const warmupBtn = document.getElementById('preStudyWarmupBtn');
  const deepWorkBtn = document.getElementById('preStudyDeepWorkBtn');
  const hint = document.getElementById('preStudyLockHint');
  if (warmupBtn) {
    warmupBtn.disabled = !allDone;
    warmupBtn.title = allDone ? 'Khởi động não 30 giây trước khi học' : `Cần tick đủ ${total}/${total} mục để mở khóa`;
  }
  if (deepWorkBtn) {
    deepWorkBtn.disabled = !allDone;
    deepWorkBtn.title = allDone ? 'Bắt đầu phiên Deep Work ngay' : `Cần tick đủ ${total}/${total} mục để mở khóa`;
  }
  if (hint) {
    hint.className = allDone
      ? 'text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5'
      : 'text-[11px] font-semibold text-amber-300/95 flex items-center gap-1.5';
    hint.innerHTML = allDone
      ? '<i data-lucide="check-circle-2" class="w-3.5 h-3.5 shrink-0"></i><span>Đã sẵn sàng 4/4! Bạn có thể bấm Khởi động não hoặc vào Deep Work.</span>'
      : `<i data-lucide="lock" class="w-3.5 h-3.5 shrink-0"></i><span>Tick chọn đủ ${total}/${total} mục trên để mở khóa 2 nút khởi động bên dưới (${checked}/${total}).</span>`;
    lucide.createIcons();
  }
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
}

function startPreStudyDeepWork(customTitle = 'Phiên tự học chủ động (Active Recall)') {
  const checks = document.querySelectorAll('.pre-study-check');
  const checked = Array.from(checks).filter((c) => c.checked).length;
  if (checks.length > 0 && checked < checks.length) {
    const prog = document.getElementById('preStudyProgress');
    if (prog) {
      if (typeof window.kanoScrollAndHighlight === 'function') {
        window.kanoScrollAndHighlight(prog, { block: 'center' });
      } else {
        prog.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
    showToast(`Hãy tick chọn đủ ${checks.length}/${checks.length} mục trong Checklist 60 giây trước khi vào Deep Work!`);
    return;
  }
  openFocusWidget(null, customTitle);
  setFocusMode(25);
  if (!focusState.running) toggleFocusTimer();
  if (typeof recordStudyTrendEvent === 'function') {
    recordStudyTrendEvent('Phiên Deep Work', 15, 'active', customTitle, 'methods');
  }
}

function renderStudyTab() {
  renderStudyMethods();
  populateStudySyncSelect();
  renderStudyLogs();
  if (typeof renderStudyTrendSection === 'function') {
    renderStudyTrendSection();
  }
  if (typeof renderForgettingCurveSection === 'function') {
    renderForgettingCurveSection();
  }
  if (typeof window.renderStudyFlashcardsSection === 'function') {
    window.renderStudyFlashcardsSection();
  }
  if (typeof window.renderExamPracticeSection === 'function') {
    window.renderExamPracticeSection();
  }
  updateStudyNavBadge();
  updatePreStudyProgress();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  lucide.createIcons();
}

const expandedStudyMethodIds = new Set();

let studyMethodsCollapsed = !(typeof window.getSidebarOpenState === 'function' && window.getSidebarOpenState('studyMethodsOpen', false));
let studyMethodPageIndex = 0;
let studyMethodTurnDir = ''; // 'next' | 'prev' | ''
let studyBookTouchStartX = 0;

function toggleStudyMethodsCollapsed(forceCollapsed) {
  studyMethodsCollapsed = typeof forceCollapsed === 'boolean' ? forceCollapsed : !studyMethodsCollapsed;
  if (typeof window.setSidebarOpenState === 'function') window.setSidebarOpenState('studyMethodsOpen', !studyMethodsCollapsed);
  renderStudyMethods();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}
window.toggleStudyMethodsCollapsed = toggleStudyMethodsCollapsed;

function getFilteredStudyMethods() {
  return STUDY_METHODS.filter((m) => {
    if (studyMethodFilter === 'all') return true;
    if (studyMethodFilter === 'avoid') return m.cat === 'indiff' || m.cat === 'rev';
    return m.cat === studyMethodFilter;
  });
}

function stepStudyMethodPage(delta) {
  const list = getFilteredStudyMethods();
  if (list.length <= 1) return;
  // Circular wrap-around: last -> first, first -> last
  studyMethodPageIndex = (studyMethodPageIndex + delta + list.length) % list.length;
  studyMethodTurnDir = delta > 0 ? 'next' : 'prev';
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
  renderStudyMethods();
  lucide.createIcons();
}

function goToStudyMethodPage(idx) {
  const list = getFilteredStudyMethods();
  if (!list.length) return;
  const clamped = Math.max(0, Math.min(list.length - 1, Number(idx) || 0));
  if (clamped === studyMethodPageIndex) return;
  studyMethodTurnDir = clamped > studyMethodPageIndex ? 'next' : 'prev';
  studyMethodPageIndex = clamped;
  if (typeof triggerHaptic === 'function') triggerHaptic(6);
  renderStudyMethods();
  lucide.createIcons();
}

function handleStudyBookTouchStart(e) {
  if (!e.touches || !e.touches.length) return;
  studyBookTouchStartX = e.touches[0].clientX;
}

function handleStudyBookTouchEnd(e) {
  if (!e.changedTouches || !e.changedTouches.length) return;
  const dx = e.changedTouches[0].clientX - studyBookTouchStartX;
  if (Math.abs(dx) < 42) return;
  if (dx < 0) stepStudyMethodPage(1);
  else stepStudyMethodPage(-1);
}

function toggleStudyMethodExpand(methodId) {
  const list = getFilteredStudyMethods();
  const idx = list.findIndex((m) => m.id === methodId);
  if (idx >= 0) goToStudyMethodPage(idx);
}

function renderStudyMethods() {
  const filterWrap = document.getElementById('studyMethodsFilter');
  const host = document.getElementById('studyMethodsGrid');
  const toggleBtn = document.getElementById('studyMethodsToggleBtn');
  if (!filterWrap || !host) return;

  if (toggleBtn) {
    toggleBtn.textContent = studyMethodsCollapsed ? 'Mở ▾' : 'Thu gọn ▴';
    toggleBtn.setAttribute('aria-expanded', studyMethodsCollapsed ? 'false' : 'true');
  }
  filterWrap.classList.toggle('hidden', studyMethodsCollapsed);
  host.classList.toggle('hidden', studyMethodsCollapsed);
  if (studyMethodsCollapsed) return;

  const filters = [
    { id: 'all', label: 'Tất cả' },
    { id: 'must', label: 'Sống còn' },
    { id: 'perf', label: 'Tích lũy' },
    { id: 'attr', label: 'Đột phá' },
    { id: 'avoid', label: 'Cần tránh' },
  ];

  filterWrap.innerHTML = filters
    .map((f) => {
      const active = studyMethodFilter === f.id;
      return `
        <button type="button" onclick="setStudyMethodFilter('${f.id}')"
          class="shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
            active
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }">
          ${f.label}
        </button>
      `;
    })
    .join('');

  const list = getFilteredStudyMethods();
  if (!list.length) {
    host.innerHTML = `<div class="py-8 text-center text-xs text-slate-400">Chưa có bài học nào trong mục này.</div>`;
    return;
  }

  if (studyMethodPageIndex >= list.length) studyMethodPageIndex = list.length - 1;
  if (studyMethodPageIndex < 0) studyMethodPageIndex = 0;

  const m = list[studyMethodPageIndex];
  const cat = KANO_CATEGORIES[m.cat];
  const isAvoid = m.cat === 'indiff' || m.cat === 'rev';
  const pageNum = String(studyMethodPageIndex + 1).padStart(2, '0');
  const totalStr = String(list.length).padStart(2, '0');
  const turnDir = studyMethodTurnDir;
  const turnCls =
    turnDir === 'next'
      ? 'is-turn-next'
      : turnDir === 'prev'
      ? 'is-turn-prev'
      : '';
  studyMethodTurnDir = '';

  const flipLeafHtml =
    turnDir === 'next'
      ? '<div class="study-book-flip-leaf is-leaf-next" aria-hidden="true"></div>'
      : turnDir === 'prev'
      ? '<div class="study-book-flip-leaf is-leaf-prev" aria-hidden="true"></div>'
      : '';

  const dotsHtml = list
    .map((item, idx) => {
      const isCur = idx === studyMethodPageIndex;
      return `
        <button type="button" onclick="goToStudyMethodPage(${idx})"
          title="Bài ${idx + 1}: ${escapeHtml(item.name)}"
          aria-label="Mở bài ${idx + 1}: ${escapeHtml(item.name)}"
          class="study-book-dot ${isCur ? 'is-active' : ''}"></button>
      `;
    })
    .join('');

  host.innerHTML = `
    <div class="study-book-shell" ontouchstart="handleStudyBookTouchStart(event)" ontouchend="handleStudyBookTouchEnd(event)">
      <div class="study-book-spread ${turnCls}">
        ${flipLeafHtml}
        <!-- Left Page: Lesson Concept -->
        <article class="study-book-page study-book-page-left">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              <i data-lucide="book-open" class="w-3.5 h-3.5 text-blue-600"></i>
              <span>Bài ${pageNum} / ${totalStr}</span>
            </span>
            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${cat.badgeBg}">${cat.name}</span>
          </div>

          <div class="mt-3 space-y-2.5 flex-1">
            <h4 class="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">${escapeHtml(m.name)}</h4>
            <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">${escapeHtml(m.desc)}</p>
          </div>

          <div class="mt-4 pt-3 border-t border-slate-200/70 flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span class="inline-flex items-center gap-1">
              <i data-lucide="clock" class="w-3.5 h-3.5"></i>
              Thời lượng gợi ý: <strong class="text-slate-800">~${m.hours}h / phiên</strong>
            </span>
            <span class="tabular-nums opacity-75">Trang ${studyMethodPageIndex * 2 + 1}</span>
          </div>
        </article>

        <!-- Center Spine -->
        <div class="study-book-spine" aria-hidden="true"></div>

        <!-- Right Page: Practical Tip & Action -->
        <article class="study-book-page study-book-page-right">
          <div class="flex items-center justify-between gap-2">
            <span class="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-700">
              <i data-lucide="lightbulb" class="w-3.5 h-3.5 text-amber-500"></i>
              <span>Mẹo áp dụng thực chiến</span>
            </span>
            <span class="text-[11px] font-semibold text-slate-400 tabular-nums">Trang ${studyMethodPageIndex * 2 + 2}</span>
          </div>

          <div class="mt-3 p-3.5 rounded-xl border ${cat.borderSoft} ${cat.bgSoft} text-xs sm:text-sm text-slate-700 leading-relaxed flex-1">
            ${escapeHtml(m.tip)}
          </div>

          <div class="mt-4 pt-3 border-t border-slate-200/70">
            ${
              !isAvoid
                ? `<button type="button" onclick="addStudyMethodToKanban('${m.id}')"
                    class="w-full min-h-[40px] py-2 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 transition">
                    <i data-lucide="plus" class="w-4 h-4"></i>
                    <span>Đưa vào Kanban (${cat.name})</span>
                  </button>`
                : `<div class="p-2.5 rounded-xl bg-rose-50 border border-rose-200/80 text-xs font-bold text-rose-700 flex items-center justify-center gap-1.5">
                    <i data-lucide="ban" class="w-4 h-4 shrink-0"></i>
                    <span>Bẫy cần tránh — không xếp vào lịch tuần</span>
                  </div>`
            }
          </div>
        </article>
      </div>

      <!-- Book Page Controls -->
      <div class="study-book-controls">
        <button type="button" onclick="stepStudyMethodPage(-1)" ${list.length <= 1 ? 'disabled' : ''}
          class="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 text-xs font-bold transition">
          <i data-lucide="chevron-left" class="w-4 h-4"></i>
          <span>Trang trước</span>
        </button>

        <div class="flex items-center gap-1.5 flex-wrap justify-center px-2" role="tablist" aria-label="Chọn trang bài học">
          ${dotsHtml}
        </div>

        <button type="button" onclick="stepStudyMethodPage(1)" ${list.length <= 1 ? 'disabled' : ''}
          class="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 text-xs font-bold transition">
          <span>Trang sau</span>
          <i data-lucide="chevron-right" class="w-4 h-4"></i>
        </button>
      </div>
    </div>
  `;
}

function setStudyMethodFilter(filterId) {
  studyMethodFilter = filterId;
  studyMethodPageIndex = 0;
  studyMethodTurnDir = '';
  renderStudyMethods();
  lucide.createIcons();
}

function addStudyMethodToKanban(methodId) {
  const m = STUDY_METHODS.find((x) => x.id === methodId);
  if (!m) return;
  tasks.unshift({
    id: 't_' + Date.now(),
    title: `Tự học: ${m.name}`,
    hours: m.hours,
    category: m.cat,
    deadline: getOffsetDateStr(2),
    completed: false,
  });
  saveTasks();
  renderDashboard();
  if (typeof recordStudyTrendEvent === 'function') {
    const isGood = ['must', 'perf', 'attr'].includes(m.cat);
    recordStudyTrendEvent(
      `Phương pháp Kano: ${m.name}`,
      isGood ? 10 : -8,
      isGood ? 'active' : 'distraction',
      KANO_CATEGORIES[m.cat]?.name || '',
      'methods'
    );
  }
  showToast(`Đã đưa "${m.name}" vào cột ${KANO_CATEGORIES[m.cat].name}`);
}

function populateStudySyncSelect() {
  const select = document.getElementById('studySyncTaskSelect');
  const eligible = tasks.filter((t) => !t.completed && ['must', 'perf', 'attr'].includes(t.category));
  select.innerHTML =
    '<option value="">-- Tự nhập chủ đề mới --</option>' +
    eligible
      .map((t) => `<option value="${escapeHtml(t.title)}">[${KANO_CATEGORIES[t.category].name}] ${escapeHtml(t.title)}</option>`)
      .join('');
}

function syncTaskToStudyInput() {
  const val = document.getElementById('studySyncTaskSelect').value;
  if (val) {
    document.getElementById('studyTopicInput').value = val;
  }
}

function openStudyLogForTask(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  switchTab('study');
  if (task) {
    openStudyAddModal(task.title);
    showToast('Đã đồng bộ công việc sang khung ghi chép tự học');
  }
}

function openEditStudyModal(logId) {
  const log = studyLogs.find((l) => l.id === logId);
  const modal = document.getElementById('studyAddModal');
  if (!log || !modal) return;
  populateStudySyncSelect();
  const editEl = document.getElementById('studyEditId');
  if (editEl) editEl.value = log.id;
  const titleEl = document.getElementById('studyModalTitleText');
  if (titleEl) titleEl.textContent = 'Chỉnh sửa lịch ôn tập';
  const submitEl = document.getElementById('studyModalSubmitText');
  if (submitEl) submitEl.textContent = 'Lưu thay đổi';

  document.getElementById('studyTopicInput').value = log.topic || '';
  document.getElementById('studyMethodSelect').value = log.method || 'Feynman';
  document.getElementById('studySummaryInput').value = log.summary || '';
  document.getElementById('studyGapInput').value = log.gap || '';

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => {
    const inp = document.getElementById('studyTopicInput');
    if (inp) inp.focus();
  }, 60);
  lucide.createIcons();
}

document.getElementById('studyLogForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const editId = document.getElementById('studyEditId')?.value.trim() || '';
  const topic = document.getElementById('studyTopicInput').value.trim();
  const method = document.getElementById('studyMethodSelect').value;
  const summary = document.getElementById('studySummaryInput').value.trim();
  const gap = document.getElementById('studyGapInput').value.trim();
  if (!topic || !summary) return;

  if (editId) {
    const existing = studyLogs.find((l) => l.id === editId);
    if (existing) {
      existing.topic = topic;
      existing.method = method;
      existing.summary = summary;
      existing.gap = gap;
    }
    saveStudyLogs();
    e.target.reset();
    if (document.getElementById('studyEditId')) document.getElementById('studyEditId').value = '';
    closeStudyAddModal();
    renderStudyTab();
    showToast(`Đã cập nhật lịch ôn tập "${topic}"!`);
    return;
  }

  studyLogs.unshift({
    id: 's_' + Date.now(),
    topic,
    method,
    summary,
    gap,
    stage: 0,
    nextReviewDate: getOffsetDateStr(SPACED_INTERVALS[0]),
    mastered: false,
  });
  saveStudyLogs();
  e.target.reset();
  closeStudyAddModal();
  renderStudyTab();
  if (typeof addDailyStudyMinutes === 'function') {
    addDailyStudyMinutes(10, false);
  }
  if (typeof recordGamificationEvent === 'function') {
    recordGamificationEvent('study_log');
  }
  const sScore = typeof getModuleScore === 'function' ? getModuleScore('study') : null;
  showToast(sScore !== null ? `Đã lưu ghi chép! Tự học: ${sScore}/100 điểm` : 'Đã lưu ghi chép & tạo lịch ôn tập sau 1 ngày!');
});

function toggleRevealLog(logId) {
  if (revealedLogIds.has(logId)) {
    revealedLogIds.delete(logId);
  } else {
    revealedLogIds.add(logId);
  }
  renderStudyLogs();
}

function advanceStudyStage(logId) {
  const log = studyLogs.find((l) => l.id === logId);
  if (!log) return;
  if (log.stage < SPACED_INTERVALS.length - 1) {
    log.stage += 1;
    log.nextReviewDate = getOffsetDateStr(SPACED_INTERVALS[log.stage]);
    showToast(`Tuyệt vời! Hẹn ôn lại sau ${SPACED_INTERVALS[log.stage]} ngày.`);
  } else {
    log.mastered = true;
    showToast(`Chúc mừng! Bạn đã thông thạo chủ đề "${log.topic}".`);
  }
  revealedLogIds.delete(logId);
  saveStudyLogs();
  renderStudyTab();
  if (typeof addDailyStudyMinutes === 'function') {
    addDailyStudyMinutes(15, false);
  }
  if (typeof recordGamificationEvent === 'function') {
    recordGamificationEvent('study_review');
  }
  if (typeof recordStudyTrendEvent === 'function') {
    const pts = log.mastered ? 20 : 15;
    recordStudyTrendEvent(
      log.mastered ? `Thông thạo: ${log.topic}` : `Ôn ngắt quãng: ${log.topic}`,
      pts,
      'active',
      log.mastered ? 'Hoàn thành mốc 14 ngày' : `Lên mốc ${SPACED_INTERVALS[log.stage]} ngày`,
      'spaced'
    );
  }
}

function resetStudyStage(logId) {
  const log = studyLogs.find((l) => l.id === logId);
  if (!log) return;
  log.stage = 0;
  log.mastered = false;
  log.nextReviewDate = getOffsetDateStr(1);
  revealedLogIds.delete(logId);
  saveStudyLogs();
  renderStudyTab();
  if (typeof recordStudyTrendEvent === 'function') {
    recordStudyTrendEvent(`Quên mốc ôn: ${log.topic}`, -8, 'distraction', 'Đặt lại mốc 1 ngày', 'spaced');
  }
  showToast('Đã đặt lại lịch ôn sau 1 ngày để củng cố trí nhớ.');
}

function pushStudyToKanban(logId) {
  const log = studyLogs.find((l) => l.id === logId);
  if (!log) return;
  tasks.unshift({
    id: 't_' + Date.now(),
    title: `Ôn tập (${log.method}): ${log.topic}`,
    hours: 1,
    category: 'perf',
    deadline: log.nextReviewDate,
    completed: false,
  });
  saveTasks();
  renderDashboard();
  showToast('Đã đẩy lịch ôn tập vào cột Tích lũy trên Kanban!');
}

function deleteStudyLog(logId) {
  if (typeof recordSyncDeletion === 'function') recordSyncDeletion(logId);
  studyLogs = studyLogs.filter((l) => l.id !== logId);
  saveStudyLogs();
  renderStudyTab();
  showToast('Đã xóa chủ đề ôn tập');
}

function renderStudyLogs() {
  const listEl = document.getElementById('studyLogsList');
  const hintEl = document.getElementById('studyScrollHint');
  const isRecallMode = document.getElementById('activeRecallModeToggle').checked;
  const todayStr = getOffsetDateStr(0);

  const totalCount = studyLogs.length;
  const dueCount = studyLogs.filter((l) => !l.mastered && l.nextReviewDate <= todayStr).length;
  const masteredCount = studyLogs.filter((l) => l.mastered).length;

  document.getElementById('studyStatsTotal').textContent = totalCount;
  document.getElementById('studyStatsDue').textContent = dueCount;
  document.getElementById('studyStatsMastered').textContent = masteredCount;
  updateStudyNavBadge();

  if (studyLogs.length === 0) {
    listEl.innerHTML = `
      <div class="col-span-full py-10 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">
        Chưa có chủ đề tự học nào. Hãy ghi chép ở mục bên cạnh để bắt đầu chu kỳ 1–3–7–14 ngày!
      </div>
    `;
    hintEl.classList.add('hidden');
    return;
  }

  hintEl.classList.toggle('hidden', studyLogs.length <= 3);

  studyLogs.forEach((log) => {
    if (!log) return;
    if (!log.nextReviewDate) log.nextReviewDate = log.nextReview || todayStr;
    if (log.summary === undefined) log.summary = log.notes || '';
    if (typeof log.mastered !== 'boolean') log.mastered = false;
  });

  const sorted = [...studyLogs].sort((a, b) => {
    if (a.mastered !== b.mastered) return a.mastered ? 1 : -1;
    const cmp = String(a.nextReviewDate || '').localeCompare(String(b.nextReviewDate || ''));
    if (cmp !== 0) return cmp;
    return getItemTimestamp(b) - getItemTimestamp(a);
  });

  listEl.innerHTML = sorted
    .map((log) => {
      const isDue = !log.mastered && log.nextReviewDate <= todayStr;
      const stageDays = SPACED_INTERVALS[log.stage] || 14;
      const hiddenContent = isRecallMode && !revealedLogIds.has(log.id);

      return `
        <div class="hover-card h-full flex flex-col rounded-xl border p-3 shadow-xs transition ${log.mastered
          ? 'bg-emerald-50 border-emerald-200'
          : isDue
            ? 'bg-amber-50/30 border-amber-300'
            : 'bg-slate-50/50 border-slate-200/80'
        }">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5 mb-1">
                <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-100 text-indigo-800">${escapeHtml(log.method)}</span>
                ${log.mastered
          ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800">Đã thông thạo</span>'
          : isDue
            ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800">Đến hạn ôn (Mốc ${stageDays}d)</span>`
            : `<span class="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-200 text-slate-700">Mốc ${stageDays}d · Ôn ngày ${formatShortDate(log.nextReviewDate)}</span>`
        }
              </div>
              <h4 class="text-sm font-bold text-slate-900 break-words">${escapeHtml(log.topic)}</h4>
            </div>
            <div class="flex items-center gap-0.5 shrink-0">
              <button type="button" onclick="openEditStudyModal('${log.id}')" title="Chỉnh sửa nội dung ôn tập"
                class="hover-reveal-inline p-2 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition">
                <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
              </button>
              <button type="button" onclick="deleteStudyLog('${log.id}')" title="Xóa"
                class="hover-reveal-inline p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>

          <div class="mt-2.5 text-xs text-slate-700 flex-1">
            ${hiddenContent
          ? `<button type="button" onclick="toggleRevealLog('${log.id}')"
                    class="w-full py-3 px-3 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 text-indigo-700 font-semibold flex items-center justify-center gap-1.5 hover:bg-indigo-100 transition">
                    <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                    <span>Tự nhẩm lại kiến thức rồi bấm xem đáp án</span>
                  </button>`
          : `<div class="p-2.5 rounded-xl bg-white border border-slate-200/70 space-y-1.5">
                    <p class="leading-relaxed" style="white-space: pre-line;"><strong>Diễn đạt:</strong> ${escapeHtml(log.summary)}</p>
                    ${log.gap ? `<p class="text-amber-800" style="white-space: pre-line;"><strong>Mẹo ghi nhớ nhanh:</strong> ${escapeHtml(log.gap)}</p>` : ''}
                    ${isRecallMode
            ? `<button type="button" onclick="toggleRevealLog('${log.id}')" class="text-[11px] font-semibold text-indigo-600 hover:underline pt-1">Ẩn lại đáp án</button>`
            : ''
          }
                  </div>`
        }
          </div>

          <div class="mt-3 flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
            <div class="flex items-center gap-1.5">
              <button type="button" onclick="startPreStudyDeepWork('Ôn tập: ${escapeHtml(log.topic)}')"
                title="Bắt đầu Deep Work cho chủ đề này" aria-label="Deep Work"
                class="w-8 h-8 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 flex items-center justify-center transition">
                <i data-lucide="play" class="w-3.5 h-3.5"></i>
              </button>
              <button type="button" onclick="pushStudyToKanban('${log.id}')"
                title="Đẩy lịch ôn vào Kanban" aria-label="Đẩy Kanban"
                class="w-8 h-8 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-slate-200 flex items-center justify-center transition">
                <i data-lucide="calendar-plus" class="w-3.5 h-3.5"></i>
              </button>
            </div>
            ${!log.mastered
          ? `<div class="flex items-center gap-1.5">
                    <button type="button" onclick="resetStudyStage('${log.id}')"
                      title="Quên — đặt lại ôn sau 1 ngày" aria-label="Quên (1d)"
                      class="w-8 h-8 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center transition">
                      <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                    </button>
                    <button type="button" onclick="advanceStudyStage('${log.id}')"
                      title="Nhớ tốt — chuyển sang mốc ôn tiếp theo" aria-label="Nhớ tốt"
                      class="w-8 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center transition">
                      <i data-lucide="check" class="w-4 h-4"></i>
                    </button>
                  </div>`
          : `<button type="button" onclick="resetStudyStage('${log.id}')"
                    title="Ôn lại từ đầu (Mốc 1 ngày)" aria-label="Ôn lại từ đầu"
                    class="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center transition">
                    <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                  </button>`
        }
          </div>
        </div>
      `;
    })
    .join('');

  syncStudyLogsClampUi();
  lucide.createIcons();
}

let studyLogsExpanded = false;
function toggleStudyLogsExpand() {
  studyLogsExpanded = !studyLogsExpanded;
  syncStudyLogsClampUi();
}
window.toggleStudyLogsExpand = toggleStudyLogsExpand;

function syncStudyLogsClampUi() {
  const listEl = document.getElementById('studyLogsList');
  const fadeEl = document.getElementById('studyLogsFadeMask');
  const btnEl = document.getElementById('studyLogsExpandBtn');
  if (!listEl) return;
  listEl.classList.add('kano-clamp-study');
  listEl.classList.toggle('is-expanded', studyLogsExpanded);
  requestAnimationFrame(() => {
    const needsClamp = listEl.scrollHeight > 365;
    if (fadeEl) fadeEl.classList.toggle('hidden', studyLogsExpanded || !needsClamp);
    if (btnEl) {
      btnEl.classList.toggle('hidden', !needsClamp);
      btnEl.innerHTML = studyLogsExpanded
        ? '<span>Thu gọn</span><span>▴</span>'
        : '<span>Xem thêm</span><span>▾</span>';
    }
  });
}

// ============================================================================
// STUDY VARIATION CHART (MODELED 1:1 AFTER HEALTH TREND CHART)
// Active study (+) raises the curve in emerald; passive/distraction (-) lowers in rose
// ============================================================================
const STUDY_TREND_STORAGE_KEY = 'kano_sv_study_trend_v1';
let studyTrendChart = null;
let studyTrendState = { date: '', history: [] };

function getStudyTrendTodayStr() {
  if (typeof getOffsetDateStr === 'function') return getOffsetDateStr(0);
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function loadStudyTrendState() {
  const today = getStudyTrendTodayStr();
  try {
    const raw = localStorage.getItem(STUDY_TREND_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && Array.isArray(parsed.history)) {
      const fallbackDate = parsed.date || today;
      const migrated = parsed.history.map((h) => ({
        ...h,
        date: h.date || fallbackDate,
      }));
      studyTrendState = { date: today, history: migrated };
      return;
    }
  } catch (_) {}
  studyTrendState = { date: today, history: [] };
}

function saveStudyTrendState() {
  try {
    localStorage.setItem(STUDY_TREND_STORAGE_KEY, JSON.stringify(studyTrendState));
  } catch (_) {}
}

function computeStudyTrendNetScore() {
  loadStudyTrendState();
  const today = getStudyTrendTodayStr();
  const todayHist = (studyTrendState.history || []).filter((h) => (h.date || today) === today);
  const pool = todayHist.length ? todayHist : (studyTrendState.history || []);
  if (pool.length === 0) return 0;
  return Math.max(-100, Math.min(100, Number(pool[pool.length - 1].score) || 0));
}

function recordStudyTrendEvent(label, delta, impact = 'active', detail = '', pillar = 'spaced') {
  loadStudyTrendState();
  const today = getStudyTrendTodayStr();
  const todayHist = (studyTrendState.history || []).filter((h) => (h.date || today) === today);
  const cur = todayHist.length ? Number(todayHist[todayHist.length - 1].score) || 0 : 0;
  const d = Number(delta) || 0;
  const nextScore = Math.max(-100, Math.min(100, cur + d));
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  studyTrendState.history.push({
    date: today,
    timestamp: now.getTime(),
    time,
    label: String(label || 'Hoạt động tự học').slice(0, 60),
    detail: String(detail || '').slice(0, 80),
    delta: d,
    score: nextScore,
    impact: impact === 'distraction' ? 'distraction' : 'active',
    pillar: String(pillar || 'spaced'),
  });
  if (studyTrendState.history.length > 120) {
    studyTrendState.history = studyTrendState.history.slice(-120);
  }
  saveStudyTrendState();
  renderStudyTrendSection();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  if (d > 0 && typeof window.kanoNotifyOsEvent === 'function') window.kanoNotifyOsEvent('study_action');
}
window.recordStudyTrendEvent = recordStudyTrendEvent;

function togglePreStudyChecklist(forceOpen) {
  const body = document.getElementById('preStudyChecklistBody');
  const btn = document.getElementById('preStudyToggleBtn');
  if (!body || !btn) return;
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : body.classList.contains('hidden');
  body.classList.toggle('hidden', !shouldOpen);
  btn.textContent = shouldOpen ? 'Thu gọn ▴' : 'Mở ▾';
  if (typeof window.setSidebarOpenState === 'function') window.setSidebarOpenState('preStudyChecklistOpen', shouldOpen);
}
window.togglePreStudyChecklist = togglePreStudyChecklist;

function scrollToStudyPillar(selector, pillarColor = '#6366f1') {
  if (selector === '#studyMethodsGrid' && typeof window.toggleStudyMethodsCollapsed === 'function') {
    window.toggleStudyMethodsCollapsed(false);
  }
  if (selector === '#studyAiFlashcardsSection' && typeof window.toggleStudyFcCollapsed === 'function') {
    window.toggleStudyFcCollapsed(false);
  }
  if (selector === '#academicToolkitContainer' && typeof window.stkToggleAcadCollapsed === 'function') {
    window.stkToggleAcadCollapsed(false);
  }
  if (selector === '#studyExamPracticeSection' && typeof window.epToggleCollapsed === 'function') {
    window.epToggleCollapsed(false);
  }
  if (selector === '#forgettingCurveSection' && typeof window.toggleForgettingCurveCollapsed === 'function') {
    window.toggleForgettingCurveCollapsed(false);
  }
  if (typeof window.kanoScrollAndHighlight === 'function') {
    window.kanoScrollAndHighlight(selector, { block: 'center', color: pillarColor });
    return;
  }
  const el = document.querySelector(selector);
  if (!el) return;
  const hostCard = el.querySelector(':scope > .rounded-2xl, :scope > section, :scope > .rounded-xl') || el.closest('.rounded-2xl') || el;
  hostCard.style.setProperty('--kano-ring-color', pillarColor || '#6366f1');
  hostCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
  hostCard.classList.remove('kano-focus-ring-highlight');
  void hostCard.offsetWidth;
  hostCard.classList.add('kano-focus-ring-highlight');
  setTimeout(() => hostCard.classList.remove('kano-focus-ring-highlight'), 2850);
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
}
window.scrollToStudyPillar = scrollToStudyPillar;

function clearStudyTrendHistory() {
  studyTrendState = { date: getStudyTrendTodayStr(), history: [] };
  saveStudyTrendState();
  renderStudyTrendSection();
  if (typeof showToast === 'function') showToast('Đã xóa biểu đồ biến động tự học hôm nay.');
}

function renderStudyTrendSection() {
  const wrap = document.getElementById('studyTrendChartContainer');
  if (!wrap) return;
  loadStudyTrendState();

  const hist = studyTrendState.history || [];
  const netScore = computeStudyTrendNetScore();
  const warningCount = hist.filter((h) => h.impact === 'distraction').length;
  const activeCount = hist.filter((h) => h.impact === 'active').length;

  const badgeCls =
    netScore >= 60
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : netScore >= 0
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-rose-50 text-rose-800 border-rose-200';

  const pillarStats = {
    spaced: { count: 0, pts: 0 },
    flashcards: { count: 0, pts: 0 },
    academic: { count: 0, pts: 0 },
    methods: { count: 0, pts: 0 },
    exam_practice: { count: 0, pts: 0 },
    forgetting_curve: { count: 0, pts: 0 },
  };
  hist.forEach((h) => {
    const key = pillarStats[h.pillar] ? h.pillar : 'spaced';
    pillarStats[key].count += 1;
    pillarStats[key].pts += Number(h.delta) || 0;
  });

  const pillarCards = [
    {
      key: 'spaced',
      icon: 'repeat',
      color: '#2563eb',
      title: 'Ôn tập ngắt quãng',
      sub: '1 → 3 → 7 → 14 ngày (+15–20đ)',
      target: '#studyLogsList',
    },
    {
      key: 'flashcards',
      icon: 'layers',
      color: '#7c3aed',
      title: 'Flashcard AI',
      sub: 'Lật thẻ Active Recall (+8đ/thẻ)',
      target: '#studyAiFlashcardsSection',
    },
    {
      key: 'academic',
      icon: 'graduation-cap',
      color: '#059669',
      title: 'Đề cương · Tiểu luận · Ôn thi',
      sub: 'Giải đề, trích dẫn, lịch thi (+5–12đ)',
      target: '#academicToolkitContainer',
    },
    {
      key: 'methods',
      icon: 'compass',
      color: '#d97706',
      title: 'Bản đồ Phương pháp Kano',
      sub: 'Áp dụng PP & Deep Work (+10–15đ)',
      target: '#studyMethodsGrid',
    },
    {
      key: 'exam_practice',
      icon: 'file-check-2',
      color: '#e11d48',
      title: 'Ôn thi Trắc nghiệm PDF',
      sub: 'Tạo đề PDF/AI, thi thử & ôn câu sai (+8–15đ)',
      target: '#studyExamPracticeSection',
    },
    {
      key: 'forgetting_curve',
      icon: 'activity',
      color: '#0891b2',
      title: 'Đường cong quên lãng',
      sub: 'Mô phỏng trí nhớ Ebbinghaus (1–3–7–14 ngày)',
      target: '#forgettingCurveSection',
    },
  ];

  wrap.innerHTML = `
    <div class="p-4 sm:p-5 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-3.5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div class="flex items-center gap-2 flex-wrap">
          <h3 class="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
            <i data-lucide="${netScore >= 0 ? 'trending-up' : 'trending-down'}" class="w-4 h-4 ${netScore >= 0 ? 'text-emerald-600' : 'text-rose-600'}"></i>
            Biểu đồ biến động tự học hôm nay
          </h3>
          <span class="kano-help-tip">
            <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả biểu đồ tự học" aria-expanded="false">?</button>
            <span class="kano-help-tip-popover" role="tooltip">Điểm tự động tăng khi bạn hoàn thành hoạt động thật ở <strong>Lịch ôn ngắt quãng</strong>, <strong>Flashcard AI</strong>, <strong>Đề cương/Tiểu luận/Ôn thi</strong>, <strong>Ôn thi Trắc nghiệm PDF</strong> và <strong>Bản đồ Phương pháp Kano</strong>.<br /><br />💡 <strong>Mẹo:</strong> Bấm vào nét/mốc của một ngày trên biểu đồ để xem chi tiết hoạt động tự học ngày đó.</span>
          </span>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <span id="studyChartCurrentScoreBadge" class="px-2.5 py-1 rounded-xl text-xs font-extrabold tabular-nums border ${badgeCls}">
            Điểm: ${netScore}/100${activeCount > 0 ? ` · ${activeCount} hoàn thành` : ''}${warningCount > 0 ? ` · ${warningCount} cần ôn lại` : ''}
          </span>
          ${
            hist.length > 0
              ? `<button type="button" onclick="clearStudyTrendHistory()" title="Xóa biểu đồ biến động tự học hôm nay"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 text-[11px] font-bold transition">
                  <i data-lucide="trash-2" class="w-3 h-3"></i>
                  <span>Xóa biểu đồ</span>
                </button>`
              : ''
          }
        </div>
      </div>

      <div class="relative w-full" style="height: clamp(240px, 34vh, 320px);">
        <canvas id="studyTrendCanvas"></canvas>
      </div>

      <!-- 6 Automatic Study Pillars (Click to jump & expand) -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
        ${pillarCards
          .map((pc) => {
            const st = pillarStats[pc.key];
            const sign = st.pts > 0 ? '+' : '';
            const tone =
              st.pts > 0
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : st.pts < 0
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-slate-100 text-slate-500 border-slate-200';
            return `
              <button type="button" data-pillar-key="${pc.key}" style="--pillar-color:${pc.color};"
                onclick="scrollToStudyPillar('${pc.target}','${pc.color}')"
                class="study-pillar-btn">
                <div class="flex items-center justify-between gap-2 w-full">
                  <span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style="background:${pc.color}18;color:${pc.color};border:1px solid ${pc.color}33;">
                    <i data-lucide="${pc.icon}" class="w-3.5 h-3.5"></i>
                  </span>
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums border ${tone}">
                    ${st.count > 0 ? `${sign}${st.pts}đ (${st.count})` : '0đ'}
                  </span>
                </div>
                <div class="text-xs font-bold text-slate-900 leading-snug">${pc.title}</div>
                <div class="text-[10px] text-slate-500 leading-snug">${pc.sub}</div>
              </button>`;
          })
          .join('')}
      </div>
    </div>`;

  if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
    lucide.createIcons();
  }
  requestAnimationFrame(() => renderStudyTrendChart(netScore));
}

// ============================================================================
// EBBINGHAUS FORGETTING CURVE (ĐƯỜNG CONG QUÊN LÃNG & LẶP LẠI NGẮT QUÃNG)
// ============================================================================
let forgettingCurveChart = null;
let forgettingCurveCollapsed = !(typeof window.getSidebarOpenState === 'function' && window.getSidebarOpenState('forgettingCurveOpen', false));

function toggleForgettingCurveCollapsed(forceCollapsed) {
  forgettingCurveCollapsed = typeof forceCollapsed === 'boolean' ? forceCollapsed : !forgettingCurveCollapsed;
  if (typeof window.setSidebarOpenState === 'function') window.setSidebarOpenState('forgettingCurveOpen', !forgettingCurveCollapsed);
  renderForgettingCurveSection();
}
window.toggleForgettingCurveCollapsed = toggleForgettingCurveCollapsed;

function renderForgettingCurveSection() {
  const wrap = document.getElementById('forgettingCurveSection');
  if (!wrap) return;

  const logs = typeof studyLogs !== 'undefined' && Array.isArray(studyLogs) ? studyLogs : [];
  const activeCount = logs.filter((l) => !l.mastered).length;
  const masteredCount = logs.filter((l) => l.mastered).length;

  wrap.innerHTML = `
    <div class="p-4 sm:p-5 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-3">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div class="flex items-center gap-2 flex-wrap">
          <h3 class="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
            <i data-lucide="activity" class="w-4 h-4 text-indigo-600"></i>
            Đường cong quên lãng (Ebbinghaus)
          </h3>
          <span class="kano-help-tip">
            <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả đường cong quên lãng" aria-expanded="false">?</button>
            <span class="kano-help-tip-popover" role="tooltip">Không ôn tập khiến trí nhớ rơi xuống dưới <strong>20% sau 14 ngày</strong>. Ôn tập ngắt quãng đúng điểm rơi (<strong>1 → 3 → 7 → 14 ngày</strong>) giúp kéo trí nhớ lên trên <strong>90%</strong>.</span>
          </span>
        </div>
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
            Đang ôn: ${activeCount} · Đã nhớ sâu: ${masteredCount}
          </span>
          <button type="button" onclick="toggleForgettingCurveCollapsed()"
            aria-expanded="${forgettingCurveCollapsed ? 'false' : 'true'}"
            class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-600 transition">
            ${forgettingCurveCollapsed ? 'Mở ▾' : 'Thu gọn ▴'}
          </button>
        </div>
      </div>
      ${
        forgettingCurveCollapsed
          ? ''
          : `<div class="relative w-full" style="height: clamp(210px, 28vh, 270px);">
               <canvas id="forgettingCurveCanvas"></canvas>
             </div>
             <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
               <div class="flex items-center gap-3 flex-wrap">
                 <span class="inline-flex items-center gap-1.5 font-semibold"><span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>Ôn ngắt quãng (1–3–7–14 ngày): ~95%</span>
                 <span class="inline-flex items-center gap-1.5 font-semibold"><span class="w-2.5 h-2.5 rounded-full bg-rose-500"></span>Không ôn tập: ~18% sau 14 ngày</span>
               </div>
             </div>`
      }
    </div>
  `;
  if (typeof lucide !== 'undefined') lucide.createIcons();
  if (!forgettingCurveCollapsed) {
    requestAnimationFrame(() => renderForgettingCurveChart());
  }
}
window.renderForgettingCurveSection = renderForgettingCurveSection;

function renderForgettingCurveChart() {
  if (forgettingCurveChart) {
    forgettingCurveChart.destroy();
    forgettingCurveChart = null;
  }
  const canvas = document.getElementById('forgettingCurveCanvas');
  if (!canvas || typeof Chart === 'undefined') return;

  const dark = typeof isDarkMode === 'function' ? isDarkMode() : false;
  const labels = ['Ngày 0', 'Ngày 1', 'Ngày 2', 'Ngày 3', 'Ngày 5', 'Ngày 7', 'Ngày 10', 'Ngày 14'];
  const naturalDecay = [100, 44, 33, 28, 24, 21, 19, 18];
  const spacedRep = [100, 96, 86, 98, 89, 98, 92, 97];

  const ctx = canvas.getContext('2d');
  const gradSpaced = ctx.createLinearGradient(0, 0, 0, canvas.parentElement?.clientHeight || 240);
  gradSpaced.addColorStop(0, dark ? 'rgba(16, 185, 129, 0.25)' : 'rgba(16, 185, 129, 0.20)');
  gradSpaced.addColorStop(1, 'rgba(16, 185, 129, 0.01)');

  forgettingCurveChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Ôn ngắt quãng (1–3–7–14 ngày)',
          data: spacedRep,
          borderColor: '#10b981',
          backgroundColor: gradSpaced,
          fill: true,
          borderWidth: 2.5,
          tension: 0.32,
          pointRadius: [4, 5.5, 3, 5.5, 3, 5.5, 3, 5.5],
          pointBackgroundColor: '#10b981',
          pointBorderColor: dark ? '#0f172a' : '#ffffff',
          pointBorderWidth: 1.5,
        },
        {
          label: 'Không ôn tập (Quên tự nhiên)',
          data: naturalDecay,
          borderColor: '#f43f5e',
          backgroundColor: 'transparent',
          borderDash: [5, 4],
          borderWidth: 2,
          tension: 0.35,
          pointRadius: 3.5,
          pointBackgroundColor: '#f43f5e',
          pointBorderColor: dark ? '#0f172a' : '#ffffff',
          pointBorderWidth: 1.5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.94)',
          padding: 10,
          cornerRadius: 10,
          callbacks: {
            label: (item) => ` ${item.dataset.label}: ${item.parsed.y}% trí nhớ`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: dark ? '#94a3b8' : '#64748b', font: { size: 10, weight: '600' } },
        },
        y: {
          min: 0,
          max: 100,
          grid: { color: dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.18)' },
          ticks: {
            color: dark ? '#94a3b8' : '#64748b',
            font: { size: 10, weight: '600' },
            stepSize: 25,
            callback: (v) => `${v}%`,
          },
        },
      },
    },
  });
}

function renderStudyTrendChart(currentScore) {
  if (studyTrendChart) {
    studyTrendChart.destroy();
    studyTrendChart = null;
  }
  const canvas = document.getElementById('studyTrendCanvas');
  if (!canvas || typeof Chart === 'undefined') return;

  const hist = Array.isArray(studyTrendState.history) ? studyTrendState.history : [];
  const points = typeof buildFinanceStyleScorePoints === 'function'
    ? buildFinanceStyleScorePoints(hist, currentScore, currentScore > 0 ? 'Học chủ động' : currentScore < 0 ? 'Xao nhãng' : 'Chưa ghi phiên học')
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
  studyTrendChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: points.map((p) => p.label),
      datasets: [
        {
          label: 'Điểm tự học',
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
        const targetDate = p?.date || points.find((x) => x.date)?.date || getStudyTrendTodayStr();
        if (typeof openChartDayDetailModal === 'function') openChartDayDetailModal('study', targetDate);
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
              lines.push(` Điểm tự học: ${p.score}/100`);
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
