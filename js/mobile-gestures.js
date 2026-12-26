// ============================================================================
// KANO SINH VIÊN — MOBILE TOUCH SWIPE GESTURES (SWIPE RIGHT = DONE, LEFT = DELETE)
// Zero-conflict horizontal swipe detection for task cards on touch devices
// ============================================================================

(function initMobileTaskSwipeGestures() {
  if (typeof window === 'undefined' || window.__KANO_SWIPE_BOUND__) return;
  window.__KANO_SWIPE_BOUND__ = true;

  let activeCard = null;
  let activeShell = null;
  let activeTaskId = '';
  let activePointerId = null;
  let startX = 0;
  let startY = 0;
  let swiping = false;
  let currentDx = 0;

  function extractTaskIdFromCard(card) {
    if (!card) return '';
    if (card.dataset && card.dataset.taskId) return card.dataset.taskId;
    const cb = card.querySelector('input[type="checkbox"][onchange*="toggleTaskComplete"]');
    if (cb) {
      const m = String(cb.getAttribute('onchange') || '').match(/toggleTaskComplete\(['"]([^'"]+)['"]\)/);
      if (m) return m[1];
    }
    return '';
  }

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (activePointerId !== null) return;
      // Allow normal text selection on task title & content; only swipe from empty card area
      if (e.target.closest('input, textarea, select, button, a, .kanban-drag-handle, label.task-check-wrap, [data-scroll-name], .task-content-text, .name-marquee-track')) return;
      const card = e.target.closest('.task-card');
      if (!card) return;
      const taskId = extractTaskIdFromCard(card);
      if (!taskId) return;

      activeCard = card;
      activeShell = card.closest('.task-swipe-shell');
      activeTaskId = taskId;
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      swiping = false;
      currentDx = 0;
    },
    { passive: true }
  );

  document.addEventListener(
    'pointermove',
    (e) => {
      if (!activeCard || e.pointerId !== activePointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (!swiping) {
        if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx)) {
          finishSwipe(false);
          return;
        }
        if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.45) {
          swiping = true;
        }
      }

      if (!swiping) return;
      currentDx = Math.max(-120, Math.min(120, dx));
      activeCard.style.transform = `translateX(${currentDx}px)`;
      const cue = currentDx > 24 ? 'complete' : currentDx < -24 ? 'delete' : 'pending';
      if (activeCard.dataset.taskSwipe !== cue) activeCard.dataset.taskSwipe = cue;
      if (activeShell) {
        if (cue === 'complete' || cue === 'delete') activeShell.dataset.swipeDir = cue;
        else delete activeShell.dataset.swipeDir;
      }
    },
    { passive: true }
  );

  function finishSwipe(commit) {
    if (!activeCard) return;
    const card = activeCard;
    const shell = activeShell;
    const taskId = activeTaskId;
    const dx = currentDx;
    const wasSwiping = swiping;
    activeCard = null;
    activeShell = null;
    activeTaskId = '';
    activePointerId = null;
    swiping = false;
    currentDx = 0;

    if (!wasSwiping) return;

    card.style.transition = 'transform 0.2s ease';
    delete card.dataset.taskSwipe;
    if (shell) delete shell.dataset.swipeDir;
    card.style.transform = '';
    setTimeout(() => {
      if (card) card.style.transition = '';
    }, 220);

    if (!commit) return;

    if (dx >= 70 && typeof toggleTaskComplete === 'function') {
      if (typeof triggerHaptic === 'function') triggerHaptic(14);
      toggleTaskComplete(taskId);
    } else if (dx <= -78 && typeof deleteTask === 'function') {
      if (typeof triggerHaptic === 'function') triggerHaptic(16);
      deleteTask(taskId);
    }
  }

  document.addEventListener('pointerup', (e) => {
    if (e.pointerId === activePointerId) finishSwipe(true);
  }, { passive: true });
  document.addEventListener('pointercancel', (e) => {
    if (e.pointerId === activePointerId) finishSwipe(false);
  }, { passive: true });
})();

(function initSmartScroll() {
  // Only intercept scroll inside groups explicitly opened via "Xem thêm" (.is-expanded)
  // Normal long sections and collapsed groups scroll the page naturally without locking.
  const GROUP_SELECTOR = '.kano-clamp-kanban.is-expanded, .kano-clamp-study.is-expanded';
  const INTENT_DISTANCE = 8;
  const SAMPLE_TIME = 80;
  const PARENT_LOCK_SPEED = 0.15; // CSS pixels per millisecond (catches gentle wheel & touch scrolling)
  const PARENT_REST_TIME = 320; // ms pause required before a child group can claim scroll
  const EDGE_RELEASE_DISTANCE = 40;
  const WHEEL_IDLE_TIME = 550;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let gesture = null;
  let momentumFrame = 0;
  let momentumChain = [];
  let wheelGesture = null;
  let scrollSamples = new WeakMap();

  function sampleScroll(element, time) {
    if (!element) return;
    const top = element.scrollTop;
    const previous = scrollSamples.get(element);
    if (previous && Math.abs(top - previous.top) < 1) return;
    const delta = previous ? Math.abs(top - previous.top) : 0;
    const elapsed = previous ? time - previous.time : Infinity;
    const moving = momentumChain.includes(element) ||
      delta >= 8 ||
      (elapsed <= PARENT_REST_TIME && (previous.moving || delta / Math.max(elapsed, 8) > PARENT_LOCK_SPEED));
    scrollSamples.set(element, { top, time, moving });
  }

  sampleScroll(document.scrollingElement, performance.now());
  document.addEventListener('scroll', (event) => {
    sampleScroll(event.target === document ? document.scrollingElement : event.target, event.timeStamp);
  }, { capture: true, passive: true });

  function parentIsMoving(parent, time) {
    const sample = scrollSamples.get(parent);
    return momentumChain.includes(parent) || Boolean(sample?.moving && time - sample.time <= PARENT_REST_TIME);
  }

  function canScroll(element) {
    return element.scrollHeight > element.clientHeight + 1;
  }

  function scrollChain(group) {
    const chain = [group];
    const page = document.scrollingElement;
    for (let parent = group.parentElement; parent; parent = parent.parentElement) {
      if (parent === page) {
        if (canScroll(page)) chain.push(page);
        break;
      }
      const style = getComputedStyle(parent);
      if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && canScroll(parent)) {
        chain.push(parent);
      }
      // A fixed overlay scrolls independently from the document behind it.
      if (style.position === 'fixed') break;
    }
    return chain;
  }

  function scrollByDistance(chain, distance) {
    for (const element of chain) {
      const before = element.scrollTop;
      element.scrollBy({ top: distance, behavior: 'instant' });
      distance -= element.scrollTop - before;
      if (Math.abs(distance) < 1) break;
    }
    return distance;
  }

  function beyondEdge(state, distance) {
    if (!distance) return 0;
    const direction = Math.sign(distance);
    if (direction !== state.edgeDirection) {
      state.edgeDirection = direction;
      state.edgeDistance = 0;
    }
    const remaining = Math.max(0, EDGE_RELEASE_DISTANCE - state.edgeDistance);
    state.edgeDistance += Math.abs(distance);
    return direction * Math.max(0, Math.abs(distance) - remaining);
  }

  function stopMomentum() {
    if (momentumFrame) cancelAnimationFrame(momentumFrame);
    momentumFrame = 0;
    momentumChain = [];
  }

  function startMomentum({ group, chain, velocity }) {
    if (reducedMotion.matches || Math.abs(velocity) < 0.12) return;
    let speed = Math.max(-3, Math.min(3, velocity));
    let lastTime = performance.now();
    let remainder = 0;

    function scheduleStep() {
      momentumChain = chain;
      momentumFrame = requestAnimationFrame(step);
    }

    function step(time) {
      momentumFrame = 0;
      momentumChain = [];
      if (!group.isConnected || !group.clientHeight) return;
      const elapsed = Math.max(0, Math.min(32, time - lastTime));
      lastTime = time;
      const decay = Math.exp(-elapsed / 170);
      const distance = remainder + speed * 170 * (1 - decay);
      const pixels = Math.trunc(distance);
      remainder = distance - pixels;
      if (pixels && Math.abs(pixels - scrollByDistance(chain, pixels)) < 1) return;
      speed *= decay;
      if (Math.abs(speed) >= 0.04) scheduleStep();
    }

    scheduleStep();
  }

  document.addEventListener('touchstart', (event) => {
    const stoppedMomentum = momentumFrame !== 0;
    gesture = null;
    if (event.touches.length !== 1) {
      stopMomentum();
      return;
    }
    const target = event.target;
    const group = target.closest?.(GROUP_SELECTOR);
    const chain = group ? scrollChain(group) : [];
    const parents = chain.slice(1);
    const parentLocked = parents.some((parent) => parentIsMoving(parent, event.timeStamp));
    stopMomentum();
    if (!parents.length || target.closest('textarea, select, input[type="range"], [contenteditable]:not([contenteditable="false"]), .kanban-drag-handle')) return;
    const scrollable = canScroll(group);
    if (!scrollable && getComputedStyle(group).overflowY === 'visible') return;

    const touch = event.touches[0];
    gesture = {
      group,
      parents,
      parentLocked,
      id: touch.identifier,
      x: touch.clientX,
      y: touch.clientY,
      lastY: touch.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
      scrolling: false,
      scrollable,
      edgeDirection: 0,
      edgeDistance: 0,
      escapedToParent: false,
      stoppedMomentum,
    };
  }, { capture: true, passive: true });

  document.addEventListener('touchmove', (event) => {
    if (!gesture) return;
    if (event.touches.length !== 1 || !event.cancelable) {
      gesture = null;
      return;
    }
    const touch = event.touches[0];
    if (touch.identifier !== gesture.id) return;
    const y = touch.clientY;
    const dx = Math.abs(touch.clientX - gesture.x);
    const dy = Math.abs(y - gesture.y);
    const now = event.timeStamp;

    if (!gesture.scrolling) {
      if (dx > dy && dx >= INTENT_DISTANCE) {
        gesture = null;
        return;
      }
      if (dx > dy || !dy) return;
      // Claim vertical movement early, before the browser latches onto the child.
      event.preventDefault();
      if (dy < INTENT_DISTANCE) return;
      gesture.scrolling = true;
    } else {
      event.preventDefault();
    }

    const distance = gesture.lastY - y;
    const elapsed = now - gesture.lastTime;
    if (elapsed > 0) {
      const speed = distance / Math.max(8, elapsed);
      gesture.velocity = elapsed >= SAMPLE_TIME ? speed : gesture.velocity * 0.25 + speed * 0.75;
    }
    if (gesture.parentLocked || !gesture.scrollable || gesture.escapedToParent) {
      scrollByDistance(gesture.parents, distance);
    } else {
      const leftover = scrollByDistance([gesture.group], distance);
      if (Math.abs(leftover) < 1) {
        gesture.edgeDistance = 0;
        gesture.edgeDirection = 0;
      } else {
        const release = beyondEdge(gesture, leftover);
        if (release) {
          gesture.escapedToParent = true;
          scrollByDistance(gesture.parents, release);
        }
      }
    }
    gesture.lastY = y;
    gesture.lastTime = now;
  }, { capture: true, passive: false });

  document.addEventListener('touchend', (event) => {
    if (!gesture) return;
    const ended = gesture;
    gesture = null;
    if (ended.scrolling || ended.stoppedMomentum) event.preventDefault();
    if (ended.scrolling && event.timeStamp - ended.lastTime < SAMPLE_TIME) {
      const handoff = ended.escapedToParent || (ended.edgeDistance > EDGE_RELEASE_DISTANCE && Math.sign(ended.velocity) === ended.edgeDirection);
      const chain = handoff || ended.parentLocked || !ended.scrollable ? ended.parents : [ended.group];
      startMomentum({ ...ended, chain });
    }
  }, { capture: true, passive: false });

  document.addEventListener('touchcancel', () => { gesture = null; }, { passive: true });

  document.addEventListener('wheel', (event) => {
    if (event.ctrlKey || event.defaultPrevented || !event.cancelable || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    const group = event.target.closest?.(GROUP_SELECTOR);
    const textarea = event.target.closest?.('textarea, [contenteditable]:not([contenteditable="false"])');
    if (!group || (textarea && canScroll(textarea))) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? group.clientHeight : 1;
    const distance = event.deltaY * unit;
    const parents = scrollChain(group).slice(1);
    if (!canScroll(group)) {
      wheelGesture = null;
      if (getComputedStyle(group).overflowY === 'visible' || !parents.length) return;
      event.preventDefault();
      scrollByDistance(parents, distance);
      return;
    }
    if (!parents.length) return;

    const isContinuingChildWheel =
      wheelGesture &&
      wheelGesture.group === group &&
      !wheelGesture.escapedToParent &&
      event.timeStamp - wheelGesture.time <= WHEEL_IDLE_TIME;

    // Prevent child scroll hijacking when the parent page is already moving under the cursor
    if (!isContinuingChildWheel && parents.some((parent) => parentIsMoving(parent, event.timeStamp))) {
      wheelGesture = {
        group,
        edgeDirection: Math.sign(distance),
        edgeDistance: 0,
        escapedToParent: true,
        time: event.timeStamp,
      };
      event.preventDefault();
      scrollByDistance(parents, distance);
      return;
    }

    if (wheelGesture?.group !== group || event.timeStamp - wheelGesture.time > WHEEL_IDLE_TIME) {
      wheelGesture = {
        group,
        edgeDirection: Math.sign(distance),
        edgeDistance: 0,
        escapedToParent: false,
        time: event.timeStamp,
      };
    }
    wheelGesture.time = event.timeStamp;

    if (wheelGesture.escapedToParent) {
      event.preventDefault();
      scrollByDistance(parents, distance);
      return;
    }

    // Scroll the expanded group synchronously so compositor lag & fractional DPI never swallow edge overscroll
    event.preventDefault();
    const leftover = scrollByDistance([group], distance);
    if (Math.abs(leftover) < 1) {
      wheelGesture.edgeDistance = 0;
      wheelGesture.edgeDirection = 0;
      return;
    }
    const release = beyondEdge(wheelGesture, leftover);
    if (release) {
      wheelGesture.escapedToParent = true;
      scrollByDistance(parents, release);
    }
  }, { passive: false });

  window.addEventListener('blur', () => {
    gesture = null;
    wheelGesture = null;
    scrollSamples = new WeakMap();
    sampleScroll(document.scrollingElement, performance.now());
    stopMomentum();
  });
})();

(function initKanbanTouchDrag() {
  const handleSelector = '#kanbanBoard .kanban-drag-handle';
  let gesture = null;

  function updatePreview(scroll) {
    const { x, y, ghost, offsetX, offsetY } = gesture;
    ghost.style.transform = `translate3d(${x - offsetX}px, ${y - offsetY}px, 0)`;
    const targetAtPointer = () => document.elementFromPoint(x, y)?.closest('#kanbanBoard .kanban-col');
    let col = targetAtPointer();
    let didScroll = scroll && autoScrollKanbanList(getKanbanColList(col), y);
    if (scroll && !didScroll) {
      const top = document.getElementById('slimAdaptiveHeader')?.getBoundingClientRect().bottom || 0;
      const bottom = document.querySelector('.mobile-bottom-nav')?.getBoundingClientRect().top || window.innerHeight;
      const distance = y >= top && y < top + 48 ? -12 : y <= bottom && y > bottom - 48 ? 12 : 0;
      if (distance) {
        const before = window.scrollY;
        window.scrollBy({ top: distance, behavior: 'instant' });
        didScroll = window.scrollY !== before;
      }
    }
    if (didScroll) col = targetAtPointer();
    if (gesture.col && gesture.col !== col) gesture.col.classList.remove('drag-over');
    gesture.col = col;
    if (col) previewKanbanDrop(col, y);
    return didScroll;
  }

  function schedulePreview() {
    if (gesture.frame != null) return;
    gesture.frame = requestAnimationFrame(() => {
      gesture.frame = null;
      if (updatePreview(true)) schedulePreview();
    });
  }

  function startDrag(event) {
    const { board, card, id, x, y } = gesture;
    if (!card.isConnected || kanbanDragState) {
      finish(null, false);
      return;
    }
    try {
      // The board stays mounted when the source card is hidden.
      board.setPointerCapture(id);
    } catch (error) {
      finish(null, false);
      return;
    }
    const rect = card.getBoundingClientRect();
    gesture.offsetX = x - rect.left;
    gesture.offsetY = y - rect.top;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    gesture.ghost = card.cloneNode(true);
    gesture.ghost.classList.add('kanban-touch-ghost');
    gesture.ghost.style.width = `${rect.width}px`;
    gesture.ghost.inert = true;
    gesture.ghost.setAttribute('aria-hidden', 'true');
    gesture.ghost.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
    document.body.appendChild(gesture.ghost);

    document.documentElement.classList.add('touch-kanban-dragging');
    const shift = card.getBoundingClientRect().top - rect.top;
    if (shift) window.scrollBy({ top: shift, behavior: 'instant' });
    beginKanbanDrag(card.dataset.taskId, card);
    if (typeof triggerHaptic === 'function') triggerHaptic(10);
    schedulePreview();
  }

  function finish(event, shouldDrop) {
    if (!gesture || (event?.pointerId != null && event.pointerId !== gesture.id)) return;
    if (gesture.frame != null) cancelAnimationFrame(gesture.frame);
    if (gesture.ghost && shouldDrop) {
      gesture.x = event.clientX;
      gesture.y = event.clientY;
      updatePreview(false);
    }
    const { col, ghost, handle, originalScroll, card } = gesture;
    gesture = null;
    handle.draggable = true;
    if (!ghost) return;
    ghost.remove();
    if (shouldDrop && col) {
      if (mobileKanbanFilter !== 'all') mobileKanbanFilter = col.dataset.category;
      commitKanbanDrop(col, col.dataset.category);
      if (mobileKanbanFilter !== 'all') {
        const moved = [...document.querySelectorAll('#kanbanBoard .task-card')]
          .find((element) => element.dataset.taskId === card.dataset.taskId);
        moved?.scrollIntoView({ block: 'nearest' });
      }
    } else {
      cleanupKanbanDrag();
      window.scrollTo({ top: originalScroll, behavior: 'instant' });
    }
  }

  document.addEventListener('pointerdown', (event) => {
    if (window.innerWidth >= 1024 || event.pointerType === 'mouse' || !event.isPrimary || gesture) return;
    const handle = event.target.closest(handleSelector);
    const card = handle?.closest('.task-card');
    if (!card) return;
    handle.draggable = false;
    const { clientX: x, clientY: y, pointerId: id } = event;
    gesture = { handle, card, board: handle.closest('#kanbanBoard'), id, x, y, originalScroll: window.scrollY };
  });

  document.addEventListener('pointermove', (event) => {
    if (!gesture || event.pointerId !== gesture.id) return;
    if (!gesture.ghost) {
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 8) startDrag(event);
    } else {
      gesture.x = event.clientX;
      gesture.y = event.clientY;
      schedulePreview();
    }
  });
  document.addEventListener('pointerup', (event) => finish(event, true));
  document.addEventListener('pointercancel', (event) => finish(event, false));
  document.addEventListener('lostpointercapture', (event) => {
    if (event.target === gesture?.board) finish(event, false);
  });
  document.addEventListener('contextmenu', (event) => {
    if (gesture && event.target.closest(handleSelector)) event.preventDefault();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') finish(null, false);
  });
  window.addEventListener('blur', () => finish(null, false));
})();

// ============================================================================
// KANO SINH VIÊN — MOBILE HARDWARE/GESTURE BACK BUTTON MANAGER (HISTORY API)
// Priority on Back press:
//   1. Close active popup / modal / drawer / chatbot / command palette
//   2. Return to main sub-tab inside Việc làm sinh viên
//   3. Return to previous app tab (or Dashboard)
//   4. Double-back within 2.2s to exit web app safely (prevents accidental exit)
// ============================================================================
(function initMobileBackButtonManager() {
  if (typeof window === 'undefined' || !window.history || typeof window.history.pushState !== 'function') return;
  if (window.__KANO_BACK_MANAGER_BOUND__) return;
  window.__KANO_BACK_MANAGER_BOUND__ = true;

  let guardArmed = false;
  let lastExitPromptAt = 0;
  const tabHistory = [];

  function armBackGuard(tag) {
    try {
      const curState = window.history.state;
      if (curState && curState.__kanoGuard && tag === 'base' && guardArmed) return;
      window.history.pushState({ __kanoGuard: true, tag: tag || 'overlay', ts: Date.now() }, '');
      guardArmed = true;
    } catch (_) {}
  }

  function getActiveTabId() {
    const activePanel = document.querySelector('.tab-panel:not(.hidden)');
    return activePanel ? String(activePanel.id || '').replace(/^tab-/, '') : 'dashboard';
  }

  function closeTopmostVisibleOverlay() {
    // 1. Student Jobs Detail Modal
    if (typeof window.isLiveJobDetailModalOpen === 'function' && window.isLiveJobDetailModalOpen()) {
      if (typeof window.closeLiveJobDetailModal === 'function') window.closeLiveJobDetailModal();
      return true;
    }
    // 2. Student Jobs Advanced Filter Modal
    if (typeof window.isAdvJobFilterModalOpen === 'function' && window.isAdvJobFilterModalOpen()) {
      if (typeof window.closeAdvJobFilterModal === 'function') window.closeAdvJobFilterModal();
      return true;
    }
    // 3. Mobile Sidebar Drawer
    const sidebar = document.getElementById('appSidebar');
    if (sidebar && !sidebar.classList.contains('-translate-x-full') && window.innerWidth < 1024) {
      if (typeof window.closeMobileSidebar === 'function') {
        window.closeMobileSidebar();
        return true;
      }
      if (typeof window.toggleMobileSidebar === 'function') {
        window.toggleMobileSidebar(false);
        return true;
      }
    }
    // 4. Command Palette
    const cmdModal = document.getElementById('commandPaletteModal');
    if (cmdModal && !cmdModal.classList.contains('hidden')) {
      if (typeof window.closeCommandPalette === 'function') window.closeCommandPalette();
      else cmdModal.classList.add('hidden');
      return true;
    }
    // 5. Kano AI Chat Panel
    const aiPanel = document.getElementById('kanoAiChatPanel');
    if (aiPanel && !aiPanel.classList.contains('hidden')) {
      if (typeof window.toggleKanoAiChat === 'function') window.toggleKanoAiChat(false);
      else aiPanel.classList.add('hidden');
      return true;
    }
    // 6. Native <dialog open>
    const openDialog = document.querySelector('dialog[open]');
    if (openDialog && typeof openDialog.close === 'function') {
      openDialog.close();
      return true;
    }
    // 7. Generic visible modal overlays across Tasks / Finance / Health / Study / AI Advisor / Pro
    const overlays = Array.from(document.querySelectorAll('.fixed.inset-0')).filter((el) => {
      if (!el || el.id === 'appSplash' || el.classList.contains('hidden')) return false;
      const st = window.getComputedStyle(el);
      return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
    });
    if (overlays.length > 0) {
      const top = overlays[overlays.length - 1];
      const closeBtn = top.querySelector('[aria-label*="Đóng"], [aria-label*="đóng"], [data-close-modal], button[onclick*="close"], button[onclick*="Close"]');
      if (closeBtn && typeof closeBtn.click === 'function') {
        closeBtn.click();
        return true;
      }
      top.classList.add('hidden');
      return true;
    }
    return false;
  }

  window.kanoPushBackState = (tag) => {
    armBackGuard(tag || 'overlay');
  };

  // Track tab switches so Back returns to previous tab cleanly
  const origSwitchTab = window.switchTab;
  if (typeof origSwitchTab === 'function') {
    window.switchTab = function patchedSwitchTab(tabId) {
      const prev = getActiveTabId();
      const res = origSwitchTab.apply(this, arguments);
      if (prev && tabId && prev !== tabId) {
        if (tabHistory[tabHistory.length - 1] !== prev) tabHistory.push(prev);
        if (tabHistory.length > 12) tabHistory.shift();
        armBackGuard(`tab:${tabId}`);
      }
      return res;
    };
  }

  // Arm initial base guard after load so first Back never immediately exits the PWA/site
  window.addEventListener('load', () => {
    setTimeout(() => armBackGuard('base'), 250);
  });

  window.addEventListener('popstate', () => {
    // 1. Close any open popup / modal / drawer first
    if (closeTopmostVisibleOverlay()) {
      armBackGuard('rearm_after_overlay');
      return;
    }

    // 2. If inside Student Jobs sub-tab (cv / scanner / ai / tiers / saved), return to main feed
    if (getActiveTabId() === 'jobs' && typeof window.getStudentJobsSubTab === 'function' && window.getStudentJobsSubTab() !== 'feed') {
      if (typeof window.setStudentJobsSubTab === 'function') window.setStudentJobsSubTab('feed');
      armBackGuard('rearm_jobs_feed');
      return;
    }

    // 3. Return to previous tab or dashboard instead of exiting immediately
    const curTab = getActiveTabId();
    if (curTab && curTab !== 'dashboard') {
      const prevTab = tabHistory.pop() || 'dashboard';
      if (typeof origSwitchTab === 'function') origSwitchTab(prevTab);
      else if (typeof window.switchTab === 'function') window.switchTab(prevTab);
      armBackGuard('rearm_tab');
      return;
    }

    // 4. Already at root Dashboard: require double-back within 2.2s to exit web app
    const now = Date.now();
    if (now - lastExitPromptAt > 2200) {
      lastExitPromptAt = now;
      armBackGuard('exit_confirm');
      if (typeof showToast === 'function') {
        showToast('Nhấn Back thêm lần nữa để thoát trang.');
      }
    }
  });
})();
