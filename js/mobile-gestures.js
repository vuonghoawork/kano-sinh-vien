// ============================================================================
// KANO SINH VIÊN — MOBILE TOUCH SWIPE GESTURES (SWIPE RIGHT = DONE, LEFT = DELETE)
// Zero-conflict horizontal swipe detection for task cards on touch devices
// ============================================================================

(function initMobileTaskSwipeGestures() {
  if (typeof window === 'undefined' || window.__KANO_SWIPE_BOUND__) return;
  window.__KANO_SWIPE_BOUND__ = true;

  let activeCard = null;
  let activeTaskId = '';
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
    'touchstart',
    (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      if (e.target.closest('input, textarea, select, button, a, .kanban-drag-handle')) return;
      const card = e.target.closest('.task-card');
      if (!card) return;
      const taskId = extractTaskIdFromCard(card);
      if (!taskId) return;

      activeCard = card;
      activeTaskId = taskId;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      swiping = false;
      currentDx = 0;
    },
    { passive: true }
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (!activeCard || !e.touches || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;

      if (!swiping) {
        if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx)) {
          // User is scrolling vertically — cancel swipe tracking cleanly
          activeCard = null;
          return;
        }
        if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.45) {
          swiping = true;
          activeCard.style.transition = 'none';
        }
      }

      if (!swiping) return;
      currentDx = Math.max(-115, Math.min(115, dx));
      activeCard.style.transform = `translateX(${currentDx}px)`;
      if (currentDx > 24) {
        activeCard.style.boxShadow = 'inset 4px 0 0 #10b981';
      } else if (currentDx < -24) {
        activeCard.style.boxShadow = 'inset -4px 0 0 #e11d48';
      } else {
        activeCard.style.boxShadow = '';
      }
    },
    { passive: true }
  );

  function finishSwipe() {
    if (!activeCard) return;
    const card = activeCard;
    const taskId = activeTaskId;
    const dx = currentDx;
    const wasSwiping = swiping;
    activeCard = null;
    activeTaskId = '';
    swiping = false;
    currentDx = 0;

    if (!wasSwiping) return;

    card.style.transition = 'transform 0.2s ease, box-shadow 0.2s ease';
    card.style.transform = '';
    card.style.boxShadow = '';
    setTimeout(() => {
      if (card) card.style.transition = '';
    }, 220);

    if (dx >= 70 && typeof toggleTaskComplete === 'function') {
      if (typeof triggerHaptic === 'function') triggerHaptic(14);
      toggleTaskComplete(taskId);
    } else if (dx <= -78 && typeof deleteTask === 'function') {
      if (typeof triggerHaptic === 'function') triggerHaptic(16);
      deleteTask(taskId); // Automatically shows 5-second Undo bar!
    }
  }

  document.addEventListener('touchend', finishSwipe, { passive: true });
  document.addEventListener('touchcancel', finishSwipe, { passive: true });
})();

// ============================================================================
// MOBILE NESTED-SCROLL GUARD FOR KANBAN GROUPS
// - Normal swipe over a long group list => the PAGE keeps scrolling smoothly
// - Touch & hold (~280ms) inside the list => "arms" the list, then dragging
//   scrolls the group itself (with momentum) until the finger is lifted
// ============================================================================
(function initKanbanNestedScrollGuard() {
  if (typeof window === 'undefined' || window.__KANO_NESTED_SCROLL_GUARD__) return;
  window.__KANO_NESTED_SCROLL_GUARD__ = true;

  const LIST_SELECTOR = '#kanbanBoard .kanban-list-scroll';
  const HOLD_MS = 280;
  const MOVE_TOLERANCE = 8;
  const mq = window.matchMedia ? window.matchMedia('(max-width: 1023.98px)') : null;
  const isTouchCapable = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;

  function syncGuardClass() {
    const enable = isTouchCapable && (mq ? mq.matches : window.innerWidth < 1024);
    document.documentElement.classList.toggle('touch-scroll-guard', enable);
  }
  syncGuardClass();
  if (mq && typeof mq.addEventListener === 'function') mq.addEventListener('change', syncGuardClass);
  else window.addEventListener('resize', syncGuardClass);

  let list = null;
  let holdTimer = null;
  let armed = false;
  let startX = 0;
  let startY = 0;
  let armY = 0;
  let armScrollTop = 0;
  let lastY = 0;
  let lastT = 0;
  let velocity = 0; // px per ms
  let momentumRaf = null;

  function isGuardActive() {
    return document.documentElement.classList.contains('touch-scroll-guard');
  }

  function stopMomentum() {
    if (momentumRaf) cancelAnimationFrame(momentumRaf);
    momentumRaf = null;
  }

  function disarm() {
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = null;
    if (list) list.classList.remove('scroll-armed');
    armed = false;
  }

  function startMomentum(el, v) {
    stopMomentum();
    let vel = v * 16; // px per frame
    const step = () => {
      if (Math.abs(vel) < 0.4) {
        momentumRaf = null;
        return;
      }
      const before = el.scrollTop;
      el.scrollTop -= vel;
      if (el.scrollTop === before) {
        momentumRaf = null;
        return;
      }
      vel *= 0.93;
      momentumRaf = requestAnimationFrame(step);
    };
    momentumRaf = requestAnimationFrame(step);
  }

  document.addEventListener(
    'touchstart',
    (e) => {
      if (!isGuardActive() || !e.touches || e.touches.length !== 1) return;
      const target = e.target.closest ? e.target.closest(LIST_SELECTOR) : null;
      stopMomentum();
      disarm();
      list = target;
      if (!list || list.scrollHeight <= list.clientHeight + 2) {
        list = null;
        return;
      }
      if (e.target.closest('input, textarea, select, .kanban-drag-handle')) {
        list = null;
        return;
      }
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      holdTimer = setTimeout(() => {
        if (!list) return;
        armed = true;
        armY = lastY || startY;
        armScrollTop = list.scrollTop;
        lastT = performance.now();
        velocity = 0;
        list.classList.add('scroll-armed');
        if (typeof triggerHaptic === 'function') triggerHaptic(8);
      }, HOLD_MS);
      lastY = startY;
    },
    { passive: true }
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (!list || !e.touches || e.touches.length !== 1) return;
      const x = e.touches[0].clientX;
      const y = e.touches[0].clientY;

      if (!armed) {
        // Finger moved before the hold completed => regular page scroll, give up on the list
        if (Math.abs(y - startY) > MOVE_TOLERANCE || Math.abs(x - startX) > MOVE_TOLERANCE) {
          disarm();
          list = null;
        } else {
          lastY = y;
        }
        return;
      }

      // Armed: scroll the inner group list manually and block page scroll
      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      const dt = Math.max(1, now - lastT);
      velocity = (y - lastY) / dt;
      lastY = y;
      lastT = now;
      list.scrollTop = armScrollTop - (y - armY);
    },
    { passive: false }
  );

  function finish() {
    if (list && armed && Math.abs(velocity) > 0.05) {
      startMomentum(list, velocity);
    }
    disarm();
    list = null;
  }

  document.addEventListener('touchend', finish, { passive: true });
  document.addEventListener('touchcancel', finish, { passive: true });

  // Prevent the long-press context menu / text callout while arming a list
  document.addEventListener('contextmenu', (e) => {
    if (isGuardActive() && e.target.closest && e.target.closest(`${LIST_SELECTOR}.scroll-armed`)) {
      e.preventDefault();
    }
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
