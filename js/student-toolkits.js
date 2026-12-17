// ============================================================================
// KANO SINH VIÊN — STUDENT SMART TOOLKITS
// 1. Tài chính thông minh: Bắt giao dịch chuyển khoản · Chia tiền phòng/ăn nhóm · Cảnh báo chi ngày an toàn
// 2. Học tập & Ôn thi: Giải đề cương chuẩn cấu trúc · Tiểu luận & Trích dẫn APA/IEEE/Harvard/TCVN · Lịch ôn sát ngày thi
// 3. Làm việc nhóm: Chia việc nhanh qua tin nhắn · Nhắc deadline thành viên · Tổng hợp & Đánh giá đóng góp cuối kỳ
// ============================================================================
(function () {
  'use strict';

  const FIN_TK_KEY = 'kano_sv_finance_toolkit_v1';
  const ACAD_TK_KEY = 'kano_sv_academic_toolkit_v1';
  const TEAM_TK_KEY = 'kano_sv_teamwork_v1';
  const WORKER_AI_ENDPOINT = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/ai-advisor';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtVnd(amount) {
    return `${Math.round(Number(amount) || 0).toLocaleString('vi-VN')}đ`;
  }

  function todayIso() {
    if (typeof getOffsetDateStr === 'function') return getOffsetDateStr(0);
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function toast(msg, type = 'info') {
    if (typeof showToast === 'function') showToast(msg, type);
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      toast(successMsg || 'Đã sao chép vào bộ nhớ tạm!', 'success');
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        toast(successMsg || 'Đã sao chép vào bộ nhớ tạm!', 'success');
      } catch (__) {
        toast('Không thể tự sao chép, vui lòng bôi đen và copy thủ công.');
      }
      ta.remove();
    }
  }

  function refreshIcons() {
    if (typeof lucide !== 'undefined' && lucide && typeof lucide.createIcons === 'function') {
      try { lucide.createIcons(); } catch (_) {}
    }
  }

  // ==========================================================================
  // MODULE 1: TÀI CHÍNH THÔNG MINH
  // ==========================================================================
  let finTk = {
    collapsed: true,
    _defaultCollapsedV2: true,
    activeTab: 'guard', // 'guard' | 'parser' | 'split'
    customDailyLimit: 0, // 0 = auto calculate from monthlyBudget
    smsInput: '',
    parsedDrafts: [],
    splitMode: 'group', // 'group' | 'room'
    groupMembers: ['Tôi', 'Minh', 'Lan'],
    groupExpenses: [], // { id, payer, amount, desc, participants: [] }
    roomBill: {
      people: 3,
      rent: 3600000,
      elecOld: 120,
      elecNew: 185,
      elecRate: 3800,
      waterOld: 15,
      waterNew: 22,
      waterRate: 18000,
      wifi: 200000,
      other: 100000,
    },
  };

  function loadFinTk() {
    try {
      const raw = localStorage.getItem(FIN_TK_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        finTk = {
          ...finTk,
          ...p,
          collapsed: p._defaultCollapsedV2 ? Boolean(p.collapsed) : true,
          _defaultCollapsedV2: true,
          groupMembers: Array.isArray(p.groupMembers) && p.groupMembers.length ? p.groupMembers : finTk.groupMembers,
          groupExpenses: Array.isArray(p.groupExpenses) ? p.groupExpenses : [],
          roomBill: { ...finTk.roomBill, ...(p.roomBill || {}) },
          parsedDrafts: [],
        };
      }
    } catch (_) {}
  }

  function saveFinTk() {
    try {
      const { parsedDrafts, ...persistable } = finTk;
      localStorage.setItem(FIN_TK_KEY, JSON.stringify(persistable));
    } catch (_) {}
  }

  function inferFinanceCategory(text, type) {
    const t = String(text || '').toLowerCase();
    if (type === 'income') {
      if (/lương|part[\s-]?time|học bổng|trợ cấp|thưởng|freelance|hoàn tiền/.test(t)) return 'saving';
      return 'saving';
    }
    if (/học phí|sách|giáo trình|khóa học|ielts|toeic|photo|in ấn|coursera|udemy|chatgpt|tool|laptop/.test(t)) return 'invest';
    if (/tiết kiệm|gửi tiết kiệm|dự phòng|quỹ|đầu tư|chứng chỉ quỹ/.test(t)) return 'saving';
    if (/trà sữa|highlands|phúc long|katina|starbucks|shopee|lazada|tiktok shop|game|nạp thẻ|rạp phim|cgv|lotte cinema|nhậu|bia|bar|karaoke|quần áo|mỹ phẩm/.test(t)) return 'impulse';
    return 'essential';
  }

  function parseSingleBankLine(rawLine) {
    const line = String(rawLine || '').trim();
    if (!line || line.length < 4) return null;

    // Detect bank / e-wallet
    const bankMatch = line.match(/\b(VCB|Vietcombank|MB|MBBank|TCB|Techcombank|ACB|BIDV|VietinBank|TPBank|VPBank|Sacombank|SHB|OCB|VIB|MoMo|ZaloPay|Cake|Timo|ShopeePay)\b/i);
    const bank = bankMatch ? bankMatch[1].toUpperCase() : '';

    // Detect amount with optional +/- sign and unit
    let type = 'expense';
    let amount = 0;

    // Pattern 1: Explicit +/- followed by number (e.g. -85,000 VND, +2.500.000đ, -45k, +1.5tr)
    const signedMatch = line.match(/([+-])\s*(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(triệu|tr|k|nghìn|ngàn|vnđ|vnd|đ|d\b)?/i);
    // Pattern 2: Keywords like "giam", "tang", "tru", "nhan", "thanh toan", "chuyen khoan"
    const kwMatch = line.match(/(?:số tiền|so tien|giao dịch|giao dich|thanh toán|thanh toan|chuyển|chuyen|nhận|nhan|trừ|tru|tăng|tang|giảm|giam|chi|thu)\s*:?\s*([+-])?\s*(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(triệu|tr|k|nghìn|ngàn|vnđ|vnd|đ|d\b)?/i);
    // Pattern 3: Standalone currency amount (e.g. 120.000đ, 45k, 2.5tr)
    const unitMatch = line.match(/(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(triệu|tr|k|nghìn|ngàn|vnđ|vnd|đ)\b/i);

    const parseAmountToken = (numStr, unitStr) => {
      const unit = String(unitStr || '').toLowerCase();
      let n = 0;
      if (/^\d{1,3}(?:[.,]\d{3})+$/.test(numStr)) {
        n = Number(numStr.replace(/[.,]/g, ''));
      } else {
        n = Number(numStr.replace(',', '.'));
      }
      if (!Number.isFinite(n) || n <= 0) return 0;
      if (unit === 'triệu' || unit === 'tr') return Math.round(n * 1_000_000);
      if (unit === 'k' || unit === 'nghìn' || unit === 'ngàn') return Math.round(n * 1_000);
      return Math.round(n);
    };

    if (signedMatch) {
      type = signedMatch[1] === '+' ? 'income' : 'expense';
      amount = parseAmountToken(signedMatch[2], signedMatch[3]);
    } else if (kwMatch) {
      const sign = kwMatch[1];
      const lower = line.toLowerCase();
      if (sign === '+' || /\b(nhận|nhan|tăng|tang|thu|hoàn tiền|hoan tien|lương|luong|trợ cấp)\b/.test(lower)) {
        type = 'income';
      }
      amount = parseAmountToken(kwMatch[2], kwMatch[3]);
    } else if (unitMatch) {
      const lower = line.toLowerCase();
      if (/\b(nhận|nhan|tăng|tang|thu|lương|luong|trợ cấp|học bổng)\b/.test(lower)) type = 'income';
      amount = parseAmountToken(unitMatch[1], unitMatch[2]);
    }

    if (amount < 1000) return null;

    // Extract date if present (DD/MM/YYYY or DD/MM or YYYY-MM-DD)
    let date = todayIso();
    const isoDateMatch = line.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
    const vnDateMatch = line.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](20\d{2}))?\b/);
    if (isoDateMatch) {
      date = `${isoDateMatch[1]}-${isoDateMatch[2]}-${isoDateMatch[3]}`;
    } else if (vnDateMatch) {
      const dd = String(vnDateMatch[1]).padStart(2, '0');
      const mm = String(vnDateMatch[2]).padStart(2, '0');
      const yyyy = vnDateMatch[3] || String(new Date().getFullYear());
      if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
        date = `${yyyy}-${mm}-${dd}`;
      }
    }

    // Extract clean description
    let title = '';
    const ndMatch = line.match(/(?:ND|Nội dung|Noi dung|Ref|Content|Memo|Mô tả)\s*:?\s*([^.;\n]{2,90})/i);
    if (ndMatch) {
      title = ndMatch[1].trim();
    } else {
      title = line
        .replace(/\b(SD|Số dư|So du|Bal|Balance)\s*:?\s*[\d.,]+\s*(?:vnđ|vnd|đ)?/gi, '')
        .replace(/([+-])\s*(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(triệu|tr|k|nghìn|ngàn|vnđ|vnd|đ|d\b)?/gi, '')
        .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '')
        .replace(/\b\d{1,2}[\/\-]\d{1,2}(?:[\/\-]20\d{2})?\b/g, '')
        .replace(/\b(TK|STK)\s*\d+[*x\d]*/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 72);
    }
    if (!title || title.length < 2) {
      title = `${type === 'income' ? 'Nhận chuyển khoản' : 'Chuyển khoản'}${bank ? ` ${bank}` : ''}`;
    } else if (bank && !title.toUpperCase().includes(bank)) {
      title = `[${bank}] ${title}`;
    }

    const category = inferFinanceCategory(title + ' ' + line, type);

    // Check duplicate against existing financeState.transactions
    const existingTxs = typeof financeState !== 'undefined' && Array.isArray(financeState.transactions) ? financeState.transactions : [];
    const isDuplicate = existingTxs.some(
      (tx) =>
        tx.type === type &&
        Number(tx.amount) === amount &&
        String(tx.date || '') === date &&
        String(tx.title || '').toLowerCase() === title.toLowerCase()
    );

    return {
      id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      selected: !isDuplicate,
      isDuplicate,
      bank,
      type,
      amount,
      date,
      title,
      category,
    };
  }

  function computeDailySpendGuard() {
    const txs = typeof financeState !== 'undefined' && Array.isArray(financeState.transactions) ? financeState.transactions : [];
    const monthlyBudget = typeof financeState !== 'undefined' ? Number(financeState.monthlyBudget) || 3500000 : 3500000;
    const today = todayIso();
    const ym = today.slice(0, 7);
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const dayOfMonth = now.getDate();
    const remainingDaysInclToday = Math.max(1, daysInMonth - dayOfMonth + 1);
    const remainingDaysAfterToday = Math.max(1, daysInMonth - dayOfMonth);

    let todayExpense = 0;
    let monthExpenseBeforeToday = 0;
    let monthTotalExpense = 0;

    txs.forEach((tx) => {
      if (!tx || tx.type !== 'expense') return;
      const amt = Number(tx.amount) || 0;
      const d = String(tx.date || '');
      if (d === today) {
        todayExpense += amt;
        monthTotalExpense += amt;
      } else if (!d || d.startsWith(ym)) {
        monthExpenseBeforeToday += amt;
        monthTotalExpense += amt;
      }
    });

    const autoDailyLimit = Math.max(20000, Math.floor(Math.max(0, monthlyBudget - monthExpenseBeforeToday) / remainingDaysInclToday));
    const dailyLimit = finTk.customDailyLimit > 0 ? finTk.customDailyLimit : autoDailyLimit;
    const pct = dailyLimit > 0 ? Math.round((todayExpense / dailyLimit) * 100) : 0;
    const remainingToday = dailyLimit - todayExpense;
    const nextDaysSuggested = Math.max(0, Math.floor(Math.max(0, monthlyBudget - monthTotalExpense) / remainingDaysAfterToday));

    let status = 'safe';
    if (todayExpense > dailyLimit) status = 'danger';
    else if (pct >= 80) status = 'warn';

    return {
      monthlyBudget,
      todayExpense,
      monthTotalExpense,
      dailyLimit,
      autoDailyLimit,
      pct,
      remainingToday,
      remainingDaysInclToday,
      nextDaysSuggested,
      status,
    };
  }

  function computeGroupSettlements() {
    const members = finTk.groupMembers.filter((m) => String(m || '').trim());
    const paidMap = {};
    const owedMap = {};
    members.forEach((m) => {
      paidMap[m] = 0;
      owedMap[m] = 0;
    });

    let totalSpent = 0;
    finTk.groupExpenses.forEach((exp) => {
      const amt = Number(exp.amount) || 0;
      if (amt <= 0) return;
      totalSpent += amt;
      if (paidMap[exp.payer] !== undefined) paidMap[exp.payer] += amt;
      const parts = Array.isArray(exp.participants) && exp.participants.length
        ? exp.participants.filter((p) => owedMap[p] !== undefined)
        : members;
      if (parts.length > 0) {
        const share = amt / parts.length;
        parts.forEach((p) => { owedMap[p] += share; });
      }
    });

    const debtors = [];
    const creditors = [];
    const summary = members.map((m) => {
      const net = Math.round((paidMap[m] || 0) - (owedMap[m] || 0));
      if (net < -500) debtors.push({ name: m, amount: Math.abs(net) });
      else if (net > 500) creditors.push({ name: m, amount: net });
      return { name: m, paid: Math.round(paidMap[m] || 0), owed: Math.round(owedMap[m] || 0), net };
    });

    debtors.sort((a, b) => b.amount - a.amount);
    creditors.sort((a, b) => b.amount - a.amount);

    const transfers = [];
    let i = 0;
    let j = 0;
    while (i < debtors.length && j < creditors.length) {
      const d = debtors[i];
      const c = creditors[j];
      const pay = Math.min(d.amount, c.amount);
      if (pay >= 500) {
        transfers.push({ from: d.name, to: c.name, amount: Math.round(pay) });
      }
      d.amount -= pay;
      c.amount -= pay;
      if (d.amount < 500) i++;
      if (c.amount < 500) j++;
    }

    return { totalSpent: Math.round(totalSpent), summary, transfers };
  }

  function computeRoomBillBreakdown() {
    const r = finTk.roomBill;
    const people = Math.max(1, Number(r.people) || 1);
    const rent = Math.max(0, Number(r.rent) || 0);
    const elecUnits = Math.max(0, (Number(r.elecNew) || 0) - (Number(r.elecOld) || 0));
    const elecCost = elecUnits * Math.max(0, Number(r.elecRate) || 0);
    const waterUnits = Math.max(0, (Number(r.waterNew) || 0) - (Number(r.waterOld) || 0));
    const waterCost = waterUnits * Math.max(0, Number(r.waterRate) || 0);
    const wifi = Math.max(0, Number(r.wifi) || 0);
    const other = Math.max(0, Number(r.other) || 0);
    const total = rent + elecCost + waterCost + wifi + other;
    const perPerson = Math.round(total / people);
    return { people, rent, elecUnits, elecCost, waterUnits, waterCost, wifi, other, total, perPerson };
  }

  function renderFinanceSmartToolkit() {
    const wrap = document.getElementById('financeSmartToolkitContainer');
    if (!wrap) return;

    const guard = computeDailySpendGuard();
    const guardTone =
      guard.status === 'danger'
        ? { box: 'bg-rose-50 border-rose-300 text-rose-900', bar: 'bg-rose-500', badge: 'bg-rose-600 text-white', label: 'VƯỢT NGƯỠNG AN TOÀN' }
        : guard.status === 'warn'
        ? { box: 'bg-amber-50 border-amber-300 text-amber-900', bar: 'bg-amber-500', badge: 'bg-amber-600 text-white', label: 'SẮP CHẠM TRẦN NGÀY' }
        : { box: 'bg-emerald-50 border-emerald-200 text-emerald-900', bar: 'bg-emerald-500', badge: 'bg-emerald-600 text-white', label: 'TRONG NGƯỠNG AN TOÀN' };

    const cats = typeof getAllFinanceCategories === 'function' ? getAllFinanceCategories() : {
      essential: { name: 'Thiết yếu' },
      invest: { name: 'Học tập' },
      saving: { name: 'Tiết kiệm' },
      impulse: { name: 'Cảm tính' },
    };

    let tabBody = '';
    if (finTk.activeTab === 'guard') {
      tabBody = `
        <div class="space-y-4">
          <div class="p-4 rounded-2xl border ${guardTone.box} space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold ${guardTone.badge}">${guardTone.label}</span>
                <span class="text-xs font-bold">Chi hôm nay (${todayIso().split('-').reverse().join('/')})</span>
              </div>
              <div class="text-sm font-extrabold tabular-nums">
                ${fmtVnd(guard.todayExpense)} / ${fmtVnd(guard.dailyLimit)} (${guard.pct}%)
              </div>
            </div>
            <div class="w-full h-2.5 rounded-full bg-white/80 overflow-hidden border border-black/5">
              <div class="h-full ${guardTone.bar} rounded-full transition-all" style="width:${Math.min(100, guard.pct)}%"></div>
            </div>
            <div class="text-xs leading-relaxed">
              ${
                guard.status === 'danger'
                  ? `⚠️ Bạn đã chi vượt ngưỡng an toàn hôm nay <strong>${fmtVnd(Math.abs(guard.remainingToday))}</strong>. Để không vỡ ngân sách tháng (${fmtVnd(guard.monthlyBudget)}), mức chi an toàn cho <strong>${guard.remainingDaysInclToday - 1} ngày còn lại</strong> nên giảm xuống còn khoảng <strong>${fmtVnd(guard.nextDaysSuggested)}/ngày</strong>.`
                  : guard.status === 'warn'
                  ? `⚡ Hôm nay bạn chỉ còn dư <strong>${fmtVnd(Math.max(0, guard.remainingToday))}</strong> trước khi chạm trần ngày. Hạn chế chi cảm tính buổi tối nhé!`
                  : `✅ Hôm nay bạn còn dư <strong>${fmtVnd(guard.remainingToday)}</strong> trong ngưỡng an toàn (còn ${guard.remainingDaysInclToday} ngày trong tháng).`
              }
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <div class="text-xs text-slate-600">
              <div class="font-bold text-slate-800">Cài đặt ngưỡng chi ngày an toàn</div>
              <div>Tự động theo ngân sách tháng: <strong>${fmtVnd(guard.autoDailyLimit)}/ngày</strong> (để <code>0</code> để dùng tự động).</div>
            </div>
            <div class="flex items-center gap-2">
              <input id="stkDailyLimitInput" type="number" min="0" step="10000" value="${finTk.customDailyLimit || ''}" placeholder="${guard.autoDailyLimit}"
                class="w-32 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800" />
              <button type="button" onclick="stkSaveDailyLimit()"
                class="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">Lưu ngưỡng</button>
              ${finTk.customDailyLimit > 0 ? `<button type="button" onclick="stkResetDailyLimit()" class="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-600">Tự động</button>` : ''}
            </div>
          </div>
        </div>`;
    } else if (finTk.activeTab === 'parser') {
      tabBody = `
        <div class="space-y-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>Dán 1 hoặc nhiều tin nhắn biến động số dư (<strong>VCB, MB, Techcombank, ACB, BIDV, MoMo, ZaloPay...</strong>) — tự tách Thu/Chi, số tiền &amp; phân loại danh mục:</span>
            <button type="button" onclick="if(typeof openUserBankWebhookModal==='function') openUserBankWebhookModal()"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
              <i data-lucide="zap" class="w-3 h-3"></i> Bật tự động 24/7 (SePay/Shortcut)
            </button>
          </div>
          <textarea id="stkSmsInput" rows="3"
            placeholder="Ví dụ (mỗi dòng 1 giao dịch):&#10;VCB -45,000 VND luc 12:15 17/12 ND: Com tam trua&#10;MB +1.500.000d Luong parttime tuan 2&#10;MoMo -65k Tra sua Highlands"
            class="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 text-xs text-slate-800 focus:outline-none">${esc(finTk.smsInput)}</textarea>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" onclick="stkParseBankSms()"
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition">
              <i data-lucide="scan-line" class="w-3.5 h-3.5"></i> Phân tích giao dịch
            </button>
            <button type="button" onclick="stkFillSampleSms()"
              class="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold transition">
              Dùng mẫu thử
            </button>
            ${
              finTk.parsedDrafts.length > 0
                ? `<button type="button" onclick="stkCommitParsedSms()"
                    class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition">
                    <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i> Ghi ${finTk.parsedDrafts.filter((d) => d.selected).length} giao dịch vào sổ
                  </button>`
                : ''
            }
          </div>

          ${
            finTk.parsedDrafts.length > 0
              ? `<div class="space-y-2 pt-1">
                  ${finTk.parsedDrafts
                    .map(
                      (d, idx) => `
                    <div class="p-3 rounded-xl border ${d.selected ? 'bg-white border-blue-200' : 'bg-slate-50 border-slate-200 opacity-60'} flex flex-wrap items-center justify-between gap-2 text-xs">
                      <label class="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                        <input type="checkbox" ${d.selected ? 'checked' : ''} onchange="stkToggleParsedDraft(${idx})" class="w-4 h-4 rounded text-blue-600" />
                        <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold ${d.type === 'income' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">${d.type === 'income' ? 'THU' : 'CHI'}</span>
                        <strong class="tabular-nums ${d.type === 'income' ? 'text-emerald-700' : 'text-rose-700'}">${d.type === 'income' ? '+' : '-'}${fmtVnd(d.amount)}</strong>
                        <span class="truncate text-slate-800 font-semibold">${esc(d.title)}</span>
                        <span class="text-[10px] text-slate-400 shrink-0">${esc(d.date)}</span>
                        ${d.isDuplicate ? `<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">Có thể trùng</span>` : ''}
                      </label>
                      <select onchange="stkSetDraftCategory(${idx}, this.value)" class="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                        ${Object.keys(cats)
                          .map((k) => `<option value="${esc(k)}" ${d.category === k ? 'selected' : ''}>${esc(cats[k].name || k)}</option>`)
                          .join('')}
                      </select>
                    </div>`
                    )
                    .join('')}
                </div>`
              : ''
          }
        </div>`;
    } else {
      // Split tab: Group meal/outing OR Room rent/utilities
      const groupCalc = computeGroupSettlements();
      const roomCalc = computeRoomBillBreakdown();
      tabBody = `
        <div class="space-y-4">
          <div class="flex items-center gap-2">
            <button type="button" onclick="stkSetSplitMode('group')"
              class="px-3 py-1.5 rounded-xl text-xs font-bold border transition ${finTk.splitMode === 'group' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-200'}">
              🍜 Chia tiền ăn / đi chơi nhóm
            </button>
            <button type="button" onclick="stkSetSplitMode('room')"
              class="px-3 py-1.5 rounded-xl text-xs font-bold border transition ${finTk.splitMode === 'room' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-200'}">
              🏠 Chia tiền phòng trọ (Điện/Nước)
            </button>
          </div>

          ${
            finTk.splitMode === 'group'
              ? `
            <div class="stk-grid-2">
              <div class="space-y-3">
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                  <div class="text-xs font-extrabold text-slate-800">1. Thành viên nhóm (${finTk.groupMembers.length})</div>
                  <div class="flex flex-wrap gap-1.5">
                    ${finTk.groupMembers
                      .map(
                        (m, i) => `
                      <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-xs font-bold text-slate-700">
                        ${esc(m)}
                        ${finTk.groupMembers.length > 2 ? `<button type="button" onclick="stkRemoveGroupMember(${i})" class="text-slate-400 hover:text-rose-600">×</button>` : ''}
                      </span>`
                      )
                      .join('')}
                  </div>
                  <div class="flex gap-2">
                    <input id="stkNewMemberInput" type="text" placeholder="Thêm tên bạn..." onkeydown="if(event.key==='Enter') stkAddGroupMember()"
                      class="flex-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs" />
                    <button type="button" onclick="stkAddGroupMember()" class="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold">Thêm</button>
                  </div>
                </div>

                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                  <div class="text-xs font-extrabold text-slate-800">2. Thêm hóa đơn đã trả</div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select id="stkExpPayer" class="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold">
                      ${finTk.groupMembers.map((m) => `<option value="${esc(m)}">Người trả: ${esc(m)}</option>`).join('')}
                    </select>
                    <input id="stkExpAmount" type="number" min="1000" step="1000" placeholder="Số tiền (VNĐ)..."
                      class="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold" />
                  </div>
                  <input id="stkExpDesc" type="text" placeholder="Nội dung (VD: Lẩu nướng, Grab, Nước uống...)"
                    class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs" />
                  <div class="text-[11px] text-slate-500">Chia cho:
                    <div class="flex flex-wrap gap-2 mt-1">
                      ${finTk.groupMembers
                        .map(
                          (m) => `
                        <label class="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input type="checkbox" class="stk-exp-part" value="${esc(m)}" checked />
                          <span>${esc(m)}</span>
                        </label>`
                        )
                        .join('')}
                    </div>
                  </div>
                  <button type="button" onclick="stkAddGroupExpense()"
                    class="w-full py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">+ Thêm khoản chi nhóm</button>
                </div>
              </div>

              <div class="space-y-3">
                <div class="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
                  <div class="flex items-center justify-between gap-2">
                    <div class="text-xs font-extrabold text-emerald-900">3. Bảng chốt tiền tối ưu</div>
                    <span class="text-xs font-extrabold text-emerald-700 tabular-nums">Tổng: ${fmtVnd(groupCalc.totalSpent)}</span>
                  </div>
                  ${
                    groupCalc.transfers.length === 0
                      ? `<div class="text-xs text-slate-500">Thêm hóa đơn ở cột trái để tự động tính số tiền mỗi người cần chuyển.</div>`
                      : `<div class="space-y-1.5">
                          ${groupCalc.transfers
                            .map(
                              (t) => `
                            <div class="p-2.5 rounded-xl bg-white border border-emerald-200 flex items-center justify-between text-xs">
                              <span><strong>${esc(t.from)}</strong> → <strong>${esc(t.to)}</strong></span>
                              <span class="font-extrabold text-rose-600 tabular-nums">${fmtVnd(t.amount)}</span>
                            </div>`
                            )
                            .join('')}
                        </div>`
                  }
                  <div class="flex flex-wrap gap-2 pt-1">
                    <button type="button" onclick="stkCopyGroupSplitMsg()" class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Copy tin gửi nhóm</button>
                    <button type="button" onclick="stkLogMyGroupShare()" class="px-3 py-1.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 text-xs font-bold">Ghi phần của Tôi vào sổ</button>
                    ${finTk.groupExpenses.length ? `<button type="button" onclick="stkClearGroupExpenses()" class="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-rose-600 text-xs font-bold">Xóa đợt này</button>` : ''}
                  </div>
                </div>

                ${
                  finTk.groupExpenses.length > 0
                    ? `<div class="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5">
                        <div class="text-[11px] font-extrabold text-slate-500 uppercase">Các hóa đơn đã nhập (${finTk.groupExpenses.length})</div>
                        ${finTk.groupExpenses
                          .map(
                            (e, idx) => `
                          <div class="flex items-center justify-between gap-2 text-xs py-1 border-b border-slate-100">
                            <div class="min-w-0 truncate"><strong>${esc(e.payer)}</strong> trả ${fmtVnd(e.amount)} · ${esc(e.desc)}</div>
                            <button type="button" onclick="stkRemoveGroupExpense(${idx})" class="text-rose-500 font-bold shrink-0">✕</button>
                          </div>`
                          )
                          .join('')}
                      </div>`
                    : ''
                }
              </div>
            </div>`
              : `
            <div class="stk-grid-2">
              <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5 text-xs">
                <div class="font-extrabold text-slate-800">Thông số phòng trọ tháng này</div>
                <div class="grid grid-cols-2 gap-2">
                  <label class="space-y-1"><span class="text-[11px] text-slate-500 font-semibold">Số người ở</span>
                    <input type="number" min="1" value="${finTk.roomBill.people}" onchange="stkUpdateRoomBill('people', this.value)" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white font-bold" /></label>
                  <label class="space-y-1"><span class="text-[11px] text-slate-500 font-semibold">Tiền phòng (đ)</span>
                    <input type="number" min="0" step="100000" value="${finTk.roomBill.rent}" onchange="stkUpdateRoomBill('rent', this.value)" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white font-bold" /></label>
                  <label class="space-y-1"><span class="text-[11px] text-slate-500 font-semibold">Điện cũ (kWh)</span>
                    <input type="number" min="0" value="${finTk.roomBill.elecOld}" onchange="stkUpdateRoomBill('elecOld', this.value)" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white" /></label>
                  <label class="space-y-1"><span class="text-[11px] text-slate-500 font-semibold">Điện mới (kWh)</span>
                    <input type="number" min="0" value="${finTk.roomBill.elecNew}" onchange="stkUpdateRoomBill('elecNew', this.value)" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white" /></label>
                  <label class="space-y-1"><span class="text-[11px] text-slate-500 font-semibold">Giá điện (đ/kWh)</span>
                    <input type="number" min="0" step="100" value="${finTk.roomBill.elecRate}" onchange="stkUpdateRoomBill('elecRate', this.value)" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white" /></label>
                  <label class="space-y-1"><span class="text-[11px] text-slate-500 font-semibold">Nước cũ → mới (m³)</span>
                    <div class="flex gap-1">
                      <input type="number" min="0" value="${finTk.roomBill.waterOld}" onchange="stkUpdateRoomBill('waterOld', this.value)" class="w-1/2 px-2 py-1.5 rounded-xl border border-slate-200 bg-white" />
                      <input type="number" min="0" value="${finTk.roomBill.waterNew}" onchange="stkUpdateRoomBill('waterNew', this.value)" class="w-1/2 px-2 py-1.5 rounded-xl border border-slate-200 bg-white" />
                    </div></label>
                  <label class="space-y-1"><span class="text-[11px] text-slate-500 font-semibold">Giá nước (đ/m³)</span>
                    <input type="number" min="0" step="1000" value="${finTk.roomBill.waterRate}" onchange="stkUpdateRoomBill('waterRate', this.value)" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white" /></label>
                  <label class="space-y-1"><span class="text-[11px] text-slate-500 font-semibold">WiFi + Rác/Xe (đ)</span>
                    <div class="flex gap-1">
                      <input type="number" min="0" step="10000" value="${finTk.roomBill.wifi}" onchange="stkUpdateRoomBill('wifi', this.value)" title="WiFi" class="w-1/2 px-2 py-1.5 rounded-xl border border-slate-200 bg-white" />
                      <input type="number" min="0" step="10000" value="${finTk.roomBill.other}" onchange="stkUpdateRoomBill('other', this.value)" title="Rác / Gửi xe" class="w-1/2 px-2 py-1.5 rounded-xl border border-slate-200 bg-white" />
                    </div></label>
                </div>
              </div>

              <div class="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2.5 text-xs flex flex-col justify-between">
                <div class="space-y-1.5">
                  <div class="font-extrabold text-blue-900">Chi tiết tiền phòng tháng này</div>
                  <div class="flex justify-between"><span>Tiền phòng:</span><strong class="tabular-nums">${fmtVnd(roomCalc.rent)}</strong></div>
                  <div class="flex justify-between"><span>Tiền điện (${roomCalc.elecUnits} kWh):</span><strong class="tabular-nums">${fmtVnd(roomCalc.elecCost)}</strong></div>
                  <div class="flex justify-between"><span>Tiền nước (${roomCalc.waterUnits} m³):</span><strong class="tabular-nums">${fmtVnd(roomCalc.waterCost)}</strong></div>
                  <div class="flex justify-between"><span>WiFi &amp; Dịch vụ khác:</span><strong class="tabular-nums">${fmtVnd(roomCalc.wifi + roomCalc.other)}</strong></div>
                  <div class="pt-2 border-t border-blue-200 flex justify-between text-sm font-extrabold text-slate-900">
                    <span>Tổng cả phòng:</span><span class="tabular-nums">${fmtVnd(roomCalc.total)}</span>
                  </div>
                  <div class="p-2.5 rounded-xl bg-white border border-blue-200 flex justify-between items-center text-sm font-extrabold text-blue-700">
                    <span>Mỗi người (${roomCalc.people} bạn):</span>
                    <span class="tabular-nums">${fmtVnd(roomCalc.perPerson)}</span>
                  </div>
                </div>
                <div class="flex flex-wrap gap-2 pt-2">
                  <button type="button" onclick="stkCopyRoomBillMsg()" class="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold">Copy gửi nhóm phòng</button>
                  <button type="button" onclick="stkLogRoomShareToFinance()" class="px-3 py-1.5 rounded-xl bg-white border border-blue-300 text-blue-800 text-xs font-bold">Ghi phần của Tôi vào sổ</button>
                </div>
              </div>
            </div>`
          }
        </div>`;
    }

    wrap.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <i data-lucide="shield-check" class="w-4 h-4 text-emerald-600"></i>
              <span>Bộ công cụ Tài chính thông minh</span>
            </h3>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 tabular-nums">Chi ngày ${guard.pct}%</span>
          </div>
          <div class="flex items-center gap-1.5 flex-wrap">
            ${
              !finTk.collapsed
                ? `<div class="inline-flex p-0.5 rounded-xl bg-slate-100 border border-slate-200/80 text-[11px] font-bold flex-wrap">
                     <button type="button" onclick="stkSetFinTab('guard')"
                       class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition ${finTk.activeTab === 'guard' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
                       <i data-lucide="shield-alert" class="w-3.5 h-3.5 ${guard.status === 'danger' ? 'text-rose-600' : 'text-emerald-600'}"></i>
                       <span>Chi ngày</span>
                     </button>
                     <button type="button" onclick="stkSetFinTab('parser')"
                       class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition ${finTk.activeTab === 'parser' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
                       <i data-lucide="smartphone" class="w-3.5 h-3.5 text-blue-600"></i>
                       <span>Bắt CK</span>
                     </button>
                     <button type="button" onclick="stkSetFinTab('split')"
                       class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition ${finTk.activeTab === 'split' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
                       <i data-lucide="calculator" class="w-3.5 h-3.5 text-violet-600"></i>
                       <span>Chia tiền</span>
                     </button>
                   </div>`
                : ''
            }
            <button type="button" onclick="stkToggleFinCollapsed()" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-600">
              ${finTk.collapsed ? 'Mở ▾' : 'Thu gọn ▴'}
            </button>
          </div>
        </div>
        ${finTk.collapsed ? '' : tabBody}
      </div>`;
    refreshIcons();
  }

  // Finance Toolkit window handlers
  window.stkToggleFinCollapsed = (forceVal) => {
    finTk.collapsed = typeof forceVal === 'boolean' ? forceVal : !finTk.collapsed;
    saveFinTk();
    renderFinanceSmartToolkit();
  };
  window.stkSetFinTab = (tab) => { finTk.activeTab = tab; finTk.collapsed = false; saveFinTk(); renderFinanceSmartToolkit(); };
  window.stkSaveDailyLimit = () => {
    const v = Math.max(0, Number(document.getElementById('stkDailyLimitInput')?.value) || 0);
    finTk.customDailyLimit = v;
    saveFinTk();
    renderFinanceSmartToolkit();
    toast(v > 0 ? `Đã đặt ngưỡng chi an toàn: ${fmtVnd(v)}/ngày` : 'Đã chuyển sang tính ngưỡng chi ngày tự động!');
  };
  window.stkResetDailyLimit = () => {
    finTk.customDailyLimit = 0;
    saveFinTk();
    renderFinanceSmartToolkit();
    toast('Đã khôi phục tính ngưỡng chi ngày tự động theo ngân sách tháng.');
  };
  window.stkFillSampleSms = () => {
    finTk.smsInput = 'VCB -48,000 VND luc 12:15 ND: Com tam trua gan truong\nMB +1.200.000d Luong parttime tuan 2\nMoMo -55k Tra sua Highlands';
    renderFinanceSmartToolkit();
    window.stkParseBankSms();
  };
  window.stkParseBankSms = () => {
    const ta = document.getElementById('stkSmsInput');
    if (ta) finTk.smsInput = ta.value;
    const lines = String(finTk.smsInput || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parsed = lines.map(parseSingleBankLine).filter(Boolean);
    finTk.parsedDrafts = parsed;
    renderFinanceSmartToolkit();
    if (parsed.length === 0) toast('Chưa nhận diện được số tiền hợp lệ. Hãy kiểm tra định dạng (VD: -45k, +1.5tr, -85,000 VND).');
    else toast(`Đã nhận diện ${parsed.length} giao dịch chuyển khoản!`);
  };
  window.stkToggleParsedDraft = (idx) => {
    if (finTk.parsedDrafts[idx]) finTk.parsedDrafts[idx].selected = !finTk.parsedDrafts[idx].selected;
    renderFinanceSmartToolkit();
  };
  window.stkSetDraftCategory = (idx, cat) => {
    if (finTk.parsedDrafts[idx]) finTk.parsedDrafts[idx].category = cat;
  };
  window.stkCommitParsedSms = () => {
    if (typeof financeState === 'undefined' || !Array.isArray(financeState.transactions)) {
      toast('Không tìm thấy sổ Tài chính để ghi.');
      return;
    }
    const chosen = finTk.parsedDrafts.filter((d) => d.selected);
    if (chosen.length === 0) {
      toast('Hãy tích chọn ít nhất 1 giao dịch để ghi sổ.');
      return;
    }
    const baseTs = Date.now();
    chosen.forEach((d, idx) => {
      financeState.transactions.unshift({
        id: `f_${baseTs + idx}`,
        createdAt: baseTs + idx,
        type: d.type,
        title: d.title,
        amount: d.amount,
        category: d.category,
        date: d.date,
      });
    });
    if (typeof saveFinance === 'function') saveFinance();
    finTk.parsedDrafts = [];
    finTk.smsInput = '';
    saveFinTk();
    if (typeof renderFinanceTab === 'function') renderFinanceTab();
    renderFinanceSmartToolkit();
    toast(`✅ Đã ghi ${chosen.length} giao dịch chuyển khoản vào sổ Tài chính!`, 'success');
  };
  window.stkSetSplitMode = (mode) => { finTk.splitMode = mode; saveFinTk(); renderFinanceSmartToolkit(); };
  window.stkAddGroupMember = () => {
    const inp = document.getElementById('stkNewMemberInput');
    const name = String(inp?.value || '').trim().slice(0, 24);
    if (!name) return;
    if (!finTk.groupMembers.includes(name)) finTk.groupMembers.push(name);
    saveFinTk();
    renderFinanceSmartToolkit();
  };
  window.stkRemoveGroupMember = (idx) => {
    if (finTk.groupMembers.length <= 2) return;
    finTk.groupMembers.splice(idx, 1);
    saveFinTk();
    renderFinanceSmartToolkit();
  };
  window.stkAddGroupExpense = () => {
    const payer = document.getElementById('stkExpPayer')?.value || finTk.groupMembers[0];
    const amount = Number(document.getElementById('stkExpAmount')?.value) || 0;
    const desc = String(document.getElementById('stkExpDesc')?.value || '').trim() || 'Chi tiêu nhóm';
    const participants = Array.from(document.querySelectorAll('.stk-exp-part:checked')).map((el) => el.value);
    if (amount <= 0) { toast('Vui lòng nhập số tiền hợp lệ.'); return; }
    if (participants.length === 0) { toast('Chọn ít nhất 1 người tham gia chia tiền.'); return; }
    finTk.groupExpenses.unshift({ id: `ge_${Date.now()}`, payer, amount, desc, participants });
    saveFinTk();
    renderFinanceSmartToolkit();
  };
  window.stkRemoveGroupExpense = (idx) => {
    finTk.groupExpenses.splice(idx, 1);
    saveFinTk();
    renderFinanceSmartToolkit();
  };
  window.stkClearGroupExpenses = () => {
    finTk.groupExpenses = [];
    saveFinTk();
    renderFinanceSmartToolkit();
  };
  window.stkCopyGroupSplitMsg = () => {
    const c = computeGroupSettlements();
    if (c.totalSpent <= 0) { toast('Chưa có hóa đơn nào để copy.'); return; }
    const lines = [
      `🍜 CHỐT TIỀN NHÓM (${todayIso().split('-').reverse().join('/')})`,
      `Tổng chi: ${fmtVnd(c.totalSpent)}`,
      '',
      ...c.transfers.map((t) => `• ${t.from} chuyển ${t.to}: ${fmtVnd(t.amount)}`),
    ];
    copyText(lines.join('\n'), 'Đã copy bảng chốt tiền nhóm — dán gửi Zalo/Messenger ngay!');
  };
  window.stkLogMyGroupShare = () => {
    const c = computeGroupSettlements();
    const mine = c.summary.find((s) => /^tôi$/i.test(s.name)) || c.summary[0];
    if (!mine || mine.owed <= 0) { toast('Chưa có phần chi tiêu của bạn để ghi sổ.'); return; }
    if (typeof financeState !== 'undefined' && Array.isArray(financeState.transactions)) {
      financeState.transactions.unshift({
        id: `f_${Date.now()}`,
        createdAt: Date.now(),
        type: 'expense',
        title: `Chia tiền ăn nhóm (${finTk.groupMembers.length} người)`,
        amount: mine.owed,
        category: 'essential',
        date: todayIso(),
      });
      if (typeof saveFinance === 'function') saveFinance();
      if (typeof renderFinanceTab === 'function') renderFinanceTab();
      renderFinanceSmartToolkit();
      toast(`✅ Đã ghi phần của bạn (${fmtVnd(mine.owed)}) vào sổ Tài chính!`, 'success');
    }
  };
  window.stkUpdateRoomBill = (field, val) => {
    finTk.roomBill[field] = Math.max(0, Number(val) || 0);
    saveFinTk();
    renderFinanceSmartToolkit();
  };
  window.stkCopyRoomBillMsg = () => {
    const r = computeRoomBillBreakdown();
    const lines = [
      `🏠 TIỀN PHÒNG TRỌ THÁNG ${todayIso().slice(5, 7)}/${todayIso().slice(0, 4)}`,
      `• Tiền phòng: ${fmtVnd(r.rent)}`,
      `• Điện (${r.elecUnits} kWh): ${fmtVnd(r.elecCost)}`,
      `• Nước (${r.waterUnits} m³): ${fmtVnd(r.waterCost)}`,
      `• WiFi + Dịch vụ: ${fmtVnd(r.wifi + r.other)}`,
      `------------------------`,
      `Tổng phòng: ${fmtVnd(r.total)}`,
      `👉 Mỗi bạn (${r.people} người): ${fmtVnd(r.perPerson)}`,
    ];
    copyText(lines.join('\n'), 'Đã copy bảng chia tiền phòng — dán gửi nhóm ngay!');
  };
  window.stkLogRoomShareToFinance = () => {
    const r = computeRoomBillBreakdown();
    if (r.perPerson <= 0) return;
    if (typeof financeState !== 'undefined' && Array.isArray(financeState.transactions)) {
      financeState.transactions.unshift({
        id: `f_${Date.now()}`,
        createdAt: Date.now(),
        type: 'expense',
        title: `Tiền phòng trọ tháng ${todayIso().slice(5, 7)} (phần của tôi)`,
        amount: r.perPerson,
        category: 'essential',
        date: todayIso(),
      });
      if (typeof saveFinance === 'function') saveFinance();
      if (typeof renderFinanceTab === 'function') renderFinanceTab();
      renderFinanceSmartToolkit();
      toast(`✅ Đã ghi tiền phòng (${fmtVnd(r.perPerson)}) vào sổ Tài chính!`, 'success');
    }
  };

  // ==========================================================================
  // MODULE 2: HỌC TẬP & ÔN THI (ĐỀ CƯƠNG · TIỂU LUẬN & TRÍCH DẪN · LỊCH ÔN THI)
  // ==========================================================================
  let acadTk = {
    collapsed: true,
    _defaultCollapsedV2: true,
    activeTab: 'outline', // 'outline' | 'essay' | 'revision'
    outlineSubject: '',
    outlineFormat: 'essay_3part',
    outlinePrompt: '',
    outlineLoading: false,
    outlineResult: '',
    essayTopic: '',
    essayLength: '10-15 trang',
    essayLoading: false,
    essayOutlineResult: '',
    citeStyle: 'APA7', // 'APA7' | 'IEEE' | 'Harvard' | 'TCVN'
    citeType: 'book', // 'book' | 'journal' | 'web'
    citations: [], // { id, style, type, author, year, title, publisher, url }
  };

  function loadAcadTk() {
    try {
      const raw = localStorage.getItem(ACAD_TK_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        acadTk = {
          ...acadTk,
          ...p,
          collapsed: p._defaultCollapsedV2 ? Boolean(p.collapsed) : true,
          _defaultCollapsedV2: true,
          outlineLoading: false,
          essayLoading: false,
          citations: Array.isArray(p.citations) ? p.citations : [],
        };
      }
    } catch (_) {}
  }

  function saveAcadTk() {
    try {
      const { outlineLoading, essayLoading, ...persist } = acadTk;
      localStorage.setItem(ACAD_TK_KEY, JSON.stringify(persist));
    } catch (_) {}
  }

  function parseExamDateToTs(dateStr) {
    const s = String(dateStr || '').trim();
    if (!s) return null;
    const vn = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})$/);
    if (vn) {
      return new Date(Number(vn[3]), Number(vn[2]) - 1, Number(vn[1])).getTime();
    }
    const iso = s.match(/^(20\d{2})-(\d{2})-(\d{2})$/);
    if (iso) {
      return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])).getTime();
    }
    return null;
  }

  function getUpcomingExamsList() {
    const list = [];
    const seen = new Set();
    let semObj = null;
    if (typeof examsState !== 'undefined' && examsState && examsState.semesters) {
      semObj = examsState.semesters;
    } else {
      try {
        const raw = localStorage.getItem('kano_sv_exams_v1');
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed && parsed.semesters) semObj = parsed.semesters;
      } catch (_) {}
    }
    if (!semObj) return list;

    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    Object.values(semObj).forEach((sem) => {
      if (!sem || !Array.isArray(sem.rows)) return;
      sem.rows.forEach((r) => {
        const key = `${r.code || ''}_${r.name || ''}_${r.examDate || ''}`;
        if (seen.has(key)) return;
        seen.add(key);
        const ts = parseExamDateToTs(r.examDate);
        const daysLeft = ts !== null ? Math.round((ts - todayMidnight) / 86400000) : null;
        if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 30) {
          list.push({
            id: r.id || key,
            code: r.code || '',
            name: r.name || 'Môn thi',
            examDate: r.examDate || '',
            startTime: r.startTime || '',
            room: r.room || '',
            format: r.format || '',
            daysLeft,
          });
        }
      });
    });

    list.sort((a, b) => a.daysLeft - b.daysLeft);
    return list;
  }

  function formatCitationEntry(c, style, idx) {
    const author = String(c.author || 'Tác giả').trim();
    const year = String(c.year || new Date().getFullYear()).trim();
    const title = String(c.title || 'Tên tài liệu').trim();
    const pub = String(c.publisher || '').trim();
    const url = String(c.url || '').trim();
    const accessDate = todayIso().split('-').reverse().join('/');

    let inText = `(${author}, ${year})`;
    let ref = '';

    if (style === 'IEEE') {
      inText = `[${idx + 1}]`;
      if (c.type === 'web') {
        ref = `[${idx + 1}] ${author}, "${title}," ${pub ? `${pub}, ` : ''}${year}. [Trực tuyến]. Địa chỉ: ${url || '(chưa có URL)'}. [Truy cập: ${accessDate}].`;
      } else if (c.type === 'journal') {
        ref = `[${idx + 1}] ${author}, "${title}," ${pub || 'Tạp chí khoa học'}, ${year}.`;
      } else {
        ref = `[${idx + 1}] ${author}, ${title}. ${pub || 'NXB Đại học'}, ${year}.`;
      }
    } else if (style === 'Harvard') {
      inText = `(${author}, ${year})`;
      if (c.type === 'web') {
        ref = `${author} (${year}) ${title}. ${pub ? `${pub}. ` : ''}Truy cập tại: ${url || '(URL)'} (Ngày truy cập: ${accessDate}).`;
      } else {
        ref = `${author} (${year}) ${title}. ${pub || 'Nhà xuất bản'}.`;
      }
    } else if (style === 'TCVN') {
      inText = `(${author}, ${year})`;
      if (c.type === 'web') {
        ref = `${author} (${year}), ${title}, ${pub ? `${pub}, ` : ''}truy cập ngày ${accessDate}, tại địa chỉ ${url || '(URL)'}.`;
      } else {
        ref = `${author} (${year}), ${title}, ${pub || 'Nhà xuất bản'}.`;
      }
    } else {
      // APA 7th
      inText = `(${author}, ${year})`;
      if (c.type === 'web') {
        ref = `${author}. (${year}). ${title}. ${pub ? `${pub}. ` : ''}${url || ''}`.trim();
      } else if (c.type === 'journal') {
        ref = `${author}. (${year}). ${title}. ${pub || 'Tạp chí khoa học'}.${url ? ` ${url}` : ''}`;
      } else {
        ref = `${author}. (${year}). ${title}. ${pub || 'Nhà xuất bản'}.`;
      }
    }

    return { inText, ref };
  }

  async function callAcademicAi(promptText) {
    const resp = await fetch(WORKER_AI_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'study',
        prompt: promptText,
        context: { source: 'kano-academic-toolkit' },
      }),
    });
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json) throw new Error(json?.error || 'AI tạm bận, vui lòng thử lại sau vài giây.');
    return String(json.reply || json.answer || json.text || json.response || '').trim();
  }

  function buildRevisionChecklist(daysLeft) {
    if (daysLeft <= 1) {
      return 'Khẩn cấp: Tổng ôn công thức/ý khóa 45 phút, làm lại câu sai, chuẩn bị thẻ SV + bút + xem phòng thi, ngủ sớm trước 23:00.';
    }
    if (daysLeft <= 3) {
      return 'Nước rút: Làm ít nhất 1 đề thi thử bấm giờ, khoanh vùng 20% chương trọng tâm chiếm 80% điểm, ôn Flashcard Active Recall.';
    }
    if (daysLeft <= 7) {
      return 'Chuẩn bị sâu: Giải trọn bộ đề cương theo cấu trúc môn, chia mỗi ngày 2 buổi 45 phút + ghi chú lỗi hay nhầm.';
    }
    return 'Khởi động sớm: Hệ thống hóa mục lục từng chương và gom tài liệu/đề mẫu cũ của trường.';
  }

  function renderExamRevisionBanner() {
    const wrap = document.getElementById('examRevisionBannerWrap');
    if (!wrap) return;
    const urgent = getUpcomingExamsList().filter((e) => e.daysLeft <= 7);
    if (urgent.length === 0) {
      wrap.innerHTML = '';
      return;
    }
    wrap.innerHTML = `
      <div class="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-amber-900">
            <i data-lucide="alarm-clock" class="w-4 h-4 text-amber-600"></i>
            <span>Nhắc ôn tập sát ngày thi (${urgent.length} môn trong 7 ngày tới)</span>
          </div>
          <button type="button" onclick="if(typeof switchTab==='function') switchTab('study'); stkSetAcadTab('revision'); setTimeout(() => { if(typeof window.kanoScrollAndHighlight==='function') window.kanoScrollAndHighlight('#academicToolkitContainer',{block:'center'}); }, 150);"
            class="px-3 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition">
            Mở lộ trình ôn thi →
          </button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          ${urgent
            .slice(0, 3)
            .map(
              (ex) => `
            <div class="p-2.5 rounded-xl bg-white border border-amber-200 text-xs flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="font-extrabold text-slate-900 truncate">${esc(ex.name)}</div>
                <div class="text-[11px] text-slate-500">${esc(ex.examDate)}${ex.startTime ? ` · ${esc(ex.startTime)}` : ''}${ex.room ? ` · P.${esc(ex.room)}` : ''}</div>
              </div>
              <span class="px-2 py-0.5 rounded-lg text-[10px] font-extrabold shrink-0 ${ex.daysLeft <= 1 ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-900'}">
                ${ex.daysLeft === 0 ? 'HÔM NAY' : `Còn ${ex.daysLeft} ngày`}
              </span>
            </div>`
            )
            .join('')}
        </div>
      </div>`;
    refreshIcons();
  }

  function renderAcademicToolkit() {
    const wrap = document.getElementById('academicToolkitContainer');
    if (!wrap) return;

    const upcomingExams = getUpcomingExamsList();
    const subjectChips = Array.from(new Set(upcomingExams.map((e) => e.name).filter(Boolean))).slice(0, 5);

    let body = '';
    if (acadTk.activeTab === 'outline') {
      body = `
        <div class="space-y-3">
          <!-- Bước 1: Thiết lập môn & cấu trúc -->
          <div class="acad-step-box p-3 space-y-2.5">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="flex items-center gap-2 text-xs font-bold text-slate-800">
                <span class="acad-step-num">1</span>
                <span>Chọn môn học &amp; cấu trúc trả lời</span>
              </div>
              ${
                subjectChips.length > 0
                  ? `<div class="flex items-center gap-1 flex-wrap">
                      ${subjectChips
                        .map(
                          (s) => `
                        <button type="button" onclick="stkPickOutlineSubject('${esc(s)}')"
                          class="px-2 py-0.5 rounded-md border text-[11px] font-semibold transition ${acadTk.outlineSubject === s ? 'bg-blue-50 text-blue-700 border-blue-300' : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'}">${esc(s)}</button>`
                        )
                        .join('')}
                    </div>`
                  : ''
              }
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input id="stkOutlineSubject" type="text" value="${esc(acadTk.outlineSubject)}" placeholder="Tên môn học (VD: Triết học, Cơ sở dữ liệu...)"
                class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800" />
              <select id="stkOutlineFormat" onchange="stkSetOutlineFormat(this.value)"
                class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800">
                <option value="essay_3part" ${acadTk.outlineFormat === 'essay_3part' ? 'selected' : ''}>Tự luận 3 phần (Khái niệm → Phân tích → Liên hệ)</option>
                <option value="mcq_explain" ${acadTk.outlineFormat === 'mcq_explain' ? 'selected' : ''}>Trắc nghiệm (Đáp án + Giải thích + Mẹo nhớ)</option>
                <option value="calc_steps" ${acadTk.outlineFormat === 'calc_steps' ? 'selected' : ''}>Bài tập tính toán (Công thức → Từng bước → Đáp số)</option>
                <option value="oral_defense" ${acadTk.outlineFormat === 'oral_defense' ? 'selected' : ''}>Vấn đáp / Thuyết trình (Ý lõi + Phản biện)</option>
              </select>
            </div>
          </div>

          <!-- Bước 2: Nhập câu hỏi & chạy AI -->
          <div class="acad-step-box p-3 space-y-2.5">
            <div class="flex items-center gap-2 text-xs font-bold text-slate-800">
              <span class="acad-step-num">2</span>
              <span>Dán câu hỏi đề cương</span>
            </div>
            <textarea id="stkOutlinePrompt" rows="3" placeholder="Dán 1 hoặc nhiều câu hỏi trong đề cương môn học của trường..."
              class="w-full p-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800">${esc(acadTk.outlinePrompt)}</textarea>
            <div class="flex items-center justify-end gap-2">
              ${
                acadTk.outlinePrompt || acadTk.outlineResult
                  ? `<button type="button" onclick="stkClearOutline()" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold">Làm mới</button>`
                  : ''
              }
              <button type="button" onclick="stkRunOutlineSolver()" ${acadTk.outlineLoading ? 'disabled' : ''}
                class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">
                <i data-lucide="sparkles" class="w-3.5 h-3.5 ${acadTk.outlineLoading ? 'animate-spin' : ''}"></i>
                <span>${acadTk.outlineLoading ? 'Đang giải...' : 'Giải theo cấu trúc'}</span>
              </button>
            </div>
          </div>

          <!-- Bước 3: Kết quả & hành động tiếp theo -->
          ${
            acadTk.outlineResult
              ? `<div class="acad-output-box overflow-hidden">
                  <div class="px-3 py-2 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
                    <div class="flex items-center gap-2 text-xs font-bold text-slate-800">
                      <span class="acad-step-num">3</span>
                      <span>Bài giải chuẩn cấu trúc</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <button type="button" onclick="stkCopyOutlineResult()" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700">
                        <i data-lucide="copy" class="w-3 h-3"></i>
                        <span>Copy</span>
                      </button>
                      <button type="button" onclick="stkPushOutlineToKanban()" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700">
                        <i data-lucide="plus" class="w-3 h-3"></i>
                        <span>Đẩy Kanban</span>
                      </button>
                    </div>
                  </div>
                  <div class="p-3.5 text-xs text-slate-800 whitespace-pre-line leading-relaxed max-h-80 overflow-y-auto">${esc(acadTk.outlineResult)}</div>
                </div>`
              : ''
          }
        </div>`;
    } else if (acadTk.activeTab === 'essay') {
      const sortedCites =
        acadTk.citeStyle === 'IEEE'
          ? acadTk.citations
          : [...acadTk.citations].sort((a, b) => String(a.author || '').localeCompare(String(b.author || ''), 'vi'));

      body = `
        <div class="space-y-3">
          <!-- Thanh chọn chuẩn trích dẫn chung cho toàn bài -->
          <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
            <span class="font-semibold text-slate-600 flex items-center gap-1.5">
              <i data-lucide="book-marked" class="w-3.5 h-3.5 text-slate-500"></i>
              <span>Chuẩn trích dẫn áp dụng cho bài tiểu luận</span>
            </span>
            <div class="inline-flex p-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-bold">
              ${['APA7', 'IEEE', 'Harvard', 'TCVN']
                .map(
                  (st) => `
                <button type="button" onclick="stkSetCiteStyle('${st}')"
                  class="px-2.5 py-1 rounded-md transition ${acadTk.citeStyle === st ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'}">${st === 'APA7' ? 'APA 7' : st}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="stk-grid-2">
            <!-- Bước 1: Lập khung tiểu luận -->
            <div class="acad-step-box p-3 space-y-2.5 text-xs flex flex-col">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 font-bold text-slate-800">
                  <span class="acad-step-num">1</span>
                  <span>Lập khung Tiểu luận</span>
                </div>
                ${
                  acadTk.essayOutlineResult
                    ? `<button type="button" onclick="stkCopyEssayOutline()" class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700">
                         <i data-lucide="copy" class="w-3 h-3"></i>
                         <span>Copy</span>
                       </button>`
                    : ''
                }
              </div>
              <input id="stkEssayTopic" type="text" value="${esc(acadTk.essayTopic)}" placeholder="Nhập tên đề tài tiểu luận..."
                class="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium" />
              <div class="flex items-center gap-2">
                <select id="stkEssayLength" class="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium">
                  <option value="5-10 trang" ${acadTk.essayLength === '5-10 trang' ? 'selected' : ''}>5–10 trang</option>
                  <option value="10-15 trang" ${acadTk.essayLength === '10-15 trang' ? 'selected' : ''}>10–15 trang</option>
                  <option value="15-25 trang" ${acadTk.essayLength === '15-25 trang' ? 'selected' : ''}>15–25 trang</option>
                </select>
                <button type="button" onclick="stkGenerateEssayOutline()" ${acadTk.essayLoading ? 'disabled' : ''}
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition shrink-0">
                  <i data-lucide="sparkles" class="w-3.5 h-3.5 ${acadTk.essayLoading ? 'animate-spin' : ''}"></i>
                  <span>${acadTk.essayLoading ? 'Đang tạo...' : 'Tạo khung'}</span>
                </button>
              </div>
              ${
                acadTk.essayOutlineResult
                  ? `<div class="acad-output-box p-3 text-xs text-slate-700 whitespace-pre-line leading-relaxed max-h-64 overflow-y-auto">${esc(acadTk.essayOutlineResult)}</div>`
                  : `<div class="p-3 rounded-lg bg-white border border-dashed border-slate-200 text-[11px] text-slate-500">Tạo dàn ý Mở đầu · Cơ sở lý thuyết · Thực trạng · Giải pháp · Kết luận kèm vị trí chèn trích dẫn ${acadTk.citeStyle}.</div>`
              }
            </div>

            <!-- Bước 2: Quản lý Trích dẫn & TLTK -->
            <div class="acad-step-box p-3 space-y-2.5 text-xs flex flex-col">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 font-bold text-slate-800">
                  <span class="acad-step-num">2</span>
                  <span>Trích dẫn &amp; TLTK (${sortedCites.length})</span>
                </div>
                ${
                  sortedCites.length > 0
                    ? `<button type="button" onclick="stkCopyAllCitations()" class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700">
                         <i data-lucide="copy" class="w-3 h-3"></i>
                         <span>Copy TLTK</span>
                       </button>`
                    : ''
                }
              </div>
              <div class="grid grid-cols-2 gap-2">
                <select id="stkCiteType" onchange="stkSetCiteType(this.value)" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium">
                  <option value="book" ${acadTk.citeType === 'book' ? 'selected' : ''}>Sách / Giáo trình</option>
                  <option value="journal" ${acadTk.citeType === 'journal' ? 'selected' : ''}>Bài báo khoa học</option>
                  <option value="web" ${acadTk.citeType === 'web' ? 'selected' : ''}>Website / Báo điện tử</option>
                </select>
                <input id="stkCiteYear" type="text" placeholder="Năm (VD: 2025)" value="${new Date().getFullYear()}"
                  class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs" />
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input id="stkCiteAuthor" type="text" placeholder="Tác giả (VD: Nguyễn Văn A)"
                  class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs" />
                <input id="stkCitePublisher" type="text" placeholder="NXB / Tạp chí / Trang web"
                  class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs" />
              </div>
              <input id="stkCiteTitle" type="text" placeholder="Tên sách / bài báo / bài viết..."
                class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs" />
              ${
                acadTk.citeType === 'web' || acadTk.citeType === 'journal'
                  ? `<input id="stkCiteUrl" type="url" placeholder="Link URL / DOI (nếu có)" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs" />`
                  : ''
              }
              <div class="flex justify-end">
                <button type="button" onclick="stkAddCitation()"
                  class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold transition">
                  <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                  <span>Thêm nguồn</span>
                </button>
              </div>

              ${
                sortedCites.length > 0
                  ? `<div class="pt-2 border-t border-slate-200/80 space-y-1.5 max-h-48 overflow-y-auto">
                      ${sortedCites
                        .map((c, idx) => {
                          const f = formatCitationEntry(c, acadTk.citeStyle, idx);
                          return `
                          <div class="p-2 rounded-lg bg-white border border-slate-200 space-y-0.5">
                            <div class="flex items-center justify-between gap-2">
                              <span class="text-[10px] font-bold text-blue-700">${esc(f.inText)}</span>
                              <button type="button" onclick="stkRemoveCitation('${c.id}')" title="Xóa nguồn" class="text-slate-400 hover:text-rose-500">
                                <i data-lucide="x" class="w-3 h-3"></i>
                              </button>
                            </div>
                            <div class="text-[11px] text-slate-700 leading-snug">${esc(f.ref)}</div>
                          </div>`;
                        })
                        .join('')}
                    </div>`
                  : ''
              }
            </div>
          </div>
        </div>`;
    } else {
      // Revision Scheduler from Exams
      body = `
        <div class="space-y-2.5">
          ${
            upcomingExams.length === 0
              ? `<div class="acad-step-box p-5 text-center text-xs text-slate-500 space-y-2">
                  <div>Chưa có môn thi nào trong 30 ngày tới ở mục <strong>Lịch thi</strong>.</div>
                  <button type="button" onclick="if(typeof switchTab==='function') switchTab('exams')"
                    class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold">
                    <i data-lucide="calendar" class="w-3.5 h-3.5"></i>
                    <span>Mở Lịch thi</span>
                  </button>
                </div>`
              : `<div class="space-y-2">
                  ${upcomingExams
                    .map((ex) => {
                      const urgentBadge =
                        ex.daysLeft <= 1
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : ex.daysLeft <= 3
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : ex.daysLeft <= 7
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : 'bg-white text-slate-600 border-slate-200';
                      const plan = buildRevisionChecklist(ex.daysLeft);
                      return `
                      <div class="acad-step-box p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div class="space-y-1 min-w-0 flex-1">
                          <div class="flex items-center gap-2 flex-wrap">
                            <span class="px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${urgentBadge}">${ex.daysLeft === 0 ? 'THI HÔM NAY' : `CÒN ${ex.daysLeft} NGÀY`}</span>
                            <strong class="text-xs sm:text-sm text-slate-900">${esc(ex.name)}</strong>
                            ${ex.code ? `<span class="text-[10px] font-semibold text-slate-400">(${esc(ex.code)})</span>` : ''}
                          </div>
                          <div class="flex items-center gap-3 flex-wrap text-[11px] text-slate-500">
                            <span class="inline-flex items-center gap-1"><i data-lucide="calendar" class="w-3 h-3"></i>${esc(ex.examDate)}</span>
                            ${ex.startTime ? `<span class="inline-flex items-center gap-1"><i data-lucide="clock" class="w-3 h-3"></i>${esc(ex.startTime)}</span>` : ''}
                            ${ex.room ? `<span class="inline-flex items-center gap-1"><i data-lucide="map-pin" class="w-3 h-3"></i>Phòng ${esc(ex.room)}</span>` : ''}
                            ${ex.format ? `<span>· ${esc(ex.format)}</span>` : ''}
                          </div>
                          <div class="text-[11px] text-slate-600 leading-relaxed flex items-start gap-1.5">
                            <i data-lucide="target" class="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5"></i>
                            <span>${esc(plan)}</span>
                          </div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                          <button type="button" onclick="stkPickOutlineSubject('${esc(ex.name)}'); stkSetAcadTab('outline');"
                            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold transition">
                            <i data-lucide="book-open" class="w-3.5 h-3.5"></i>
                            <span>Giải đề cương</span>
                          </button>
                          <button type="button" onclick="stkPushExamRevisionToKanban('${esc(ex.name)}','${esc(ex.examDate)}',${ex.daysLeft})"
                            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold transition">
                            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                            <span>Đẩy Kanban</span>
                          </button>
                        </div>
                      </div>`;
                    })
                    .join('')}
                </div>`
          }
        </div>`;
    }

    wrap.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <h3 class="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <i data-lucide="graduation-cap" class="w-4 h-4 text-indigo-600"></i>
            <span>Trợ lý Đề cương · Tiểu luận · Ôn thi</span>
          </h3>
          <div class="flex items-center gap-1.5 flex-wrap">
            ${
              !acadTk.collapsed
                ? `<div class="inline-flex p-0.5 rounded-xl bg-slate-100 border border-slate-200/80 text-[11px] font-bold flex-wrap">
                     <button type="button" onclick="stkSetAcadTab('outline')"
                       class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition ${acadTk.activeTab === 'outline' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
                       <i data-lucide="book-open" class="w-3.5 h-3.5 text-blue-600"></i>
                       <span>1. Đề cương</span>
                     </button>
                     <button type="button" onclick="stkSetAcadTab('essay')"
                       class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition ${acadTk.activeTab === 'essay' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
                       <i data-lucide="file-pen-line" class="w-3.5 h-3.5 text-violet-600"></i>
                       <span>2. Tiểu luận</span>
                     </button>
                     <button type="button" onclick="stkSetAcadTab('revision')"
                       class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition ${acadTk.activeTab === 'revision' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
                       <i data-lucide="clock" class="w-3.5 h-3.5 text-amber-500"></i>
                       <span>3. Ôn thi (${upcomingExams.length})</span>
                     </button>
                   </div>`
                : ''
            }
            <button type="button" onclick="stkToggleAcadCollapsed()" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-600">
              ${acadTk.collapsed ? 'Mở ▾' : 'Thu gọn ▴'}
            </button>
          </div>
        </div>
        ${acadTk.collapsed ? '' : body}
      </div>`;
    refreshIcons();
  }

  // Academic Toolkit handlers
  window.stkToggleAcadCollapsed = (forceVal) => {
    acadTk.collapsed = typeof forceVal === 'boolean' ? forceVal : !acadTk.collapsed;
    saveAcadTk();
    renderAcademicToolkit();
  };
  window.stkSetAcadTab = (tab) => { acadTk.activeTab = tab; acadTk.collapsed = false; saveAcadTk(); renderAcademicToolkit(); };
  window.stkPickOutlineSubject = (subj) => { acadTk.outlineSubject = subj; acadTk.collapsed = false; saveAcadTk(); renderAcademicToolkit(); };
  window.stkSetOutlineFormat = (fmt) => { acadTk.outlineFormat = fmt; saveAcadTk(); };
  window.stkClearOutline = () => { acadTk.outlinePrompt = ''; acadTk.outlineResult = ''; saveAcadTk(); renderAcademicToolkit(); };
  window.stkRunOutlineSolver = async () => {
    const subj = String(document.getElementById('stkOutlineSubject')?.value || acadTk.outlineSubject || '').trim();
    const prompt = String(document.getElementById('stkOutlinePrompt')?.value || acadTk.outlinePrompt || '').trim();
    const fmt = document.getElementById('stkOutlineFormat')?.value || acadTk.outlineFormat;
    acadTk.outlineSubject = subj;
    acadTk.outlinePrompt = prompt;
    acadTk.outlineFormat = fmt;
    if (!prompt) { toast('Hãy dán ít nhất 1 câu hỏi đề cương cần giải.'); return; }

    const formatGuide = {
      essay_3part: 'Trả lời theo cấu trúc Tự luận đại học 3 phần rõ ràng: (1) Khái niệm / Định nghĩa chuẩn, (2) Phân tích luận điểm chính có gạch đầu dòng dễ học thuộc, (3) Liên hệ thực tiễn Việt Nam / sinh viên.',
      mcq_explain: 'Trả lời theo cấu trúc Trắc nghiệm: Nêu rõ Đáp án đúng, Giải thích ngắn gọn vì sao đúng/loại trừ đáp án nhiễu, và 1 câu Mẹo nhớ nhanh.',
      calc_steps: 'Trả lời theo cấu trúc Bài tập tính toán: (1) Tóm tắt dữ kiện & Công thức áp dụng, (2) Thay số giải chi tiết từng bước, (3) Kết luận đáp số & đơn vị.',
      oral_defense: 'Trả lời theo cấu trúc Vấn đáp/Thuyết trình: (1) Phần trả lời cốt lõi trong 30 giây, (2) 2–3 câu hỏi phản biện giảng viên hay hỏi thêm + hướng trả lời ghi điểm.',
    }[fmt];

    acadTk.outlineLoading = true;
    renderAcademicToolkit();
    try {
      const fullPrompt = `Bạn là trợ giảng đại học Việt Nam. Môn học: ${subj || 'Đại cương/Chuyên ngành'}.\nYêu cầu cấu trúc: ${formatGuide}\nĐề cương cần giải:\n${prompt}`;
      const res = await callAcademicAi(fullPrompt);
      acadTk.outlineResult = res || 'Chưa nhận được nội dung trả về từ AI.';
    } catch (e) {
      acadTk.outlineResult = `Không kết nối được AI (${e.message}).\n\nKhung gợi ý tự điền cho môn "${subj || 'Môn học'}":\n1. Khái niệm trọng tâm:\n- ...\n2. Phân tích nội dung chính:\n- Ý 1:\n- Ý 2:\n3. Liên hệ thực tiễn & Kết luận:\n- ...`;
    }
    acadTk.outlineLoading = false;
    saveAcadTk();
    renderAcademicToolkit();
    if (typeof window.recordStudyTrendEvent === 'function') {
      window.recordStudyTrendEvent(`Giải đề cương: ${subj || 'Môn học'}`, 12, 'active', 'Đúng cấu trúc môn', 'academic');
    }
  };
  window.stkCopyOutlineResult = () => copyText(acadTk.outlineResult, 'Đã copy bài giải đề cương!');
  window.stkPushOutlineToKanban = () => {
    if (typeof tasks === 'undefined' || !Array.isArray(tasks)) return;
    tasks.unshift({
      id: `t_${Date.now()}_ol`,
      title: `Ôn đề cương: ${acadTk.outlineSubject || 'Môn học'}`,
      content: String(acadTk.outlinePrompt || '').slice(0, 300),
      hours: 2,
      category: 'perf',
      deadline: '',
      completed: false,
    });
    if (typeof saveTasks === 'function') saveTasks();
    if (typeof renderDashboard === 'function') renderDashboard();
    toast('✅ Đã đẩy lịch ôn đề cương vào Kanban!', 'success');
  };
  window.stkSetCiteStyle = (s) => { acadTk.citeStyle = s; saveAcadTk(); renderAcademicToolkit(); };
  window.stkSetCiteType = (t) => { acadTk.citeType = t; saveAcadTk(); renderAcademicToolkit(); };
  window.stkAddCitation = () => {
    const author = String(document.getElementById('stkCiteAuthor')?.value || '').trim();
    const year = String(document.getElementById('stkCiteYear')?.value || '').trim();
    const title = String(document.getElementById('stkCiteTitle')?.value || '').trim();
    const publisher = String(document.getElementById('stkCitePublisher')?.value || '').trim();
    const url = String(document.getElementById('stkCiteUrl')?.value || '').trim();
    if (!author || !title) { toast('Nhập ít nhất Tác giả và Tên tài liệu.'); return; }
    acadTk.citations.push({
      id: `ct_${Date.now()}`,
      type: acadTk.citeType,
      author,
      year: year || String(new Date().getFullYear()),
      title,
      publisher,
      url,
    });
    saveAcadTk();
    renderAcademicToolkit();
    if (typeof window.recordStudyTrendEvent === 'function') {
      window.recordStudyTrendEvent(`Thêm trích dẫn (${acadTk.citeStyle})`, 5, 'active', title.slice(0, 45), 'academic');
    }
    toast(`Đã thêm tài liệu chuẩn ${acadTk.citeStyle}!`, 'success');
  };
  window.stkRemoveCitation = (id) => {
    acadTk.citations = acadTk.citations.filter((c) => c.id !== id);
    saveAcadTk();
    renderAcademicToolkit();
  };
  window.stkCopyAllCitations = () => {
    const sorted = acadTk.citeStyle === 'IEEE'
      ? acadTk.citations
      : [...acadTk.citations].sort((a, b) => String(a.author || '').localeCompare(String(b.author || ''), 'vi'));
    const lines = [
      `TÀI LIỆU THAM KHẢO (Chuẩn ${acadTk.citeStyle})`,
      ...sorted.map((c, i) => formatCitationEntry(c, acadTk.citeStyle, i).ref),
    ];
    copyText(lines.join('\n'), `Đã copy toàn bộ ${sorted.length} tài liệu tham khảo chuẩn ${acadTk.citeStyle}!`);
  };
  window.stkGenerateEssayOutline = async () => {
    const topic = String(document.getElementById('stkEssayTopic')?.value || acadTk.essayTopic || '').trim();
    const len = document.getElementById('stkEssayLength')?.value || acadTk.essayLength;
    acadTk.essayTopic = topic;
    acadTk.essayLength = len;
    if (!topic) { toast('Vui lòng nhập đề tài tiểu luận.'); return; }
    acadTk.essayLoading = true;
    renderAcademicToolkit();
    try {
      const p = `Lập dàn ý chi tiết tiểu luận đại học Việt Nam.\nĐề tài: "${topic}". Độ dài: ${len}. Chuẩn trích dẫn: ${acadTk.citeStyle}.\nGồm: Lời mở đầu (Lý do chọn đề tài, Mục tiêu, Đối tượng/Phạm vi, Phương pháp), Chương 1 Cơ sở lý thuyết, Chương 2 Thực trạng, Chương 3 Giải pháp & Kiến nghị, Kết luận, và ghi chú vị trí cần chèn trích dẫn ${acadTk.citeStyle}.`;
      acadTk.essayOutlineResult = await callAcademicAi(p);
    } catch (e) {
      acadTk.essayOutlineResult = `KHUNG TIỂU LUẬN CHUẨN (${len} · Trích dẫn ${acadTk.citeStyle})\nĐề tài: ${topic}\n\n1. LỜI MỞ ĐẦU (1–1.5 trang): Lý do chọn đề tài, Mục tiêu nghiên cứu, Đối tượng & Phạm vi, Phương pháp.\n2. CHƯƠNG 1: CƠ SỞ LÝ THUYẾT (25%): Khái niệm, Đặc điểm, Khung phân tích (chèn trích dẫn giáo trình/bài báo).\n3. CHƯƠNG 2: THỰC TRẠNG VẤN ĐỀ (40%): Số liệu mới nhất, Thành tựu, Hạn chế & Nguyên nhân.\n4. CHƯƠNG 3: GIẢI PHÁP & KIẾN NGHỊ (25%): Đề xuất khả thi theo ngắn hạn & dài hạn.\n5. KẾT LUẬN & TÀI LIỆU THAM KHẢO (${acadTk.citeStyle}).`;
    }
    acadTk.essayLoading = false;
    saveAcadTk();
    renderAcademicToolkit();
    if (typeof window.recordStudyTrendEvent === 'function') {
      window.recordStudyTrendEvent(`Lập khung tiểu luận: ${topic.slice(0, 32)}`, 12, 'active', len, 'academic');
    }
  };
  window.stkCopyEssayOutline = () => copyText(acadTk.essayOutlineResult, 'Đã copy khung đề cương tiểu luận!');
  window.stkPushExamRevisionToKanban = (name, examDate, daysLeft) => {
    if (typeof tasks === 'undefined' || !Array.isArray(tasks)) return;
    tasks.unshift({
      id: `t_${Date.now()}_ex`,
      title: `Ôn thi (${daysLeft === 0 ? 'Hôm nay' : `còn ${daysLeft} ngày`}): ${name}`,
      content: `Ngày thi: ${examDate}\n${buildRevisionChecklist(daysLeft)}`,
      hours: daysLeft <= 3 ? 3 : 2,
      category: daysLeft <= 2 ? 'must' : 'perf',
      deadline: '',
      completed: false,
    });
    if (typeof saveTasks === 'function') saveTasks();
    if (typeof renderDashboard === 'function') renderDashboard();
    if (typeof window.recordStudyTrendEvent === 'function') {
      window.recordStudyTrendEvent(`Lên lịch ôn thi: ${name}`, 10, 'active', `Ngày thi ${examDate}`, 'academic');
    }
    toast(`✅ Đã thêm lịch ôn "${name}" vào Kanban!`, 'success');
  };

  // ==========================================================================
  // MODULE 3: LÀM VIỆC NHÓM & ĐÁNH GIÁ ĐÓNG GÓP CUỐI KỲ
  // ==========================================================================
  let teamTk = {
    collapsed: true,
    _defaultCollapsedV2: true,
    activeTab: 'assign', // 'assign' | 'track' | 'evaluate'
    activeProjectId: 'proj_default',
    chatInput: '',
    projects: [
      {
        id: 'proj_default',
        name: 'Tiểu luận / Đồ án nhóm học kỳ này',
        members: [
          { name: 'Tôi', role: 'Nhóm trưởng' },
          { name: 'Minh', role: 'Thành viên' },
          { name: 'Lan', role: 'Thành viên' },
        ],
        tasks: [],
      },
    ],
  };

  function loadTeamTk() {
    try {
      const raw = localStorage.getItem(TEAM_TK_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && Array.isArray(p.projects) && p.projects.length) {
        teamTk = {
          ...teamTk,
          ...p,
          collapsed: p._defaultCollapsedV2 ? Boolean(p.collapsed) : true,
          _defaultCollapsedV2: true,
        };
      }
    } catch (_) {}
  }

  function saveTeamTk() {
    try {
      localStorage.setItem(TEAM_TK_KEY, JSON.stringify(teamTk));
    } catch (_) {}
  }

  function getActiveTeamProject() {
    return teamTk.projects.find((p) => p.id === teamTk.activeProjectId) || teamTk.projects[0];
  }

  function parseChatToTeamTasks(text, existingMembers) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const out = [];
    const memberNames = existingMembers.map((m) => m.name);

    lines.forEach((line) => {
      let clean = line.replace(/^[-•*+]\s*/, '').trim();
      if (clean.length < 4) return;

      // Extract deadline (DD/MM/YYYY or DD/MM)
      let deadline = '';
      const dlMatch = clean.match(/(?:hạn|han|deadline|dl|trước|truoc|ngày|ngay)?\s*:?\s*(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](20\d{2}))?/i);
      if (dlMatch) {
        const dd = String(dlMatch[1]).padStart(2, '0');
        const mm = String(dlMatch[2]).padStart(2, '0');
        const yyyy = dlMatch[3] || String(new Date().getFullYear());
        if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
          deadline = `${yyyy}-${mm}-${dd}`;
          clean = clean.replace(dlMatch[0], '').trim();
        }
      }

      // Extract assignee
      let assignee = '';
      const atMatch = clean.match(/^@([^\s,:;-]+)/);
      const colonMatch = clean.match(/^([A-ZÀ-Ỹa-zà-ỹ0-9_ ]{2,18})\s*[:\-–]\s*(.+)$/);
      if (atMatch) {
        assignee = atMatch[1].trim();
        clean = clean.slice(atMatch[0].length).trim();
      } else if (colonMatch) {
        assignee = colonMatch[1].trim();
        clean = colonMatch[2].trim();
      } else {
        const matchedExisting = memberNames.find((n) => clean.toLowerCase().startsWith(n.toLowerCase() + ' '));
        if (matchedExisting) {
          assignee = matchedExisting;
          clean = clean.slice(matchedExisting.length).trim();
        } else {
          const firstWord = clean.split(/\s+/)[0];
          if (firstWord && firstWord.length >= 2 && firstWord.length <= 14) {
            assignee = firstWord;
            clean = clean.slice(firstWord.length).trim();
          }
        }
      }

      if (!assignee) assignee = memberNames[0] || 'Tôi';
      clean = clean.replace(/^[:\-–,\s]+/, '').trim();
      if (!clean) clean = line;

      const weight = /tổng hợp|báo cáo|code|lập trình|thuyết trình|chính|lớn|khó/i.test(clean) ? 3 : /slide|chỉnh sửa|trích dẫn|format/i.test(clean) ? 2 : 2;

      out.push({
        id: `tt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        assignee,
        title: clean.slice(0, 120),
        deadline,
        weight,
        status: 'todo', // 'todo' | 'doing' | 'review' | 'done'
        completedAt: '',
        completedOnTime: true,
      });
    });

    return out;
  }

  function getTaskDeadlineState(task) {
    if (task.status === 'done') {
      return task.completedOnTime
        ? { key: 'done_ok', label: 'Xong đúng hạn', cls: 'bg-emerald-100 text-emerald-800' }
        : { key: 'done_late', label: 'Xong trễ hạn', cls: 'bg-amber-100 text-amber-800' };
    }
    if (!task.deadline) return { key: 'open', label: 'Chưa chốt hạn', cls: 'bg-slate-100 text-slate-600' };
    const today = todayIso();
    const diffDays = Math.round((new Date(task.deadline).getTime() - new Date(today).getTime()) / 86400000);
    if (diffDays < 0) return { key: 'overdue', label: `Trễ ${Math.abs(diffDays)} ngày`, cls: 'bg-rose-600 text-white' };
    if (diffDays <= 2) return { key: 'soon', label: diffDays === 0 ? 'Hạn hôm nay!' : `Còn ${diffDays} ngày`, cls: 'bg-amber-500 text-white' };
    return { key: 'ok', label: `Còn ${diffDays} ngày`, cls: 'bg-blue-50 text-blue-700' };
  }

  function computeTeamContribution(proj) {
    const map = {};
    proj.members.forEach((m) => {
      map[m.name] = { name: m.name, role: m.role, totalTasks: 0, doneOnTime: 0, doneLate: 0, overdue: 0, assignedWeight: 0, earnedScore: 0 };
    });

    proj.tasks.forEach((t) => {
      if (!map[t.assignee]) {
        map[t.assignee] = { name: t.assignee, role: 'Thành viên', totalTasks: 0, doneOnTime: 0, doneLate: 0, overdue: 0, assignedWeight: 0, earnedScore: 0 };
      }
      const row = map[t.assignee];
      const w = Number(t.weight) || 2;
      row.totalTasks += 1;
      row.assignedWeight += w;

      const dlState = getTaskDeadlineState(t);
      if (t.status === 'done') {
        if (t.completedOnTime) { row.doneOnTime += 1; row.earnedScore += w * 1.0; }
        else { row.doneLate += 1; row.earnedScore += w * 0.8; }
      } else if (t.status === 'review') {
        row.earnedScore += w * 0.7;
      } else if (t.status === 'doing') {
        row.earnedScore += w * 0.35;
      }
      if (dlState.key === 'overdue') row.overdue += 1;
    });

    const rows = Object.values(map);
    const totalEarned = rows.reduce((s, r) => s + r.earnedScore, 0);

    return rows.map((r) => {
      const sharePct = totalEarned > 0 ? Math.round((r.earnedScore / totalEarned) * 100) : 0;
      const personalCompletion = r.assignedWeight > 0 ? Math.round((r.earnedScore / r.assignedWeight) * 100) : 0;
      const grade =
        r.totalTasks === 0
          ? '—'
          : personalCompletion >= 90
          ? 'A (Xuất sắc)'
          : personalCompletion >= 75
          ? 'B+ (Tốt)'
          : personalCompletion >= 60
          ? 'B (Đạt)'
          : personalCompletion >= 40
          ? 'C (Cần nhắc)'
          : 'D (Thiếu đóng góp)';
      return { ...r, sharePct, personalCompletion, grade };
    });
  }

  function renderTeamWorkToolkit() {
    const wrap = document.getElementById('teamWorkToolkitContainer');
    if (!wrap) return;
    const proj = getActiveTeamProject();
    if (!proj) return;

    const contrib = computeTeamContribution(proj);
    const overdueTasks = proj.tasks.filter((t) => getTaskDeadlineState(t).key === 'overdue');
    const soonTasks = proj.tasks.filter((t) => getTaskDeadlineState(t).key === 'soon');
    const doneCount = proj.tasks.filter((t) => t.status === 'done').length;
    const totalProgress = proj.tasks.length > 0 ? Math.round((doneCount / proj.tasks.length) * 100) : 0;
    const curTab = teamTk.activeTab || 'assign';

    const roleColor = (role) => {
      const r = String(role || '').toUpperCase();
      if (r === 'CEO') return 'text-blue-600';
      if (r === 'COO') return 'text-emerald-600';
      if (r === 'CFO') return 'text-amber-600';
      if (r === 'CTO' || r === 'TECH LEAD') return 'text-violet-600';
      return 'text-slate-400';
    };

    let tabBody = '';
    if (curTab === 'assign') {
      tabBody = `
        <div class="stk-grid-2">
          <!-- Bước 1: Chia việc qua tin nhắn -->
          <div class="acad-step-box p-3 space-y-2.5 flex flex-col justify-between">
            <div class="space-y-2">
              <div class="flex items-center gap-2 text-xs font-bold text-slate-800">
                <span class="acad-step-num">1</span>
                <span>Dán tin nhắn giao việc (mỗi dòng 1 việc)</span>
              </div>
              <textarea id="stkTeamChatInput" rows="3"
                placeholder="VD:&#10;Minh làm slide chương 1 hạn 20/12&#10;Lan viết cơ sở lý thuyết deadline 22/12&#10;Tôi tổng hợp báo cáo và trích dẫn 24/12"
                class="w-full p-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:border-blue-500 focus:outline-none">${esc(teamTk.chatInput)}</textarea>
            </div>
            <div class="flex items-center justify-end">
              <button type="button" onclick="stkParseAndAddTeamTasks()"
                class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">
                <i data-lucide="zap" class="w-3.5 h-3.5"></i>
                <span>Tách &amp; Giao việc</span>
              </button>
            </div>
          </div>

          <!-- Bước 2: Quản lý thành viên & vai trò -->
          <div class="acad-step-box p-3 space-y-2.5 flex flex-col justify-between">
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <span class="acad-step-num">2</span>
                  <span>Thành viên &amp; Vai trò (${proj.members.length})</span>
                </div>
              </div>
              <div class="flex flex-wrap gap-1.5">
                ${proj.members
                  .map(
                    (m, idx) => `
                  <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700">
                    <span>${esc(m.name)}</span>
                    <span class="text-[10px] font-bold ${roleColor(m.role)}">· ${esc(m.role)}</span>
                    ${
                      proj.members.length > 1
                        ? `<button type="button" onclick="stkRemoveTeamMember(${idx})" title="Xóa thành viên" class="text-slate-400 hover:text-rose-500 ml-0.5"><i data-lucide="x" class="w-3 h-3"></i></button>`
                        : ''
                    }
                  </span>`
                  )
                  .join('')}
              </div>
            </div>
            <div class="flex items-center gap-1.5">
              <input id="stkTeamNewMember" type="text" placeholder="Tên thành viên..." onkeydown="if(event.key==='Enter') stkAddTeamMember()"
                class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs" />
              <select id="stkTeamNewRole" class="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700">
                <option value="CEO">CEO</option>
                <option value="COO">COO</option>
                <option value="CFO">CFO</option>
                <option value="CTO">CTO</option>
                <option value="Tech Lead">Tech Lead</option>
                <option value="Thành viên" selected>Thành viên</option>
              </select>
              <button type="button" onclick="stkAddTeamMember()" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold shrink-0">
                <i data-lucide="user-plus" class="w-3.5 h-3.5 text-emerald-600"></i>
                <span>Thêm</span>
              </button>
            </div>
          </div>
        </div>`;
    } else if (curTab === 'track') {
      tabBody = `
        <div class="space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 text-xs text-slate-600 font-semibold">
              <span>Tiến độ hoàn thành: <strong class="text-slate-900 tabular-nums">${doneCount}/${proj.tasks.length}</strong> (${totalProgress}%)</span>
              ${overdueTasks.length ? `<span class="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold">${overdueTasks.length} trễ hạn</span>` : ''}
            </div>
            <button type="button" onclick="stkCopyAllDeadlineReminders()"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold transition">
              <i data-lucide="bell-ring" class="w-3.5 h-3.5 text-amber-500"></i>
              <span>Copy nhắc hạn (${overdueTasks.length + soonTasks.length})</span>
            </button>
          </div>
          <div class="w-full h-1 rounded-full bg-slate-100 overflow-hidden"><div class="h-full bg-blue-600 rounded-full transition-all" style="width:${totalProgress}%"></div></div>
          ${
            proj.tasks.length === 0
              ? `<div class="acad-step-box p-4 text-center text-xs text-slate-500 space-y-2">
                   <div>Chưa có đầu việc nào trong nhóm này.</div>
                   <button type="button" onclick="stkSetTeamTab('assign')" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold">
                     <i data-lucide="message-square-plus" class="w-3.5 h-3.5"></i>
                     <span>Sang bước 1 để tách việc</span>
                   </button>
                 </div>`
              : `<div class="space-y-2">
                  ${proj.tasks
                    .map((t) => {
                      const dl = getTaskDeadlineState(t);
                      return `
                      <div class="acad-step-box p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div class="min-w-0 flex-1 space-y-1">
                          <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-bold">${esc(t.assignee)}</span>
                            <span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${dl.cls}">${esc(dl.label)}</span>
                            <span class="text-[10px] text-slate-400 font-semibold">×${t.weight}</span>
                            ${t.deadline ? `<span class="inline-flex items-center gap-1 text-[10px] text-slate-500"><i data-lucide="calendar" class="w-3 h-3"></i>${t.deadline.split('-').reverse().join('/')}</span>` : ''}
                          </div>
                          <div class="font-semibold text-slate-900 ${t.status === 'done' ? 'line-through text-slate-400' : ''}">${esc(t.title)}</div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                          <select onchange="stkUpdateTeamTaskStatus('${t.id}', this.value)"
                            class="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700">
                            <option value="todo" ${t.status === 'todo' ? 'selected' : ''}>Chưa làm</option>
                            <option value="doing" ${t.status === 'doing' ? 'selected' : ''}>Đang làm</option>
                            <option value="review" ${t.status === 'review' ? 'selected' : ''}>Chờ duyệt</option>
                            <option value="done" ${t.status === 'done' ? 'selected' : ''}>Hoàn thành</option>
                          </select>
                          <button type="button" onclick="stkCopyOneMemberReminder('${t.id}')" title="Copy tin nhắn nhắc riêng thành viên này"
                            class="w-7 h-7 rounded-lg bg-white hover:bg-amber-50 border border-slate-200 text-amber-500 flex items-center justify-center">
                            <i data-lucide="bell" class="w-3.5 h-3.5"></i>
                          </button>
                          <button type="button" onclick="stkDeleteTeamTask('${t.id}')" title="Xóa đầu việc"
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
      tabBody = `
        <div class="space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span class="text-slate-500 font-medium">Tính công bằng theo trọng số đầu việc &amp; độ đúng hạn</span>
            <button type="button" onclick="stkCopyContributionReport()"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition">
              <i data-lucide="clipboard-check" class="w-3.5 h-3.5"></i>
              <span>Xuất bảng đánh giá</span>
            </button>
          </div>
          <div class="acad-output-box overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-[11px] text-slate-500 uppercase border-b border-slate-200/80">
                <tr>
                  <th class="px-3 py-2">Thành viên</th>
                  <th class="px-3 py-2">Giao</th>
                  <th class="px-3 py-2">Hoàn thành</th>
                  <th class="px-3 py-2">Cá nhân</th>
                  <th class="px-3 py-2">% Nhóm</th>
                  <th class="px-3 py-2">Xếp loại</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${contrib
                  .map(
                    (r) => `
                  <tr>
                    <td class="px-3 py-2 font-bold text-slate-900">${esc(r.name)} <span class="text-[10px] font-semibold ${roleColor(r.role)}">(${esc(r.role)})</span></td>
                    <td class="px-3 py-2 tabular-nums">${r.totalTasks}</td>
                    <td class="px-3 py-2 tabular-nums">${r.doneOnTime} đúng hạn${r.doneLate ? ` · ${r.doneLate} trễ` : ''}</td>
                    <td class="px-3 py-2 font-bold tabular-nums text-blue-600">${r.personalCompletion}%</td>
                    <td class="px-3 py-2 font-extrabold tabular-nums text-emerald-600">${r.sharePct}%</td>
                    <td class="px-3 py-2 font-semibold text-slate-700">${esc(r.grade)}</td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    }

    wrap.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
              <i data-lucide="users" class="w-4 h-4 text-blue-600"></i>
              <span>Làm việc nhóm</span>
            </h3>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 tabular-nums">${doneCount}/${proj.tasks.length} (${totalProgress}%)</span>
            ${overdueTasks.length ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">${overdueTasks.length} trễ hạn</span>` : ''}
          </div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <select onchange="stkSwitchTeamProject(this.value)" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700 max-w-[180px] truncate">
              ${teamTk.projects.map((p) => `<option value="${esc(p.id)}" ${p.id === proj.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
            </select>
            <button type="button" onclick="stkCreateTeamProject()" title="Tạo nhóm / dự án mới"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold">
              <i data-lucide="folder-plus" class="w-3.5 h-3.5 text-blue-600"></i>
              <span>Nhóm mới</span>
            </button>
            <button type="button" onclick="stkToggleTeamCollapsed()" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-600">
              ${teamTk.collapsed ? 'Mở ▾' : 'Thu gọn ▴'}
            </button>
          </div>
        </div>

        ${
          teamTk.collapsed
            ? ''
            : `
          <div class="inline-flex p-0.5 rounded-xl bg-slate-100 border border-slate-200/80 text-[11px] font-bold flex-wrap">
            <button type="button" onclick="stkSetTeamTab('assign')"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition ${curTab === 'assign' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="message-square-plus" class="w-3.5 h-3.5 text-blue-600"></i>
              <span>1. Chia việc &amp; Nhóm</span>
            </button>
            <button type="button" onclick="stkSetTeamTab('track')"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition ${curTab === 'track' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="list-checks" class="w-3.5 h-3.5 text-amber-500"></i>
              <span>2. Tiến độ (${proj.tasks.length})</span>
            </button>
            <button type="button" onclick="stkSetTeamTab('evaluate')"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition ${curTab === 'evaluate' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
              <i data-lucide="award" class="w-3.5 h-3.5 text-emerald-600"></i>
              <span>3. Đánh giá cuối kỳ</span>
            </button>
          </div>
          ${tabBody}`
        }
      </div>`;
    refreshIcons();
  }

  // TeamWork handlers
  window.stkSetTeamTab = (tab) => { teamTk.activeTab = tab; teamTk.collapsed = false; saveTeamTk(); renderTeamWorkToolkit(); };
  window.stkToggleTeamCollapsed = (forceVal) => { teamTk.collapsed = typeof forceVal === 'boolean' ? forceVal : !teamTk.collapsed; saveTeamTk(); renderTeamWorkToolkit(); };
  window.stkSwitchTeamProject = (id) => { teamTk.activeProjectId = id; saveTeamTk(); renderTeamWorkToolkit(); };
  window.stkCreateTeamProject = () => {
    const name = prompt('Nhập tên dự án / nhóm môn học mới:');
    if (!name || !name.trim()) return;
    const id = `proj_${Date.now()}`;
    teamTk.projects.unshift({
      id,
      name: name.trim().slice(0, 60),
      members: [{ name: 'Tôi', role: 'Nhóm trưởng' }],
      tasks: [],
    });
    teamTk.activeProjectId = id;
    teamTk.collapsed = false;
    saveTeamTk();
    renderTeamWorkToolkit();
  };
  window.stkAddTeamMember = () => {
    const inp = document.getElementById('stkTeamNewMember');
    const roleSel = document.getElementById('stkTeamNewRole');
    const name = String(inp?.value || '').trim().slice(0, 24);
    const role = String(roleSel?.value || 'Thành viên').trim();
    if (!name) return;
    const proj = getActiveTeamProject();
    if (!proj.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      proj.members.push({ name, role });
      saveTeamTk();
      renderTeamWorkToolkit();
    }
  };
  window.stkRemoveTeamMember = (idx) => {
    const proj = getActiveTeamProject();
    if (proj.members.length <= 1) return;
    proj.members.splice(idx, 1);
    saveTeamTk();
    renderTeamWorkToolkit();
  };
  window.stkParseAndAddTeamTasks = () => {
    const ta = document.getElementById('stkTeamChatInput');
    const txt = String(ta?.value || '').trim();
    if (!txt) { toast('Hãy dán đoạn tin nhắn giao việc trước.'); return; }
    const proj = getActiveTeamProject();
    const parsed = parseChatToTeamTasks(txt, proj.members);
    if (parsed.length === 0) { toast('Không tách được đầu việc nào.'); return; }
    parsed.forEach((t) => {
      if (!proj.members.some((m) => m.name.toLowerCase() === t.assignee.toLowerCase())) {
        proj.members.push({ name: t.assignee, role: 'Thành viên' });
      }
      proj.tasks.unshift(t);
    });
    teamTk.chatInput = '';
    teamTk.activeTab = 'track';
    saveTeamTk();
    renderTeamWorkToolkit();
    toast(`✅ Đã tách & giao ${parsed.length} đầu việc cho nhóm!`, 'success');
  };
  window.stkUpdateTeamTaskStatus = (taskId, status) => {
    const proj = getActiveTeamProject();
    const t = proj.tasks.find((x) => x.id === taskId);
    if (!t) return;
    t.status = status;
    if (status === 'done') {
      const today = todayIso();
      t.completedAt = today;
      t.completedOnTime = !t.deadline || today <= t.deadline;
    }
    saveTeamTk();
    renderTeamWorkToolkit();
  };
  window.stkDeleteTeamTask = (taskId) => {
    const proj = getActiveTeamProject();
    proj.tasks = proj.tasks.filter((x) => x.id !== taskId);
    saveTeamTk();
    renderTeamWorkToolkit();
  };
  window.stkCopyOneMemberReminder = (taskId) => {
    const proj = getActiveTeamProject();
    const t = proj.tasks.find((x) => x.id === taskId);
    if (!t) return;
    const dlTxt = t.deadline ? t.deadline.split('-').reverse().join('/') : 'sớm nhất có thể';
    const msg = `Chào ${t.assignee} 👋 Nhắc nhẹ đầu việc nhóm "${proj.name}":\n• Nội dung: ${t.title}\n• Hạn chốt: ${dlTxt}\nCập nhật tiến độ giúp nhóm nhé!`;
    copyText(msg, `Đã copy tin nhắn nhắc deadline cho ${t.assignee}!`);
  };
  window.stkCopyAllDeadlineReminders = () => {
    const proj = getActiveTeamProject();
    const pending = proj.tasks.filter((t) => t.status !== 'done');
    if (pending.length === 0) { toast('Tất cả đầu việc đều đã hoàn thành! 🎉'); return; }
    const lines = [
      `🔔 NHẮC TIẾN ĐỘ NHÓM: ${proj.name.toUpperCase()}`,
      ...pending.map((t) => {
        const dl = getTaskDeadlineState(t);
        const dlDate = t.deadline ? t.deadline.split('-').reverse().join('/') : 'chưa chốt';
        return `• @${t.assignee}: ${t.title} — Hạn: ${dlDate} (${dl.label})`;
      }),
      '',
      'Mọi người cập nhật tiến độ trước hạn để nhóm kịp tổng hợp nhé!',
    ];
    copyText(lines.join('\n'), 'Đã copy tin nhắn nhắc deadline toàn nhóm!');
  };
  window.stkCopyContributionReport = () => {
    const proj = getActiveTeamProject();
    const contrib = computeTeamContribution(proj);
    const lines = [
      `BẢNG ĐÁNH GIÁ MỨC ĐỘ ĐÓNG GÓP THÀNH VIÊN — ${proj.name.toUpperCase()}`,
      `Ngày tổng hợp: ${todayIso().split('-').reverse().join('/')}`,
      '------------------------------------------------------------',
      ...contrib.map(
        (r, i) =>
          `${i + 1}. ${r.name} (${r.role}) | Hoàn thành: ${r.doneOnTime + r.doneLate}/${r.totalTasks} việc | Tỷ lệ cá nhân: ${r.personalCompletion}% | Đóng góp nhóm: ${r.sharePct}% | Xếp loại: ${r.grade}`
      ),
    ];
    copyText(lines.join('\n'), 'Đã copy bảng đánh giá đóng góp cuối kỳ — dán thẳng vào báo cáo!');
  };

  // Expose public render hooks
  window.renderFinanceSmartToolkit = renderFinanceSmartToolkit;
  window.renderAcademicToolkit = renderAcademicToolkit;
  window.renderExamRevisionBanner = renderExamRevisionBanner;
  window.renderTeamWorkToolkit = renderTeamWorkToolkit;
  window.renderAllStudentToolkits = () => {
    renderFinanceSmartToolkit();
    renderAcademicToolkit();
    renderExamRevisionBanner();
    renderTeamWorkToolkit();
  };

  loadFinTk();
  loadAcadTk();
  loadTeamTk();

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
      window.renderAllStudentToolkits();
    }, 180);
  });
})();
