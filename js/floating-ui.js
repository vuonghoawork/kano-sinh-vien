// ============================================================================
// KANO SINH VIÊN — DEEP WORK TIMER, ZEN MODE & FLOATING WIDGET DRAG ENGINE
// ============================================================================

// =========================================================================
// 6B. DEEP WORK / POMODORO FLOATING TIMER
// =========================================================================
function playGentleBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.8);
  } catch (err) {
    // Ignore audio errors
  }
}

function startFreshFocusSession(taskId = null, title = 'Tập trung tự do', mins = 25) {
  if (focusState.intervalId) {
    clearInterval(focusState.intervalId);
    focusState.intervalId = null;
  }
  focusState.running = false;
  focusState.taskId = taskId;
  focusState.taskTitle = title || 'Tập trung tự do';
  focusState.minutes = mins;
  focusState.secondsLeft = mins * 60;

  const widget = document.getElementById('focusTimerWidget');
  if (widget) widget.classList.remove('hidden');

  const labelEl = document.getElementById('focusTaskLabel');
  if (labelEl) labelEl.textContent = focusState.taskTitle;
  const completeWrap = document.getElementById('focusCompleteWrap');
  if (completeWrap) completeWrap.classList.toggle('hidden', !focusState.taskId);

  applySavedFocusPosition();
  toggleFocusTimer(); // Always start counting immediately
  lucide.createIcons();
}

function openFocusWidget(taskId = null, customLabel = null) {
  const widget = document.getElementById('focusTimerWidget');
  const wasVisible = widget && !widget.classList.contains('hidden');

  // Toolbar Deep Work click (no taskId & no customLabel): own "Tập trung tự do" timer session
  if (!taskId && !customLabel) {
    const isFreeRunning = focusState.running && !focusState.taskId && focusState.taskTitle === 'Tập trung tự do';
    if (isFreeRunning) {
      if (widget) widget.classList.remove('hidden');
      if (wasVisible) openZenFocusMode();
      updateFocusDisplay();
      return;
    }
    startFreshFocusSession(null, 'Tập trung tự do', 25);
    return;
  }

  if (widget) widget.classList.remove('hidden');
  if (taskId) {
    const task = tasks.find((t) => t.id === taskId);
    focusState.taskId = task ? task.id : null;
    focusState.taskTitle = task ? task.title : 'Tập trung tự do';
  } else if (customLabel) {
    focusState.taskId = null;
    focusState.taskTitle = customLabel;
  }

  const labelEl = document.getElementById('focusTaskLabel');
  if (labelEl) labelEl.textContent = focusState.taskTitle;
  const completeWrap = document.getElementById('focusCompleteWrap');
  if (completeWrap) completeWrap.classList.toggle('hidden', !focusState.taskId);

  applySavedFocusPosition();
  updateFocusDisplay();
  lucide.createIcons();
}

const FOCUS_POS_KEY = 'kano_sv_focus_pos_v1';
const HEX_HUD_POS_KEY = 'kano_sv_hex_hud_pos_v1';
const AI_FAB_POS_KEY = 'kano_sv_ai_fab_pos_v1';
const AI_PANEL_POS_KEY = 'kano_sv_ai_panel_pos_v1';

function getFloatingSafeBounds(widget) {
  const sidebar = document.getElementById('appSidebar');
  const header = document.querySelector('header');
  const rect = widget ? widget.getBoundingClientRect() : { width: 320, height: 190 };
  const defaultW =
    widget && widget.id === 'floatingHexHud'
      ? 128
      : widget && widget.id === 'kanoAiChatFab'
      ? 112
      : widget && widget.id === 'kanoAiChatPanel'
      ? Math.min(390, window.innerWidth - 24)
      : 320;
  const defaultH =
    widget && widget.id === 'floatingHexHud'
      ? 128
      : widget && widget.id === 'kanoAiChatFab'
      ? 46
      : widget && widget.id === 'kanoAiChatPanel'
      ? Math.min(560, Math.round(window.innerHeight * 0.74))
      : 190;
  const w = rect.width || defaultW;
  const h = rect.height || defaultH;
  const margin = 12;

  // On Laptop (>=1024px), the right edge of the persistent sidebar is the left boundary
  const sidebarRight = window.innerWidth >= 1024 && sidebar ? sidebar.getBoundingClientRect().right : 0;
  const headerBottom = header ? header.getBoundingClientRect().bottom : 64;
  const bottomPad = window.innerWidth < 1024 ? 76 : 16;

  const minLeft = Math.round(sidebarRight) + margin;
  const maxLeft = Math.max(minLeft, window.innerWidth - w - margin);
  const minTop = Math.round(headerBottom) + margin;
  const maxTop = Math.max(minTop, window.innerHeight - h - bottomPad);

  return { minLeft, maxLeft, minTop, maxTop, w, h };
}

function getFloatingObstacleRects(el, ignoreIds = []) {
  const rects = [];
  if (!el) return rects;
  const ignoreSet = new Set(Array.isArray(ignoreIds) ? ignoreIds : []);
  const allIds = [
    'desktopReminderInbox',
    'mobileContextFab',
    'mobileDailyLogFab',
    'focusTimerWidget',
    'floatingHexHud',
    'kanoAiChatFab',
    'kanoAiChatPanel',
  ];
  allIds.forEach((id) => {
    if (id === el.id || ignoreSet.has(id)) return;
    const node = document.getElementById(id);
    if (!node || node.hidden || node.classList.contains('hidden')) return;
    // For desktopReminderInbox, measure the docked bell button so opening its popover doesn't push widgets away
    const targetNode = id === 'desktopReminderInbox' ? (node.querySelector('summary') || node) : node;
    const r = targetNode.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      // Use final targetLeft/targetTop when available so simultaneous animated stack shifts compute exact destinations
      const tLeft = node.dataset && node.dataset.targetLeft !== undefined ? Number(node.dataset.targetLeft) : NaN;
      const tTop = node.dataset && node.dataset.targetTop !== undefined ? Number(node.dataset.targetTop) : NaN;
      const useTarget = id !== 'desktopReminderInbox' && Number.isFinite(tLeft) && Number.isFinite(tTop);
      const left = useTarget ? tLeft : r.left;
      const top = useTarget ? tTop : r.top;
      rects.push({
        id,
        left,
        right: left + r.width,
        top,
        bottom: top + r.height,
        width: r.width,
        height: r.height,
      });
    }
  });
  return rects;
}

function rectsOverlapWithGap(l1, t1, w1, h1, r2, gap = 12) {
  return !(
    l1 + w1 + gap <= r2.left ||
    l1 >= r2.right + gap ||
    t1 + h1 + gap <= r2.top ||
    t1 >= r2.bottom + gap
  );
}

function resolveFloatingWidgetPos(el, left, top, snapToNearestEdge = true, ignoreIds = []) {
  const bounds = getFloatingSafeBounds(el);
  const { minLeft, maxLeft, minTop, maxTop, w, h } = bounds;
  const dropLeft = Math.min(Math.max(minLeft, left), maxLeft);
  const dropTop = Math.min(Math.max(minTop, top), maxTop);

  let finalLeft = dropLeft;
  let finalTop = dropTop;

  if (snapToNearestEdge) {
    const distLeft = Math.abs(dropLeft - minLeft);
    const distRight = Math.abs(maxLeft - dropLeft);
    finalLeft = distLeft <= distRight ? minLeft : maxLeft;
  }

  // Directional nearest-slot collision avoidance (Down / Left / Right / Up)
  const obstacles = getFloatingObstacleRects(el, ignoreIds);
  const gap = 12;
  const hitsAny = (l, t) => obstacles.some((r) => rectsOverlapWithGap(l, t, w, h, r, gap));

  if (obstacles.length > 0 && hitsAny(finalLeft, finalTop)) {
    const hitObs = obstacles.find((r) => rectsOverlapWithGap(finalLeft, finalTop, w, h, r, gap)) || obstacles[0];
    const dropCenterY = dropTop + h / 2;
    const obsCenterY = hitObs.top + hitObs.height / 2;
    const droppedBelow = dropCenterY >= obsCenterY;

    const oppLeft = finalLeft === minLeft ? maxLeft : minLeft;
    const candidates = [];

    obstacles.forEach((r) => {
      const bottomAlignedT = Math.min(maxTop, Math.max(minTop, r.bottom - h));
      // 1. Adjacent horizontally (left or right of obstacle — e.g. right next to + FAB)
      candidates.push({ l: r.left - w - gap, t: dropTop });
      candidates.push({ l: r.left - w - gap, t: bottomAlignedT });
      candidates.push({ l: r.right + gap, t: dropTop });
      candidates.push({ l: r.right + gap, t: bottomAlignedT });
      // 2. Directly below obstacle
      candidates.push({ l: finalLeft, t: r.bottom + gap });
      candidates.push({ l: dropLeft, t: r.bottom + gap });
      // 3. Directly above obstacle
      candidates.push({ l: finalLeft, t: r.top - h - gap });
      candidates.push({ l: dropLeft, t: r.top - h - gap });
      // 4. Opposite edge
      candidates.push({ l: oppLeft, t: dropTop });
      candidates.push({ l: oppLeft, t: bottomAlignedT });
      candidates.push({ l: oppLeft, t: r.bottom + gap });
      candidates.push({ l: oppLeft, t: r.top - h - gap });
    });
    candidates.push({ l: oppLeft, t: maxTop }, { l: oppLeft, t: minTop }, { l: finalLeft, t: minTop });

    const scoreCandidate = (c) => {
      let score = Math.hypot(c.l - dropLeft, c.t - dropTop);
      // Notification bell & Kano AI vertical stack priority: prefer stacking cleanly directly ABOVE on the same edge
      if (hitObs.id === 'desktopReminderInbox' || (el.id === 'floatingHexHud' && hitObs.id === 'kanoAiChatFab')) {
        const isDirectlyAbove = c.t + h <= hitObs.top && Math.abs(c.l - finalLeft) <= 2;
        if (isDirectlyAbove) score -= 180;
        else if (Math.abs(c.l - finalLeft) > 2) score += 120;
        return score;
      }
      // Respect user's vertical intent: if dropped mostly below obstacle, strongly prefer below/beside over jumping up
      if (droppedBelow && c.t + h <= hitObs.top) score += 90;
      if (!droppedBelow && c.t >= hitObs.bottom) score += 90;
      return score;
    };

    const valid = candidates
      .filter(
        (c) =>
          c.l >= minLeft &&
          c.l <= maxLeft &&
          c.t >= minTop &&
          c.t <= maxTop &&
          !hitsAny(c.l, c.t)
      )
      .sort((a, b) => scoreCandidate(a) - scoreCandidate(b));

    if (valid.length > 0) {
      finalLeft = valid[0].l;
      finalTop = valid[0].t;
    } else {
      finalLeft = oppLeft;
    }
  }

  return { left: finalLeft, top: finalTop };
}

function positionFloatingWidget(el, storageKey, defaultSide = 'left', animate = false, ignoreIds = []) {
  if (!el || el.classList.contains('hidden')) return;
  const bounds = getFloatingSafeBounds(el);
  let targetLeft = defaultSide === 'left' ? bounds.minLeft : bounds.maxLeft;
  let targetTop = bounds.maxTop;

  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const pos = JSON.parse(raw);
      if (typeof pos.left === 'number' && typeof pos.top === 'number') {
        targetLeft = pos.left;
        targetTop = pos.top;
      }
    }
  } catch (e) { }

  const snapped = resolveFloatingWidgetPos(el, targetLeft, targetTop, true, ignoreIds);
  el.dataset.targetLeft = String(snapped.left);
  el.dataset.targetTop = String(snapped.top);
  if (animate) {
    el.style.transition = 'left 0.3s cubic-bezier(0.22, 1, 0.36, 1), top 0.3s cubic-bezier(0.22, 1, 0.36, 1)';
    setTimeout(() => { el.style.transition = ''; }, 320);
  } else {
    el.style.transition = 'none';
  }
  el.style.left = `${snapped.left}px`;
  el.style.top = `${snapped.top}px`;
  el.style.bottom = 'auto';
  el.style.right = 'auto';
}

function applySavedFocusPosition(animate = false) {
  const widget = document.getElementById('focusTimerWidget');
  positionFloatingWidget(widget, FOCUS_POS_KEY, 'left', animate);
}

function positionFloatingHexHud(animate = false) {
  const hud = document.getElementById('floatingHexHud');
  const defaultSide = window.innerWidth < 1024 ? 'left' : 'right';
  positionFloatingWidget(hud, HEX_HUD_POS_KEY, defaultSide, animate);
}

function positionFloatingAiFab(animate = false, ignoreIds = []) {
  const fab = document.getElementById('kanoAiChatFab');
  positionFloatingWidget(fab, AI_FAB_POS_KEY, 'right', animate, ignoreIds);
}

function positionFloatingAiPanel(animate = false) {
  const panel = document.getElementById('kanoAiChatPanel');
  if (!panel || panel.classList.contains('hidden')) return;
  // Chat panel stays anchored at bottom-right by default without dodging the bell or other small widgets
  positionFloatingWidget(panel, AI_PANEL_POS_KEY, 'right', animate, [
    'desktopReminderInbox',
    'mobileContextFab',
    'mobileDailyLogFab',
    'kanoAiChatFab',
    'floatingHexHud',
    'focusTimerWidget',
  ]);
}

function repositionFloatingWidgetsForBell(animate = true) {
  // 1. Place Kano AI directly above the bell (ignoring Radar HUD so Radar HUD doesn't block Kano AI from shifting up)
  positionFloatingAiFab(animate, ['floatingHexHud']);
  // 2. Keep open chat panel clamped inside viewport
  positionFloatingAiPanel(false);
  // 3. Immediately stack Radar HUD cleanly above Kano AI's final targetTop on the same edge
  positionFloatingHexHud(animate);
  // 4. Keep Deep Work timer clear of everything
  applySavedFocusPosition(animate);
}

function attachFloatingWidgetDrag(el, handleEl, storageKey) {
  if (!el || !handleEl || handleEl.dataset.dragBound === '1') return;
  handleEl.dataset.dragBound = '1';

  let pointerDown = false;
  let dragging = false;
  let activePointerId = null;
  let movedDist = 0;
  let startX = 0, startY = 0, origLeft = 0, origTop = 0;

  handleEl.addEventListener('pointerdown', (e) => {
    const btnHit = e.target.closest('button');
    if (btnHit && btnHit !== handleEl) return;
    pointerDown = true;
    dragging = false;
    activePointerId = e.pointerId;
    movedDist = 0;
    const rect = el.getBoundingClientRect();
    origLeft = rect.left;
    origTop = rect.top;
    startX = e.clientX;
    startY = e.clientY;
  });

  handleEl.addEventListener('pointermove', (e) => {
    if (!pointerDown) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    movedDist = Math.max(movedDist, Math.hypot(dx, dy));
    // Only engage drag + pointer capture after passing tap threshold (prevents swallowing click events!)
    if (!dragging && movedDist > 6) {
      dragging = true;
      el.style.transition = 'none';
      el.style.left = `${origLeft}px`;
      el.style.top = `${origTop}px`;
      el.style.bottom = 'auto';
      el.style.right = 'auto';
      try {
        if (activePointerId !== null) handleEl.setPointerCapture(activePointerId);
      } catch (err) {}
    }
    if (!dragging) return;
    el.style.left = `${origLeft + dx}px`;
    el.style.top = `${origTop + dy}px`;
  });

  const endDrag = () => {
    if (!pointerDown) return;
    const wasDragging = dragging;
    pointerDown = false;
    dragging = false;
    if (activePointerId !== null) {
      try {
        if (handleEl.hasPointerCapture && handleEl.hasPointerCapture(activePointerId)) {
          handleEl.releasePointerCapture(activePointerId);
        }
      } catch (err) {}
      activePointerId = null;
    }
    if (!wasDragging) return;
    el.dataset.justDragged = '1';
    setTimeout(() => { el.dataset.justDragged = '0'; }, 220);

    const rect = el.getBoundingClientRect();
    const dragIgnoreIds =
      el.id === 'kanoAiChatPanel'
        ? ['desktopReminderInbox', 'mobileContextFab', 'mobileDailyLogFab', 'kanoAiChatFab']
        : [];
    // Smoothly glide & dock to nearest safe edge + avoid overlapping partner widget
    const snapped = resolveFloatingWidgetPos(el, rect.left, rect.top, true, dragIgnoreIds);
    el.dataset.targetLeft = String(snapped.left);
    el.dataset.targetTop = String(snapped.top);
    el.style.transition = 'left 0.3s cubic-bezier(0.22, 1, 0.36, 1), top 0.3s cubic-bezier(0.22, 1, 0.36, 1)';
    el.style.left = `${snapped.left}px`;
    el.style.top = `${snapped.top}px`;
    setTimeout(() => { el.style.transition = ''; }, 320);
    try {
      localStorage.setItem(storageKey, JSON.stringify({ left: Math.round(snapped.left), top: Math.round(snapped.top) }));
    } catch (err) { }
    if (el.id === 'kanoAiChatPanel') {
      positionFloatingHexHud(true);
      applySavedFocusPosition(true);
    }
  };

  handleEl.addEventListener('pointerup', endDrag);
  handleEl.addEventListener('pointercancel', endDrag);
}

function initDraggableHexHud() {
  const hud = document.getElementById('floatingHexHud');
  if (!hud || hud.dataset.dragBound === '1') return;
  attachFloatingWidgetDrag(hud, hud, HEX_HUD_POS_KEY);
  let hideCloseTimer;
  const showClose = () => {
    if (window.innerWidth >= 1024) return;
    hud.classList.add('show-hud-close');
    clearTimeout(hideCloseTimer);
    hideCloseTimer = setTimeout(() => hud.classList.remove('show-hud-close'), 2500);
  };
  hud.addEventListener('pointerdown', showClose);
  hud.addEventListener('pointermove', (event) => {
    if (event.buttons) showClose();
  });
  hud.addEventListener('pointerup', showClose);
}

function initDraggableAiFab() {
  const fab = document.getElementById('kanoAiChatFab');
  if (!fab || fab.dataset.dragBound === '1') return;
  attachFloatingWidgetDrag(fab, fab, AI_FAB_POS_KEY);
  let hideCloseTimer;
  const showClose = () => {
    if (window.innerWidth >= 1024) return;
    fab.classList.add('show-hud-close');
    clearTimeout(hideCloseTimer);
    hideCloseTimer = setTimeout(() => fab.classList.remove('show-hud-close'), 2500);
  };
  fab.addEventListener('pointerdown', showClose);
  fab.addEventListener('pointermove', (event) => {
    if (event.buttons) showClose();
  });
  fab.addEventListener('pointerup', showClose);
  repositionFloatingWidgetsForBell(false);
}

function initDraggableAiPanel() {
  const panel = document.getElementById('kanoAiChatPanel');
  const handle = document.getElementById('kanoAiChatHeader');
  if (!panel || !handle || handle.dataset.dragBound === '1') return;
  attachFloatingWidgetDrag(panel, handle, AI_PANEL_POS_KEY);
}

function initDraggableFocusWidget() {
  const widget = document.getElementById('focusTimerWidget');
  const handle = document.getElementById('focusWidgetDragHandle');
  if (widget && handle) {
    attachFloatingWidgetDrag(widget, handle, FOCUS_POS_KEY);
  }
  initDraggableHexHud();
  initDraggableAiFab();
  initDraggableAiPanel();
  window.addEventListener('resize', () => {
    repositionFloatingWidgetsForBell(false);
  });
}

function startFocusForTask(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;
  if (focusState.running && focusState.taskId === taskId) {
    const widget = document.getElementById('focusTimerWidget');
    if (widget) widget.classList.remove('hidden');
    updateFocusDisplay();
    showToast(`Phiên Deep Work cho "${focusState.taskTitle}" vẫn đang chạy`);
    return;
  }
  startFreshFocusSession(task.id, task.title, 25);
}

function closeFocusWidget() {
  if (focusState.running) toggleFocusTimer();
  document.getElementById('focusTimerWidget').classList.add('hidden');
}

function setFocusMode(mins) {
  if (focusState.running) toggleFocusTimer();
  focusState.minutes = mins;
  focusState.secondsLeft = mins * 60;
  updateFocusDisplay();
}

function triggerHaptic(pattern = 12) {
  if (typeof themePrefs !== 'undefined' && !themePrefs.fxEnabled) return;
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch (err) {
    // Ignore unsupported browsers
  }
}

function openZenFocusMode() {
  const overlay = document.getElementById('zenFocusOverlay');
  if (!overlay) return;
  overlay.classList.remove('hidden');
  overlay.classList.add('flex');
  updateFocusDisplay();
  lucide.createIcons();
}

function closeZenFocusMode() {
  const overlay = document.getElementById('zenFocusOverlay');
  if (!overlay) return;
  overlay.classList.add('hidden');
  overlay.classList.remove('flex');
}

function updateFocusDisplay() {
  const m = String(Math.floor(focusState.secondsLeft / 60)).padStart(2, '0');
  const s = String(focusState.secondsLeft % 60).padStart(2, '0');
  const timeStr = `${m}:${s}`;

  document.getElementById('focusTimeDisplay').textContent = timeStr;
  const totalSecs = Math.max(1, focusState.minutes * 60);
  const elapsedRatio = Math.min(1, Math.max(0, (totalSecs - focusState.secondsLeft) / totalSecs));
  const pct = Math.round(elapsedRatio * 100);

  const miniBar = document.getElementById('focusMiniProgressBar');
  if (miniBar) miniBar.style.width = `${pct}%`;

  const zenRing = document.getElementById('zenProgressRing');
  if (zenRing) {
    const circumference = 615.75;
    zenRing.style.strokeDashoffset = String(circumference * (1 - elapsedRatio));
  }
  const zenPct = document.getElementById('zenProgressPct');
  if (zenPct) zenPct.textContent = `${pct}% hoàn thành`;

  const zenTime = document.getElementById('zenTimeDisplay');
  const zenTask = document.getElementById('zenTaskLabel');
  const zenCompleteBtn = document.getElementById('zenCompleteTaskBtn');
  if (zenTime) zenTime.textContent = timeStr;
  if (zenTask) zenTask.textContent = focusState.taskTitle;
  if (zenCompleteBtn) {
    zenCompleteBtn.classList.toggle('hidden', !focusState.taskId);
    zenCompleteBtn.classList.toggle('inline-flex', Boolean(focusState.taskId));
  }

  [25, 50, 5].forEach((mode) => {
    const btn = document.getElementById(`focus-mode-${mode}`);
    if (btn) {
      btn.className =
        focusState.minutes === mode
          ? 'focus-mode-btn py-1.5 rounded-lg text-[11px] font-bold bg-indigo-500 text-white transition'
          : 'focus-mode-btn py-1.5 rounded-lg text-[11px] font-bold text-slate-400 hover:text-white transition';
    }
    const zBtn = document.getElementById(`zen-mode-${mode}`);
    if (zBtn) {
      zBtn.className =
        focusState.minutes === mode
          ? 'px-4 py-2 rounded-xl text-xs font-bold bg-indigo-500 text-white transition'
          : 'px-4 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white transition';
    }
  });

  const playBtn = document.getElementById('focusPlayPauseBtn');
  const zenPlayBtn = document.getElementById('zenPlayPauseBtn');
  const pulseDot = document.getElementById('focusPulseDot');
  const zenPulseDot = document.getElementById('zenPulseDot');

  if (focusState.running) {
    playBtn.innerHTML = '<i data-lucide="pause" class="w-3.5 h-3.5"></i><span>Tạm dừng</span>';
    if (zenPlayBtn) zenPlayBtn.innerHTML = '<i data-lucide="pause" class="w-4 h-4"></i><span>Tạm dừng</span>';
    pulseDot.className = 'w-2 h-2 rounded-full bg-emerald-400 animate-pulse';
    if (zenPulseDot) zenPulseDot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse';
  } else {
    playBtn.innerHTML = '<i data-lucide="play" class="w-3.5 h-3.5"></i><span>Bắt đầu</span>';
    if (zenPlayBtn) zenPlayBtn.innerHTML = '<i data-lucide="play" class="w-4 h-4"></i><span>Bắt đầu</span>';
    pulseDot.className = 'w-2 h-2 rounded-full bg-slate-500';
    if (zenPulseDot) zenPulseDot.className = 'w-2.5 h-2.5 rounded-full bg-slate-400';
  }
  lucide.createIcons();
}

function toggleFocusTimer() {
  if (focusState.running) {
    clearInterval(focusState.intervalId);
    focusState.intervalId = null;
    focusState.running = false;
  } else {
    triggerHaptic(12);
    focusState.running = true;
    focusState.intervalId = setInterval(() => {
      if (focusState.secondsLeft > 0) {
        focusState.secondsLeft--;
        updateFocusDisplay();
      } else {
        clearInterval(focusState.intervalId);
        focusState.intervalId = null;
        focusState.running = false;
        playGentleBeep();
        triggerHaptic([20, 45, 25]);
        updateFocusDisplay();
        if (focusState.minutes >= 25 && typeof addDailyStudyMinutes === 'function') {
          addDailyStudyMinutes(focusState.minutes, true);
        }
        if (typeof recordGamificationEvent === 'function') {
          recordGamificationEvent('deep_work_done');
        }
        showToast('Hoàn thành phiên Deep Work! Nghỉ ngơi 5 phút nhé.');
      }
    }, 1000);
  }
  updateFocusDisplay();
}

function resetFocusTimer() {
  if (focusState.running) toggleFocusTimer();
  focusState.secondsLeft = focusState.minutes * 60;
  updateFocusDisplay();
}

function completeFocusedTask() {
  if (!focusState.taskId) return;
  const task = tasks.find((t) => t.id === focusState.taskId);
  if (task) {
    const wasCompleted = task.completed;
    task.completed = true;
    saveTasks();
    renderDashboard();
    if (!wasCompleted && typeof recordGamificationEvent === 'function') {
      recordGamificationEvent('task_complete', { category: task.category });
    }
    showToast(`Đã hoàn thành: ${task.title}`);
  }
  closeFocusWidget();
}

// ==========================================
// COMPACT (?) SECTION DESCRIPTION POPOVERS
// ==========================================
(function initKanoHelpTips() {
  if (window.__kanoHelpTipsInitialized) return;
  window.__kanoHelpTipsInitialized = true;

  let activeTip = null;
  let hoverCloseTimer = null;

  function positionHelpPopover(tip) {
    const btn = tip.querySelector('.kano-help-tip-btn');
    const pop = tip.querySelector('.kano-help-tip-popover');
    if (!btn || !pop) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth || 360;
    const vh = window.innerHeight || 640;
    const margin = 12;
    const popWidth = Math.min(350, vw - margin * 2);
    pop.style.width = `${popWidth}px`;

    const popHeight = pop.offsetHeight || 96;
    let left = rect.left;
    if (left + popWidth > vw - margin) {
      left = vw - margin - popWidth;
    }
    if (left < margin) left = margin;

    let top = rect.bottom + 8;
    if (top + popHeight > vh - margin && rect.top - popHeight - 8 > margin) {
      top = rect.top - popHeight - 8;
    }
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function closeActiveTip() {
    if (!activeTip) return;
    activeTip.classList.remove('is-open');
    const btn = activeTip.querySelector('.kano-help-tip-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    activeTip = null;
  }

  function openTip(tip) {
    if (hoverCloseTimer) {
      clearTimeout(hoverCloseTimer);
      hoverCloseTimer = null;
    }
    if (activeTip && activeTip !== tip) {
      closeActiveTip();
    }
    activeTip = tip;
    tip.classList.add('is-open');
    const btn = tip.querySelector('.kano-help-tip-btn');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    positionHelpPopover(tip);
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.kano-help-tip-btn');
    if (btn) {
      e.preventDefault();
      e.stopPropagation();
      const tip = btn.closest('.kano-help-tip');
      if (!tip) return;
      if (activeTip === tip && tip.classList.contains('is-open')) {
        closeActiveTip();
      } else {
        openTip(tip);
      }
      return;
    }
    if (!e.target.closest('.kano-help-tip-popover')) {
      closeActiveTip();
    }
  });

  document.addEventListener('mouseover', (e) => {
    const tip = e.target.closest('.kano-help-tip');
    if (tip) {
      openTip(tip);
    }
  });

  document.addEventListener('mouseout', (e) => {
    const tip = e.target.closest('.kano-help-tip');
    if (!tip || tip !== activeTip) return;
    if (e.relatedTarget && tip.contains(e.relatedTarget)) return;
    if (hoverCloseTimer) clearTimeout(hoverCloseTimer);
    hoverCloseTimer = setTimeout(() => {
      if (activeTip === tip) closeActiveTip();
    }, 160);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeActiveTip();
  });

  window.addEventListener('scroll', () => {
    if (activeTip) positionHelpPopover(activeTip);
  }, true);

  window.addEventListener('resize', () => {
    if (activeTip) positionHelpPopover(activeTip);
  });
})();
