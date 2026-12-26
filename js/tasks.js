// ============================================================================
// KANO SINH VIÊN — TASKS, KANBAN, TODAY/AGENDA, UNIFIED MODAL & BUDGET MODULE
// ============================================================================

// =========================================================================
// 6. DASHBOARD: 40-40-20 STATS & RESPONSIVE KANBAN BOARD
// =========================================================================
function getStudentHoursSummary() {
  const byCat = { must: 0, perf: 0, attr: 0, indiff: 0, rev: 0 };
  let totalHours = 0;
  let completedCount = 0;
  let overdueCount = 0;

  tasks.forEach((t) => {
    const hrs = Number(t.hours) || 0;
    if (byCat[t.category] !== undefined) byCat[t.category] += hrs;
    totalHours += hrs;
    if (t.completed) completedCount++;
    const dl = getDeadlineMeta(t.deadline, t.completed);
    if (dl && dl.isOverdue) overdueCount++;
  });

  return { byCat, totalHours, completedCount, overdueCount };
}

function getDueStudyCount() {
  const todayStr = getOffsetDateStr(0);
  return studyLogs.filter((log) => !log.mastered && log.nextReviewDate <= todayStr).length;
}

function updateStudyNavBadge() {
  const dueCount = getDueStudyCount();
  const badge = document.getElementById('navStudyDueBadge');
  const mBadge = document.getElementById('mnavStudyDueBadge');
  const menuDot = document.getElementById('menuDueDot');

  [badge, mBadge].forEach((el) => {
    if (!el) return;
    if (dueCount > 0) {
      el.textContent = dueCount;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  });

  if (menuDot) {
    menuDot.classList.toggle('hidden', dueCount === 0);
  }
}

function setMobileKanbanFilter(catId) {
  mobileKanbanFilter = catId;
  renderKanbanBoard();
}

function renderMobileKanbanFilterBar() {
  const bar = document.getElementById('mobileKanbanFilterBar');
  if (!bar) return;

  const pills = [
    { id: 'all', label: `Tất cả (${tasks.length})` },
    ...CATEGORY_ORDER.map((catId) => {
      const count = tasks.filter((t) => t.category === catId).length;
      return { id: catId, label: `${KANO_CATEGORIES[catId].name} (${count})` };
    }),
  ];

  bar.innerHTML = pills
    .map((p) => {
      const active = mobileKanbanFilter === p.id;
      return `
        <button type="button" onclick="setMobileKanbanFilter('${p.id}')"
          class="shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition ${active
          ? 'bg-blue-600 text-white shadow-xs'
          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
        }">
          ${p.label}
        </button>
      `;
    })
    .join('');
}

function renderDashboard() {
  const { byCat, totalHours, completedCount, overdueCount } = getStudentHoursSummary();
  const roundedTotal = Math.round(totalHours * 10) / 10;

  const totalDisplay = document.getElementById('totalHoursDisplay');
  const headerHours = document.getElementById('headerTotalHours');
  const sidebarHours = document.getElementById('sidebarHoursText');
  const sidebarBar = document.getElementById('sidebarBudgetBar');
  const budgetStatus = document.getElementById('budgetStatusText');
  const budgetCard = document.getElementById('budgetCard');
  const budgetIconWrap = document.getElementById('budgetIconWrap');

  totalDisplay.textContent = `${roundedTotal} / ${weeklyBudget} giờ`;
  if (headerHours) headerHours.textContent = `${roundedTotal}/${weeklyBudget}h`;
  if (sidebarHours) sidebarHours.textContent = `${roundedTotal} / ${weeklyBudget}h`;
  if (sidebarBar) {
    const barPct = weeklyBudget > 0 ? Math.min(100, Math.round((totalHours / weeklyBudget) * 100)) : 0;
    sidebarBar.style.width = `${barPct}%`;
    sidebarBar.className = `h-full rounded-full transition-all duration-300 ${totalHours > weeklyBudget ? 'bg-rose-600' : 'bg-blue-600'
      }`;
  }

  const diff = Math.round((weeklyBudget - totalHours) * 10) / 10;
  if (diff < 0) {
    budgetStatus.textContent = `Quá tải ${Math.abs(diff)} giờ so với hạn mức`;
    budgetStatus.className = 'text-[11px] font-bold text-rose-600 mt-0.5';
    budgetCard.className = 'flex items-center gap-3 bg-rose-50 border border-rose-200 px-3.5 py-2.5 rounded-xl shrink-0 transition-colors';
    budgetIconWrap.className = 'w-9 h-9 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0';
  } else if (diff <= 5) {
    budgetStatus.textContent = `Còn trống ${diff} giờ (gần đạt trần)`;
    budgetStatus.className = 'text-[11px] font-semibold text-amber-700 mt-0.5';
    budgetCard.className = 'flex items-center gap-3 bg-amber-50 border border-amber-200 px-3.5 py-2.5 rounded-xl shrink-0 transition-colors';
    budgetIconWrap.className = 'w-9 h-9 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0';
  } else {
    budgetStatus.textContent = `Còn trống ${diff} giờ trong tuần`;
    budgetStatus.className = 'text-[11px] font-semibold text-emerald-700 mt-0.5';
    budgetCard.className = 'flex items-center gap-3 bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 rounded-xl shrink-0 transition-colors';
    budgetIconWrap.className = 'w-9 h-9 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0';
  }

  const completedStatsEl = document.getElementById('completedStatsText');
  if (completedStatsEl) {
    completedStatsEl.textContent = `${completedCount}/${tasks.length}`;
    completedStatsEl.title = `${completedCount}/${tasks.length} việc đã xong`;
  }

  const barEl = document.getElementById('ratioProgressBar');
  const legendEl = document.getElementById('ratioLegendGrid');
  if (barEl) barEl.innerHTML = '';
  if (legendEl) legendEl.innerHTML = '';

  const pcts = {};
  CATEGORY_ORDER.forEach((catId) => {
    const cat = KANO_CATEGORIES[catId];
    const hrs = Math.round(byCat[catId] * 10) / 10;
    const pct = totalHours > 0 ? Math.round((byCat[catId] / totalHours) * 100) : 0;
    pcts[catId] = pct;

    if (barEl && pct > 0) {
      const seg = document.createElement('div');
      seg.className = `${cat.barBg} h-full flex items-center justify-center text-[11px] font-extrabold text-white tabular-nums select-none overflow-hidden whitespace-nowrap transition-all duration-300 cursor-pointer hover:brightness-110`;
      seg.style.width = `${pct}%`;
      seg.style.textShadow = '0 1px 2px rgba(15, 23, 42, 0.28)';
      seg.title = `${cat.name}: ${hrs}h (${pct}%) — Bấm để đi tới cột Kanban`;
      if (pct >= 8) seg.textContent = `${pct}%`;
      seg.onclick = () => jumpToKanbanCategory(catId);
      barEl.appendChild(seg);
    }

    if (legendEl) {
      const card = document.createElement('button');
      card.type = 'button';
      card.onclick = () => jumpToKanbanCategory(catId);
      card.title = `Bấm để đi tới cột ${cat.name} trên bảng Kanban`;
      card.className = `text-left p-2.5 rounded-xl border ${cat.borderSoft} ${cat.bgSoft} hover:shadow-sm hover:-translate-y-0.5 active:scale-[0.98] flex flex-col justify-between transition cursor-pointer`;
      card.innerHTML = `
        <div class="flex items-center justify-between gap-1 w-full">
          <span class="text-xs font-bold ${cat.textDark} truncate">${cat.name}</span>
          <span class="text-[10px] font-semibold text-slate-500">MT ${cat.targetRatio}%</span>
        </div>
        <div class="mt-1 flex items-baseline justify-between w-full">
          <span class="text-base font-extrabold text-slate-900">${pct}%</span>
          <span class="text-xs font-semibold text-slate-600">${hrs}h</span>
        </div>
      `;
      legendEl.appendChild(card);
    }
  });

  // 6th shortcut card: Distinct utility button to jump to Cẩm nang Kano
  if (legendEl) {
    const guideCard = document.createElement('button');
    guideCard.type = 'button';
    guideCard.onclick = () => switchTab('guide');
    guideCard.title = 'Mở Cẩm nang Kano & biểu đồ phân tích';
    guideCard.className = 'theme-accent-gradient text-left p-2.5 rounded-xl shadow-sm hover:-translate-y-0.5 active:scale-[0.98] flex flex-col justify-between transition cursor-pointer';
    const guideLabel = typeof getTabDisplayTitle === 'function' ? getTabDisplayTitle('guide') : 'Cẩm nang Kano';
    guideCard.innerHTML = `
      <div class="flex items-center justify-between gap-1 w-full">
        <span class="text-[10px] font-bold uppercase tracking-wider truncate">Hướng dẫn</span>
        <i data-lucide="arrow-up-right" class="w-3.5 h-3.5 shrink-0"></i>
      </div>
      <div class="mt-1 flex items-center gap-1.5 w-full">
        <i data-lucide="book-open" class="w-4 h-4 shrink-0"></i>
        <span class="text-xs font-extrabold truncate">${escapeHtml(guideLabel)}</span>
      </div>
    `;
    legendEl.appendChild(guideCard);
  }

  // Smart Alerts (rendered in #smartAlertsContainer only if present; also synced to kanoActivityTickerBar)
  const alertsEl = document.getElementById('smartAlertsContainer');
  if (alertsEl) {
    const alerts = [];

    if (totalHours > weeklyBudget) {
      alerts.push({
        type: 'danger',
        icon: 'flame',
        text: `Bạn đang xếp <strong>${roundedTotal} giờ/tuần</strong>, vượt hạn mức <strong>${weeklyBudget} giờ</strong>. Hãy cắt giảm bớt việc không thiết yếu hoặc dời sang tuần sau để tránh kiệt sức.`,
      });
    }
    if (overdueCount > 0) {
      alerts.push({
        type: 'danger',
        icon: 'calendar-x',
        text: `Có <strong>${overdueCount} công việc đã trễ hạn</strong>. Hãy xử lý dứt điểm hoặc cập nhật lại hạn chót thực tế.`,
      });
    }
    if (byCat.indiff + byCat.rev > 0) {
      const wastedHrs = Math.round((byCat.indiff + byCat.rev) * 10) / 10;
      alerts.push({
        type: 'warning',
        icon: 'scissors',
        text: `Bạn đang tốn <strong>${wastedHrs} giờ (${pcts.indiff + pcts.rev}%)</strong> cho nhóm <strong>Bận rộn ảo / Phản tác dụng</strong>. Cắt bỏ ngay để chuyển sang Tích lũy hoặc nghỉ ngơi thực sự.`,
      });
    }
    if (totalHours > 0 && pcts.must > 55) {
      alerts.push({
        type: 'warning',
        icon: 'alert-triangle',
        text: `Nhóm <strong>Sống còn</strong> đang chiếm <strong>${pcts.must}%</strong> (khuyến nghị ~40%). Coi chừng bẫy cầu toàn — chỉ cần làm ở mức "Đủ chuẩn" (70% công sức).`,
      });
    }
    const dueStudy = getDueStudyCount();
    if (dueStudy > 0) {
      alerts.push({
        type: 'info',
        icon: 'brain',
        text: `Bạn có <strong>${dueStudy} chủ đề tự học đến hạn ôn tập hôm nay</strong> theo chu kỳ 1–3–7–14 ngày. <button type="button" onclick="switchTab('study')" class="underline font-bold ml-1 hover:opacity-80">Mở tab Tự học ngay →</button>`,
      });
    }
    if (alerts.length === 0 && totalHours > 0) {
      alerts.push({
        type: 'success',
        icon: 'check-circle-2',
        text: `Phân bổ quỹ thời gian của bạn rất cân bằng và bám sát quy tắc <strong>40 – 40 – 20</strong>. Hãy bắt đầu một phiên <strong>Deep Work</strong> ngay!`,
      });
    }

    const alertStyles = {
      danger: 'bg-rose-50 border-rose-200 text-rose-900',
      warning: 'bg-amber-50 border-amber-200 text-amber-900',
      info: 'bg-indigo-50 border-indigo-200 text-indigo-800',
      success: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    };

    alertsEl.innerHTML = alerts
      .map(
        (a) => `
        <div class="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm ${alertStyles[a.type]}">
          <i data-lucide="${a.icon}" class="w-4 h-4 shrink-0 mt-0.5"></i>
          <div>${a.text}</div>
        </div>
      `
      )
      .join('');
  }
  if (typeof window.renderKanoActivityTickerNow === 'function') {
    window.renderKanoActivityTickerNow();
  }

  updateStudyNavBadge();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  else renderLifePulseStrip();
  if (typeof renderTimeTrendSection === 'function') renderTimeTrendSection();
  renderActiveDashboardView();
  lucide.createIcons();
}

// =========================================================================
// COMMERCIAL UX: QUICK LIFE PULSE, CONTEXTUAL FAB, BACKDROP DISMISS & ONBOARDING
// =========================================================================
const ONBOARDED_KEY = 'kano_sv_onboarded_v1';
let selectedOnboardTheme = 'default';

const LIFE_PULSE_META = {
  time: { icon: 'clock', boxCls: 'bg-blue-50 text-blue-600', hoverCls: 'hover:border-blue-400', action: "openScoreGuideModal('time')" },
  study: { icon: 'brain', boxCls: 'bg-indigo-50 text-indigo-600', hoverCls: 'hover:border-indigo-400', action: "switchTab('study')" },
  health: { icon: 'heart-pulse', boxCls: 'bg-emerald-50 text-emerald-600', hoverCls: 'hover:border-emerald-400', action: "switchTab('health')" },
  finance: { icon: 'wallet', boxCls: 'bg-amber-50 text-amber-600', hoverCls: 'hover:border-amber-400', action: "switchTab('finance')" },
  discipline: { icon: 'award', boxCls: 'bg-sky-50 text-sky-600', hoverCls: 'hover:border-sky-400', action: "switchTab('mindset')" },
  focus: { icon: 'zap', boxCls: 'bg-purple-50 text-purple-600', hoverCls: 'hover:border-purple-400', action: "openScoreGuideModal('focus')" },
};

function renderLifePulseStrip() {
  const el = document.getElementById('lifePulseStrip');
  if (!el) return;

  const stats =
    typeof computeHexagonStats === 'function'
      ? computeHexagonStats()
      : {
          overall: 0,
          axes: [
            { key: 'time', label: 'Thời gian', score: 0 },
            { key: 'study', label: 'Tự học', score: 0 },
            { key: 'health', label: 'Sức khỏe', score: 0 },
            { key: 'finance', label: 'Tài chính', score: 0 },
            { key: 'discipline', label: 'Kỷ luật', score: 0 },
            { key: 'focus', label: 'Tập trung', score: 0 },
          ],
        };

  const axisCardsHtml = stats.axes
    .map((axis) => {
      const m = LIFE_PULSE_META[axis.key] || {
        action: "switchTab('dailylog')",
        icon: 'activity',
        boxCls: 'bg-indigo-50 text-indigo-600',
        hoverCls: 'hover:border-indigo-300',
      };
      return `
        <button type="button" onclick="${m.action}" title="${escapeHtml(axis.tip || axis.label)}"
          class="bg-white rounded-2xl border border-slate-200/80 p-2.5 sm:p-3 text-left ${m.hoverCls} transition flex items-center gap-2 sm:gap-2.5 shadow-xs min-w-0">
          <div class="w-8 h-8 sm:w-9 sm:h-9 rounded-xl ${m.boxCls} flex items-center justify-center shrink-0">
            <i data-lucide="${m.icon}" class="w-4 h-4"></i>
          </div>
          <div class="min-w-0 flex-1">
            <div class="text-[10px] sm:text-[11px] font-semibold text-slate-500 truncate">${escapeHtml(axis.label)}</div>
            <div class="text-xs sm:text-sm font-extrabold text-slate-900 truncate tabular-nums">${axis.score}<span class="text-[10px] font-semibold text-slate-400">/100</span></div>
          </div>
        </button>
      `;
    })
    .join('');

  const hexShortName = stats.axes.length !== 6 ? 'Sơ đồ mạng nhện'
    : typeof getThemeProfileText === 'function' ? getThemeProfileText('hexShortName') : 'Sơ đồ lục giác';
  const score = stats.axes.length ? `${stats.overall}/100` : '—';
  el.style.setProperty('--life-pulse-columns', Math.min(stats.axes.length + 1, 5));
  const hexShortcutHtml = `
    <button type="button" onclick="openProfileRadar()" title="Mở xem ${escapeHtml(hexShortName)}"
      class="theme-accent-gradient col-span-3 lg:col-span-1 rounded-2xl p-2.5 sm:p-3 text-left shadow-sm hover:-translate-y-0.5 active:scale-[0.98] transition flex items-center justify-between gap-2 min-w-0 cursor-pointer">
      <div class="flex items-center gap-2 min-w-0">
        <div class="theme-accent-button-inset w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0">
          <i data-lucide="hexagon" class="w-4 h-4"></i>
        </div>
        <div class="min-w-0">
          <div class="text-[10px] font-bold uppercase tracking-wider truncate">Tổng hợp</div>
          <div class="text-xs sm:text-sm font-extrabold truncate">${escapeHtml(hexShortName)}</div>
        </div>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <span class="theme-accent-button-inset xl:hidden px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums">${score}</span>
        <i data-lucide="arrow-up-right" class="w-4 h-4"></i>
      </div>
    </button>
  `;

  el.innerHTML = axisCardsHtml + hexShortcutHtml;
  lucide.createIcons();
}

function openStudyAddModal(prefillTopic = '') {
  const modal = document.getElementById('studyAddModal');
  if (!modal) return;
  const form = document.getElementById('studyLogForm');
  if (form) form.reset();
  const editEl = document.getElementById('studyEditId');
  if (editEl) editEl.value = '';
  const titleEl = document.getElementById('studyModalTitleText');
  if (titleEl) titleEl.textContent = 'Ghi chép Feynman & Active Recall';
  const submitEl = document.getElementById('studyModalSubmitText');
  if (submitEl) submitEl.textContent = 'Lưu & Tạo lịch ôn';

  populateStudySyncSelect();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  const topicEl = document.getElementById('studyTopicInput');
  if (topicEl && prefillTopic) {
    topicEl.value = prefillTopic;
  }
  setTimeout(() => {
    const targetEl = prefillTopic ? document.getElementById('studySummaryInput') : topicEl;
    if (targetEl) targetEl.focus();
  }, 60);
  lucide.createIcons();
}

function closeStudyAddModal() {
  const modal = document.getElementById('studyAddModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function openTimetableAddModal(prefillDay = null) {
  const modal = document.getElementById('timetableAddModal');
  if (!modal) return;
  if (typeof renderTimetableAddFormInModal === 'function') renderTimetableAddFormInModal(null, prefillDay);
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => {
    const inp = document.getElementById('ttSubjectInput');
    if (inp) inp.focus();
  }, 60);
  lucide.createIcons();
}

function closeTimetableAddModal() {
  const modal = document.getElementById('timetableAddModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function openFinanceAddModal() {
  const modal = document.getElementById('financeAddModal');
  if (!modal) return;
  const form = document.getElementById('financeTransactionForm');
  if (form) form.reset();
  const editEl = document.getElementById('finEditId');
  if (editEl) editEl.value = '';
  const titleEl = document.getElementById('finModalTitleText');
  if (titleEl) titleEl.textContent = 'Ghi nhận Thu / Chi nhanh';
  const submitEl = document.getElementById('finModalSubmitText');
  if (submitEl) submitEl.textContent = 'Lưu giao dịch';
  if (typeof populateFinanceCategorySelect === 'function') populateFinanceCategorySelect('essential');

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => {
    const inp = document.getElementById('finAmountInput');
    if (inp) inp.focus();
  }, 60);
  lucide.createIcons();
}

function closeFinanceAddModal() {
  const modal = document.getElementById('financeAddModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function openHabitAddModal() {
  const modal = document.getElementById('habitAddModal');
  if (!modal) return;
  const form = document.getElementById('habitForm');
  if (form) form.reset();
  const editEl = document.getElementById('habitEditId');
  if (editEl) editEl.value = '';
  const titleEl = document.getElementById('habitModalTitleText');
  if (titleEl) titleEl.textContent = 'Thêm thói quen kỷ luật mới';
  const submitEl = document.getElementById('habitModalSubmitText');
  if (submitEl) submitEl.textContent = '+ Thêm thói quen';

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => {
    const inp = document.getElementById('newHabitInput');
    if (inp) inp.focus();
  }, 60);
  lucide.createIcons();
}

function closeHabitAddModal() {
  const modal = document.getElementById('habitAddModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function handleMobileFabClick() {
  triggerHaptic(12);
  if (currentActiveTab === 'dashboard') {
    openQuickAddModal();
  } else if (currentActiveTab === 'study') {
    openStudyAddModal();
  } else if (currentActiveTab === 'timetable') {
    openTimetableAddModal();
  } else if (currentActiveTab === 'health') {
    if (typeof openHealthCategoryModal === 'function') openHealthCategoryModal();
  } else if (currentActiveTab === 'finance') {
    openFinanceAddModal();
  } else if (currentActiveTab === 'grades') {
    if (typeof openGradeAddModal === 'function') openGradeAddModal();
  } else if (currentActiveTab === 'exams') {
    if (typeof openExamAddModal === 'function') openExamAddModal();
  } else if (currentActiveTab === 'mindset') {
    openHabitAddModal();
  } else if (currentActiveTab === 'dailylog') {
    if (typeof openDailyLogAddModal === 'function') openDailyLogAddModal();
  } else {
    openQuickAddModal();
  }
}

function initModalBackdropDismiss() {
  const modalClosers = [
    ['installAppModal', closeInstallModal],
    ['quickAddModal', closeQuickAddModal],
    ['studyAddModal', closeStudyAddModal],
    ['timetableAddModal', closeTimetableAddModal],
    ['financeAddModal', closeFinanceAddModal],
    ['healthCategoryModal', typeof closeHealthCategoryModal === 'function' ? closeHealthCategoryModal : null],
    ['financeCategoryModal', typeof closeFinanceCategoryModal === 'function' ? closeFinanceCategoryModal : null],
    ['habitAddModal', closeHabitAddModal],
    ['dailyLogAddModal', typeof closeDailyLogAddModal === 'function' ? closeDailyLogAddModal : null],
    ['scoreGuideModal', typeof closeScoreGuideModal === 'function' ? closeScoreGuideModal : null],
    ['quickModal', closeQuickModal],
    ['confirmModal', closeConfirmModal],
    ['editTaskModal', closeEditTaskModal],
    ['budgetModal', closeBudgetModal],
    ['weeklyReviewModal', closeWeeklyReviewModal],
    ['themeStudioModal', closeThemeStudioModal],
    ['brainWarmupModal', closeBrainWarmupModal],
    ['profileModal', closeProfileModal],
  ];
  modalClosers.forEach(([id, closeFn]) => {
    const el = document.getElementById(id);
    if (!el) return;
    let pointerDownOnBackdrop = false;
    el.addEventListener('pointerdown', (e) => {
      pointerDownOnBackdrop = e.target === el;
    });
    el.addEventListener('click', (e) => {
      if (pointerDownOnBackdrop && e.target === el && typeof closeFn === 'function') {
        closeFn();
      }
      pointerDownOnBackdrop = false;
    });
  });

  // Auto-hide floating thin scrollbar reveal while actively scrolling
  const scrollTimers = new WeakMap();
  window.addEventListener(
    'scroll',
    (e) => {
      const target = e.target === document ? document.documentElement : e.target;
      if (!target || !target.classList) return;
      target.classList.add('is-scrolling');
      const prev = scrollTimers.get(target);
      if (prev) clearTimeout(prev);
      scrollTimers.set(
        target,
        setTimeout(() => target.classList.remove('is-scrolling'), 850)
      );
    },
    { capture: true, passive: true }
  );
}

function selectOnboardTheme(tid) {
  selectedOnboardTheme = tid;
  document.querySelectorAll('.ob-theme-btn').forEach((btn) => {
    const active = btn.getAttribute('data-ob-theme') === tid;
    btn.className = active
      ? 'ob-theme-btn px-3 py-2 rounded-xl border-2 border-blue-600 bg-blue-50 text-xs font-bold text-slate-900'
      : 'ob-theme-btn px-3 py-2 rounded-xl border-2 border-slate-200 bg-white text-xs font-bold text-slate-700';
  });
  if (typeof applyThemePack === 'function') applyThemePack(tid, true);
}

function openOnboardingModal() {
  const modal = document.getElementById('onboardingModal');
  if (!modal) return;
  document.getElementById('onboardHours').value = weeklyBudget;
  if (typeof financeState !== 'undefined') {
    document.getElementById('onboardBudget').value = financeState.monthlyBudget;
  }
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  lucide.createIcons();
}

function closeOnboardingModal() {
  const modal = document.getElementById('onboardingModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

document.getElementById('onboardingForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const hrs = parseInt(document.getElementById('onboardHours').value, 10);
  const bud = parseInt(document.getElementById('onboardBudget').value, 10);
  const keepSample = document.getElementById('onboardKeepSample').checked;

  if (hrs >= 5 && hrs <= 168) {
    weeklyBudget = hrs;
    saveBudget();
  }
  if (bud >= 500000 && typeof financeState !== 'undefined') {
    financeState.monthlyBudget = bud;
    if (!keepSample) financeState.transactions = [];
    saveFinance();
  }
  if (!keepSample) {
    tasks = [];
    saveTasks();
  }

  try { localStorage.setItem(ONBOARDED_KEY, '1'); } catch (err) { }
  if (typeof applyThemePack === 'function') applyThemePack(selectedOnboardTheme, true);
  closeOnboardingModal();
  renderDashboard();
  if (typeof renderFinanceTab === 'function') renderFinanceTab();
  showToast('Đã hoàn tất thiết lập cá nhân!');
});

function hideAppSplash() {
  const splash = document.getElementById('appSplash');
  if (!splash) return;
  splash.classList.add('opacity-0', 'pointer-events-none');
  setTimeout(() => splash.remove(), 320);
}

function setDashboardView(mode) {
  currentDashboardView = mode;
  ['kanban', 'today', 'agenda'].forEach((m) => {
    const btn = document.getElementById(`view-btn-${m}`);
    if (!btn) return;
    btn.className =
      m === mode
        ? 'view-mode-btn shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-blue-700 shadow-xs transition flex items-center gap-1.5'
        : 'view-mode-btn shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:text-slate-900 transition flex items-center gap-1.5';
  });

  document.getElementById('kanbanViewWrap').classList.toggle('hidden', mode !== 'kanban');
  document.getElementById('todayViewWrap').classList.toggle('hidden', mode !== 'today');
  document.getElementById('agendaViewWrap').classList.toggle('hidden', mode !== 'agenda');

  const mobileFilter = document.getElementById('mobileKanbanFilterBar');
  if (mobileFilter) {
    mobileFilter.classList.toggle('hidden', mode !== 'kanban');
  }

  renderActiveDashboardView();
}

function renderActiveDashboardView() {
  if (currentDashboardView === 'today') {
    renderTodayView();
  } else if (currentDashboardView === 'agenda') {
    renderAgendaView();
  } else {
    renderKanbanBoard();
  }
}

const TIME_OF_DAY_META = {
  morning: {
    label: 'Sáng',
    icon: '☀️',
    tip: 'Buổi sáng (05:00–10:59) · Khung giờ vàng xử lý việc Sống còn',
  },
  noon: {
    label: 'Trưa',
    icon: '🌤️',
    tip: 'Buổi trưa/chiều (11:00–16:59) · Duy trì nhịp học & nhớ nghỉ mắt, uống nước',
  },
  evening: {
    label: 'Tối',
    icon: '🌆',
    tip: 'Buổi tối (17:00–21:59) · Tổng kết tiến độ 40-40-20 & ôn bài nhẹ',
  },
  late: {
    label: 'Khuya',
    icon: '🌙',
    tip: 'Đêm khuya (22:00–04:59) · Hạ nhịp học & ưu tiên bảo vệ giấc ngủ',
  },
};
const TIME_OF_DAY_CYCLE = ['auto', 'morning', 'noon', 'evening', 'late'];
let timeOfDayMode = localStorage.getItem('kano_sv_tod_mode') || 'auto';

function resolveTimeOfDayKey(hour) {
  if (timeOfDayMode !== 'auto' && TIME_OF_DAY_META[timeOfDayMode]) return timeOfDayMode;
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 17) return 'noon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'late';
}

function applyTimeOfDayVisuals(now = new Date()) {
  const todKey = resolveTimeOfDayKey(now.getHours());
  const meta = TIME_OF_DAY_META[todKey] || TIME_OF_DAY_META.morning;
  document.documentElement.setAttribute('data-time-of-day', todKey);
  const badge = document.getElementById('timeOfDayBadge');
  const iconEl = document.getElementById('timeOfDayIcon');
  const labelEl = document.getElementById('timeOfDayLabel');
  if (badge) {
    badge.setAttribute('data-tod', todKey);
    const modeHint = timeOfDayMode === 'auto' ? 'Tự động theo giờ thực' : 'Đang xem thử thủ công';
    badge.title = `${meta.tip} (${modeHint} · Bấm để đổi)`;
  }
  if (iconEl) iconEl.textContent = meta.icon;
  if (labelEl) labelEl.textContent = timeOfDayMode === 'auto' ? meta.label : `${meta.label} · Thử`;
}

function cycleTimeOfDayPreview() {
  const idx = TIME_OF_DAY_CYCLE.indexOf(timeOfDayMode);
  timeOfDayMode = TIME_OF_DAY_CYCLE[(idx + 1) % TIME_OF_DAY_CYCLE.length];
  localStorage.setItem('kano_sv_tod_mode', timeOfDayMode);
  if (typeof window.markKanoUiStateUpdated === 'function') window.markKanoUiStateUpdated(true);
  applyTimeOfDayVisuals(new Date());
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
  if (typeof showToast === 'function') {
    if (timeOfDayMode === 'auto') {
      const cur = TIME_OF_DAY_META[resolveTimeOfDayKey(new Date().getHours())];
      showToast(`Khung giờ: Tự động (${cur.icon} ${cur.label})`);
    } else {
      const meta = TIME_OF_DAY_META[timeOfDayMode];
      showToast(`${meta.icon} ${meta.tip}`);
    }
  }
}

function getClockDayPeriod(hour) {
  const isVietnamese = /^vi(?:-|$)/i.test(navigator.language || '');
  if (hour < 12) return isVietnamese ? 'SA' : 'AM';
  return isVietnamese ? 'CH' : 'PM';
}

function formatTimeAmPm(dateObj = new Date()) {
  const h24 = dateObj.getHours();
  const period = getClockDayPeriod(h24);
  const h12 = h24 % 12 || 12;
  const hh = String(h12).padStart(2, '0');
  const mm = String(dateObj.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} ${period}`;
}

function updateLiveClock() {
  const timeEl = document.getElementById('liveClockTime');
  const dateEl = document.getElementById('liveClockDate');
  if (!timeEl || !dateEl) return;
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mo = String(now.getMonth() + 1).padStart(2, '0');
  const dayNames = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  timeEl.textContent = formatTimeAmPm(now);
  dateEl.textContent = `${dayNames[now.getDay()]}, ${dd}/${mo}`;
  applyTimeOfDayVisuals(now);
}

function startLiveClock() {
  updateLiveClock();
  setInterval(updateLiveClock, 10000);
}

function getItemTimestamp(item) {
  if (!item) return 0;
  if (typeof item.createdAt === 'number') return item.createdAt;
  const m = String(item.id || '').match(/_(\d+)$/);
  return m ? Number(m[1]) : 0;
}

function compareTasksSmart(a, b, byDeadline = true) {
  if (Boolean(a.completed) !== Boolean(b.completed)) return a.completed ? 1 : -1;
  if (!a.completed && Boolean(a.inProgress) !== Boolean(b.inProgress)) return a.inProgress ? -1 : 1;
  if (byDeadline) {
    const da = a.deadline || '9999-12-31';
    const db = b.deadline || '9999-12-31';
    const cmp = da.localeCompare(db);
    if (cmp !== 0) return cmp;
  }
  return getItemTimestamp(b) - getItemTimestamp(a);
}

function getTaskElapsedSec(t) {
  if (!t) return 0;
  const base = Number(t.elapsedSec) || 0;
  if (t.inProgress && !t.completed && t.startedAt) {
    return base + Math.max(0, Math.floor((Date.now() - Number(t.startedAt)) / 1000));
  }
  return base;
}

function formatTaskElapsed(totalSec) {
  let rem = Math.max(0, Math.floor(totalSec));
  if (rem === 0) return '0s';
  const units = [
    { label: 'y', secs: 365 * 86400 },
    { label: 'mo', secs: 30 * 86400 },
    { label: 'w', secs: 7 * 86400 },
    { label: 'd', secs: 86400 },
    { label: 'h', secs: 3600 },
    { label: 'm', secs: 60 },
    { label: 's', secs: 1 },
  ];
  const parts = [];
  for (const u of units) {
    if (rem >= u.secs) {
      const val = Math.floor(rem / u.secs);
      rem %= u.secs;
      parts.push(`${val}${u.label}`);
      if (parts.length === 2) break;
    }
  }
  return parts.join(' ');
}

const taskTimerAlertSent = {}; // { [taskId]: { near: boolean, over: boolean } }

function getTaskTimerThresholdState(task, elapsedSec) {
  const estSec = Math.max(0, (Number(task && task.hours) || 0) * 3600);
  if (estSec <= 0) return { state: 'normal', estSec: 0, pct: 0, remainSec: 0, overSec: 0 };
  const pct = Math.round((elapsedSec / estSec) * 100);
  const remainSec = Math.max(0, estSec - elapsedSec);
  const overSec = Math.max(0, elapsedSec - estSec);
  if (elapsedSec >= estSec) return { state: 'over', estSec, pct, remainSec: 0, overSec };
  if (elapsedSec >= estSec * 0.8 || (estSec >= 1200 && remainSec <= 600)) {
    return { state: 'near', estSec, pct, remainSec, overSec: 0 };
  }
  return { state: 'normal', estSec, pct, remainSec, overSec: 0 };
}

function formatCompactElapsed(totalSec) {
  const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m`;
  const hrs = Math.round((sec / 3600) * 10) / 10;
  return `${hrs}h`;
}

function normalizeTaskScore(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  if (Number.isNaN(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function getTaskScoreMeta(score) {
  if (score >= 80) {
    return {
      pillCls: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100',
      barColor: '#10b981',
      label: 'Tốt',
    };
  }
  if (score >= 50) {
    return {
      pillCls: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
      barColor: '#f59e0b',
      label: 'Khá',
    };
  }
  return {
    pillCls: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100',
    barColor: '#f43f5e',
    label: 'Cần cải thiện',
  };
}

function renderTaskScoreBadge(t) {
  const score = normalizeTaskScore(t?.score);
  const target = normalizeTaskScore(t?.targetScore);
  if (score === null && target === null) {
    return `<button type="button" onclick="event.stopPropagation(); openTaskQuickScorePopover(event, '${t.id}')" onmousedown="event.stopPropagation()"
      title="Đặt mục tiêu & điểm hoàn thành /100 cho công việc này" aria-label="Đặt điểm hoàn thành trên 100"
      class="task-hover-only task-flat-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold text-slate-400 hover:text-indigo-600 transition">
      <i data-lucide="flag" class="w-3 h-3"></i>
      <span>/100</span>
    </button>`;
  }
  if (score === null && target !== null) {
    return `<button type="button" onclick="event.stopPropagation(); openTaskQuickScorePopover(event, '${t.id}')" onmousedown="event.stopPropagation()"
      title="Mục tiêu đạt: ${target}/100 · Bấm để cập nhật điểm hoàn thành" aria-label="Mục tiêu đạt ${target} trên 100"
      class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold border tabular-nums transition bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100">
      <i data-lucide="target" class="w-3 h-3 shrink-0"></i>
      <span>${target}/100</span>
    </button>`;
  }
  const metTarget = target !== null ? score >= target : null;
  const meta = metTarget === true
    ? { pillCls: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100', barColor: '#10b981', label: 'Đạt mục tiêu' }
    : metTarget === false
    ? getTaskScoreMeta(score)
    : getTaskScoreMeta(score);
  const targetHtml = target !== null
    ? `<i data-lucide="target" class="w-3 h-3 shrink-0"></i><span>${target}</span><span class="opacity-50">·</span>`
    : '';
  const targetTick = target !== null
    ? `<span style="position:absolute; left:${target}%; top:0; bottom:0; width:1.5px; background:#1e293b; opacity:0.65;"></span>`
    : '';
  return `<button type="button" onclick="event.stopPropagation(); openTaskQuickScorePopover(event, '${t.id}')" onmousedown="event.stopPropagation()"
    title="${target !== null ? `Mục tiêu: ${target}/100 · ` : ''}Điểm hoàn thành: ${score}/100${target !== null ? ` (${metTarget ? 'Đạt' : 'Chưa đạt'})` : ` (${meta.label})`} · Bấm để điều chỉnh nhanh" aria-label="Điểm hoàn thành ${score} trên 100"
    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold border tabular-nums transition ${meta.pillCls}">
    ${targetHtml}
    <span class="relative inline-block w-8 h-1.5 rounded-full overflow-hidden shrink-0 mx-0.5" style="background: rgba(148,163,184,0.28);">
      <span class="block h-full rounded-full" style="width:${score}%; background:${meta.barColor};"></span>
      ${targetTick}
    </span>
    <i data-lucide="flag" class="w-3 h-3 shrink-0"></i>
    <span>${score}/100</span>
  </button>`;
}

function closeTaskQuickScorePopover() {
  const existing = document.getElementById('taskQuickScorePopover');
  if (existing) existing.remove();
}
window.closeTaskQuickScorePopover = closeTaskQuickScorePopover;

function updateTaskScoreImmediate(taskId, rawVal, closeAfter = false) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;
  const nextScore = normalizeTaskScore(rawVal);
  if (nextScore === null) {
    delete task.score;
  } else {
    task.score = nextScore;
  }
  task.updatedAt = Date.now();
  saveTasks();
  renderDashboard();
  if (closeAfter) {
    closeTaskQuickScorePopover();
    if (typeof showToast === 'function') {
      showToast(nextScore === null ? `Đã bỏ điểm "${task.title}"` : `Đã cập nhật điểm "${task.title}": ${nextScore}/100`);
    }
  } else {
    const lbl = document.getElementById('taskQuickScoreLiveVal');
    const num = document.getElementById('taskQuickScoreNum');
    const rng = document.getElementById('taskQuickScoreRange');
    if (lbl) lbl.textContent = nextScore === null ? 'Chưa đặt' : `${nextScore}/100`;
    if (num && document.activeElement !== num) num.value = nextScore === null ? '' : String(nextScore);
    if (rng && document.activeElement !== rng) rng.value = nextScore === null ? '0' : String(nextScore);
  }
}
window.updateTaskScoreImmediate = updateTaskScoreImmediate;

function openTaskQuickScorePopover(event, taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;
  const existing = document.getElementById('taskQuickScorePopover');
  if (existing && existing.dataset.taskId === taskId) {
    existing.remove();
    return;
  }
  closeTaskQuickScorePopover();

  const cur = normalizeTaskScore(task.score);
  const pop = document.createElement('div');
  pop.id = 'taskQuickScorePopover';
  pop.dataset.taskId = taskId;
  pop.className = 'fixed z-[95] w-64 rounded-2xl bg-white border border-slate-200 shadow-2xl p-3 space-y-2.5';
  pop.onclick = (e) => e.stopPropagation();
  pop.innerHTML = `
    <div class="flex items-center justify-between gap-2">
      <div class="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
        <i data-lucide="flag" class="w-3.5 h-3.5 text-indigo-600"></i>
        <span>Điểm hoàn thành</span>
      </div>
      <span id="taskQuickScoreLiveVal" class="text-xs font-extrabold text-indigo-700 tabular-nums">${cur === null ? 'Chưa đặt' : `${cur}/100`}</span>
    </div>
    <div class="flex items-center gap-2">
      <input type="range" id="taskQuickScoreRange" min="0" max="100" step="5" value="${cur === null ? 0 : cur}"
        oninput="updateTaskScoreImmediate('${taskId}', this.value, false)"
        class="flex-1 accent-indigo-600 cursor-pointer" />
      <input type="number" id="taskQuickScoreNum" min="0" max="100" step="1" value="${cur === null ? '' : cur}" placeholder="--"
        oninput="updateTaskScoreImmediate('${taskId}', this.value, false)"
        onkeydown="if(event.key==='Enter'){event.preventDefault();closeTaskQuickScorePopover();}"
        class="w-14 px-1.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-center text-xs font-extrabold tabular-nums" />
    </div>
    <div class="flex items-center justify-between gap-1">
      ${[0, 25, 50, 75, 100].map((v) => `
        <button type="button" onclick="updateTaskScoreImmediate('${taskId}', ${v}, true)"
          class="flex-1 py-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-800 text-[11px] font-extrabold tabular-nums transition">${v}</button>
      `).join('')}
    </div>
    <div class="flex items-center justify-between pt-1 border-t border-slate-100">
      <button type="button" onclick="updateTaskScoreImmediate('${taskId}', null, true)"
        class="text-[11px] font-bold text-rose-500 hover:underline">Bỏ điểm</button>
      <button type="button" onclick="closeTaskQuickScorePopover()"
        class="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold">Xong</button>
    </div>
  `;
  document.body.appendChild(pop);
  if (typeof lucide !== 'undefined') lucide.createIcons();

  const rect = event?.currentTarget?.getBoundingClientRect?.();
  const popW = 256;
  const popH = 165;
  let left = rect ? rect.left : window.innerWidth / 2 - popW / 2;
  let top = rect ? rect.bottom + 6 : window.innerHeight / 2 - popH / 2;
  if (left + popW > window.innerWidth - 10) left = window.innerWidth - popW - 10;
  if (left < 10) left = 10;
  if (top + popH > window.innerHeight - 10) top = Math.max(10, (rect ? rect.top : window.innerHeight / 2) - popH - 6);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;

  setTimeout(() => {
    const onOutside = (ev) => {
      if (!pop.contains(ev.target)) {
        closeTaskQuickScorePopover();
        document.removeEventListener('mousedown', onOutside);
      }
    };
    document.addEventListener('mousedown', onOutside);
  }, 0);
}
window.openTaskQuickScorePopover = openTaskQuickScorePopover;

function syncQuickTaskTargetScoreUI() {
  const numEl = document.getElementById('quickTaskTargetScore');
  const rngEl = document.getElementById('quickTaskTargetScoreRange');
  const prevEl = document.getElementById('quickTargetScorePreview');
  const clrEl = document.getElementById('quickTaskTargetScoreClearBtn');
  if (!numEl) return;
  const val = normalizeTaskScore(numEl.value);
  if (rngEl) rngEl.value = val === null ? '0' : String(val);
  if (clrEl) clrEl.classList.toggle('hidden', val === null);
  if (prevEl) {
    if (val === null) {
      prevEl.textContent = 'Chưa đặt';
      prevEl.className = 'text-[11px] font-extrabold text-slate-400 tabular-nums';
    } else {
      prevEl.textContent = `${val}/100`;
      prevEl.className = 'text-[11px] font-extrabold tabular-nums text-blue-700';
    }
  }
}
window.syncQuickTaskTargetScoreUI = syncQuickTaskTargetScoreUI;

function onQuickTaskTargetScoreRangeInput(v) {
  const numEl = document.getElementById('quickTaskTargetScore');
  if (numEl) numEl.value = String(normalizeTaskScore(v) ?? 0);
  syncQuickTaskTargetScoreUI();
}
window.onQuickTaskTargetScoreRangeInput = onQuickTaskTargetScoreRangeInput;

function setQuickTaskTargetScorePreset(val) {
  const numEl = document.getElementById('quickTaskTargetScore');
  if (numEl) numEl.value = val === null ? '' : String(val);
  syncQuickTaskTargetScoreUI();
}
window.setQuickTaskTargetScorePreset = setQuickTaskTargetScorePreset;

function syncQuickTaskScoreUI() {
  const numEl = document.getElementById('quickTaskScore');
  const rngEl = document.getElementById('quickTaskScoreRange');
  const prevEl = document.getElementById('quickScorePreview');
  const clrEl = document.getElementById('quickTaskScoreClearBtn');
  if (!numEl) return;
  const val = normalizeTaskScore(numEl.value);
  if (rngEl) rngEl.value = val === null ? '0' : String(val);
  if (clrEl) clrEl.classList.toggle('hidden', val === null);
  if (prevEl) {
    if (val === null) {
      prevEl.textContent = 'Chưa đặt';
      prevEl.className = 'text-[11px] font-extrabold text-slate-400 tabular-nums';
    } else {
      const meta = getTaskScoreMeta(val);
      prevEl.textContent = `${val}/100 · ${meta.label}`;
      prevEl.className = `text-[11px] font-extrabold tabular-nums ${val >= 80 ? 'text-emerald-700' : val >= 50 ? 'text-amber-700' : 'text-rose-600'}`;
    }
  }
}
window.syncQuickTaskScoreUI = syncQuickTaskScoreUI;

function onQuickTaskScoreRangeInput(v) {
  const numEl = document.getElementById('quickTaskScore');
  if (numEl) numEl.value = String(normalizeTaskScore(v) ?? 0);
  syncQuickTaskScoreUI();
}
window.onQuickTaskScoreRangeInput = onQuickTaskScoreRangeInput;

function setQuickTaskScorePreset(val) {
  const numEl = document.getElementById('quickTaskScore');
  if (numEl) numEl.value = val === null ? '' : String(val);
  syncQuickTaskScoreUI();
}
window.setQuickTaskScorePreset = setQuickTaskScorePreset;

function renderTaskHoursTimerButton(t) {
  const elapsed = getTaskElapsedSec(t);
  const info = getTaskTimerThresholdState(t, elapsed);
  const hrs = Number(t.hours) || 0;
  const compactElapsed = formatCompactElapsed(elapsed);
  const isRunning = Boolean(t.inProgress && !t.completed);

  if (isRunning) {
    const bgCls = info.state === 'over'
      ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600'
      : info.state === 'near'
      ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-500'
      : 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600';
    return `
      <button type="button" data-task-timer-badge="${t.id}" data-timer-state="${info.state}"
        onclick="event.stopPropagation(); toggleTaskInProgress('${t.id}')" onmousedown="event.stopPropagation()"
        title="Đang thực hiện (${info.pct}% dự kiến ${hrs}h) — Bấm để tạm dừng"
        class="task-hours-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-extrabold border shadow-xs transition ${bgCls}">
        <span class="relative flex h-2 w-2 shrink-0">
          <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
          <span class="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
        </span>
        <span data-task-timer="${t.id}" data-task-hours="${hrs}" class="font-mono tabular-nums">${compactElapsed}/${hrs}h</span>
      </button>
    `;
  }

  if (elapsed > 0) {
    const isOver = info.state === 'over';
    return `
      <button type="button"
        onclick="event.stopPropagation(); toggleTaskInProgress('${t.id}')" onmousedown="event.stopPropagation()"
        title="${t.completed ? `Đã thực hiện ${compactElapsed} / ${hrs}h` : `Đã chạy ${compactElapsed} / ${hrs}h — Bấm để tiếp tục`}"
        class="task-hours-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border shadow-xs transition font-mono tabular-nums ${
          isOver
            ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
            : 'bg-blue-50 text-blue-700 border-blue-200/80 hover:bg-blue-100'
        }">
        <i data-lucide="clock" class="w-3 h-3 ${isOver ? 'text-rose-600' : 'text-blue-600'}"></i>
        <span>${compactElapsed}/${hrs}h</span>
      </button>
    `;
  }

  return `
    <button type="button"
      onclick="event.stopPropagation(); toggleTaskInProgress('${t.id}')" onmousedown="event.stopPropagation()"
      title="Thời lượng dự kiến: ${hrs}h — Bấm để bắt đầu thực hiện"
      class="task-hours-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/80 shadow-xs transition">
      <i data-lucide="clock" class="w-3 h-3 text-blue-600"></i>
      <span>${hrs}h</span>
    </button>
  `;
}

function isExactDuplicateCopyWithDeadline(t) {
  if (!t || !t.deadline) return false;
  if (!t.isCopyDuplicate) return false;
  const normTitle = String(t.title || '').trim().toLowerCase();
  const normContent = String(t.content || '').trim().toLowerCase();
  return tasks.some(
    (other) =>
      other &&
      other.id !== t.id &&
      String(other.title || '').trim().toLowerCase() === normTitle &&
      String(other.content || '').trim().toLowerCase() === normContent
  );
}

function bumpTaskDeadlineOneDay(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task || !task.deadline) return;
  const baseDate = new Date(task.deadline + 'T00:00:00');
  if (Number.isNaN(baseDate.getTime())) return;
  baseDate.setDate(baseDate.getDate() + 1);
  const yyyy = baseDate.getFullYear();
  const mm = String(baseDate.getMonth() + 1).padStart(2, '0');
  const dd = String(baseDate.getDate()).padStart(2, '0');
  task.deadline = `${yyyy}-${mm}-${dd}`;
  task.updatedAt = Date.now();
  saveTasks();
  renderDashboard();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  const label = typeof formatShortDate === 'function' ? formatShortDate(task.deadline) : task.deadline;
  showToast(`Đã tăng hạn chót "${task.title}" lên ${label}`);
}
window.bumpTaskDeadlineOneDay = bumpTaskDeadlineOneDay;

let taskClipboard = null; // { mode: 'cut'|'copy', taskIds: string[], snapshots: object[] }

function closeTaskContextMenu() {
  const menu = document.getElementById('taskContextMenu');
  if (!menu) return;
  menu.classList.add('hidden');
  menu.innerHTML = '';
}
window.closeTaskContextMenu = closeTaskContextMenu;

function cutTasksToClipboard(taskId) {
  const ids = kanbanMultiSelectMode && selectedKanbanTaskIds.has(taskId) && selectedKanbanTaskIds.size > 1
    ? Array.from(selectedKanbanTaskIds)
    : [taskId];
  const snapshots = ids.map((id) => tasks.find((t) => t.id === id)).filter(Boolean);
  if (!snapshots.length) return;
  taskClipboard = { mode: 'cut', taskIds: snapshots.map((t) => t.id), snapshots };
  closeTaskContextMenu();
  showToast(snapshots.length === 1 ? `Đã cắt: "${snapshots[0].title}"` : `Đã cắt ${snapshots.length} công việc`);
}

function copyTasksToClipboard(taskId) {
  const ids = kanbanMultiSelectMode && selectedKanbanTaskIds.has(taskId) && selectedKanbanTaskIds.size > 1
    ? Array.from(selectedKanbanTaskIds)
    : [taskId];
  const snapshots = ids
    .map((id) => tasks.find((t) => t.id === id))
    .filter(Boolean)
    .map((t) => JSON.parse(JSON.stringify(t)));
  if (!snapshots.length) return;
  taskClipboard = { mode: 'copy', taskIds: snapshots.map((t) => t.id), snapshots };
  closeTaskContextMenu();
  showToast(snapshots.length === 1 ? `Đã sao chép: "${snapshots[0].title}"` : `Đã sao chép ${snapshots.length} công việc`);
}

function pasteTasksFromClipboard(targetCat) {
  if (!taskClipboard || !Array.isArray(taskClipboard.snapshots) || !taskClipboard.snapshots.length) {
    showToast('Bộ nhớ tạm đang trống — hãy Cắt hoặc Sao chép một công việc trước.');
    closeTaskContextMenu();
    return;
  }
  const destCat = KANO_CATEGORIES[targetCat] ? targetCat : (taskClipboard.snapshots[0].category || 'perf');
  closeTaskContextMenu();

  if (taskClipboard.mode === 'cut') {
    const ids = taskClipboard.taskIds;
    taskClipboard = null;
    const moved = moveTasksToCategoryWithPriority(ids, destCat);
    if (!moved) showToast(`Công việc đã ở sẵn nhóm ${KANO_CATEGORIES[destCat].name}`);
    return;
  }

  const now = Date.now();
  const createdIds = [];
  taskClipboard.snapshots.forEach((orig, idx) => {
    const clone = JSON.parse(JSON.stringify(orig));
    clone.id = `t_${now + idx}_${Math.random().toString(36).slice(2, 5)}`;
    clone.category = destCat;
    clone.completed = false;
    clone.inProgress = false;
    clone.startedAt = null;
    clone.elapsedSec = 0;
    clone.createdAt = now + idx;
    clone.updatedAt = now + idx;
    clone.isCopyDuplicate = true;
    clone.copiedFromId = orig.id;
    delete clone.sortOrder;
    tasks.unshift(clone);
    createdIds.push(clone.id);
  });

  // Sort destination column by priority
  const colTasks = tasks
    .filter((t) => t.category === destCat)
    .sort((a, b) => compareTasksSmart(a, b, true));
  colTasks.forEach((t, idx) => {
    t.sortOrder = (idx + 1) * 10;
  });

  saveTasks();
  renderDashboard();
  scrollToKanbanTaskCard(createdIds[0], destCat, createdIds);
  showToast(
    createdIds.length === 1
      ? `Đã dán: "${taskClipboard.snapshots[0].title}"`
      : `Đã dán ${createdIds.length} công việc vào nhóm ${KANO_CATEGORIES[destCat].name}`
  );
}
window.cutTasksToClipboard = cutTasksToClipboard;
window.copyTasksToClipboard = copyTasksToClipboard;
window.pasteTasksFromClipboard = pasteTasksFromClipboard;

function positionContextMenu(menu, clientX, clientY) {
  menu.classList.remove('hidden');
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rect = menu.getBoundingClientRect();
  const left = Math.max(8, Math.min(clientX, vw - rect.width - 8));
  const top = Math.max(8, Math.min(clientY, vh - rect.height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

function openTaskContextMenu(event, taskId) {
  event.preventDefault();
  event.stopPropagation();
  const task = tasks.find((t) => t.id === taskId);
  const menu = document.getElementById('taskContextMenu');
  if (!task || !menu) return;

  const hasClip = Boolean(taskClipboard && taskClipboard.snapshots && taskClipboard.snapshots.length);
  const showStudyBtn = ['must', 'perf', 'attr'].includes(task.category);
  const isActive = Boolean(task.inProgress && !task.completed);

  const catItemsHtml = CATEGORY_ORDER.map((cid) => {
    const c = KANO_CATEGORIES[cid];
    const isCur = cid === task.category;
    return `
      <button type="button" onclick="closeTaskContextMenu(); moveTaskToCategory('${task.id}', '${cid}')"
        class="kano-ctx-item ${isCur ? 'text-blue-600 font-bold' : ''}">
        <span class="flex items-center gap-2 min-w-0">
          <span class="w-2 h-2 rounded-full shrink-0" style="background-color:${c.colorHex}"></span>
          <span class="truncate">${c.name}</span>
        </span>
        ${isCur ? '<i data-lucide="check" class="w-3.5 h-3.5 shrink-0"></i>' : ''}
      </button>
    `;
  }).join('');

  menu.innerHTML = `
    <div class="kano-ctx-toolbar" role="group" aria-label="Thao tác nhanh Explorer">
      <button type="button" class="kano-ctx-icon-btn" title="Cắt" onclick="cutTasksToClipboard('${task.id}')">
        <i data-lucide="scissors" class="w-4 h-4"></i>
        <span>Cắt</span>
      </button>
      <button type="button" class="kano-ctx-icon-btn" title="Sao chép" onclick="copyTasksToClipboard('${task.id}')">
        <i data-lucide="copy" class="w-4 h-4"></i>
        <span>Chép</span>
      </button>
      <button type="button" class="kano-ctx-icon-btn" title="Dán vào nhóm này" ${hasClip ? '' : 'disabled'} onclick="pasteTasksFromClipboard('${task.category}')">
        <i data-lucide="clipboard-paste" class="w-4 h-4"></i>
        <span>Dán</span>
      </button>
      <button type="button" class="kano-ctx-icon-btn" title="Chỉnh sửa" onclick="closeTaskContextMenu(); openEditTaskModal('${task.id}')">
        <i data-lucide="pencil" class="w-4 h-4 text-blue-600"></i>
        <span>Sửa</span>
      </button>
      <button type="button" class="kano-ctx-icon-btn" title="Xóa" onclick="closeTaskContextMenu(); deleteTask('${task.id}')">
        <i data-lucide="trash-2" class="w-4 h-4 text-rose-600"></i>
        <span>Xóa</span>
      </button>
    </div>

    <div class="space-y-0.5">
      <button type="button" class="kano-ctx-item" onclick="closeTaskContextMenu(); toggleTaskComplete('${task.id}')">
        <span class="flex items-center gap-2"><i data-lucide="${task.completed ? 'rotate-ccw' : 'check-circle-2'}" class="w-3.5 h-3.5 text-emerald-600"></i><span>${task.completed ? 'Mở lại công việc' : 'Đánh dấu hoàn thành'}</span></span>
      </button>
      ${
        !task.completed
          ? `<button type="button" class="kano-ctx-item" onclick="closeTaskContextMenu(); toggleTaskInProgress('${task.id}')">
              <span class="flex items-center gap-2"><i data-lucide="${isActive ? 'pause' : 'play-circle'}" class="w-3.5 h-3.5 text-blue-600"></i><span>${isActive ? 'Tạm dừng đồng hồ' : 'Bắt đầu thực hiện'}</span></span>
            </button>`
          : ''
      }
      ${
        showStudyBtn
          ? `<button type="button" class="kano-ctx-item" onclick="closeTaskContextMenu(); openStudyLogForTask('${task.id}')">
              <span class="flex items-center gap-2"><i data-lucide="brain" class="w-3.5 h-3.5 text-indigo-600"></i><span>Ghi chép tự học</span></span>
            </button>`
          : ''
      }
    </div>

    <div class="my-1.5 border-t border-slate-200/80 dark:border-slate-700/80"></div>
    <div class="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Chuyển nhóm Kano</div>
    <div class="space-y-0.5">${catItemsHtml}</div>
  `;

  if (typeof lucide !== 'undefined') lucide.createIcons();
  positionContextMenu(menu, event.clientX, event.clientY);
}
window.openTaskContextMenu = openTaskContextMenu;

function openKanbanColContextMenu(event, catId) {
  if (event.target.closest('.task-card')) return;
  event.preventDefault();
  event.stopPropagation();
  const menu = document.getElementById('taskContextMenu');
  if (!menu || !KANO_CATEGORIES[catId]) return;
  const hasClip = Boolean(taskClipboard && taskClipboard.snapshots && taskClipboard.snapshots.length);

  menu.innerHTML = `
    <div class="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">${KANO_CATEGORIES[catId].name}</div>
    <button type="button" class="kano-ctx-item" ${hasClip ? '' : 'disabled'} onclick="pasteTasksFromClipboard('${catId}')">
      <span class="flex items-center gap-2"><i data-lucide="clipboard-paste" class="w-3.5 h-3.5 text-blue-600"></i><span>Dán công việc vào đây</span></span>
    </button>
    <button type="button" class="kano-ctx-item" onclick="closeTaskContextMenu(); openInlineForm('${catId}')">
      <span class="flex items-center gap-2"><i data-lucide="plus" class="w-3.5 h-3.5 text-emerald-600"></i><span>Thêm công việc mới</span></span>
    </button>
  `;
  if (typeof lucide !== 'undefined') lucide.createIcons();
  positionContextMenu(menu, event.clientX, event.clientY);
}
window.openKanbanColContextMenu = openKanbanColContextMenu;

document.addEventListener('click', (e) => {
  const menu = document.getElementById('taskContextMenu');
  if (menu && !menu.classList.contains('hidden') && !menu.contains(e.target)) {
    closeTaskContextMenu();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeTaskContextMenu();
});
window.addEventListener('scroll', closeTaskContextMenu, { capture: true, passive: true });

function tickActiveTaskTimers() {
  if (typeof tasks === 'undefined' || !Array.isArray(tasks)) return;

  const activeTimers = new Map();
  // 1. Check all running tasks for 80% (near limit) & 100% (overtime) alerts — works even on other tabs!
  tasks.forEach((task) => {
    if (!task || !task.inProgress || task.completed) return;
    const elapsed = getTaskElapsedSec(task);
    const info = getTaskTimerThresholdState(task, elapsed);
    activeTimers.set(String(task.id), { elapsed, info });
    if (!taskTimerAlertSent[task.id]) {
      taskTimerAlertSent[task.id] = { near: false, over: false };
    }
    const flags = taskTimerAlertSent[task.id];

    if (info.state === 'over' && !flags.over) {
      flags.over = true;
      flags.near = true;
      const msg = `"${task.title}" đã vượt thời gian dự kiến (${task.hours}h)! Hãy chốt hoàn thành hoặc điều chỉnh thêm giờ.`;
      if (typeof dispatchSmartReminder === 'function') {
        dispatchSmartReminder('🔥 Vượt quá thời gian dự kiến', msg, 'dashboard');
      } else if (typeof showToast === 'function') {
        showToast(`🔥 ${msg}`);
      }
    } else if (info.state === 'near' && !flags.near) {
      flags.near = true;
      const msg = `"${task.title}" đã dùng ${info.pct}% quỹ giờ (${task.hours}h) — còn khoảng ${formatTaskElapsed(info.remainSec)}.`;
      if (typeof dispatchSmartReminder === 'function') {
        dispatchSmartReminder('⏰ Sắp hết thời gian dự kiến', msg, 'dashboard');
      } else if (typeof showToast === 'function') {
        showToast(`⏰ ${msg}`);
      }
    }
  });

  // 2. Update visible timer badges & switch badge color/label live
  if (!activeTimers.size || document.hidden || currentActiveTab !== 'dashboard') return;
  const nodes = document.querySelectorAll('#tab-dashboard [data-task-timer]');
  nodes.forEach((el) => {
    const timer = activeTimers.get(el.dataset.taskTimer);
    if (!timer) return;
    const { elapsed, info } = timer;
    const hrs = el.dataset.taskHours || '';
    const text = hrs ? `${formatCompactElapsed(elapsed)}/${hrs}h` : formatCompactElapsed(elapsed);
    if (el.textContent !== text) el.textContent = text;

    const badge = el.closest('[data-task-timer-badge]');
    if (badge && badge.dataset.timerState !== info.state) {
      badge.dataset.timerState = info.state;
      badge.classList.remove('bg-blue-600', 'hover:bg-blue-700', 'border-blue-600', 'bg-amber-500', 'hover:bg-amber-600', 'border-amber-500', 'bg-rose-600', 'hover:bg-rose-700', 'border-rose-600');
      if (info.state === 'over') {
        badge.classList.add('bg-rose-600', 'hover:bg-rose-700', 'border-rose-600');
      } else if (info.state === 'near') {
        badge.classList.add('bg-amber-500', 'hover:bg-amber-600', 'border-amber-500');
      } else {
        badge.classList.add('bg-blue-600', 'hover:bg-blue-700', 'border-blue-600');
      }
    }
  });
}

function renderInProgressBadge(t) {
  const elapsed = getTaskElapsedSec(t);
  const info = getTaskTimerThresholdState(t, elapsed);
  if (t.inProgress && !t.completed) {
    const bgCls = info.state === 'over' ? 'bg-rose-600' : info.state === 'near' ? 'bg-amber-500' : 'bg-blue-600';
    const statusLbl = info.state === 'over' ? 'Quá giờ' : info.state === 'near' ? 'Sắp hết giờ' : 'Đang thực hiện';
    const timeText =
      info.state === 'over'
        ? `${formatTaskElapsed(elapsed)} (+${formatTaskElapsed(info.overSec)})`
        : formatTaskElapsed(elapsed);
    return `
      <button type="button" data-task-timer-badge="${t.id}" data-timer-state="${info.state}"
        onclick="event.stopPropagation(); toggleTaskInProgress('${t.id}')" onmousedown="event.stopPropagation()"
        title="${statusLbl} (${info.pct}% so với dự kiến ${t.hours || 0}h) — Bấm để tạm dừng đếm giờ"
        class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-extrabold ${bgCls} text-white shadow-xs transition hover:opacity-90">
        <span class="relative flex h-2 w-2">
          <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
          <span class="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
        </span>
        <span data-task-timer-label>${statusLbl}</span>
        <span class="opacity-60">·</span>
        <span data-task-timer="${t.id}" class="font-mono tabular-nums">${timeText}</span>
      </button>
    `;
  }
  if (elapsed > 0) {
    const isOver = info.state === 'over';
    return `
      <span title="${isOver ? `Đã vượt thời gian dự kiến ${t.hours}h` : 'Thời gian đã thực hiện'}"
        class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
          isOver
            ? 'bg-rose-50 text-rose-700 border border-rose-200'
            : 'bg-indigo-50 text-indigo-700 border border-indigo-200/70'
        } font-mono tabular-nums">
        ${isOver ? '🔥' : '⏱'} ${formatTaskElapsed(elapsed)}${isOver ? ` (+${formatTaskElapsed(info.overSec)})` : ''}
      </span>
    `;
  }
  return '';
}

function renderTaskContentBlock(t, spacingCls = 'mt-1', strikeCls = '') {
  const raw = String(t?.content || '');
  if (!raw) return '';

  const urlRegex = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;
  let html = '';
  let lastIdx = 0;
  let firstHref = '';

  raw.replace(urlRegex, (match, _g1, offset) => {
    if (offset > lastIdx) {
      html += escapeHtml(raw.slice(lastIdx, offset));
    }
    let urlPart = match;
    let trailing = '';
    const trailMatch = urlPart.match(/[.,!?;:)\]]+$/);
    if (trailMatch) {
      trailing = trailMatch[0];
      urlPart = urlPart.slice(0, -trailing.length);
    }
    const href = /^https?:\/\//i.test(urlPart) ? urlPart : `https://${urlPart}`;
    if (!firstHref) firstHref = href;
    html += `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" onmousedown="event.stopPropagation()" class="text-blue-600 hover:text-blue-700 underline break-all">${escapeHtml(urlPart)}</a>${escapeHtml(trailing)}`;
    lastIdx = offset + match.length;
    return match;
  });

  if (lastIdx < raw.length) {
    html += escapeHtml(raw.slice(lastIdx));
  }

  if (!firstHref) {
    return `<p title="${escapeHtml(raw)}" class="task-content-text ${spacingCls} text-xs text-slate-500 leading-snug whitespace-pre-line break-words ${strikeCls}">${html}</p>`;
  }

  return `
    <div class="${spacingCls} flex items-end gap-1 max-w-full">
      <p title="${escapeHtml(raw)}" class="task-content-text min-w-0 text-xs text-slate-500 leading-snug whitespace-pre-line break-words ${strikeCls}">${html}</p>
      <a href="${escapeHtml(firstHref)}" target="_blank" rel="noopener noreferrer"
        onclick="event.stopPropagation()" onmousedown="event.stopPropagation()"
        title="Mở liên kết: ${escapeHtml(firstHref)}" aria-label="Mở liên kết"
        class="inline-flex items-center justify-center text-blue-600 hover:text-blue-700 shrink-0 pb-[1px] transition">
        <i data-lucide="globe" class="w-3.5 h-3.5"></i>
      </a>
    </div>
  `;
}

function handleConsequenceKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  const el = event.currentTarget || event.target;
  if (!el) return;

  const val = el.value || '';
  const start = el.selectionStart ?? val.length;
  const end = el.selectionEnd ?? start;
  const before = val.slice(0, start);
  const after = val.slice(end);

  const lineStart = before.lastIndexOf('\n') + 1;
  const currentLine = before.slice(lineStart);
  const numMatch = currentLine.match(/^(\s*)(\d+)\.\s*(.*)$/);

  let newBefore = before;
  let insertion = '\n';

  if (numMatch) {
    const indent = numMatch[1] || '';
    const curNum = parseInt(numMatch[2], 10);
    const bodyText = (numMatch[3] || '').trim();
    if (!bodyText) {
      // Pressing Enter on an empty numbered line inserts a plain newline
      insertion = '\n';
    } else {
      insertion = `\n${indent}${curNum + 1}. `;
    }
  } else if (currentLine.trim()) {
    // Auto-number the first/plain line as 1. and start line 2.
    const prevLines = before.slice(0, lineStart);
    const prevNumMatch = prevLines.match(/(?:^|\n)\s*(\d+)\.\s*[^\n]*\n$/);
    const curNum = prevNumMatch ? parseInt(prevNumMatch[1], 10) + 1 : 1;
    newBefore = `${prevLines}${curNum}. ${currentLine.trimStart()}`;
    insertion = `\n${curNum + 1}. `;
  } else if (!val.trim()) {
    insertion = '1. ';
  }

  el.value = `${newBefore}${insertion}${after}`;
  const cursorPos = newBefore.length + insertion.length;
  el.selectionStart = cursorPos;
  el.selectionEnd = cursorPos;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
window.handleConsequenceKeydown = handleConsequenceKeydown;

function formatTaskSaveToast(actionLabel, task) {
  return `${actionLabel}: "${task.title}"`;
}

function renderCompactTaskRow(t) {
  const cat = KANO_CATEGORIES[t.category] || KANO_CATEGORIES.perf;
  const dl = getDeadlineMeta(t.deadline, t.completed);
  const isActive = Boolean(t.inProgress && !t.completed);
  const showDupPlus = isExactDuplicateCopyWithDeadline(t);
  return `
    <div class="task-swipe-shell relative rounded-xl overflow-hidden">
      <div class="task-swipe-backdrop absolute inset-0 flex items-center justify-between px-4 pointer-events-none opacity-0" aria-hidden="true">
        <span class="swipe-label-complete inline-flex items-center gap-1"><i data-lucide="check-circle-2" class="w-4 h-4"></i>${t.completed ? 'Mở lại' : 'Hoàn thành'}</span>
        <span class="swipe-label-delete inline-flex items-center gap-1">Xóa<i data-lucide="trash-2" class="w-4 h-4"></i></span>
      </div>
      <div data-task-id="${t.id}" oncontextmenu="openTaskContextMenu(event, '${t.id}')"
        class="task-card hover-card group relative z-10 bg-white rounded-xl border ${isActive ? 'task-card-active' : 'border-slate-200/80 hover:border-blue-300'} p-3 flex items-center justify-between gap-3 transition ${t.completed ? 'opacity-65' : ''}">
        <div class="flex items-start gap-2.5 min-w-0 flex-1">
          <label class="task-check-wrap shrink-0" title="Đánh dấu hoàn thành">
            <input type="checkbox" ${t.completed ? 'checked' : ''} onchange="toggleTaskComplete('${t.id}')"
              class="w-5 h-5 rounded text-blue-600 focus:ring-blue-500 cursor-pointer" />
          </label>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1 min-w-0">
              <p data-scroll-name title="${escapeHtml(t.title)}" class="truncate flex-1 min-w-0 text-sm font-semibold text-slate-800 leading-snug ${t.completed ? 'line-through text-slate-400' : ''}">
                ${escapeHtml(t.title)}
              </p>
              <span class="task-hover-only flex items-center gap-0.5 shrink-0">
                <button type="button" onclick="event.stopPropagation(); openEditTaskModal('${t.id}')" onmousedown="event.stopPropagation()"
                  title="Chỉnh sửa" aria-label="Chỉnh sửa"
                  class="task-flat-btn p-1 rounded-md text-slate-400 hover:text-blue-600">
                  <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                </button>
              </span>
            </div>
            ${renderTaskContentBlock(t, 'mt-0.5')}
            <div class="flex flex-wrap items-center gap-1.5 mt-1.5">
              <span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${cat.badgeBg}">${cat.name}</span>
              ${renderTaskHoursTimerButton(t)}
              ${renderTaskScoreBadge(t)}
              ${dl ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] border ${dl.cls}">${dl.label}</span>` : ''}
            </div>
            ${renderMustConsequenceBlock(t)}
            ${renderTaskPlanBlock(t)}
          </div>
        </div>
        ${
          showDupPlus
            ? `<button type="button" onclick="event.stopPropagation(); bumpTaskDeadlineOneDay('${t.id}')" onmousedown="event.stopPropagation()"
                title="Tăng hạn chót thêm 1 ngày" aria-label="Tăng hạn chót thêm 1 ngày"
                style="position:absolute; right:0.5rem; bottom:0.5rem; z-index:2;"
                class="w-6 h-6 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-xs inline-flex items-center justify-center transition">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              </button>`
            : ''
        }
      </div>
    </div>
  `;
}

function renderTodayView() {
  const wrap = document.getElementById('todayViewWrap');
  if (!wrap) return;
  const todayStr = getOffsetDateStr(0);
  const searchQuery = document.getElementById('searchTaskInput') ? document.getElementById('searchTaskInput').value.trim().toLowerCase() : '';
  const hideCompleted = document.getElementById('hideCompletedToggle').checked;

  const filtered = tasks.filter(
    (t) => (!hideCompleted || !t.completed) && (!searchQuery || t.title.toLowerCase().includes(searchQuery))
  );

  const urgentToday = filtered
    .filter((t) => !t.completed && t.deadline && t.deadline <= todayStr)
    .sort((a, b) => compareTasksSmart(a, b, true));
  const dueStudies = studyLogs
    .filter((l) => !l.mastered && l.nextReviewDate <= todayStr)
    .sort((a, b) => a.nextReviewDate.localeCompare(b.nextReviewDate) || getItemTimestamp(b) - getItemTimestamp(a));
  const todayClasses = typeof getTodayTimetableClasses === 'function' ? getTodayTimetableClasses() : [];
  const suggestedFocus = filtered
    .filter((t) => !t.completed && !urgentToday.includes(t) && (t.category === 'attr' || t.category === 'perf'))
    .sort((a, b) => compareTasksSmart(a, b, true))
    .slice(0, 3);

  const todayClassesHtml =
    todayClasses.length > 0
      ? `<div class="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <i data-lucide="calendar-clock" class="w-4 h-4 text-blue-600"></i>
              Lịch học hôm nay (${todayClasses.length} tiết)
            </h3>
            <button type="button" onclick="switchTab('timetable')" class="text-xs font-bold text-blue-600 hover:underline">Xem cả tuần →</button>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            ${todayClasses
        .map(
          (c) => {
            const info = typeof getPeriodInfoForClass === 'function' ? getPeriodInfoForClass(c) : { periodLabel: '', timeLabel: `${c.start}–${c.end}` };
            return `
                <div class="p-3 rounded-xl bg-blue-50/50 border border-blue-200/70 space-y-1">
                  <div class="flex items-center gap-1.5">
                    <span class="text-xs font-extrabold text-blue-700">${info.periodLabel || info.timeLabel}</span>
                    ${info.periodLabel && info.timeLabel ? `<span class="text-[10px] font-medium text-slate-400">${info.timeLabel}</span>` : ''}
                  </div>
                  <div class="text-xs sm:text-sm font-bold text-slate-900 truncate">${escapeHtml(c.subject)}</div>
                  ${c.room ? `<div class="text-[11px] text-slate-500">${escapeHtml(c.room)}${c.note ? ` · ${escapeHtml(c.note)}` : ''}</div>` : c.note ? `<div class="text-[11px] text-slate-400">${escapeHtml(c.note)}</div>` : ''}
                </div>
              `;
          }
        )
        .join('')}
          </div>
        </div>`
      : '';

  wrap.innerHTML = `
    ${todayClassesHtml}
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
            <i data-lucide="sun" class="w-4 h-4 text-orange-500"></i>
            Ưu tiên xử lý hôm nay (${urgentToday.length})
          </h3>
          <span class="text-xs font-semibold text-slate-500">${formatShortDate(todayStr)}</span>
        </div>
        ${urgentToday.length > 0
      ? `<div class="space-y-2.5">${urgentToday.map(renderCompactTaskRow).join('')}</div>`
      : `<div class="py-6 px-4 text-center rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-800 font-medium">
                Tuyệt vời! Bạn không có việc nào trễ hạn hay đến hạn hôm nay. Hãy đầu tư vào mục <strong>Tích lũy / Đột phá</strong> bên dưới!
              </div>`
    }

        <div class="pt-3 border-t border-slate-100 space-y-2.5">
          <h4 class="text-xs sm:text-sm font-bold text-slate-700 flex items-center gap-1.5">
            <i data-lucide="rocket" class="w-4 h-4 text-emerald-600"></i>
            Gợi ý bứt phá (${KANO_CATEGORIES.perf.name} &amp; ${KANO_CATEGORIES.attr.name})
          </h4>
          ${suggestedFocus.length > 0
      ? `<div class="space-y-2">${suggestedFocus.map(renderCompactTaskRow).join('')}</div>`
      : `<p class="text-xs text-slate-400">Chưa có đầu việc ${KANO_CATEGORIES.perf.name}/${KANO_CATEGORIES.attr.name} đang mở.</p>`
    }
        </div>
      </div>

      <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
            <i data-lucide="brain" class="w-4 h-4 text-indigo-600"></i>
            Ôn tập tự học hôm nay (${dueStudies.length})
          </h3>
          <button type="button" onclick="switchTab('study')" class="text-xs font-bold text-blue-600 hover:underline">Mở tab Tự học →</button>
        </div>
        ${dueStudies.length > 0
      ? `<div class="space-y-2.5">${dueStudies
        .map(
          (log) => `
                  <div class="p-3 rounded-xl bg-amber-50/50 border border-amber-200 space-y-2">
                    <div class="flex items-start justify-between gap-2">
                      <div class="min-w-0">
                        <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-100 text-indigo-800">${escapeHtml(log.method)}</span>
                        <h4 class="text-xs sm:text-sm font-bold text-slate-900 mt-1">${escapeHtml(log.topic)}</h4>
                      </div>
                    </div>
                    <div class="flex items-center justify-end gap-1.5">
                      <button type="button" onclick="advanceStudyStage('${log.id}'); renderTodayView();"
                        class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold">Đã ôn xong ✓</button>
                    </div>
                  </div>
                `
        )
        .join('')}</div>`
      : `<div class="py-8 px-4 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">
                Không có chủ đề tự học nào đến hạn ôn hôm nay.
              </div>`
    }
      </div>
    </div>
  `;
  lucide.createIcons();
}

function renderAgendaView() {
  const wrap = document.getElementById('agendaViewWrap');
  if (!wrap) return;
  const todayStr = getOffsetDateStr(0);
  const tomorrowStr = getOffsetDateStr(1);
  const weekEndStr = getOffsetDateStr(7);
  const searchQuery = document.getElementById('searchTaskInput') ? document.getElementById('searchTaskInput').value.trim().toLowerCase() : '';
  const hideCompleted = document.getElementById('hideCompletedToggle').checked;

  const filtered = tasks.filter(
    (t) => (!hideCompleted || !t.completed) && (!searchQuery || t.title.toLowerCase().includes(searchQuery))
  );

  const groups = [
    { id: 'overdue', title: 'Trễ hạn cần xử lý ngay', badge: 'bg-rose-100 text-rose-800', items: [] },
    { id: 'today', title: `Hôm nay (${formatShortDate(todayStr)})`, badge: 'bg-orange-100 text-orange-800', items: [] },
    { id: 'tomorrow', title: `Ngày mai (${formatShortDate(tomorrowStr)})`, badge: 'bg-amber-100 text-amber-800', items: [] },
    { id: 'week', title: 'Trong 7 ngày tới', badge: 'bg-blue-100 text-blue-800', items: [] },
    { id: 'later', title: 'Xa hơn / Chưa đặt hạn', badge: 'bg-slate-200 text-slate-700', items: [] },
  ];

  filtered.forEach((t) => {
    if (!t.deadline) {
      groups[4].items.push(t);
    } else if (t.deadline < todayStr && !t.completed) {
      groups[0].items.push(t);
    } else if (t.deadline === todayStr) {
      groups[1].items.push(t);
    } else if (t.deadline === tomorrowStr) {
      groups[2].items.push(t);
    } else if (t.deadline <= weekEndStr) {
      groups[3].items.push(t);
    } else {
      groups[4].items.push(t);
    }
  });

  groups.forEach((g) => {
    g.items.sort((a, b) => compareTasksSmart(a, b, true));
  });

  const nonEmpty = groups.filter((g) => g.items.length > 0);
  if (nonEmpty.length === 0) {
    wrap.innerHTML = `<div class="bg-white rounded-2xl border border-dashed border-slate-300 py-10 text-center text-xs text-slate-400">Không tìm thấy công việc phù hợp.</div>`;
    return;
  }

  wrap.innerHTML = nonEmpty
    .map(
      (g) => `
      <div class="bg-slate-100/75 rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 space-y-2.5">
        <div class="flex items-center justify-between gap-2 px-1">
          <span class="px-2.5 py-1 rounded-full text-xs font-extrabold ${g.badge}">${g.title}</span>
          <span class="text-xs font-bold text-slate-500">${g.items.length} việc</span>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          ${g.items.map(renderCompactTaskRow).join('')}
        </div>
      </div>
    `
    )
    .join('');
  lucide.createIcons();
}

function jumpToKanbanCategory(catId) {
  if (!KANO_CATEGORIES[catId]) return;
  if (typeof triggerHaptic === 'function') triggerHaptic(10);

  if (currentActiveTab !== 'dashboard') {
    switchTab('dashboard');
  }
  if (currentDashboardView !== 'kanban') {
    setDashboardView('kanban');
  }
  if (window.innerWidth < 1024 && mobileKanbanFilter !== 'all' && mobileKanbanFilter !== catId) {
    mobileKanbanFilter = catId;
    renderMobileKanbanPills();
    renderKanbanBoard();
  }

  requestAnimationFrame(() => {
    const col = document.querySelector(`#kanbanBoard .kanban-col[data-category="${catId}"]`);
    if (!col) return;
    col.scrollIntoView({ behavior: 'smooth', block: 'center' });
    col.style.setProperty('--kanban-glow', KANO_CATEGORIES[catId].colorHex || '#2563eb');
    col.classList.remove('kanban-highlight-pulse');
    void col.offsetWidth;
    col.classList.add('kanban-highlight-pulse');
    clearTimeout(col._glowTimer);
    col._glowTimer = setTimeout(() => {
      col.classList.remove('kanban-highlight-pulse');
    }, 2050);
  });
}

let kanbanMultiSelectMode = false;
const selectedKanbanTaskIds = new Set();

function syncKanbanMultiSelectUI() {
  const btn = document.getElementById('kanbanMultiSelectBtn');
  const bar = document.getElementById('kanbanBatchBar');
  const countBadge = document.getElementById('kanbanBatchCountBadge');
  // Remove stale IDs that no longer exist
  const validIds = new Set(tasks.map((t) => t.id));
  for (const id of [...selectedKanbanTaskIds]) {
    if (!validIds.has(id)) selectedKanbanTaskIds.delete(id);
  }
  if (btn) {
    btn.setAttribute('aria-pressed', kanbanMultiSelectMode ? 'true' : 'false');
    btn.className = kanbanMultiSelectMode
      ? 'inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 border border-blue-600 text-white text-xs font-bold shrink-0 transition'
      : 'inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200/80 text-slate-700 text-xs font-bold shrink-0 transition';
  }
  if (bar) {
    bar.classList.toggle('hidden', !kanbanMultiSelectMode);
  }
  if (countBadge) {
    countBadge.textContent = `Đã chọn ${selectedKanbanTaskIds.size} việc`;
  }
}

function toggleKanbanMultiSelectMode(forceVal) {
  kanbanMultiSelectMode = typeof forceVal === 'boolean' ? forceVal : !kanbanMultiSelectMode;
  if (!kanbanMultiSelectMode) selectedKanbanTaskIds.clear();
  syncKanbanMultiSelectUI();
  renderKanbanBoard();
}
window.toggleKanbanMultiSelectMode = toggleKanbanMultiSelectMode;

function toggleKanbanTaskSelection(taskId) {
  if (!taskId) return;
  if (selectedKanbanTaskIds.has(taskId)) selectedKanbanTaskIds.delete(taskId);
  else selectedKanbanTaskIds.add(taskId);
  syncKanbanMultiSelectUI();
  const card = document.querySelector(`#kanbanBoard .task-card[data-task-id="${taskId}"]`);
  if (card) {
    const isSel = selectedKanbanTaskIds.has(taskId);
    card.classList.toggle('is-multi-selected', isSel);
    const selBtn = card.querySelector('[data-multi-select-btn]');
    if (selBtn) {
      selBtn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      selBtn.innerHTML = `<i data-lucide="${isSel ? 'check-square' : 'square'}" class="w-4 h-4"></i>`;
      selBtn.className = `p-1 rounded-md shrink-0 transition ${isSel ? 'text-blue-600' : 'text-slate-400 hover:text-blue-600'}`;
      lucide.createIcons();
    }
  } else {
    renderKanbanBoard();
  }
}
window.toggleKanbanTaskSelection = toggleKanbanTaskSelection;

function selectAllVisibleKanbanTasks() {
  const cards = document.querySelectorAll('#kanbanBoard .task-card[data-task-id]');
  cards.forEach((c) => {
    if (c.dataset.taskId) selectedKanbanTaskIds.add(c.dataset.taskId);
  });
  syncKanbanMultiSelectUI();
  renderKanbanBoard();
}
window.selectAllVisibleKanbanTasks = selectAllVisibleKanbanTasks;

function clearKanbanTaskSelection() {
  selectedKanbanTaskIds.clear();
  syncKanbanMultiSelectUI();
  renderKanbanBoard();
}
window.clearKanbanTaskSelection = clearKanbanTaskSelection;

function scrollToKanbanTaskCard(primaryTaskId, catId, highlightIds = []) {
  if (!primaryTaskId || !catId) return;
  const flashIds = highlightIds.length ? highlightIds : [primaryTaskId];

  const attemptScroll = (allowExpand) => {
    const col = document.querySelector(`#kanbanBoard .kanban-col[data-category="${catId}"]`);
    if (!col) return;
    const list = getKanbanColList(col);
    const card = col.querySelector(`.task-card[data-task-id="${primaryTaskId}"]`);
    if (!card) return;

    if (list) {
      const cardTop = card.offsetTop;
      const cardBottom = cardTop + card.offsetHeight;
      const viewTop = list.scrollTop;
      const viewBottom = viewTop + list.clientHeight;
      const isHiddenInList = cardBottom > viewBottom - 4 || cardTop < viewTop + 4;

      if (isHiddenInList) {
        if (allowExpand && !expandedKanbanCols.has(catId) && list.scrollHeight > 298) {
          expandedKanbanCols.add(catId);
          renderKanbanBoard();
          requestAnimationFrame(() => requestAnimationFrame(() => attemptScroll(false)));
          return;
        }
        const targetTop = Math.max(0, cardTop - Math.max(12, (list.clientHeight - card.offsetHeight) / 2));
        list.scrollTo({ top: targetTop, behavior: 'smooth' });
      }
    }

    const rect = card.getBoundingClientRect();
    const headerH = 88;
    if (rect.top < headerH || rect.bottom > window.innerHeight - 24) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    flashIds.forEach((id) => {
      const el = col.querySelector(`.task-card[data-task-id="${id}"]`);
      if (!el) return;
      el.classList.remove('is-moved-flash');
      void el.offsetWidth;
      el.classList.add('is-moved-flash');
      setTimeout(() => el.classList.remove('is-moved-flash'), 1900);
    });
  };

  requestAnimationFrame(() => requestAnimationFrame(() => attemptScroll(true)));
}

function moveTasksToCategoryWithPriority(taskIds, newCat) {
  const idSet = new Set(Array.isArray(taskIds) ? taskIds : [taskIds]);
  if (!idSet.size || !KANO_CATEGORIES[newCat]) return false;

  const movedTasks = [];
  const now = Date.now();
  tasks.forEach((t) => {
    if (idSet.has(t.id) && t.category !== newCat) {
      t.category = newCat;
      t.updatedAt = now;
      delete t.sortOrder;
      movedTasks.push(t);
    }
  });
  if (!movedTasks.length) return false;

  // Always sort the destination column strictly by priority regardless of where the user dropped
  const targetTasks = tasks
    .filter((t) => t.category === newCat)
    .sort((a, b) => compareTasksSmart(a, b, true));
  targetTasks.forEach((t, idx) => {
    t.sortOrder = (idx + 1) * 10;
  });

  saveTasks();
  if (typeof recordTimeTrendEvent === 'function') {
    const isGood = ['must', 'perf', 'attr'].includes(newCat);
    const label = movedTasks.length === 1
      ? `Chuyển "${movedTasks[0].title}" → ${KANO_CATEGORIES[newCat].name}`
      : `Chuyển ${movedTasks.length} việc → ${KANO_CATEGORIES[newCat].name}`;
    recordTimeTrendEvent(label, isGood ? 5 : -8, isGood ? 'positive' : 'negative', `${movedTasks.length} công việc`, newCat);
  }

  // On small screens, make sure the target column is visible if filtered
  if (window.innerWidth < 1024 && mobileKanbanFilter !== 'all' && mobileKanbanFilter !== newCat) {
    mobileKanbanFilter = newCat;
  }

  renderDashboard();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);

  const primaryId = targetTasks.find((t) => idSet.has(t.id))?.id || movedTasks[0].id;
  scrollToKanbanTaskCard(primaryId, newCat, movedTasks.map((t) => t.id));
  showToast(
    movedTasks.length === 1
      ? `Đã chuyển "${movedTasks[0].title}" sang nhóm ${KANO_CATEGORIES[newCat].name}`
      : `Đã chuyển ${movedTasks.length} công việc sang nhóm ${KANO_CATEGORIES[newCat].name}`
  );
  return true;
}

function batchMoveSelectedTasks() {
  if (selectedKanbanTaskIds.size === 0) {
    showToast('Hãy chọn ít nhất 1 công việc trước!');
    return;
  }
  const targetCat = document.getElementById('kanbanBatchTargetCat')?.value || 'perf';
  const ids = Array.from(selectedKanbanTaskIds);
  const moved = moveTasksToCategoryWithPriority(ids, targetCat);
  if (!moved) {
    showToast(`Các công việc đã chọn đang ở sẵn nhóm ${KANO_CATEGORIES[targetCat].name}`);
    return;
  }
  selectedKanbanTaskIds.clear();
  syncKanbanMultiSelectUI();
  renderKanbanBoard();
}
window.batchMoveSelectedTasks = batchMoveSelectedTasks;

function batchCompleteSelectedTasks() {
  if (selectedKanbanTaskIds.size === 0) {
    showToast('Hãy chọn ít nhất 1 công việc trước!');
    return;
  }
  let changed = 0;
  tasks.forEach((t) => {
    if (selectedKanbanTaskIds.has(t.id) && !t.completed) {
      t.completed = true;
      if (t.inProgress) {
        t.elapsedSec = getTaskElapsedSec(t);
        t.startedAt = null;
        t.inProgress = false;
      }
      t.updatedAt = Date.now();
      changed++;
    }
  });
  if (changed > 0) {
    saveTasks();
    if (typeof recordTimeTrendEvent === 'function') {
      recordTimeTrendEvent(`Hoàn thành hàng loạt ${changed} công việc`, Math.min(30, changed * 10), 'positive', 'Thao tác chọn nhiều', 'perf');
    }
    selectedKanbanTaskIds.clear();
    syncKanbanMultiSelectUI();
    renderDashboard();
    showToast(`Đã đánh dấu hoàn thành ${changed} công việc`);
  } else {
    showToast('Các công việc đã chọn đều đã hoàn thành.');
  }
}
window.batchCompleteSelectedTasks = batchCompleteSelectedTasks;

function batchDeleteSelectedTasks() {
  if (selectedKanbanTaskIds.size === 0) {
    showToast('Hãy chọn ít nhất 1 công việc trước!');
    return;
  }
  const ids = new Set(selectedKanbanTaskIds);
  const count = ids.size;
  openConfirmModal(
    `Xóa ${count} công việc đã chọn?`,
    `Bạn có chắc muốn xóa ${count} công việc đang chọn khỏi bảng Kanban không?`,
    () => {
      ids.forEach((id) => {
        if (typeof recordSyncDeletion === 'function') recordSyncDeletion(id);
      });
      tasks = tasks.filter((t) => !ids.has(t.id));
      saveTasks();
      selectedKanbanTaskIds.clear();
      syncKanbanMultiSelectUI();
      renderDashboard();
      showToast(`Đã xóa ${count} công việc`);
    }
  );
}
window.batchDeleteSelectedTasks = batchDeleteSelectedTasks;

function renderKanbanBoard() {
  // Never rebuild the board mid-drag (would destroy the live drop preview)
  if (kanbanDragState) return;
  syncKanbanMultiSelectUI();
  renderMobileKanbanFilterBar();

  const board = document.getElementById('kanbanBoard');
  const hideCompleted = document.getElementById('hideCompletedToggle').checked;
  const searchQuery = document.getElementById('searchTaskInput') ? document.getElementById('searchTaskInput').value.trim().toLowerCase() : '';
  const isSmallScreen = window.innerWidth < 1024;
  const scrollByCategory = new Map();
  for (const column of board.children) {
    const list = getKanbanColList(column);
    if (list?.clientHeight) scrollByCategory.set(column.dataset.category, list.scrollTop);
  }
  board.innerHTML = '';

  CATEGORY_ORDER.forEach((catId) => {
    const cat = KANO_CATEGORIES[catId];
    let colTasks = tasks
      .filter(
        (t) =>
          t.category === catId &&
          (!hideCompleted || !t.completed) &&
          (!searchQuery || t.title.toLowerCase().includes(searchQuery))
      )
      .sort(compareKanbanOrder);
    const allCatTasks = tasks.filter((t) => t.category === catId);
    const colHours = Math.round(allCatTasks.reduce((acc, t) => acc + (Number(t.hours) || 0), 0) * 10) / 10;

    const colEl = document.createElement('div');
    colEl.className = `kanban-col bg-slate-100/75 rounded-2xl border border-slate-200/80 p-3 flex flex-col gap-3 transition-colors`;
    colEl.dataset.category = catId;
    if (isSmallScreen && mobileKanbanFilter !== 'all' && mobileKanbanFilter !== catId) {
      colEl.classList.add('kanban-filtered-col');
    }

    colEl.addEventListener('dragover', (e) => handleKanbanColDragOver(e, colEl));
    colEl.addEventListener('dragleave', (e) => {
      if (!colEl.contains(e.relatedTarget)) colEl.classList.remove('drag-over');
    });
    colEl.addEventListener('drop', (e) => handleKanbanColDrop(e, colEl, catId));
    colEl.addEventListener('contextmenu', (e) => openKanbanColContextMenu(e, catId));

    const headerHtml = `
      <div class="flex items-center justify-between gap-2 px-1">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color:${cat.colorHex}"></span>
          <h3 class="text-sm font-extrabold text-slate-900 truncate">${cat.name}</h3>
          <span class="px-2 py-0.5 rounded-full text-[11px] font-bold ${cat.badgeBg}">${allCatTasks.length}</span>
        </div>
        <span class="text-xs font-bold text-slate-500 shrink-0">${colHours}h</span>
      </div>
    `;

    let cardsHtml = '';
    if (colTasks.length === 0) {
      cardsHtml = `
        <div class="kanban-empty-state py-6 px-3 text-center rounded-xl border border-dashed border-slate-300/80 text-xs text-slate-400">
          Chưa có công việc nào
        </div>
      `;
    } else {
      cardsHtml = colTasks
        .map((t) => {
          const dl = getDeadlineMeta(t.deadline, t.completed);
          const showStudyBtn = ['must', 'perf', 'attr'].includes(t.category);
          const moveOptions = CATEGORY_ORDER.map(
            (cid) => `<option value="${cid}" ${cid === t.category ? 'selected' : ''}>${KANO_CATEGORIES[cid].name}</option>`
          ).join('');

          const isActive = Boolean(t.inProgress && !t.completed);
          const isSelected = kanbanMultiSelectMode && selectedKanbanTaskIds.has(t.id);
          const showDupPlus = isExactDuplicateCopyWithDeadline(t);
          const imgsHtml = Array.isArray(t.images) && t.images.length > 0
            ? `<div class="mt-1.5 flex flex-nowrap items-center gap-1.5 overflow-x-auto max-w-full pb-0.5" onmousedown="event.stopPropagation()" onwheel="handleHorizontalImageStripWheel(event, this)">
                ${t.images.map((src, idx) => `
                  <button type="button" onclick="event.stopPropagation(); openTaskImageLightboxFromTask('${t.id}', ${idx})" title="Xem Ảnh ${idx + 1}"
                    style="width:56px; height:56px; border-radius:12px; flex:0 0 auto;"
                    class="block overflow-hidden border border-slate-200/80 bg-slate-100 hover:opacity-90 transition cursor-zoom-in">
                    <img src="${src}" alt="Ảnh ${idx + 1}" class="w-full h-full object-cover" />
                  </button>`).join('')}
              </div>`
            : '';
          return `
            <div class="task-swipe-shell relative rounded-xl overflow-hidden">
              <div class="task-swipe-backdrop absolute inset-0 flex items-center justify-between px-4 pointer-events-none opacity-0" aria-hidden="true">
                <span class="swipe-label-complete inline-flex items-center gap-1"><i data-lucide="check-circle-2" class="w-4 h-4"></i>${t.completed ? 'Mở lại' : 'Hoàn thành'}</span>
                <span class="swipe-label-delete inline-flex items-center gap-1">Xóa<i data-lucide="trash-2" class="w-4 h-4"></i></span>
              </div>
              <div data-task-id="${t.id}" oncontextmenu="openTaskContextMenu(event, '${t.id}')"
                class="task-card hover-card group relative z-10 bg-white rounded-xl border ${isSelected ? 'is-multi-selected' : isActive ? 'task-card-active' : 'border-slate-200/80 hover:border-blue-300'} p-3 shadow-xs hover:shadow transition ${t.completed ? 'opacity-65' : ''}">
                <div class="flex items-start gap-2.5">
                  ${
                    kanbanMultiSelectMode
                      ? `<button type="button" data-multi-select-btn onclick="event.stopPropagation(); toggleKanbanTaskSelection('${t.id}')" onmousedown="event.stopPropagation()"
                          aria-pressed="${isSelected ? 'true' : 'false'}" title="Chọn công việc này"
                          class="p-1 rounded-md shrink-0 transition ${isSelected ? 'text-blue-600' : 'text-slate-400 hover:text-blue-600'}">
                          <i data-lucide="${isSelected ? 'check-square' : 'square'}" class="w-4 h-4"></i>
                        </button>`
                      : `<label class="task-check-wrap shrink-0" title="Đánh dấu hoàn thành" onmousedown="event.stopPropagation()">
                          <input type="checkbox" ${t.completed ? 'checked' : ''} onchange="toggleTaskComplete('${t.id}')"
                            class="w-5 h-5 rounded text-blue-600 focus:ring-blue-500 cursor-pointer" />
                        </label>`
                  }
                  <div class="flex-1 min-w-0">
                    <div class="flex items-center gap-1 min-w-0">
                      <p data-scroll-name title="${escapeHtml(t.title)}" class="truncate flex-1 min-w-0 text-sm font-semibold text-slate-800 leading-snug ${t.completed ? 'line-through text-slate-400' : ''}">
                        ${escapeHtml(t.title)}
                      </p>
                      <span class="task-hover-only flex items-center gap-0.5 shrink-0">
                        <button type="button" onclick="event.stopPropagation(); openEditTaskModal('${t.id}')" onmousedown="event.stopPropagation()"
                          title="Chỉnh sửa" aria-label="Chỉnh sửa"
                          class="task-flat-btn p-1 rounded-md text-slate-400 hover:text-blue-600 shrink-0">
                          <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                        </button>
                        ${
                          showStudyBtn
                            ? `<button type="button" onclick="event.stopPropagation(); openStudyLogForTask('${t.id}')" onmousedown="event.stopPropagation()"
                                title="Ghi chép tự học" aria-label="Ghi chép tự học"
                                class="task-flat-btn p-1 rounded-md text-emerald-600 hover:text-emerald-700 shrink-0">
                                <i data-lucide="brain" class="w-3.5 h-3.5"></i>
                              </button>`
                            : ''
                        }
                      </span>
                    </div>
                    ${imgsHtml}
                    ${renderTaskContentBlock(t, 'mt-1', t.completed ? 'line-through opacity-70' : '')}
                    <div class="flex flex-wrap items-center gap-1.5 mt-2">
                      ${renderTaskHoursTimerButton(t)}
                      ${renderTaskScoreBadge(t)}
                      ${dl
                ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] border ${dl.cls}">
                              <i data-lucide="calendar" class="w-3 h-3"></i>
                              ${dl.label}
                            </span>`
                : ''
              }
                    </div>
                    ${renderMustConsequenceBlock(t)}
                    ${renderTaskPlanBlock(t)}
                  </div>
                  <span role="button" tabindex="-1" draggable="true"
                    ondragstart="handleDragStart(event, '${t.id}')"
                    ondragend="handleDragEnd(event)"
                    title="${isSelected && selectedKanbanTaskIds.size > 1 ? `Kéo để di chuyển ${selectedKanbanTaskIds.size} công việc đã chọn` : 'Kéo để di chuyển · Chuột phải để mở menu'}" aria-label="Kéo để di chuyển nhiệm vụ"
                    class="kanban-drag-handle task-flat-btn inline-flex items-center justify-center w-7 h-7 lg:w-5 lg:h-6 -mr-1 rounded-md text-slate-400 hover:text-slate-600 cursor-grab active:cursor-grabbing shrink-0 select-none">
                    <i data-lucide="grip-vertical" class="w-4 h-4 pointer-events-none"></i>
                  </span>
                </div>
                <div style="position:absolute; right:0.5rem; bottom:0.5rem; z-index:2;" class="flex items-center gap-1">
                  ${
                    showDupPlus
                      ? `<button type="button" onclick="event.stopPropagation(); bumpTaskDeadlineOneDay('${t.id}')" onmousedown="event.stopPropagation()"
                          title="Tăng hạn chót thêm 1 ngày" aria-label="Tăng hạn chót thêm 1 ngày"
                          class="w-6 h-6 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-xs inline-flex items-center justify-center transition">
                          <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                        </button>`
                      : ''
                  }
                  <button type="button" onclick="event.stopPropagation(); deleteTask('${t.id}')" onmousedown="event.stopPropagation()"
                    title="Xóa công việc" aria-label="Xóa công việc"
                    class="task-hover-only task-flat-btn w-7 h-7 rounded-md text-slate-400 hover:text-rose-600 inline-flex items-center justify-center shrink-0">
                    <i data-lucide="trash-2" class="w-4 h-4"></i>
                  </button>
                </div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    let footerHtml = '';
    if (openInlineFormCat === catId) {
      footerHtml = `
        <form onsubmit="submitInlineTask(event, '${catId}')" class="bg-white rounded-xl border border-blue-300 p-3 shadow-sm space-y-2.5">
          <input type="text" id="inline-title-${catId}" required placeholder="Nhập tên công việc..."
            onkeydown="if(event.key==='Escape'){closeInlineForm();}"
            class="w-full min-h-[40px] px-2.5 py-2 rounded-lg border border-slate-200 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" />
          <textarea id="inline-content-${catId}" rows="2" placeholder="Nội dung (tuỳ chọn) — VD: Bài 1, bài 2 trang 45..."
            onkeydown="if(event.key==='Escape'){closeInlineForm();}"
            class="w-full min-h-[52px] px-2.5 py-1.5 rounded-lg border border-slate-200 text-base sm:text-xs leading-snug resize-y focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"></textarea>
          <div class="grid grid-cols-2 gap-2">
            <input type="number" id="inline-hours-${catId}" required min="0.5" max="100" step="0.5" value="2" placeholder="Số giờ"
              class="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
            <input type="date" id="inline-deadline-${catId}"
              onchange="updateDeadlinePreview('inline-deadline-${catId}', 'inline-dl-preview-${catId}')"
              class="w-full min-h-[38px] px-2 py-1.5 rounded-lg border border-slate-200 text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
          </div>
          <div class="flex items-center gap-1 flex-nowrap overflow-x-auto no-scrollbar">
            <button type="button" onclick="adjustTaskDeadline('inline-deadline-${catId}', 'inline-dl-preview-${catId}', 'today')"
              class="px-1.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold whitespace-nowrap shrink-0">Hôm nay</button>
            <button type="button" onclick="adjustTaskDeadline('inline-deadline-${catId}', 'inline-dl-preview-${catId}', 'add', 1)"
              class="px-1.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[10px] font-bold whitespace-nowrap shrink-0">+1</button>
            <button type="button" onclick="adjustTaskDeadline('inline-deadline-${catId}', 'inline-dl-preview-${catId}', 'add', 5)"
              class="px-1.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[10px] font-bold whitespace-nowrap shrink-0">+5</button>
            <button type="button" onclick="adjustTaskDeadline('inline-deadline-${catId}', 'inline-dl-preview-${catId}', 'add', 7)"
              class="px-1.5 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10px] font-bold whitespace-nowrap shrink-0">+7</button>
            <button type="button" onclick="adjustTaskDeadline('inline-deadline-${catId}', 'inline-dl-preview-${catId}', 'add', -1)"
              class="px-1.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 text-[10px] font-bold whitespace-nowrap shrink-0">-1</button>
            <button type="button" data-clear-for="inline-deadline-${catId}"
              onclick="adjustTaskDeadline('inline-deadline-${catId}', 'inline-dl-preview-${catId}', 'none')"
              class="hidden px-1.5 py-1 rounded-md bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 text-[10px] font-bold whitespace-nowrap shrink-0">× Bỏ</button>
            <span id="inline-dl-preview-${catId}" class="ml-auto text-[10px] font-bold text-slate-400 whitespace-nowrap shrink-0">Không hạn</span>
          </div>
          ${
            catId === 'must'
              ? `<div id="inline-cons-wrap-must" class="consequence-surface p-2.5 rounded-lg bg-orange-50 border border-orange-200 text-orange-900 space-y-1.5 transition-colors">
                  <div class="flex items-center justify-between gap-1.5">
                    <span id="inline-cons-label-must" class="text-[10px] font-extrabold text-orange-800">⚠ Hậu quả nếu bỏ qua *</span>
                    <span class="px-1.5 py-0.5 rounded border border-orange-200 bg-white text-[10px] font-bold text-orange-800 shrink-0">🟠 Nghiêm trọng</span>
                  </div>
                  <textarea id="inline-cons-must" rows="2" required oninput="syncInlineMustSubmit()" onkeydown="handleConsequenceKeydown(event)"
                    placeholder="Nhập hậu quả cụ thể để mở khóa nút Lưu... (Enter xuống dòng & tự đánh số 1., 2., 3.)"
                    class="w-full min-h-[54px] px-2.5 py-1.5 rounded-lg border border-orange-200 bg-white text-xs leading-snug resize-y focus:outline-none focus:ring-2 focus:ring-orange-400/40"></textarea>
                </div>`
              : ''
          }
          <div class="flex items-center justify-end gap-1.5">
            <button type="button" onclick="closeInlineForm()"
              class="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100">Hủy</button>
            <button type="submit" ${catId === 'must' ? 'id="inline-submit-must" disabled' : ''}
              class="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold">Lưu</button>
          </div>
        </form>
      `;
    } else {
      footerHtml = `
        <button type="button" onclick="openInlineForm('${catId}')"
          class="w-full min-h-[40px] py-2 px-3 rounded-xl border border-dashed border-slate-300 text-slate-600 hover:text-blue-600 hover:border-blue-400 hover:bg-white/90 text-xs font-semibold flex items-center justify-center gap-1.5 transition">
          <i data-lucide="plus" class="w-3.5 h-3.5"></i>
          <span>Thêm công việc</span>
        </button>
      `;
    }

    const isColExpanded = expandedKanbanCols.has(catId);
    const listWrapClass = `kanban-list-scroll kano-clamp-kanban ${isColExpanded ? 'is-expanded' : ''} space-y-2.5 pr-1 shrink-0`;
    colEl.innerHTML = `${headerHtml}<div class="kano-clamp-wrap"><div class="${listWrapClass}" data-smart-scroll>${cardsHtml}</div><div class="kano-clamp-fade hidden" data-kanban-fade="${catId}"></div></div><button type="button" onclick="toggleKanbanColExpand('${catId}')" data-kanban-expand-btn="${catId}" class="kano-expand-toggle-btn hidden"><span>${isColExpanded ? 'Thu gọn' : 'Xem thêm'}</span><span>${isColExpanded ? '▴' : '▾'}</span></button>${footerHtml}`;
    board.appendChild(colEl);
  });

  lucide.createIcons();
  requestAnimationFrame(() => {
    for (const column of board.children) {
      const catId = column.dataset.category;
      const listEl = getKanbanColList(column);
      const fadeEl = column.querySelector(`[data-kanban-fade="${catId}"]`);
      const btnEl = column.querySelector(`[data-kanban-expand-btn="${catId}"]`);
      if (!listEl) continue;
      const isExp = expandedKanbanCols.has(catId);
      const overflows = listEl.scrollHeight > 298;
      if (fadeEl) fadeEl.classList.toggle('hidden', isExp || !overflows);
      if (btnEl) {
        btnEl.classList.toggle('hidden', !overflows && !isExp);
        btnEl.innerHTML = isExp ? '<span>Thu gọn</span><span>▴</span>' : '<span>Xem thêm</span><span>▾</span>';
      }
      listEl.style.height = !isExp && overflows ? '290px' : '';
      const previousTop = scrollByCategory.get(catId);
      if (previousTop && isExp) listEl.scrollTop = previousTop;
    }
  });
  if (openInlineFormCat) {
    const input = document.getElementById(`inline-title-${openInlineFormCat}`);
    if (input) input.focus();
  }
}

const expandedKanbanCols = new Set();
function toggleKanbanColExpand(catId) {
  if (expandedKanbanCols.has(catId)) expandedKanbanCols.delete(catId);
  else expandedKanbanCols.add(catId);
  renderKanbanBoard();
}
window.toggleKanbanColExpand = toggleKanbanColExpand;

function openInlineForm(catId) {
  openInlineFormCat = catId;
  renderKanbanBoard();
}

function closeInlineForm() {
  openInlineFormCat = null;
  renderKanbanBoard();
}

function syncInlineMustSubmit() {
  const btn = document.getElementById('inline-submit-must');
  const inp = document.getElementById('inline-cons-must');
  if (!btn || !inp) return;
  btn.disabled = !inp.value.trim();
}

function syncInlineMustConsequenceTheme() {
  const sel = document.getElementById('inline-cons-level-must');
  const wrap = document.getElementById('inline-cons-wrap-must');
  const lbl = document.getElementById('inline-cons-label-must');
  const inp = document.getElementById('inline-cons-must');
  const lvl = (typeof CONSEQUENCE_LEVELS !== 'undefined' && CONSEQUENCE_LEVELS[sel?.value]) || (typeof CONSEQUENCE_LEVELS !== 'undefined' ? CONSEQUENCE_LEVELS.high : null);
  if (!lvl) return;
  if (wrap) wrap.className = `consequence-surface p-2.5 rounded-lg border space-y-1.5 transition-colors ${lvl.boxCls}`;
  if (lbl) lbl.className = `text-[10px] font-extrabold ${lvl.titleCls}`;
  if (sel) sel.className = `px-1.5 py-0.5 rounded border bg-white text-[10px] font-bold ${lvl.selectCls}`;
  if (inp) inp.className = `w-full min-h-[34px] px-2.5 py-1 rounded-lg border bg-white text-xs focus:outline-none focus:ring-2 ${lvl.inputCls}`;
}

function submitInlineTask(e, catId) {
  e.preventDefault();
  const titleEl = document.getElementById(`inline-title-${catId}`);
  const hoursEl = document.getElementById(`inline-hours-${catId}`);
  const dlEl = document.getElementById(`inline-deadline-${catId}`);
  const title = titleEl.value.trim();
  const content = (document.getElementById(`inline-content-${catId}`)?.value || '').trim();
  const hours = parseFloat(hoursEl.value) || 1;
  if (!title) return;

  let consequence = '';
  const consequenceLevel = 'high';
  if (catId === 'must') {
    const consInp = document.getElementById('inline-cons-must');
    consequence = consInp ? consInp.value.trim() : '';
    if (!consequence) {
      showToast('Hãy điền hậu quả nếu bỏ qua cho nhiệm vụ Sống còn!');
      return;
    }
  }

  const newTask = {
    id: 't_' + Date.now(),
    title,
    ...(content ? { content } : {}),
    ...(quickTaskDraftImages.length > 0 ? { images: [...quickTaskDraftImages] } : {}),
    hours,
    category: catId,
    deadline: dlEl.value || '',
    completed: false,
    ...(catId === 'must' ? { consequence, consequenceLevel } : {}),
  };
  tasks.unshift(newTask);
  saveTasks();
  if (typeof recordTimeTrendEvent === 'function') {
    const isGood = ['must', 'perf', 'attr'].includes(catId);
    recordTimeTrendEvent(
      `Thêm: ${title}`,
      isGood ? 8 : -10,
      isGood ? 'positive' : 'negative',
      `${KANO_CATEGORIES[catId]?.name || catId} · ${hours}h`,
      catId
    );
  }
  openInlineFormCat = null;
  renderDashboard();
  showToast(formatTaskSaveToast('Đã thêm', newTask));
}

// ============================================================================
// KANBAN DRAG ENGINE (drag handle + live drop preview + FLIP shifting)
// ============================================================================
var kanbanDragState = null; // { taskId, card, placeholder, height }

function compareKanbanOrder(a, b) {
  return compareTasksSmart(a, b, true);
}

function getKanbanColList(colEl) {
  return colEl ? colEl.querySelector('.kanban-list-scroll') : null;
}

function syncKanbanEmptyStates() {
  document.querySelectorAll('#kanbanBoard .kanban-list-scroll').forEach((list) => {
    const empty = list.querySelector('.kanban-empty-state');
    if (!empty) return;
    const hasPreview = Boolean(list.querySelector('.kanban-drop-placeholder'));
    empty.classList.toggle('hidden', hasPreview);
  });
}

// FLIP animation: cards smoothly slide aside to make room for the drop preview
function flipKanbanMutation(lists, mutate) {
  const cards = [];
  lists.forEach((list) => {
    if (!list) return;
    list.querySelectorAll(':scope > .task-swipe-shell:not(.kanban-drag-source), :scope > .task-card:not(.kanban-drag-source)').forEach((c) => cards.push(c));
  });
  const before = new Map(cards.map((c) => [c, c.getBoundingClientRect().top]));
  mutate();
  syncKanbanEmptyStates();
  cards.forEach((c) => {
    const prevTop = before.get(c);
    const dy = prevTop - c.getBoundingClientRect().top;
    if (!dy) return;
    c.style.transition = 'none';
    c.style.transform = `translateY(${dy}px)`;
    // Force reflow then animate back to the natural position
    void c.offsetHeight;
    c.style.transition = 'transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)';
    c.style.transform = '';
    setTimeout(() => {
      c.style.transition = '';
    }, 180);
  });
}

function autoScrollKanbanList(list, clientY) {
  if (!list) return false;
  const r = list.getBoundingClientRect();
  if (clientY < r.top || clientY > r.bottom) return false;
  const before = list.scrollTop;
  const edge = 36;
  if (clientY < r.top + edge) list.scrollTop -= 10;
  else if (clientY > r.bottom - edge) list.scrollTop += 10;
  return list.scrollTop !== before;
}

function handleDragStart(e, taskId) {
  const card = e.currentTarget.closest('.task-swipe-shell') || e.currentTarget.closest('.task-card');
  if (!card || kanbanDragState) {
    e.preventDefault();
    return;
  }
  e.dataTransfer.effectAllowed = 'move';
  try {
    e.dataTransfer.setData('text/plain', taskId);
    const r = card.getBoundingClientRect();
    e.dataTransfer.setDragImage(card, Math.max(0, e.clientX - r.left), Math.max(0, e.clientY - r.top));
  } catch (err) {}
  beginKanbanDrag(taskId, card, true);
}

function beginKanbanDrag(taskId, card, nativeDrag = false) {
  draggedTaskId = taskId;
  const draggedIds = kanbanMultiSelectMode && selectedKanbanTaskIds.has(taskId) && selectedKanbanTaskIds.size > 1
    ? Array.from(selectedKanbanTaskIds)
    : [taskId];
  const placeholder = document.createElement('div');
  placeholder.className = 'kanban-drop-placeholder flex items-center justify-center text-[11px] font-extrabold text-blue-700';
  placeholder.style.height = `${card.offsetHeight}px`;
  if (draggedIds.length > 1) {
    placeholder.textContent = `Di chuyển ${draggedIds.length} công việc`;
  }
  kanbanDragState = { taskId, draggedIds, card, placeholder, height: card.offsetHeight };
  document.documentElement.classList.add('kanban-dragging');

  // Defer hiding the source so the browser captures the full card as the drag image
  const showPlaceholder = () => {
    if (!kanbanDragState || kanbanDragState.card !== card) return;
    card.parentNode.insertBefore(placeholder, card);
    card.classList.add('kanban-drag-source');
    syncKanbanEmptyStates();
  };
  if (nativeDrag) setTimeout(showPlaceholder, 0);
  else showPlaceholder();
}

function handleKanbanColDragOver(e, colEl) {
  if (!kanbanDragState) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  autoScrollKanbanList(getKanbanColList(colEl), e.clientY);
  previewKanbanDrop(colEl, e.clientY);
}

function previewKanbanDrop(colEl, clientY) {
  colEl.classList.add('drag-over');
  const list = getKanbanColList(colEl);
  if (!list) return;

  const ph = kanbanDragState.placeholder;
  const cards = [...list.querySelectorAll(':scope > .task-swipe-shell:not(.kanban-drag-source), :scope > .task-card:not(.kanban-drag-source)')];
  let beforeCard = null;
  for (const c of cards) {
    const r = c.getBoundingClientRect();
    if (clientY < r.top + r.height / 2) {
      beforeCard = c;
      break;
    }
  }

  // Skip if the preview is already in the correct slot
  if (ph.parentNode === list) {
    let next = ph.nextElementSibling;
    while (next && next.classList.contains('kanban-drag-source')) next = next.nextElementSibling;
    const nextCard = next && (next.classList.contains('task-swipe-shell') || next.classList.contains('task-card')) ? next : null;
    if (nextCard === beforeCard) return;
  }

  const oldList = ph.parentNode && ph.parentNode !== list ? ph.parentNode : null;
  flipKanbanMutation([list, oldList], () => {
    if (beforeCard) list.insertBefore(ph, beforeCard);
    else {
      const empty = list.querySelector('.kanban-empty-state');
      if (empty && !cards.length) list.insertBefore(ph, empty);
      else list.appendChild(ph);
    }
  });
}

function handleKanbanColDrop(e, colEl, catId) {
  if (!kanbanDragState) return;
  e.preventDefault();
  commitKanbanDrop(colEl, catId);
}

function commitKanbanDrop(colEl, catId) {
  colEl.classList.remove('drag-over');
  const list = getKanbanColList(colEl);
  const { taskId, draggedIds, placeholder } = kanbanDragState;
  const movingIds = Array.isArray(draggedIds) && draggedIds.length ? draggedIds : [taskId];

  // Visible order of the target column with the dragged task inserted at the preview slot
  const orderedIds = [];
  let inserted = false;
  if (list) {
    [...list.children].forEach((el) => {
      if (el === placeholder) {
        orderedIds.push(taskId);
        inserted = true;
      } else if ((el.classList.contains('task-swipe-shell') || el.classList.contains('task-card')) && !el.classList.contains('kanban-drag-source')) {
        const inner = el.classList.contains('task-card') ? el : el.querySelector('.task-card');
        const id = inner?.dataset?.taskId || el.dataset?.taskId;
        if (id && id !== taskId) orderedIds.push(id);
      }
    });
  }
  if (!inserted) orderedIds.push(taskId);

  cleanupKanbanDrag();
  reorderTaskInKanban(taskId, catId, orderedIds, movingIds);
}

function reorderTaskInKanban(taskId, catId, orderedIds, movingIds = [taskId]) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) {
    renderKanbanBoard();
    return;
  }
  const hasCrossGroupMove = movingIds.some((id) => {
    const item = tasks.find((x) => x.id === id);
    return item && item.category !== catId;
  });

  if (hasCrossGroupMove) {
    moveTasksToCategoryWithPriority(movingIds, catId);
    if (movingIds.length > 1) {
      selectedKanbanTaskIds.clear();
      syncKanbanMultiSelectUI();
      renderKanbanBoard();
    }
    return;
  }

  // Same-column manual reorder
  const now = Date.now();
  orderedIds.forEach((id, idx) => {
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    const nextOrder = (idx + 1) * 10;
    if (t.sortOrder !== nextOrder || t.id === taskId) {
      t.sortOrder = nextOrder;
      t.updatedAt = now;
    }
  });
  saveTasks();
  renderDashboard();
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
}

function cleanupKanbanDrag() {
  if (!kanbanDragState) return;
  const { card, placeholder } = kanbanDragState;
  if (placeholder && placeholder.parentNode) placeholder.parentNode.removeChild(placeholder);
  if (card) card.classList.remove('kanban-drag-source');
  document.querySelectorAll('#kanbanBoard .kanban-col.drag-over').forEach((c) => c.classList.remove('drag-over'));
  document.documentElement.classList.remove('kanban-dragging');
  document.documentElement.classList.remove('touch-kanban-dragging');
  kanbanDragState = null;
  draggedTaskId = null;
  syncKanbanEmptyStates();
}

function handleDragEnd() {
  // Dropped outside any column (or cancelled with Esc): restore the original layout
  if (kanbanDragState) {
    cleanupKanbanDrag();
    renderKanbanBoard();
  }
}

function moveTaskToCategory(taskId, newCat) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task || task.category === newCat) return;
  moveTasksToCategoryWithPriority([taskId], newCat);
}

function pauseKanbanTaskFromDailyLog(taskId, stopMs = Date.now()) {
  const t = tasks.find((x) => x.id === taskId);
  if (!t || !t.inProgress) return;
  const elapsed = t.startedAt
    ? (Number(t.elapsedSec) || 0) + Math.max(0, Math.floor((stopMs - t.startedAt) / 1000))
    : getTaskElapsedSec(t);
  t.elapsedSec = elapsed;
  t.startedAt = null;
  t.inProgress = false;
  t.updatedAt = Date.now();
  saveTasks();
  renderDashboard();
}
window.pauseKanbanTaskFromDailyLog = pauseKanbanTaskFromDailyLog;

function toggleTaskInProgress(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;
  const nowMs = Date.now();
  let syncInfo = null;
  if (task.inProgress) {
    task.elapsedSec = getTaskElapsedSec(task);
    task.startedAt = null;
    task.inProgress = false;
    task.updatedAt = nowMs;
    saveTasks();
    if (typeof window.syncTaskStopToDailyLog === 'function') {
      window.syncTaskStopToDailyLog(task.id, nowMs);
    }
  } else {
    // Pause any other currently running Kanban task so only one active activity runs in sync
    tasks.forEach((other) => {
      if (other.id !== task.id && other.inProgress) {
        other.elapsedSec = getTaskElapsedSec(other);
        other.startedAt = null;
        other.inProgress = false;
        other.updatedAt = nowMs;
      }
    });
    task.inProgress = true;
    task.completed = false;
    task.startedAt = nowMs;
    task.updatedAt = nowMs;
    saveTasks();
    if (typeof window.syncTaskStartToDailyLog === 'function') {
      syncInfo = window.syncTaskStartToDailyLog(task);
    }
  }
  if (typeof triggerHaptic === 'function') triggerHaptic(12);
  renderDashboard();
  if (task.inProgress) {
    const prevName = syncInfo?.finishedNames?.[0];
    showToast(
      prevName
        ? `Đã chốt "${prevName}" và bắt đầu ghi "${task.title}" vào Nhật ký hoạt động`
        : `Đang thực hiện & ghi vào Nhật ký hoạt động: "${task.title}"`
    );
  } else {
    showToast(`Đã tạm dừng & chốt Nhật ký (${formatTaskElapsed(task.elapsedSec || 0)}): "${task.title}"`);
  }
}

function toggleTaskComplete(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;
  task.completed = !task.completed;
  const wasInProgress = Boolean(task.inProgress);
  if (task.completed && task.inProgress) {
    task.elapsedSec = getTaskElapsedSec(task);
    task.startedAt = null;
    task.inProgress = false;
  }
  task.updatedAt = Date.now();
  saveTasks();
  if (task.completed && wasInProgress && typeof window.syncTaskStopToDailyLog === 'function') {
    window.syncTaskStopToDailyLog(task.id, Date.now());
  }
  if (typeof recordTimeTrendEvent === 'function') {
    const isGood = ['must', 'perf', 'attr'].includes(task.category);
    const delta = task.completed ? (isGood ? 15 : -5) : (isGood ? -10 : 5);
    recordTimeTrendEvent(
      `${task.completed ? 'Hoàn thành' : 'Mở lại'}: ${task.title}`,
      delta,
      delta >= 0 ? 'positive' : 'negative',
      `${KANO_CATEGORIES[task.category]?.name || task.category} · ${task.hours || 0}h`,
      task.category
    );
  }
  renderDashboard();
  if (task.completed && typeof recordGamificationEvent === 'function') {
    triggerHaptic(15);
    recordGamificationEvent('task_complete', { category: task.category });
    if (typeof window.kanoNotifyOsEvent === 'function') window.kanoNotifyOsEvent('task_done');
    const tScore = typeof getModuleScore === 'function' ? getModuleScore('time') : null;
    if (tScore !== null) showToast(`Hoàn thành! Thời gian: ${tScore}/100 điểm`);
  }
}

function deleteTask(taskId) {
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx < 0) return;
  const removed = tasks[idx];
  if (typeof recordSyncDeletion === 'function') recordSyncDeletion(taskId);
  tasks = tasks.filter((t) => t.id !== taskId);
  saveTasks();
  if (typeof recordTimeTrendEvent === 'function') {
    recordTimeTrendEvent(
      `Xóa việc: ${removed.title || 'công việc'}`,
      0,
      'neutral',
      `${KANO_CATEGORIES[removed.category]?.name || removed.category} · ${removed.hours || 0}h`,
      removed.category
    );
  }
  renderDashboard();
  if (typeof pushUndoAction === 'function') {
    pushUndoAction(`Đã xóa "${removed.title || 'công việc'}"`, () => {
      if (typeof clearSyncDeletion === 'function') clearSyncDeletion(taskId);
      removed.updatedAt = Date.now();
      tasks.splice(Math.min(idx, tasks.length), 0, removed);
      saveTasks();
      renderDashboard();
    });
  } else {
    showToast('Đã xóa công việc');
  }
}

// Smart Deadline Chips Helper (Today / Incremental +N days / Clear)
function updateDeadlinePreview(inputId, previewId) {
  const input = document.getElementById(inputId);
  const preview = document.getElementById(previewId);
  if (!input || !preview) return;
  const clearBtn = document.querySelector(`[data-clear-for="${inputId}"]`);
  const val = input.value;
  if (clearBtn) clearBtn.classList.toggle('hidden', !val);
  if (!val) {
    preview.textContent = previewId.startsWith('inline-') ? 'Không hạn' : 'Không hạn chót';
    preview.className = 'text-[11px] font-bold text-slate-400';
    return;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(val + 'T00:00:00');
  const diffDays = Math.round((target - today) / 86400000);
  let relLabel = '';
  if (diffDays < 0) relLabel = `Trễ ${Math.abs(diffDays)} ngày`;
  else if (diffDays === 0) relLabel = 'Hôm nay';
  else if (diffDays === 1) relLabel = 'Ngày mai';
  else relLabel = `Còn ${diffDays} ngày`;

  preview.textContent = relLabel;
  preview.className = diffDays < 0 ? 'text-[11px] font-bold text-rose-600' : 'text-[11px] font-bold text-blue-600';
}

function adjustTaskDeadline(inputId, previewId, mode, deltaDays = 1) {
  const input = document.getElementById(inputId);
  if (!input) return;

  if (mode === 'none') {
    input.value = '';
  } else if (mode === 'today') {
    input.value = getOffsetDateStr(0);
  } else if (mode === 'add') {
    // Start from currently selected date, or from today if empty
    const baseStr = input.value || getOffsetDateStr(0);
    const baseDate = new Date(baseStr + 'T00:00:00');
    baseDate.setDate(baseDate.getDate() + deltaDays);
    const yyyy = baseDate.getFullYear();
    const mm = String(baseDate.getMonth() + 1).padStart(2, '0');
    const dd = String(baseDate.getDate()).padStart(2, '0');
    input.value = `${yyyy}-${mm}-${dd}`;
  }

  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  updateDeadlinePreview(inputId, previewId);
}

function syncQuickConsequenceUI() {
  const cat = document.getElementById('quickTaskCategory')?.value;
  const wrap = document.getElementById('quickConsequenceWrap');
  const lbl = document.getElementById('quickConsequenceLabel');
  const icon = document.getElementById('quickConsequenceIcon');
  const sel = document.getElementById('quickConsequenceLevel');
  const inp = document.getElementById('quickTaskConsequence');
  const btn = document.getElementById('quickAddSubmitBtn');
  const hint = document.getElementById('quickConsequenceHint');
  const isMust = cat === 'must';
  const lvl = typeof CONSEQUENCE_LEVELS !== 'undefined' ? CONSEQUENCE_LEVELS.high : null;
  if (wrap) {
    if (lvl) {
      wrap.className = `${isMust ? '' : 'hidden '}consequence-surface p-3.5 rounded-xl border space-y-2.5 transition-colors ${lvl.boxCls}`;
    } else {
      wrap.classList.toggle('hidden', !isMust);
    }
  }
  if (lvl) {
    if (lbl) lbl.className = `text-xs font-extrabold flex items-center gap-1.5 ${lvl.titleCls}`;
    if (icon) icon.setAttribute('class', `w-3.5 h-3.5 ${lvl.iconCls}`);
    if (sel) sel.value = 'high';
    if (inp) inp.className = `w-full px-3 py-2 rounded-xl border bg-white text-base sm:text-xs focus:outline-none focus:ring-2 resize-none ${lvl.inputCls}`;
  }
  const hasVal = Boolean(inp && inp.value.trim());
  if (btn) btn.disabled = isMust && !hasVal;
  if (hint) {
    const isEdit = Boolean(document.getElementById('quickTaskId')?.value);
    hint.textContent = hasVal
      ? `✓ Đã nhận diện rõ hậu quả — bạn có thể bấm ${isEdit ? 'Lưu thay đổi' : 'Thêm công việc'}.`
      : 'Điền rõ hậu quả nếu bỏ qua để tăng nhận thức và kích hoạt nút lưu.';
    hint.className = hasVal ? 'text-[11px] font-semibold text-emerald-700' : `text-[11px] font-semibold ${lvl ? lvl.titleCls : 'text-orange-800'}`;
  }
}

function addPlanStepRow(listId, textVal = '', doneVal = false, autoFocus = false) {
  const list = document.getElementById(listId);
  if (!list) return;
  const idx = list.children.length + 1;
  const row = document.createElement('div');
  row.className = 'flex items-center gap-1.5 plan-step-row';
  row.dataset.done = doneVal ? '1' : '0';
  row.innerHTML = `
    <span class="text-[11px] font-extrabold text-blue-600 w-5 text-center shrink-0">${idx}.</span>
    <input type="text" value="${escapeHtml(textVal)}" placeholder="Bước ${idx} (VD: Đọc yêu cầu, làm phần 1...)"
      class="flex-1 min-w-0 min-h-[36px] px-2.5 py-1.5 rounded-lg border border-blue-200/80 bg-white text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
    <button type="button" onclick="this.parentElement.remove(); renumberPlanSteps('${listId}');" title="Xóa bước"
      class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 text-xs font-bold shrink-0">×</button>
  `;
  const input = row.querySelector('input');
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (event.repeat) return;

    const nextInput = row.nextElementSibling?.querySelector('input');
    if (nextInput) {
      nextInput.focus();
    } else if (input.value.trim()) {
      addPlanStepRow(listId, '', false, true);
    }
  });
  list.appendChild(row);
  if (autoFocus) {
    input.focus();
    input.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function renumberPlanSteps(listId) {
  const list = document.getElementById(listId);
  if (!list) return;
  Array.from(list.children).forEach((row, i) => {
    const badge = row.querySelector('span');
    const inp = row.querySelector('input');
    if (badge) badge.textContent = `${i + 1}.`;
    if (inp) inp.placeholder = `Bước ${i + 1} (VD: Đọc yêu cầu, làm phần 1...)`;
  });
}

function collectPlanSteps(listId) {
  const list = document.getElementById(listId);
  if (!list) return [];
  const result = [];
  Array.from(list.querySelectorAll('.plan-step-row')).forEach((row) => {
    const inp = row.querySelector('input');
    const txt = inp ? inp.value.trim() : '';
    if (txt) {
      result.push({ text: txt, done: row.dataset.done === '1' });
    }
  });
  return result;
}

let quickTaskDraftImages = [];
let quickPlanExpanded = false;

function compressTaskImageFile(file) {
  return new Promise((resolve) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      resolve(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 900;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        } catch (_) {
          resolve(typeof reader.result === 'string' ? reader.result : null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = reader.result;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

let taskLightboxState = { images: [], index: 0, title: '', canDelete: false, zoom: 1 };

function closeTaskImageLightbox() {
  const el = document.getElementById('taskImageLightbox');
  if (!el) return;
  el.classList.add('hidden');
  el.innerHTML = '';
}
window.closeTaskImageLightbox = closeTaskImageLightbox;

function openTaskImageLightbox(images, startIndex = 0, title = '', canDelete = false) {
  if (!Array.isArray(images) || images.length === 0) return;
  taskLightboxState = {
    images: [...images],
    index: Math.max(0, Math.min(images.length - 1, Number(startIndex) || 0)),
    title: String(title || '').trim(),
    canDelete: Boolean(canDelete),
    zoom: 1,
  };
  renderTaskImageLightbox();
}
window.openTaskImageLightbox = openTaskImageLightbox;

function openTaskImageLightboxFromTask(taskId, startIndex = 0) {
  const t = tasks.find((x) => x.id === taskId);
  if (!t || !Array.isArray(t.images) || !t.images.length) return;
  openTaskImageLightbox(t.images, startIndex, t.title || '', false);
}
window.openTaskImageLightboxFromTask = openTaskImageLightboxFromTask;

function openTaskImageLightboxFromDraft(startIndex = 0) {
  const titleVal = document.getElementById('quickTaskTitle')?.value.trim() || 'Nội dung công việc';
  openTaskImageLightbox(quickTaskDraftImages, startIndex, titleVal, true);
}
window.openTaskImageLightboxFromDraft = openTaskImageLightboxFromDraft;

function stepTaskImageLightbox(delta) {
  const n = taskLightboxState.images.length;
  if (n <= 1) return;
  taskLightboxState.index = (taskLightboxState.index + delta + n) % n;
  taskLightboxState.zoom = 1;
  renderTaskImageLightbox();
}
window.stepTaskImageLightbox = stepTaskImageLightbox;

function jumpTaskImageLightbox(idx) {
  taskLightboxState.index = Math.max(0, Math.min(taskLightboxState.images.length - 1, idx));
  taskLightboxState.zoom = 1;
  renderTaskImageLightbox();
}
window.jumpTaskImageLightbox = jumpTaskImageLightbox;

function zoomTaskImageLightbox(delta, originX = null, originY = null) {
  taskLightboxState.zoom = delta === 0 ? 1 : Math.max(0.5, Math.min(4, Math.round((taskLightboxState.zoom + delta) * 10) / 10));
  const img = document.getElementById('kanoLbMainImg');
  const lbl = document.getElementById('kanoLbZoomLbl');
  if (img) {
    if (taskLightboxState.zoom === 1) {
      img.style.transformOrigin = '50% 50%';
    } else if (originX !== null && originY !== null) {
      img.style.transformOrigin = `${originX}% ${originY}%`;
    }
    img.style.transform = `scale(${taskLightboxState.zoom})`;
  }
  if (lbl) lbl.textContent = `${Math.round(taskLightboxState.zoom * 100)}%`;
}
window.zoomTaskImageLightbox = zoomTaskImageLightbox;

function handleTaskLightboxWheel(event) {
  event.preventDefault();
  const img = document.getElementById('kanoLbMainImg');
  let ox = 50;
  let oy = 50;
  if (img) {
    const r = img.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      ox = Math.max(0, Math.min(100, Math.round(((event.clientX - r.left) / r.width) * 100)));
      oy = Math.max(0, Math.min(100, Math.round(((event.clientY - r.top) / r.height) * 100)));
    }
  }
  const step = event.deltaY < 0 ? 0.2 : -0.2;
  zoomTaskImageLightbox(step, ox, oy);
}
window.handleTaskLightboxWheel = handleTaskLightboxWheel;

function handleHorizontalImageStripWheel(event, stripEl) {
  if (!stripEl || event.ctrlKey || event.altKey) return;
  const maxScroll = stripEl.scrollWidth - stripEl.clientWidth;
  if (maxScroll <= 1) return;
  const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
  if (!delta) return;
  event.preventDefault();
  event.stopPropagation();
  stripEl.scrollLeft = Math.max(0, Math.min(maxScroll, stripEl.scrollLeft + delta));
}
window.handleHorizontalImageStripWheel = handleHorizontalImageStripWheel;

function handleDraftThumbWheelZoom(event, boxEl) {
  if (!event.ctrlKey && !event.altKey) return;
  event.preventDefault();
  event.stopPropagation();
  const img = boxEl?.querySelector('img');
  if (!img) return;
  const cur = Number(boxEl.dataset.zoom || '1') || 1;
  const next = Math.max(1, Math.min(3.5, Math.round((cur + (event.deltaY < 0 ? 0.25 : -0.25)) * 100) / 100));
  const r = boxEl.getBoundingClientRect();
  const ox = r.width > 0 ? Math.max(0, Math.min(100, Math.round(((event.clientX - r.left) / r.width) * 100))) : 50;
  const oy = r.height > 0 ? Math.max(0, Math.min(100, Math.round(((event.clientY - r.top) / r.height) * 100))) : 50;
  boxEl.dataset.zoom = String(next);
  img.style.transformOrigin = next === 1 ? '50% 50%' : `${ox}% ${oy}%`;
  img.style.transform = `scale(${next})`;
  const badge = boxEl.querySelector('.draft-zoom-badge');
  if (badge) {
    badge.textContent = `${Math.round(next * 100)}%`;
    badge.classList.toggle('hidden', next <= 1);
  }
}
window.handleDraftThumbWheelZoom = handleDraftThumbWheelZoom;

function resetDraftThumbWheelZoom(boxEl) {
  const img = boxEl?.querySelector('img');
  if (!img) return;
  boxEl.dataset.zoom = '1';
  img.style.transformOrigin = '50% 50%';
  img.style.transform = 'scale(1)';
  const badge = boxEl.querySelector('.draft-zoom-badge');
  if (badge) badge.classList.add('hidden');
}
window.resetDraftThumbWheelZoom = resetDraftThumbWheelZoom;

async function copyTaskLightboxImage() {
  const src = taskLightboxState.images[taskLightboxState.index];
  if (!src) return;
  try {
    const res = await fetch(src);
    const blob = await res.blob();
    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })]);
      showToast('Đã copy hình ảnh vào bộ nhớ tạm!');
      return;
    }
  } catch (_) {}
  showToast('Trình duyệt không hỗ trợ copy ảnh trực tiếp — hãy dùng Lưu về máy.');
}
window.copyTaskLightboxImage = copyTaskLightboxImage;

function downloadTaskLightboxImage() {
  const src = taskLightboxState.images[taskLightboxState.index];
  if (!src) return;
  const a = document.createElement('a');
  a.href = src;
  a.download = `anh-${taskLightboxState.index + 1}.jpg`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
window.downloadTaskLightboxImage = downloadTaskLightboxImage;

function deleteTaskLightboxDraftImage() {
  if (!taskLightboxState.canDelete) return;
  const idx = taskLightboxState.index;
  removeQuickTaskDraftImage(idx);
  if (quickTaskDraftImages.length === 0) {
    closeTaskImageLightbox();
    return;
  }
  taskLightboxState.images = [...quickTaskDraftImages];
  taskLightboxState.index = Math.min(idx, taskLightboxState.images.length - 1);
  taskLightboxState.zoom = 1;
  renderTaskImageLightbox();
}
window.deleteTaskLightboxDraftImage = deleteTaskLightboxDraftImage;

function renderTaskImageLightbox() {
  const el = document.getElementById('taskImageLightbox');
  if (!el || !taskLightboxState.images.length) return;
  const { images, index, title, canDelete, zoom } = taskLightboxState;
  const curSrc = images[index];
  const imgLabel = `Ảnh ${index + 1}`;

  el.innerHTML = `
    <div class="kano-lb-topbar">
      <div class="w-8"></div>
      <div class="text-xs sm:text-sm font-bold text-slate-100 truncate">
        ${escapeHtml(imgLabel)}${images.length > 1 ? ` / ${images.length}` : ''}
      </div>
      <button type="button" onclick="closeTaskImageLightbox()" aria-label="Đóng"
        class="w-8 h-8 rounded-lg hover:bg-white/15 text-slate-200 inline-flex items-center justify-center transition">
        <i data-lucide="x" class="w-4 h-4"></i>
      </button>
    </div>

    <div class="kano-lb-body">
      <div class="kano-lb-stage" onclick="if(event.target===this) closeTaskImageLightbox()" onwheel="handleTaskLightboxWheel(event)">
        ${
          images.length > 1
            ? `<button type="button" onclick="stepTaskImageLightbox(-1)" aria-label="Ảnh trước"
                style="position:absolute; left:1rem; top:50%; transform:translateY(-50%); z-index:2;"
                class="w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 text-white inline-flex items-center justify-center transition">
                <i data-lucide="chevron-left" class="w-5 h-5"></i>
              </button>`
            : ''
        }
        <img id="kanoLbMainImg" src="${curSrc}" alt="${escapeHtml(imgLabel)}" class="kano-lb-img" style="transform:scale(${zoom});"
          ondblclick="zoomTaskImageLightbox(taskLightboxState.zoom === 1 ? 1 : 0)" />
        ${
          images.length > 1
            ? `<button type="button" onclick="stepTaskImageLightbox(1)" aria-label="Ảnh sau"
                style="position:absolute; right:1rem; top:50%; transform:translateY(-50%); z-index:2;"
                class="w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 text-white inline-flex items-center justify-center transition">
                <i data-lucide="chevron-right" class="w-5 h-5"></i>
              </button>`
            : ''
        }
      </div>

      <aside class="kano-lb-rail">
        <div class="text-[10px] font-bold text-slate-400 text-center uppercase tracking-wider mb-0.5">Danh sách</div>
        ${images
          .map(
            (src, i) => `
          <button type="button" onclick="jumpTaskImageLightbox(${i})" class="kano-lb-thumb ${i === index ? 'is-active' : ''}" title="Ảnh ${i + 1}">
            <img src="${src}" alt="Ảnh ${i + 1}" class="w-full h-full object-cover" />
            <span style="position:absolute; left:4px; bottom:3px;" class="px-1 rounded bg-black/65 text-[9px] font-bold text-white">Ảnh ${i + 1}</span>
          </button>`
          )
          .join('')}
      </aside>
    </div>

    <div class="kano-lb-footer">
      <div class="min-w-0 flex items-center gap-2">
        <span class="w-7 h-7 rounded-full bg-white/10 inline-flex items-center justify-center shrink-0">
          <i data-lucide="image" class="w-3.5 h-3.5 text-blue-400"></i>
        </span>
        <div class="min-w-0">
          <div class="text-xs font-bold text-slate-100 truncate">${escapeHtml(title || imgLabel)}</div>
          <div class="text-[10px] text-slate-400">${escapeHtml(imgLabel)} · Bấm nền tối hoặc Esc để đóng</div>
        </div>
      </div>
      <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
        <button type="button" onclick="zoomTaskImageLightbox(-0.2)" class="kano-lb-btn" title="Thu nhỏ">−</button>
        <button type="button" id="kanoLbZoomLbl" onclick="zoomTaskImageLightbox(0)" class="kano-lb-btn tabular-nums" title="Đặt lại 100%">${Math.round(zoom * 100)}%</button>
        <button type="button" onclick="zoomTaskImageLightbox(0.2)" class="kano-lb-btn" title="Phóng to">+</button>
        <button type="button" onclick="copyTaskLightboxImage()" class="kano-lb-btn" title="Copy hình ảnh">
          <i data-lucide="copy" class="w-3.5 h-3.5"></i>
          <span class="hidden sm:inline">Copy ảnh</span>
        </button>
        <button type="button" onclick="downloadTaskLightboxImage()" class="kano-lb-btn" title="Lưu về máy">
          <i data-lucide="download" class="w-3.5 h-3.5"></i>
          <span class="hidden sm:inline">Lưu về máy</span>
        </button>
        ${
          canDelete
            ? `<button type="button" onclick="deleteTaskLightboxDraftImage()" class="kano-lb-btn is-danger" title="Xóa ảnh này">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                <span class="hidden sm:inline">Xóa</span>
              </button>`
            : ''
        }
      </div>
    </div>
  `;
  el.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

document.addEventListener('keydown', (e) => {
  const el = document.getElementById('taskImageLightbox');
  if (!el || el.classList.contains('hidden')) return;
  if (e.key === 'Escape') {
    e.stopPropagation();
    closeTaskImageLightbox();
  } else if (e.key === 'ArrowLeft') {
    stepTaskImageLightbox(-1);
  } else if (e.key === 'ArrowRight') {
    stepTaskImageLightbox(1);
  }
});

function renderQuickTaskImagesPreview() {
  const wrap = document.getElementById('quickTaskImagesPreview');
  const countEl = document.getElementById('quickTaskImageCount');
  if (!wrap) return;
  if (!quickTaskDraftImages.length) {
    wrap.classList.add('hidden');
    wrap.innerHTML = '';
    if (countEl) countEl.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');
  wrap.innerHTML = quickTaskDraftImages
    .map(
      (src, idx) => `
      <div data-zoom="1" onwheel="handleDraftThumbWheelZoom(event, this)" onmouseleave="resetDraftThumbWheelZoom(this)"
        style="width:68px; height:68px; border-radius:14px; flex:0 0 auto;"
        class="relative group overflow-hidden border border-slate-200 bg-slate-100 shadow-xs">
        <button type="button" onclick="openTaskImageLightboxFromDraft(${idx})" title="Bấm để phóng to Ảnh ${idx + 1} · Cuộn chuột để zoom"
          class="w-full h-full block cursor-zoom-in overflow-hidden">
          <img src="${src}" alt="Ảnh ${idx + 1}" class="w-full h-full object-cover transition-transform duration-100" />
        </button>
        <span class="draft-zoom-badge hidden pointer-events-none px-1 rounded bg-slate-900/80 text-[9px] font-bold text-white tabular-nums"
          style="position:absolute; left:4px; top:4px;">100%</span>
        <button type="button" onclick="event.stopPropagation(); removeQuickTaskDraftImage(${idx})" title="Gỡ Ảnh ${idx + 1}" aria-label="Gỡ ảnh"
          style="position:absolute; top:3px; right:3px;"
          class="w-5 h-5 rounded-full bg-slate-900/80 hover:bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center transition">×</button>
      </div>`
    )
    .join('');
  if (countEl) {
    countEl.textContent = `${quickTaskDraftImages.length} ảnh`;
    countEl.classList.remove('hidden');
  }
}

function removeQuickTaskDraftImage(idx) {
  quickTaskDraftImages.splice(idx, 1);
  renderQuickTaskImagesPreview();
}
window.removeQuickTaskDraftImage = removeQuickTaskDraftImage;

async function handleQuickTaskImageFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => f && f.type && f.type.startsWith('image/'));
  if (!files.length) return;
  for (const file of files) {
    const dataUrl = await compressTaskImageFile(file);
    if (dataUrl) quickTaskDraftImages.push(dataUrl);
  }
  renderQuickTaskImagesPreview();
}
window.handleQuickTaskImageFiles = handleQuickTaskImageFiles;

function handleQuickTaskContentPaste(event) {
  const items = event?.clipboardData?.items;
  if (!items) return;
  const imgFiles = [];
  for (const item of items) {
    if (item && item.kind === 'file' && item.type && item.type.startsWith('image/')) {
      const f = item.getAsFile();
      if (f) imgFiles.push(f);
    }
  }
  if (imgFiles.length > 0) {
    event.preventDefault();
    handleQuickTaskImageFiles(imgFiles);
  }
}
window.handleQuickTaskContentPaste = handleQuickTaskContentPaste;

function toggleQuickPlanExpanded(forceVal) {
  quickPlanExpanded = typeof forceVal === 'boolean' ? forceVal : !quickPlanExpanded;
  const body = document.getElementById('quickPlanBody');
  const btn = document.getElementById('quickPlanToggleBtn');
  const lbl = document.getElementById('quickPlanToggleLabel');
  if (body) body.classList.toggle('hidden', !quickPlanExpanded);
  if (btn) btn.setAttribute('aria-expanded', quickPlanExpanded ? 'true' : 'false');
  if (lbl) lbl.textContent = quickPlanExpanded ? 'Thu gọn ▴' : 'Mở ▾';
}
window.toggleQuickPlanExpanded = toggleQuickPlanExpanded;

function syncQuickPlanSection() {
  const title = document.getElementById('quickTaskTitle')?.value.trim() || '';
  const wrap = document.getElementById('quickPlanWrap');
  const list = document.getElementById('quickPlanStepsList');
  const titleEl = document.getElementById('quickPlanToggleTitle');
  if (!wrap || !list) return;
  const show = title.length > 0;
  wrap.classList.toggle('hidden', !show);
  if (show && list.children.length === 0) {
    addPlanStepRow('quickPlanStepsList');
    addPlanStepRow('quickPlanStepsList');
  }
  const filledCount = collectPlanSteps('quickPlanStepsList').length;
  if (titleEl) {
    titleEl.textContent = filledCount > 0 ? `Lên kế hoạch từng bước (${filledCount} bước)` : 'Lên kế hoạch từng bước';
  }
}

// Unified Add / Edit Task Modal
function openQuickAddModal(prefillDeadline = '') {
  const form = document.getElementById('quickAddForm');
  if (form) form.reset();
  document.getElementById('quickTaskId').value = '';
  document.getElementById('quickTaskHours').value = 2;
  const targetScoreInp = document.getElementById('quickTaskTargetScore');
  if (targetScoreInp) targetScoreInp.value = '';
  syncQuickTaskTargetScoreUI();
  const scoreInp = document.getElementById('quickTaskScore');
  if (scoreInp) scoreInp.value = '';
  syncQuickTaskScoreUI();
  document.getElementById('quickTaskCategory').value = 'perf';
  document.getElementById('quickTaskDeadline').value = typeof prefillDeadline === 'string' ? prefillDeadline : '';
  quickTaskDraftImages = [];
  renderQuickTaskImagesPreview();
  const consInp = document.getElementById('quickTaskConsequence');
  const consLvl = document.getElementById('quickConsequenceLevel');
  if (consInp) consInp.value = '';
  if (consLvl) consLvl.value = 'high';

  const titleEl = document.getElementById('quickModalTitleText');
  const submitLbl = document.getElementById('quickAddSubmitLabel');
  const iconEl = document.getElementById('quickModalIcon');
  if (titleEl) titleEl.textContent = 'Thêm công việc nhanh';
  if (submitLbl) submitLbl.textContent = 'Thêm công việc';
  if (iconEl) iconEl.setAttribute('data-lucide', 'plus-circle');

  const list = document.getElementById('quickPlanStepsList');
  if (list) list.innerHTML = '';
  toggleQuickPlanExpanded(false);
  syncQuickPlanSection();
  updateDeadlinePreview('quickTaskDeadline', 'quickDeadlinePreview');
  syncQuickConsequenceUI();

  const modal = document.getElementById('quickAddModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => document.getElementById('quickTaskTitle').focus(), 80);
  lucide.createIcons();
}

function openEditTaskModal(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;
  document.getElementById('quickTaskId').value = task.id;
  document.getElementById('quickTaskTitle').value = task.title;
  const contentEl = document.getElementById('quickTaskContent');
  if (contentEl) contentEl.value = task.content || '';
  quickTaskDraftImages = Array.isArray(task.images) ? [...task.images] : [];
  renderQuickTaskImagesPreview();
  document.getElementById('quickTaskHours').value = task.hours;
  const targetScoreInp = document.getElementById('quickTaskTargetScore');
  if (targetScoreInp) {
    const tVal = normalizeTaskScore(task.targetScore);
    targetScoreInp.value = tVal === null ? '' : String(tVal);
  }
  syncQuickTaskTargetScoreUI();
  const scoreInp = document.getElementById('quickTaskScore');
  if (scoreInp) {
    const sVal = normalizeTaskScore(task.score);
    scoreInp.value = sVal === null ? '' : String(sVal);
  }
  syncQuickTaskScoreUI();
  document.getElementById('quickTaskDeadline').value = task.deadline || '';
  document.getElementById('quickTaskCategory').value = task.category;
  const consInp = document.getElementById('quickTaskConsequence');
  const consLvl = document.getElementById('quickConsequenceLevel');
  if (consInp) consInp.value = task.consequence || '';
  if (consLvl) consLvl.value = 'high';

  const titleEl = document.getElementById('quickModalTitleText');
  const submitLbl = document.getElementById('quickAddSubmitLabel');
  const iconEl = document.getElementById('quickModalIcon');
  if (titleEl) titleEl.textContent = 'Chỉnh sửa công việc';
  if (submitLbl) submitLbl.textContent = 'Lưu thay đổi';
  if (iconEl) iconEl.setAttribute('data-lucide', 'pencil');

  const list = document.getElementById('quickPlanStepsList');
  if (list) {
    list.innerHTML = '';
    if (Array.isArray(task.steps) && task.steps.length > 0) {
      task.steps.forEach((s) => addPlanStepRow('quickPlanStepsList', s.text, Boolean(s.done)));
    }
    while (list.children.length < 2) {
      addPlanStepRow('quickPlanStepsList');
    }
  }
  toggleQuickPlanExpanded(false);
  syncQuickPlanSection();
  updateDeadlinePreview('quickTaskDeadline', 'quickDeadlinePreview');
  syncQuickConsequenceUI();

  const modal = document.getElementById('quickAddModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  lucide.createIcons();
}

function closeQuickAddModal() {
  const modal = document.getElementById('quickAddModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function closeEditTaskModal() {
  closeQuickAddModal();
}

document.getElementById('quickAddForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const editId = document.getElementById('quickTaskId').value.trim();
  const title = document.getElementById('quickTaskTitle').value.trim();
  const content = (document.getElementById('quickTaskContent')?.value || '').trim();
  const hours = parseFloat(document.getElementById('quickTaskHours').value) || 1;
  const taskTargetScore = normalizeTaskScore(document.getElementById('quickTaskTargetScore')?.value);
  const taskScore = normalizeTaskScore(document.getElementById('quickTaskScore')?.value);
  const deadline = document.getElementById('quickTaskDeadline').value || '';
  const category = document.getElementById('quickTaskCategory').value;
  const consequence = document.getElementById('quickTaskConsequence')?.value.trim() || '';
  const consequenceLevel = 'high';
  const steps = collectPlanSteps('quickPlanStepsList');
  if (!title) return;
  if (category === 'must' && !consequence) {
    showToast('Nhóm Sống còn yêu cầu ghi rõ hậu quả nếu bỏ qua!');
    return;
  }

  if (editId) {
    const task = tasks.find((t) => t.id === editId);
    if (!task) return;
    task.title = title;
    if (content) task.content = content;
    else delete task.content;
    if (quickTaskDraftImages.length > 0) task.images = [...quickTaskDraftImages];
    else delete task.images;
    task.updatedAt = Date.now();
    task.hours = hours;
    if (taskTargetScore !== null) task.targetScore = taskTargetScore;
    else delete task.targetScore;
    if (taskScore !== null) task.score = taskScore;
    else delete task.score;
    task.deadline = deadline;
    task.category = category;
    if (steps.length > 0) task.steps = steps;
    else delete task.steps;
    if (category === 'must') {
      task.consequence = consequence;
      task.consequenceLevel = consequenceLevel;
    } else {
      delete task.consequence;
      delete task.consequenceLevel;
    }
    saveTasks();
    closeQuickAddModal();
    renderDashboard();
    showToast(formatTaskSaveToast('Đã lưu', task));
    return;
  }

  const newTask = {
    id: 't_' + Date.now(),
    title,
    ...(content ? { content } : {}),
    ...(quickTaskDraftImages.length > 0 ? { images: [...quickTaskDraftImages] } : {}),
    hours,
    ...(taskTargetScore !== null ? { targetScore: taskTargetScore } : {}),
    ...(taskScore !== null ? { score: taskScore } : {}),
    category,
    deadline,
    completed: false,
    ...(steps.length > 0 ? { steps } : {}),
    ...(category === 'must' ? { consequence, consequenceLevel } : {}),
  };
  tasks.unshift(newTask);
  saveTasks();
  if (typeof recordTimeTrendEvent === 'function') {
    const isGood = ['must', 'perf', 'attr'].includes(category);
    recordTimeTrendEvent(
      `Thêm: ${title}`,
      isGood ? 8 : -10,
      isGood ? 'positive' : 'negative',
      `${KANO_CATEGORIES[category]?.name || category} · ${hours}h`,
      category
    );
  }
  e.target.reset();
  document.getElementById('quickTaskId').value = '';
  document.getElementById('quickTaskHours').value = 2;
  const list = document.getElementById('quickPlanStepsList');
  if (list) list.innerHTML = '';
  syncQuickPlanSection();
  syncQuickConsequenceUI();
  closeQuickAddModal();
  renderDashboard();
  showToast(formatTaskSaveToast('Đã thêm', newTask));
});

// Budget Modal
function openBudgetModal() {
  document.getElementById('weeklyBudgetInput').value = weeklyBudget;
  const modal = document.getElementById('budgetModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  lucide.createIcons();
}

function closeBudgetModal() {
  const modal = document.getElementById('budgetModal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

document.getElementById('budgetForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const val = parseInt(document.getElementById('weeklyBudgetInput').value, 10);
  if (val >= 5 && val <= 168) {
    weeklyBudget = val;
    saveBudget();
    closeBudgetModal();
    renderDashboard();
    showToast(`Đã cập nhật hạn mức tuần: ${weeklyBudget} giờ`);
  }
});

// Confirm Modal
function openConfirmModal(title, message, onConfirm) {
  document.getElementById('confirmModalTitle').textContent = title;
  document.getElementById('confirmModalMessage').textContent = message;
  confirmCallback = onConfirm;
  const modal = document.getElementById('confirmModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeConfirmModal() {
  const modal = document.getElementById('confirmModal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  confirmCallback = null;
}

document.getElementById('confirmModalActionBtn').addEventListener('click', () => {
  if (typeof confirmCallback === 'function') confirmCallback();
  closeConfirmModal();
});

function confirmResetSample() {
  openConfirmModal(
    'Khôi phục dữ liệu mẫu?',
    'Danh sách công việc hiện tại sẽ được thay thế bằng bộ dữ liệu mẫu chuẩn 40-40-20.',
    () => {
      tasks = getSampleTasks();
      saveTasks();
      renderDashboard();
      showToast('Đã khôi phục dữ liệu mẫu');
    }
  );
}

function confirmClearAll() {
  openConfirmModal(
    'Xóa toàn bộ công việc?',
    'Hành động này sẽ làm trống tất cả 5 cột công việc trên bảng Kanban.',
    () => {
      tasks = [];
      saveTasks();
      renderDashboard();
      showToast('Đã xóa toàn bộ công việc');
    }
  );
}

// =========================================================================
// SMOOTH COUNT-UP ANIMATION FOR KPI / METRIC NUMBERS ON ENTRY & TAB SWITCH
// =========================================================================
const COUNTUP_SELECTOR = [
  '#statTotalHours',
  '#statDoneCount',
  '#statFocusRatio',
  '#statOverdueCount',
  '#studyStatsTotal',
  '#studyStatsDue',
  '#studyStatsMastered',
  '#timeModuleScoreVal',
  '#studyModuleScoreVal',
  '#healthModuleScoreVal',
  '#financeModuleScoreVal',
  '#mindsetModuleScoreVal',
  '#lifePulseStrip .font-extrabold',
  '#budgetLegendGrid .font-extrabold',
  '#budgetUsageBadge',
  '[data-countup]',
  '.text-lg.font-extrabold',
  '.text-xl.font-extrabold',
  '.text-2xl.font-extrabold',
  '.text-3xl.font-extrabold',
].join(',');

function animateSingleTextNodeCountUp(el, textNode, duration = 950) {
  if (el._countUpRaf) {
    cancelAnimationFrame(el._countUpRaf);
    el._countUpRaf = null;
    if (el._countUpOriginal !== undefined) {
      textNode.nodeValue = el._countUpOriginal;
    }
  }
  const original = textNode.nodeValue || '';
  el._countUpOriginal = original;
  // Match Vietnamese thousand-grouped ints (1.250.000), decimals (12.5), or plain ints (40)
  const tokenRegex = /\d{1,3}(?:\.\d{3})+(?!\d)|\d+(?:\.\d+)?/g;
  const matches = [...original.matchAll(tokenRegex)];
  if (matches.length === 0) return;

  const parts = [];
  let lastIdx = 0;
  let hasNonZero = false;

  matches.forEach((m) => {
    if (m.index > lastIdx) {
      parts.push({ isNum: false, text: original.slice(lastIdx, m.index) });
    }
    const raw = m[0];
    const isGroupedInt = /^\d{1,3}(?:\.\d{3})+$/.test(raw);
    const decimals = !isGroupedInt && raw.includes('.') ? raw.split('.')[1].length : 0;
    const targetVal = isGroupedInt ? parseInt(raw.replace(/\./g, ''), 10) : parseFloat(raw);
    if (targetVal > 0) hasNonZero = true;
    parts.push({ isNum: true, targetVal, isGroupedInt, decimals, raw });
    lastIdx = m.index + raw.length;
  });
  if (lastIdx < original.length) {
    parts.push({ isNum: false, text: original.slice(lastIdx) });
  }
  if (!hasNonZero) return;

  const startTime = performance.now();
  const formatPart = (p, ease) => {
    if (!p.isNum) return p.text;
    const cur = p.targetVal * ease;
    if (p.isGroupedInt) return Math.round(cur).toLocaleString('vi-VN');
    if (p.decimals > 0) return cur.toFixed(p.decimals);
    return String(Math.round(cur));
  };

  // Start from 0 immediately
  textNode.nodeValue = parts.map((p) => formatPart(p, 0)).join('');

  const step = (now) => {
    const progress = Math.min(1, (now - startTime) / duration);
    const ease = 1 - Math.pow(1 - progress, 3);
    if (progress >= 1) {
      textNode.nodeValue = original;
      el._countUpRaf = null;
      delete el._countUpOriginal;
      return;
    }
    textNode.nodeValue = parts.map((p) => formatPart(p, ease)).join('');
    el._countUpRaf = requestAnimationFrame(step);
  };
  el._countUpRaf = requestAnimationFrame(step);
}

function runCountUpOnElement(el, duration) {
  if (!el || !el.isConnected || el.offsetParent === null) return;
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = el.childNodes[i];
    if (child.nodeType === 3 && /\d/.test(child.nodeValue || '')) {
      animateSingleTextNodeCountUp(el, child, duration);
      break;
    }
  }
}

function animateCountUpElements(rootEl, duration = 950) {
  const scope = rootEl || document;
  if (!scope || !scope.querySelectorAll) return;
  if (scope._countUpObserver) {
    try { scope._countUpObserver.disconnect(); } catch (_) {}
    scope._countUpObserver = null;
  }

  const skipIds = new Set(['headerLiveClock', 'focusTimeDisplay', 'zenTimeDisplay']);
  const nodes = Array.from(scope.querySelectorAll(COUNTUP_SELECTOR)).filter((el) => {
    if (skipIds.has(el.id) || el.hasAttribute('data-live-timer') || el.closest('[data-live-timer]')) return false;
    if (el.hasAttribute('data-count-target') || el.closest('[data-count-target]')) return false;
    if (el.offsetParent === null) return false;
    return true;
  });
  if (!nodes.length) return;

  if (typeof IntersectionObserver === 'undefined') {
    nodes.forEach((el) => runCountUpOnElement(el, duration));
    return;
  }

  const obs = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        obs.unobserve(el);
        runCountUpOnElement(el, duration);
      });
    },
    { threshold: 0.1 }
  );
  scope._countUpObserver = obs;
  nodes.forEach((el) => obs.observe(el));
}

// ============================================================================
// TIME MANAGEMENT VARIATION CHART + UNIFIED CHART DAY DETAIL DRILL-DOWN MODAL
// ============================================================================
const TIME_TREND_STORAGE_KEY = 'kano_sv_time_trend_v1';
let timeTrendChart = null;
let timeTrendState = { events: [] };

function getTimeTrendTodayStr() {
  if (typeof getOffsetDateStr === 'function') return getOffsetDateStr(0);
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function loadTimeTrendState() {
  try {
    const raw = localStorage.getItem(TIME_TREND_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && Array.isArray(parsed.events)) {
      timeTrendState = { events: parsed.events };
      return;
    }
  } catch (_) {}
  timeTrendState = { events: [] };
}

function saveTimeTrendState() {
  try {
    localStorage.setItem(TIME_TREND_STORAGE_KEY, JSON.stringify(timeTrendState));
  } catch (_) {}
}

function computeTimeTrendNetScore() {
  loadTimeTrendState();
  const evs = timeTrendState.events || [];
  if (evs.length === 0) {
    return typeof getModuleScore === 'function' ? Number(getModuleScore('time')) || 0 : 0;
  }
  return Math.max(-100, Math.min(100, Number(evs[evs.length - 1].score) || 0));
}

function recordTimeTrendEvent(label, delta, impact = 'positive', detail = '', category = 'perf') {
  loadTimeTrendState();
  const cur = timeTrendState.events.length
    ? Number(timeTrendState.events[timeTrendState.events.length - 1].score) || 0
    : 0;
  const d = Number(delta) || 0;
  const nextScore = Math.max(-100, Math.min(100, cur + d));
  const now = new Date();
  const date = getTimeTrendTodayStr();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  timeTrendState.events.push({
    id: `tt_${now.getTime()}_${Math.random().toString(36).slice(2, 5)}`,
    date,
    time,
    timestamp: now.getTime(),
    label: String(label || 'Cập nhật công việc').slice(0, 80),
    detail: String(detail || '').slice(0, 80),
    delta: d,
    score: nextScore,
    impact: impact === 'negative' ? 'negative' : 'positive',
    category: String(category || 'perf'),
  });
  if (timeTrendState.events.length > 120) {
    timeTrendState.events = timeTrendState.events.slice(-120);
  }
  saveTimeTrendState();
}
window.recordTimeTrendEvent = recordTimeTrendEvent;

function clearTimeTrendHistory() {
  timeTrendState = { events: [] };
  saveTimeTrendState();
  renderTimeTrendSection();
  if (typeof showToast === 'function') showToast('Đã xóa biểu đồ biến động thời gian.');
}
window.clearTimeTrendHistory = clearTimeTrendHistory;

function buildFinanceStyleScorePoints(rawEvents, fallbackScore = 0, fallbackEmptyDetail = '') {
  const today = getTimeTrendTodayStr();
  const sorted = (Array.isArray(rawEvents) ? rawEvents : [])
    .filter((e) => e && typeof e === 'object')
    .map((e) => ({ ...e, date: e.date || today }))
    .sort((a, b) => {
      const dc = String(a.date).localeCompare(String(b.date));
      if (dc !== 0) return dc;
      return (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0) || String(a.time || '').localeCompare(String(b.time || ''));
    });

  const seenXDates = new Set();
  const points = [
    {
      label: 'Khởi đầu',
      fullDateTime: '',
      score: 0,
      delta: 0,
      title: 'Mốc khởi đầu',
      detail: '',
      type: 'start',
      date: '',
    },
  ];

  if (sorted.length === 0) {
    if (fallbackScore !== 0) {
      points.push({
        label: typeof formatShortDate === 'function' ? formatShortDate(today) : today,
        fullDateTime: today.split('-').reverse().join('/'),
        score: Math.max(-100, Math.min(100, Number(fallbackScore) || 0)),
        delta: Number(fallbackScore) || 0,
        title: 'Trạng thái hiện tại',
        detail: fallbackEmptyDetail,
        type: fallbackScore >= 0 ? 'positive' : 'negative',
        date: today,
      });
    }
    return points;
  }

  sorted.forEach((ev, idx) => {
    const dStr = ev.date || today;
    const isPast = dStr < today;
    const nextDate = sorted[idx + 1]?.date || '';
    const datePart = dStr.split('-').reverse().join('/');
    const fullDt = ev.time ? `${datePart} · ${ev.time}` : datePart;

    if (isPast) {
      if (nextDate !== dStr) {
        const xLbl = seenXDates.has(dStr) ? '' : (typeof formatShortDate === 'function' ? formatShortDate(dStr) : dStr);
        seenXDates.add(dStr);
        points.push({
          label: xLbl,
          fullDateTime: fullDt,
          score: Math.max(-100, Math.min(100, Number(ev.score) || 0)),
          delta: Number(ev.delta) || 0,
          title: 'Cuối ngày',
          detail: ev.detail || '',
          type: 'closing',
          date: dStr,
        });
      }
      return;
    }

    let xLbl = '';
    if (!seenXDates.has(dStr)) {
      seenXDates.add(dStr);
      xLbl = typeof formatShortDate === 'function' ? formatShortDate(dStr) : dStr;
    }
    const isNeg = ev.impact === 'negative' || ev.impact === 'harmful' || ev.impact === 'distraction' || (Number(ev.delta) || 0) < 0;
    points.push({
      label: xLbl,
      fullDateTime: fullDt,
      score: Math.max(-100, Math.min(100, Number(ev.score) || 0)),
      delta: Number(ev.delta) || 0,
      title: ev.label || 'Hoạt động',
      detail: ev.detail || '',
      type: isNeg ? 'negative' : 'positive',
      date: dStr,
    });
  });

  return points;
}
window.buildFinanceStyleScorePoints = buildFinanceStyleScorePoints;

function renderTimeTrendSection() {
  const wrap = document.getElementById('timeTrendChartContainer');
  if (!wrap) return;
  loadTimeTrendState();

  const evs = timeTrendState.events || [];
  const netScore = computeTimeTrendNetScore();
  const posCount = evs.filter((e) => e.impact !== 'negative').length;
  const negCount = evs.filter((e) => e.impact === 'negative').length;

  const badgeCls =
    netScore >= 60
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : netScore >= 0
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-rose-50 text-rose-800 border-rose-200';

  wrap.innerHTML = `
    <div class="p-4 sm:p-5 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-3">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div class="flex items-center gap-2 flex-wrap">
          <h3 class="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
            <i data-lucide="${netScore >= 0 ? 'trending-up' : 'trending-down'}" class="w-4 h-4 ${netScore >= 0 ? 'text-emerald-600' : 'text-rose-600'}"></i>
            Biểu đồ biến động quản lý thời gian
          </h3>
          <span class="kano-help-tip">
            <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả biểu đồ thời gian" aria-expanded="false">?</button>
            <span class="kano-help-tip-popover" role="tooltip">Tự động đi lên khi bạn thêm/hoàn thành việc <strong>Sống còn · Tích lũy · Đột phá</strong> và đi xuống khi phát sinh việc <strong>Bận rộn ảo / Phản tác dụng</strong>. Bấm vào nét của ngày bất kỳ để xem chi tiết hoạt động ngày đó.</span>
          </span>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <span id="timeChartCurrentScoreBadge" class="px-2.5 py-1 rounded-xl text-xs font-extrabold tabular-nums border ${badgeCls}">
            Điểm: ${netScore}/100${posCount > 0 ? ` · ${posCount} tích cực` : ''}${negCount > 0 ? ` · ${negCount} cảnh báo` : ''}
          </span>
          ${
            evs.length > 0
              ? `<button type="button" onclick="clearTimeTrendHistory()" title="Xóa biểu đồ biến động thời gian"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 text-[11px] font-bold transition">
                  <i data-lucide="trash-2" class="w-3 h-3"></i>
                  <span>Xóa biểu đồ</span>
                </button>`
              : ''
          }
        </div>
      </div>
      <div class="relative w-full" style="height: clamp(240px, 34vh, 320px);">
        <canvas id="timeTrendCanvas"></canvas>
      </div>
    </div>
  `;

  if (typeof lucide !== 'undefined') lucide.createIcons();
  requestAnimationFrame(() => renderTimeTrendChart(netScore));
}
window.renderTimeTrendSection = renderTimeTrendSection;

function renderTimeTrendChart(currentScore) {
  if (timeTrendChart) {
    timeTrendChart.destroy();
    timeTrendChart = null;
  }
  const canvas = document.getElementById('timeTrendCanvas');
  if (!canvas || typeof Chart === 'undefined') return;

  const points = buildFinanceStyleScorePoints(timeTrendState.events || [], currentScore, 'Chưa có biến động mới');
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
  timeTrendChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: points.map((p) => p.label),
      datasets: [
        {
          label: 'Điểm thời gian',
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
            p.type === 'positive' ? '#10b981' : p.type === 'negative' ? '#f43f5e' : '#94a3b8'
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
        const targetDate = p?.date || points.find((x) => x.date)?.date || getTimeTrendTodayStr();
        openChartDayDetailModal('time', targetDate);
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
              const p = points[item.dataIndex];
              if (!p) return '';
              const lines = [];
              if (p.type === 'positive' || p.type === 'negative') {
                const sign = p.delta >= 0 ? '+' : '';
                lines.push(` Biến động: ${sign}${p.delta}đ${p.detail ? ` · ${p.detail}` : ''}`);
              }
              lines.push(` Điểm thời gian: ${p.score}/100`);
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
                ? dark ? 'rgba(148, 163, 184, 0.45)' : 'rgba(100, 116, 139, 0.35)'
                : dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.18)',
          },
          ticks: {
            color: dark ? '#94a3b8' : '#64748b',
            font: { size: 10, weight: '600' },
            maxTicksLimit: 5,
            callback: (val) => `${val}đ`,
          },
        },
      },
    },
  });
}

function closeChartDayDetailModal() {
  const modal = document.getElementById('chartDayDetailModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}
window.closeChartDayDetailModal = closeChartDayDetailModal;

function openChartDayDetailModal(moduleType, dateStr) {
  const modal = document.getElementById('chartDayDetailModal');
  const badgeEl = document.getElementById('chartDayDetailBadge');
  const titleEl = document.getElementById('chartDayDetailTitle');
  const subEl = document.getElementById('chartDayDetailSub');
  const listEl = document.getElementById('chartDayDetailList');
  if (!modal || !listEl) return;

  const isoDate = dateStr || getTimeTrendTodayStr();
  const displayDate = isoDate.split('-').reverse().join('/');
  const moduleMeta = {
    time: { name: 'Quản lý thời gian', badgeCls: 'bg-blue-50 text-blue-700', icon: 'clock' },
    study: { name: 'Tự học chủ động', badgeCls: 'bg-indigo-50 text-indigo-700', icon: 'brain' },
    health: { name: 'Sức khỏe', badgeCls: 'bg-emerald-50 text-emerald-700', icon: 'heart-pulse' },
    finance: { name: 'Tài chính', badgeCls: 'bg-amber-50 text-amber-800', icon: 'wallet' },
  };
  const meta = moduleMeta[moduleType] || moduleMeta.time;

  if (badgeEl) {
    badgeEl.className = `inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold mb-1 ${meta.badgeCls}`;
    badgeEl.innerHTML = `<i data-lucide="${meta.icon}" class="w-3.5 h-3.5"></i><span>${meta.name}</span>`;
  }
  if (titleEl) titleEl.textContent = `Chi tiết hoạt động ngày ${displayDate}`;

  let items = [];
  let summaryText = '';

  if (moduleType === 'finance') {
    const allCats = typeof getAllFinanceCategories === 'function' ? getAllFinanceCategories() : {};
    const txs = (typeof financeState !== 'undefined' && Array.isArray(financeState.transactions) ? financeState.transactions : [])
      .filter((tx) => String(tx.date || '').slice(0, 10) === isoDate);
    let net = 0;
    items = txs.map((tx) => {
      const amt = Math.max(0, Number(tx.amount) || 0);
      const isInc = tx.type === 'income';
      net += isInc ? amt : -amt;
      const catName = allCats[tx.category]?.name || '';
      const ts = Number(tx.createdAt || tx.updatedAt);
      const timeStr = ts && !Number.isNaN(ts)
        ? `${String(new Date(ts).getHours()).padStart(2, '0')}:${String(new Date(ts).getMinutes()).padStart(2, '0')}`
        : '';
      return {
        time: timeStr,
        title: tx.title || (isInc ? 'Khoản thu' : 'Khoản chi'),
        detail: catName,
        valueText: `${isInc ? '+' : '-'}${typeof formatVnd === 'function' ? formatVnd(amt) : amt}`,
        positive: isInc,
      };
    });
    const netFmt = typeof formatVnd === 'function' ? formatVnd(Math.abs(net)) : Math.abs(net);
    summaryText = `${items.length} giao dịch · Biến động ròng: ${net >= 0 ? '+' : '-'}${netFmt}`;
  } else if (moduleType === 'time') {
    loadTimeTrendState();
    const evs = (timeTrendState.events || []).filter((e) => (e.date || getTimeTrendTodayStr()) === isoDate);
    let net = 0;
    items = evs.map((e) => {
      const d = Number(e.delta) || 0;
      net += d;
      return {
        time: e.time || '',
        title: e.label || 'Hoạt động thời gian',
        detail: e.detail || '',
        valueText: `${d >= 0 ? '+' : ''}${d}đ`,
        positive: e.impact !== 'negative' && d >= 0,
      };
    });
    summaryText = `${items.length} hoạt động · Biến động: ${net >= 0 ? '+' : ''}${net}đ`;
  } else if (moduleType === 'study') {
    if (typeof loadStudyTrendState === 'function') loadStudyTrendState();
    const hist = (typeof studyTrendState !== 'undefined' && Array.isArray(studyTrendState.history) ? studyTrendState.history : [])
      .filter((h) => (h.date || studyTrendState.date || getTimeTrendTodayStr()) === isoDate);
    let net = 0;
    items = hist.map((h) => {
      const d = Number(h.delta) || 0;
      net += d;
      return {
        time: h.time || '',
        title: h.label || 'Hoạt động tự học',
        detail: h.detail || '',
        valueText: `${d >= 0 ? '+' : ''}${d}đ`,
        positive: h.impact !== 'distraction' && d >= 0,
      };
    });
    summaryText = `${items.length} hoạt động tự học · Biến động: ${net >= 0 ? '+' : ''}${net}đ`;
  } else if (moduleType === 'health') {
    const today = getTimeTrendTodayStr();
    const pool = isoDate === (typeof healthState !== 'undefined' ? healthState.date : today)
      ? (Array.isArray(healthState?.history) ? healthState.history : [])
      : (Array.isArray(healthState?.dailyArchive?.[isoDate]) ? healthState.dailyArchive[isoDate] : []);
    let net = 0;
    items = pool.map((h) => {
      const d = Number(h.delta) || 0;
      net += d;
      return {
        time: h.time || '',
        title: h.label || 'Cập nhật sức khỏe',
        detail: h.detail || '',
        valueText: `${d >= 0 ? '+' : ''}${d}đ`,
        positive: h.impact !== 'harmful' && d >= 0,
      };
    });
    summaryText = `${items.length} ghi nhận sức khỏe · Biến động: ${net >= 0 ? '+' : ''}${net}đ`;
  }

  if (subEl) subEl.textContent = summaryText;

  if (items.length === 0) {
    listEl.innerHTML = `
      <div class="py-10 px-4 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">
        Chưa có hoạt động chi tiết nào được ghi nhận trong ngày ${escapeHtml(displayDate)}.
      </div>
    `;
  } else {
    listEl.innerHTML = items
      .slice()
      .reverse()
      .map(
        (it) => `
        <div class="p-3 rounded-xl border border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-3">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              ${it.time ? `<span class="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-500 tabular-nums">${escapeHtml(it.time)}</span>` : ''}
              <span class="text-xs sm:text-sm font-bold text-slate-800 break-words">${escapeHtml(it.title)}</span>
            </div>
            ${it.detail ? `<div class="text-[11px] text-slate-500 mt-0.5 truncate">${escapeHtml(it.detail)}</div>` : ''}
          </div>
          <span class="px-2 py-1 rounded-lg text-xs font-extrabold tabular-nums shrink-0 ${
            it.positive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
          }">${escapeHtml(it.valueText)}</span>
        </div>
      `
      )
      .join('');
  }

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}
window.openChartDayDetailModal = openChartDayDetailModal;
