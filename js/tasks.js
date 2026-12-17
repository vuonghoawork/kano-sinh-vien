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

  if (hrs >= 5 && hrs <= 80) {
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
    const text = info.state === 'over'
      ? `${formatTaskElapsed(elapsed)} (+${formatTaskElapsed(info.overSec)})`
      : formatTaskElapsed(elapsed);
    if (el.textContent !== text) el.textContent = text;

    const badge = el.closest('[data-task-timer-badge]');
    const labelEl = badge ? badge.querySelector('[data-task-timer-label]') : null;
    if (badge && badge.dataset.timerState !== info.state) {
      badge.dataset.timerState = info.state;
      badge.classList.remove('bg-blue-600', 'bg-amber-500', 'bg-rose-600');
      if (info.state === 'over') {
        badge.classList.add('bg-rose-600');
        if (labelEl) labelEl.textContent = 'Quá giờ';
      } else if (info.state === 'near') {
        badge.classList.add('bg-amber-500');
        if (labelEl) labelEl.textContent = 'Sắp hết giờ';
      } else {
        badge.classList.add('bg-blue-600');
        if (labelEl) labelEl.textContent = 'Đang thực hiện';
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

function renderCompactTaskRow(t) {
  const cat = KANO_CATEGORIES[t.category] || KANO_CATEGORIES.perf;
  const dl = getDeadlineMeta(t.deadline, t.completed);
  const isActive = Boolean(t.inProgress && !t.completed);
  return `
    <div class="hover-card bg-white rounded-xl border ${isActive ? 'task-card-active' : 'border-slate-200/80 hover:border-blue-300'} p-3 flex items-center justify-between gap-3 transition ${t.completed ? 'opacity-65' : ''}">
      <div class="flex items-start gap-2.5 min-w-0 flex-1">
        <label class="task-check-wrap shrink-0" title="Đánh dấu hoàn thành">
          <input type="checkbox" ${t.completed ? 'checked' : ''} onchange="toggleTaskComplete('${t.id}')"
            class="w-5 h-5 rounded text-blue-600 focus:ring-blue-500 cursor-pointer" />
        </label>
        <div class="min-w-0 flex-1">
          <p data-scroll-name class="text-sm font-semibold text-slate-800 leading-snug break-words ${t.completed ? 'line-through text-slate-400' : ''}">
            ${escapeHtml(t.title)}
          </p>
          ${t.content ? `<p class="task-content-text mt-0.5 text-xs text-slate-500 leading-snug whitespace-pre-line break-words">${escapeHtml(t.content)}</p>` : ''}
          <div class="flex flex-wrap items-center gap-1.5 mt-1.5">
            ${renderInProgressBadge(t)}
            <span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${cat.badgeBg}">${cat.name}</span>
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700">${t.hours}h</span>
            ${dl ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] border ${dl.cls}">${dl.label}</span>` : ''}
          </div>
          ${renderMustConsequenceBlock(t)}
          ${renderTaskPlanBlock(t)}
        </div>
      </div>
      <div class="hover-reveal-inline flex items-center gap-1 shrink-0">
        ${
          !t.completed
            ? `<button type="button" onclick="toggleTaskInProgress('${t.id}')" title="${isActive ? 'Tạm dừng thực hiện' : 'Chuyển sang Đang thực hiện'}"
                class="p-2 rounded-lg ${isActive ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-600 hover:bg-blue-100'} transition">
                <i data-lucide="${isActive ? 'pause' : 'play-circle'}" class="w-3.5 h-3.5"></i>
              </button>`
            : ''
        }
        <button type="button" onclick="startFocusForTask('${t.id}')" title="Chạy Deep Work ngay"
          class="p-2 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition">
          <i data-lucide="timer" class="w-3.5 h-3.5"></i>
        </button>
        <button type="button" onclick="openEditTaskModal('${t.id}')" title="Sửa"
          class="p-2 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition">
          <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
        </button>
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

function renderKanbanBoard() {
  // Never rebuild the board mid-drag (would destroy the live drop preview)
  if (kanbanDragState) return;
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
          return `
            <div data-task-id="${t.id}"
              class="task-card hover-card group bg-white rounded-xl border ${isActive ? 'task-card-active' : 'border-slate-200/80 hover:border-blue-300'} p-3 shadow-xs hover:shadow transition ${t.completed ? 'opacity-65' : ''}">
              <div class="flex items-start gap-2.5">
                <label class="task-check-wrap shrink-0" title="Đánh dấu hoàn thành" onmousedown="event.stopPropagation()">
                  <input type="checkbox" ${t.completed ? 'checked' : ''} onchange="toggleTaskComplete('${t.id}')"
                    class="w-5 h-5 rounded text-blue-600 focus:ring-blue-500 cursor-pointer" />
                </label>
                <div class="flex-1 min-w-0">
                  <p data-scroll-name class="text-sm font-semibold text-slate-800 leading-snug break-words ${t.completed ? 'line-through text-slate-400' : ''}">
                    ${escapeHtml(t.title)}
                  </p>
                  ${t.content ? `<p class="task-content-text mt-1 text-xs text-slate-500 leading-snug whitespace-pre-line break-words ${t.completed ? 'line-through opacity-70' : ''}">${escapeHtml(t.content)}</p>` : ''}
                  <div class="flex flex-wrap items-center gap-1.5 mt-2">
                    ${renderInProgressBadge(t)}
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700">
                      <i data-lucide="clock" class="w-3 h-3 text-slate-400"></i>
                      ${t.hours}h
                    </span>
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
                  title="Kéo để di chuyển hoặc sắp xếp nhiệm vụ" aria-label="Kéo để di chuyển nhiệm vụ"
                  class="kanban-drag-handle inline-flex items-center justify-center w-8 h-8 lg:w-5 lg:h-6 -mr-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-grab active:cursor-grabbing shrink-0 select-none">
                  <i data-lucide="grip-vertical" class="w-4 h-4 pointer-events-none"></i>
                </span>
              </div>
              <div class="hover-reveal-row mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5">
                <!-- Touch-friendly quick move category selector -->
                <select aria-label="Chuyển nhóm Kano" onchange="moveTaskToCategory('${t.id}', this.value)"
                  class="min-w-0 max-w-[104px] text-[11px] font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-1.5 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500/30">
                  ${moveOptions}
                </select>
                <div class="flex items-center gap-0.5 shrink-0">
                  ${
                    !t.completed
                      ? `<button type="button" onclick="toggleTaskInProgress('${t.id}')" title="${isActive ? 'Tạm dừng thực hiện' : 'Chuyển sang Đang thực hiện'}"
                          class="px-1.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition ${
                            isActive ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                          }">
                          <i data-lucide="${isActive ? 'pause' : 'play-circle'}" class="w-3.5 h-3.5"></i>
                          <span class="hidden xl:inline">${isActive ? 'Dừng' : 'Bắt đầu'}</span>
                        </button>`
                      : ''
                  }
                  <button type="button" onclick="startFocusForTask('${t.id}')" title="Chạy Deep Work ngay"
                    class="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 transition">
                    <i data-lucide="timer" class="w-3.5 h-3.5"></i>
                  </button>
                  ${showStudyBtn
              ? `<button type="button" onclick="openStudyLogForTask('${t.id}')" title="Ghi chép tự học"
                          class="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition">
                          <i data-lucide="brain" class="w-3.5 h-3.5"></i>
                        </button>`
              : ''
            }
                  <button type="button" onclick="openEditTaskModal('${t.id}')" title="Chỉnh sửa"
                    class="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition">
                    <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                  </button>
                  <button type="button" onclick="deleteTask('${t.id}')" title="Xóa"
                    class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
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
          <div class="flex flex-wrap items-center gap-1">
            <button type="button" onclick="adjustTaskDeadline('inline-deadline-${catId}', 'inline-dl-preview-${catId}', 'today')"
              class="px-2 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold">Hôm nay</button>
            <button type="button" onclick="adjustTaskDeadline('inline-deadline-${catId}', 'inline-dl-preview-${catId}', 'add', 1)"
              class="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[10px] font-bold">+1</button>
            <button type="button" onclick="adjustTaskDeadline('inline-deadline-${catId}', 'inline-dl-preview-${catId}', 'add', 5)"
              class="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[10px] font-bold">+5</button>
            <button type="button" onclick="adjustTaskDeadline('inline-deadline-${catId}', 'inline-dl-preview-${catId}', 'add', 7)"
              class="px-2 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10px] font-bold">+7</button>
            <button type="button" data-clear-for="inline-deadline-${catId}"
              onclick="adjustTaskDeadline('inline-deadline-${catId}', 'inline-dl-preview-${catId}', 'none')"
              class="hidden px-2 py-1 rounded-md bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 text-[10px] font-bold">× Bỏ</button>
            <span id="inline-dl-preview-${catId}" class="ml-auto text-[10px] font-bold text-slate-400">Không hạn</span>
          </div>
          ${
            catId === 'must'
              ? `<div id="inline-cons-wrap-must" class="consequence-surface p-2.5 rounded-lg bg-orange-50 border border-orange-200 text-orange-900 space-y-1.5 transition-colors">
                  <div class="flex items-center justify-between gap-1.5">
                    <span id="inline-cons-label-must" class="text-[10px] font-extrabold text-orange-800">⚠ Hậu quả nếu bỏ qua *</span>
                    <select id="inline-cons-level-must" onchange="syncInlineMustConsequenceTheme()" class="px-1.5 py-0.5 rounded border border-orange-200 bg-white text-[10px] font-bold text-orange-800">
                      <option value="medium">🟡 Trung bình</option>
                      <option value="high" selected>🟠 Nghiêm trọng</option>
                      <option value="critical">🔴 Rất nghiêm trọng</option>
                    </select>
                  </div>
                  <input type="text" id="inline-cons-must" required oninput="syncInlineMustSubmit()"
                    placeholder="Nhập hậu quả cụ thể để mở khóa nút Lưu..."
                    class="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-orange-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-orange-400/40" />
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
  let consequenceLevel = 'high';
  if (catId === 'must') {
    const consInp = document.getElementById('inline-cons-must');
    const lvlSel = document.getElementById('inline-cons-level-must');
    consequence = consInp ? consInp.value.trim() : '';
    consequenceLevel = lvlSel ? lvlSel.value : 'high';
    if (!consequence) {
      showToast('Hãy điền hậu quả nếu bỏ qua cho nhiệm vụ Sống còn!');
      return;
    }
  }

  tasks.unshift({
    id: 't_' + Date.now(),
    title,
    ...(content ? { content } : {}),
    hours,
    category: catId,
    deadline: dlEl.value || '',
    completed: false,
    ...(catId === 'must' ? { consequence, consequenceLevel } : {}),
  });
  saveTasks();
  openInlineFormCat = null;
  renderDashboard();
  showToast(`Đã thêm vào nhóm ${KANO_CATEGORIES[catId].name}`);
}

// ============================================================================
// KANBAN DRAG ENGINE (drag handle + live drop preview + FLIP shifting)
// ============================================================================
var kanbanDragState = null; // { taskId, card, placeholder, height }

function compareKanbanOrder(a, b) {
  if (Boolean(a.completed) !== Boolean(b.completed)) return a.completed ? 1 : -1;
  const ha = Number.isFinite(a.sortOrder);
  const hb = Number.isFinite(b.sortOrder);
  if (ha && hb && a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  if (ha !== hb) return ha ? 1 : -1; // Newly added (unsorted) tasks appear on top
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
    list.querySelectorAll('.task-card:not(.kanban-drag-source)').forEach((c) => cards.push(c));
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
  const card = e.currentTarget.closest('.task-card');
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
  const placeholder = document.createElement('div');
  placeholder.className = 'kanban-drop-placeholder';
  placeholder.style.height = `${card.offsetHeight}px`;
  kanbanDragState = { taskId, card, placeholder, height: card.offsetHeight };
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
  const cards = [...list.querySelectorAll('.task-card:not(.kanban-drag-source)')];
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
    const nextCard = next && next.classList.contains('task-card') ? next : null;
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
  const { taskId, placeholder } = kanbanDragState;

  // Visible order of the target column with the dragged task inserted at the preview slot
  const orderedIds = [];
  let inserted = false;
  if (list) {
    [...list.children].forEach((el) => {
      if (el === placeholder) {
        orderedIds.push(taskId);
        inserted = true;
      } else if (el.classList.contains('task-card') && !el.classList.contains('kanban-drag-source')) {
        const id = el.dataset.taskId;
        if (id && id !== taskId) orderedIds.push(id);
      }
    });
  }
  if (!inserted) orderedIds.push(taskId);

  cleanupKanbanDrag();
  reorderTaskInKanban(taskId, catId, orderedIds);
}

function reorderTaskInKanban(taskId, catId, orderedIds) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) {
    renderKanbanBoard();
    return;
  }
  const prevCat = task.category;
  const now = Date.now();
  task.category = catId;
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
  if (prevCat !== catId) {
    showToast(`Đã chuyển sang nhóm ${KANO_CATEGORIES[catId].name}`);
  }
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
  task.category = newCat;
  saveTasks();
  renderDashboard();
  showToast(`Đã chuyển sang nhóm ${KANO_CATEGORIES[newCat].name}`);
}

function toggleTaskInProgress(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;
  if (task.inProgress) {
    task.elapsedSec = getTaskElapsedSec(task);
    task.startedAt = null;
    task.inProgress = false;
  } else {
    task.inProgress = true;
    task.completed = false;
    task.startedAt = Date.now();
  }
  saveTasks();
  if (typeof triggerHaptic === 'function') triggerHaptic(12);
  renderDashboard();
  showToast(
    task.inProgress
      ? `Đang thực hiện: "${task.title}"`
      : `Đã tạm dừng (${formatTaskElapsed(task.elapsedSec || 0)}): "${task.title}"`
  );
}

function toggleTaskComplete(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;
  task.completed = !task.completed;
  if (task.completed && task.inProgress) {
    task.elapsedSec = getTaskElapsedSec(task);
    task.startedAt = null;
    task.inProgress = false;
  }
  saveTasks();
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
  const lvl = (typeof CONSEQUENCE_LEVELS !== 'undefined' && CONSEQUENCE_LEVELS[sel?.value]) || (typeof CONSEQUENCE_LEVELS !== 'undefined' ? CONSEQUENCE_LEVELS.high : null);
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
    if (sel) sel.className = `px-2 py-1 rounded-lg border bg-white text-[11px] font-bold ${lvl.selectCls}`;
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

function syncQuickPlanSection() {
  const title = document.getElementById('quickTaskTitle')?.value.trim() || '';
  const wrap = document.getElementById('quickPlanWrap');
  const list = document.getElementById('quickPlanStepsList');
  if (!wrap || !list) return;
  const show = title.length > 0;
  wrap.classList.toggle('hidden', !show);
  if (show && list.children.length === 0) {
    addPlanStepRow('quickPlanStepsList');
    addPlanStepRow('quickPlanStepsList');
  }
}

// Unified Add / Edit Task Modal
function openQuickAddModal() {
  const form = document.getElementById('quickAddForm');
  if (form) form.reset();
  document.getElementById('quickTaskId').value = '';
  document.getElementById('quickTaskHours').value = 2;
  document.getElementById('quickTaskCategory').value = 'perf';
  document.getElementById('quickTaskDeadline').value = '';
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
  document.getElementById('quickTaskHours').value = task.hours;
  document.getElementById('quickTaskDeadline').value = task.deadline || '';
  document.getElementById('quickTaskCategory').value = task.category;
  const consInp = document.getElementById('quickTaskConsequence');
  const consLvl = document.getElementById('quickConsequenceLevel');
  if (consInp) consInp.value = task.consequence || '';
  if (consLvl) consLvl.value = task.consequenceLevel || 'high';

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
  const deadline = document.getElementById('quickTaskDeadline').value || '';
  const category = document.getElementById('quickTaskCategory').value;
  const consequence = document.getElementById('quickTaskConsequence')?.value.trim() || '';
  const consequenceLevel = document.getElementById('quickConsequenceLevel')?.value || 'high';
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
    task.updatedAt = Date.now();
    task.hours = hours;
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
    showToast('Đã cập nhật công việc');
    return;
  }

  tasks.unshift({
    id: 't_' + Date.now(),
    title,
    ...(content ? { content } : {}),
    hours,
    category,
    deadline,
    completed: false,
    ...(steps.length > 0 ? { steps } : {}),
    ...(category === 'must' ? { consequence, consequenceLevel } : {}),
  });
  saveTasks();
  e.target.reset();
  document.getElementById('quickTaskId').value = '';
  document.getElementById('quickTaskHours').value = 2;
  const list = document.getElementById('quickPlanStepsList');
  if (list) list.innerHTML = '';
  syncQuickPlanSection();
  syncQuickConsequenceUI();
  closeQuickAddModal();
  renderDashboard();
  showToast(`Đã thêm vào nhóm ${KANO_CATEGORIES[category].name}`);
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
  if (val >= 5 && val <= 100) {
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
