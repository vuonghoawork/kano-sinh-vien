// ============================================================================
// KANO SINH VIÊN — GAMIFICATION, STREAKS, ACHIEVEMENTS & THEME STUDIO UI
// ============================================================================

const GAMIFICATION_KEY = 'kano_sv_gamification_v1';

const ACHIEVEMENT_DEFS = [
  {
    id: 'first_task',
    xp: 25,
    icon: 'check-circle-2',
    names: {
      default: 'Khởi động suôn sẻ',
      wuxia: 'Sơ Nhập Giang Hồ',
      pixel: 'First Quest Clear',
      retro: 'Gạch đầu dòng đầu tiên',
    },
    desc: 'Hoàn thành công việc đầu tiên trên bảng Kanban.',
    check: (st) => st.tasksCompleted >= 1,
  },
  {
    id: 'five_tasks',
    xp: 50,
    icon: 'flame',
    names: {
      default: 'Cỗ máy kỷ luật',
      wuxia: 'Nội Công Thâm Hậu',
      pixel: 'Combo x5 Clear',
      retro: 'Năm trang nhật ký',
    },
    desc: 'Hoàn thành tổng cộng 5 công việc trở lên.',
    check: (st) => st.tasksCompleted >= 5,
  },
  {
    id: 'first_deepwork',
    xp: 35,
    icon: 'timer',
    names: {
      default: 'Chế độ Tập trung sâu',
      wuxia: 'Bế Quan Tĩnh Tâm',
      pixel: 'Focus Buff Activated',
      retro: 'Một vòng đồng hồ cát',
    },
    desc: 'Hoàn thành ít nhất 1 phiên Deep Work trọn vẹn.',
    check: (st) => st.deepWorkCount >= 1,
  },
  {
    id: 'active_learner',
    xp: 30,
    icon: 'brain',
    names: {
      default: 'Người tự học chủ động',
      wuxia: 'Lĩnh Ngộ Bí Kíp',
      pixel: 'Skill Tree Unlocked',
      retro: 'Sổ tay ghi chép',
    },
    desc: 'Ghi chép hoặc ôn tập Spaced Repetition ít nhất 2 lần.',
    check: (st) => st.studyActions >= 2,
  },
  {
    id: 'zero_waste',
    xp: 45,
    icon: 'scissors',
    names: {
      default: 'Loại bỏ Bận rộn ảo',
      wuxia: 'Trảm Trừ Tạp Niệm',
      pixel: 'Zero Debuff Run',
      retro: 'Lịch trình tinh gọn',
    },
    desc: 'Có ít nhất 3 công việc và 0 giờ Bận rộn ảo / Phản tác dụng.',
    check: (_st, ctx) => ctx && ctx.totalTasks >= 3 && ctx.wastedHours === 0,
  },
  {
    id: 'theme_explorer',
    xp: 20,
    icon: 'palette',
    names: {
      default: 'Nhà sưu tập giao diện',
      wuxia: 'Biến Hóa Đa Đoan',
      pixel: 'Skin Collector',
      retro: 'Đổi màu bìa sổ',
    },
    desc: 'Trải nghiệm chuyển đổi sang ít nhất 2 giao diện khác nhau.',
    check: (st) => (st.themesTried || []).length >= 2,
  },
];

let gamificationState = {
  xp: 0,
  streak: 1,
  lastActiveDate: '',
  tasksCompleted: 0,
  deepWorkCount: 0,
  studyActions: 0,
  unlockedAchievements: [],
  themesTried: ['default'],
};

let studioActiveTab = 'themes';

function loadGamification() {
  try {
    const raw = localStorage.getItem(GAMIFICATION_KEY);
    if (raw) {
      gamificationState = { ...gamificationState, ...JSON.parse(raw) };
    }
  } catch (err) {
    // Keep default state
  }
  updateDailyStreak();
}

function saveGamification() {
  try {
    localStorage.setItem(GAMIFICATION_KEY, JSON.stringify(gamificationState));
  } catch (err) {
    // Ignore storage errors
  }
}

function updateDailyStreak() {
  if (typeof getOffsetDateStr !== 'function') return;
  const today = getOffsetDateStr(0);
  const yesterday = getOffsetDateStr(-1);

  if (!gamificationState.lastActiveDate) {
    gamificationState.lastActiveDate = today;
    gamificationState.streak = 1;
  } else if (gamificationState.lastActiveDate === yesterday) {
    gamificationState.lastActiveDate = today;
    gamificationState.streak = (gamificationState.streak || 0) + 1;
  } else if (gamificationState.lastActiveDate !== today) {
    gamificationState.lastActiveDate = today;
    gamificationState.streak = 1;
  }
  saveGamification();
}

const LEVEL_THRESHOLDS = [0, 60, 140, 260, 420];

const LEVEL_DESCRIPTIONS = [
  'Khởi đầu hành trình tối ưu thời gian và tự học theo mô hình Kano.',
  'Hình thành nhịp học tập đều đặn, bắt đầu tích lũy chuỗi ngày kỷ luật.',
  'Làm chủ bảng Kanban, duy trì phiên Deep Work và ôn tập chủ động.',
  'Tối ưu hiệu suất cao, loại bỏ bận rộn ảo và kiểm soát tốt mục tiêu.',
  'Cấp bậc cao nhất — làm chủ toàn diện 5 phân hệ học tập & cuộc sống.',
];

function getLevelInfo() {
  const xp = gamificationState.xp || 0;
  const thresholds = LEVEL_THRESHOLDS;
  let level = 1;
  for (let i = thresholds.length - 1; i >= 0; i--) {
    if (xp >= thresholds[i]) {
      level = i + 1;
      break;
    }
  }
  const isMaxLevel = level >= thresholds.length;
  const currentFloor = thresholds[level - 1] || 0;
  const nextCeil = isMaxLevel ? thresholds[thresholds.length - 1] : thresholds[level];
  const progressPct = isMaxLevel
    ? 100
    : Math.min(100, Math.max(0, Math.round(((xp - currentFloor) / (nextCeil - currentFloor)) * 100)));

  const pack = typeof getCurrentThemePack === 'function' ? getCurrentThemePack() : { ranks: ['Tân binh'] };
  const rankTitle = pack.ranks[Math.min(level - 1, pack.ranks.length - 1)];

  return { level, xp, currentFloor, nextCeil, isMaxLevel, progressPct, rankTitle, thresholds };
}

function getAchievementDisplayName(def) {
  if (typeof themePrefs !== 'undefined' && themePrefs.roleplayLabels && def.names[activeThemePack]) {
    return def.names[activeThemePack];
  }
  return def.names.default;
}

function recordGamificationEvent(eventType, meta = {}) {
  let xpGain = 0;
  let celebrateText = '';

  if (eventType === 'task_complete') {
    gamificationState.tasksCompleted += 1;
    if (typeof recordDailyMetricAction === 'function') recordDailyMetricAction('tasksCompletedToday', 1);
    xpGain = meta.category === 'attr' ? 30 : meta.category === 'perf' ? 25 : 20;
    celebrateText = getCurrentThemePack().lexicon.doneBanner;
  } else if (eventType === 'deep_work_done') {
    gamificationState.deepWorkCount += 1;
    if (typeof recordDailyMetricAction === 'function') recordDailyMetricAction('focusSessionsToday', 1);
    xpGain = 35;
    celebrateText = activeThemePack === 'wuxia' ? 'Bế Quan Viên Mãn!' : activeThemePack === 'pixel' ? 'FOCUS BUFF COMPLETE!' : 'Hoàn thành Deep Work!';
  } else if (eventType === 'study_log') {
    gamificationState.studyActions += 1;
    if (typeof recordDailyMetricAction === 'function') recordDailyMetricAction('studyActionsToday', 1);
    xpGain = 15;
    celebrateText = activeThemePack === 'wuxia' ? 'Ghi Chép Bí Kíp!' : 'Lưu ghi chép tự học!';
  } else if (eventType === 'study_review') {
    gamificationState.studyActions += 1;
    if (typeof recordDailyMetricAction === 'function') recordDailyMetricAction('studyActionsToday', 1);
    xpGain = 25;
    celebrateText = activeThemePack === 'wuxia' ? 'Ôn Cố Tri Tân!' : activeThemePack === 'pixel' ? 'SKILL UP!' : 'Ôn tập thành công!';
  } else if (eventType === 'weekly_review') {
    xpGain = 50;
    celebrateText = activeThemePack === 'wuxia' ? 'Tổng Kết Công Trạng!' : activeThemePack === 'pixel' ? 'WEEKLY CLEAR!' : 'Chốt tuần thành công!';
  } else if (eventType === 'habit_done') {
    xpGain = 10;
    const dScore = typeof getModuleScore === 'function' ? getModuleScore('discipline') : 0;
    celebrateText = `Kỷ luật ${dScore}/100`;
  } else if (eventType === 'health_goal') {
    xpGain = 25;
    celebrateText = 'Đạt chuẩn Sức khỏe (100/100)!';
  } else if (eventType === 'brain_warmup') {
    if (typeof recordDailyMetricAction === 'function') recordDailyMetricAction('warmupsToday', 1);
    xpGain = 10;
    celebrateText = 'Não đã sẵn sàng học!';
  } else if (eventType === 'theme_switch' && meta.themeId) {
    if (!Array.isArray(gamificationState.themesTried)) gamificationState.themesTried = ['default'];
    if (!gamificationState.themesTried.includes(meta.themeId)) {
      gamificationState.themesTried.push(meta.themeId);
    }
  }

  if (xpGain > 0) {
    gamificationState.xp += xpGain;
    playThemeSfx('complete');
    triggerThemeCelebration(celebrateText, xpGain);
  }

  checkAndUnlockAchievements();
  saveGamification();
  renderGamificationWidgets();
}

function checkAndUnlockAchievements() {
  let totalTasks = 0;
  let wastedHours = 0;
  if (typeof tasks !== 'undefined' && Array.isArray(tasks)) {
    totalTasks = tasks.length;
    tasks.forEach((t) => {
      if (t.category === 'indiff' || t.category === 'rev') {
        wastedHours += Number(t.hours) || 0;
      }
    });
  }

  const ctx = { totalTasks, wastedHours };
  let newlyUnlocked = [];

  ACHIEVEMENT_DEFS.forEach((def) => {
    if (!gamificationState.unlockedAchievements.includes(def.id) && def.check(gamificationState, ctx)) {
      gamificationState.unlockedAchievements.push(def.id);
      gamificationState.xp += def.xp;
      newlyUnlocked.push(def);
    }
  });

  if (newlyUnlocked.length > 0) {
    const first = newlyUnlocked[0];
    setTimeout(() => {
      playThemeSfx('achievement');
      triggerThemeCelebration(`Thành tựu: ${getAchievementDisplayName(first)}`, first.xp);
      if (typeof showToast === 'function') {
        showToast(`Mở khóa thành tựu "${getAchievementDisplayName(first)}" (+${first.xp} điểm)!`);
      }
      renderGamificationWidgets();
      renderThemeStudioModal();
    }, 650);
  }
}

function renderGamificationWidgets() {
  const { level, xp, nextCeil, isMaxLevel, progressPct, rankTitle } = getLevelInfo();

  // Sidebar Mini Level Card
  const rankEl = document.getElementById('sidebarRankTitle');
  const xpEl = document.getElementById('sidebarXpText');
  const xpBar = document.getElementById('sidebarXpBar');
  const streakEl = document.getElementById('sidebarStreakText');

  if (rankEl) rankEl.textContent = `Lv.${level} · ${rankTitle}`;
  if (xpEl) xpEl.textContent = isMaxLevel ? `${xp} XP · Tối đa` : `${xp}/${nextCeil} XP`;
  if (xpBar) xpBar.style.width = `${progressPct}%`;
  if (streakEl) streakEl.textContent = `${gamificationState.streak || 1} ngày`;

  // Current theme labels in the header and sidebar
  const themeName = getCurrentThemePack().name;
  for (const id of ['headerThemeName', 'sidebarThemeName']) {
    const label = document.getElementById(id);
    if (label) label.textContent = themeName;
  }

  const levelModal = document.getElementById('levelRoadmapModal');
  if (levelModal && !levelModal.classList.contains('hidden')) {
    renderLevelModal();
  }
}

// ============================================================================
// LEVEL ROADMAP MODAL
// ============================================================================
function openLevelModal() {
  if (typeof closeSidebar === 'function') closeSidebar();
  const modal = document.getElementById('levelRoadmapModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  renderLevelModal();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeLevelModal() {
  const modal = document.getElementById('levelRoadmapModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function getLevelThemeRewards(levelIndex) {
  if (typeof THEME_ORDER === 'undefined' || typeof THEME_PACKS === 'undefined') return [];
  const minXp = LEVEL_THRESHOLDS[levelIndex] || 0;
  const nextXp = LEVEL_THRESHOLDS[levelIndex + 1];
  return THEME_ORDER.map((id) => THEME_PACKS[id]).filter((pack) => {
    if (!pack || !pack.unlockXp) return false;
    if (levelIndex === 0) return false;
    if (nextXp === undefined) return pack.unlockXp >= minXp;
    return pack.unlockXp >= minXp && pack.unlockXp < nextXp;
  });
}

function renderLevelModal() {
  const bodyEl = document.getElementById('levelRoadmapBody');
  if (!bodyEl) return;

  const { level, xp, nextCeil, isMaxLevel, progressPct, rankTitle, thresholds } = getLevelInfo();
  const pack = typeof getCurrentThemePack === 'function' ? getCurrentThemePack() : { ranks: [] };
  const ranks = Array.isArray(pack.ranks) && pack.ranks.length ? pack.ranks : ['Tân binh Kano'];
  const subEl = document.getElementById('levelModalSubtitle');
  if (subEl) {
    subEl.textContent = isMaxLevel
      ? `Lv.${level} · ${rankTitle} — Đã đạt cấp độ tối đa`
      : `Lv.${level} · ${rankTitle} — Còn ${Math.max(0, nextCeil - xp)} XP để lên Lv.${level + 1}`;
  }

  const unlockedAch = Array.isArray(gamificationState.unlockedAchievements) ? gamificationState.unlockedAchievements : [];
  const nextRankTitle = !isMaxLevel ? ranks[Math.min(level, ranks.length - 1)] : rankTitle;

  const levelsHtml = thresholds
    .map((reqXp, idx) => {
      const lvNum = idx + 1;
      const lvTitle = ranks[Math.min(idx, ranks.length - 1)] || `Cấp ${lvNum}`;
      const desc = LEVEL_DESCRIPTIONS[idx] || '';
      const isCurrent = lvNum === level;
      const isUnlocked = lvNum < level;
      const isLocked = lvNum > level;
      const missingXp = Math.max(0, reqXp - xp);
      const rewards = getLevelThemeRewards(idx);

      const cardCls = isCurrent
        ? 'bg-blue-50/80 border-blue-400 ring-1 ring-blue-400/40'
        : isUnlocked
          ? 'bg-emerald-50/50 border-emerald-200/80'
          : 'bg-slate-50/70 border-slate-200/80 opacity-75';

      const iconBoxCls = isCurrent
        ? 'theme-accent-gradient text-white shadow-xs'
        : isUnlocked
          ? 'bg-emerald-600 text-white'
          : 'bg-slate-200 text-slate-500';

      const statusBadge = isCurrent
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-600 text-white shrink-0">Đang ở cấp này</span>'
        : isUnlocked
          ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 shrink-0">Đã mở khóa</span>'
          : '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-200 text-slate-600 shrink-0"><i data-lucide="lock" class="w-3 h-3"></i>Đã khóa</span>';

      const rewardHtml = rewards.length
        ? `<div class="mt-2 flex flex-wrap items-center gap-1.5">
            ${rewards
              .map(
                (r) =>
                  `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                    isLocked ? 'bg-slate-200/80 text-slate-600' : 'bg-indigo-100 text-indigo-800'
                  }"><i data-lucide="palette" class="w-3 h-3"></i>Mở giao diện: ${escapeHtml(r.name)} (${r.unlockXp} XP)</span>`
              )
              .join('')}
          </div>`
        : '';

      return `
        <div class="rounded-2xl border p-3.5 transition ${cardCls}">
          <div class="flex items-start gap-3">
            <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 font-extrabold text-xs ${iconBoxCls}">
              ${isLocked ? '<i data-lucide="lock" class="w-4 h-4"></i>' : isUnlocked ? '<i data-lucide="check" class="w-4 h-4"></i>' : `Lv.${lvNum}`}
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center justify-between gap-1.5">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="text-xs font-extrabold ${isLocked ? 'text-slate-500' : 'text-slate-900'}">Lv.${lvNum} · ${escapeHtml(lvTitle)}</span>
                </div>
                ${statusBadge}
              </div>
              <p class="text-xs text-slate-500 mt-1 leading-relaxed">${escapeHtml(desc)}</p>
              <div class="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span class="px-2 py-0.5 rounded-md bg-white/80 border border-slate-200/80 text-slate-700 tabular-nums">Mốc: ${reqXp} XP</span>
                ${
                  isLocked
                    ? `<span class="text-amber-700 font-bold tabular-nums">Cần thêm ${missingXp} XP để mở khóa</span>`
                    : isCurrent && !isMaxLevel
                      ? `<span class="text-blue-700 font-bold tabular-nums">Tiến độ lên Lv.${lvNum + 1}: ${progressPct}%</span>`
                      : ''
                }
              </div>
              ${rewardHtml}
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  const achievementsHtml = ACHIEVEMENT_DEFS.map((def) => {
    const done = unlockedAch.includes(def.id);
    return `
      <div class="rounded-xl border p-2.5 flex items-start gap-2.5 ${
        done ? 'bg-emerald-50/50 border-emerald-200/80' : 'bg-slate-50/70 border-slate-200/80 opacity-75'
      }">
        <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
          done ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'
        }">
          <i data-lucide="${done ? def.icon : 'lock'}" class="w-4 h-4"></i>
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-1.5">
            <span class="text-xs font-bold text-slate-800 truncate">${escapeHtml(getAchievementDisplayName(def))}</span>
            <span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md shrink-0 ${
              done ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
            }">+${def.xp} XP</span>
          </div>
          <p class="text-[11px] text-slate-500 mt-0.5 leading-snug">${escapeHtml(def.desc)}</p>
        </div>
      </div>
    `;
  }).join('');

  bodyEl.innerHTML = `
    <!-- Current Level Hero -->
    <div class="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-11 h-11 rounded-xl theme-accent-gradient flex items-center justify-center text-white font-extrabold text-sm shadow-sm shrink-0">
            Lv.${level}
          </div>
          <div class="min-w-0">
            <div class="text-sm sm:text-base font-extrabold text-slate-900 truncate">${escapeHtml(rankTitle)}</div>
            <div class="text-xs font-semibold text-slate-500 tabular-nums">
              Tổng tích lũy: <strong class="text-slate-800">${xp} XP</strong> · Chuỗi <strong class="text-amber-600">${gamificationState.streak || 1} ngày</strong>
            </div>
          </div>
        </div>
        <span class="px-2.5 py-1 rounded-xl text-xs font-extrabold tabular-nums ${
          isMaxLevel ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'
        }">
          ${isMaxLevel ? 'Cấp tối đa' : `${xp} / ${nextCeil} XP`}
        </span>
      </div>

      <div>
        <div class="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
          <div class="h-full bg-amber-400 rounded-full transition-all duration-300" style="width:${progressPct}%"></div>
        </div>
        <div class="flex items-center justify-between text-[11px] font-semibold text-slate-500 mt-1.5">
          <span>${isMaxLevel ? 'Bạn đã mở khóa toàn bộ cấp độ hiện có!' : `Tiếp theo: Lv.${level + 1} · ${escapeHtml(nextRankTitle)}`}</span>
          <span class="tabular-nums font-bold">${progressPct}%</span>
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
        <div class="rounded-xl bg-white border border-slate-200/80 p-2.5 text-center">
          <div class="text-sm font-extrabold text-slate-900 tabular-nums">${gamificationState.tasksCompleted || 0}</div>
          <div class="text-[10px] font-semibold text-slate-500">Việc đã xong</div>
        </div>
        <div class="rounded-xl bg-white border border-slate-200/80 p-2.5 text-center">
          <div class="text-sm font-extrabold text-slate-900 tabular-nums">${gamificationState.deepWorkCount || 0}</div>
          <div class="text-[10px] font-semibold text-slate-500">Phiên Deep Work</div>
        </div>
        <div class="rounded-xl bg-white border border-slate-200/80 p-2.5 text-center">
          <div class="text-sm font-extrabold text-slate-900 tabular-nums">${gamificationState.studyActions || 0}</div>
          <div class="text-[10px] font-semibold text-slate-500">Lượt tự học</div>
        </div>
        <div class="rounded-xl bg-white border border-slate-200/80 p-2.5 text-center">
          <div class="text-sm font-extrabold text-slate-900 tabular-nums">${unlockedAch.length}/${ACHIEVEMENT_DEFS.length}</div>
          <div class="text-[10px] font-semibold text-slate-500">Thành tựu</div>
        </div>
      </div>
    </div>

    <!-- All Levels Roadmap -->
    <div class="space-y-2.5">
      <div class="flex items-center justify-between">
        <h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Lộ trình các Level (1 → ${thresholds.length})</h4>
        <span class="text-[11px] font-semibold text-slate-400">Đã mở ${level}/${thresholds.length}</span>
      </div>
      <div class="space-y-2">
        ${levelsHtml}
      </div>
    </div>

    <!-- How to earn XP -->
    <div class="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-2">
      <h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Cách tích lũy XP để mở khóa Level</h4>
      <div class="flex flex-wrap gap-1.5 text-[11px] font-semibold text-slate-700">
        <span class="px-2.5 py-1 rounded-lg bg-white border border-slate-200/80">Hoàn thành việc: <strong>+20~30 XP</strong></span>
        <span class="px-2.5 py-1 rounded-lg bg-white border border-slate-200/80">Phiên Deep Work: <strong>+35 XP</strong></span>
        <span class="px-2.5 py-1 rounded-lg bg-white border border-slate-200/80">Ôn tập tự học: <strong>+15~25 XP</strong></span>
        <span class="px-2.5 py-1 rounded-lg bg-white border border-slate-200/80">Chốt tuần: <strong>+50 XP</strong></span>
        <span class="px-2.5 py-1 rounded-lg bg-white border border-slate-200/80">Đạt chuẩn sức khỏe: <strong>+25 XP</strong></span>
        <span class="px-2.5 py-1 rounded-lg bg-white border border-slate-200/80">Thói quen / Khởi động não: <strong>+10 XP</strong></span>
      </div>
    </div>

    <!-- Achievements -->
    <div class="space-y-2">
      <h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Thành tựu thưởng XP (${unlockedAch.length}/${ACHIEVEMENT_DEFS.length})</h4>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        ${achievementsHtml}
      </div>
    </div>
  `;

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

// ============================================================================
// THEME STUDIO MODAL
// ============================================================================
function openThemeStudioModal() {
  if (typeof closeSidebar === 'function') closeSidebar();
  const modal = document.getElementById('themeStudioModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  renderThemeStudioModal();
  lucide.createIcons();
}

function closeThemeStudioModal() {
  const modal = document.getElementById('themeStudioModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function selectThemeFromStudio(themeId) {
  if (typeof window.isKanoProTheme === 'function' && window.isKanoProTheme(themeId)) {
    const proOk = typeof window.isKanoProActive === 'function' && window.isKanoProActive();
    if (!proOk) {
      if (typeof window.openProUpgradeModal === 'function') {
        window.openProUpgradeModal({ reason: themeId });
      }
      return;
    }
  }
  if (!isThemeUnlocked(themeId)) {
    const pack = THEME_PACKS[themeId];
    if (typeof showToast === 'function') {
      showToast(`Cần ${pack.unlockXp} điểm tích lũy để mở "${pack.name}" — hoặc bật "Mở khóa tự do" bên dưới!`);
    }
    return;
  }
  applyThemePack(themeId, false);
  recordGamificationEvent('theme_switch', { themeId });
}

function renderThemeStudioModal() {
  const bodyEl = document.getElementById('themeStudioBody');
  if (!bodyEl) return;
  const focusedPreference = bodyEl.contains(document.activeElement) ? document.activeElement.dataset.themePreference : '';

  const cardsHtml = THEME_ORDER.map((tid) => {
    const pack = THEME_PACKS[tid];
    const active = activeThemePack === tid;
    const unlocked = isThemeUnlocked(tid);

    return `
      <button type="button" onclick="selectThemeFromStudio('${tid}')" aria-pressed="${active}"
        class="theme-studio-option text-left p-3 rounded-2xl border transition flex flex-col justify-between gap-2.5 ${unlocked ? '' : 'border-dashed'}">
        <div class="w-full h-14 rounded-xl border border-black/10 p-2 flex items-end justify-between relative overflow-hidden" style="background:${pack.previewBg}">
          <span class="w-7 h-7 rounded-lg flex items-center justify-center text-white shadow-sm" style="background:${pack.previewAccent}">
            ${getThemeBrandIconSvg(tid)}
          </span>
          ${
            active
              ? '<span class="theme-studio-active-label px-2 py-0.5 rounded-full text-[10px] font-extrabold">Đang dùng</span>'
              : !unlocked && typeof window.isKanoProTheme === 'function' && window.isKanoProTheme(tid)
              ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold flex items-center gap-1 shadow-xs" style="background:linear-gradient(135deg,#fde68a 0%,#f59e0b 100%);color:#451a03;"><i data-lucide="crown" class="w-2.5 h-2.5"></i>PRO</span>`
              : !unlocked
              ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-900/80 text-white flex items-center gap-1"><i data-lucide="lock" class="w-2.5 h-2.5"></i>${pack.unlockXp} điểm</span>`
              : ''
          }
        </div>
        <div>
          <div class="text-xs sm:text-sm font-extrabold text-slate-900">${pack.name}</div>
          <p class="text-[11px] text-slate-500 leading-snug mt-0.5">${pack.tagline}</p>
        </div>
      </button>
    `;
  }).join('');

  const curSeasonMode = themePrefs.seasonMode;
  const curSeasonIntensity = themePrefs.seasonIntensity;
  const seasonOptions = [
    { id: 'auto', icon: '✨', label: 'Tự động', sub: 'Theo tháng' },
    { id: 'spring', icon: '🌸', label: 'Xuân', sub: 'Hoa rơi' },
    { id: 'summer', icon: '☀️', label: 'Hạ', sub: 'Nắng biển' },
    { id: 'autumn', icon: '🍁', label: 'Thu', sub: 'Lá phong' },
    { id: 'winter', icon: '❄️', label: 'Đông', sub: 'Tuyết rơi' },
    { id: 'off', icon: '🚫', label: 'Tắt', sub: 'Không hiệu ứng' },
  ];
  const seasonBtnsHtml = seasonOptions
    .map(
      (s) => `
      <button type="button" onclick="setSeasonalMode('${s.id}')" aria-pressed="${curSeasonMode === s.id}"
        class="theme-studio-option p-2 rounded-xl border text-center transition">
        <div class="text-base leading-none">${s.icon}</div>
        <div class="text-[11px] font-extrabold mt-1">${s.label}</div>
        <div class="text-[9.5px] text-slate-400 truncate">${s.sub}</div>
      </button>
    `
    )
    .join('');

  const intensityBtnsHtml = [
    { id: 'light', label: 'Nhẹ' },
    { id: 'medium', label: 'Vừa' },
    { id: 'vivid', label: 'Đậm' },
  ]
    .map(
      (lv) => `
      <button type="button" onclick="setSeasonalIntensity('${lv.id}')" aria-pressed="${curSeasonIntensity === lv.id}"
        class="theme-studio-option px-2.5 py-1 rounded-lg border text-[11px] font-bold transition">
        ${lv.label}
      </button>
    `
    )
    .join('');

  const preferences = [
    { id: 'roleplayLabels', icon: 'languages', label: 'Ngôn ngữ nhập vai', checked: themePrefs.roleplayLabels },
    { id: 'soundEnabled', icon: 'volume-2', label: 'Âm thanh hiệu ứng', checked: themePrefs.soundEnabled },
    { id: 'fxEnabled', icon: 'party-popper', label: 'Hiệu ứng ăn mừng', checked: themePrefs.fxEnabled },
    { id: 'unlockAllFree', icon: 'lock-open', label: `Mở khóa tự do ${THEME_ORDER.length} theme`, checked: themePrefs.unlockAllFree },
    { id: 'themePack', icon: 'palette', label: 'Bật giao diện tùy chọn', checked: activeThemePack !== 'default', action: 'toggleThemePack()' },
    { id: 'seasonMode', icon: 'sparkles', label: 'Hiệu ứng 4 Mùa', checked: curSeasonMode !== 'off', action: 'toggleSeasonalEffects()' },
  ];
  const preferencesHtml = preferences.map(({ id, icon, label, checked, action }) => `
    <label data-season-surface class="theme-studio-option theme-studio-preference flex items-center justify-between gap-2 p-2.5 rounded-xl border cursor-pointer">
      <span class="flex min-w-0 items-center gap-2 font-semibold">
        <i data-lucide="${icon}" class="w-4 h-4 shrink-0" aria-hidden="true"></i>
        ${label}
      </span>
      <input type="checkbox" role="switch" class="sr-only" data-theme-preference="${id}" ${checked ? 'checked' : ''}
        onchange="${action || `toggleThemePref('${id}')`}" />
      <span class="theme-studio-switch" aria-hidden="true"></span>
    </label>`).join('');

  bodyEl.innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mb-4">
      ${cardsHtml}
    </div>

    <!-- 4-Season Atmospheric Effects Picker -->
    <div class="ds-subtle p-3.5 rounded-2xl border space-y-2.5 mb-3.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
          <i data-lucide="sparkles" class="w-4 h-4 text-blue-600"></i>
          <span>Hiệu ứng 4 Mùa (Xuân · Hạ · Thu · Đông)</span>
        </div>
        <div class="flex items-center gap-1">
          <span class="text-[10.5px] font-semibold text-slate-400 mr-1">Cường độ:</span>
          ${intensityBtnsHtml}
        </div>
      </div>
      <div class="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
        ${seasonBtnsHtml}
      </div>
    </div>

    <div class="ds-subtle p-3.5 rounded-2xl border space-y-2.5">
      <div class="text-xs font-bold">Tùy chỉnh trải nghiệm (giữ nguyên vị trí nút bấm)</div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        ${preferencesHtml}
      </div>
    </div>
  `;

  lucide.createIcons();
  if (focusedPreference) {
    bodyEl.querySelector(`[data-theme-preference="${focusedPreference}"]`)?.focus({ preventScroll: true });
  }
}
