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

function getLevelInfo() {
  const xp = gamificationState.xp || 0;
  // Level thresholds: 0, 60, 140, 260, 420
  const thresholds = [0, 60, 140, 260, 420];
  let level = 1;
  for (let i = thresholds.length - 1; i >= 0; i--) {
    if (xp >= thresholds[i]) {
      level = i + 1;
      break;
    }
  }
  const currentFloor = thresholds[level - 1] || 0;
  const nextCeil = thresholds[level] || currentFloor + 200;
  const progressPct = Math.min(100, Math.round(((xp - currentFloor) / (nextCeil - currentFloor)) * 100));

  const pack = typeof getCurrentThemePack === 'function' ? getCurrentThemePack() : { ranks: ['Tân binh'] };
  const rankTitle = pack.ranks[Math.min(level - 1, pack.ranks.length - 1)];

  return { level, xp, nextCeil, progressPct, rankTitle };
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
  const { level, xp, nextCeil, progressPct, rankTitle } = getLevelInfo();

  // Sidebar Mini Level Card
  const rankEl = document.getElementById('sidebarRankTitle');
  const xpEl = document.getElementById('sidebarXpText');
  const xpBar = document.getElementById('sidebarXpBar');
  const streakEl = document.getElementById('sidebarStreakText');

  if (rankEl) rankEl.textContent = `Lv.${level} · ${rankTitle}`;
  const overallScore = typeof computeHexagonStats === 'function' ? computeHexagonStats().overall : null;
  if (xpEl) xpEl.textContent = overallScore !== null ? `Lục giác: ${overallScore}/100 điểm` : `${xp}/${nextCeil} điểm`;
  if (xpBar) xpBar.style.width = `${overallScore !== null ? overallScore : progressPct}%`;
  if (streakEl) streakEl.textContent = `${gamificationState.streak || 1} ngày`;

  // Current theme labels in the header and sidebar
  const themeName = getCurrentThemePack().name;
  for (const id of ['headerThemeName', 'sidebarThemeName']) {
    const label = document.getElementById(id);
    if (label) label.textContent = themeName;
  }
}

// ============================================================================
// THEME STUDIO MODAL (DEDICATED TO 10 THEMES — ACHIEVEMENTS LIVE IN REVIEW TAB)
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

  const cardsHtml = THEME_ORDER.map((tid) => {
    const pack = THEME_PACKS[tid];
    const active = activeThemePack === tid;
    const unlocked = isThemeUnlocked(tid);

    return `
      <button type="button" onclick="selectThemeFromStudio('${tid}')"
        class="text-left p-3 rounded-2xl border-2 transition flex flex-col justify-between gap-2.5 ${
          active
            ? 'border-blue-600 ring-2 ring-blue-500/20 bg-blue-50/40'
            : unlocked
            ? 'border-slate-200 hover:border-blue-400 bg-white'
            : 'border-dashed border-slate-300 bg-slate-50 opacity-80'
        }">
        <div class="w-full h-14 rounded-xl border border-black/10 p-2 flex items-end justify-between relative overflow-hidden" style="background:${pack.previewBg}">
          <span class="w-7 h-7 rounded-lg flex items-center justify-center text-white shadow-sm" style="background:${pack.previewAccent}">
            ${getThemeBrandIconSvg(tid)}
          </span>
          ${
            active
              ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-600 text-white">Đang dùng</span>'
              : !unlocked
              ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-900/80 text-white flex items-center gap-1"><i data-lucide="lock" class="w-2.5 h-2.5"></i>${pack.unlockXp} điểm</span>`
              : tid === 'default'
              ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/90 text-slate-700">Mặc định</span>'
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

  const curSeasonMode = (themePrefs && themePrefs.seasonMode) || 'auto';
  const curSeasonIntensity = (themePrefs && themePrefs.seasonIntensity) || 'medium';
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
      <button type="button" onclick="setSeasonalMode('${s.id}')"
        class="p-2 rounded-xl border text-center transition ${
          curSeasonMode === s.id
            ? 'border-blue-600 bg-blue-50 text-blue-800 ring-2 ring-blue-500/20'
            : 'border-slate-200 bg-white hover:border-blue-300 text-slate-700'
        }">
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
      <button type="button" onclick="setSeasonalIntensity('${lv.id}')"
        class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
          curSeasonIntensity === lv.id ? 'bg-blue-600 text-white shadow-xs' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
        }">
        ${lv.label}
      </button>
    `
    )
    .join('');

  bodyEl.innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mb-4">
      ${cardsHtml}
    </div>

    <!-- 4-Season Atmospheric Effects Picker -->
    <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5 mb-3.5">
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

    <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
      <div class="text-xs font-bold text-slate-700">Tùy chỉnh trải nghiệm (giữ nguyên vị trí nút bấm)</div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        <label class="flex items-center justify-between gap-2 p-2 rounded-xl bg-white border border-slate-200/70 cursor-pointer">
          <span class="font-semibold text-slate-700">Ngôn ngữ nhập vai</span>
          <input type="checkbox" ${themePrefs.roleplayLabels ? 'checked' : ''} onchange="toggleThemePref('roleplayLabels')" class="w-4 h-4 rounded text-blue-600" />
        </label>
        <label class="flex items-center justify-between gap-2 p-2 rounded-xl bg-white border border-slate-200/70 cursor-pointer">
          <span class="font-semibold text-slate-700">Âm thanh hiệu ứng</span>
          <input type="checkbox" ${themePrefs.soundEnabled ? 'checked' : ''} onchange="toggleThemePref('soundEnabled')" class="w-4 h-4 rounded text-blue-600" />
        </label>
        <label class="flex items-center justify-between gap-2 p-2 rounded-xl bg-white border border-slate-200/70 cursor-pointer">
          <span class="font-semibold text-slate-700">Hiệu ứng ăn mừng</span>
          <input type="checkbox" ${themePrefs.fxEnabled ? 'checked' : ''} onchange="toggleThemePref('fxEnabled')" class="w-4 h-4 rounded text-blue-600" />
        </label>
        <label class="flex items-center justify-between gap-2 p-2 rounded-xl bg-white border border-slate-200/70 cursor-pointer">
          <span class="font-semibold text-slate-700">Mở khóa tự do 12 theme</span>
          <input type="checkbox" ${themePrefs.unlockAllFree ? 'checked' : ''} onchange="toggleThemePref('unlockAllFree')" class="w-4 h-4 rounded text-blue-600" />
        </label>
      </div>
    </div>
  `;

  lucide.createIcons();
}
