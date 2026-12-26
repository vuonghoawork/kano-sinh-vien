// ============================================================================
// KANO SINH VIÊN — KANO PRO SUBSCRIPTION & 2-COLUMN UPGRADE MODAL
// Exclusives:
//   1. Tự động ghi TKB & Lịch thi vào Nhật ký 24h (Tự ghi TKB & Thi)
//   2. 2 Giao diện độc quyền: Kiếm hiệp (wuxia) & Hoài cổ 90s (retro)
// Payment: Reuses VietQR bank settings & generator from js/cloud-sync.js
// Nudge Cadence: Notion/Duolingo-style non-intrusive frequency cap
//   - Never on session 1; min 90s active usage in session >= 2
//   - Max 1 soft prompt per 72h (3 days), or 14-day snooze on opt-out
//   - Never interrupts open modals or active Deep Work focus timer
// ============================================================================

(function () {
  const KANO_PRO_THEMES = ['wuxia', 'retro'];
  const PRO_CACHE_KEY = 'kano_sv_pro_sub_cache_v1';
  const PRO_NUDGE_KEY = 'kano_sv_pro_nudge_meta_v1';

  const PRO_PLANS = [
    {
      id: 'semester',
      name: 'Học kỳ',
      durationLabel: '4 tháng',
      amount: 48000,
      newcomerDiscount: 75,
      badge: 'Tiết kiệm',
      sub: 'Khớp trọn 1 học kỳ ĐH (~12k/tháng)',
    },
    {
      id: 'yearly',
      name: 'Năm học',
      durationLabel: '12 tháng',
      amount: 88000,
      newcomerDiscount: 80,
      badge: 'Siêu hời',
      sub: 'Trọn 2 học kỳ (~7.3k/tháng)',
    },
    {
      id: 'lifetime',
      name: 'Trọn đời',
      durationLabel: '1 lần duy nhất',
      amount: 288000,
      newcomerDiscount: 85,
      badge: 'Phổ biến nhất',
      sub: 'Dùng suốt 4 năm đại học',
    },
  ];

  let proSubscriptionState = {
    uid: '',
    tier: 'free', // 'free' | 'pro'
    planId: '',
    active: false,
    expiresAt: 0,
    loaded: false,
  };
  let proSubRef = null;
  let proSubListener = null;
  let proAuthCheckedOnce = false;

  let proModalStep = 'compare'; // 'compare' | 'payment'
  let proModalSelectedPlanId = 'lifetime';
  let proModalContextReason = ''; // '' | 'autotrack' | 'wuxia' | 'retro' | 'nudge'
  let proActiveOrder = null; // { orderCode, planId, amount, status, paidAmount }
  let proOrderRef = null;
  let proOrderListener = null;
  let proOrderFastPollTimer = null;

  function getProSignedInUser() {
    if (typeof window.getKanoCurrentUser === 'function') {
      const u = window.getKanoCurrentUser();
      if (u && u.uid) return u;
    }
    try {
      if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
        const app = firebase.apps.find((a) => a.name === 'kano-cloud') || firebase.apps[0];
        if (app && typeof app.auth === 'function') {
          const u = app.auth().currentUser;
          if (u && u.uid) return u;
        }
      }
    } catch (_) {}
    return null;
  }

  function isKanoProTheme(themeId) {
    return KANO_PRO_THEMES.includes(String(themeId || '').trim());
  }

  function isKanoProActive() {
    if (typeof window.isCurrentUserAdmin === 'function' && window.isCurrentUserAdmin()) {
      return true;
    }
    const user = getProSignedInUser();
    if (!user || !user.uid) return false;
    if (proSubscriptionState.uid !== user.uid) {
      loadCachedProStateForUid(user.uid);
    }
    if (proSubscriptionState.uid !== user.uid) return false;
    if (proSubscriptionState.tier !== 'pro' || !proSubscriptionState.active) return false;
    if (proSubscriptionState.expiresAt && Number(proSubscriptionState.expiresAt) < Date.now()) {
      return false;
    }
    return true;
  }

  function loadCachedProStateForUid(uid) {
    if (!uid) return;
    try {
      const raw = localStorage.getItem(PRO_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.uid === uid) {
        proSubscriptionState = {
          uid,
          tier: parsed.tier === 'pro' ? 'pro' : 'free',
          planId: String(parsed.planId || ''),
          active: Boolean(parsed.active),
          expiresAt: Number(parsed.expiresAt) || 0,
          loaded: false,
        };
      }
    } catch (_) {}
  }

  function saveCachedProState() {
    try {
      if (!proSubscriptionState.uid) {
        localStorage.removeItem(PRO_CACHE_KEY);
        return;
      }
      localStorage.setItem(PRO_CACHE_KEY, JSON.stringify(proSubscriptionState));
    } catch (_) {}
  }

  function detachProSubscriptionListener() {
    if (proSubRef && proSubListener) {
      try { proSubRef.off('value', proSubListener); } catch (_) {}
    }
    proSubRef = null;
    proSubListener = null;
  }

  function syncProUiAcrossApp() {
    const active = isKanoProActive();
    const badge = document.getElementById('sidebarProBadge');
    const label = document.getElementById('sidebarProLabel');
    if (badge) {
      badge.textContent = active ? 'Đang bật ✓' : 'PRO';
      badge.className = active
        ? 'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-600 text-white shrink-0'
        : 'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-500 text-slate-950 shrink-0';
    }
    if (label) {
      label.textContent = active ? 'Kano Pro' : 'Nâng cấp Kano Pro';
    }
    if (typeof window.renderFirebaseCloudPanel === 'function') {
      window.renderFirebaseCloudPanel();
    } else if (typeof window.renderSidebarAccountCard === 'function') {
      window.renderSidebarAccountCard();
    }
    if (typeof window.onKanoAuthChangedForBankFinance === 'function') {
      window.onKanoAuthChangedForBankFinance();
    }

    // Only revert a Pro-only theme after auth, admin role, and Pro subscription have all resolved
    const roleResolved = typeof window.isKanoUserRoleResolved !== 'function' || window.isKanoUserRoleResolved();
    const proResolved = proAuthCheckedOnce && (proSubscriptionState.loaded || !getProSignedInUser());
    if (active && typeof window.reconcilePendingThemePack === 'function') {
      window.reconcilePendingThemePack();
    } else if (!active && roleResolved && proResolved && typeof activeThemePack !== 'undefined' && isKanoProTheme(activeThemePack)) {
      if (typeof applyThemePack === 'function') applyThemePack('default', true, { persist: true, deferLockCheck: false });
    }

    if (typeof renderThemeStudioModal === 'function') {
      const modal = document.getElementById('themeStudioModal');
      if (modal && !modal.classList.contains('hidden')) renderThemeStudioModal();
    }
    if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'dailylog' && typeof renderDailyLogView === 'function') {
      renderDailyLogView();
    }
    if (typeof window.renderStudyFlashcardsSection === 'function') {
      window.renderStudyFlashcardsSection();
    }
    const proModal = document.getElementById('proUpgradeModal');
    if (proModal && !proModal.classList.contains('hidden')) {
      renderProUpgradeModalContent();
    }
  }

  function onKanoAuthChangedForPro() {
    detachProSubscriptionListener();
    detachProOrderListener();
    proActiveOrder = null;
    proAuthCheckedOnce = true;
    const user = getProSignedInUser();
    if (!user || !user.uid) {
      proSubscriptionState = { uid: '', tier: 'free', planId: '', active: false, expiresAt: 0, loaded: true };
      saveCachedProState();
      syncProUiAcrossApp();
      return Promise.resolve();
    }

    loadCachedProStateForUid(user.uid);
    syncProUiAcrossApp();

    const db =
      (typeof window.getKanoFirebaseDb === 'function' ? window.getKanoFirebaseDb() : null) ||
      (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length && typeof firebase.database === 'function'
        ? firebase.database()
        : null);
    if (!db) return Promise.resolve();

    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      // Safety timeout so UI never stalls if offline
      const safetyTimer = setTimeout(done, 1500);

      const ref = db.ref(`subscriptions/${user.uid}`);
      const listener = (snap) => {
        if (proSubRef !== ref) return;
        clearTimeout(safetyTimer);
        const val = snap && typeof snap.val === 'function' ? snap.val() : null;
        proSubscriptionState = {
          uid: user.uid,
          tier: val && val.tier === 'pro' ? 'pro' : 'free',
          planId: String(val?.planId || ''),
          active: Boolean(val && val.tier === 'pro' && val.active !== false),
          expiresAt: Number(val?.expiresAt) || 0,
          loaded: true,
        };
        saveCachedProState();
        syncProUiAcrossApp();
        done();
      };
      proSubRef = ref;
      proSubListener = listener;
      ref.on('value', listener, () => {
        clearTimeout(safetyTimer);
        proSubscriptionState.loaded = true;
        syncProUiAcrossApp();
        done();
      });
    });
  }

  // ==========================================================================
  // SMART NON-INTRUSIVE FREQUENCY-CAPPED NUDGE (Notion / Duolingo standard)
  // ==========================================================================
  function loadProNudgeMeta() {
    try {
      const raw = localStorage.getItem(PRO_NUDGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return {
        sessions: Math.max(0, Number(parsed.sessions) || 0),
        lastShownAt: Number(parsed.lastShownAt) || 0,
        snoozeUntil: Number(parsed.snoozeUntil) || 0,
      };
    } catch (_) {
      return { sessions: 0, lastShownAt: 0, snoozeUntil: 0 };
    }
  }

  function saveProNudgeMeta(meta) {
    try {
      localStorage.setItem(PRO_NUDGE_KEY, JSON.stringify(meta));
    } catch (_) {}
  }

  function snoozeProNudge(days = 14) {
    const meta = loadProNudgeMeta();
    meta.lastShownAt = Date.now();
    meta.snoozeUntil = Date.now() + days * 24 * 60 * 60 * 1000;
    saveProNudgeMeta(meta);
    closeProUpgradeModal();
    if (typeof showToast === 'function') {
      showToast(`Đã tạm ẩn gợi ý Kano Pro trong ${days} ngày.`);
    }
  }

  function hasAnyOtherModalOpen() {
    const modals = document.querySelectorAll('[id$="Modal"], dialog[open]');
    for (const el of modals) {
      if (el.id === 'proUpgradeModal') continue;
      if (el.tagName === 'DIALOG' && el.open) return true;
      if (!el.classList.contains('hidden') && el.offsetParent !== null) return true;
    }
    return false;
  }

  function scheduleGentleProNudge() {
    const meta = loadProNudgeMeta();
    meta.sessions += 1;
    saveProNudgeMeta(meta);

    // Never nudge on very first visit — let the student enjoy the app first
    if (meta.sessions < 2) return;

    const THREE_DAYS_MS = 72 * 60 * 60 * 1000;
    const now = Date.now();
    if (meta.snoozeUntil && now < meta.snoozeUntil) return;
    if (meta.lastShownAt && now - meta.lastShownAt < THREE_DAYS_MS) return;

    // Wait 90s of real active usage in this session before showing a soft comparison modal
    setTimeout(() => {
      if (document.hidden) return;
      if (isKanoProActive()) return;
      if (hasAnyOtherModalOpen()) return;
      // Do not interrupt an active Deep Work timer
      if (typeof focusState !== 'undefined' && focusState && focusState.running) return;

      const fresh = loadProNudgeMeta();
      const t = Date.now();
      if (fresh.snoozeUntil && t < fresh.snoozeUntil) return;
      if (fresh.lastShownAt && t - fresh.lastShownAt < THREE_DAYS_MS) return;

      fresh.lastShownAt = t;
      saveProNudgeMeta(fresh);
      openProUpgradeModal({ reason: 'nudge' });
    }, 90000);
  }

  // ==========================================================================
  // 2-COLUMN COMPARISON MODAL + VIETQR BANK TRANSFER REUSE
  // ==========================================================================
  function ensureProModalElement() {
    let modal = document.getElementById('proUpgradeModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'proUpgradeModal';
    modal.className = 'hidden fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs items-end sm:items-center justify-center p-0 sm:p-4';
    modal.style.zIndex = '95';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'proUpgradeModalTitle');
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeProUpgradeModal();
    });
    modal.innerHTML = `
      <div class="modal-sheet bg-white w-full overflow-y-auto study-scroll rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200/80 p-5 sm:p-6"
        style="max-width: 780px; max-height: 90vh;">
        <div class="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3 sm:hidden"></div>
        <div class="flex items-center justify-between gap-3 mb-4">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs"
              style="background:linear-gradient(135deg,#f59e0b 0%,#d97706 100%);color:#ffffff;">
              <i data-lucide="crown" class="w-5 h-5"></i>
            </div>
            <div class="min-w-0">
              <h3 id="proUpgradeModalTitle" class="text-base sm:text-lg font-extrabold text-slate-900 truncate">Kano Sinh Viên · Bản Thường &amp; Kano Pro</h3>
              <p class="text-[11px] sm:text-xs text-slate-500">Nâng cấp 1 lần — mở khóa tự động hóa Nhật ký 24h &amp; giao diện độc quyền.</p>
            </div>
          </div>
          <button type="button" onclick="closeProUpgradeModal()" aria-label="Đóng"
            class="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0">
            <i data-lucide="x" class="w-5 h-5"></i>
          </button>
        </div>
        <div id="proUpgradeModalBody"></div>
      </div>
    `;
    document.body.appendChild(modal);
    return modal;
  }

  function getProContextBannerHtml() {
    if (proModalContextReason === 'autotrack') {
      return `
        <div class="mb-4 p-3 rounded-xl border border-amber-200 bg-amber-50/90 text-xs text-amber-900 flex items-center gap-2.5">
          <i data-lucide="zap" class="w-4 h-4 text-amber-600 shrink-0"></i>
          <span>Tính năng <strong>Tự động ghi TKB &amp; Lịch thi vào Nhật ký 24h</strong> dành riêng cho gói <strong>Kano Pro</strong>.</span>
        </div>`;
    }
    if (proModalContextReason === 'wuxia' || proModalContextReason === 'retro') {
      const name = proModalContextReason === 'wuxia' ? 'Kiếm hiệp (Wuxia)' : 'Hoài cổ 90s (Retro)';
      return `
        <div class="mb-4 p-3 rounded-xl border border-amber-200 bg-amber-50/90 text-xs text-amber-900 flex items-center gap-2.5">
          <i data-lucide="palette" class="w-4 h-4 text-amber-600 shrink-0"></i>
          <span>Giao diện độc quyền <strong>${name}</strong> dành riêng cho gói <strong>Kano Pro</strong>.</span>
        </div>`;
    }
    if (proModalContextReason === 'ai_bulk') {
      return `
        <div class="mb-4 p-3 rounded-xl border border-amber-200 bg-amber-50/90 text-xs text-amber-900 flex items-center gap-2.5">
          <i data-lucide="sparkles" class="w-4 h-4 text-amber-600 shrink-0"></i>
          <span>Tính năng <strong>Đưa toàn bộ lịch ôn AI vào Kanban &amp; Đồng hồ 24h (1 chạm)</strong> và <strong>30 lượt AI/tuần</strong> thuộc gói <strong>Kano Pro</strong>.</span>
        </div>`;
    }
    if (proModalContextReason === 'dayplan_trial') {
      return `
        <div class="mb-4 p-3 rounded-xl border border-amber-200 bg-amber-50/90 text-xs text-amber-900 flex items-center gap-2.5">
          <i data-lucide="sparkles" class="w-4 h-4 text-amber-600 shrink-0"></i>
          <span>Bạn đã dùng hết <strong>2 lượt dùng thử miễn phí</strong> tính năng <strong>Tạo kế hoạch cả ngày 24h bằng AI</strong> — nâng cấp <strong>Kano Pro</strong> để dùng thoải mái mỗi ngày!</span>
        </div>`;
    }
    if (proModalContextReason === 'flashcards_pro') {
      return `
        <div class="mb-4 p-3 rounded-xl border border-amber-200 bg-amber-50/90 text-xs text-amber-900 flex items-center gap-2.5">
          <i data-lucide="layers" class="w-4 h-4 text-amber-600 shrink-0"></i>
          <span>Bản Thường tạo tối đa <strong>5 thẻ Flashcard/lần</strong> — nâng cấp <strong>Kano Pro</strong> để tạo tới <strong>12 thẻ/lần</strong> &amp; 30 lượt AI/tuần!</span>
        </div>`;
    }
    return '';
  }

  function generateShortOrderToken(len = 6) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < len; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function detachProOrderListener() {
    if (proOrderFastPollTimer) {
      clearInterval(proOrderFastPollTimer);
      proOrderFastPollTimer = null;
    }
    if (proOrderRef && proOrderListener) {
      try { proOrderRef.off('value', proOrderListener); } catch (_) {}
    }
    proOrderRef = null;
    proOrderListener = null;
  }

  function getProDbSafe() {
    if (typeof window.getKanoFirebaseDb === 'function') {
      const db = window.getKanoFirebaseDb();
      if (db) return db;
    }
    try {
      if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
        const app = firebase.apps.find((a) => a.name === 'kano-cloud') || firebase.apps[0];
        if (app && typeof app.database === 'function') return app.database();
      }
    } catch (_) {}
    return null;
  }

  const PRO_PENDING_ORDERS_KEY = 'kano_sv_pro_pending_orders_v1';
  const QR_ORDER_TTL_MS = 48 * 60 * 60 * 1000; // 48 giờ

  function loadSavedPendingProOrdersMap() {
    try {
      const raw = localStorage.getItem(PRO_PENDING_ORDERS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function savePendingProOrdersMap(map) {
    try {
      localStorage.setItem(PRO_PENDING_ORDERS_KEY, JSON.stringify(map || {}));
    } catch (_) {}
  }

  function loadSavedPendingProOrder(uid, planId, amount) {
    if (!uid || !planId) return null;
    const map = loadSavedPendingProOrdersMap();
    const key = `${uid}:${planId}`;
    const item = map[key];
    if (!item || !item.orderCode) return null;
    const now = Date.now();
    const exp = Number(item.expiresAt) || (Number(item.createdAt) ? Number(item.createdAt) + QR_ORDER_TTL_MS : 0);
    if (!exp || now >= exp || Number(item.amount) !== Number(amount)) {
      delete map[key];
      savePendingProOrdersMap(map);
      return null;
    }
    return item;
  }

  function savePendingProOrder(order) {
    if (!order || !order.uid || !order.planId || !order.orderCode) return;
    const map = loadSavedPendingProOrdersMap();
    map[`${order.uid}:${order.planId}`] = {
      orderCode: order.orderCode,
      uid: order.uid,
      planId: order.planId,
      amount: Number(order.amount) || 0,
      createdAt: Number(order.createdAt) || Date.now(),
      expiresAt: Number(order.expiresAt) || Date.now() + QR_ORDER_TTL_MS,
    };
    savePendingProOrdersMap(map);
  }

  function removeSavedPendingProOrder(uid, planId) {
    if (!uid || !planId) return;
    const map = loadSavedPendingProOrdersMap();
    const key = `${uid}:${planId}`;
    if (map[key]) {
      delete map[key];
      savePendingProOrdersMap(map);
    }
  }

  function attachProOrderRealtime(db, order, user, plan) {
    if (!db || !order || !user || !user.uid) return;
    if (proOrderRef && proActiveOrder && proActiveOrder.orderCode === order.orderCode) return;
    detachProOrderListener();

    const createdAt = Number(order.createdAt) || Date.now();
    const expiresAt = Number(order.expiresAt) || createdAt + QR_ORDER_TTL_MS;
    const ref = db.ref(`payment_orders/${order.orderCode}`);
    ref
      .once('value')
      .then((snap) => {
        const existing = snap && typeof snap.val === 'function' ? snap.val() : null;
        if (existing && existing.orderCode) return; // Already persisted (reused within 48h or already paid)
        return ref.set({
          orderCode: order.orderCode,
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || '',
          planId: plan.id,
          planName: plan.name,
          amount: plan.amount,
          status: 'pending',
          createdAt,
          expiresAt,
        });
      })
      .catch(() => {});

    const handleSnap = (snap) => {
      if (proOrderRef !== ref || !proActiveOrder || proActiveOrder.orderCode !== order.orderCode) return;
      const val = snap && typeof snap.val === 'function' ? snap.val() : null;
      if (!val) return;
      const prevStatus = proActiveOrder.status;
      proActiveOrder.status = String(val.status || 'pending');
      proActiveOrder.paidAmount = Number(val.paidAmount) || 0;
      if (proActiveOrder.status === 'paid' && prevStatus !== 'paid') {
        removeSavedPendingProOrder(user.uid, plan.id);
        if (typeof triggerHaptic === 'function') triggerHaptic(18);
        if (typeof showToast === 'function') {
          showToast('🎉 Thanh toán thành công! Kano Pro đã được tự động kích hoạt!');
        }
      }
      renderProUpgradeModalContent();
    };
    proOrderRef = ref;
    proOrderListener = handleSnap;
    ref.on('value', handleSnap, () => {});
    if (proOrderFastPollTimer) clearInterval(proOrderFastPollTimer);
    const pollStartedAt = Date.now();
    proOrderFastPollTimer = setInterval(() => {
      if (!proOrderRef || !proActiveOrder || proActiveOrder.status === 'paid' || Date.now() - pollStartedAt > 15 * 60_000) {
        clearInterval(proOrderFastPollTimer);
        proOrderFastPollTimer = null;
        return;
      }
      if (document.hidden || !navigator.onLine) return;
      refreshActiveProOrderNow();
    }, 5000);
  }

  function refreshActiveProOrderNow() {
    if (proOrderRef && proActiveOrder && proActiveOrder.status !== 'paid') {
      proOrderRef.once('value').then((snap) => {
        if (typeof proOrderListener === 'function') proOrderListener(snap);
      }).catch(() => {});
    }
    if (proSubRef && !isKanoProActive()) {
      proSubRef.once('value').then((snap) => {
        if (typeof proSubListener === 'function') proSubListener(snap);
      }).catch(() => {});
    }
  }

  function ensureActiveProOrder() {
    const plan = getSelectedProPlan();
    const user = getProSignedInUser();
    const uid = user?.uid || '';
    const tag = plan.id === 'semester' ? 'HK' : plan.id === 'yearly' ? 'NH' : 'TD';
    const now = Date.now();

    if (
      proActiveOrder &&
      proActiveOrder.planId === plan.id &&
      proActiveOrder.uid === uid &&
      Number(proActiveOrder.amount) === Number(plan.amount) &&
      proActiveOrder.status !== 'paid' &&
      (!proActiveOrder.expiresAt || now < Number(proActiveOrder.expiresAt))
    ) {
      if (uid && !proOrderRef) {
        const dbNow = getProDbSafe();
        if (dbNow) attachProOrderRealtime(dbNow, proActiveOrder, user, plan);
      }
      return proActiveOrder;
    }

    detachProOrderListener();
    const saved = uid ? loadSavedPendingProOrder(uid, plan.id, plan.amount) : null;
    if (saved) {
      proActiveOrder = {
        orderCode: saved.orderCode,
        uid,
        planId: plan.id,
        amount: plan.amount,
        status: 'pending',
        paidAmount: 0,
        createdAt: Number(saved.createdAt) || now,
        expiresAt: Number(saved.expiresAt) || now + QR_ORDER_TTL_MS,
      };
    } else {
      const orderCode = `KANOPRO${tag}${generateShortOrderToken(6)}`;
      proActiveOrder = {
        orderCode,
        uid,
        planId: plan.id,
        amount: plan.amount,
        status: 'pending',
        paidAmount: 0,
        createdAt: now,
        expiresAt: now + QR_ORDER_TTL_MS,
      };
      if (uid) savePendingProOrder(proActiveOrder);
    }

    if (uid) {
      const db = getProDbSafe();
      if (db) {
        attachProOrderRealtime(db, proActiveOrder, user, plan);
      } else if (typeof window.ensureKanoFirebaseReady === 'function') {
        window.ensureKanoFirebaseReady()
          .then((res) => {
            if (res && res.db && proActiveOrder && proActiveOrder.orderCode === orderCode) {
              attachProOrderRealtime(res.db, proActiveOrder, user, plan);
            }
          })
          .catch(() => {});
      }
    }

    return proActiveOrder;
  }

  const PRO_PLAN_RANK = { semester: 1, yearly: 2, lifetime: 3 };

  function getCurrentProPlanRank() {
    if (typeof window.isCurrentUserAdmin === 'function' && window.isCurrentUserAdmin()) return 3;
    if (!isKanoProActive()) return 0;
    const pid = String(proSubscriptionState.planId || '').toLowerCase();
    if (pid === 'semester') return 1;
    if (pid === 'yearly') return 2;
    return 3;
  }

  function getUpgradeableProPlans() {
    const rank = getCurrentProPlanRank();
    return PRO_PLANS.filter((p) => (PRO_PLAN_RANK[p.id] || 0) > rank);
  }

  function getSelectedProPlan() {
    const available = getUpgradeableProPlans();
    const pool = available.length > 0 ? available : PRO_PLANS;
    const found = pool.find((p) => p.id === proModalSelectedPlanId);
    if (found) return found;
    const fallback = pool[pool.length - 1];
    proModalSelectedPlanId = fallback.id;
    return fallback;
  }

  function renderProPlanOffer(plan) {
    const referenceAmount = Math.round(plan.amount * 100 / (100 - plan.newcomerDiscount));
    return `
      <div class="flex flex-wrap items-center gap-x-1.5 gap-y-1 mt-1 text-[11px] font-semibold tabular-nums">
        <span class="text-slate-500"><span class="sr-only">Giá tham chiếu </span><s>${referenceAmount.toLocaleString('vi-VN')}đ</s></span>
        <span class="pro-plan-mini-badge rounded px-1.5 py-0.5 font-extrabold"><span class="sr-only">Giảm </span>−${plan.newcomerDiscount}%</span>
      </div>`;
  }

  function renderProUpgradeModalContent() {
    const body = document.getElementById('proUpgradeModalBody');
    if (!body) return;

    const isPro = isKanoProActive();
    const user = getProSignedInUser();
    const upgradePlans = getUpgradeableProPlans();
    const canUpgradeHigher = upgradePlans.length > 0;
    const selectedPlan = getSelectedProPlan();
    const contextBanner = getProContextBannerHtml();

    if (proModalStep === 'payment') {
      const bank = typeof window.getKanoSupportBankSettings === 'function'
        ? window.getKanoSupportBankSettings()
        : { bank: '', account: '', recipient: '' };
      const bankReady = Boolean(bank && bank.bank && bank.account && bank.recipient);
      const activeOrder = ensureActiveProOrder();
      const memo = activeOrder.orderCode;
      const isPaidNow = activeOrder.status === 'paid';
      const isUnderpaid = activeOrder.status === 'underpaid';
      const qrDataUrl =
        bankReady && typeof window.renderKanoVietQrDataUrl === 'function'
          ? window.renderKanoVietQrDataUrl(selectedPlan.amount, memo)
          : '';

      const planSwitchHtml = (canUpgradeHigher ? upgradePlans : PRO_PLANS).map((p) => {
        const active = p.id === selectedPlan.id;
        return `
          <button type="button" onclick="selectProPlanOption('${p.id}')"
            aria-pressed="${active}"
            class="flex-1 p-2.5 rounded-xl border text-left transition ${
              active
                ? 'bg-amber-50 border-amber-400 text-slate-900 shadow-xs'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }">
            <div class="flex flex-wrap items-center justify-between gap-1">
              <span class="text-xs font-extrabold">${p.name}</span>
              <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">${p.durationLabel}</span>
            </div>
            <div class="text-sm font-extrabold text-amber-700 mt-1 tabular-nums">${p.amount.toLocaleString('vi-VN')}đ</div>
            ${renderProPlanOffer(p)}
          </button>`;
      }).join('');

      body.innerHTML = `
        <div class="space-y-4">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <button type="button" onclick="setProModalStep('compare')"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition">
              <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
              <span>Quay lại so sánh gói</span>
            </button>
            <span class="text-xs font-bold text-slate-500">Chuyển khoản nhanh qua VietQR</span>
          </div>

          ${
            !user
              ? `<div class="p-3 rounded-xl bg-blue-50 border border-blue-200/80 flex items-center justify-between gap-3 text-xs text-slate-700">
                   <span>Đăng nhập Google trước để hệ thống gắn gói <strong>Kano Pro</strong> trực tiếp vào tài khoản của bạn.</span>
                   <button type="button" onclick="closeProUpgradeModal(); window.openAccountSyncModal && window.openAccountSyncModal();"
                     class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0 transition">
                     Đăng nhập
                   </button>
                 </div>`
              : `<div class="p-2.5 px-3 rounded-xl bg-emerald-50/80 border border-emerald-200/80 text-xs text-emerald-900 flex items-center gap-2">
                   <i data-lucide="user-check" class="w-4 h-4 text-emerald-600 shrink-0"></i>
                   <span>Tài khoản nhận gói: <strong>${escapeHtml(user.email || user.displayName || user.uid)}</strong></span>
                 </div>`
          }

          <div class="space-y-1.5">
            <p class="text-xs font-bold text-slate-700">Ưu đãi người mới</p>
            <div class="pro-plan-switch-grid">${planSwitchHtml}</div>
          </div>

          <div class="pro-payment-grid p-3.5 sm:p-4 rounded-2xl border border-slate-200 bg-slate-50/70">
            <div class="pro-payment-qr-col">
              ${
                qrDataUrl
                  ? `<img src="${qrDataUrl}" alt="Mã VietQR nâng cấp Kano Pro" style="width:196px;max-width:100%;height:auto;" class="rounded-xl border border-slate-200 bg-white shadow-xs" />
                     <button type="button" onclick="downloadProPaymentQr(this)"
                       class="pro-copy-btn inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold transition">
                       <i data-lucide="download" class="w-3.5 h-3.5"></i>
                       <span>Lưu ảnh QR</span>
                     </button>`
                  : `<div style="width:196px;height:210px;" class="rounded-xl border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center p-4 text-center text-xs text-slate-500 gap-2">
                       <i data-lucide="qr-code" class="w-8 h-8 text-slate-400"></i>
                       <span>Chưa cấu hình tài khoản ngân hàng nhận chuyển khoản.</span>
                     </div>`
              }
            </div>
            <div class="pro-payment-info-col text-xs">
              <div class="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-slate-500">Ngân hàng</span>
                  <div class="flex items-center gap-1.5">
                    <strong class="text-slate-900">${escapeHtml(bank.bank || 'Chưa cấu hình')}</strong>
                    ${
                      bank.bank
                        ? `<button type="button" onclick="copyProPaymentText('${escapeHtml(bank.bank)}', 'Đã sao chép tên ngân hàng!', this)"
                            class="pro-copy-btn px-2 py-0.5 rounded-md border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold transition">Sao chép</button>`
                        : ''
                    }
                  </div>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="text-slate-500">Số tài khoản</span>
                  <div class="flex items-center gap-1.5">
                    <strong class="text-slate-900 tabular-nums">${escapeHtml(bank.account || '—')}</strong>
                    ${
                      bank.account
                        ? `<button type="button" onclick="copyProPaymentText('${escapeHtml(bank.account)}', 'Đã sao chép số tài khoản!', this)"
                            class="pro-copy-btn px-2 py-0.5 rounded-md border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold transition">Sao chép</button>`
                        : ''
                    }
                  </div>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="text-slate-500">Chủ tài khoản</span>
                  <div class="flex items-center gap-1.5">
                    <strong class="text-slate-900">${escapeHtml(bank.recipient || '—')}</strong>
                    ${
                      bank.recipient
                        ? `<button type="button" onclick="copyProPaymentText('${escapeHtml(bank.recipient)}', 'Đã sao chép tên chủ tài khoản!', this)"
                            class="pro-copy-btn px-2 py-0.5 rounded-md border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold transition">Sao chép</button>`
                        : ''
                    }
                  </div>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="text-slate-500">Số tiền</span>
                  <strong class="text-amber-700 text-sm tabular-nums">${selectedPlan.amount.toLocaleString('vi-VN')}đ</strong>
                </div>
                <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span class="text-slate-500 shrink-0">Nội dung CK</span>
                  <div class="flex items-center gap-1.5 min-w-0">
                    <code class="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-extrabold truncate">${escapeHtml(memo)}</code>
                    <button type="button" onclick="copyProPaymentText('${escapeHtml(memo)}', 'Đã sao chép nội dung chuyển khoản!', this)"
                      class="pro-copy-btn px-2 py-0.5 rounded-md border border-amber-200 bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-bold shrink-0 transition">Sao chép</button>
                  </div>
                </div>
              </div>

              ${
                isPaidNow
                  ? `<div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold leading-relaxed flex items-start gap-2.5">
                       <i data-lucide="check-circle-2" class="w-5 h-5 text-emerald-600 shrink-0 mt-0.5"></i>
                       <div>
                         <div>Thanh toán thành công! Kano Pro đã được tự động kích hoạt 🎉</div>
                         <div class="text-[11px] font-medium text-emerald-800/90 mt-0.5">Bạn đã có thể dùng Tự ghi TKB &amp; Thi và 2 giao diện Kiếm hiệp, Hoài cổ 90s ngay bây giờ.</div>
                       </div>
                     </div>`
                  : isUnderpaid
                  ? `<div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 leading-relaxed flex items-start gap-2">
                       <i data-lucide="alert-circle" class="w-4 h-4 text-rose-600 shrink-0 mt-0.5"></i>
                       <span>Đã nhận <strong>${activeOrder.paidAmount.toLocaleString('vi-VN')}đ</strong> (chưa đủ <strong>${selectedPlan.amount.toLocaleString('vi-VN')}đ</strong>). Vui lòng chuyển bổ sung đúng nội dung <code>${escapeHtml(memo)}</code>.</span>
                     </div>`
                  : `<div class="p-3 rounded-xl bg-indigo-50/80 border border-indigo-200/80 text-indigo-950 flex items-center gap-2.5">
                       <span class="relative flex h-2.5 w-2.5 shrink-0">
                         <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                         <span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                       </span>
                       <div class="leading-snug">
                         <div class="font-extrabold text-xs">Đang tự động kiểm tra giao dịch...</div>
                         <div class="text-[11px] text-slate-600 font-medium mt-0.5">Quét QR chuyển khoản đúng nội dung — hệ thống tự mở khóa Pro trong 3–10 giây, không cần bấm xác nhận. Mã QR được lưu và có hiệu lực trong <strong>48 giờ</strong>.</div>
                       </div>
                     </div>`
              }
            </div>
          </div>
        </div>
      `;
      if (typeof lucide !== 'undefined') lucide.createIcons();
      return;
    }

    // STEP 1: 2-COLUMN COMPARISON (Bản Thường | Divider | Kano Pro)
    const planPillsHtml = (canUpgradeHigher ? upgradePlans : []).map((p) => {
      const active = p.id === selectedPlan.id;
      return `
        <button type="button" onclick="selectProPlanOption('${p.id}')"
          aria-pressed="${active}"
          class="flex-1 p-2.5 rounded-xl border text-left transition ${
            active
              ? 'bg-amber-50 border-amber-400 shadow-xs'
              : 'bg-white border-slate-200 hover:bg-slate-50'
          }">
          <div class="flex flex-wrap items-center justify-between gap-1">
            <span class="text-[11px] font-extrabold text-slate-900">${p.name}</span>
            <span class="pro-plan-mini-badge text-[9px] font-extrabold px-1.5 py-0.5 rounded">${p.badge}</span>
          </div>
          <div class="text-base font-extrabold text-amber-700 mt-0.5 tabular-nums">${p.amount.toLocaleString('vi-VN')}đ</div>
          ${renderProPlanOffer(p)}
          <div class="text-[10px] text-slate-500">${p.durationLabel}</div>
        </button>`;
    }).join('');

    body.innerHTML = `
      ${contextBanner}
      <div class="rounded-2xl border border-slate-200/90 overflow-hidden bg-white shadow-xs">
        <div class="grid grid-cols-1 md:grid-cols-2">
          <!-- LEFT COLUMN: BẢN THƯỜNG (FREE) -->
          <div class="pro-plan-left-col p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div class="space-y-3.5">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <span class="pro-badge-free inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold tracking-wide">BẢN THƯỜNG</span>
                  <h4 class="text-base font-extrabold text-slate-900 mt-1.5">Miễn phí trọn đời</h4>
                </div>
                <div class="text-right">
                  <div class="text-xl font-extrabold text-slate-800 tabular-nums">0đ</div>
                  <div class="text-[10px] text-slate-400 font-semibold">Không giới hạn</div>
                </div>
              </div>

              <ul class="space-y-2 text-xs text-slate-700">
                <li class="flex items-start gap-2">
                  <i data-lucide="check" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                  <span>Đầy đủ lõi: TKB, Lịch thi, Bảng điểm &amp; GPA, Kanban, Tài chính, Sức khỏe, Nhật ký 24h &amp; đồng bộ Cloud 2 chiều</span>
                </li>
                <li class="flex items-start gap-2">
                  <i data-lucide="check" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                  <span>Bot Telegram nhắc lịch TKB 20h &amp; nhắc trước giờ thi 1 tiếng</span>
                </li>
                <li class="flex items-start gap-2">
                  <i data-lucide="check" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                  <span>Trợ lý AI &amp; Chatbot web: <strong>5 lượt/tuần</strong> · Flashcard tối đa 5 thẻ/lần</span>
                </li>
                <li class="flex items-start gap-2">
                  <i data-lucide="check" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                  <span>Dùng thử <strong>2 lần</strong> Tạo kế hoạch cả ngày 24h bằng AI · Các theme cơ bản &amp; 4 mùa</span>
                </li>
                <li class="flex items-start gap-2 text-slate-400">
                  <i data-lucide="x" class="w-4 h-4 text-slate-300 shrink-0 mt-0.5"></i>
                  <span class="line-through">Tự động ghi TKB &amp; Lịch thi vào Nhật ký 24h</span>
                </li>
                <li class="flex items-start gap-2 text-slate-400">
                  <i data-lucide="x" class="w-4 h-4 text-slate-300 shrink-0 mt-0.5"></i>
                  <span class="line-through">2 giao diện độc quyền: Kiếm hiệp &amp; Hoài cổ 90s</span>
                </li>
              </ul>
            </div>

            <div class="pt-2">
              <div class="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-white text-center text-xs font-bold text-slate-500">
                ${isPro ? 'Gói cơ bản' : 'Gói bạn đang sử dụng'}
              </div>
            </div>
          </div>

          <!-- RIGHT COLUMN: KANO PRO (PAID) -->
          <div class="pro-plan-right-col p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div class="space-y-3.5">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <span class="pro-badge-pro inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold tracking-wide">
                    <i data-lucide="crown" class="w-3 h-3"></i>
                    <span>KANO PRO</span>
                  </span>
                  <h4 class="text-base font-extrabold text-slate-900 mt-1.5">Tự động hóa &amp; Độc quyền</h4>
                </div>
                <div class="text-right">
                  <div class="text-xl font-extrabold text-amber-700 tabular-nums">${selectedPlan.amount.toLocaleString('vi-VN')}đ</div>
                  <div class="text-[10px] text-amber-700/80 font-semibold">${selectedPlan.durationLabel}</div>
                </div>
              </div>

              <ul class="space-y-2 text-xs text-slate-800">
                <li class="flex items-start gap-2">
                  <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                  <span><strong>Toàn bộ tính năng</strong> của Bản Thường</span>
                </li>
                <li class="flex items-start gap-2 p-2 rounded-xl bg-amber-50/90 border border-amber-200/80">
                  <i data-lucide="sparkles" class="w-4 h-4 text-amber-600 shrink-0 mt-0.5"></i>
                  <span><strong>Sức mạnh AI mở rộng:</strong> <strong>30 lượt AI/tuần</strong> (reset mỗi Thứ 2), ưu tiên model mạnh, tạo tới <strong>12 Flashcard/lần</strong>, <strong>Lưu hàng loạt 1 chạm</strong> &amp; <strong>Tạo kế hoạch 24h bằng AI</strong> thoải mái.</span>
                </li>
                <li class="flex items-start gap-2 p-2 rounded-xl bg-amber-50/90 border border-amber-200/80">
                  <i data-lucide="zap" class="w-4 h-4 text-amber-600 shrink-0 mt-0.5"></i>
                  <span><strong>Tự động ghi TKB &amp; Lịch thi vào Nhật ký 24h:</strong> Tự đếm giờ thực tế khi tới ca học/giờ thi không cần bấm tay.</span>
                </li>
                <li class="flex items-start gap-2">
                  <i data-lucide="crown" class="w-4 h-4 text-indigo-600 shrink-0 mt-0.5"></i>
                  <span><strong>Cá nhân hóa độc quyền:</strong> Giao diện <strong>Kiếm hiệp (Wuxia)</strong>, <strong>Hoài cổ 90s (Retro)</strong> &amp; <strong>Viền Avatar Pro</strong>.</span>
                </li>
              </ul>

              ${
                isPro && canUpgradeHigher
                  ? `<div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-[11px] text-emerald-900 font-semibold flex items-center justify-between gap-2">
                       <span>✓ Đang dùng: <strong>Gói ${proSubscriptionState.planId === 'yearly' ? 'Năm học' : 'Học kỳ'}</strong>${
                         proSubscriptionState.expiresAt
                           ? ` (HSD: ${new Date(proSubscriptionState.expiresAt).toLocaleDateString('vi-VN')})`
                           : ''
                       }</span>
                       <span class="text-[10px] text-emerald-700 shrink-0">Nâng gói mới sẽ thay gói cũ</span>
                     </div>`
                  : ''
              }

              ${
                canUpgradeHigher
                  ? `<div class="space-y-1.5 pt-1">
                       <p class="text-xs font-bold text-slate-700">Ưu đãi người mới</p>
                       <div class="pro-plan-switch-grid" style="--pro-plan-count:${upgradePlans.length};">${planPillsHtml}</div>
                     </div>`
                  : ''
              }
            </div>

            <div class="pt-1">
              ${
                !canUpgradeHigher
                  ? `<div class="w-full py-2.5 px-3 rounded-xl bg-emerald-600 text-white text-center text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs">
                       <i data-lucide="check-circle-2" class="w-4 h-4"></i>
                       <span>Tài khoản đã kích hoạt Kano Pro (Trọn đời)</span>
                     </div>`
                  : `<button type="button" onclick="setProModalStep('payment')"
                       class="w-full min-h-[42px] px-4 py-2.5 rounded-xl text-white text-xs sm:text-sm font-extrabold shadow-sm hover:brightness-105 active:scale-[0.98] transition flex items-center justify-center gap-2"
                       style="background:linear-gradient(135deg,#f59e0b 0%,#d97706 100%);">
                       <i data-lucide="qr-code" class="w-4 h-4"></i>
                       <span>${isPro ? `Nâng cấp lên gói ${selectedPlan.name} (${selectedPlan.amount.toLocaleString('vi-VN')}đ)` : 'Nâng cấp qua Chuyển khoản QR'}</span>
                     </button>`
              }
              ${
                isPro && !(typeof window.isCurrentUserAdmin === 'function' && window.isCurrentUserAdmin())
                  ? `<button type="button" onclick="confirmCancelKanoPro()"
                       class="mt-2 w-full py-2 px-3 rounded-xl border border-rose-200/80 bg-rose-50/70 hover:bg-rose-100 text-rose-700 text-[11px] font-bold transition">
                       Hủy gói Kano Pro (quay về Bản Thường)
                     </button>`
                  : ''
              }
            </div>
          </div>
        </div>
      </div>

      ${
        !isPro
          ? `<div class="mt-3.5 flex items-center justify-between gap-2 flex-wrap text-[11px] text-slate-400">
               <button type="button" onclick="snoozeProNudge(14)" class="hover:text-slate-600 underline underline-offset-2 transition">
                 Không nhắc lại trong 14 ngày
               </button>
               <button type="button" onclick="closeProUpgradeModal()" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold transition">
                 Để sau
               </button>
             </div>`
          : ''
      }
    `;

    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function openProUpgradeModal(opts = {}) {
    proModalContextReason = String(opts?.reason || '');
    proModalStep = opts?.step === 'payment' ? 'payment' : 'compare';
    const modal = ensureProModalElement();
    renderProUpgradeModalContent();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }

  function closeProUpgradeModal() {
    detachProOrderListener();
    const modal = document.getElementById('proUpgradeModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  function setProModalStep(step) {
    proModalStep = step === 'payment' ? 'payment' : 'compare';
    if (proModalStep !== 'payment') detachProOrderListener();
    renderProUpgradeModalContent();
  }

  function selectProPlanOption(planId) {
    if (!PRO_PLANS.some((p) => p.id === planId)) return;
    proModalSelectedPlanId = planId;
    renderProUpgradeModalContent();
  }

  function copyProPaymentText(text, successMsg, btnEl = null) {
    if (!text) return;
    const onCopied = () => {
      if (btnEl) {
        if (btnEl._copyResetTimer) clearTimeout(btnEl._copyResetTimer);
        if (!btnEl.dataset.origLabel) btnEl.dataset.origLabel = btnEl.textContent;
        btnEl.textContent = '✓ Đã sao chép';
        btnEl.classList.add('is-copied');
        btnEl._copyResetTimer = setTimeout(() => {
          btnEl.textContent = btnEl.dataset.origLabel || 'Sao chép';
          btnEl.classList.remove('is-copied');
        }, 1600);
      }
      if (typeof showToast === 'function') showToast(successMsg || 'Đã sao chép!');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onCopied).catch(() => {});
    }
  }

  function downloadProPaymentQr(btnEl = null) {
    const img = document.querySelector('#proUpgradeModalBody img[alt*="VietQR"]');
    const src = img?.getAttribute('src') || '';
    if (!src) return;
    const a = document.createElement('a');
    a.href = src;
    a.download = `KanoPro-${proActiveOrder?.orderCode || 'VietQR'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (btnEl) {
      if (btnEl._copyResetTimer) clearTimeout(btnEl._copyResetTimer);
      if (!btnEl.dataset.origHtml) btnEl.dataset.origHtml = btnEl.innerHTML;
      btnEl.innerHTML = '<span>✓ Đã lưu QR</span>';
      btnEl.classList.add('is-copied');
      btnEl._copyResetTimer = setTimeout(() => {
        btnEl.innerHTML = btnEl.dataset.origHtml;
        btnEl.classList.remove('is-copied');
      }, 1600);
    }
    if (typeof showToast === 'function') showToast('Đã tải ảnh mã VietQR về máy!');
  }

  async function cancelKanoProSubscription() {
    const user = getProSignedInUser();
    if (!user || !user.uid) return;
    try {
      const idToken = typeof user.getIdToken === 'function' ? await user.getIdToken() : '';
      const resp = await fetch('https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/cancel-pro', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ uid: user.uid }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok) {
        throw new Error(data?.error || 'Không thể hủy gói Kano Pro lúc này.');
      }
      proSubscriptionState = {
        uid: user.uid,
        tier: 'free',
        planId: '',
        active: false,
        expiresAt: 0,
        loaded: true,
      };
      try { localStorage.removeItem(PRO_CACHE_KEY); } catch (_) {}
      if (typeof activeThemePack !== 'undefined' && isKanoProTheme(activeThemePack) && typeof applyThemePack === 'function') {
        applyThemePack('default', true);
      }
      if (typeof window.renderFirebaseCloudPanel === 'function') window.renderFirebaseCloudPanel();
      if (typeof renderDailyLogView === 'function') renderDailyLogView();
      if (typeof renderStudyFlashcardsSection === 'function') renderStudyFlashcardsSection();
      renderProUpgradeModalContent();
      if (typeof showToast === 'function') showToast('Đã hủy gói Kano Pro — tài khoản đã chuyển về Bản Thường.');
    } catch (err) {
      if (typeof showToast === 'function') showToast(String(err?.message || err || 'Lỗi khi hủy gói Pro.'));
    }
  }

  function confirmCancelKanoPro() {
    closeProUpgradeModal();
    const title = 'Hủy gói Kano Pro?';
    const desc = 'Gói Kano Pro hiện tại sẽ bị xóa ngay lập tức và tài khoản sẽ quay về Bản Thường (5 lượt AI/tuần, tắt Tự ghi TKB & Thi, tắt theme Pro). Bạn có chắc chắn muốn hủy?';
    if (typeof openConfirmModal === 'function') {
      openConfirmModal(title, desc, () => cancelKanoProSubscription());
    } else if (window.confirm(`${title}\n${desc}`)) {
      cancelKanoProSubscription();
    }
  }

  window.isKanoProActive = isKanoProActive;
  window.isKanoProAuthResolved = () => proAuthCheckedOnce && (proSubscriptionState.loaded || !getProSignedInUser());
  window.confirmCancelKanoPro = confirmCancelKanoPro;
  window.downloadProPaymentQr = downloadProPaymentQr;
  window.isKanoProTheme = isKanoProTheme;
  window.openProUpgradeModal = openProUpgradeModal;
  window.closeProUpgradeModal = closeProUpgradeModal;
  window.setProModalStep = setProModalStep;
  window.selectProPlanOption = selectProPlanOption;
  window.copyProPaymentText = copyProPaymentText;
  window.snoozeProNudge = snoozeProNudge;
  window.onKanoAuthChangedForPro = onKanoAuthChangedForPro;
  window.syncProUiAcrossApp = syncProUiAcrossApp;

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeProUpgradeModal();
  });

  // Instant re-check when returning from mobile banking app
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshActiveProOrderNow();
  });
  window.addEventListener('focus', refreshActiveProOrderNow);

  if (document.readyState === 'complete') {
    setTimeout(() => {
      onKanoAuthChangedForPro();
      scheduleGentleProNudge();
    }, 800);
  } else {
    window.addEventListener('load', () => {
      setTimeout(() => {
        onKanoAuthChangedForPro();
        scheduleGentleProNudge();
      }, 800);
    });
  }
})();
