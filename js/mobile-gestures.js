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
      if (e.touches.length !== 1) {
        finishSwipe(false);
        return;
      }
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

      if (e.defaultPrevented && Math.abs(dy) >= 8) {
        finishSwipe(false);
        return;
      }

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

  function finishSwipe(commit) {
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

    if (!commit) return;

    if (dx >= 70 && typeof toggleTaskComplete === 'function') {
      if (typeof triggerHaptic === 'function') triggerHaptic(14);
      toggleTaskComplete(taskId);
    } else if (dx <= -78 && typeof deleteTask === 'function') {
      if (typeof triggerHaptic === 'function') triggerHaptic(16);
      deleteTask(taskId); // Automatically shows 5-second Undo bar!
    }
  }

  document.addEventListener('touchend', () => finishSwipe(true), { passive: true });
  document.addEventListener('touchcancel', () => finishSwipe(false), { passive: true });
})();

(function initSmartScroll() {
  const GROUP_SELECTOR = '[data-smart-scroll]';
  const INTENT_DISTANCE = 8;
  const FAST_SWIPE_SPEED = 0.5; // CSS pixels per millisecond
  const SAMPLE_TIME = 80;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let gesture = null;
  let momentumFrame = 0;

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
    const initialDistance = distance;
    for (const element of chain) {
      const before = element.scrollTop;
      element.scrollBy({ top: distance, behavior: 'instant' });
      distance -= element.scrollTop - before;
      if (Math.abs(distance) < 1) break;
    }
    return Math.abs(initialDistance - distance) >= 1;
  }

  function stopMomentum() {
    if (momentumFrame) cancelAnimationFrame(momentumFrame);
    momentumFrame = 0;
  }

  function startMomentum({ group, chain, velocity }) {
    if (reducedMotion.matches || Math.abs(velocity) < 0.12) return;
    let speed = Math.max(-3, Math.min(3, velocity));
    let lastTime = performance.now();
    let remainder = 0;

    function step(time) {
      momentumFrame = 0;
      if (!group.isConnected || !group.clientHeight) return;
      const elapsed = Math.max(0, Math.min(32, time - lastTime));
      lastTime = time;
      const decay = Math.exp(-elapsed / 170);
      const distance = remainder + speed * 170 * (1 - decay);
      const pixels = Math.trunc(distance);
      remainder = distance - pixels;
      if (pixels && !scrollByDistance(chain, pixels)) return;
      speed *= decay;
      if (Math.abs(speed) >= 0.04) momentumFrame = requestAnimationFrame(step);
    }

    momentumFrame = requestAnimationFrame(step);
  }

  document.addEventListener('touchstart', (event) => {
    const stoppedMomentum = momentumFrame !== 0;
    stopMomentum();
    gesture = null;
    if (event.touches.length !== 1) return;
    const target = event.target;
    const group = target.closest?.(GROUP_SELECTOR);
    if (!group || target.closest('textarea, select, input[type="range"], [contenteditable]:not([contenteditable="false"]), .kanban-drag-handle')) return;
    if (!canScroll(group)) return;
    const chain = scrollChain(group);
    if (chain.length === 1) return;

    const touch = event.touches[0];
    gesture = {
      group,
      chain,
      id: touch.identifier,
      x: touch.clientX,
      y: touch.clientY,
      time: event.timeStamp,
      lastY: touch.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
      scrolling: false,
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
      const speed = dy / Math.max(8, now - gesture.time);
      if (speed >= FAST_SWIPE_SPEED) gesture.chain.shift();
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
    scrollByDistance(gesture.chain, distance);
    gesture.lastY = y;
    gesture.lastTime = now;
  }, { capture: true, passive: false });

  document.addEventListener('touchend', (event) => {
    if (!gesture) return;
    const ended = gesture;
    gesture = null;
    if (ended.scrolling || ended.stoppedMomentum) event.preventDefault();
    if (ended.scrolling && event.timeStamp - ended.lastTime < SAMPLE_TIME) startMomentum(ended);
  }, { capture: true, passive: false });

  document.addEventListener('touchcancel', () => { gesture = null; }, { passive: true });
  window.addEventListener('blur', () => {
    gesture = null;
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
