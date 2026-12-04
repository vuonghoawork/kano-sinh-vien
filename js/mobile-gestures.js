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
      if (e.target.closest('input, textarea, select, button, a')) return;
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
