// ============================================================================
// KANO SINH VIÊN — TÀI NGUYÊN DỰ PHÒNG (RESERVES, BACKUP VAULT & PLAN B)
// Real-time financial runway, time buffer, offline/emergency vault, Plan B
// contingency playbooks, and 1-click full Kano JSON backup & restore.
// ============================================================================
(function () {
  'use strict';

  const RESERVES_KEY = 'kano_sv_reserves_v1';

  const VAULT_CATEGORIES = [
    { id: 'all', label: 'Tất cả', icon: 'layers', color: '#475569' },
    { id: 'study', label: 'Học tập & Đề cương', icon: 'book-open', color: '#2563eb' },
    { id: 'account', label: 'Tài khoản & Dự án', icon: 'key-round', color: '#7c3aed' },
    { id: 'contact', label: 'Liên hệ khẩn cấp', icon: 'phone', color: '#e11d48' },
    { id: 'device', label: 'Thiết bị & Dự phòng', icon: 'hard-drive', color: '#059669' },
  ];

  const DEFAULT_PLAN_B = [
    {
      id: 'pb_net_power',
      title: 'Mất mạng / Cúp điện sát deadline',
      icon: 'wifi-off',
      color: '#f97316',
      actionTab: 'dashboard',
      actionLabel: 'Mở Kanban',
      steps: [
        { id: 's1', text: 'Bật phát 4G/5G từ điện thoại & kiểm tra pin sạc dự phòng (>50%)', done: false },
        { id: 's2', text: 'Chuyển sang quán cafe / thư viện 24h dự phòng đã lưu trong Kho', done: false },
        { id: 's3', text: 'Nộp bản nháp sớm trước hạn 2 giờ để tránh nghẽn cổng trường', done: false },
      ],
    },
    {
      id: 'pb_device_fail',
      title: 'Hỏng laptop / Mất file đồ án',
      icon: 'laptop',
      color: '#2563eb',
      actionTab: 'study',
      actionLabel: 'Mở Tự học',
      steps: [
        { id: 's1', text: 'Kéo bản mới nhất từ Google Drive / GitHub dự phòng đã lưu', done: false },
        { id: 's2', text: 'Dùng máy tính phòng lab / mượn thành viên nhóm để hoàn thiện', done: false },
        { id: 's3', text: 'Xuất file PDF song song bản gốc (Word/Slide) trước khi gửi', done: false },
      ],
    },
    {
      id: 'pb_cash_crunch',
      title: 'Phát sinh chi phí / Thiếu tiền đột xuất',
      icon: 'wallet',
      color: '#059669',
      actionTab: 'finance',
      actionLabel: 'Mở Tài chính',
      steps: [
        { id: 's1', text: 'Rút đúng phần cần thiết từ Quỹ dự phòng (không dùng vượt 50% quỹ)', done: false },
        { id: 's2', text: 'Hạ Ngưỡng chi ngày an toàn về mức tối thiểu trong 7 ngày tới', done: false },
        { id: 's3', text: 'Cập nhật lại mục tiêu bù quỹ vào đầu tháng tiếp theo', done: false },
      ],
    },
    {
      id: 'pb_overload',
      title: 'Ốm / Quá tải lịch thi & deadline trùng',
      icon: 'heart-pulse',
      color: '#e11d48',
      actionTab: 'exams',
      actionLabel: 'Mở Lịch thi',
      steps: [
        { id: 's1', text: 'Tạm hoãn toàn bộ việc Tích lũy & Đột phá, chỉ giữ nhóm Sống còn', done: false },
        { id: 's2', text: 'Báo sớm cho nhóm trưởng / thành viên để san sẻ đầu việc kịp lúc', done: false },
        { id: 's3', text: 'Ưu tiên ngủ đủ 7h & ôn trọng tâm 20% đề cương ra 80% điểm', done: false },
      ],
    },
  ];

  let resState = {
    activeTab: 'overview', // 'overview' | 'vault' | 'planb'
    vaultFilter: 'all',
    vaultQuery: '',
    emergencyFund: 0,
    emergencyTarget: 5000000,
    monthlyMinBurn: 0, // 0 = auto from financeState
    vaultItems: [], // { id, title, category, value, note, updatedAt }
    planB: JSON.parse(JSON.stringify(DEFAULT_PLAN_B)),
    lastBackupAt: '',
    updatedAt: 0,
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtVnd(n) {
    const val = Math.round(Number(n) || 0);
    return `${val.toLocaleString('vi-VN')}đ`;
  }

  function toast(msg, type = 'info') {
    if (typeof showToast === 'function') showToast(msg, type);
  }

  function loadResState() {
    try {
      const raw = localStorage.getItem(RESERVES_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        resState = {
          ...resState,
          ...p,
          vaultItems: Array.isArray(p.vaultItems) ? p.vaultItems : [],
          planB: Array.isArray(p.planB) && p.planB.length ? p.planB : JSON.parse(JSON.stringify(DEFAULT_PLAN_B)),
        };
      }
    } catch (_) {}
  }

  function saveResState(skipTouch = false) {
    if (!skipTouch) resState.updatedAt = Date.now();
    try {
      localStorage.setItem(RESERVES_KEY, JSON.stringify(resState));
    } catch (_) {}
  }

  window.getReservesStateForCloud = () => {
    loadResState();
    return {
      ...resState,
      vaultItems: Array.isArray(resState.vaultItems) ? resState.vaultItems : [],
      planB: Array.isArray(resState.planB) ? resState.planB : [],
    };
  };

  window.applyReservesStateFromCloud = (remote, isMerge = false) => {
    if (!remote || typeof remote !== 'object') return;
    loadResState();
    const remoteTs = Number(remote.updatedAt) || 0;
    const localTs = Number(resState.updatedAt) || 0;

    if (!isMerge) {
      resState = {
        ...resState,
        ...remote,
        vaultItems: Array.isArray(remote.vaultItems) ? remote.vaultItems : [],
        planB: Array.isArray(remote.planB) && remote.planB.length ? remote.planB : JSON.parse(JSON.stringify(DEFAULT_PLAN_B)),
      };
    } else {
      const mergedVault = typeof mergeItemListsById === 'function'
        ? mergeItemListsById(resState.vaultItems, remote.vaultItems)
        : (Array.isArray(remote.vaultItems) && remoteTs >= localTs ? remote.vaultItems : resState.vaultItems);
      const useRemoteScalars = remoteTs >= localTs;
      const mergedPlanB = Array.isArray(remote.planB) && remote.planB.length
        ? (useRemoteScalars ? remote.planB : resState.planB)
        : resState.planB;
      resState = {
        ...resState,
        emergencyFund: useRemoteScalars ? (Number(remote.emergencyFund) || 0) : resState.emergencyFund,
        emergencyTarget: useRemoteScalars ? (Number(remote.emergencyTarget) || 5000000) : resState.emergencyTarget,
        monthlyMinBurn: useRemoteScalars ? (Number(remote.monthlyMinBurn) || 0) : resState.monthlyMinBurn,
        lastBackupAt:
          String(remote.lastBackupAt || '') > String(resState.lastBackupAt || '')
            ? remote.lastBackupAt
            : resState.lastBackupAt,
        vaultItems: mergedVault,
        planB: mergedPlanB,
        updatedAt: Math.max(localTs, remoteTs),
      };
    }
    saveResState(true);
    const tabEl = document.getElementById('tab-reserves');
    if (tabEl && !tabEl.classList.contains('hidden')) {
      renderReservesTab();
    }
  };

  function getRealTelemetry() {
    // 1. Finance telemetry from real financeState
    let finBalance = 0;
    let monthlyBudget = 3500000;
    let last30Expense = 0;
    try {
      if (typeof financeState !== 'undefined' && financeState) {
        monthlyBudget = Number(financeState.monthlyBudget) || 3500000;
        const txs = Array.isArray(financeState.transactions) ? financeState.transactions : [];
        const now = Date.now();
        const ms30 = 30 * 86400000;
        let inc = 0;
        let exp = 0;
        txs.forEach((tx) => {
          const amt = Number(tx?.amount) || 0;
          if (tx?.type === 'income') inc += amt;
          else if (tx?.type === 'expense') {
            exp += amt;
            const dTs = tx.date ? new Date(tx.date).getTime() : 0;
            if (dTs && now - dTs <= ms30) last30Expense += amt;
          }
        });
        finBalance = Math.max(0, inc - exp);
      }
    } catch (_) {}

    const monthlyBurn = resState.monthlyMinBurn > 0
      ? resState.monthlyMinBurn
      : Math.max(1500000, last30Expense > 500000 ? last30Expense : monthlyBudget);
    const dailyBurn = Math.max(50000, Math.round(monthlyBurn / 30));
    const totalLiquidReserve = Math.max(0, Number(resState.emergencyFund) || 0) + finBalance;
    const runwayDays = Math.round(totalLiquidReserve / dailyBurn);
    const fundPct = resState.emergencyTarget > 0
      ? Math.min(100, Math.round(((Number(resState.emergencyFund) || 0) / resState.emergencyTarget) * 100))
      : 0;

    // 2. Time buffer telemetry from real tasks & weeklyHoursLimit
    const allTasks = typeof tasks !== 'undefined' && Array.isArray(tasks) ? tasks : [];
    const openTasks = allTasks.filter((t) => !t.completed);
    const plannedHours = openTasks.reduce((s, t) => s + (Number(t.hours) || 0), 0);
    const weeklyCap = typeof weeklyHoursLimit !== 'undefined' && Number(weeklyHoursLimit) > 0 ? Number(weeklyHoursLimit) : 40;
    const bufferHours = Math.max(0, Math.round((weeklyCap - plannedHours) * 10) / 10);
    const bufferPct = weeklyCap > 0 ? Math.min(100, Math.round((bufferHours / weeklyCap) * 100)) : 0;

    const today = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : new Date().toISOString().slice(0, 10);
    const overdueCount = openTasks.filter((t) => t.deadline && t.deadline < today).length;

    // 3. Data backup telemetry from real localStorage kano_sv_* keys
    let keyCount = 0;
    let totalBytes = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('kano_sv_')) {
          keyCount++;
          totalBytes += (localStorage.getItem(k) || '').length * 2;
        }
      }
    } catch (_) {}
    const totalKb = Math.max(1, Math.round(totalBytes / 1024));

    let backupDaysAgo = null;
    if (resState.lastBackupAt) {
      const ts = new Date(resState.lastBackupAt).getTime();
      if (!Number.isNaN(ts)) {
        backupDaysAgo = Math.max(0, Math.floor((Date.now() - ts) / 86400000));
      }
    }

    // 4. Composite Readiness Score (0-100)
    const finPts = Math.min(35, Math.round((Math.min(runwayDays, 60) / 60) * 35));
    const timePts = overdueCount === 0
      ? Math.min(25, Math.round((Math.min(bufferPct, 35) / 35) * 25))
      : Math.max(5, 18 - overdueCount * 4);
    const backupPts = backupDaysAgo === null ? 0 : backupDaysAgo <= 7 ? 20 : backupDaysAgo <= 30 ? 12 : 4;
    const vaultPts = Math.min(12, resState.vaultItems.length * 3);
    const planDoneSteps = resState.planB.reduce((s, p) => s + p.steps.filter((st) => st.done).length, 0);
    const planPts = Math.min(8, planDoneSteps * 2);
    const readinessScore = Math.min(100, finPts + timePts + backupPts + vaultPts + planPts);

    return {
      finBalance,
      monthlyBurn,
      dailyBurn,
      totalLiquidReserve,
      runwayDays,
      fundPct,
      plannedHours: Math.round(plannedHours * 10) / 10,
      weeklyCap,
      bufferHours,
      bufferPct,
      overdueCount,
      keyCount,
      totalKb,
      backupDaysAgo,
      readinessScore,
    };
  }

  function renderReservesTab() {
    const wrap = document.getElementById('reservesModuleContainer');
    if (!wrap) return;
    loadResState();
    const tm = getRealTelemetry();

    const scoreTone =
      tm.readinessScore >= 75
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : tm.readinessScore >= 45
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-rose-50 text-rose-700 border-rose-200';

    const backupLabel =
      tm.backupDaysAgo === null
        ? 'Chưa sao lưu'
        : tm.backupDaysAgo === 0
        ? 'Đã sao lưu hôm nay'
        : `${tm.backupDaysAgo} ngày trước`;

    let tabBody = '';

    if (resState.activeTab === 'overview') {
      tabBody = `
        <div class="space-y-3.5">
          <!-- 4 Real-Time Readiness KPI Cards -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div class="csuite-role-card p-3.5 rounded-xl border border-slate-200/90 bg-slate-50/70 flex flex-col justify-between gap-2">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0" style="background:#059669;">
                    <i data-lucide="piggy-bank" class="w-3.5 h-3.5"></i>
                  </span>
                  <div class="min-w-0">
                    <div class="text-xs font-extrabold text-slate-900 leading-none">Quỹ dự phòng</div>
                    <div class="text-[10px] font-semibold text-slate-500 mt-0.5">Mục tiêu ${fmtVnd(resState.emergencyTarget)}</div>
                  </div>
                </div>
                <span class="text-sm font-black text-emerald-700 tabular-nums">${tm.runwayDays} ngày</span>
              </div>
              <div class="space-y-1">
                <div class="flex items-center justify-between text-[11px]">
                  <span class="text-slate-500">Quỹ riêng: <strong class="text-slate-800 tabular-nums">${fmtVnd(resState.emergencyFund)}</strong></span>
                  <span class="font-bold text-emerald-700 tabular-nums">${tm.fundPct}%</span>
                </div>
                <div class="w-full h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                  <div class="h-full bg-emerald-500 rounded-full transition-all" style="width:${tm.fundPct}%"></div>
                </div>
              </div>
            </div>

            <div class="csuite-role-card p-3.5 rounded-xl border border-slate-200/90 bg-slate-50/70 flex flex-col justify-between gap-2">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0" style="background:#2563eb;">
                    <i data-lucide="clock" class="w-3.5 h-3.5"></i>
                  </span>
                  <div class="min-w-0">
                    <div class="text-xs font-extrabold text-slate-900 leading-none">Giờ đệm tuần</div>
                    <div class="text-[10px] font-semibold text-slate-500 mt-0.5">Hạn mức ${tm.weeklyCap}h/tuần</div>
                  </div>
                </div>
                <span class="text-sm font-black text-blue-700 tabular-nums">${tm.bufferHours}h</span>
              </div>
              <div class="text-[11px] font-medium text-slate-600 truncate">
                Đang có ${tm.plannedHours}h việc · ${tm.overdueCount > 0 ? `<strong class="text-rose-600">${tm.overdueCount} việc trễ</strong>` : 'Không trễ hạn'}
              </div>
            </div>

            <div class="csuite-role-card p-3.5 rounded-xl border border-slate-200/90 bg-slate-50/70 flex flex-col justify-between gap-2">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0" style="background:#7c3aed;">
                    <i data-lucide="folder-archive" class="w-3.5 h-3.5"></i>
                  </span>
                  <div class="min-w-0">
                    <div class="text-xs font-extrabold text-slate-900 leading-none">Kho dự phòng</div>
                    <div class="text-[10px] font-semibold text-slate-500 mt-0.5">Link · Đề cương · Liên hệ</div>
                  </div>
                </div>
                <span class="text-sm font-black text-violet-700 tabular-nums">${resState.vaultItems.length} mục</span>
              </div>
              <button type="button" onclick="resSetTab('vault')" class="w-full py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold transition">
                Mở Kho tài nguyên →
              </button>
            </div>

            <div class="csuite-role-card p-3.5 rounded-xl border border-slate-200/90 bg-slate-50/70 flex flex-col justify-between gap-2">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0" style="background:#d97706;">
                    <i data-lucide="hard-drive-download" class="w-3.5 h-3.5"></i>
                  </span>
                  <div class="min-w-0">
                    <div class="text-xs font-extrabold text-slate-900 leading-none">Sao lưu Kano</div>
                    <div class="text-[10px] font-semibold text-slate-500 mt-0.5">${tm.keyCount} phân hệ · ${tm.totalKb} KB</div>
                  </div>
                </div>
                <span class="text-[11px] font-extrabold ${tm.backupDaysAgo === 0 ? 'text-emerald-600' : 'text-amber-600'}">${esc(backupLabel)}</span>
              </div>
              <button type="button" onclick="resExportFullBackup()" class="w-full py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold transition">
                Tải sao lưu ngay ↓
              </button>
            </div>
          </div>

          <!-- 2-Column Management Strip: Emergency Fund + Full Data Backup/Restore -->
          <div class="stk-grid-2">
            <!-- Left: Emergency Fund Controls -->
            <div class="acad-step-box p-3.5 space-y-3 text-xs">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 font-extrabold text-slate-900">
                  <i data-lucide="piggy-bank" class="w-4 h-4 text-emerald-600"></i>
                  <span>Quản lý Quỹ dự phòng tài chính (Runway)</span>
                </div>
                <span class="text-[11px] font-bold text-slate-500 tabular-nums">Chi tối thiểu ~${fmtVnd(tm.dailyBurn)}/ngày</span>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label class="block text-[11px] font-semibold text-slate-500 mb-1">Số tiền quỹ dự phòng hiện có (VNĐ)</label>
                  <input id="resFundInput" type="number" min="0" step="50000" value="${Number(resState.emergencyFund) || 0}"
                    class="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-800 tabular-nums" />
                </div>
                <div>
                  <label class="block text-[11px] font-semibold text-slate-500 mb-1">Mục tiêu quỹ an toàn (VNĐ)</label>
                  <input id="resTargetInput" type="number" min="500000" step="500000" value="${Number(resState.emergencyTarget) || 5000000}"
                    class="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-800 tabular-nums" />
                </div>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <button type="button" onclick="resQuickAddFund(100000)" class="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 border border-slate-200 text-emerald-700 text-[11px] font-bold">+100k</button>
                  <button type="button" onclick="resQuickAddFund(500000)" class="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 border border-slate-200 text-emerald-700 text-[11px] font-bold">+500k</button>
                  <button type="button" onclick="resQuickAddFund(-200000)" class="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 text-rose-600 text-[11px] font-bold">-200k</button>
                </div>
                <button type="button" onclick="resSaveFundSettings()" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition">
                  <i data-lucide="check" class="w-3.5 h-3.5"></i>
                  <span>Lưu quỹ</span>
                </button>
              </div>
              <div class="text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
                Tổng thanh khoản dự phòng (Quỹ riêng + Số dư Tài chính ${fmtVnd(tm.finBalance)}): <strong class="text-slate-900 tabular-nums">${fmtVnd(tm.totalLiquidReserve)}</strong> — đủ duy trì <strong class="text-emerald-700">${tm.runwayDays} ngày</strong>.
              </div>
            </div>

            <!-- Right: 1-Click Full Data Backup & Restore -->
            <div class="acad-step-box p-3.5 space-y-3 text-xs flex flex-col justify-between">
              <div class="space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 font-extrabold text-slate-900">
                    <i data-lucide="shield-check" class="w-4 h-4 text-blue-600"></i>
                    <span>Sao lưu &amp; Khôi phục toàn bộ dữ liệu Kano</span>
                  </div>
                  <span class="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold text-slate-600 tabular-nums">${tm.keyCount} kho · ${tm.totalKb} KB</span>
                </div>
                <p class="text-[11px] text-slate-500 leading-relaxed">
                  Đóng gói trọn bộ dữ liệu Kanban, Thời khóa biểu, Lịch thi, Bảng điểm, Tự học, Tài chính, Sức khỏe, Nhật ký ngày &amp; Quy trình thành 1 file <strong>.json</strong> dự phòng khi đổi máy hoặc xóa nhầm trình duyệt.
                </p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <button type="button" onclick="resExportFullBackup()"
                  class="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">
                  <i data-lucide="download" class="w-3.5 h-3.5"></i>
                  <span>Tải file sao lưu (.json)</span>
                </button>
                <label class="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold cursor-pointer transition">
                  <i data-lucide="upload" class="w-3.5 h-3.5 text-amber-600"></i>
                  <span>Khôi phục từ file</span>
                  <input type="file" accept=".json,application/json" onchange="resImportFullBackup(event)" class="hidden" />
                </label>
              </div>
            </div>
          </div>
        </div>`;
    } else if (resState.activeTab === 'vault') {
      const q = String(resState.vaultQuery || '').trim().toLowerCase();
      const filteredVault = resState.vaultItems.filter((it) => {
        if (resState.vaultFilter !== 'all' && it.category !== resState.vaultFilter) return false;
        if (q) {
          const hay = `${it.title || ''} ${it.value || ''} ${it.note || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const catMeta = (id) => VAULT_CATEGORIES.find((c) => c.id === id) || VAULT_CATEGORIES[1];

      tabBody = `
        <div class="space-y-3">
          <!-- Add new vault item form -->
          <div class="acad-step-box p-3 space-y-2.5 text-xs">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="font-extrabold text-slate-900 flex items-center gap-1.5">
                <i data-lucide="plus-circle" class="w-4 h-4 text-blue-600"></i>
                <span>Thêm tài nguyên / liên hệ dự phòng mới</span>
              </div>
              ${
                resState.vaultItems.length === 0
                  ? `<button type="button" onclick="resSeedStarterVault()" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-blue-600 text-[11px] font-bold">Nạp khung gợi ý nhanh</button>`
                  : ''
              }
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <select id="resVaultCat" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700">
                ${VAULT_CATEGORIES.filter((c) => c.id !== 'all')
                  .map((c) => `<option value="${c.id}">${esc(c.label)}</option>`)
                  .join('')}
              </select>
              <input id="resVaultTitle" type="text" placeholder="Tên mục (VD: Drive đồ án, SĐT chủ trọ...)"
                class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800" />
              <input id="resVaultValue" type="text" placeholder="Link URL / SĐT / Đường dẫn / Mã dự phòng..."
                class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800" />
              <div class="flex items-center gap-1.5">
                <input id="resVaultNote" type="text" placeholder="Ghi chú ngắn..." onkeydown="if(event.key==='Enter') resAddVaultItem()"
                  class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800" />
                <button type="button" onclick="resAddVaultItem()" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0">Lưu</button>
              </div>
            </div>
          </div>

          <!-- Filter + Search Row -->
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 flex-wrap">
              ${VAULT_CATEGORIES.map(
                (c) => `
                <button type="button" onclick="resSetVaultFilter('${c.id}')"
                  class="pb-subtab-btn ${resState.vaultFilter === c.id ? 'is-active' : ''} px-2.5 py-1 rounded-lg text-[11px] font-bold transition">
                  <i data-lucide="${c.icon}" class="w-3 h-3" style="color:${c.color};"></i>
                  <span>${esc(c.label)}</span>
                </button>`
              ).join('')}
            </div>
            <input type="text" value="${esc(resState.vaultQuery)}" oninput="resSetVaultQuery(this.value)" placeholder="Tìm trong kho..."
              class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 w-full sm:w-48" />
          </div>

          <!-- Vault List -->
          ${
            filteredVault.length === 0
              ? `<div class="acad-step-box p-5 text-center text-xs text-slate-500">
                   Chưa có mục dự phòng nào khớp bộ lọc — lưu sẵn link Drive đồ án, GitHub dự phòng, CV PDF và SĐT khẩn cấp để dùng ngay khi cần.
                 </div>`
              : `<div class="grid grid-cols-1 md:grid-cols-2 gap-2">
                  ${filteredVault
                    .map((it) => {
                      const cm = catMeta(it.category);
                      const isUrl = /^https?:\/\//i.test(String(it.value || '').trim());
                      return `
                      <div class="acad-step-box p-3 flex items-start justify-between gap-2.5 text-xs">
                        <div class="flex items-start gap-2.5 min-w-0 flex-1">
                          <span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style="background:${cm.color}18;color:${cm.color};border:1px solid ${cm.color}33;">
                            <i data-lucide="${cm.icon}" class="w-3.5 h-3.5"></i>
                          </span>
                          <div class="min-w-0 flex-1 space-y-0.5">
                            <div class="font-bold text-slate-900 truncate">${esc(it.title)}</div>
                            <div class="text-[11px] text-blue-600 font-medium truncate" title="${esc(it.value)}">${esc(it.value)}</div>
                            ${it.note ? `<div class="text-[10px] text-slate-500 truncate">${esc(it.note)}</div>` : ''}
                          </div>
                        </div>
                        <div class="flex items-center gap-1 shrink-0">
                          <button type="button" onclick="resCopyVaultValue('${it.id}')" title="Copy nội dung"
                            class="w-7 h-7 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center">
                            <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                          </button>
                          ${
                            isUrl
                              ? `<a href="${esc(it.value)}" target="_blank" rel="noopener noreferrer" title="Mở liên kết"
                                   class="w-7 h-7 rounded-lg bg-white hover:bg-blue-50 border border-slate-200 text-blue-600 flex items-center justify-center">
                                   <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                                 </a>`
                              : ''
                          }
                          <button type="button" onclick="resDeleteVaultItem('${it.id}')" title="Xóa mục"
                            class="w-7 h-7 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 text-slate-400 hover:text-rose-500 flex items-center justify-center">
                            <i data-lucide="x" class="w-3.5 h-3.5"></i>
                          </button>
                        </div>
                      </div>`;
                    })
                    .join('')}
                </div>`
          }
        </div>`;
    } else {
      // Tab 3: Contingency Plan B Playbooks
      tabBody = `
        <div class="space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span class="text-slate-500 font-medium">Kịch bản dự phòng giúp xử lý sự cố trong 3 phút mà không bị hoảng loạn</span>
            <button type="button" onclick="resAddCustomPlanB()" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>Thêm kịch bản Plan B</span>
            </button>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            ${resState.planB
              .map((pb) => {
                const doneCount = pb.steps.filter((s) => s.done).length;
                const isCustom = !DEFAULT_PLAN_B.some((d) => d.id === pb.id);
                return `
                <div class="acad-step-box p-3.5 space-y-2.5 flex flex-col justify-between text-xs">
                  <div class="space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2 min-w-0">
                        <span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style="background:${pb.color || '#2563eb'}18;color:${pb.color || '#2563eb'};border:1px solid ${pb.color || '#2563eb'}33;">
                          <i data-lucide="${esc(pb.icon || 'life-buoy')}" class="w-3.5 h-3.5"></i>
                        </span>
                        <strong class="text-xs font-extrabold text-slate-900 truncate">${esc(pb.title)}</strong>
                      </div>
                      <div class="flex items-center gap-1 shrink-0">
                        <span class="text-[10px] font-bold text-slate-500 tabular-nums">${doneCount}/${pb.steps.length}</span>
                        ${isCustom ? `<button type="button" onclick="resDeletePlanB('${pb.id}')" title="Xóa kịch bản" class="w-6 h-6 rounded-md hover:bg-rose-50 text-slate-400 hover:text-rose-500 flex items-center justify-center"><i data-lucide="x" class="w-3 h-3"></i></button>` : ''}
                      </div>
                    </div>
                    <div class="space-y-1.5">
                      ${pb.steps
                        .map(
                          (st) => `
                        <label class="flex items-start gap-2 cursor-pointer p-1.5 rounded-lg bg-white border border-slate-200/70">
                          <input type="checkbox" ${st.done ? 'checked' : ''} onchange="resTogglePlanStep('${pb.id}','${st.id}')" class="mt-0.5 rounded text-emerald-600 shrink-0" />
                          <span class="${st.done ? 'line-through text-slate-400' : 'text-slate-700'} leading-snug">${esc(st.text)}</span>
                        </label>`
                        )
                        .join('')}
                    </div>
                  </div>
                  <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                    <button type="button" onclick="resResetPlanB('${pb.id}')" class="text-[11px] font-bold text-slate-500 hover:text-slate-800">Đặt lại</button>
                    ${
                      pb.actionTab
                        ? `<button type="button" onclick="if(typeof switchTab==='function') switchTab('${esc(pb.actionTab)}')"
                             class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold">${esc(pb.actionLabel || 'Mở công cụ')} →</button>`
                        : ''
                    }
                  </div>
                </div>`;
              })
              .join('')}
          </div>
        </div>`;
    }

    let isCloudSignedIn = false;
    try {
      if (typeof window.isKanoCloudSignedIn === 'function') {
        isCloudSignedIn = Boolean(window.isKanoCloudSignedIn());
      } else if (typeof firebase !== 'undefined' && Array.isArray(firebase.apps) && firebase.apps.length > 0 && typeof firebase.auth === 'function') {
        isCloudSignedIn = Boolean(firebase.auth().currentUser);
      }
    } catch (_) {
      isCloudSignedIn = false;
    }

    wrap.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <i data-lucide="shield-check" class="w-4 h-4 text-emerald-600"></i>
              <span>Tài nguyên dự phòng</span>
            </h2>
            <span class="px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold tabular-nums ${scoreTone}">An toàn: ${tm.readinessScore}/100</span>
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${isCloudSignedIn ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-slate-50 text-slate-500 border-slate-200'}">
              <i data-lucide="${isCloudSignedIn ? 'cloud-check' : 'cloud-off'}" class="w-3 h-3"></i>
              <span>${isCloudSignedIn ? 'Đồng bộ Firebase' : 'Lưu cục bộ'}</span>
            </span>
          </div>
          <div class="inline-flex p-0.5 rounded-xl bg-slate-100 border border-slate-200/80 text-[11px] font-bold flex-wrap">
            <button type="button" onclick="resSetTab('overview')"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition ${resState.activeTab === 'overview' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="piggy-bank" class="w-3.5 h-3.5 text-emerald-600"></i>
              <span>1. Quỹ đệm &amp; Sao lưu</span>
            </button>
            <button type="button" onclick="resSetTab('vault')"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition ${resState.activeTab === 'vault' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="folder-archive" class="w-3.5 h-3.5 text-violet-600"></i>
              <span>2. Kho tài nguyên (${resState.vaultItems.length})</span>
            </button>
            <button type="button" onclick="resSetTab('planb')"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition ${resState.activeTab === 'planb' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="life-buoy" class="w-3.5 h-3.5 text-amber-500"></i>
              <span>3. Kịch bản Plan B</span>
            </button>
          </div>
        </div>
        ${tabBody}
      </div>`;

    if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
      try { lucide.createIcons(); } catch (_) {}
    }
  }

  // Public handlers
  window.renderReservesTab = renderReservesTab;
  window.resSetTab = (tab) => { resState.activeTab = tab; saveResState(); renderReservesTab(); };
  window.resSetVaultFilter = (cat) => { resState.vaultFilter = cat; saveResState(); renderReservesTab(); };
  window.resSetVaultQuery = (q) => { resState.vaultQuery = String(q || ''); renderReservesTab(); };

  window.resQuickAddFund = (delta) => {
    resState.emergencyFund = Math.max(0, (Number(resState.emergencyFund) || 0) + Number(delta || 0));
    saveResState();
    renderReservesTab();
    toast(`Đã cập nhật Quỹ dự phòng: ${fmtVnd(resState.emergencyFund)}`, 'success');
  };

  window.resSaveFundSettings = () => {
    const f = Math.max(0, Number(document.getElementById('resFundInput')?.value) || 0);
    const t = Math.max(500000, Number(document.getElementById('resTargetInput')?.value) || 5000000);
    resState.emergencyFund = f;
    resState.emergencyTarget = t;
    saveResState();
    renderReservesTab();
    toast('Đã lưu thiết lập Quỹ dự phòng!', 'success');
  };

  window.resAddVaultItem = () => {
    const category = document.getElementById('resVaultCat')?.value || 'study';
    const title = String(document.getElementById('resVaultTitle')?.value || '').trim();
    const value = String(document.getElementById('resVaultValue')?.value || '').trim();
    const note = String(document.getElementById('resVaultNote')?.value || '').trim();
    if (!title || !value) { toast('Nhập ít nhất Tên mục và Link/SĐT/Nội dung.'); return; }
    resState.vaultItems.unshift({ id: `rv_${Date.now()}`, category, title, value, note, updatedAt: Date.now() });
    saveResState();
    renderReservesTab();
    toast('Đã lưu vào Kho tài nguyên dự phòng!', 'success');
  };

  window.resSeedStarterVault = () => {
    const starters = [
      { id: `rv_${Date.now()}_1`, category: 'study', title: 'Google Drive Đề cương & Đồ án', value: 'https://drive.google.com', note: 'Thư mục đồng bộ bản gốc tài liệu học kỳ', updatedAt: Date.now() },
      { id: `rv_${Date.now()}_2`, category: 'account', title: 'GitHub Repository dự phòng', value: 'https://github.com', note: 'Lưu mã nguồn bài tập lớn & đồ án nhóm', updatedAt: Date.now() },
      { id: `rv_${Date.now()}_3`, category: 'contact', title: 'Liên hệ khẩn cấp (Người thân / Chủ trọ)', value: 'Cập nhật SĐT tại đây', note: 'Dùng khi mất máy hoặc sự cố đột xuất', updatedAt: Date.now() },
      { id: `rv_${Date.now()}_4`, category: 'device', title: 'Quán cafe / Thư viện 24h dự phòng', value: 'Ghi địa chỉ gần trường/trọ', note: 'Dùng khi phòng trọ cúp điện hoặc mất WiFi', updatedAt: Date.now() },
    ];
    resState.vaultItems = [...starters, ...resState.vaultItems];
    saveResState();
    renderReservesTab();
    toast('Đã nạp 4 mục gợi ý vào Kho tài nguyên!', 'success');
  };

  window.resCopyVaultValue = async (id) => {
    const it = resState.vaultItems.find((x) => x.id === id);
    if (!it) return;
    try {
      await navigator.clipboard.writeText(it.value);
      toast(`Đã copy: ${it.title}`, 'success');
    } catch (_) {
      toast('Không thể copy tự động trên trình duyệt này.');
    }
  };

  window.resDeleteVaultItem = (id) => {
    if (typeof recordSyncDeletion === 'function') recordSyncDeletion(id);
    resState.vaultItems = resState.vaultItems.filter((x) => x.id !== id);
    saveResState();
    renderReservesTab();
  };

  window.resTogglePlanStep = (pbId, stepId) => {
    const pb = resState.planB.find((x) => x.id === pbId);
    const st = pb?.steps.find((s) => s.id === stepId);
    if (!st) return;
    st.done = !st.done;
    saveResState();
    renderReservesTab();
  };

  window.resResetPlanB = (pbId) => {
    const pb = resState.planB.find((x) => x.id === pbId);
    if (!pb) return;
    pb.steps.forEach((s) => { s.done = false; });
    saveResState();
    renderReservesTab();
  };

  window.resAddCustomPlanB = () => {
    const title = prompt('Tên kịch bản dự phòng (VD: Quên thẻ SV khi đi thi):');
    if (!title || !title.trim()) return;
    const raw = prompt('Nhập các bước xử lý cách nhau bằng dấu chấm phẩy (;):');
    if (!raw || !raw.trim()) return;
    const steps = raw.split(';').map((s) => s.trim()).filter(Boolean).slice(0, 6).map((text, i) => ({ id: `cs_${i}`, text, done: false }));
    if (!steps.length) return;
    resState.planB.unshift({ id: `pb_custom_${Date.now()}`, title: title.trim().slice(0, 70), icon: 'life-buoy', color: '#7c3aed', steps });
    saveResState();
    renderReservesTab();
    toast('Đã thêm kịch bản Plan B mới!', 'success');
  };

  window.resDeletePlanB = (pbId) => {
    resState.planB = resState.planB.filter((x) => x.id !== pbId);
    saveResState();
    renderReservesTab();
  };

  window.resExportFullBackup = () => {
    const payload = { app: 'kano-sinh-vien', exportedAt: new Date().toISOString(), data: {} };
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('kano_sv_')) {
          payload.data[k] = localStorage.getItem(k);
        }
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kano-sinh-vien-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      resState.lastBackupAt = payload.exportedAt;
      saveResState();
      renderReservesTab();
      toast('Đã tải file sao lưu toàn bộ dữ liệu Kano (.json)!', 'success');
    } catch (e) {
      toast(`Lỗi xuất sao lưu: ${e.message}`);
    }
  };

  window.resImportFullBackup = (ev) => {
    const file = ev?.target?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const dataMap = parsed && parsed.data && typeof parsed.data === 'object' ? parsed.data : null;
        if (!dataMap) { toast('File sao lưu không đúng định dạng Kano JSON.'); return; }
        const keys = Object.keys(dataMap).filter((k) => k.startsWith('kano_sv_'));
        if (keys.length === 0) { toast('Không tìm thấy dữ liệu kano_sv_ hợp lệ trong file.'); return; }
        if (!confirm(`Khôi phục ${keys.length} phân hệ dữ liệu từ bản sao lưu ${String(parsed.exportedAt || '').slice(0, 10)}? Trang sẽ tải lại để áp dụng.`)) return;
        keys.forEach((k) => {
          if (typeof dataMap[k] === 'string') localStorage.setItem(k, dataMap[k]);
        });
        toast('Đã khôi phục dữ liệu thành công — đang tải lại...', 'success');
        setTimeout(() => location.reload(), 600);
      } catch (_) {
        toast('Không đọc được file JSON sao lưu.');
      }
    };
    reader.readAsText(file);
  };
})();
