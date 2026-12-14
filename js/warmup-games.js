// ============================================================================
// KANO SINH VIÊN — BRAIN WARM-UP MINI-GAMES (30-45s COGNITIVE PRIMING)
// Schulte Table, Stroop Color Focus, Flash Memory Grid, and Reaction Pulse
// Anti-addiction design: quick 1-round finish -> hands off directly to Deep Work
// ============================================================================

const WARMUP_KEY = 'kano_sv_warmup_v1';

let warmupStats = {
  bestSchulte3: null,
  bestSchulte4: null,
  bestSchulte5: null,
  bestStroop: 0,
  bestMemory: 0,
  bestPulseHits: 0,
  rewardedDate: '',
  rewardedCount: 0,
};

let activeWarmupGame = 'schulte';

// Schulte state
let schulteSize = 3;
let schulteNext = 1;
let schulteStartTs = 0;
let schulteTimerId = null;

// Stroop state
const STROOP_COLORS = [
  { id: 'red', label: 'ĐỎ', hex: '#dc2626', btnCls: 'bg-rose-600 hover:bg-rose-700 text-white' },
  { id: 'blue', label: 'XANH DƯƠNG', hex: '#2563eb', btnCls: 'bg-blue-600 hover:bg-blue-700 text-white' },
  { id: 'green', label: 'XANH LÁ', hex: '#16a34a', btnCls: 'bg-emerald-600 hover:bg-emerald-700 text-white' },
  { id: 'amber', label: 'VÀNG', hex: '#d97706', btnCls: 'bg-amber-500 hover:bg-amber-600 text-white' },
];
let stroopRound = 0;
let stroopScore = 0;
let stroopCorrectColor = null;
let stroopTotalRounds = 10;

// Memory Grid state
let memGridSize = 3; // 3, 4, 5
let memLevel = 1; // 1..3
let memTargets = new Set();
let memFound = new Set();
let memCanClick = false;
let memTimeoutId = null;

const PULSE_ROUND_MS = 30_000;
const PULSE_SPAWN_MS = 950;
const PULSE_LIFETIME_MS = 1_450;
let pulseGridSize = 3; // 3, 4, 5
let pulseRound = null;
let pulseTimerId = null;

function loadWarmupStats() {
  try {
    const raw = localStorage.getItem(WARMUP_KEY);
    if (raw) warmupStats = { ...warmupStats, ...JSON.parse(raw) };
  } catch (e) {}
}

function saveWarmupStats() {
  try { localStorage.setItem(WARMUP_KEY, JSON.stringify(warmupStats)); } catch (e) {}
}

function clearWarmupTimers() {
  if (schulteTimerId) {
    clearInterval(schulteTimerId);
    schulteTimerId = null;
  }
  if (memTimeoutId) {
    clearTimeout(memTimeoutId);
    memTimeoutId = null;
  }
  if (pulseTimerId !== null) {
    clearInterval(pulseTimerId);
    pulseTimerId = null;
  }
  pulseRound = null;
}

function awardWarmupXp() {
  const today = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '';
  if (warmupStats.rewardedDate !== today) {
    warmupStats.rewardedDate = today;
    warmupStats.rewardedCount = 0;
  }
  if (warmupStats.rewardedCount < 2) {
    warmupStats.rewardedCount += 1;
    saveWarmupStats();
    if (typeof recordGamificationEvent === 'function') {
      recordGamificationEvent('brain_warmup');
    }
    return true;
  }
  return false;
}

function openBrainWarmupModal(gameId = 'schulte') {
  loadWarmupStats();
  if (typeof closeSidebar === 'function') closeSidebar();
  activeWarmupGame = gameId;
  const modal = document.getElementById('brainWarmupModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  switchWarmupGame(gameId);
  lucide.createIcons();
}

function closeBrainWarmupModal() {
  clearWarmupTimers();
  const modal = document.getElementById('brainWarmupModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function switchWarmupGame(gameId) {
  clearWarmupTimers();
  activeWarmupGame = gameId;
  ['schulte', 'stroop', 'memory', 'pulse'].forEach((id) => {
    const btn = document.getElementById(`warmup-tab-${id}`);
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(id === gameId));
    btn.className =
      id === gameId
        ? 'flex-1 py-2 px-2.5 rounded-xl text-xs font-bold bg-blue-600 text-white shadow-xs transition'
        : 'flex-1 py-2 px-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200/70 transition';
  });

  if (gameId === 'schulte') startSchulteGame(schulteSize);
  else if (gameId === 'stroop') startStroopGame();
  else if (gameId === 'memory') startMemoryGame(1);
  else if (gameId === 'pulse') renderPulseLobby();
}

function launchDeepWorkFromWarmup() {
  closeBrainWarmupModal();
  if (typeof openFocusWidget === 'function') {
    openFocusWidget(null, 'Phiên học sau khởi động não');
    if (typeof setFocusMode === 'function') setFocusMode(25);
    if (typeof focusState !== 'undefined' && !focusState.running && typeof toggleFocusTimer === 'function') {
      toggleFocusTimer();
    }
  }
}

function renderWarmupComplete(title, subtitle, xpAwarded) {
  const body = document.getElementById('brainWarmupBody');
  if (!body) return;
  body.innerHTML = `
    <div class="py-6 px-4 text-center space-y-4">
      <div class="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 mx-auto flex items-center justify-center">
        <i data-lucide="zap" class="w-7 h-7"></i>
      </div>
      <div>
        <h4 class="text-lg font-extrabold text-slate-900">${title}</h4>
        <p class="text-xs sm:text-sm text-slate-600 mt-1">${subtitle}</p>
        ${
          xpAwarded
            ? '<span class="inline-block mt-2 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800">+10 điểm Khởi động não!</span>'
            : '<span class="inline-block mt-2 text-[11px] font-medium text-slate-400">Đã nhận đủ thưởng khởi động hôm nay — vào học thôi!</span>'
        }
      </div>
      <div class="flex flex-col sm:flex-row gap-2 pt-2">
        <button type="button" onclick="launchDeepWorkFromWarmup()"
          class="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold shadow-md flex items-center justify-center gap-2 transition">
          <i data-lucide="play" class="w-4 h-4"></i>
          <span>Não đã sẵn sàng → Vào Deep Work!</span>
        </button>
        <button type="button" onclick="switchWarmupGame('${activeWarmupGame}')"
          class="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition">
          Chơi lại
        </button>
      </div>
    </div>
  `;
  lucide.createIcons();
}

// ============================================================================
// GAME 1: SCHULTE TABLE (3x3 / 4x4 Visual Attention & Speed Reading)
// ============================================================================
function startSchulteGame(size = 3) {
  clearWarmupTimers();
  schulteSize = size;
  schulteNext = 1;
  schulteStartTs = Date.now();

  const total = size * size;
  const nums = Array.from({ length: total }, (_, i) => i + 1);
  for (let i = nums.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [nums[i], nums[j]] = [nums[j], nums[i]];
  }

  const best = size === 3 ? warmupStats.bestSchulte3 : size === 4 ? warmupStats.bestSchulte4 : warmupStats.bestSchulte5;
  const body = document.getElementById('brainWarmupBody');
  if (!body) return;
  const maxW = size === 3 ? 270 : size === 4 ? 320 : 360;
  const cellTextCls = size === 5 ? 'text-base sm:text-lg rounded-xl' : 'text-xl sm:text-2xl rounded-2xl';

  body.innerHTML = `
    <div class="space-y-3.5">
      <div class="flex items-center justify-between gap-2 text-xs flex-wrap">
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="startSchulteGame(3)" class="px-2.5 py-1 rounded-lg font-bold ${size === 3 ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}">3×3</button>
          <button type="button" onclick="startSchulteGame(4)" class="px-2.5 py-1 rounded-lg font-bold ${size === 4 ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}">4×4</button>
          <button type="button" onclick="startSchulteGame(5)" class="px-2.5 py-1 rounded-lg font-bold ${size === 5 ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}">5×5</button>
        </div>
        <div class="font-bold text-slate-700">Tìm số: <span id="schulteNextBadge" class="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 font-extrabold">1</span></div>
        <div class="font-mono font-extrabold text-slate-900"><span id="schulteElapsed">0.0</span>s ${best ? `<span class="text-[10px] text-slate-400">(Best ${best}s)</span>` : ''}</div>
      </div>

      <div class="grid ${size === 5 ? 'gap-1.5' : 'gap-2'} mx-auto" style="grid-template-columns:repeat(${size},minmax(0,1fr));max-width:${maxW}px;">
        ${nums
          .map(
            (n) => `
            <button type="button" data-game-target id="schulte-cell-${n}" onclick="clickSchulteCell(${n})"
              class="aspect-square ${cellTextCls} border-2 border-slate-200 bg-slate-50 hover:border-blue-400 font-extrabold text-slate-900 flex items-center justify-center transition select-none">
              ${n}
            </button>
          `
          )
          .join('')}
      </div>
      <p class="text-[11px] text-center text-slate-500">Bấm lần lượt từ <strong>1 → ${total}</strong> nhanh nhất có thể để mở rộng tầm nhìn &amp; kéo tập trung.</p>
    </div>
  `;

  schulteTimerId = setInterval(() => {
    const el = document.getElementById('schulteElapsed');
    if (el) el.textContent = ((Date.now() - schulteStartTs) / 1000).toFixed(1);
  }, 100);
}

function clickSchulteCell(num) {
  const total = schulteSize * schulteSize;
  const btn = document.getElementById(`schulte-cell-${num}`);
  if (!btn) return;

  if (num === schulteNext) {
    if (typeof triggerHaptic === 'function') triggerHaptic(10);
    const doneTextCls = schulteSize === 5 ? 'text-base sm:text-lg rounded-xl' : 'text-xl sm:text-2xl rounded-2xl';
    btn.className = `aspect-square ${doneTextCls} border-2 border-emerald-500 bg-emerald-50 text-emerald-700 font-extrabold flex items-center justify-center opacity-55 transition select-none`;
    btn.disabled = true;
    schulteNext++;

    if (schulteNext > total) {
      clearWarmupTimers();
      const sec = Number(((Date.now() - schulteStartTs) / 1000).toFixed(1));
      if (schulteSize === 3 && (!warmupStats.bestSchulte3 || sec < warmupStats.bestSchulte3)) {
        warmupStats.bestSchulte3 = sec;
      }
      if (schulteSize === 4 && (!warmupStats.bestSchulte4 || sec < warmupStats.bestSchulte4)) {
        warmupStats.bestSchulte4 = sec;
      }
      if (schulteSize === 5 && (!warmupStats.bestSchulte5 || sec < warmupStats.bestSchulte5)) {
        warmupStats.bestSchulte5 = sec;
      }
      saveWarmupStats();
      const gotXp = awardWarmupXp();
      if (typeof playThemeSfx === 'function') playThemeSfx('complete');
      renderWarmupComplete(`Hoàn thành Bảng Schulte ${schulteSize}×${schulteSize}!`, `Thời gian của bạn: <strong>${sec} giây</strong>. Tầm nhìn và sự chú ý đã sẵn sàng.`, gotXp);
    } else {
      const badge = document.getElementById('schulteNextBadge');
      if (badge) badge.textContent = String(schulteNext);
    }
  } else {
    btn.classList.add('border-rose-500', 'bg-rose-50');
    setTimeout(() => btn.classList.remove('border-rose-500', 'bg-rose-50'), 220);
  }
}

// ============================================================================
// GAME 2: STROOP FOCUS TEST (Prefrontal Cortex Distraction Filter)
// ============================================================================
function startStroopGame(rounds = stroopTotalRounds) {
  stroopTotalRounds = [10, 20, 30].includes(Number(rounds)) ? Number(rounds) : 10;
  stroopRound = 0;
  stroopScore = 0;
  nextStroopRound();
}

function getDerangedStroopVisuals() {
  // Always produce a derangement so EVERY fixed answer button displays a color that NEVER matches its own label
  const arr = [...STROOP_COLORS];
  for (let attempt = 0; attempt < 25; attempt++) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    if (arr.every((c, idx) => c.id !== STROOP_COLORS[idx].id)) return arr;
  }
  // Guaranteed cyclic shift fallback
  return STROOP_COLORS.map((_, idx) => STROOP_COLORS[(idx + 1) % STROOP_COLORS.length]);
}

function nextStroopRound() {
  stroopRound++;
  if (stroopRound > stroopTotalRounds) {
    if (stroopScore > warmupStats.bestStroop) {
      warmupStats.bestStroop = stroopScore;
      saveWarmupStats();
    }
    const gotXp = awardWarmupXp();
    if (typeof playThemeSfx === 'function') playThemeSfx('complete');
    renderWarmupComplete(
      `Hoàn thành Thử thách Stroop!`,
      `Độ chính xác: <strong>${stroopScore}/${stroopTotalRounds} câu</strong> (Kỷ lục: ${warmupStats.bestStroop}). Bộ lọc chống phân tâm đã bật!`,
      gotXp
    );
    return;
  }

  const wordObj = STROOP_COLORS[Math.floor(Math.random() * STROOP_COLORS.length)];
  const others = STROOP_COLORS.filter((c) => c.id !== wordObj.id);
  const inkObj = others[Math.floor(Math.random() * others.length)];
  stroopCorrectColor = inkObj.id;
  const btnVisuals = getDerangedStroopVisuals();

  const body = document.getElementById('brainWarmupBody');
  if (!body) return;

  body.innerHTML = `
    <div class="space-y-4 text-center">
      <div class="flex items-center justify-between gap-2 text-xs font-bold text-slate-500 flex-wrap">
        <div class="flex items-center gap-1.5">
          ${[10, 20, 30]
            .map(
              (cnt) => `
              <button type="button" onclick="startStroopGame(${cnt})"
                class="px-2.5 py-1 rounded-lg font-bold ${stroopTotalRounds === cnt ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}">
                ${cnt}
              </button>`
            )
            .join('')}
        </div>
        <span>Câu ${stroopRound}/${stroopTotalRounds}</span>
        <span>Điểm: <strong class="text-slate-900">${stroopScore}</strong></span>
      </div>

      <div class="py-7 px-4 rounded-2xl bg-slate-50 border border-slate-200/80">
        <div class="text-[11px] font-semibold text-slate-500 mb-2">Chọn đúng <strong>MÀU MỰC</strong> của chữ dưới đây (bấm theo <strong>TÊN MÀU</strong> ở nút cố định, không bị đánh lừa bởi màu nút):</div>
        <div class="text-4xl sm:text-5xl font-extrabold tracking-wider select-none" style="color:${inkObj.hex}">
          ${wordObj.label}
        </div>
      </div>

      <div class="grid grid-cols-2 gap-2.5">
        ${STROOP_COLORS.map(
          (c, idx) => `
          <button type="button" data-game-target onclick="answerStroop('${c.id}')"
            class="min-h-[46px] py-2.5 px-3 rounded-xl font-extrabold text-xs sm:text-sm shadow-xs transition ${btnVisuals[idx].btnCls}">
            ${c.label}
          </button>
        `
        ).join('')}
      </div>
    </div>
  `;
}

function answerStroop(colorId) {
  if (colorId === stroopCorrectColor) {
    stroopScore++;
    if (typeof triggerHaptic === 'function') triggerHaptic(10);
  } else {
    if (typeof triggerHaptic === 'function') triggerHaptic([15, 30, 15]);
  }
  nextStroopRound();
}

// ============================================================================
// GAME 3: FLASH MEMORY GRID (Working Memory Priming before Active Recall)
// ============================================================================
function startMemoryGame(level = 1, size = memGridSize) {
  clearWarmupTimers();
  memGridSize = [3, 4, 5].includes(Number(size)) ? Number(size) : 3;
  memLevel = level;
  memTargets = new Set();
  memFound = new Set();
  memCanClick = false;

  const totalCells = memGridSize * memGridSize;
  const tileCount = level + memGridSize - 1; // 3x3: 3,4,5 | 4x4: 4,5,6 | 5x5: 5,6,7
  while (memTargets.size < tileCount) {
    memTargets.add(Math.floor(Math.random() * totalCells));
  }

  const maxW = memGridSize === 3 ? 260 : memGridSize === 4 ? 310 : 350;
  const tileRadius = memGridSize === 5 ? 'rounded-xl' : 'rounded-2xl';
  const body = document.getElementById('brainWarmupBody');
  if (!body) return;

  body.innerHTML = `
    <div class="space-y-3.5 text-center">
      <div class="flex items-center justify-between gap-2 text-xs font-bold text-slate-500 flex-wrap">
        <div class="flex items-center gap-1.5">
          ${[3, 4, 5]
            .map(
              (sz) => `
              <button type="button" onclick="startMemoryGame(1, ${sz})"
                class="px-2.5 py-1 rounded-lg font-bold ${memGridSize === sz ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}">
                ${sz}×${sz}
              </button>`
            )
            .join('')}
        </div>
        <span>Màn ${level}/3 (${tileCount} ô)</span>
        <span id="memStatusText" class="text-blue-600">Hãy ghi nhớ các ô sáng...</span>
      </div>

      <div class="grid ${memGridSize === 5 ? 'gap-1.5' : 'gap-2.5'} mx-auto" style="grid-template-columns:repeat(${memGridSize},minmax(0,1fr));max-width:${maxW}px;">
        ${Array.from({ length: totalCells }, (_, idx) => {
          const isLit = memTargets.has(idx);
          return `
            <button type="button" data-game-target id="mem-tile-${idx}" onclick="clickMemoryTile(${idx})"
              class="aspect-square ${tileRadius} border-2 transition select-none ${
                isLit
                  ? 'bg-blue-600 border-blue-600 shadow-md scale-[0.98]'
                  : 'bg-slate-50 border-slate-200'
              }">
            </button>
          `;
        }).join('')}
      </div>
      <p class="text-[11px] text-slate-500">Kích hoạt trí nhớ ngắn hạn trước khi ôn tập Active Recall / Ngoại ngữ.</p>
    </div>
  `;

  memTimeoutId = setTimeout(() => {
    memCanClick = true;
    for (let i = 0; i < totalCells; i++) {
      const tile = document.getElementById(`mem-tile-${i}`);
      if (tile) {
        tile.className = `aspect-square ${tileRadius} border-2 bg-slate-50 border-slate-200 hover:border-blue-400 transition select-none cursor-pointer`;
      }
    }
    const status = document.getElementById('memStatusText');
    if (status) status.textContent = 'Chạm lại các ô vừa sáng!';
  }, memGridSize === 5 ? 1600 : 1300);
}

function clickMemoryTile(idx) {
  if (!memCanClick || memFound.has(idx)) return;
  const tile = document.getElementById(`mem-tile-${idx}`);
  if (!tile) return;
  const tileRadius = memGridSize === 5 ? 'rounded-xl' : 'rounded-2xl';

  if (memTargets.has(idx)) {
    memFound.add(idx);
    if (typeof triggerHaptic === 'function') triggerHaptic(10);
    tile.className = `aspect-square ${tileRadius} border-2 bg-emerald-500 border-emerald-600 shadow-sm transition`;
    if (memFound.size === memTargets.size) {
      memCanClick = false;
      if (memLevel < 3) {
        memTimeoutId = setTimeout(() => startMemoryGame(memLevel + 1, memGridSize), 450);
      } else {
        warmupStats.bestMemory = Math.max(warmupStats.bestMemory, 3);
        saveWarmupStats();
        const gotXp = awardWarmupXp();
        if (typeof playThemeSfx === 'function') playThemeSfx('complete');
        renderWarmupComplete(`Trí nhớ làm việc ${memGridSize}×${memGridSize} đã bật tối đa!`, 'Bạn đã vượt qua trọn vẹn cả 3 màn ghi nhớ chớp nhoáng.', gotXp);
      }
    }
  } else {
    tile.className = `aspect-square ${tileRadius} border-2 bg-rose-500 border-rose-600 transition`;
    memCanClick = false;
    const status = document.getElementById('memStatusText');
    if (status) status.textContent = 'Nhầm mất rồi — thử lại màn này nhé!';
    memTimeoutId = setTimeout(() => startMemoryGame(memLevel, memGridSize), 650);
  }
}

function setPulseGridSize(size) {
  pulseGridSize = [3, 4, 5].includes(Number(size)) ? Number(size) : 3;
  clearWarmupTimers();
  renderPulseLobby();
}

function renderPulseLobby() {
  const body = document.getElementById('brainWarmupBody');
  if (!body) return;
  body.innerHTML = `
    <section class="ds-subtle rounded-2xl border p-4 text-center space-y-3">
      <div class="flex items-center justify-center gap-1.5 text-xs">
        ${[3, 4, 5]
          .map(
            (sz) => `
            <button type="button" onclick="setPulseGridSize(${sz})"
              class="px-2.5 py-1 rounded-lg font-bold ${pulseGridSize === sz ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}">
              ${sz}×${sz}
            </button>`
          )
          .join('')}
      </div>
      <h4 class="text-base font-extrabold">Nhịp phản xạ (${pulseGridSize}×${pulseGridSize})</h4>
      <p class="warmup-pulse-muted text-xs">Chạm vào các vòng sáng trước khi chúng tắt.${pulseGridSize === 3 ? ' Bạn cũng có thể dùng phím 1–9.' : ''}</p>
      <p class="warmup-pulse-muted text-xs tabular-nums">Kỷ lục <strong>${warmupStats.bestPulseHits}</strong> lần trúng</p>
      <button type="button" id="warmupPulseStart" class="theme-accent-gradient min-h-[44px] px-5 py-2 rounded-xl text-sm font-bold">Bắt đầu · 30 giây</button>
    </section>`;
  document.getElementById('warmupPulseStart').addEventListener('click', startPulseRound);
}

function startPulseRound() {
  const body = document.getElementById('brainWarmupBody');
  if (!body || pulseRound || activeWarmupGame !== 'pulse') return;
  const totalCells = pulseGridSize * pulseGridSize;
  const rowHeight =
    pulseGridSize === 5
      ? 'clamp(2.7rem, 10vw, 3.6rem)'
      : pulseGridSize === 4
      ? 'clamp(3.2rem, 13vw, 4.3rem)'
      : 'clamp(3.75rem, 17vw, 5rem)';
  body.innerHTML = `
    <div class="space-y-2">
      <div class="flex items-center justify-between gap-2 text-xs font-bold tabular-nums flex-wrap">
        <div class="flex items-center gap-1.5">
          ${[3, 4, 5]
            .map(
              (sz) => `
              <button type="button" onclick="setPulseGridSize(${sz})"
                class="px-2 py-0.5 rounded-lg font-bold ${pulseGridSize === sz ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}">
                ${sz}×${sz}
              </button>`
            )
            .join('')}
        </div>
        <span id="warmupPulseTime">30 giây</span>
        <span id="warmupPulseHits">0 trúng</span>
      </div>
      <div id="warmupPulseBoard" class="warmup-pulse-board" style="--pulse-cols:${pulseGridSize};--pulse-row-h:${rowHeight};" role="group" aria-label="Bảng phản xạ ${pulseGridSize}×${pulseGridSize}." tabindex="0">
        ${Array.from({ length: totalCells }, (_, index) => `
          <button type="button" class="warmup-pulse-cell" data-game-target data-pulse-cell="${index}" tabindex="-1" aria-label="Ô ${index + 1}">
            ${pulseGridSize === 3 ? `<span class="warmup-pulse-key" aria-hidden="true">${index + 1}</span>` : ''}
            <span class="warmup-pulse-dot" aria-hidden="true"></span>
          </button>`).join('')}
        <div id="warmupPulseCountdown" class="warmup-pulse-countdown" role="status"></div>
      </div>
    </div>`;
  const board = document.getElementById('warmupPulseBoard');
  const startsAt = performance.now() + 3000;
  pulseRound = {
    startsAt,
    endsAt: startsAt + PULSE_ROUND_MS,
    nextSpawn: startsAt,
    hits: 0, misses: 0, shown: 0, lastCell: -1,
    active: new Map(),
    cells: [...board.querySelectorAll('[data-pulse-cell]')],
    countdown: document.getElementById('warmupPulseCountdown'),
    time: document.getElementById('warmupPulseTime'),
    score: document.getElementById('warmupPulseHits'),
  };
  board.addEventListener('click', (event) => {
    const cell = event.target.closest('[data-pulse-cell]');
    if (!cell) return;
    const aimedAtDot = event.detail === 0 || Boolean(event.target.closest('.warmup-pulse-dot'));
    hitPulseCell(Number(cell.dataset.pulseCell), aimedAtDot);
  });
  board.addEventListener('keydown', (event) => {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || !/^[1-9]$/.test(event.key)) return;
    event.preventDefault();
    hitPulseCell(Number(event.key) - 1, true);
  });
  board.focus({ preventScroll: true });
  tickPulseRound();
  pulseTimerId = setInterval(tickPulseRound, 75);
}

function tickPulseRound() {
  const round = pulseRound;
  if (!round) return;
  const now = performance.now();
  if (now < round.startsAt) {
    const remaining = String(Math.ceil((round.startsAt - now) / 1000));
    if (round.countdown.textContent !== remaining) round.countdown.textContent = remaining;
    return;
  }
  if (now >= round.endsAt) {
    const accuracy = round.hits + round.misses ? Math.round(round.hits * 100 / (round.hits + round.misses)) : 0;
    warmupStats.bestPulseHits = Math.max(warmupStats.bestPulseHits, round.hits);
    saveWarmupStats();
    clearWarmupTimers();
    const gotXp = awardWarmupXp();
    renderWarmupComplete('Hoàn thành Nhịp phản xạ',
      `<strong>${round.hits}/${round.shown} mục tiêu</strong> · ${round.misses} lần chạm hụt<br>Chính xác <strong>${accuracy}%</strong> · Kỷ lục ${warmupStats.bestPulseHits} lần trúng`, gotXp);
    document.querySelector('#brainWarmupBody button')?.focus({ preventScroll: true });
    return;
  }
  if (!round.countdown.hidden) round.countdown.hidden = true;
  const time = `${Math.ceil((round.endsAt - now) / 1000)} giây`;
  if (round.time.textContent !== time) round.time.textContent = time;
  for (const [index, expiresAt] of round.active) {
    if (expiresAt <= now) clearPulseCell(round, index);
  }
  if (now >= round.nextSpawn) {
    const choices = round.cells.map((_, index) => index).filter((index) => !round.active.has(index) && index !== round.lastCell);
    const index = choices[Math.floor(Math.random() * choices.length)];
    round.active.set(index, now + PULSE_LIFETIME_MS);
    round.cells[index].dataset.pulseLit = '';
    round.lastCell = index;
    round.shown++;
    round.nextSpawn = now + PULSE_SPAWN_MS;
  }
}

function clearPulseCell(round, index) {
  round.active.delete(index);
  delete round.cells[index].dataset.pulseLit;
}

function hitPulseCell(index, aimedAtDot) {
  const round = pulseRound;
  const now = performance.now();
  if (!round || now < round.startsAt || now >= round.endsAt) return;
  if (!aimedAtDot || !(round.active.get(index) > now)) {
    round.misses++;
    return;
  }
  clearPulseCell(round, index);
  round.hits++;
  round.score.textContent = `${round.hits} trúng`;
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
}
