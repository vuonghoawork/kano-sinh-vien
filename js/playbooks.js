// ============================================================================
// KANO SINH VIÊN — REPEATABLE STUDENT OS (LOOPS + 1-CLICK PLAYBOOKS + SHARE)
// Connects Kanban, TKB/Exams, Study 1-3-7-14d, Flashcards, Academic Toolkit,
// Finance Toolkit, Student Jobs & CV Studio, and Team Work into repeatable flows.
// ============================================================================
(function () {
  'use strict';

  const PLAYBOOKS_KEY = 'kano_sv_playbooks_v1';

  const BUILTIN_PLAYBOOKS = [
    {
      id: 'pb_exam_sprint',
      name: 'Ôn thi cấp tốc 7 ngày',
      recurrence: 'Trước mỗi kỳ thi',
      icon: 'flame',
      color: '#f97316',
      desc: 'Biến lịch thi & đề cương thành lộ trình ôn 7–3–1 ngày + Flashcard Active Recall.',
      steps: [
        { id: 's1', title: 'Kiểm tra môn thi sắp tới trong Lịch thi', action: 'tab:exams', btn: 'Mở Lịch thi' },
        { id: 's2', title: 'Dán đề cương vào Trợ lý Giải đề cương đúng cấu trúc môn', action: 'acad:outline', btn: 'Mở Giải đề cương' },
        { id: 's3', title: 'Luyện thẻ Flashcard AI (Active Recall) để chống quên', action: 'scroll:#studyAiFlashcardsSection|tab:study', btn: 'Luyện Flashcard' },
        { id: 's4', title: 'Đẩy lịch ôn nước rút sát ngày thi vào Kanban', action: 'acad:revision', btn: 'Mở Lịch ôn thi' },
      ],
    },
    {
      id: 'pb_group_essay',
      name: 'Chạy Đồ án / Tiểu luận Nhóm A–Z',
      recurrence: 'Mỗi môn có bài nhóm',
      icon: 'users',
      color: '#4f46e5',
      desc: 'Chia việc từ tin nhắn Zalo, làm tiểu luận chuẩn trích dẫn & chốt % đóng góp cuối kỳ.',
      steps: [
        { id: 's1', title: 'Dán tin nhắn giao việc để tách đầu việc & deadline thành viên', action: 'scroll:#teamWorkToolkitContainer|tab:dashboard', btn: 'Mở Chia việc nhóm' },
        { id: 's2', title: 'Lập khung tiểu luận & tạo danh mục trích dẫn APA/IEEE/TCVN', action: 'acad:essay', btn: 'Mở Tiểu luận & Trích dẫn' },
        { id: 's3', title: 'Copy tin nhắn tự động nhắc deadline gửi nhóm Zalo/Messenger', action: 'scroll:#teamWorkToolkitContainer|tab:dashboard', btn: 'Nhắc deadline nhóm' },
        { id: 's4', title: 'Xuất bảng đánh giá % đóng góp cuối kỳ nộp giảng viên', action: 'scroll:#teamWorkToolkitContainer|tab:dashboard', btn: 'Xuất bảng đánh giá' },
      ],
    },
    {
      id: 'pb_job_hunt',
      name: 'Săn việc làm & Tạo CV an toàn',
      recurrence: 'Hàng tuần / Khi tìm việc',
      icon: 'briefcase',
      color: '#2563eb',
      desc: 'Lọc việc gần trường/trọ, quét hội nhóm chống lừa đảo, khớp TKB & xuất CV A4.',
      steps: [
        { id: 's1', title: 'Bật vị trí / chọn mốc Trường–Trọ & lọc lương tối thiểu', action: 'jobs:feed', btn: 'Mở Bảng tin việc làm' },
        { id: 's2', title: 'Quét tin tuyển dụng hội nhóm Facebook/Zalo lọc lừa đảo', action: 'jobs:scanner', btn: 'Mở Quét hội nhóm' },
        { id: 's3', title: 'Dùng AI soi độ an toàn & đối chiếu ca làm với TKB', action: 'jobs:ai', btn: 'Mở AI Soi tin' },
        { id: 's4', title: 'Tạo CV khớp vị trí trong Kano CV Studio & xuất PDF A4', action: 'jobs:cv', btn: 'Mở Kano CV Studio' },
      ],
    },
    {
      id: 'pb_finance_close',
      name: 'Chốt tài chính đầu tháng & cuối ngày',
      recurrence: 'Đầu tháng / Hàng ngày',
      icon: 'wallet',
      color: '#059669',
      desc: 'Chia tiền phòng trọ/ăn nhóm, đặt hạn mức & theo dõi ngưỡng chi ngày an toàn.',
      steps: [
        { id: 's1', title: 'Chia tiền phòng trọ (Điện/Nước/WiFi) hoặc tiền ăn nhóm', action: 'fin:split', btn: 'Mở Chia tiền' },
        { id: 's2', title: 'Kiểm tra Ngưỡng chi ngày an toàn & hạn mức tháng', action: 'fin:guard', btn: 'Xem Chi ngày' },
        { id: 's3', title: 'Dán tin nhắn biến động số dư để tự ghi sổ giao dịch', action: 'fin:parser', btn: 'Bắt chuyển khoản' },
      ],
    },
    {
      id: 'pb_active_study_60',
      name: 'Tự học chủ động 60 phút (Active Recall)',
      recurrence: 'Mỗi phiên học',
      icon: 'brain',
      color: '#7c3aed',
      desc: 'Loại bỏ bận rộn ảo: Checklist 60s → Deep Work → Lật thẻ Flashcard → Lịch ôn 1–3–7–14d.',
      steps: [
        { id: 's1', title: 'Tick đủ 4/4 mục Checklist 60 giây chống Bận rộn ảo', action: 'scroll:#preStudyProgress|tab:study', btn: 'Mở Checklist 60s' },
        { id: 's2', title: 'Luyện 5–8 thẻ Flashcard AI theo phương pháp Active Recall', action: 'scroll:#studyAiFlashcardsSection|tab:study', btn: 'Luyện Flashcard' },
        { id: 's3', title: 'Ôn các chủ đề đến hạn trong Lịch ôn tập ngắt quãng', action: 'scroll:#studyLogsList|tab:study', btn: 'Mở Lịch ôn' },
        { id: 's4', title: 'Kiểm tra Biểu đồ biến động tự học hôm nay', action: 'scroll:#studyTrendChartContainer|tab:study', btn: 'Xem Biểu đồ' },
      ],
    },
    {
      id: 'pb_health_energy',
      name: 'Tối ưu Sức khỏe & Năng lượng học tập',
      recurrence: 'Hàng ngày',
      icon: 'heart-pulse',
      color: '#e11d48',
      desc: 'Giữ thể chất bền bỉ để học sâu: Giấc ngủ · Nước uống · Vận động · Chặn thói quen gây hại.',
      steps: [
        { id: 's1', title: 'Cập nhật giấc ngủ, nước uống & vận động trong Sức khỏe', action: 'tab:health', btn: 'Mở Sức khỏe' },
        { id: 's2', title: 'Kiểm tra Biểu đồ biến động sức khỏe & giảm mục gây hại', action: 'tab:health', btn: 'Xem Biểu đồ' },
        { id: 's3', title: 'Ghi nhanh Nhật ký sinh hoạt trong ngày để tối ưu giờ vàng', action: 'tab:dailylog', btn: 'Mở Nhật ký ngày' },
      ],
    },
    {
      id: 'pb_csuite_board_meeting',
      name: 'Rà soát toàn diện 5 trục Radar Kano',
      recurrence: 'Đầu tuần / Cuối tuần',
      icon: 'radar',
      color: '#0284c7',
      desc: 'Cân bằng đồng bộ 5 trục Radar: Thời gian → Tự học → Thể chất → Tài chính → Kỷ luật.',
      steps: [
        { id: 's1', title: '[Thời gian] Chốt 3 mục tiêu trọng tâm & cân đối tỷ lệ 40-40-20 trên Kanban', action: 'scroll:#kanbanBoard|tab:dashboard', btn: 'Mở Thời gian' },
        { id: 's2', title: '[Tự học] Xử lý mục đến hạn, luyện Flashcard AI & đề cương', action: 'tab:study', btn: 'Mở Tự học' },
        { id: 's3', title: '[Thể chất] Cập nhật giấc ngủ, nước uống, vận động & hạn chế thói quen xấu', action: 'tab:health', btn: 'Mở Sức khỏe' },
        { id: 's4', title: '[Tài chính & Kỷ luật] Soi ngưỡng chi ngày an toàn & hoàn thành thói quen / phản tư', action: 'fin:guard', btn: 'Mở Tài chính' },
      ],
    },
    {
      id: 'pb_weekly_radar',
      name: 'Tổng kết tuần & Nâng điểm Radar Kano',
      recurrence: 'Chủ Nhật (10p)',
      icon: 'compass',
      color: '#0d9488',
      desc: 'Soi 5 trục Radar Kano, chốt tiến độ nhóm, phản tư 2 phút và nạp 3 ưu tiên tuần tới.',
      steps: [
        { id: 's1', title: 'Xem 5 trục Radar Kano & tìm trục điểm thấp nhất tuần này', action: 'tab:progress', btn: 'Mở Tiến độ' },
        { id: 's2', title: 'Rà soát & nhắc deadline thành viên trong Làm việc nhóm', action: 'scroll:#teamWorkToolkitContainer|tab:dashboard', btn: 'Mở Việc nhóm' },
        { id: 's3', title: 'Viết Phản tư 2 phút & chốt thói quen tuần mới', action: 'tab:mindset', btn: 'Mở Tư duy' },
        { id: 's4', title: 'Sắp xếp lại 3 việc Sống còn & Tích lũy cho tuần tới trên Kanban', action: 'scroll:#kanbanBoard|tab:dashboard', btn: 'Mở Kanban' },
      ],
    },
  ];

  const TAB_CONTEXT_PLAYBOOK = {
    study: { pbId: 'pb_active_study_60', hint: 'Chạy quy trình Tự học chủ động 60p (Checklist → Flashcard → Lịch ôn)' },
    exams: { pbId: 'pb_exam_sprint', hint: 'Sắp thi? Chạy quy trình Ôn thi cấp tốc 7 ngày (Đề cương → Flashcard → Kanban)' },
    health: { pbId: 'pb_health_energy', hint: 'Chạy quy trình Tối ưu Sức khỏe & Năng lượng học tập trong 2 phút' },
    finance: { pbId: 'pb_finance_close', hint: 'Chạy quy trình Chốt tài chính (Chia phòng/nhóm → Ngưỡng ngày → Bắt chuyển khoản)' },
    jobs: { pbId: 'pb_job_hunt', hint: 'Chạy quy trình Săn việc an toàn (Lọc gần trường → Quét nhóm → Tạo CV A4)' },
    mindset: { pbId: 'pb_weekly_radar', hint: 'Chạy quy trình Tổng kết tuần & Nâng điểm Radar Kano' },
    progress: { pbId: 'pb_weekly_radar', hint: 'Chạy quy trình Tổng kết tuần dựa trên 5 trục Radar Kano' },
  };
  let dismissedContextStrip = false;

  let pbState = {
    collapsed: false,
    activeView: 'csuite', // 'csuite' | 'loops' | 'playbooks' | 'share'
    loopTab: 'daily', // 'daily' | 'weekly' | 'semester'
    dailyDate: '',
    dailyDone: {},
    weeklyKey: '',
    weeklyDone: {},
    activePlaybookId: '',
    playbookProgress: {}, // { [pbId]: { [stepId]: true } }
    customPlaybooks: [],
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayIso() {
    if (typeof getOffsetDateStr === 'function') return getOffsetDateStr(0);
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function currentWeekKey() {
    const d = new Date();
    const first = new Date(d.getFullYear(), 0, 1);
    const week = Math.ceil(((d - first) / 86400000 + first.getDay() + 1) / 7);
    return `${d.getFullYear()}-W${week}`;
  }

  function toast(msg, type = 'info') {
    if (typeof showToast === 'function') showToast(msg, type);
  }

  function loadPbState() {
    const today = todayIso();
    const wk = currentWeekKey();
    try {
      const raw = localStorage.getItem(PLAYBOOKS_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          pbState = {
            ...pbState,
            ...p,
            customPlaybooks: Array.isArray(p.customPlaybooks) ? p.customPlaybooks : [],
            playbookProgress: p.playbookProgress && typeof p.playbookProgress === 'object' ? p.playbookProgress : {},
          };
        }
      }
    } catch (_) {}
    if (pbState.dailyDate !== today) {
      pbState.dailyDate = today;
      pbState.dailyDone = {};
    }
    if (pbState.weeklyKey !== wk) {
      pbState.weeklyKey = wk;
      pbState.weeklyDone = {};
    }
  }

  function savePbState() {
    try {
      localStorage.setItem(PLAYBOOKS_KEY, JSON.stringify(pbState));
    } catch (_) {}
  }

  function getAllPlaybooks() {
    return [...BUILTIN_PLAYBOOKS, ...(pbState.customPlaybooks || [])];
  }

  function getLivePulseMetrics() {
    const pendingTasks = typeof tasks !== 'undefined' && Array.isArray(tasks) ? tasks.filter((t) => !t.completed).length : 0;
    const dueStudy = typeof studyLogs !== 'undefined' && Array.isArray(studyLogs)
      ? studyLogs.filter((l) => !l.mastered && l.nextReviewDate && l.nextReviewDate <= todayIso()).length
      : 0;
    let upcomingExams14 = 0;
    try {
      const rawEx = localStorage.getItem('kano_sv_exams_v1');
      const parsed = rawEx ? JSON.parse(rawEx) : null;
      if (parsed && parsed.semesters) {
        const now = new Date();
        const mid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        Object.values(parsed.semesters).forEach((s) => {
          (s?.rows || []).forEach((r) => {
            const m = String(r.examDate || '').match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})$/);
            if (!m) return;
            const diff = Math.round((new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime() - mid) / 86400000);
            if (diff >= 0 && diff <= 14) upcomingExams14++;
          });
        });
      }
    } catch (_) {}
    const finScore = typeof getModuleScore === 'function' ? getModuleScore('finance') : 0;
    const healthScore = typeof getModuleScore === 'function' ? getModuleScore('health') : 0;
    const studyScore = typeof getModuleScore === 'function' ? getModuleScore('study') : 0;
    const timeScore = typeof getModuleScore === 'function' ? getModuleScore('time') : 0;
    const disciplineScore = typeof getModuleScore === 'function' ? getModuleScore('discipline') : 0;
    const masteredStudy = typeof studyLogs !== 'undefined' && Array.isArray(studyLogs)
      ? studyLogs.filter((l) => l.mastered).length
      : 0;
    let todayExpense = 0;
    let monthlyBudget = 3500000;
    try {
      if (typeof financeState !== 'undefined' && financeState) {
        monthlyBudget = Number(financeState.monthlyBudget) || 3500000;
        const t = todayIso();
        todayExpense = (financeState.transactions || [])
          .filter((tx) => tx && tx.type === 'expense' && String(tx.date || '') === t)
          .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);
      }
    } catch (_) {}
    let savedJobsCount = 0;
    try {
      const sjRaw = localStorage.getItem('kano_sv_student_jobs_v1');
      if (sjRaw) savedJobsCount = (JSON.parse(sjRaw) || []).length;
    } catch (_) {}
    let reservesScore = 0;
    let reservesVaultCount = 0;
    let reservesFund = 0;
    try {
      const resRaw = localStorage.getItem('kano_sv_reserves_v1');
      const resObj = resRaw ? JSON.parse(resRaw) : null;
      if (resObj && typeof resObj === 'object') {
        reservesFund = Math.max(0, Number(resObj.emergencyFund) || 0);
        const target = Math.max(500000, Number(resObj.emergencyTarget) || 5000000);
        reservesVaultCount = Array.isArray(resObj.vaultItems) ? resObj.vaultItems.length : 0;
        const fundPts = Math.min(45, Math.round((reservesFund / target) * 45));
        const vaultPts = Math.min(25, reservesVaultCount * 6);
        const backupPts = resObj.lastBackupAt ? 30 : 0;
        reservesScore = Math.min(100, fundPts + vaultPts + backupPts);
      }
    } catch (_) {}
    return { pendingTasks, dueStudy, upcomingExams14, finScore, healthScore, studyScore, timeScore, disciplineScore, masteredStudy, todayExpense, monthlyBudget, savedJobsCount, reservesScore, reservesVaultCount, reservesFund };
  }

  function kanoScrollAndHighlight(targetOrSelector, opts = {}) {
    if (typeof targetOrSelector === 'string') {
      if (targetOrSelector === '#preStudyProgress' && typeof window.togglePreStudyChecklist === 'function') window.togglePreStudyChecklist(true);
      if (targetOrSelector === '#studyAiFlashcardsSection' && typeof window.toggleStudyFcCollapsed === 'function') window.toggleStudyFcCollapsed(false);
      if (targetOrSelector === '#academicToolkitContainer' && typeof window.stkToggleAcadCollapsed === 'function') window.stkToggleAcadCollapsed(false);
      if (targetOrSelector === '#teamWorkToolkitContainer' && typeof window.stkToggleTeamCollapsed === 'function') window.stkToggleTeamCollapsed(false);
      if (targetOrSelector === '#financeSmartToolkitContainer' && typeof window.stkToggleFinCollapsed === 'function') window.stkToggleFinCollapsed(false);
    }
    const raw = typeof targetOrSelector === 'string' ? document.querySelector(targetOrSelector) : targetOrSelector;
    if (!raw) return;
    let card = raw;
    if (!raw.matches('.rounded-2xl, .rounded-xl')) {
      const innerCard = raw.querySelector(':scope > .rounded-2xl, :scope > section, :scope > .rounded-xl');
      const parentCard = raw.closest('.rounded-2xl');
      card = innerCard || parentCard || raw;
    }
    if (opts.color) {
      card.style.setProperty('--kano-ring-color', opts.color);
    } else {
      card.style.removeProperty('--kano-ring-color');
    }
    if (opts.scroll !== false) {
      try {
        card.scrollIntoView({ behavior: 'smooth', block: opts.block || 'center' });
      } catch (_) {}
    }
    if (card._kanoHighlightTimer) clearTimeout(card._kanoHighlightTimer);
    card.classList.remove('kano-focus-ring-highlight', 'study-target-pulse');
    void card.offsetWidth;
    card.classList.add('kano-focus-ring-highlight');
    card._kanoHighlightTimer = setTimeout(() => {
      card.classList.remove('kano-focus-ring-highlight');
      card.style.removeProperty('--kano-ring-color');
      card._kanoHighlightTimer = null;
    }, 2850);
    if (typeof triggerHaptic === 'function') triggerHaptic(8);
  }
  window.kanoScrollAndHighlight = kanoScrollAndHighlight;

  function runPlaybookAction(actionStr, accentColor = '') {
    const act = String(actionStr || '');
    if (!act) return;
    const hlOpts = accentColor ? { color: accentColor } : {};
    if (act.startsWith('tab:')) {
      const t = act.slice(4);
      if (typeof switchTab === 'function') switchTab(t);
      setTimeout(() => {
        const panel = document.getElementById(`tab-${t}`);
        const firstCard = panel?.querySelector('.rounded-2xl');
        if (firstCard) kanoScrollAndHighlight(firstCard, { block: 'start', ...hlOpts });
      }, 150);
      return;
    }
    if (act.startsWith('acad:')) {
      const sub = act.slice(5);
      if (typeof switchTab === 'function') switchTab('study');
      if (typeof window.stkSetAcadTab === 'function') window.stkSetAcadTab(sub);
      setTimeout(() => kanoScrollAndHighlight('#academicToolkitContainer', { block: 'center', ...hlOpts }), 150);
      return;
    }
    if (act.startsWith('fin:')) {
      const sub = act.slice(4);
      if (typeof switchTab === 'function') switchTab('finance');
      if (typeof window.stkSetFinTab === 'function') window.stkSetFinTab(sub);
      setTimeout(() => kanoScrollAndHighlight('#financeSmartToolkitContainer', { block: 'center', ...hlOpts }), 150);
      return;
    }
    if (act.startsWith('jobs:')) {
      const sub = act.slice(5);
      if (typeof switchTab === 'function') switchTab('jobs');
      if (typeof window.setStudentJobsSubTab === 'function') window.setStudentJobsSubTab(sub);
      setTimeout(() => kanoScrollAndHighlight('#studentJobsContainer', { block: 'start', ...hlOpts }), 160);
      return;
    }
    if (act.startsWith('scroll:')) {
      const [selPart, tabPart] = act.slice(7).split('|');
      if (tabPart && tabPart.startsWith('tab:') && typeof switchTab === 'function') {
        switchTab(tabPart.slice(4));
      }
      setTimeout(() => kanoScrollAndHighlight(selPart, { block: 'center', ...hlOpts }), 150);
    }
  }

  function renderActiveFlowBarHtml() {
    if (!pbState.activePlaybookId) return '';
    const pb = getAllPlaybooks().find((x) => x.id === pbState.activePlaybookId);
    if (!pb) return '';
    const prog = pbState.playbookProgress[pb.id] || {};
    const doneCount = pb.steps.filter((s) => prog[s.id]).length;
    const nextStep = pb.steps.find((s) => !prog[s.id]) || pb.steps[pb.steps.length - 1];
    const allDone = doneCount === pb.steps.length;

    return `
      <div class="pb-flow-surface p-3 rounded-xl space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
            <strong class="text-xs font-extrabold truncate">${esc(pb.name)}</strong>
            <span class="text-[11px] text-slate-500 tabular-nums shrink-0">${doneCount}/${pb.steps.length}</span>
          </div>
          <div class="flex items-center gap-1.5">
            ${
              !allDone && nextStep
                ? `<button type="button" onclick="pbExecuteStep('${pb.id}','${nextStep.id}')"
                    class="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold transition">${esc(nextStep.btn || 'Bước tiếp')} →</button>`
                : `<button type="button" onclick="pbResetPlaybook('${pb.id}')" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold">Chạy lại</button>`
            }
            <button type="button" onclick="pbCloseActiveFlow()" title="Đóng quy trình" class="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 flex items-center justify-center">
              <i data-lucide="x" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          ${pb.steps
            .map((st, idx) => {
              const checked = Boolean(prog[st.id]);
              return `
              <div class="pb-step-card ${checked ? 'is-done' : ''} p-2.5 rounded-lg flex flex-col justify-between gap-1.5 text-[11px]">
                <label class="flex items-start gap-2 cursor-pointer">
                  <input type="checkbox" ${checked ? 'checked' : ''} onchange="pbToggleStep('${pb.id}','${st.id}')" class="mt-0.5 rounded text-emerald-600 shrink-0" />
                  <span class="${checked ? 'line-through text-slate-400' : ''} leading-snug"><strong>B${idx + 1}.</strong> ${esc(st.title)}</span>
                </label>
                ${st.action ? `<button type="button" onclick="pbRunActionOnly('${esc(st.action)}')" class="self-start text-[10px] font-bold text-blue-600 hover:underline">${esc(st.btn || 'Mở')} ↗</button>` : ''}
              </div>`;
            })
            .join('')}
        </div>
      </div>`;
  }

  function renderPlaybooksHub() {
    const wrap = document.getElementById('kanoPlaybooksContainer');
    if (!wrap) return;
    loadPbState();

    const pulse = getLivePulseMetrics();
    const dailySteps = [
      { id: 'd_morning', slot: 'Sáng', title: `Xem ${pulse.pendingTasks} việc Kanban & chọn 3 ưu tiên`, action: 'scroll:#kanbanBoard|tab:dashboard', btn: 'Kanban' },
      { id: 'd_study', slot: 'Ngày', title: `Checklist 60s · Ôn ${pulse.dueStudy} mục & Flashcard`, action: 'tab:study', btn: 'Tự học' },
      { id: 'd_health', slot: 'Năng lượng', title: `Cập nhật nước, giấc ngủ & vận động (${pulse.healthScore}/100)`, action: 'tab:health', btn: 'Sức khỏe' },
      { id: 'd_evening', slot: 'Tối', title: 'Bắt chuyển khoản & soi Ngưỡng chi ngày', action: 'fin:guard', btn: 'Tài chính' },
    ];
    const dailyDoneCount = dailySteps.filter((s) => pbState.dailyDone[s.id]).length;
    const dailyPct = Math.round((dailyDoneCount / dailySteps.length) * 100);

    const weeklySteps = [
      { id: 'w_radar', title: `Soi 5 trục Radar (Học ${pulse.studyScore} · Sức khỏe ${pulse.healthScore} · Tài chính ${pulse.finScore})`, action: 'tab:progress', btn: 'Tiến độ' },
      { id: 'w_team', title: 'Rà soát deadline nhóm & gửi tin nhắc tiến độ', action: 'scroll:#teamWorkToolkitContainer|tab:dashboard', btn: 'Việc nhóm' },
      { id: 'w_review', title: 'Tổng kết tuần & chốt 3 ưu tiên tuần tới', action: 'tab:mindset', btn: 'Tổng kết' },
    ];
    const weeklyDoneCount = weeklySteps.filter((s) => pbState.weeklyDone[s.id]).length;

    let bodyHtml = '';
    const totalTasks = typeof tasks !== 'undefined' && Array.isArray(tasks) ? tasks.length : 0;
    const doneTasks = Math.max(0, totalTasks - pulse.pendingTasks);
    const budgetLeft = Math.max(0, pulse.monthlyBudget - pulse.todayExpense);

    const resolveAxisName = (key, fallback) => {
      try {
        const themeLabel = typeof getThemeAxisLabel === 'function' ? getThemeAxisLabel(key) : fallback;
        if (typeof resolveProfileAxisLabel === 'function') return resolveProfileAxisLabel(key, themeLabel) || fallback;
        return themeLabel || fallback;
      } catch (_) {
        return fallback;
      }
    };

    let habitsDone = 0;
    let habitsTotal = 0;
    try {
      if (typeof mindsetState !== 'undefined' && mindsetState && Array.isArray(mindsetState.habits)) {
        const t = todayIso();
        habitsTotal = mindsetState.habits.length;
        habitsDone = mindsetState.habits.filter((h) => h && h.history && h.history[t]).length;
      }
    } catch (_) {}

    // 5-Axis Radar-Synced Weighted Ecosystem Model (Total weight = 100%)
    const ecoNodes = [
      {
        id: 'time',
        code: resolveAxisName('time', 'Thời gian'),
        name: 'Phân hệ 1 · 40-40-20',
        icon: 'clock',
        accent: '#2563eb',
        weight: 25,
        score: pulse.timeScore,
        outcome: `Xong ${doneTasks}/${totalTasks} việc Kanban`,
        act: 'scroll:#kanbanBoard|tab:dashboard',
      },
      {
        id: 'study',
        code: resolveAxisName('study', 'Tự học'),
        name: 'Phân hệ 2 · Active Recall',
        icon: 'brain',
        accent: '#7c3aed',
        weight: 25,
        score: pulse.studyScore,
        outcome: `${pulse.masteredStudy} thông thạo · ${pulse.dueStudy} cần ôn`,
        act: 'tab:study',
      },
      {
        id: 'health',
        code: resolveAxisName('health', 'Thể chất'),
        name: 'Phân hệ 3 · Năng lượng',
        icon: 'heart-pulse',
        accent: '#059669',
        weight: 20,
        score: pulse.healthScore,
        outcome: `Thể chất ${pulse.healthScore}/100 · ${dailyDoneCount}/${dailySteps.length} nhịp`,
        act: 'tab:health',
      },
      {
        id: 'finance',
        code: resolveAxisName('finance', 'Tài chính'),
        name: 'Phân hệ 4 · Dòng tiền',
        icon: 'wallet',
        accent: '#d97706',
        weight: 15,
        score: pulse.finScore,
        outcome: `Chi ${Math.round(pulse.todayExpense / 1000)}k · Quỹ ${Math.round(budgetLeft / 1000)}k`,
        act: 'fin:guard',
      },
      {
        id: 'discipline',
        code: resolveAxisName('discipline', 'Kỷ luật'),
        name: 'Phân hệ 5 · Thói quen',
        icon: 'feather',
        accent: '#0891b2',
        weight: 15,
        score: pulse.disciplineScore,
        outcome: habitsTotal > 0 ? `Thói quen ${habitsDone}/${habitsTotal} · Phản tư` : `Kỷ luật ${pulse.disciplineScore}/100`,
        act: 'tab:mindset',
      },
    ];

    const companyScore = Math.round(ecoNodes.reduce((sum, n) => sum + (n.score * n.weight) / 100, 0));
    const weakestNode = ecoNodes.reduce((min, n) => (n.score < min.score ? n : min), ecoNodes[0]);

    if (pbState.activeView === 'csuite') {
      // Pentagon constellation coordinates synced with 5 Radar axes in 1000x420 viewBox
      const coords = {
        time: { x: 500, y: 66, left: '50%', top: '16%' },
        study: { x: 830, y: 175, left: '83%', top: '42%' },
        health: { x: 725, y: 344, left: '72.5%', top: '82%' },
        discipline: { x: 275, y: 344, left: '27.5%', top: '82%' },
        finance: { x: 170, y: 175, left: '17%', top: '42%' },
      };
      const cx = 500;
      const cy = 210;
      const coreCirc = 2 * Math.PI * 54;
      const coreOffset = coreCirc * (1 - Math.max(0, Math.min(100, companyScore)) / 100);
      const ecoStatus = companyScore >= 75 ? 'Radar cân bằng' : companyScore >= 50 ? 'Đang tích lũy' : 'Cần cải thiện';
      const coreStroke = companyScore >= 75 ? '#10b981' : companyScore >= 50 ? '#2563eb' : '#f59e0b';

      // Build curved Bézier weighted edges from Center Core to each Radar node + outer synergy web
      const spokeEdgesSvg = ecoNodes
        .map((n) => {
          const pt = coords[n.id];
          const mx = Math.round((cx + pt.x) / 2);
          const my = Math.round((cy + pt.y) / 2);
          const dx = pt.x - cx;
          const dy = pt.y - cy;
          const qx = Math.round(mx - dy * 0.12);
          const qy = Math.round(my + dx * 0.12);
          const sw = n.weight >= 25 ? 3.2 : n.weight >= 20 ? 2.5 : 2;
          const lx = Math.round((cx + qx * 2 + pt.x) / 4);
          const ly = Math.round((cy + qy * 2 + pt.y) / 4);
          return `
            <g data-eco-edge="${n.id}">
              <path d="M ${cx} ${cy} Q ${qx} ${qy} ${pt.x} ${pt.y}" fill="none" stroke="${n.accent}" stroke-opacity="0.22" stroke-width="${sw + 3}" stroke-linecap="round" />
              <path class="eco-edge-flow" d="M ${cx} ${cy} Q ${qx} ${qy} ${pt.x} ${pt.y}" fill="none" stroke="${n.accent}" stroke-opacity="0.72" stroke-width="${sw}" stroke-linecap="round" />
              <rect x="${lx - 17}" y="${ly - 9}" width="34" height="18" rx="9" fill="#ffffff" stroke="${n.accent}" stroke-opacity="0.45" stroke-width="1" />
              <text x="${lx}" y="${ly + 3.5}" text-anchor="middle" class="eco-weight-tag" style="fill:${n.accent};">${n.weight}%</text>
            </g>`;
        })
        .join('');

      const outerPairs = [
        ['time', 'study'],
        ['study', 'health'],
        ['health', 'discipline'],
        ['discipline', 'finance'],
        ['finance', 'time'],
      ];
      const outerEdgesSvg = outerPairs
        .map(([a, b]) => {
          const pa = coords[a];
          const pb = coords[b];
          return `<line data-eco-pair="${a},${b}" x1="${pa.x}" y1="${pa.y}" x2="${pb.x}" y2="${pb.y}" stroke="#94a3b8" stroke-opacity="0.32" stroke-width="1.4" stroke-dasharray="4 5" />`;
        })
        .join('');

      const renderSatNode = (n, isMobile = false) => {
        const pt = coords[n.id];
        const contrib = ((n.score * n.weight) / 100).toFixed(1).replace(/\.0$/, '');
        const isWeakest = weakestNode && weakestNode.id === n.id && n.score < 70;
        const clickHandler = n.act.startsWith('view:')
          ? `pbSetView('${n.act.slice(5)}')`
          : `pbRunActionOnly('${esc(n.act)}','${n.accent}')`;
        const miniCirc = 2 * Math.PI * 15;
        const miniOffset = miniCirc * (1 - Math.max(0, Math.min(100, n.score)) / 100);

        return `
          <button type="button" onclick="${clickHandler}"
            onmouseenter="pbHighlightEcoNode('${n.id}')" onmouseleave="pbHighlightEcoNode('')"
            style="--node-color:${n.accent};${isMobile ? '' : `left:${pt.left};top:${pt.top};`}"
            class="${isMobile ? 'p-3 rounded-xl bg-white border border-slate-200 text-left' : 'eco-sat-node'} ${isWeakest ? 'is-priority' : ''} flex flex-col gap-1.5">
            <div class="flex items-center justify-between gap-2 w-full">
              <div class="flex items-center gap-2 min-w-0">
                <span class="relative w-9 h-9 flex items-center justify-center shrink-0">
                  <svg class="w-9 h-9 -rotate-90" viewBox="0 0 36 36">
                    <circle cx="18" cy="18" r="15" fill="none" stroke="${n.accent}" stroke-opacity="0.16" stroke-width="2.8" />
                    <circle cx="18" cy="18" r="15" fill="none" stroke="${n.accent}" stroke-width="2.8" stroke-linecap="round" stroke-dasharray="${miniCirc.toFixed(1)}" stroke-dashoffset="${miniOffset.toFixed(1)}" />
                  </svg>
                  <i data-lucide="${n.icon}" class="w-3.5 h-3.5 absolute" style="color:${n.accent};"></i>
                </span>
                <div class="min-w-0">
                  <div class="flex items-center gap-1">
                    <span class="text-xs font-black text-slate-900 leading-none">${esc(n.code)}</span>
                    <span class="px-1 py-0.5 rounded text-[9px] font-extrabold tabular-nums" style="background:${n.accent}18;color:${n.accent};">${n.weight}%</span>
                  </div>
                  <div class="text-[10px] font-semibold text-slate-500 mt-0.5 truncate">${esc(n.name)}</div>
                </div>
              </div>
              <div class="text-right shrink-0">
                <div class="text-xs font-black text-slate-900 tabular-nums leading-none">${n.score}đ</div>
                <div class="text-[10px] font-bold tabular-nums mt-0.5" style="color:${n.accent};">+${contrib}</div>
              </div>
            </div>
            <div class="flex items-center justify-between gap-1.5 w-full pt-1 border-t border-slate-100">
              <span class="text-[10px] font-medium text-slate-600 truncate" title="${esc(n.outcome)}">${esc(n.outcome)}</span>
              ${
                isWeakest
                  ? `<span class="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[9px] font-extrabold shrink-0">Ưu tiên</span>`
                  : `<i data-lucide="arrow-up-right" class="w-3 h-3 text-slate-400 shrink-0"></i>`
              }
            </div>
          </button>`;
      };

      bodyHtml = `
        <!-- Desktop/Tablet Interactive Constellation Network -->
        <div id="ecoConstellationStage" class="eco-constellation-stage">
          <svg class="eco-constellation-svg" viewBox="0 0 1000 420" preserveAspectRatio="none" aria-hidden="true">
            <!-- Concentric Ecosystem Orbits -->
            <circle cx="${cx}" cy="${cy}" r="115" fill="none" stroke="#94a3b8" stroke-opacity="0.18" stroke-width="1" stroke-dasharray="3 5" />
            <circle cx="${cx}" cy="${cy}" r="185" fill="none" stroke="#94a3b8" stroke-opacity="0.12" stroke-width="1" stroke-dasharray="2 6" />
            ${outerEdgesSvg}
            ${spokeEdgesSvg}
          </svg>

          <!-- Center Core Orb with Radial Ring -->
          <div class="eco-core-orb">
            <svg class="w-[122px] h-[122px] -rotate-90 absolute inset-0 m-auto pointer-events-none" viewBox="0 0 122 122">
              <circle cx="61" cy="61" r="54" fill="none" stroke="#e2e8f0" stroke-opacity="0.55" stroke-width="4" />
              <circle cx="61" cy="61" r="54" fill="none" stroke="${coreStroke}" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="${coreCirc.toFixed(1)}" stroke-dashoffset="${coreOffset.toFixed(1)}" />
            </svg>
            <span class="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">Radar Kano</span>
            <div class="text-2xl font-black text-slate-900 tabular-nums leading-tight">${companyScore}<span class="text-[11px] font-bold text-slate-400">/100</span></div>
            <span class="text-[10px] font-bold" style="color:${coreStroke};">${ecoStatus}</span>
          </div>

          <!-- 5 Constellation Satellite Nodes -->
          ${ecoNodes.map((n) => renderSatNode(n, false)).join('')}
        </div>

        <!-- Mobile Compact Fallback -->
        <div class="eco-mobile-fallback">
          <div class="col-span-full p-3 rounded-xl border border-blue-200 bg-blue-50/50 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <i data-lucide="network" class="w-4 h-4 text-blue-600"></i>
              <div>
                <div class="text-xs font-extrabold text-slate-900">Radar 5 trục · ${ecoStatus}</div>
                <div class="text-[10px] text-slate-500">5 phân hệ đồng bộ · Tổng 100%</div>
              </div>
            </div>
            <div class="text-xl font-black text-slate-900 tabular-nums">${companyScore}<span class="text-xs text-slate-400">/100</span></div>
          </div>
          ${ecoNodes.map((n) => renderSatNode(n, true)).join('')}
        </div>`;
    } else if (pbState.activeView === 'playbooks' || pbState.activeView === 'loops') {
      const allPbs = getAllPlaybooks();
      bodyHtml = `
        <div class="space-y-3.5">
          <!-- Phần 1: Vòng lặp chu kỳ (Ngày / Tuần / Học kỳ) -->
          <div class="space-y-2.5">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="flex items-center gap-1.5 flex-wrap">
                <button type="button" onclick="pbSetLoopTab('daily')" class="pb-subtab-btn ${pbState.loopTab === 'daily' ? 'is-active' : ''} px-2.5 py-1 rounded-lg text-[11px] font-bold transition">
                  <i data-lucide="sun" class="w-3.5 h-3.5 text-amber-500"></i>
                  <span>Ngày (${dailyDoneCount}/${dailySteps.length})</span>
                </button>
                <button type="button" onclick="pbSetLoopTab('weekly')" class="pb-subtab-btn ${pbState.loopTab === 'weekly' ? 'is-active' : ''} px-2.5 py-1 rounded-lg text-[11px] font-bold transition">
                  <i data-lucide="calendar" class="w-3.5 h-3.5 text-blue-600"></i>
                  <span>Tuần (${weeklyDoneCount}/${weeklySteps.length})</span>
                </button>
                <button type="button" onclick="pbSetLoopTab('semester')" class="pb-subtab-btn ${pbState.loopTab === 'semester' ? 'is-active' : ''} px-2.5 py-1 rounded-lg text-[11px] font-bold transition">
                  <i data-lucide="graduation-cap" class="w-3.5 h-3.5 text-violet-600"></i>
                  <span>Học kỳ${pulse.upcomingExams14 > 0 ? ` (${pulse.upcomingExams14} thi)` : ''}</span>
                </button>
              </div>
              <div class="flex items-center gap-1.5 flex-wrap">
                ${
                  pbState.loopTab === 'weekly'
                    ? `<button type="button" onclick="pbCopyWeeklyReport()" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold">
                         <i data-lucide="copy" class="w-3 h-3"></i>
                         <span>Copy báo cáo</span>
                       </button>`
                    : ''
                }
                <button type="button" onclick="pbSetView('share')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold">Nhập JSON</button>
                <button type="button" onclick="pbCreateCustomPlaybook()" class="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold">+ Tạo mới</button>
              </div>
            </div>

            ${
              pbState.loopTab === 'daily'
                ? `<div class="space-y-2">
                    <div class="w-full h-1 rounded-full bg-slate-100 overflow-hidden"><div class="h-full bg-emerald-500 rounded-full transition-all" style="width:${dailyPct}%"></div></div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      ${dailySteps
                        .map((st) => {
                          const done = Boolean(pbState.dailyDone[st.id]);
                          return `
                          <div class="p-2.5 rounded-xl border ${done ? 'bg-emerald-50/60 border-emerald-200' : 'bg-slate-50 border-slate-200/80'} flex items-center justify-between gap-2 text-xs">
                            <label class="flex items-center gap-2 cursor-pointer min-w-0 flex-1">
                              <input type="checkbox" ${done ? 'checked' : ''} onchange="pbToggleDaily('${st.id}')" class="rounded text-emerald-600 shrink-0" />
                              <span class="truncate ${done ? 'line-through text-slate-400' : 'text-slate-800'}"><strong class="text-slate-500 font-bold">${esc(st.slot)}:</strong> ${esc(st.title)}</span>
                            </label>
                            <button type="button" onclick="pbRunActionOnly('${esc(st.action)}')" class="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold shrink-0">${esc(st.btn)}</button>
                          </div>`;
                        })
                        .join('')}
                    </div>
                  </div>`
                : pbState.loopTab === 'weekly'
                ? `<div class="space-y-2">
                    ${weeklySteps
                      .map((st) => {
                        const done = Boolean(pbState.weeklyDone[st.id]);
                        return `
                        <div class="p-2.5 rounded-xl border ${done ? 'bg-emerald-50/60 border-emerald-200' : 'bg-slate-50 border-slate-200/80'} flex items-center justify-between gap-2 text-xs">
                          <label class="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                            <input type="checkbox" ${done ? 'checked' : ''} onchange="pbToggleWeekly('${st.id}')" class="rounded text-emerald-600 shrink-0" />
                            <span class="truncate font-medium ${done ? 'line-through text-slate-400' : 'text-slate-800'}">${esc(st.title)}</span>
                          </label>
                          <button type="button" onclick="pbRunActionOnly('${esc(st.action)}')" class="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold shrink-0">${esc(st.btn)}</button>
                        </div>`;
                      })
                      .join('')}
                  </div>`
                : `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                    <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-1.5">
                      <div class="font-bold text-slate-900">1. Đầu kỳ</div>
                      <p class="text-[11px] text-slate-500">Đồng bộ TKB, Lịch thi &amp; mục tiêu GPA.</p>
                      <button type="button" onclick="pbRunActionOnly('tab:timetable')" class="self-start text-[11px] font-bold text-blue-600 hover:underline">Mở TKB →</button>
                    </div>
                    <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-1.5">
                      <div class="font-bold text-slate-900">2. Đồ án nhóm</div>
                      <p class="text-[11px] text-slate-500">Chia việc Zalo, tiểu luận &amp; trích dẫn.</p>
                      <button type="button" onclick="pbStartPlaybook('pb_group_essay')" class="self-start text-[11px] font-bold text-blue-600 hover:underline">Chạy quy trình →</button>
                    </div>
                    <div class="p-2.5 rounded-xl ${pulse.upcomingExams14 > 0 ? 'bg-amber-50/70 border-amber-300' : 'bg-slate-50 border-slate-200'} border flex flex-col justify-between gap-1.5">
                      <div class="font-bold text-slate-900">3. Trước thi ${pulse.upcomingExams14 > 0 ? `(${pulse.upcomingExams14} môn)` : ''}</div>
                      <p class="text-[11px] text-slate-500">Giải đề cương, Flashcard &amp; ôn 7–3–1 ngày.</p>
                      <button type="button" onclick="pbStartPlaybook('pb_exam_sprint')" class="self-start text-[11px] font-bold text-blue-600 hover:underline">Ôn thi 7 ngày →</button>
                    </div>
                    <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-1.5">
                      <div class="font-bold text-slate-900">4. Việc làm &amp; CV</div>
                      <p class="text-[11px] text-slate-500">Cập nhật GPA, săn việc &amp; tạo CV A4.</p>
                      <button type="button" onclick="pbStartPlaybook('pb_job_hunt')" class="self-start text-[11px] font-bold text-blue-600 hover:underline">Săn việc →</button>
                    </div>
                  </div>`
            }
          </div>

          <!-- Phần 2: Kho Quy trình 1 chạm -->
          <div class="pt-3 border-t border-slate-200/70 grid grid-cols-1 md:grid-cols-2 gap-2">
            ${allPbs
              .map((pb) => {
                const prog = pbState.playbookProgress[pb.id] || {};
                const done = pb.steps.filter((s) => prog[s.id]).length;
                const isCustom = !BUILTIN_PLAYBOOKS.some((b) => b.id === pb.id);
                const isRunning = pbState.activePlaybookId === pb.id;
                const pbColor = pb.color || '#2563eb';
                return `
                <div class="p-2.5 rounded-xl ${isRunning ? 'bg-blue-50/50 border-blue-300' : 'bg-slate-50 border-slate-200/80'} border flex items-center justify-between gap-2.5">
                  <div class="flex items-center gap-2 min-w-0 flex-1">
                    <span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style="background:${pbColor}18;color:${pbColor};border:1px solid ${pbColor}33;">
                      <i data-lucide="${esc(pb.icon || 'list-checks')}" class="w-3.5 h-3.5"></i>
                    </span>
                    <div class="min-w-0">
                      <div class="text-xs font-bold text-slate-900 truncate" title="${esc(pb.desc || pb.name)}">${esc(pb.name)}</div>
                      <div class="text-[10px] text-slate-500 tabular-nums">${done}/${pb.steps.length} bước · ${esc(pb.recurrence || 'Tự lặp lại')}</div>
                    </div>
                  </div>
                  <div class="flex items-center gap-1 shrink-0">
                    <button type="button" onclick="pbExportOne('${pb.id}')" title="Copy JSON để chia sẻ" class="w-7 h-7 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center">
                      <i data-lucide="share-2" class="w-3.5 h-3.5"></i>
                    </button>
                    ${isCustom ? `<button type="button" onclick="pbDeleteCustom('${pb.id}')" title="Xóa quy trình" class="w-7 h-7 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 text-rose-500 flex items-center justify-center"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>` : ''}
                    ${
                      isRunning
                        ? `<span class="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">Đang chạy</span>`
                        : `<button type="button" onclick="pbStartPlaybook('${pb.id}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-[11px] font-bold">Chạy →</button>`
                    }
                  </div>
                </div>`;
              })
              .join('')}
          </div>
        </div>`;
    } else {
      bodyHtml = `
        <div class="space-y-2.5 text-xs">
          <div class="flex items-center justify-between">
            <span class="text-slate-600 font-medium">Dán mã JSON quy trình để nhập vào Kano:</span>
            <button type="button" onclick="pbSetView('playbooks')" class="text-[11px] font-bold text-slate-500 hover:text-slate-800">← Quay lại</button>
          </div>
          <textarea id="pbImportJsonInput" rows="2" placeholder='{"name":"Ôn thi Kinh tế lượng","recurrence":"Trước thi","steps":["Giải đề cương","Làm 2 đề năm ngoái"]}'
            class="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs text-slate-800"></textarea>
          <button type="button" onclick="pbImportJson()" class="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold">Nhập quy trình</button>
        </div>`;
    }

    wrap.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <h3 class="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
              <i data-lucide="building-2" class="w-4 h-4 text-blue-600"></i>
              <span>Kano Executive OS</span>
            </h3>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 tabular-nums">${companyScore}/100</span>
          </div>
          <div class="flex items-center gap-1.5 flex-wrap">
            ${
              !pbState.collapsed
                ? `<div class="inline-flex p-0.5 rounded-xl bg-slate-100 border border-slate-200/80 text-[11px] font-bold">
                     <button type="button" onclick="pbSetView('csuite')" class="px-2.5 py-1 rounded-lg transition ${pbState.activeView === 'csuite' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}">Mạng lưới</button>
                     <button type="button" onclick="pbSetView('playbooks')" class="px-2.5 py-1 rounded-lg transition ${pbState.activeView !== 'csuite' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}">Quy trình (${getAllPlaybooks().length})</button>
                   </div>
                   ${
                     !pbState.activePlaybookId
                       ? `<button type="button" onclick="pbStartAndRunFirst('pb_csuite_board_meeting')" title="Chạy quy trình rà soát toàn diện 5 trục Radar Kano"
                            class="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-[11px] font-bold transition">Rà soát 5 trục →</button>`
                       : ''
                   }`
                : ''
            }
            <button type="button" onclick="pbToggleCollapsed()" class="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-600">
              ${pbState.collapsed ? 'Mở ▾' : 'Thu gọn ▴'}
            </button>
          </div>
        </div>
        ${pbState.collapsed ? '' : renderActiveFlowBarHtml()}
        ${pbState.collapsed ? '' : bodyHtml}
      </div>`;

    if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
      try { lucide.createIcons(); } catch (_) {}
    }
    renderKanoGlobalFlowBar();
  }

  function getCurrentVisibleTabId() {
    const active = document.querySelector('.tab-panel:not(.hidden)');
    return active ? String(active.id || '').replace(/^tab-/, '') : 'dashboard';
  }

  function isDashboardHubScrolledOut() {
    const hub = document.getElementById('kanoPlaybooksContainer');
    if (!hub) return true;
    const rect = hub.getBoundingClientRect();
    return rect.bottom < 84;
  }

  function syncStickyFlowBarOffset() {
    const host = document.getElementById('kanoGlobalFlowBar');
    if (host && host.classList.contains('is-sticky-flow') && !host.classList.contains('hidden')) {
      requestAnimationFrame(() => {
        const h = Math.ceil(host.getBoundingClientRect().height || 0);
        document.documentElement.style.setProperty('--kano-flowbar-offset', h > 0 ? `${h + 10}px` : '0px');
      });
    } else {
      document.documentElement.style.setProperty('--kano-flowbar-offset', '0px');
    }
  }

  function renderKanoGlobalFlowBar(explicitTabId) {
    const host = document.getElementById('kanoGlobalFlowBar');
    if (!host) return;
    loadPbState();
    const tabId = explicitTabId || getCurrentVisibleTabId();

    // On Executive tab when expanded & still visible in viewport, don't duplicate the Active Flow Bar
    if (tabId === 'executive' && !pbState.collapsed && !isDashboardHubScrolledOut()) {
      host.classList.add('hidden');
      host.classList.remove('is-sticky-flow');
      host.innerHTML = '';
      syncStickyFlowBarOffset();
      return;
    }

    // Case 1: Active Playbook running — show sticky compact Flow Bar across tabs & when scrolled down
    if (pbState.activePlaybookId) {
      const pb = getAllPlaybooks().find((x) => x.id === pbState.activePlaybookId);
      if (pb) {
        const prog = pbState.playbookProgress[pb.id] || {};
        const doneCount = pb.steps.filter((s) => prog[s.id]).length;
        const nextIdx = pb.steps.findIndex((s) => !prog[s.id]);
        const nextStep = nextIdx >= 0 ? pb.steps[nextIdx] : null;

        host.classList.remove('hidden');
        host.classList.add('is-sticky-flow');
        host.innerHTML = `
          <div class="kano-global-flow-bar px-3.5 py-2 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="flex items-center gap-2 min-w-0 flex-1">
              <span class="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
              <span class="font-extrabold truncate">${esc(pb.name)}</span>
              <span class="text-slate-500 shrink-0 tabular-nums">(${doneCount}/${pb.steps.length})</span>
              ${
                nextStep
                  ? `<span class="hidden md:inline text-slate-500 truncate">· B${nextIdx + 1}: <strong class="text-slate-800">${esc(nextStep.title)}</strong></span>`
                  : `<span class="text-emerald-600 font-bold">· Hoàn thành!</span>`
              }
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              ${
                doneCount > 0
                  ? `<button type="button" onclick="pbGoToPrevStep('${pb.id}')" title="Quay lại bước trước"
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold transition">
                      <i data-lucide="arrow-left" class="w-3 h-3"></i>
                      <span>Bước trước</span>
                    </button>`
                  : ''
              }
              ${
                nextStep
                  ? `<button type="button" onclick="pbCompleteAndAdvance('${pb.id}','${nextStep.id}')"
                      class="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold transition">
                      Xong &amp; Bước tiếp →
                    </button>`
                  : `<button type="button" onclick="pbReturnToExecutiveOs()"
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold transition">
                      <i data-lucide="building-2" class="w-3 h-3 text-blue-600"></i>
                      <span>Về Executive OS</span>
                    </button>
                    <button type="button" onclick="pbResetPlaybook('${pb.id}')"
                      class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition">
                      Chạy lại
                    </button>`
              }
              <button type="button" onclick="pbCloseActiveFlow()" title="Đóng thanh quy trình"
                class="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-500 flex items-center justify-center">
                <i data-lucide="x" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>`;
        if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
          try { lucide.createIcons(); } catch (_) {}
        }
        syncStickyFlowBarOffset();
        return;
      }
    }

    // Case 2: No active Playbook — show subtle non-sticky Contextual Playbook suggestion on non-dashboard tabs
    host.classList.remove('is-sticky-flow');
    syncStickyFlowBarOffset();
    const ctx = TAB_CONTEXT_PLAYBOOK[tabId];
    if (ctx && !dismissedContextStrip) {
      host.classList.remove('hidden');
      host.innerHTML = `
        <div class="kano-context-strip px-3.5 py-2 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
          <div class="flex items-center gap-2 min-w-0 flex-1">
            <i data-lucide="repeat" class="w-3.5 h-3.5 text-slate-500 shrink-0"></i>
            <span class="text-slate-700 truncate">${esc(ctx.hint)}</span>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" onclick="pbStartAndRunFirst('${ctx.pbId}')"
              class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-[11px] font-bold transition">Chạy →</button>
            <button type="button" onclick="pbDismissContextStrip()" title="Ẩn gợi ý phiên này"
              class="w-6 h-6 rounded-lg hover:bg-slate-200/70 text-slate-400 flex items-center justify-center">
              <i data-lucide="x" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>`;
      if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
        try { lucide.createIcons(); } catch (_) {}
      }
      return;
    }

    host.classList.add('hidden');
    host.innerHTML = '';
  }

  let pbScrollRaf = 0;
  let lastDashScrolledOut = false;
  window.addEventListener(
    'scroll',
    () => {
      if (!pbState.activePlaybookId || pbScrollRaf) return;
      pbScrollRaf = requestAnimationFrame(() => {
        pbScrollRaf = 0;
        if (getCurrentVisibleTabId() !== 'executive' || pbState.collapsed) return;
        const scrolledOut = isDashboardHubScrolledOut();
        if (scrolledOut !== lastDashScrolledOut) {
          lastDashScrolledOut = scrolledOut;
          renderKanoGlobalFlowBar('executive');
        }
      });
    },
    { passive: true }
  );

  function launchPlaybookFlow(pbId, { reset = false, silent = false } = {}) {
    const pb = getAllPlaybooks().find((x) => x.id === pbId);
    if (!pb) return;
    pbState.activePlaybookId = pbId;
    const prevProg = pbState.playbookProgress[pbId] || {};
    const allCompleted = pb.steps.length > 0 && pb.steps.every((s) => prevProg[s.id]);
    if (reset || allCompleted) {
      pbState.playbookProgress[pbId] = {};
    }
    savePbState();
    const prog = pbState.playbookProgress[pbId] || {};
    const targetStep = pb.steps.find((s) => !prog[s.id]) || pb.steps[0];
    renderPlaybooksHub();
    if (targetStep && targetStep.action) {
      runPlaybookAction(targetStep.action, pb.color || '');
    }
    if (!silent) {
      toast(reset ? `Đã đặt lại "${pb.name}" · Chuyển tới Bước 1!` : `Đang chạy: ${pb.name}`);
    }
  }

  // Public API & handlers
  window.renderPlaybooksHub = renderPlaybooksHub;
  window.renderKanoGlobalFlowBar = renderKanoGlobalFlowBar;
  window.pbDismissContextStrip = () => { dismissedContextStrip = true; renderKanoGlobalFlowBar(); };
  window.pbStartAndRunFirst = (pbId) => launchPlaybookFlow(pbId, { reset: false, silent: true });
  window.pbCompleteAndAdvance = (pbId, stepId) => {
    const pb = getAllPlaybooks().find((x) => x.id === pbId);
    if (!pb) return;
    if (!pbState.playbookProgress[pbId]) pbState.playbookProgress[pbId] = {};
    pbState.playbookProgress[pbId][stepId] = true;
    savePbState();
    const nextOpen = pb.steps.find((s) => !pbState.playbookProgress[pbId][s.id]);
    renderPlaybooksHub();
    if (nextOpen && nextOpen.action) {
      runPlaybookAction(nextOpen.action, pb.color || '');
      toast(`✅ Đã xong bước trước · Đang chuyển tới: ${nextOpen.title}`);
    } else {
      toast(`🎉 Chúc mừng! Bạn đã hoàn thành trọn bộ quy trình "${pb.name}"!`, 'success');
    }
  };
  window.kanoNotifyOsEvent = (eventType) => {
    loadPbState();
    let changed = false;
    if (eventType === 'task_done' && !pbState.dailyDone.d_morning) { pbState.dailyDone.d_morning = true; changed = true; }
    if (eventType === 'study_action' && !pbState.dailyDone.d_study) { pbState.dailyDone.d_study = true; changed = true; }
    if (eventType === 'health_action' && !pbState.dailyDone.d_health) { pbState.dailyDone.d_health = true; changed = true; }
    if (eventType === 'finance_action' && !pbState.dailyDone.d_evening) { pbState.dailyDone.d_evening = true; changed = true; }
    if (changed) {
      savePbState();
      renderPlaybooksHub();
    }
  };
  window.pbToggleCollapsed = () => { pbState.collapsed = !pbState.collapsed; savePbState(); renderPlaybooksHub(); };
  window.pbSetView = (v) => { pbState.activeView = v; pbState.collapsed = false; savePbState(); renderPlaybooksHub(); };
  window.pbSetLoopTab = (t) => { pbState.loopTab = t; savePbState(); renderPlaybooksHub(); };
  window.pbToggleDaily = (id) => { pbState.dailyDone[id] = !pbState.dailyDone[id]; savePbState(); renderPlaybooksHub(); };
  window.pbToggleWeekly = (id) => { pbState.weeklyDone[id] = !pbState.weeklyDone[id]; savePbState(); renderPlaybooksHub(); };
  window.pbRunActionOnly = (act, color) => runPlaybookAction(act, color);
  window.pbStartPlaybook = (id) => launchPlaybookFlow(id, { reset: false, silent: true });
  window.pbCloseActiveFlow = () => { pbState.activePlaybookId = ''; savePbState(); renderPlaybooksHub(); };
  window.pbToggleStep = (pbId, stepId) => {
    if (!pbState.playbookProgress[pbId]) pbState.playbookProgress[pbId] = {};
    pbState.playbookProgress[pbId][stepId] = !pbState.playbookProgress[pbId][stepId];
    savePbState();
    renderPlaybooksHub();
  };
  window.pbExecuteStep = (pbId, stepId) => {
    const pb = getAllPlaybooks().find((x) => x.id === pbId);
    const st = pb?.steps.find((s) => s.id === stepId);
    if (!pbState.playbookProgress[pbId]) pbState.playbookProgress[pbId] = {};
    pbState.playbookProgress[pbId][stepId] = true;
    savePbState();
    renderPlaybooksHub();
    if (st && st.action) runPlaybookAction(st.action, pb?.color || '');
  };
  window.pbHighlightEcoNode = (nodeId) => {
    const stage = document.getElementById('ecoConstellationStage');
    if (!stage) return;
    const edges = stage.querySelectorAll('[data-eco-edge]');
    const pairs = stage.querySelectorAll('[data-eco-pair]');
    if (!nodeId) {
      edges.forEach((el) => el.classList.remove('eco-edge-dim', 'eco-edge-active'));
      pairs.forEach((el) => el.classList.remove('eco-edge-dim', 'eco-edge-active'));
      return;
    }
    edges.forEach((el) => {
      const match = el.getAttribute('data-eco-edge') === nodeId;
      el.classList.toggle('eco-edge-active', match);
      el.classList.toggle('eco-edge-dim', !match);
    });
    pairs.forEach((el) => {
      const pair = String(el.getAttribute('data-eco-pair') || '').split(',');
      const match = pair.includes(nodeId);
      el.classList.toggle('eco-edge-active', match);
      el.classList.toggle('eco-edge-dim', !match);
    });
  };
  window.pbGoToPrevStep = (pbId) => {
    const pb = getAllPlaybooks().find((x) => x.id === pbId);
    if (!pb) return;
    if (!pbState.playbookProgress[pbId]) pbState.playbookProgress[pbId] = {};
    const prog = pbState.playbookProgress[pbId];
    let prevStep = null;
    for (let i = pb.steps.length - 1; i >= 0; i--) {
      if (prog[pb.steps[i].id]) {
        prevStep = pb.steps[i];
        break;
      }
    }
    if (!prevStep) return;
    prog[prevStep.id] = false;
    savePbState();
    renderPlaybooksHub();
    if (prevStep.action) {
      runPlaybookAction(prevStep.action, pb.color || '');
    }
    toast(`↩ Quay lại: ${prevStep.title}`);
  };
  window.pbReturnToExecutiveOs = () => {
    pbState.collapsed = false;
    savePbState();
    if (typeof switchTab === 'function') switchTab('executive');
    renderPlaybooksHub();
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      document.documentElement?.scrollTo?.({ top: 0, behavior: 'smooth' });
      document.body?.scrollTo?.({ top: 0, behavior: 'smooth' });
    } catch (_) {
      window.scrollTo(0, 0);
    }
    setTimeout(() => {
      kanoScrollAndHighlight('#kanoPlaybooksContainer', { scroll: false, color: '#2563eb' });
    }, 180);
  };
  window.pbResetPlaybook = (pbId) => launchPlaybookFlow(pbId, { reset: true });
  window.pbCreateCustomPlaybook = () => {
    const name = prompt('Tên quy trình lặp lại mới (VD: Ôn thi Giải tích cuối tuần):');
    if (!name || !name.trim()) return;
    const rawSteps = prompt('Nhập các bước cách nhau bằng dấu chấm phẩy (;) — VD: Đọc lại tóm tắt; Giải 3 bài tập; Tạo 5 Flashcard:');
    if (!rawSteps || !rawSteps.trim()) return;
    const steps = rawSteps
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8)
      .map((title, i) => ({ id: `cs_${i}`, title, action: '', btn: '' }));
    if (!steps.length) return;
    const id = `pb_custom_${Date.now()}`;
    pbState.customPlaybooks.unshift({ id, name: name.trim().slice(0, 60), recurrence: 'Tùy chỉnh', icon: 'list-checks', desc: 'Quy trình cá nhân hóa do bạn tạo.', steps });
    pbState.activePlaybookId = id;
    savePbState();
    renderPlaybooksHub();
    toast('✅ Đã tạo quy trình lặp lại mới!', 'success');
  };
  window.pbDeleteCustom = (id) => {
    pbState.customPlaybooks = pbState.customPlaybooks.filter((p) => p.id !== id);
    if (pbState.activePlaybookId === id) pbState.activePlaybookId = '';
    savePbState();
    renderPlaybooksHub();
  };
  window.pbExportOne = async (id) => {
    const pb = getAllPlaybooks().find((x) => x.id === id);
    if (!pb) return;
    const json = JSON.stringify({ name: pb.name, recurrence: pb.recurrence, desc: pb.desc, steps: pb.steps.map((s) => s.title) });
    try {
      await navigator.clipboard.writeText(json);
      toast('✅ Đã copy mã JSON quy trình — gửi cho bạn cùng lớp dán vào "Nhập mẫu"!', 'success');
    } catch (_) {
      toast('Không thể tự sao chép.');
    }
  };
  window.pbImportJson = () => {
    const raw = String(document.getElementById('pbImportJsonInput')?.value || '').trim();
    if (!raw) { toast('Hãy dán mã JSON quy trình trước.'); return; }
    try {
      const obj = JSON.parse(raw);
      const stepsArr = Array.isArray(obj.steps) ? obj.steps : [];
      if (!obj.name || !stepsArr.length) throw new Error('invalid');
      const id = `pb_imp_${Date.now()}`;
      pbState.customPlaybooks.unshift({
        id,
        name: String(obj.name).slice(0, 60),
        recurrence: String(obj.recurrence || 'Đã nhập').slice(0, 30),
        icon: 'download',
        desc: String(obj.desc || 'Quy trình nhập từ chia sẻ.').slice(0, 140),
        steps: stepsArr.slice(0, 10).map((s, i) => (typeof s === 'string' ? { id: `is_${i}`, title: s, action: '', btn: '' } : { id: `is_${i}`, title: String(s.title || ''), action: String(s.action || ''), btn: String(s.btn || '') })),
      });
      pbState.activeView = 'playbooks';
      pbState.activePlaybookId = id;
      savePbState();
      renderPlaybooksHub();
      toast(`✅ Đã nhập quy trình "${obj.name}"!`, 'success');
    } catch (_) {
      toast('Mã JSON không hợp lệ. Vui lòng kiểm tra lại.');
    }
  };
  window.pbCopyWeeklyReport = async () => {
    const p = getLivePulseMetrics();
    const lines = [
      `📊 BÁO CÁO TUẦN KANO SINH VIÊN (${pbState.weeklyKey})`,
      `• Điểm Tự học: ${p.studyScore}/100 · Sức khỏe: ${p.healthScore}/100 · Tài chính: ${p.finScore}/100`,
      `• Công việc còn tồn Kanban: ${p.pendingTasks} · Mục ôn đến hạn: ${p.dueStudy}`,
      p.upcomingExams14 > 0 ? `• Sắp thi trong 14 ngày tới: ${p.upcomingExams14} môn` : '• Chưa có môn thi gấp trong 14 ngày tới.',
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast('✅ Đã copy Báo cáo tuần!', 'success');
    } catch (_) {}
  };

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(renderPlaybooksHub, 220);
  });
})();
