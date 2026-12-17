// ============================================================================
// KANO SINH VIÊN — INTERACTIVE LIVE ANNOUNCEMENT MARQUEE TICKER
// - Continuous right-to-left scrolling banner (infinite loop)
// - Aggregates: Global announcements, Kano Pro activations, Donations,
//   and (Admin-only) incoming/outgoing bank transfers
// - Interactive drag / swipe / wheel to inspect; after 3s idle, smoothly
//   returns to the paused position and resumes scrolling!
// ============================================================================
(function () {
  const SCROLL_SPEED_PX_PER_SEC = 46;
  const DISMISSED_STORAGE_KEY = 'kano_sv_ticker_dismissed_v1';

  let publicEvents = [];
  let bankEvents = [];
  let globalAnnItem = null;
  let lastRenderedItems = [];
  let dismissedIds = loadDismissedIds();
  let tickerConfig = {
    enabled: true,
    speedPx: SCROLL_SPEED_PX_PER_SEC,
    showProEvents: true,
    showDonateEvents: true,
    showAnnouncement: true,
    showPersonalEvents: true,
    showBankEvents: true,
    pinnedMessage: '',
  };
  let cfgRef = null;
  let cfgListener = null;

  function loadDismissedIds() {
    try {
      const raw = localStorage.getItem(DISMISSED_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed.slice(-120) : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveDismissedIds() {
    try {
      localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(Array.from(dismissedIds).slice(-120)));
    } catch (_) {}
  }

  function dismissTickerItem(itemId, ev) {
    if (ev) {
      ev.stopPropagation();
      ev.preventDefault();
    }
    if (!itemId) return;
    dismissedIds.add(String(itemId));
    saveDismissedIds();
    renderTickerItems();
    if (typeof triggerHaptic === 'function') triggerHaptic(8);
  }

  function openTickerItemTarget(itemId, ev) {
    if (ev) ev.stopPropagation();
    const item = lastRenderedItems.find((x) => x.id === itemId);
    if (!item) return;
    const viewport = document.getElementById('kanoTickerViewport');
    startInteractionPause(viewport);

    if (item.targetAction === 'pro' && typeof window.openProUpgradeModal === 'function') {
      window.openProUpgradeModal();
    } else if (item.targetAction === 'donate' && typeof window.openSupportDialog === 'function') {
      window.openSupportDialog();
    } else if (item.targetTab && typeof switchTab === 'function') {
      switchTab(item.targetTab);
    } else if (item.type === 'announcement' && typeof showToast === 'function') {
      showToast(`${item.icon || '📢'} ${item.text}`);
    }
  }

  let pubRef = null;
  let pubListener = null;
  let annRef = null;
  let annListener = null;
  let bankRef = null;
  let bankListener = null;

  let rafId = null;
  let lastFrameTs = 0;
  let isUserInteracting = false;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartScroll = 0;
  let dragMovedPx = 0;
  let wasPausedAtDown = false;
  let savedAutoScrollLeft = null;
  let idleResumeTimer = null;
  let isReturningToSaved = false;
  let floatScrollPos = 0;

  function escapeSafe(str) {
    if (typeof escapeHtml === 'function') return escapeHtml(str);
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatShortTime(ts) {
    if (!ts) return '';
    try {
      const d = new Date(Number(ts));
      if (Number.isNaN(d.getTime())) return '';
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${hh}:${mm}`;
    } catch (_) {
      return '';
    }
  }

  function isTodayTimestamp(ts) {
    const n = Number(ts);
    if (!n || Number.isNaN(n)) return false;
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) return false;
    const now = new Date();
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  }

  function fmtVndShort(n) {
    return `${Math.round(Number(n) || 0).toLocaleString('vi-VN')}đ`;
  }

  function getFirebaseDbSafe() {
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

  const TICKER_COLLAPSED_KEY = 'kano_sv_ticker_collapsed_v2';
  let isTickerCollapsed = true;
  try {
    const saved = localStorage.getItem(TICKER_COLLAPSED_KEY);
    isTickerCollapsed = saved === null ? true : saved === '1';
  } catch (_) {}

  function syncTickerCollapsedUi() {
    const bar = document.getElementById('kanoActivityTickerBar');
    const restoreWrap = document.getElementById('kanoTickerRestoreWrap');
    const restoreCount = document.getElementById('kanoTickerRestoreCount');
    const hasItems = Array.isArray(lastRenderedItems) && lastRenderedItems.length > 0;
    if (restoreCount) restoreCount.textContent = String(lastRenderedItems.length || 0);
    if (!hasItems) {
      if (bar) bar.classList.add('hidden');
      if (restoreWrap) restoreWrap.classList.add('hidden');
      return;
    }
    if (bar) {
      bar.classList.remove('hidden');
      bar.classList.toggle('is-collapsed', isTickerCollapsed);
    }
    if (restoreWrap) {
      restoreWrap.classList.toggle('hidden', !isTickerCollapsed);
    }
  }

  function setTickerCollapsed(collapsed) {
    isTickerCollapsed = Boolean(collapsed);
    try {
      localStorage.setItem(TICKER_COLLAPSED_KEY, isTickerCollapsed ? '1' : '0');
    } catch (_) {}
    syncTickerCollapsedUi();
    if (!isTickerCollapsed) {
      lastFrameTs = 0;
      ensureAnimationRunning();
    }
  }

  function ensureTickerDom() {
    let bar = document.getElementById('kanoActivityTickerBar');
    if (bar) return bar;
    const header = document.getElementById('slimAdaptiveHeader');
    if (!header || !header.parentElement) return null;

    bar = document.createElement('div');
    bar.id = 'kanoActivityTickerBar';
    bar.className = 'kano-ticker-bar hidden';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Thanh thông báo hoạt động trực tiếp');
    bar.innerHTML = `
      <div class="kano-ticker-inner max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <button type="button" id="kanoTickerBadgeBtn" class="kano-ticker-badge"
          title="Kéo để xem thông báo · Bấm ▶ Chạy tiếp để quay về vị trí cũ và chạy tiếp">
          <span class="kano-ticker-live-dot" aria-hidden="true"></span>
          <span id="kanoTickerBadgeText">Thông báo</span>
        </button>
        <div id="kanoTickerViewport" class="kano-ticker-viewport" tabindex="0"
          title="Kéo trái/phải để xem · Bấm vào thông báo để mở mục tương ứng">
          <div id="kanoTickerTrack" class="kano-ticker-track"></div>
        </div>
        <button type="button" id="kanoTickerCollapseBtn" class="kano-ticker-collapse-btn"
          aria-label="Thu gọn thanh thông báo" title="Thu gọn thanh thông báo">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>
        </button>
      </div>
    `;
    header.appendChild(bar);

    let restoreWrap = document.getElementById('kanoTickerRestoreWrap');
    if (!restoreWrap) {
      restoreWrap = document.createElement('div');
      restoreWrap.id = 'kanoTickerRestoreWrap';
      restoreWrap.className = 'kano-ticker-restore-wrap hidden';
      restoreWrap.innerHTML = `
        <button type="button" id="kanoTickerRestoreBtn" class="kano-ticker-restore-btn"
          aria-label="Mở thanh thông báo" title="Mở thanh thông báo">
          <span class="kano-ticker-live-dot" aria-hidden="true"></span>
          <span>Thông báo</span>
          <span id="kanoTickerRestoreCount" class="kano-ticker-restore-count">0</span>
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
      `;
      header.insertAdjacentElement('afterend', restoreWrap);
      const restoreBtn = restoreWrap.querySelector('#kanoTickerRestoreBtn');
      if (restoreBtn) restoreBtn.addEventListener('click', () => setTickerCollapsed(false));
    }

    const badgeBtn = bar.querySelector('#kanoTickerBadgeBtn');
    const viewport = bar.querySelector('#kanoTickerViewport');
    const collapseBtn = bar.querySelector('#kanoTickerCollapseBtn');
    if (badgeBtn && viewport) {
      badgeBtn.addEventListener('click', () => {
        if (isUserInteracting) resumeToSavedPositionNow(viewport);
      });
    }
    if (collapseBtn) {
      collapseBtn.addEventListener('click', () => setTickerCollapsed(true));
    }
    bindTickerInteractions(viewport);
    return bar;
  }

  function syncTickerBadgeState() {
    const txt = document.getElementById('kanoTickerBadgeText');
    const btn = document.getElementById('kanoTickerBadgeBtn');
    if (!txt || !btn) return;
    if (isUserInteracting && !isReturningToSaved) {
      txt.textContent = '▶ Chạy tiếp';
      btn.classList.add('is-paused');
    } else {
      txt.textContent = 'Thông báo';
      btn.classList.remove('is-paused');
    }
  }

  function resumeToSavedPositionNow(viewport) {
    if (!viewport) return;
    if (idleResumeTimer) {
      clearTimeout(idleResumeTimer);
      idleResumeTimer = null;
    }
    const target = typeof savedAutoScrollLeft === 'number' ? savedAutoScrollLeft : viewport.scrollLeft;
    const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    const safeTarget = Math.max(0, Math.min(maxScroll, target));

    if (Math.abs(viewport.scrollLeft - safeTarget) > 6) {
      isReturningToSaved = true;
      syncTickerBadgeState();
      try {
        viewport.scrollTo({ left: safeTarget, behavior: 'smooth' });
      } catch (_) {
        viewport.scrollLeft = safeTarget;
      }
      setTimeout(() => {
        floatScrollPos = viewport.scrollLeft;
        savedAutoScrollLeft = null;
        isReturningToSaved = false;
        isUserInteracting = false;
        lastFrameTs = 0;
        syncTickerBadgeState();
      }, 480);
    } else {
      floatScrollPos = viewport.scrollLeft;
      savedAutoScrollLeft = null;
      isReturningToSaved = false;
      isUserInteracting = false;
      lastFrameTs = 0;
      syncTickerBadgeState();
    }
  }

  function startInteractionPause(viewport) {
    if (!viewport) return;
    if (!isUserInteracting) {
      savedAutoScrollLeft = viewport.scrollLeft;
    }
    isUserInteracting = true;
    isReturningToSaved = false;
    if (idleResumeTimer) {
      clearTimeout(idleResumeTimer);
      idleResumeTimer = null;
    }
    syncTickerBadgeState();
  }

  function bindTickerInteractions(viewport) {
    if (!viewport || viewport.dataset.tickerBound === '1') return;
    viewport.dataset.tickerBound = '1';

    viewport.addEventListener('pointerdown', (e) => {
      if (e.target && e.target.closest && e.target.closest('.kano-ticker-del-btn')) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      wasPausedAtDown = isUserInteracting && !isReturningToSaved;
      isDragging = true;
      dragStartX = e.clientX;
      dragStartScroll = viewport.scrollLeft;
      dragMovedPx = 0;
      viewport.classList.add('is-dragging');
      try { viewport.setPointerCapture(e.pointerId); } catch (_) {}
      startInteractionPause(viewport);
    });

    viewport.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartX;
      dragMovedPx = Math.max(dragMovedPx, Math.abs(dx));
      let next = dragStartScroll - dx;
      const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
      next = Math.max(0, Math.min(maxScroll, next));
      viewport.scrollLeft = next;
      floatScrollPos = next;
    });

    const endDrag = (e) => {
      if (!isDragging) return;
      isDragging = false;
      viewport.classList.remove('is-dragging');
      if (e && e.pointerId !== undefined) {
        try { viewport.releasePointerCapture(e.pointerId); } catch (_) {}
      }
      // If user clicked (didn't drag) on a notification item -> open its corresponding section while keeping ticker paused!
      if (dragMovedPx < 6 && e && e.target) {
        const elAtPoint = document.elementFromPoint(e.clientX, e.clientY);
        const itemEl = elAtPoint && elAtPoint.closest ? elAtPoint.closest('.kano-ticker-item[data-ticker-id]') : null;
        const delEl = elAtPoint && elAtPoint.closest ? elAtPoint.closest('.kano-ticker-del-btn') : null;
        if (!delEl && itemEl) {
          openTickerItemTarget(itemEl.getAttribute('data-ticker-id'));
        }
      }
    };

    viewport.addEventListener('pointerup', endDrag);
    viewport.addEventListener('pointercancel', endDrag);

    viewport.addEventListener(
      'wheel',
      (e) => {
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (!delta) return;
        e.preventDefault();
        startInteractionPause(viewport);
        let next = viewport.scrollLeft + delta;
        const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
        next = Math.max(0, Math.min(maxScroll, next));
        viewport.scrollLeft = next;
        floatScrollPos = next;
      },
      { passive: false }
    );
  }

  function stepMarquee(ts) {
    const bar = document.getElementById('kanoActivityTickerBar');
    const viewport = document.getElementById('kanoTickerViewport');
    if (!bar || bar.classList.contains('hidden') || bar.classList.contains('is-collapsed') || !viewport) {
      rafId = null;
      return;
    }

    if (!isUserInteracting && !isDragging && !isReturningToSaved) {
      if (lastFrameTs > 0) {
        const dt = Math.min(0.08, (ts - lastFrameTs) / 1000);
        const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
        if (maxScroll > 10) {
          const activeSpeed = Math.max(16, Math.min(140, Number(tickerConfig.speedPx) || SCROLL_SPEED_PX_PER_SEC));
          floatScrollPos += activeSpeed * dt;
          if (floatScrollPos >= maxScroll) {
            floatScrollPos = 0;
            viewport.scrollLeft = 0;
          } else {
            viewport.scrollLeft = floatScrollPos;
          }
        }
      }
      lastFrameTs = ts;
    } else {
      lastFrameTs = ts;
    }

    rafId = requestAnimationFrame(stepMarquee);
  }

  function ensureAnimationRunning() {
    if (!rafId) {
      lastFrameTs = 0;
      rafId = requestAnimationFrame(stepMarquee);
    }
  }

  function buildCombinedTickerItems() {
    if (tickerConfig.enabled === false) return [];
    const combined = [];

    const pinned = String(tickerConfig.pinnedMessage || '').trim();
    if (pinned) {
      combined.push({
        id: `pinned_${pinned.slice(0, 24)}`,
        type: 'announcement',
        icon: '📌',
        text: pinned,
        ts: 0,
      });
    }

    if (globalAnnItem && tickerConfig.showAnnouncement !== false) {
      combined.push(globalAnnItem);
    }

    const isSuperAdmin = typeof window.isCurrentUserSuperAdmin === 'function' && window.isCurrentUserSuperAdmin();
    const todayStr = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : new Date().toISOString().slice(0, 10);
    const mergedFeed = [];

    publicEvents.forEach((ev) => {
      if (!isTodayTimestamp(ev.createdAt)) return;
      const t = ev.type || 'info';
      if (t === 'pro' && tickerConfig.showProEvents === false) return;
      if (t === 'donate' && tickerConfig.showDonateEvents === false) return;
      mergedFeed.push({
        id: ev.id,
        type: t,
        icon: ev.icon || '✨',
        text: ev.text,
        targetAction: t === 'pro' ? 'pro' : t === 'donate' ? 'donate' : '',
        ts: Number(ev.createdAt) || 0,
      });
    });

    if (isSuperAdmin && tickerConfig.showBankEvents !== false) {
      bankEvents.forEach((tx) => {
        if (!isTodayTimestamp(tx.createdAt)) return;
        const isIn = tx.type === 'income';
        mergedFeed.push({
          id: tx.id,
          type: isIn ? 'bank_in' : 'bank_out',
          icon: isIn ? '🏦' : '💸',
          text: `${isIn ? '+' : '-'}${fmtVndShort(tx.amount)} · ${tx.title || (isIn ? 'Tiền vào' : 'Tiền ra')}`,
          sensitive: true,
          targetTab: 'finance',
          ts: Number(tx.createdAt) || 0,
        });
      });
    }

    // Also include user's own latest Finance transactions (today only) & personal alerts if enabled
    if (tickerConfig.showPersonalEvents !== false) {
      if (typeof financeState !== 'undefined' && financeState && Array.isArray(financeState.transactions)) {
        const seenBankIds = new Set(bankEvents.map((b) => b.id));
        financeState.transactions.slice(0, 10).forEach((tx) => {
          if (!tx || seenBankIds.has(tx.id) || !(Number(tx.amount) > 0)) return;
          if (String(tx.date || '').slice(0, 10) !== todayStr) return;
          const isIn = tx.type === 'income';
          mergedFeed.push({
            id: `loc_${tx.id}`,
            type: isIn ? 'bank_in' : 'bank_out',
            icon: isIn ? '💰' : '🧾',
            text: `${isIn ? '+' : '-'}${fmtVndShort(tx.amount)} · ${tx.title || (isIn ? 'Khoản thu' : 'Khoản chi')}`,
            sensitive: true,
            targetTab: 'finance',
            ts: tx.createdAt ? Number(tx.createdAt) : 0,
          });
        });
      }

      // Upcoming exam & due study / overdue task alerts
      if (typeof examEntries !== 'undefined' && Array.isArray(examEntries)) {
        examEntries
          .filter((e) => e && e.date && e.date >= todayStr)
          .sort((a, b) => String(a.date).localeCompare(String(b.date)))
          .slice(0, 2)
          .forEach((e) => {
            mergedFeed.push({
              id: `ex_${e.id || e.date}`,
              type: 'announcement',
              icon: '📝',
              text: `Lịch thi sắp tới: ${e.subject || e.name || 'Môn học'} (${e.date}${e.startTime ? ` · ${e.startTime}` : ''})`,
              targetTab: 'exams',
              ts: 0,
            });
          });
      }

      if (typeof studyLogs !== 'undefined' && Array.isArray(studyLogs)) {
        const dueCount = studyLogs.filter((s) => s && !s.mastered && s.nextReviewDate && s.nextReviewDate <= todayStr).length;
        if (dueCount > 0) {
          mergedFeed.push({
            id: 'study_due',
            type: 'pro',
            icon: '🧠',
            text: `Bạn có ${dueCount} chủ đề Tự học đến hạn ôn tập hôm nay`,
            targetTab: 'study',
            ts: 0,
          });
        }
      }

      if (typeof tasks !== 'undefined' && Array.isArray(tasks)) {
        const overdueCount = tasks.filter((t) => t && !t.completed && t.deadline && t.deadline < todayStr).length;
        if (overdueCount > 0) {
          mergedFeed.push({
            id: 'tasks_overdue',
            type: 'bank_out',
            icon: '⏰',
            text: `Có ${overdueCount} công việc Kanban đang trễ hạn — nhớ ưu tiên xử lý nhé!`,
            targetTab: 'dashboard',
            ts: 0,
          });
        }

        // Sync Smart Dashboard Alerts (overloaded budget, wasted hours, perfectionism trap) into ticker
        const byCat = { must: 0, perf: 0, excite: 0, indiff: 0, rev: 0 };
        let totalHrs = 0;
        tasks.forEach((t) => {
          if (!t) return;
          const h = Number(t.hours) || 0;
          if (byCat[t.category] !== undefined) byCat[t.category] += h;
          totalHrs += h;
        });
        const roundedTotal = Math.round(totalHrs * 10) / 10;
        const budget = typeof weeklyBudget !== 'undefined' && Number(weeklyBudget) > 0 ? Number(weeklyBudget) : 35;
        if (totalHrs > budget) {
          mergedFeed.push({
            id: 'budget_overload',
            type: 'bank_out',
            icon: '🔥',
            text: `Bạn đang xếp ${roundedTotal}h/tuần, vượt hạn mức ${budget}h — nên cắt bớt việc không thiết yếu`,
            targetTab: 'dashboard',
            ts: 0,
          });
        }
        const wastedHrs = Math.round((byCat.indiff + byCat.rev) * 10) / 10;
        if (wastedHrs > 0 && totalHrs > 0) {
          const wastedPct = Math.round(((byCat.indiff + byCat.rev) / totalHrs) * 100);
          mergedFeed.push({
            id: 'wasted_hours',
            type: 'pro',
            icon: '✂️',
            text: `Đang tốn ${wastedHrs}h (${wastedPct}%) cho Bận rộn ảo / Phản tác dụng — hãy cắt bỏ để tập trung`,
            targetTab: 'dashboard',
            ts: 0,
          });
        }
        const mustPct = totalHrs > 0 ? Math.round((byCat.must / totalHrs) * 100) : 0;
        if (totalHrs > 0 && mustPct > 55) {
          mergedFeed.push({
            id: 'must_overload',
            type: 'pro',
            icon: '⚠️',
            text: `Nhóm Sống còn chiếm ${mustPct}% (khuyến nghị ~40%) — tránh bẫy cầu toàn`,
            targetTab: 'dashboard',
            ts: 0,
          });
        }
      }
    }

    mergedFeed.sort((a, b) => b.ts - a.ts);
    combined.push(...mergedFeed.slice(0, 18));

    const filtered = combined.filter((it) => it && !dismissedIds.has(String(it.id)));
    return filtered;
  }

  function renderTickerItems() {
    const bar = ensureTickerDom();
    if (!bar) return;
    const track = document.getElementById('kanoTickerTrack');
    const viewport = document.getElementById('kanoTickerViewport');
    if (!track || !viewport) return;

    const items = buildCombinedTickerItems();
    lastRenderedItems = items;
    if (items.length === 0) {
      syncTickerCollapsedUi();
      return;
    }

    const groupHtml = items
      .map((item) => {
        const toneCls =
          item.type === 'pro'
            ? 'is-pro'
            : item.type === 'donate'
            ? 'is-donate'
            : item.type === 'bank_in'
            ? 'is-bank-in'
            : item.type === 'bank_out'
            ? 'is-bank-out'
            : item.type === 'announcement'
            ? 'is-announcement'
            : '';
        const timeStr = formatShortTime(item.ts);
        const safeId = escapeSafe(String(item.id || ''));
        return `
          <span class="kano-ticker-item ${toneCls}" data-ticker-id="${safeId}" title="Bấm để mở mục tương ứng">
            <span class="kano-ticker-item-icon" aria-hidden="true">${escapeSafe(item.icon || '🔔')}</span>
            <span class="kano-ticker-item-text ${item.sensitive ? 'privacy-sensitive' : ''}">${escapeSafe(item.text)}</span>
            ${timeStr ? `<span class="kano-ticker-item-time">${escapeSafe(timeStr)}</span>` : ''}
            <button type="button" class="kano-ticker-del-btn" aria-label="Ẩn thông báo này" title="Ẩn thông báo này"
              onclick="dismissKanoTickerItem('${safeId}', event)">×</button>
          </span>
        `;
      })
      .join('<span class="kano-ticker-sep" aria-hidden="true">•</span>');

    // Single non-duplicated track with subtle leading gap + clear trailing gap; jumps immediately back to start
    track.innerHTML = `<div class="kano-ticker-group"><span class="kano-ticker-start-gap" aria-hidden="true"></span>${groupHtml}<span class="kano-ticker-end-gap" aria-hidden="true"></span></div>`;
    syncTickerCollapsedUi();

    if (!isTickerCollapsed) {
      if (!isUserInteracting && !isDragging) {
        const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
        if (floatScrollPos > maxScroll) floatScrollPos = 0;
        viewport.scrollLeft = floatScrollPos;
      }
      ensureAnimationRunning();
    }
  }

  function detachBankFeed() {
    if (bankRef && bankListener) {
      try { bankRef.off('value', bankListener); } catch (_) {}
    }
    bankRef = null;
    bankListener = null;
    bankEvents = [];
  }

  function attachTickerListeners() {
    const db = getFirebaseDbSafe();
    if (!db) return;

    // 0. Admin-controlled Ticker Configuration (Realtime)
    if (!cfgRef) {
      cfgRef = db.ref('announcements/ticker_config');
      cfgListener = (snap) => {
        const val = snap && typeof snap.val === 'function' ? snap.val() : null;
        if (val && typeof val === 'object') {
          tickerConfig = {
            enabled: val.enabled !== false,
            speedPx: Number(val.speedPx) || SCROLL_SPEED_PX_PER_SEC,
            showProEvents: val.showProEvents !== false,
            showDonateEvents: val.showDonateEvents !== false,
            showAnnouncement: val.showAnnouncement !== false,
            showPersonalEvents: val.showPersonalEvents !== false,
            showBankEvents: val.showBankEvents !== false,
            pinnedMessage: String(val.pinnedMessage || ''),
          };
        }
        renderTickerItems();
      };
      cfgRef.on('value', cfgListener, () => {});
    }

    // 1. Public activity feed (Pro upgrades & Donations)
    if (!pubRef) {
      pubRef = db.ref('public_activity_feed').limitToLast(12);
      pubListener = (snap) => {
        const val = snap && typeof snap.val === 'function' ? snap.val() : null;
        if (val && typeof val === 'object') {
          publicEvents = Object.values(val)
            .filter((x) => x && x.text)
            .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
        } else {
          publicEvents = [];
        }
        renderTickerItems();
      };
      pubRef.on('value', pubListener, () => {});
    }

    // 2. Global Admin Announcement
    if (!annRef) {
      annRef = db.ref('announcements/current');
      annListener = (snap) => {
        const val = snap && typeof snap.val === 'function' ? snap.val() : null;
        if (val && val.active && val.message) {
          globalAnnItem = {
            id: 'global_ann',
            type: 'announcement',
            icon: '📢',
            text: `${val.title ? `${val.title}: ` : ''}${val.message}`,
            ts: Number(val.updatedAt) || 0,
          };
        } else {
          globalAnnItem = null;
        }
        renderTickerItems();
      };
      annRef.on('value', annListener, () => {});
    }

    // 3. Private Admin-only bank transfers feed
    const isSuperAdmin = typeof window.isCurrentUserSuperAdmin === 'function' && window.isCurrentUserSuperAdmin();
    if (isSuperAdmin && !bankRef) {
      bankRef = db.ref('bank_finance_feed').limitToLast(10);
      bankListener = (snap) => {
        const val = snap && typeof snap.val === 'function' ? snap.val() : null;
        if (val && typeof val === 'object') {
          bankEvents = Object.values(val)
            .filter((x) => x && Number(x.amount) > 0)
            .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
        } else {
          bankEvents = [];
        }
        renderTickerItems();
      };
      bankRef.on('value', bankListener, () => {});
    } else if (!isSuperAdmin && bankRef) {
      detachBankFeed();
      renderTickerItems();
    }
  }

  function refreshKanoActivityTicker() {
    ensureTickerDom();
    const db = getFirebaseDbSafe();
    if (db) {
      attachTickerListeners();
      renderTickerItems();
    } else if (typeof window.ensureKanoFirebaseReady === 'function') {
      window.ensureKanoFirebaseReady()
        .then(() => {
          attachTickerListeners();
          renderTickerItems();
        })
        .catch(() => {});
    }
  }

  window.refreshKanoActivityTicker = refreshKanoActivityTicker;
  window.renderKanoActivityTickerNow = renderTickerItems;
  window.getKanoActivityTickerConfig = () => ({ ...tickerConfig });
  window.dismissKanoTickerItem = dismissTickerItem;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', refreshKanoActivityTicker);
  } else {
    refreshKanoActivityTicker();
  }
})();
