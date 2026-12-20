// ============================================================================
// KANO SINH VIÊN — STUDENT PROFILE, DUAL-LAYER HEXAGON RADAR & DAILY METRICS
// Features:
// 1. Editable Profile Info & Avatar
// 2. 6-Question Self-Assessment (Baseline Layer) vs Live Action Layer Radar
// 3. Smart Weakest-Axis Coaching Tip
// 4. Real-Time Daily Metrics (Study Time, Focus, Water, Sleep, Exercise, App Usage)
// ============================================================================

const PROFILE_KEY = 'kano_sv_profile_v1';
const PROFILE_PROGRESS_KEY = 'kano_sv_profile_progress_v1';
const DAILY_METRICS_KEY = 'kano_sv_daily_metrics_v1';
const HEX_HUD_KEY = 'kano_sv_hex_hud_v1';

let isHexHudEnabled = true;

let userProfile = {
  name: 'Sinh viên Kano',
  major: 'Công nghệ thông tin',
  year: 'Năm 2',
  motto: 'Kỷ luật 40-40-20 mỗi ngày — Tích lũy hôm nay, bứt phá ngày mai.',
  avatarEmoji: '🎓',
  baselineScores: { time: 60, study: 60, health: 60, finance: 60, discipline: 60, focus: 60 }, // { time, study, health, finance, discipline, focus } (0..100)
};

let dailyMetrics = {
  date: '',
  appUsageSeconds: 0,
  studyMinutes: 0,
  focusSessionsToday: 0,
};

let profileRadarChart = null;
let supportProgressCharts = [];
let profileProgressReady = false;
let profileModalMode = 'view'; // 'view' | 'edit' | 'assess' | 'axes'

const AVATAR_OPTIONS = ['🎓', '🚀', '⚔️', '🐉', '🧠', '💻', '📚', '🔥', '🌿', '⭐'];

const ASSESSMENT_QUESTIONS = [
  {
    key: 'time',
    question: 'Bạn có thường xuyên lên kế hoạch 40-40-20 và tránh trì hoãn deadline không?',
  },
  {
    key: 'study',
    question: 'Bạn có chủ động tự nhớ lại (Active Recall / Feynman) thay vì chỉ đọc lướt slide không?',
  },
  {
    key: 'health',
    question: 'Bạn có duy trì ngủ đủ 7–8h, uống đủ nước và vận động đều đặn mỗi ngày không?',
  },
  {
    key: 'finance',
    question: 'Bạn có kiểm soát chi tiêu trong hạn mức và dành tiền cho học tập / dự phòng không?',
  },
  {
    key: 'discipline',
    question: 'Bạn có giữ được chuỗi thói quen tích cực ngay cả những ngày mệt hoặc lười không?',
  },
  {
    key: 'focus',
    question: 'Bạn có thể tập trung liên tục 25–50 phút không chạm vào điện thoại / mạng xã hội không?',
  },
];

function getProfileCustomAxes(includeArchived = false) {
  const axes = userProfile.customAxes;
  return Array.isArray(axes) ? axes.filter((axis) =>
    typeof axis?.key === 'string' && /^custom-[a-z0-9-]+$/.test(axis.key) &&
    typeof axis.label === 'string' && axis.label.trim() &&
    (includeArchived || !axis.archived)
  ) : [];
}

function resolveProfileAxisLabel(key, fallback) {
  const label = userProfile.axisLabels?.[key];
  return typeof label === 'string' && label.trim() ? label.trim() : fallback;
}

function getProfileAssessmentQuestions() {
  return [
    ...ASSESSMENT_QUESTIONS.filter(({ key }) => !userProfile.hiddenAxes?.includes(key))
      .map(({ key, question }) => ({
        key,
        label: resolveProfileAxisLabel(key, getThemeAxisLabel(key)),
        question: getThemeAssessmentCopy(key, question),
      })),
    ...getProfileCustomAxes().map(({ key, label, question }) => ({
      key,
      label,
      question: typeof question === 'string' && question.trim()
        ? question.trim()
        : 'Bạn đánh giá mức hiện tại của mình ở chỉ số này là bao nhiêu?',
    })),
  ];
}

function getProfileBaselineScore(key, fallback = 60) {
  const score = userProfile.baselineScores?.[key];
  return score != null && Number.isFinite(Number(score))
    ? Math.max(0, Math.min(100, Number(score)))
    : fallback;
}

// ============================================================================
// PERSISTENCE & LIVE DAILY TRACKERS (App Usage + Study Time)
// ============================================================================
function loadUserProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) userProfile = { ...userProfile, ...JSON.parse(raw) };
  } catch (e) {}
  if (!userProfile.baselineScores || typeof userProfile.baselineScores !== 'object') {
    userProfile.baselineScores = { time: 60, study: 60, health: 60, finance: 60, discipline: 60, focus: 60 };
  }
  if (typeof syncDailyLogHexGroups === 'function') syncDailyLogHexGroups();

  const today = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '';
  try {
    const rawM = localStorage.getItem(DAILY_METRICS_KEY);
    if (rawM) {
      const parsed = JSON.parse(rawM);
      if (parsed.date === today) {
        dailyMetrics = {
          date: today,
          appUsageSeconds: parsed.appUsageSeconds || 0,
          studyMinutes: parsed.studyMinutes || 0,
          focusSessionsToday: parsed.focusSessionsToday || 0,
          tasksCompletedToday: parsed.tasksCompletedToday || 0,
          studyActionsToday: parsed.studyActionsToday || 0,
          warmupsToday: parsed.warmupsToday || 0,
        };
      } else {
        dailyMetrics = createEmptyDailyMetrics(today);
      }
    } else {
      dailyMetrics = createEmptyDailyMetrics(today);
    }
  } catch (e) {
    dailyMetrics = createEmptyDailyMetrics(today);
  }

  try {
    const rawHud = localStorage.getItem(HEX_HUD_KEY);
    isHexHudEnabled = rawHud === null ? true : rawHud === '1';
  } catch (e) {
    isHexHudEnabled = true;
  }

  updateProfileHeaderChips();
  startDailyUsageTracker();
  profileProgressReady = true;
  renderFloatingHexHud();
}

function toggleFloatingHexHud() {
  isHexHudEnabled = !isHexHudEnabled;
  try { localStorage.setItem(HEX_HUD_KEY, isHexHudEnabled ? '1' : '0'); } catch (e) {}
  renderFloatingHexHud();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  if (typeof showToast === 'function') {
    showToast(isHexHudEnabled ? 'Đã bật Sơ đồ Lục giác nổi theo dõi ngày' : 'Đã tắt Sơ đồ Lục giác nổi');
  }
}

function getProfileRadarPalette() {
  const theme = getComputedStyle(document.documentElement);
  const dark = isDarkMode();
  const rgb = (hex) => (hex.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i)?.slice(1) || ['25', '63', 'eb'])
    .map((channel) => parseInt(channel, 16));
  const accent = rgb(theme.getPropertyValue('--theme-accent').trim());
  const ink = rgb(theme.getPropertyValue('--text-primary').trim());
  const tone = accent.map((channel, index) => Math.round(channel * 0.65 + ink[index] * 0.35));
  return {
    dark,
    stroke: `rgb(${tone.join(', ')})`,
    fill: `rgba(${tone.join(', ')}, ${dark ? 0.26 : 0.18})`,
    surface: theme.getPropertyValue('--bg-surface').trim(),
  };
}

function renderFloatingHexHud() {
  const hud = document.getElementById('floatingHexHud');
  const headerToggle = document.getElementById('headerHexHudToggle');
  const sidebarToggle = document.getElementById('sidebarHexHudToggleBtn');
  const sidebarBadge = document.getElementById('sidebarHexHudBadge');

  const expanded = String(isHexHudEnabled);
  const action = isHexHudEnabled ? 'Tắt sơ đồ lục giác nổi' : 'Bật sơ đồ lục giác nổi';
  if (headerToggle) {
    headerToggle.title = action;
    headerToggle.setAttribute('aria-label', action);
    headerToggle.setAttribute('aria-expanded', expanded);
    for (const className of ['bg-blue-600', 'hover:bg-blue-700', 'text-white', 'shadow-sm']) {
      headerToggle.classList.toggle(className, isHexHudEnabled);
    }
    for (const className of ['bg-slate-100', 'hover:bg-slate-200', 'text-slate-600']) {
      headerToggle.classList.toggle(className, !isHexHudEnabled);
    }
    for (const className of ['bg-blue-50', 'hover:bg-blue-100', 'text-blue-600', 'border', 'border-blue-200/80']) {
      headerToggle.classList.remove(className);
    }
  }
  if (sidebarToggle) {
    sidebarToggle.title = action;
    sidebarToggle.setAttribute('aria-label', action);
    sidebarToggle.setAttribute('aria-expanded', expanded);
  }
  if (sidebarBadge) {
    sidebarBadge.textContent = isHexHudEnabled ? 'Đang bật' : 'Đang tắt';
    sidebarBadge.className = isHexHudEnabled
      ? 'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-blue-600 text-white shrink-0'
      : 'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-200 text-slate-600 shrink-0';
  }

  if (!hud) return;
  if (!isHexHudEnabled) {
    hud.classList.add('hidden');
    return;
  }

  const wasHidden = hud.classList.contains('hidden') || !hud.innerHTML.trim();
  hud.classList.remove('hidden');
  const { axes, overall } = computeHexagonStats();
  const { stroke: accent, fill, surface: centerFill } = getProfileRadarPalette();

  const cx = 56;
  const cy = 56;
  const maxR = 36;

  const getPt = (idx, ratio) => {
    const angle = (-Math.PI / 2) + (idx * Math.PI * 2) / axes.length;
    return [
      (cx + Math.cos(angle) * maxR * ratio).toFixed(1),
      (cy + Math.sin(angle) * maxR * ratio).toFixed(1),
    ];
  };

  const ringPoints = (ratio) => axes.map((_, i) => getPt(i, ratio).join(',')).join(' ');
  const hasAnyScore = axes.some((a) => (Number(a.score) || 0) > 0);
  const dataCoords = axes.map((a, i) => {
    const ratio = Math.max(0, Math.min(1, (Number(a.score) || 0) / 100));
    return { pt: getPt(i, ratio), score: Number(a.score) || 0, label: a.label };
  });
  const dataPoints = dataCoords.map((d) => d.pt.join(',')).join(' ');

  // Self-Assessment Baseline Polygon (Khung tự đánh giá — dashed amber, always shown with default 60 fallback)
  const basePoints = axes.map((axis, index) => {
    const score = getProfileBaselineScore(axis.key, 60);
    return getPt(index, score / 100);
  });
  const baselinePolygonHtml = basePoints.length >= 3
    ? `<polygon points="${basePoints.map((pt) => pt.join(',')).join(' ')}" fill="#f59e0b" fill-opacity="0.09" stroke="#f59e0b" stroke-opacity="0.85" stroke-width="1.35" stroke-dasharray="3 2.2" stroke-linejoin="round" />`
    : basePoints.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2" fill="#f59e0b" />`).join('');

  const spokes = axes.map((_, i) => {
    const [x, y] = getPt(i, 1);
    return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="currentColor" stroke-opacity="0.18" stroke-width="1" />`;
  }).join('');

  // Draw crisp radial spikes & vertex dots for axes with score > 0 (so even 1-2 active axes render accurately)
  const activeSpikesAndDots = dataCoords
    .map((d) => {
      if (d.score <= 0) return '';
      const [x, y] = d.pt;
      return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${accent}" stroke-opacity="0.55" stroke-width="1.6" />
        <circle cx="${x}" cy="${y}" r="2.6" fill="${accent}" stroke="${centerFill}" stroke-width="1" />`;
    })
    .join('');

  const shortLabels =
    typeof getThemeAxisShortLabels === 'function'
      ? getThemeAxisShortLabels()
      : ['TG', 'TH', 'SK', 'TC', 'KL', 'TT'];
  const labelNodes = axes
    .map((axis, i) => {
      const compact = (label) => label.trim().split(/\s+/).map((word) => word[0]).join('').slice(0, 3).toLocaleUpperCase('vi');
      const shortLabel = shortLabels[ASSESSMENT_QUESTIONS.findIndex(({ key }) => key === axis.key)];
      const lbl = resolveProfileAxisLabel(axis.key, '') || !shortLabel ? compact(axis.label) : shortLabel;
      const [x, y] = getPt(i, 1.28);
      const sc = dataCoords[i] ? dataCoords[i].score : 0;
      return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="7.5" font-weight="800" fill="${sc > 0 ? accent : 'currentColor'}" opacity="${sc > 0 ? '0.95' : '0.55'}">${escapeHtml(lbl)}</text>`;
    })
    .join('');

  const detailTip = axes.map((a) => `${a.label}: ${a.score}/100`).join(' · ');

  hud.innerHTML = `
    <div class="hover-card relative bg-white border border-slate-200/80 rounded-2xl p-2 shadow-lg cursor-grab active:cursor-grabbing touch-none select-none"
      onclick="if (document.getElementById('floatingHexHud')?.dataset.justDragged === '1') return; openProfileRadar();"
      title="Sơ đồ năng lực hôm nay (${overall}/100) — ${escapeHtml(detailTip)} — Kéo để di chuyển, bấm để mở Hồ sơ">
      <button type="button" onclick="event.stopPropagation(); toggleFloatingHexHud();"
        title="Tắt sơ đồ lục giác nổi" aria-label="Tắt sơ đồ lục giác nổi"
        class="hover-reveal-inline hex-hud-close absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full border text-[10px] font-bold flex items-center justify-center shadow-xs transition">
        ×
      </button>
      ${!axes.length ? '<div class="px-2 py-3 text-xs font-semibold text-slate-600">Chưa có chỉ số</div>' : `
      <svg viewBox="0 0 112 112" class="w-24 h-24 sm:w-28 sm:h-28 text-slate-600 pointer-events-none">
        <polygon points="${ringPoints(1)}" fill="none" stroke="currentColor" stroke-opacity="0.20" stroke-width="1" />
        <polygon points="${ringPoints(0.66)}" fill="none" stroke="currentColor" stroke-opacity="0.14" stroke-width="0.9" />
        <polygon points="${ringPoints(0.33)}" fill="none" stroke="currentColor" stroke-opacity="0.11" stroke-width="0.8" />
        ${spokes}
        ${baselinePolygonHtml}
        ${hasAnyScore ? `<polygon points="${dataPoints}" fill="${fill}" stroke="${accent}" stroke-width="1.8" stroke-linejoin="round" />` : ''}
        ${activeSpikesAndDots}
        ${labelNodes}
      </svg>`}
    </div>
  `;

  if (typeof initDraggableHexHud === 'function') initDraggableHexHud();
  if (wasHidden && typeof positionFloatingHexHud === 'function') {
    requestAnimationFrame(() => positionFloatingHexHud(false));
  }
}

function saveUserProfile() {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(userProfile)); } catch (e) {}
  if (typeof syncDailyLogHexGroups === 'function') syncDailyLogHexGroups();
  updateProfileHeaderChips();
}

function saveDailyMetrics() {
  try { localStorage.setItem(DAILY_METRICS_KEY, JSON.stringify(dailyMetrics)); } catch (e) {}
}

function createEmptyDailyMetrics(todayStr) {
  return {
    date: todayStr || '',
    appUsageSeconds: 0,
    studyMinutes: 0,
    focusSessionsToday: 0,
    tasksCompletedToday: 0,
    studyActionsToday: 0,
    warmupsToday: 0,
  };
}

function ensureDailyMetricsToday() {
  const today = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '';
  const metricsChanged = dailyMetrics.date !== today;
  const healthChanged = typeof ensureHealthToday === 'function' && ensureHealthToday(today);
  if (metricsChanged) {
    dailyMetrics = createEmptyDailyMetrics(today);
    saveDailyMetrics();
  }
  if (healthChanged && document.getElementById('tab-health')?.classList.contains('hidden') === false) renderHealthTab();
  if (metricsChanged || healthChanged) {
    if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
  }
  if (metricsChanged) {
    const supportProgress = document.querySelector('#supportDialog[open] .support-progress[open]');
    if (supportProgress) renderSupportProgress(supportProgress);
  }
  return today;
}

function recordDailyMetricAction(field, delta = 1) {
  ensureDailyMetricsToday();
  dailyMetrics[field] = (Number(dailyMetrics[field]) || 0) + delta;
  saveDailyMetrics();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
}

let usageTrackerStarted = false;
function startDailyUsageTracker() {
  if (usageTrackerStarted) return;
  usageTrackerStarted = true;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) ensureDailyMetricsToday();
  });

  setInterval(() => {
    if (document.visibilityState === 'visible') {
      ensureDailyMetricsToday();
      dailyMetrics.appUsageSeconds += 15;
      saveDailyMetrics();
    }
  }, 15000);
}

function addDailyStudyMinutes(mins = 1, isSessionComplete = false) {
  ensureDailyMetricsToday();
  dailyMetrics.studyMinutes += mins;
  if (isSessionComplete) dailyMetrics.focusSessionsToday += 1;
  saveDailyMetrics();
  if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
}

function formatDurationMinutes(totalMins) {
  const m = Math.max(0, Math.round(totalMins));
  if (m < 60) return `${m} phút`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}g ${rem}p` : `${h} giờ`;
}

function updateProfileHeaderChips() {
  const headerAvatar = document.getElementById('headerProfileAvatar');
  if (headerAvatar) headerAvatar.textContent = userProfile.avatarEmoji || '🎓';
}

// ============================================================================
// COMPUTE 6-AXIS HEXAGON SCORES (0..100) — DAILY RESET TO 0 EVERY NEW DAY
// ============================================================================
const FINANCE_DAILY_INCOME_TARGET = 450000;
const DAILY_LOG_AXIS_POINTS = 10;

const SCORE_GUIDE_DEFS = {
  time: {
    title: 'Chỉ số Quản lý thời gian',
    color: 'text-blue-600',
    badgeBg: 'bg-blue-50 text-blue-700 border-blue-200',
    summary: 'Ghi nhận hiệu suất hoàn thành công việc & tập trung trong ngày hôm nay (đặt lại về 0 vào ngày mới).',
    actions: [
      { label: 'Hoàn thành công việc trên bảng Kanban / Hôm nay', points: '+30 điểm / việc (tối đa 60đ)' },
      { label: 'Hoàn thành phiên Deep Work trong ngày', points: '+25 điểm / phiên (tối đa 40đ)' },
      { label: 'Hoạt động cũ thuộc nhóm Học tập & Công việc trong Nhật ký 24h', points: '+10 điểm / hoạt động (tối đa 20đ)' },
    ],
  },
  study: {
    title: 'Chỉ số Kỹ năng tự học',
    color: 'text-indigo-600',
    badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    summary: 'Đo lường các hoạt động tự học chủ động trong ngày hôm nay (đặt lại về 0 vào ngày mới).',
    actions: [
      { label: 'Tạo ghi chép Feynman / Active Recall mới trong ngày', points: '+30 điểm / ghi chép (tối đa 60đ)' },
      { label: 'Ôn tập 1 chủ đề đến hạn (chu kỳ 1–3–7–14 ngày)', points: '+30 điểm / lần ôn (tối đa 60đ)' },
      { label: 'Tick Checklist 60 giây chống "Bận rộn ảo"', points: '+10 điểm / mục (tối đa 40đ)' },
    ],
  },
  health: {
    title: 'Chỉ số Thể chất & Sức khỏe',
    color: 'text-emerald-600',
    badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    summary: 'Chia đều 100 điểm theo tổng số danh mục sức khỏe hiện có (3 mục chuẩn + các danh mục tự tạo, đặt lại về 0 vào ngày mới).',
    actions: [
      { label: 'Hoàn thành từng danh mục (Giấc ngủ ≥7h, Nước uống, Vận động + mục tự tạo)', points: 'Chia đều 100 điểm / tổng danh mục hiện có' },
      { label: 'Hoàn thành đủ 100% tất cả danh mục sức khỏe trong ngày', points: 'Đạt tối đa 100 / 100 điểm (+25 XP)' },
    ],
  },
  finance: {
    title: 'Chỉ số Tài chính trong ngày',
    color: 'text-amber-600',
    badgeBg: 'bg-amber-50 text-amber-700 border-amber-200',
    summary: 'Tính theo thu nhập hôm nay (mốc 450.000đ) hoặc tỷ lệ các danh mục chi tiêu đạt chuẩn mục tiêu % (đặt lại về 0 vào ngày mới).',
    actions: [
      { label: 'Ghi nhận giao dịch Thu nhập trong ngày hôm nay', points: 'Tỷ lệ thuận theo mốc 450.000đ (tối đa 100đ)' },
      { label: 'Ghi nhận chi tiêu hôm nay đúng tỷ lệ mục tiêu trên tổng các danh mục hiện có', points: 'Chia đều 100 điểm / tổng danh mục tài chính' },
    ],
  },
  discipline: {
    title: 'Chỉ số Kỷ luật & Thói quen',
    color: 'text-blue-600',
    badgeBg: 'bg-blue-50 text-blue-700 border-blue-200',
    summary: 'Tính theo tỷ lệ hoàn thành danh sách thói quen hàng ngày hôm nay (đặt lại về 0 vào ngày mới).',
    actions: [
      { label: 'Tick hoàn thành từng thói quen trong mục Tư duy & Thói quen', points: 'Chia đều 100 điểm theo tổng số thói quen' },
      { label: 'Hoàn thành toàn bộ thói quen trong ngày', points: 'Đạt tối đa 100 / 100 điểm' },
    ],
  },
  focus: {
    title: 'Chỉ số Tập trung sâu',
    color: 'text-purple-600',
    badgeBg: 'bg-purple-50 text-purple-700 border-purple-200',
    summary: 'Đo mức độ tập trung sâu thực tế trong ngày hôm nay (đặt lại về 0 vào ngày mới).',
    actions: [
      { label: 'Hoàn thành phiên Deep Work 25p / 50p', points: '+40 điểm / phiên (tối đa 80đ)' },
      { label: 'Chơi Khởi động não 30 giây trước khi học', points: '+20 điểm / lượt (tối đa 40đ)' },
      { label: 'Tích lũy phút học tập trung trong ngày', points: '+1 điểm / 2 phút (tối đa 30đ)' },
    ],
  },
};

function computeHealthModuleScore() {
  const today = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '';
  if (typeof healthState === 'undefined' || !healthState || healthState.date !== today) return 0;
  const sleepH = Math.max(0, Number(healthState.sleepHours) || 0);
  const sleepIsHarmful = sleepH > 0 && sleepH < 7;
  const ratios = [
    sleepIsHarmful ? 0 : Math.min(1, sleepH / 7),
    Math.min(1, getHealthWaterCups() / Math.max(1, Number(healthState.waterGoal) || 8)),
    Math.min(1, Math.max(0, Number(healthState.exerciseMins) || 0) / Math.max(1, Number(healthState.exerciseGoal) || 30)),
  ];
  const customs = Array.isArray(healthState.customMetrics) ? healthState.customMetrics : [];
  let harmfulPenalty = sleepIsHarmful ? Math.min(20, Math.round((7 - sleepH) * 4)) : 0;
  let healthyBonus = 0;
  customs.forEach((m) => {
    const goal = Math.max(1, Number(m && m.goal) || 1);
    const step = Math.max(1, Number(m && m.step) || 1);
    const val = Math.max(0, Number(m && m.value) || 0);
    if (m && m.impact === 'harmful') {
      const unitPen = Math.max(1, Math.min(50, Number(m.penalty) || 12));
      if (val > 0) harmfulPenalty += Math.min(60, Math.round((val / step) * unitPen));
    } else if (m && Number(m.points) > 0) {
      const unitPts = Math.max(1, Math.min(50, Number(m.points) || 10));
      if (val > 0) healthyBonus += Math.min(60, Math.round((val / step) * unitPts));
    } else {
      ratios.push(Math.min(1, val / goal));
    }
  });
  const totalCats = ratios.length || 1;
  const sum = ratios.reduce((acc, r) => acc + r, 0);
  const rawScore = Math.min(100, Math.round((sum / totalCats) * 100)) + healthyBonus;
  return Math.max(0, Math.min(100, rawScore - harmfulPenalty));
}

function computeHexagonStats() {
  const today = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : '';
  const isTodayMetrics = dailyMetrics && dailyMetrics.date === today;
  const tasksDoneToday = isTodayMetrics ? Number(dailyMetrics.tasksCompletedToday) || 0 : 0;
  const studyActionsToday = isTodayMetrics ? Number(dailyMetrics.studyActionsToday) || 0 : 0;
  const focusSessionsToday = isTodayMetrics ? Number(dailyMetrics.focusSessionsToday) || 0 : 0;
  const warmupsToday = isTodayMetrics ? Number(dailyMetrics.warmupsToday) || 0 : 0;
  const studyMinsToday = isTodayMetrics ? Number(dailyMetrics.studyMinutes) || 0 : 0;

  // 1. Thời gian (tính theo ngày hôm nay, chia theo tổng công việc cần làm + phiên tập trung)
  let dailyLogStudyCount = 0;
  const activityCountsByAxis = Object.create(null);
  if (typeof dailyLogEntries !== 'undefined' && Array.isArray(dailyLogEntries)) {
    dailyLogEntries.forEach((entry) => {
      if (entry.date !== today) return;
      if (entry.category === 'study') dailyLogStudyCount++;
      if (typeof entry.category === 'string' && entry.category.startsWith('axis-')) {
        const axis = entry.category.slice(5);
        activityCountsByAxis[axis] = (activityCountsByAxis[axis] || 0) + 1;
      }
    });
  }
  const remainingTasks =
    typeof tasks !== 'undefined' && Array.isArray(tasks) ? tasks.filter((t) => !t.completed).length : 0;
  const totalTaskPool = Math.max(1, remainingTasks + tasksDoneToday);
  const taskPart =
    tasksDoneToday > 0
      ? Math.min(60, Math.max(tasksDoneToday * 30, Math.round((tasksDoneToday / totalTaskPool) * 60)))
      : 0;
  const timeScore = Math.min(
    100,
    taskPart +
      Math.min(40, focusSessionsToday * 25) +
      Math.min(20, dailyLogStudyCount * 10)
  );

  // 2. Tự học (tính theo ngày hôm nay, chia checklist theo tổng số mục hiện có)
  const preChecksAll =
    typeof document !== 'undefined' ? document.querySelectorAll('.pre-study-check').length : 0;
  const preChecksDone =
    typeof document !== 'undefined' ? document.querySelectorAll('.pre-study-check:checked').length : 0;
  const preCheckPart =
    preChecksAll > 0 ? Math.round((preChecksDone / preChecksAll) * 40) : Math.min(40, preChecksDone * 10);
  const studyScore = Math.min(
    100,
    Math.min(60, studyActionsToday * 30) + preCheckPart
  );

  // 3. Sức khỏe (chia đều 100 điểm theo tổng số danh mục hiện có: 3 mục chuẩn + N mục tự tạo)
  const healthScore = computeHealthModuleScore();

  // 4. Tài chính (tính theo thu nhập hôm nay hoặc tỷ lệ đạt chuẩn mục tiêu % trên tổng các danh mục hiện có)
  let todayIncome = 0;
  let todayExpense = 0;
  let todayTxCount = 0;
  const todayExpByCat = {};
  const allFinCats =
    typeof getAllFinanceCategories === 'function'
      ? getAllFinanceCategories()
      : { essential: { target: 50 }, invest: { target: 20 }, saving: { target: 20 }, impulse: { target: 10 } };
  Object.keys(allFinCats).forEach((cid) => { todayExpByCat[cid] = 0; });

  if (typeof financeState !== 'undefined' && Array.isArray(financeState.transactions)) {
    financeState.transactions.forEach((tx) => {
      if (tx.date !== today) return;
      const amt = Math.max(0, Number(tx.amount) || 0);
      todayTxCount++;
      if (tx.type === 'income') {
        todayIncome += amt;
      } else {
        todayExpense += amt;
        const fallbackCid = allFinCats.essential ? 'essential' : Object.keys(allFinCats)[0];
        const cid = todayExpByCat[tx.category] !== undefined ? tx.category : fallbackCid;
        if (cid) todayExpByCat[cid] += amt;
      }
    });
  }
  const incomeScore = Math.min(100, Math.round((todayIncome / FINANCE_DAILY_INCOME_TARGET) * 100));
  let finCatScore = 0;
  if (todayExpense > 0) {
    const catKeys = Object.keys(allFinCats);
    let onTarget = 0;
    catKeys.forEach((cid) => {
      const target = Number(allFinCats[cid].target) || 0;
      const pct = Math.round(((todayExpByCat[cid] || 0) / todayExpense) * 100);
      if (cid === 'saving' || cid === 'invest') {
        if (pct >= Math.min(target, 10) || todayExpByCat[cid] > 0) onTarget++;
      } else {
        if (pct <= target + 5) onTarget++;
      }
    });
    finCatScore = catKeys.length > 0 ? Math.min(100, Math.round((onTarget / catKeys.length) * 100)) : 0;
  }
  const financeScore = todayTxCount > 0 ? Math.max(incomeScore, finCatScore) : 0;

  // 5. Kỷ luật (tính theo tỷ lệ thói quen hoàn thành hôm nay, đầu ngày = 0)
  let disciplineScore = 0;
  if (typeof mindsetState !== 'undefined' && Array.isArray(mindsetState.habits) && mindsetState.habits.length > 0) {
    const doneToday = mindsetState.habits.filter((h) => (h.dates || []).includes(today)).length;
    disciplineScore = Math.min(100, Math.round((doneToday / mindsetState.habits.length) * 100));
  }

  // 6. Tập trung (tính theo ngày hôm nay, đầu ngày = 0)
  const focusScore = Math.min(
    100,
    Math.min(80, focusSessionsToday * 40) +
      Math.min(40, warmupsToday * 20) +
      Math.min(30, Math.floor(studyMinsToday / 2))
  );

  const axisLbl = (k, fallback) => resolveProfileAxisLabel(k, typeof getThemeAxisLabel === 'function' ? getThemeAxisLabel(k) : fallback);
  const allAxes = [
    { key: 'time', label: axisLbl('time', 'Thời gian'), score: timeScore, target: 'dashboard', tip: 'Hoàn thành công việc trong ngày hoặc chạy phiên Deep Work để tăng điểm Thời gian.' },
    { key: 'study', label: axisLbl('study', 'Tự học'), score: studyScore, target: 'study', tip: 'Ghi chép Feynman, ôn tập Active Recall hoặc hoàn thành Checklist 60s hôm nay.' },
    { key: 'health', label: axisLbl('health', 'Sức khỏe'), score: healthScore, target: 'health', tip: 'Cập nhật giấc ngủ ≥7h, uống đủ nước và vận động trong ngày hôm nay.' },
    { key: 'finance', label: axisLbl('finance', 'Tài chính'), score: financeScore, target: 'finance', tip: 'Ghi nhận thu nhập trong ngày (đạt từ 450.000đ trở lên để nhận đủ 100 điểm).' },
    { key: 'discipline', label: axisLbl('discipline', 'Kỷ luật'), score: disciplineScore, target: 'mindset', tip: 'Tick hoàn thành các thói quen hàng ngày trong mục Tư duy & Thói quen.' },
    { key: 'focus', label: axisLbl('focus', 'Tập trung'), score: focusScore, target: 'focus', tip: 'Khởi động não 30s rồi hoàn thành phiên Deep Work 25p trong Zen Mode.' },
    ...getProfileCustomAxes().map(({ key, label }) => ({
      key, label, score: 0, target: 'dailylog', tip: 'Ghi hoạt động thực tế cho chỉ số này trong Nhật ký 24h.',
    })),
  ].map((axis) => ({
    ...axis,
    score: Math.min(100, axis.score + (activityCountsByAxis[axis.key] || 0) * DAILY_LOG_AXIS_POINTS),
  }));

  const axes = allAxes.filter(({ key }) => !userProfile.hiddenAxes?.includes(key));
  const overall = axes.length ? Math.round(axes.reduce((s, a) => s + a.score, 0) / axes.length) : 0;
  const weakest = [...axes].sort((a, b) => a.score - b.score)[0];
  const byKey = {};
  allAxes.forEach((a) => { byKey[a.key] = a.score; });
  return { axes, byKey, overall, weakest, todayIncome };
}

function openScoreGuideModal(axisKey) {
  const modal = document.getElementById('scoreGuideModal');
  const body = document.getElementById('scoreGuideBody');
  const titleEl = document.getElementById('scoreGuideTitle');
  if (!modal || !body) return;

  const def = SCORE_GUIDE_DEFS[axisKey] || SCORE_GUIDE_DEFS.time;
  const stats = computeHexagonStats();
  const score = stats.byKey[axisKey] !== undefined ? stats.byKey[axisKey] : 0;

  const axisName = stats.axes.find((axis) => axis.key === axisKey)?.label;
  if (titleEl) titleEl.textContent = axisName ? `Chỉ số ${axisName}` : def.title;

  const extraFinanceNote =
    axisKey === 'finance'
      ? `<div class="p-3 rounded-xl bg-amber-50 border border-amber-200/80 text-xs text-amber-900">
           Thu nhập hôm nay: <strong class="privacy-sensitive">${typeof formatVnd === 'function' ? formatVnd(stats.todayIncome || 0) : (stats.todayIncome || 0) + 'đ'}</strong> / <strong>450.000đ</strong> (${score}/100 điểm)
         </div>`
      : '';

  body.innerHTML = `
    <div class="space-y-3.5">
      <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="text-[11px] font-bold text-slate-500">Điểm hôm nay</div>
          <p class="text-xs text-slate-600 mt-0.5 leading-relaxed">${def.summary}</p>
        </div>
        <div class="text-right shrink-0">
          <div class="text-2xl font-extrabold ${def.color} tabular-nums">${score}<span class="text-xs text-slate-400">/100</span></div>
        </div>
      </div>

      ${extraFinanceNote}

      <div>
        <div class="text-xs font-extrabold text-slate-800 mb-2">Các hành động giúp tăng điểm:</div>
        <div class="space-y-2">
          ${[...def.actions, {
            label: 'Ghi hoạt động thực tế cho chỉ số này trong Nhật ký 24h',
            points: `+${DAILY_LOG_AXIS_POINTS} điểm / hoạt động`,
          }]
            .map(
              (act) => `
              <div class="p-3 rounded-xl border border-slate-200/80 bg-white flex items-start justify-between gap-2.5">
                <div class="flex items-start gap-2 min-w-0">
                  <span class="w-1.5 h-1.5 rounded-full bg-blue-600 mt-1.5 shrink-0"></span>
                  <span class="text-xs font-semibold text-slate-800 leading-snug">${act.label}</span>
                </div>
                <span class="px-2 py-0.5 rounded-lg border text-[10px] font-extrabold shrink-0 ${def.badgeBg}">${act.points}</span>
              </div>
            `
            )
            .join('')}
        </div>
      </div>

      <div class="pt-1 flex items-center justify-between gap-2">
        <button type="button" onclick="closeScoreGuideModal(); openProfileModal('view', 'profileRadarSection');"
          class="text-xs font-bold text-blue-600 hover:underline">Xem Sơ đồ Lục giác →</button>
        <button type="button" onclick="closeScoreGuideModal()"
          class="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition">Đã hiểu</button>
      </div>
    </div>
  `;

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
  lucide.createIcons();
}

function closeScoreGuideModal() {
  const modal = document.getElementById('scoreGuideModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function navigateFromProfileAxis(target) {
  closeProfileModal();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  if (target === 'focus') {
    if (typeof switchTab === 'function') switchTab('study');
    if (typeof showToast === 'function') showToast('Hoàn thành Checklist 60 giây ở mục Tự học để vào Deep Work!');
  } else if (typeof switchTab === 'function') {
    switchTab(target);
  }
}

function getModuleScore(key) {
  const { byKey } = computeHexagonStats();
  return byKey[key] !== undefined ? byKey[key] : 0;
}

function syncProfileScoresLive() {
  const { byKey } = computeHexagonStats();
  if (profileProgressReady) recordProfileProgress(byKey);

  const map = [
    ['timeModuleScoreVal', byKey.time],
    ['studyModuleScoreVal', byKey.study],
    ['healthModuleScoreVal', byKey.health],
    ['financeModuleScoreVal', byKey.finance],
    ['mindsetModuleScoreVal', byKey.discipline],
  ];
  map.forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) {
      if (el._countUpRaf) {
        cancelAnimationFrame(el._countUpRaf);
        el._countUpRaf = null;
      }
      el.innerHTML = `${val}<span class="text-xs text-slate-400">/100</span>`;
    }
  });

  if (typeof renderLifePulseStrip === 'function') renderLifePulseStrip();
  if (typeof renderGamificationWidgets === 'function') renderGamificationWidgets();
  renderFloatingHexHud();
  const profModal = document.getElementById('profileModal');
  if (profModal && !profModal.classList.contains('hidden') && profileModalMode === 'view') {
    renderProfileModal();
  }
  if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'progress') {
    renderProgressTab();
  }
  if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'executive' && typeof window.renderPlaybooksHub === 'function') {
    window.renderPlaybooksHub();
  }
}

function isValidProgressDateKey(key) {
  return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key);
}

function areProgressScoresEqual(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => Number(a[k]) === Number(b[k]));
}

function sanitizeProgressScoreMap(map) {
  if (!map || typeof map !== 'object') return null;
  const clean = {};
  Object.entries(map).forEach(([k, v]) => {
    const num = Number(v);
    if (Number.isFinite(num)) clean[k] = Math.max(0, Math.min(100, Math.round(num)));
  });
  return Object.keys(clean).length ? clean : null;
}

function pruneProfileProgressDays(days) {
  if (!days || typeof days !== 'object') return {};
  const validDates = Object.keys(days)
    .filter((d) => isValidProgressDateKey(d) && days[d] && typeof days[d] === 'object')
    .sort();
  if (!validDates.length) return {};
  const kept = new Set([validDates[0], ...validDates.slice(-30)]);
  const out = {};
  [...kept].sort().forEach((date) => {
    const entry = days[date];
    const start = sanitizeProgressScoreMap(entry.start) || sanitizeProgressScoreMap(entry.end);
    const end = sanitizeProgressScoreMap(entry.end) || start;
    if (!start && !end) return;
    const updatedAt = Number(entry.updatedAt) || 0;
    const startUpdatedAt = Number(entry.startUpdatedAt) || updatedAt;
    out[date] = { start, end, startUpdatedAt, updatedAt };
  });
  return out;
}

function getProfileProgressHistory() {
  try {
    const raw = localStorage.getItem(PROFILE_PROGRESS_KEY);
    if (!raw) return {};
    return pruneProfileProgressDays(JSON.parse(raw));
  } catch (_) {
    return {};
  }
}

function saveProfileProgressHistory(days) {
  try {
    const pruned = pruneProfileProgressDays(days);
    const next = JSON.stringify(pruned);
    const prev = localStorage.getItem(PROFILE_PROGRESS_KEY);
    if (prev !== next) localStorage.setItem(PROFILE_PROGRESS_KEY, next);
    return pruned;
  } catch (_) {
    return {};
  }
}

function mergeProfileProgressHistory(localDays, incomingDays) {
  const a = pruneProfileProgressDays(localDays);
  const b = pruneProfileProgressDays(incomingDays);
  const allDates = new Set([...Object.keys(a), ...Object.keys(b)]);
  const merged = {};

  allDates.forEach((date) => {
    const loc = a[date];
    const inc = b[date];
    if (loc && !inc) {
      merged[date] = loc;
      return;
    }
    if (!loc && inc) {
      merged[date] = inc;
      return;
    }

    const locStartTs = Number(loc.startUpdatedAt) || 0;
    const incStartTs = Number(inc.startUpdatedAt) || 0;
    let start = loc.start;
    let startUpdatedAt = locStartTs;
    if (incStartTs > 0 && (locStartTs === 0 || incStartTs < locStartTs)) {
      start = inc.start;
      startUpdatedAt = incStartTs;
    } else if (!start && inc.start) {
      start = inc.start;
      startUpdatedAt = incStartTs;
    }

    const locEndTs = Number(loc.updatedAt) || 0;
    const incEndTs = Number(inc.updatedAt) || 0;
    let end = loc.end;
    let updatedAt = Math.max(locEndTs, incEndTs);
    if (incEndTs > locEndTs) {
      end = inc.end;
    } else if (incEndTs === locEndTs && loc.end && inc.end) {
      // Same/legacy timestamp: merge per-axis keeping higher score so progress isn't lost
      const combinedEnd = { ...loc.end };
      Object.entries(inc.end).forEach(([k, v]) => {
        combinedEnd[k] = Math.max(Number(combinedEnd[k]) || 0, Number(v) || 0);
      });
      end = combinedEnd;
    }

    merged[date] = {
      start: start || end,
      end: end || start,
      startUpdatedAt,
      updatedAt,
    };
  });

  return pruneProfileProgressDays(merged);
}

function applyProfileProgressBackup(incomingDays, isMerge = true) {
  if (!incomingDays || typeof incomingDays !== 'object') return getProfileProgressHistory();
  const next = isMerge
    ? mergeProfileProgressHistory(getProfileProgressHistory(), incomingDays)
    : pruneProfileProgressDays(incomingDays);
  return saveProfileProgressHistory(next);
}

function recordProfileProgress(scores) {
  const today = getOffsetDateStr(0);
  const cleanScores = sanitizeProgressScoreMap(scores);
  if (!cleanScores) return getProfileProgressHistory();
  try {
    const days = getProfileProgressHistory();
    const existing = days[today];
    const now = Date.now();
    if (!existing) {
      days[today] = {
        start: cleanScores,
        end: cleanScores,
        startUpdatedAt: now,
        updatedAt: now,
      };
      return saveProfileProgressHistory(days);
    }
    if (!areProgressScoresEqual(existing.end, cleanScores) || !existing.updatedAt) {
      days[today] = {
        start: existing.start || cleanScores,
        end: cleanScores,
        startUpdatedAt: existing.startUpdatedAt || existing.updatedAt || now,
        updatedAt: now,
      };
      return saveProfileProgressHistory(days);
    }
    return days;
  } catch (error) {
    return {};
  }
}

let progressCompareMode = 'recent'; // 'recent' | 'week' | 'all'

function setProgressCompareMode(mode) {
  if (!['recent', 'week', 'all'].includes(mode)) return;
  progressCompareMode = mode;
  renderProgressTab();
}

function formatProgressDateShort(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}`;
}

function getRelativeDayLabel(dateStr, todayStr, yesterdayStr) {
  const short = formatProgressDateShort(dateStr);
  if (dateStr === todayStr) return `Hôm nay (${short})`;
  if (dateStr === yesterdayStr) return `Hôm qua (${short})`;
  return short;
}

function resolveProfileProgressComparison(days, mode = 'recent') {
  const todayStr = getOffsetDateStr(0);
  const yesterdayStr = getOffsetDateStr(-1);
  const weekAgoStr = getOffsetDateStr(-7);
  const dates = Object.keys(days || {})
    .filter((d) => days[d] && (days[d].end || days[d].start))
    .sort();

  if (!dates.length) {
    return {
      firstScores: null,
      lastScores: null,
      firstLabel: 'Mốc trước',
      lastLabel: 'Hiện tại',
      trackedDays: 0,
      isSameDayFallback: false,
      missingSummary: 'Chưa có dữ liệu điểm nào được ghi nhận.',
    };
  }

  const latestDate = dates[dates.length - 1];
  const latestEntry = days[latestDate];
  const lastScores = latestEntry?.end ?? latestEntry?.start ?? null;
  const lastLabel = getRelativeDayLabel(latestDate, todayStr, yesterdayStr);

  // Only 1 recorded day so far -> compare start of day vs current live scores
  if (dates.length === 1) {
    const startScores = latestEntry?.start ?? lastScores;
    return {
      firstScores: startScores,
      lastScores,
      firstLabel: `Đầu ngày (${formatProgressDateShort(latestDate)})`,
      lastLabel: `Hiện tại (${formatProgressDateShort(latestDate)})`,
      trackedDays: 1,
      isSameDayFallback: true,
      missingSummary: '',
    };
  }

  let baselineDate = dates[dates.length - 2];
  if (mode === 'all') {
    baselineDate = dates[0];
  } else if (mode === 'week') {
    const inWeek = dates.filter((d) => d >= weekAgoStr && d < latestDate);
    baselineDate = inWeek.length ? inWeek[0] : dates[0];
  }

  const baseEntry = days[baselineDate];
  const firstScores = baseEntry?.end ?? baseEntry?.start ?? null;
  const firstLabel = getRelativeDayLabel(baselineDate, todayStr, yesterdayStr);

  return {
    firstScores,
    lastScores,
    firstLabel,
    lastLabel,
    trackedDays: dates.length,
    isSameDayFallback: false,
    missingSummary: '',
  };
}

function createPreviousComparisonDataset(data, label = 'Mốc trước') {
  return {
    label,
    data,
    fill: false,
    borderColor: 'rgba(148, 163, 184, 0.85)',
    borderWidth: 1.6,
    borderDash: [4, 4],
    pointBackgroundColor: 'rgba(148, 163, 184, 0.9)',
    pointBorderColor: '#ffffff',
    pointBorderWidth: 1,
    pointRadius: 2.2,
  };
}

function getRecentProfileProgress(days) {
  return resolveProfileProgressComparison(days, 'recent');
}

let supportProgressObservers = [];
let progressTabObservers = [];
let profileModalObservers = [];

function disconnectObservers(list) {
  if (!Array.isArray(list)) return;
  list.forEach((obs) => {
    try { obs.disconnect(); } catch (_) {}
  });
  list.length = 0;
}

function observeScrollReveal(targetEl, onVisible, observerBucket = null, threshold = 0.15) {
  if (!targetEl || typeof onVisible !== 'function') return null;
  if (typeof IntersectionObserver === 'undefined') {
    onVisible();
    return null;
  }
  let fired = false;
  const trigger = () => {
    if (fired || !targetEl.isConnected) return;
    fired = true;
    try { obs.disconnect(); } catch (_) {}
    onVisible();
  };
  const obs = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= Math.min(threshold, 0.05)) {
          trigger();
          break;
        }
      }
    },
    { threshold: [0, threshold] }
  );
  if (Array.isArray(observerBucket)) observerBucket.push(obs);
  // Defer observing by 1 frame so tab-switch scrollTo(0) settles before intersection checks
  requestAnimationFrame(() => {
    if (!fired && targetEl.isConnected) {
      try { obs.observe(targetEl); } catch (_) {}
    }
  });
  return obs;
}

function animateProgressNumbers(container, durationMs = 1050) {
  if (!container) return;
  const els = Array.from(container.querySelectorAll('[data-count-target]'));
  if (!els.length) return;
  const items = els
    .map((el) => ({
      el,
      target: Number(el.getAttribute('data-count-target')),
      suffix: el.getAttribute('data-count-suffix') || '',
      signed: el.getAttribute('data-count-signed') === '1',
    }))
    .filter((it) => Number.isFinite(it.target));
  if (!items.length) return;

  const formatVal = (val, it) => {
    const rounded = Math.round(val);
    if (it.signed) return `${rounded > 0 ? `+${rounded}` : String(rounded)}${it.suffix}`;
    return `${rounded}${it.suffix}`;
  };

  items.forEach((it) => {
    it.el.textContent = formatVal(0, it);
  });

  const startTs = performance.now();
  const tick = (now) => {
    const t = Math.min(1, (now - startTs) / durationMs);
    const eased = 1 - Math.pow(1 - t, 4); // easeOutQuart synced with Chart.js radar
    items.forEach((it) => {
      if (!it.el.isConnected) return;
      it.el.textContent = formatVal(it.target * eased, it);
    });
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function renderSupportProgress(section) {
  supportProgressCharts.forEach((chart) => chart.destroy());
  supportProgressCharts = [];
  disconnectObservers(supportProgressObservers);
  const content = section.querySelector('[data-support-progress]');
  if (!section.open) {
    content.replaceChildren();
    return;
  }

  const { axes, byKey } = computeHexagonStats();
  const { firstScores, lastScores, firstLabel, lastLabel, isSameDayFallback, missingSummary } =
    resolveProfileProgressComparison(recordProfileProgress(byKey), 'recent');
  const comparable = axes.filter(({ key }) => Number.isFinite(firstScores?.[key]) && Number.isFinite(lastScores?.[key]));
  const shown = comparable.length ? comparable : axes;
  if (!shown.length) {
    content.textContent = 'Hãy bật ít nhất một chỉ số trong Hồ sơ để xem tiến bộ của bạn.';
    return;
  }

  const initial = shown.map(({ key }) => firstScores?.[key] ?? null);
  const previous = shown.map(({ key }) => lastScores?.[key] ?? null);
  const changes = shown.map(({ key }) =>
    Number.isFinite(firstScores?.[key]) && Number.isFinite(lastScores?.[key])
      ? lastScores[key] - firstScores[key]
      : null
  );
  const validChanges = changes.filter(Number.isFinite);
  const average = (values) => Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  const signed = (score) => score > 0 ? `+${score}` : String(score);
  const canCompare = validChanges.length > 0;
  const canDraw = shown.length >= 3 && typeof Chart !== 'undefined';
  const weakest = axes.filter(({ key }) => Number.isFinite(lastScores?.[key]))
    .sort((a, b) => lastScores[a.key] - lastScores[b.key])[0];
  let goalText = 'Ghi lại hoạt động hôm nay để có thêm một mốc so sánh.';
  if (weakest) {
    const score = lastScores[weakest.key];
    const target = getProfileBaselineScore(weakest.key, null);
    const goal = target > score ? target : Math.min(100, score + 10);
    goalText = `${weakest.label} · ${score === 100 ? 'Duy trì 100/100.' : `Từ ${score} lên ${goal}/100. ${weakest.tip}`}`;
  }
  let summary = missingSummary || 'Chưa có đủ chỉ số ở cả hai mốc để đánh giá thay đổi.';
  if (canCompare) {
    const up = validChanges.filter((change) => change > 0).length;
    const down = validChanges.filter((change) => change < 0).length;
    summary = `${up} tăng, ${down} giảm, ${validChanges.length - up - down} giữ nguyên. Điểm trung bình thay đổi ${signed(average(validChanges))} điểm.`;
  }

  const chartDatasets = [];
  const renderFigure = (label, values, compareOverlay = null) => {
    const recorded = values.filter(Number.isFinite);
    const draw = canDraw && recorded.length >= 3;
    if (draw) {
      const ds = [createProfileRadarScoreDataset(values)];
      if (compareOverlay && compareOverlay.filter(Number.isFinite).length >= 3) {
        ds.push(createPreviousComparisonDataset(compareOverlay, firstLabel));
      }
      chartDatasets.push(ds);
    }
    return `<figure>
      <figcaption>${escapeHtml(label)}</figcaption>
      <strong>${recorded.length ? `<span data-count-target="${average(recorded)}" data-count-suffix="/100">0/100</span>` : 'Chưa có điểm'}</strong>
      ${draw ? '<div><canvas aria-hidden="true"></canvas></div>' : ''}
    </figure>`;
  };
  content.innerHTML = `
    <p class="support-dialog-copy">${isSameDayFallback ? `So sánh tiến bộ trong ngày hôm nay (${escapeHtml(firstLabel)} → ${escapeHtml(lastLabel)}).` : `So sánh ${escapeHtml(firstLabel)} và ${escapeHtml(lastLabel)}.`}</p>
    <div class="support-progress-charts">
      ${renderFigure(firstLabel, initial)}
      ${renderFigure(lastLabel, previous, initial)}
    </div>
    <p><strong>Thay đổi</strong> ${escapeHtml(summary)}</p>
    ${comparable.length && comparable.length < axes.length ? '<p class="support-dialog-copy">So sánh các chỉ số có điểm ở cả hai mốc.</p>' : ''}
    <table class="support-progress-scores">
      <thead><tr><th scope="col">Chỉ số</th><th scope="col">${escapeHtml(firstLabel)}</th><th scope="col">${escapeHtml(lastLabel)}</th><th scope="col">Đổi</th></tr></thead>
      <tbody>${shown.map(({ label }, index) => {
        const delta = changes[index];
        const deltaCls = !Number.isFinite(delta)
          ? ''
          : delta > 0
            ? 'text-emerald-600 font-bold'
            : delta < 0
              ? 'text-rose-600 font-bold'
              : 'text-slate-500 font-semibold';
        return `
        <tr><th scope="row">${escapeHtml(label)}</th><td>${Number.isFinite(initial[index]) ? `<span data-count-target="${initial[index]}">0</span>` : '—'}</td>
          <td>${Number.isFinite(previous[index]) ? `<span data-count-target="${previous[index]}">0</span>` : '—'}</td><td>${canCompare && Number.isFinite(delta) ? `<span class="${deltaCls}" data-count-target="${delta}" data-count-signed="1">0</span>` : '—'}</td></tr>`;
      }).join('')}
      </tbody>
    </table>
    <p class="support-progress-goal"><strong>Mục tiêu tiếp theo</strong><br>
      ${escapeHtml(goalText)}
    </p>`;

  const labels = shown.map(({ label }) => label);
  const figures = Array.from(content.querySelectorAll('.support-progress-charts figure'));
  let canvasIdx = 0;
  figures.forEach((fig) => {
    const canvas = fig.querySelector('canvas');
    const dataIdx = canvas ? canvasIdx++ : -1;
    observeScrollReveal(
      fig,
      () => {
        if (canvas && dataIdx >= 0 && chartDatasets[dataIdx]) {
          supportProgressCharts.push(
            createProfileRadarChart(canvas, labels, chartDatasets[dataIdx], {
              compact: true,
              animate: true,
            })
          );
        }
        animateProgressNumbers(fig);
      },
      supportProgressObservers
    );
  });

  const scoreTable = content.querySelector('.support-progress-scores');
  if (scoreTable) {
    observeScrollReveal(
      scoreTable,
      () => animateProgressNumbers(scoreTable),
      supportProgressObservers
    );
  }
}

let progressTabCharts = [];

function renderProgressTab() {
  progressTabCharts.forEach((chart) => chart.destroy());
  progressTabCharts = [];
  disconnectObservers(progressTabObservers);
  const content = document.getElementById('progressTabContent');
  if (!content) return;

  const { axes, byKey } = computeHexagonStats();
  const recordedDays = recordProfileProgress(byKey);
  const {
    firstScores,
    lastScores,
    firstLabel,
    lastLabel,
    trackedDays,
    isSameDayFallback,
    missingSummary,
  } = resolveProfileProgressComparison(recordedDays, progressCompareMode);

  const comparable = axes.filter(({ key }) => Number.isFinite(firstScores?.[key]) && Number.isFinite(lastScores?.[key]));
  const shown = comparable.length ? comparable : axes;
  if (!shown.length) {
    content.innerHTML =
      '<p class="text-sm text-slate-500">Hãy bật ít nhất một chỉ số trong Hồ sơ để xem tiến bộ của bạn.</p>';
    return;
  }

  const initial = shown.map(({ key }) => firstScores?.[key] ?? null);
  const previous = shown.map(({ key }) => lastScores?.[key] ?? null);
  const changes = shown.map(({ key }) =>
    Number.isFinite(firstScores?.[key]) && Number.isFinite(lastScores?.[key])
      ? lastScores[key] - firstScores[key]
      : null
  );
  const validChanges = changes.filter(Number.isFinite);
  const average = (values) => Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  const signed = (score) => (score > 0 ? `+${score}` : String(score));
  const canCompare = validChanges.length > 0;
  const canDraw = shown.length >= 3 && typeof Chart !== 'undefined';

  const weakest = axes
    .filter(({ key }) => Number.isFinite(lastScores?.[key]))
    .sort((a, b) => lastScores[a.key] - lastScores[b.key])[0];
  let goalText = 'Ghi lại hoạt động hôm nay để có thêm mốc so sánh.';
  if (weakest) {
    const score = lastScores[weakest.key];
    const target = getProfileBaselineScore(weakest.key, null);
    const goal = target > score ? target : Math.min(100, score + 10);
    goalText = `${weakest.label} · ${score === 100 ? 'Duy trì 100/100.' : `Từ ${score} lên ${goal}/100. ${weakest.tip}`}`;
  }

  let summary = missingSummary || 'Chưa có đủ chỉ số ở cả hai mốc để đánh giá thay đổi.';
  if (canCompare) {
    const up = validChanges.filter((change) => change > 0).length;
    const down = validChanges.filter((change) => change < 0).length;
    const avgDelta = average(validChanges);
    summary = `${up} tăng, ${down} giảm, ${validChanges.length - up - down} giữ nguyên. Điểm trung bình thay đổi ${signed(avgDelta)} điểm.`;
  }

  const chartDatasets = [];
  const renderFigure = (label, values, compareOverlay = null) => {
    const recorded = values.filter(Number.isFinite);
    const draw = canDraw && recorded.length >= 3;
    if (draw) {
      const ds = [createProfileRadarScoreDataset(values)];
      if (compareOverlay && compareOverlay.filter(Number.isFinite).length >= 3) {
        ds.push(createPreviousComparisonDataset(compareOverlay, firstLabel));
      }
      chartDatasets.push(ds);
    }
    return `<figure>
      <figcaption>${escapeHtml(label)}</figcaption>
      <strong>${recorded.length ? `<span data-count-target="${average(recorded)}" data-count-suffix="/100">0/100</span>` : 'Chưa có điểm'}</strong>
      ${draw ? '<div><canvas aria-hidden="true"></canvas></div>' : ''}
    </figure>`;
  };

  const formatDeltaCell = (delta) => {
    if (!Number.isFinite(delta)) return '—';
    const cls =
      delta > 0
        ? 'text-emerald-600 font-bold'
        : delta < 0
          ? 'text-rose-600 font-bold'
          : 'text-slate-500 font-semibold';
    return `<span class="${cls}" data-count-target="${delta}" data-count-signed="1">0</span>`;
  };

  const modeButtons = [
    { id: 'recent', label: 'Gần nhất' },
    { id: 'week', label: '7 ngày qua' },
    { id: 'all', label: 'Từ đầu' },
  ]
    .map(
      (m) => `<button type="button" onclick="setProgressCompareMode('${m.id}')"
        class="px-3 py-1.5 rounded-lg text-xs font-bold transition ${
          progressCompareMode === m.id
            ? 'bg-white text-blue-700 shadow-xs'
            : 'text-slate-600 hover:text-slate-900'
        }">${m.label}</button>`
    )
    .join('');

  const actionBtnHtml = weakest
    ? `<button type="button" onclick="navigateFromProfileAxis('${escapeHtml(weakest.target || weakest.key)}')"
        class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs shrink-0 transition">
        <span>Cải thiện ngay</span>
        <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
      </button>`
    : '';

  content.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2 pb-1">
      <div class="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70 gap-1">
        ${modeButtons}
      </div>
      <div class="flex items-center gap-2 flex-wrap text-[11px] font-semibold text-slate-500">
        <span class="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">Đã ghi nhận ${trackedDays} ngày</span>
        ${isSameDayFallback ? '<span class="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">So sánh trong ngày hôm nay</span>' : '<span class="inline-flex items-center gap-1.5"><span class="w-3 border-t-2 border-dashed border-slate-400"></span>Viền đứt = mốc trước</span>'}
      </div>
    </div>
    <div class="support-progress-charts">
      ${renderFigure(firstLabel, initial)}
      ${renderFigure(lastLabel, previous, initial)}
    </div>
    <p class="text-xs sm:text-sm"><strong>Thay đổi (${escapeHtml(firstLabel)} → ${escapeHtml(lastLabel)}):</strong> ${escapeHtml(summary)}</p>
    ${comparable.length && comparable.length < axes.length ? '<p class="support-dialog-copy text-xs">So sánh các chỉ số có điểm ở cả hai mốc.</p>' : ''}
    <div class="overflow-x-auto">
      <table class="support-progress-scores">
        <thead>
          <tr>
            <th scope="col">Chỉ số</th>
            <th scope="col">${escapeHtml(firstLabel)}</th>
            <th scope="col">${escapeHtml(lastLabel)}</th>
            <th scope="col">Đổi</th>
          </tr>
        </thead>
        <tbody>${shown
          .map(
            ({ label }, index) => `
          <tr>
            <th scope="row">${escapeHtml(label)}</th>
            <td>${Number.isFinite(initial[index]) ? `<span data-count-target="${initial[index]}">0</span>` : '—'}</td>
            <td>${Number.isFinite(previous[index]) ? `<span data-count-target="${previous[index]}">0</span>` : '—'}</td>
            <td>${formatDeltaCell(changes[index])}</td>
          </tr>`
          )
          .join('')}
        </tbody>
      </table>
    </div>
    <div class="support-progress-goal flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div>
        <strong>Mục tiêu tiếp theo</strong><br>
        ${escapeHtml(goalText)}
      </div>
      ${actionBtnHtml}
    </div>`;

  if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
    lucide.createIcons();
  }

  const labels = shown.map(({ label }) => label);
  const figures = Array.from(content.querySelectorAll('.support-progress-charts figure'));
  let canvasIdx = 0;
  figures.forEach((fig) => {
    const canvas = fig.querySelector('canvas');
    const dataIdx = canvas ? canvasIdx++ : -1;
    observeScrollReveal(
      fig,
      () => {
        if (canvas && dataIdx >= 0 && chartDatasets[dataIdx]) {
          progressTabCharts.push(
            createProfileRadarChart(canvas, labels, chartDatasets[dataIdx], {
              compact: true,
              animate: true,
            })
          );
        }
        animateProgressNumbers(fig);
      },
      progressTabObservers
    );
  });

  const scoreTable = content.querySelector('.support-progress-scores');
  if (scoreTable) {
    observeScrollReveal(
      scoreTable,
      () => animateProgressNumbers(scoreTable),
      progressTabObservers
    );
  }
}

// ============================================================================
// OPEN / CLOSE / MODES / ASSESSMENT FORM
// ============================================================================
function openProfileModal(mode = 'view', scrollTargetId = '') {
  if (typeof closeSidebar === 'function') closeSidebar();
  profileModalMode = mode;
  const modal = document.getElementById('profileModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  renderProfileModal();
  lucide.createIcons();
  const sheet = modal.querySelector('.modal-sheet');
  if (!sheet) return;
  sheet.scrollTop = 0;
  if (!scrollTargetId) return;

  const header = document.getElementById('profileModalHeader');
  const positionTarget = () => {
    const target = document.getElementById(scrollTargetId);
    if (!target || !sheet.contains(target) || modal.classList.contains('hidden')) return;
    const pinnedTop = header ? parseFloat(getComputedStyle(header).top) || 0 : 0;
    const headerInset = header ? Math.max(0, header.offsetHeight + pinnedTop) : 0;
    const targetTop = target.getBoundingClientRect().top - sheet.getBoundingClientRect().top;
    sheet.scrollTop = Math.max(0, sheet.scrollTop + targetTop - sheet.clientTop - headerInset - 12);
  };
  positionTarget();
  requestAnimationFrame(positionTarget);
}

function openProfileRadar() {
  openProfileModal('view', 'profileRadarSection');
}

function closeProfileModal() {
  const modal = document.getElementById('profileModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  modal.querySelector('#profileExtraAxes')?.removeAttribute('open');
}

function setProfileMode(mode) {
  profileModalMode = mode;
  renderProfileModal();
  const sheet = document.querySelector('#profileModal .modal-sheet');
  if (sheet) sheet.scrollTop = 0;
}

function refreshProfileAxisViews() {
  saveUserProfile();
  if (typeof renderDailyLogView === 'function' && currentActiveTab === 'dailylog') renderDailyLogView();
  syncProfileScoresLive();
}

function removeProfileAxis(button) {
  const row = button.closest('[data-axis-row]');
  const input = row?.querySelector('[data-axis-key]');
  if (!input) return;
  const key = input.dataset.axisKey;
  const custom = getProfileCustomAxes().find((axis) => axis.key === key);
  if (custom) custom.archived = true;
  else userProfile.hiddenAxes = [...new Set([...(userProfile.hiddenAxes || []), key])];

  const list = row.parentElement;
  const next = row.nextElementSibling;
  const fallback = next?.querySelector('button') || row.previousElementSibling?.querySelector('button') || row.closest('form').elements.newAxis;
  row.remove();
  list.nextElementSibling.hidden = list.childElementCount !== 0;
  fallback.focus({ preventScroll: true });
  refreshProfileAxisViews();

  pushUndoAction(`Đã xóa chỉ số “${input.value.trim() || input.dataset.savedLabel}”`, () => {
    if (custom) {
      const archived = getProfileCustomAxes(true).find((axis) => axis.key === key);
      if (archived) delete archived.archived;
    } else {
      userProfile.hiddenAxes = userProfile.hiddenAxes.filter((axisKey) => axisKey !== key);
    }
    refreshProfileAxisViews();
    const currentList = document.getElementById('profileAxisList');
    if (!currentList) return;
    const keys = computeHexagonStats().axes.map((axis) => axis.key);
    const index = keys.indexOf(key);
    if (index < 0) return;
    const following = [...currentList.children].find((item) => keys.indexOf(item.dataset.axisRow) > index);
    if (currentList !== list) input.value = input.dataset.savedLabel;
    currentList.insertBefore(row, following || null);
    currentList.nextElementSibling.hidden = true;
    input.focus({ preventScroll: true });
  });
}

function submitProfileAxisSettings(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const axisLabels = { ...userProfile.axisLabels };
  const existingAxes = new Map(getProfileCustomAxes(true).map((axis) => [axis.key, axis]));
  const { newAxis, newAxisQuestion, newAxisBaseline } = form.elements;
  const question = newAxisQuestion.value.trim();
  const baseline = newAxisBaseline.value;
  const baselineScores = { ...userProfile.baselineScores };
  if (newAxis.value.trim() || question || baseline !== '') {
    const missing = !newAxis.value.trim() ? newAxis : !question ? newAxisQuestion : baseline === '' ? newAxisBaseline : null;
    if (missing) {
      showToast('Điền tên, câu hỏi và điểm tự đánh giá cho chỉ số mới.');
      missing.focus();
      return;
    }
    if (!newAxisBaseline.reportValidity()) return;
  }
  const usedNames = new Set();
  const inputs = [...form.querySelectorAll('[data-axis-key]:not(:disabled)'), newAxis];
  for (const input of inputs) {
    const label = input.value.trim();
    if (!label && input === newAxis) continue;
    const normalized = label.toLocaleLowerCase('vi');
    if (!label || usedNames.has(normalized)) {
      showToast(label ? 'Tên chỉ số đã có.' : 'Nhập tên cho chỉ số.');
      input.focus();
      return;
    }
    usedNames.add(normalized);
    if (input === newAxis) {
      const key = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
      existingAxes.set(key, { key, label, question });
      baselineScores[key] = Number(baseline);
    } else if (input.dataset.axisKey.startsWith('custom-')) {
      const key = input.dataset.axisKey;
      existingAxes.set(key, { ...existingAxes.get(key), key, label });
    } else {
      const key = input.dataset.axisKey;
      if (label === input.dataset.defaultLabel) delete axisLabels[key];
      else axisLabels[key] = label;
    }
  }
  userProfile.axisLabels = axisLabels;
  userProfile.customAxes = [...existingAxes.values()];
  userProfile.baselineScores = Object.keys(baselineScores).length ? baselineScores : null;
  refreshProfileAxisViews();
  openProfileRadar();
  showToast('Đã lưu các chỉ số năng lực.');
}

function selectProfileAvatar(emoji) {
  userProfile.avatarEmoji = emoji;
  const inp = document.getElementById('profileAvatarHidden');
  if (inp) inp.value = emoji;
  document.querySelectorAll('.prof-avatar-btn').forEach((b) => {
    const active = b.getAttribute('data-emoji') === emoji;
    b.className = active
      ? 'prof-avatar-btn w-9 h-9 rounded-xl border-2 border-blue-600 bg-blue-50 text-lg flex items-center justify-center'
      : 'prof-avatar-btn w-9 h-9 rounded-xl border border-slate-200 bg-white text-lg flex items-center justify-center hover:border-blue-400';
  });
}

function submitProfileEdit(e) {
  e.preventDefault();
  userProfile.name = document.getElementById('profileNameInput').value.trim() || 'Sinh viên Kano';
  userProfile.major = document.getElementById('profileMajorInput').value.trim() || 'Đại học';
  userProfile.year = document.getElementById('profileYearInput').value;
  userProfile.motto = document.getElementById('profileMottoInput').value.trim();
  const av = document.getElementById('profileAvatarHidden');
  if (av && av.value) userProfile.avatarEmoji = av.value;

  saveUserProfile();
  profileModalMode = 'view';
  renderProfileModal();
  if (typeof showToast === 'function') showToast('Đã cập nhật hồ sơ cá nhân!');
}

function submitAssessmentForm(e) {
  e.preventDefault();
  const scores = { ...userProfile.baselineScores };
  getProfileAssessmentQuestions().forEach((q) => {
    const sel = document.getElementById(`assess-${q.key}`);
    scores[q.key] = sel ? parseInt(sel.value, 10) : 60;
  });
  userProfile.baselineScores = scores;
  saveUserProfile();
  profileModalMode = 'view';
  renderProfileModal();
  renderFloatingHexHud();
  if (typeof triggerHaptic === 'function') triggerHaptic(15);
  if (typeof showToast === 'function') showToast('Đã lưu khung năng lực tự đánh giá (Lớp nét đứt)!');
}

// ============================================================================
// DUAL-LAYER HEXAGON RADAR CHART (Baseline Dashed + Live Action Solid)
// ============================================================================
function renderProfileRadarChart(axes) {
  const canvas = document.getElementById('profileRadarCanvas');
  if (!canvas || typeof Chart === 'undefined') return;

  if (profileRadarChart) {
    profileRadarChart.destroy();
    profileRadarChart = null;
  }

  const datasets = [
    createProfileRadarScoreDataset(axes.map((a) => a.score)),
    {
      label: 'Tự đánh giá',
      data: axes.map((a) => getProfileBaselineScore(a.key, 60)),
      backgroundColor: 'rgba(245, 158, 11, 0.08)',
      borderColor: '#f59e0b',
      borderWidth: 2,
      borderDash: [5, 4],
      pointBackgroundColor: '#f59e0b',
      pointRadius: 3,
    },
  ];

  profileRadarChart = createProfileRadarChart(canvas, axes.map((a) => a.label), datasets, {
    showLegend: true,
  });
}

function createProfileRadarScoreDataset(data) {
  const { stroke, fill, surface } = getProfileRadarPalette();
  return {
    label: 'Thực tế',
    data,
    backgroundColor: fill,
    borderColor: stroke,
    borderWidth: 2.5,
    pointBackgroundColor: stroke,
    pointBorderColor: surface,
    pointBorderWidth: 2,
    pointRadius: 4.5,
    pointHoverRadius: 6,
  };
}

function createProfileRadarChart(canvas, labels, datasets, { showLegend = false, compact = false, animate = !compact } = {}) {
  const { dark } = getProfileRadarPalette();
  return new Chart(canvas.getContext('2d'), {
    type: 'radar',
    data: {
      labels,
      datasets,
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: animate ? { duration: 1050, easing: 'easeOutQuart' } : false,
      plugins: {
        legend: {
          display: showLegend,
          position: 'bottom',
          labels: {
            color: dark ? '#cbd5e1' : '#475569',
            boxWidth: 12,
            font: { family: 'Inter, sans-serif', size: 11, weight: '600' },
          },
        },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.92)',
          callbacks: {
            label: (ctx) => ` ${ctx.dataset.label}: ${ctx.raw}/100`,
          },
        },
      },
      scales: {
        r: {
          min: 0,
          max: 100,
          ticks: { stepSize: 25, display: false },
          grid: { color: dark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.10)' },
          angleLines: { color: dark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.10)' },
          pointLabels: {
            color: dark ? '#e2e8f0' : '#1e293b',
            font: { family: 'Inter, sans-serif', size: compact ? 10 : 12, weight: '700' },
            ...(compact ? { callback: (label) => label.length > 15 ? `${label.slice(0, 14)}…` : label } : {}),
          },
        },
      },
    },
  });
}

// ============================================================================
// RENDER PROFILE MODAL (VIEW / EDIT / 6-QUESTION ASSESSMENT)
// ============================================================================
function renderProfileAxisCard(axis) {
  const base = getProfileBaselineScore(axis.key, null);
  return `
    <button type="button" onclick="navigateFromProfileAxis('${axis.target}')" title="Bấm để mở mục ${escapeHtml(axis.label)} và nâng điểm"
      class="profile-axis-card flex min-w-0 flex-col gap-1.5 text-left p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50/70 border border-slate-200/80 hover:border-blue-400 transition group">
      <div class="flex w-full items-start justify-between gap-1 text-xs font-bold text-slate-700 group-hover:text-blue-700">
        <span data-scroll-name class="min-w-0 break-words">${escapeHtml(axis.label)}</span>
        <span class="text-xs text-blue-600 shrink-0" aria-hidden="true">→</span>
      </div>
      <div class="flex w-full flex-wrap items-baseline justify-between gap-x-1 mt-auto">
        <span class="whitespace-nowrap text-base leading-none font-extrabold text-slate-900 tabular-nums"><span data-count-target="${axis.score}">0</span><span class="text-[10px] font-semibold text-slate-500">/100</span></span>
        ${base !== null ? `<span class="whitespace-nowrap text-[10px] text-amber-600 font-bold" title="Điểm tự đánh giá">MT ${base}</span>` : ''}
      </div>
      <div class="w-full h-1 rounded-full bg-slate-200 overflow-hidden" aria-hidden="true">
        <div class="h-full bg-blue-600 rounded-full" style="width:${axis.score}%"></div>
      </div>
    </button>`;
}

function renderProfileModal() {
  const body = document.getElementById('profileModalBody');
  if (!body) return;

  if (profileModalMode === 'axes') {
    const axes = computeHexagonStats().axes;
    body.innerHTML = `
      <form onsubmit="submitProfileAxisSettings(event)" class="space-y-4">
        <h4 class="text-sm font-extrabold text-slate-900">Chỉnh sửa chỉ số Life Pulse</h4>
        <div id="profileAxisList" class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          ${axes.map(({ key, label }) => `
            <div data-axis-row="${key}" class="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 p-2">
              <input type="text" required maxlength="48" data-axis-key="${key}" data-saved-label="${escapeHtml(label)}"
                aria-label="Tên chỉ số ${escapeHtml(label)}"
                data-default-label="${escapeHtml(typeof getThemeAxisLabel === 'function' ? getThemeAxisLabel(key) : label)}"
                value="${escapeHtml(label)}" class="min-w-0 flex-1 p-2 rounded-lg border border-slate-200 text-base sm:text-sm" />
              <button type="button" onclick="removeProfileAxis(this)" aria-label="Xóa chỉ số ${escapeHtml(label)}"
                class="min-h-[40px] shrink-0 rounded-lg px-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50">Xóa</button>
            </div>`).join('')}
        </div>
        <p ${axes.length ? 'hidden' : ''} class="rounded-xl border border-slate-200/80 bg-slate-50 p-3 text-xs text-slate-600">Chưa có chỉ số. Thêm chỉ số mới ở bên dưới.</p>
        <fieldset class="min-w-0 rounded-xl border border-slate-200 p-3 sm:p-4">
          <legend class="px-1 text-sm font-extrabold text-slate-800">Thêm chỉ số</legend>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <label class="text-xs font-semibold text-slate-700">
              Tên chỉ số
              <input type="text" name="newAxis" maxlength="48" placeholder="Ví dụ: Ngoại ngữ"
                class="mt-1 w-full p-2 rounded-xl border border-slate-200 text-base sm:text-sm" />
            </label>
            <label class="text-xs font-semibold text-slate-700">
              Điểm tự đánh giá (0–100)
              <input type="number" name="newAxisBaseline" min="0" max="100" step="1" inputmode="numeric" placeholder="0–100"
                class="mt-1 block w-full p-2 rounded-xl border border-slate-200 text-base sm:text-sm" />
            </label>
            <label class="text-xs font-semibold text-slate-700 sm:col-span-2">
              Câu hỏi tự đánh giá
              <textarea name="newAxisQuestion" rows="2" maxlength="240" placeholder="Ví dụ: Bạn tự tin giao tiếp bằng ngoại ngữ đến mức nào?"
                class="mt-1 w-full p-2 rounded-xl border border-slate-200 text-base sm:text-sm"></textarea>
            </label>
          </div>
        </fieldset>
        <div class="flex justify-end gap-2">
          <button type="button" onclick="openProfileRadar()" class="px-3 py-2 rounded-xl bg-slate-100 text-xs font-bold">Quay lại</button>
          <button type="submit" class="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">Lưu chỉ số</button>
        </div>
      </form>`;
    return;
  }

  const radarName = getThemeProfileText('radarName');
  const assessmentTitle = getThemeProfileText('assessmentTitle');

  if (profileModalMode === 'assess') {
    const questions = getProfileAssessmentQuestions();
    const maxLabel = getThemeAssessmentCopy('maxLabel', 'Xuất sắc');

    body.innerHTML = `
      <form onsubmit="submitAssessmentForm(event)" class="space-y-4">
        <div class="p-3.5 rounded-2xl ds-warn border text-xs leading-relaxed">
          <strong>${escapeHtml(assessmentTitle)} (${questions.length} chỉ số).</strong> Chọn mức tự đánh giá để đối chiếu với điểm thực tế trên ${escapeHtml(radarName)}.
        </div>
        <div class="space-y-3">
          ${questions.map(
            (q, idx) => `
            <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <label for="assess-${q.key}" class="min-w-0 break-words text-xs font-extrabold text-slate-900">${idx + 1}. ${escapeHtml(q.label)}</label>
                <span id="assess-val-${q.key}" class="ds-info shrink-0 rounded-md px-2 py-0.5 text-[11px] font-extrabold tabular-nums">${getProfileBaselineScore(q.key)}/100</span>
              </div>
              <p id="assess-question-${q.key}" class="text-xs text-slate-600 whitespace-pre-wrap">${escapeHtml(q.question)}</p>
              <input type="range" id="assess-${q.key}" min="0" max="100" step="1" value="${getProfileBaselineScore(q.key)}"
                aria-describedby="assess-question-${q.key}"
                oninput="document.getElementById('assess-val-${q.key}').textContent = this.value + '/100'" class="w-full" />
              <div class="grid grid-cols-5 text-center text-[10px] text-slate-500 font-medium tabular-nums" aria-hidden="true">
                <span class="text-left">0</span>
                <span>25</span>
                <span>50</span>
                <span>75</span>
                <span class="text-right">100</span>
              </div>
              <p class="text-right text-[10px] font-semibold text-slate-600" aria-hidden="true">${escapeHtml(maxLabel)}</p>
            </div>
          `
          ).join('')}
        </div>
        <div class="flex justify-end gap-2 pt-1">
          <button type="button" onclick="setProfileMode('view')" class="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">Quay lại</button>
          <button type="submit" class="min-h-[42px] px-5 py-2 rounded-xl bg-blue-600 text-white text-xs font-extrabold shadow-sm">Lưu &amp; Vẽ sơ đồ 2 lớp</button>
        </div>
      </form>
    `;
    lucide.createIcons();
    return;
  }

  const { axes, byKey, overall, weakest } = computeHexagonStats();
  const visibleAxes = axes.slice(0, 6);
  const extraAxes = axes.slice(6);
  const extraAxesOpen = body.querySelector('#profileExtraAxes')?.open;
  const levelInfo = typeof getLevelInfo === 'function' ? getLevelInfo() : { level: 1, xp: 0, nextCeil: 60, progressPct: 0, rankTitle: 'Tân binh' };
  const streak = typeof gamificationState !== 'undefined' ? gamificationState.streak || 1 : 1;

  // Daily Measured Metrics (Real-time today)
  const sleepH = typeof healthState !== 'undefined' ? healthState.sleepHours : 7;
  const waterC = typeof getHealthWaterCups === 'function' ? getHealthWaterCups() : 0;
  const waterG = typeof healthState !== 'undefined' ? healthState.waterGoal : 8;
  const exM = typeof healthState !== 'undefined' ? healthState.exerciseMins : 0;
  const exG = typeof healthState !== 'undefined' ? healthState.exerciseGoal : 30;
  const appMins = Math.max(1, Math.round((dailyMetrics.appUsageSeconds || 0) / 60));
  const studyMins = dailyMetrics.studyMinutes || 0;
  const focusPct = byKey.focus;

  const profileHeaderHtml =
    profileModalMode === 'edit'
      ? `
        <form onsubmit="submitProfileEdit(event)" class="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold text-slate-800">Chỉnh sửa thông tin cá nhân</span>
            <button type="button" onclick="setProfileMode('view')" class="text-xs font-semibold text-slate-500 hover:underline">Hủy</button>
          </div>
          <input type="hidden" id="profileAvatarHidden" value="${userProfile.avatarEmoji}" />
          <div class="flex flex-wrap gap-1.5">
            ${AVATAR_OPTIONS.map(
              (em) => `
              <button type="button" data-emoji="${em}" onclick="selectProfileAvatar('${em}')"
                class="prof-avatar-btn w-9 h-9 rounded-xl ${userProfile.avatarEmoji === em ? 'border-2 border-blue-600 bg-blue-50' : 'border border-slate-200 bg-white'} text-lg flex items-center justify-center">
                ${em}
              </button>
            `
            ).join('')}
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input type="text" id="profileNameInput" value="${escapeHtml(userProfile.name)}" required placeholder="Họ tên / Biệt danh"
              class="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 text-base sm:text-xs font-semibold" />
            <input type="text" id="profileMajorInput" value="${escapeHtml(userProfile.major)}" placeholder="Ngành học"
              class="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 text-base sm:text-xs" />
            <select id="profileYearInput" class="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 text-base sm:text-xs font-semibold">
              ${['Năm 1', 'Năm 2', 'Năm 3', 'Năm 4', 'Sau ĐH'].map((y) => `<option value="${y}" ${userProfile.year === y ? 'selected' : ''}>${y}</option>`).join('')}
            </select>
          </div>
          <input type="text" id="profileMottoInput" value="${escapeHtml(userProfile.motto)}" placeholder="Châm ngôn / Mục tiêu học kỳ..."
            class="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 text-base sm:text-xs" />
          <button type="submit" class="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">Lưu hồ sơ</button>
        </form>
      `
      : `
        <div class="theme-accent-gradient p-4 sm:p-5 rounded-2xl text-white space-y-3">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3.5 min-w-0">
              <div class="w-14 h-14 rounded-2xl bg-white/20 backdrop-blur-xs border border-white/30 flex items-center justify-center text-3xl shrink-0 shadow-sm">
                ${userProfile.avatarEmoji || '🎓'}
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <h4 class="text-base sm:text-lg font-extrabold truncate">${escapeHtml(userProfile.name)}</h4>
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white/20">Lv.${levelInfo.level} · ${levelInfo.rankTitle}</span>
                </div>
                <p class="text-xs opacity-90 truncate">${escapeHtml(userProfile.major)} · ${escapeHtml(userProfile.year)}</p>
                ${userProfile.motto ? `<p class="text-[11px] opacity-80 italic mt-1 line-clamp-2">"${escapeHtml(userProfile.motto)}"</p>` : ''}
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" onclick="setProfileMode('edit')" title="Chỉnh sửa hồ sơ"
                class="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1 transition">
                <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
              </button>
              <button type="button" onclick="setProfileMode('assess')" title="${escapeHtml(assessmentTitle)}"
                class="px-2.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 hover:bg-amber-300 text-xs font-extrabold flex items-center gap-1 transition">
                <i data-lucide="clipboard-check" class="w-3.5 h-3.5"></i>
                <span class="hidden sm:inline">Tự đánh giá</span>
              </button>
            </div>
          </div>

          <div class="space-y-1">
            <div class="flex justify-between text-[11px] font-semibold opacity-90">
              <span>🔥 Chuỗi ${streak} ngày · Điểm lục giác hôm nay: <strong>${overall}/100</strong></span>
              <span>Tích lũy: ${levelInfo.xp} / ${levelInfo.nextCeil} điểm</span>
            </div>
            <div class="w-full h-2 rounded-full bg-white/20 overflow-hidden">
              <div class="h-full bg-amber-300 rounded-full transition-all duration-300" style="width:${overall}%"></div>
            </div>
          </div>
        </div>
      `;

  const achListHtml =
    typeof ACHIEVEMENT_DEFS !== 'undefined' && typeof gamificationState !== 'undefined'
      ? ACHIEVEMENT_DEFS.map((def) => {
          const done = gamificationState.unlockedAchievements.includes(def.id);
          return `
            <div class="p-2.5 rounded-xl border flex items-center gap-2.5 ${
              done ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-200/80 opacity-65'
            }">
              <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                done ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'
              }">
                <i data-lucide="${def.icon}" class="w-4 h-4"></i>
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex items-center justify-between gap-1">
                  <span class="text-xs font-bold text-slate-900 truncate">${getAchievementDisplayName(def)}</span>
                  <span class="text-[10px] font-extrabold text-emerald-700 shrink-0">+${def.xp} điểm</span>
                </div>
                <p class="text-[10px] text-slate-500 truncate">${def.desc}</p>
              </div>
            </div>
          `;
        }).join('')
      : '';

  body.innerHTML = `
    <div class="space-y-4">
      ${profileHeaderHtml}

      <!-- 6 Real-Time Daily Measured Metrics -->
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <h4 class="text-xs sm:text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
            <i data-lucide="activity" class="w-4 h-4 text-emerald-600"></i>
            ${typeof getThemeProfileText === 'function' ? getThemeProfileText('dailyMetricsTitle') : 'Chỉ số đo lường hôm nay'}
          </h4>
          <span class="text-[11px] font-semibold text-slate-500">Cập nhật tự động theo ngày</span>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <div class="p-2.5 rounded-xl border ds-info">
            <div class="text-[10px] font-bold truncate">${typeof getThemeDailyMetricLabel === 'function' ? getThemeDailyMetricLabel('study') : 'Học tập'}</div>
            <div class="text-sm font-extrabold text-slate-900 mt-0.5">${formatDurationMinutes(studyMins)}</div>
          </div>
          <div class="p-2.5 rounded-xl border ds-indigo">
            <div class="text-[10px] font-bold truncate">${typeof getThemeDailyMetricLabel === 'function' ? getThemeDailyMetricLabel('focus') : 'Mức tập trung'}</div>
            <div class="text-sm font-extrabold text-slate-900 mt-0.5">${focusPct}%</div>
          </div>
          <div class="p-2.5 rounded-xl border ds-sky">
            <div class="text-[10px] font-bold truncate">${typeof getThemeDailyMetricLabel === 'function' ? getThemeDailyMetricLabel('water') : 'Uống nước'}</div>
            <div class="text-sm font-extrabold text-slate-900 mt-0.5">${waterC}/${waterG} ly</div>
          </div>
          <div class="p-2.5 rounded-xl border ds-warn">
            <div class="text-[10px] font-bold truncate">${typeof getThemeDailyMetricLabel === 'function' ? getThemeDailyMetricLabel('sleep') : 'Giấc ngủ'}</div>
            <div class="text-sm font-extrabold text-slate-900 mt-0.5">${sleepH ? formatDurationMinutes(Math.round(sleepH * 60)) : '0 giờ'} ${sleepH >= 7 ? '✓' : '⚠'}</div>
          </div>
          <div class="p-2.5 rounded-xl border ds-success">
            <div class="text-[10px] font-bold truncate">${typeof getThemeDailyMetricLabel === 'function' ? getThemeDailyMetricLabel('exercise') : 'Vận động'}</div>
            <div class="text-sm font-extrabold text-slate-900 mt-0.5">${exM}/${exG}p</div>
          </div>
          <div class="p-2.5 rounded-xl border ds-subtle">
            <div class="text-[10px] font-bold text-slate-600 truncate">${typeof getThemeDailyMetricLabel === 'function' ? getThemeDailyMetricLabel('app') : 'Dùng app'}</div>
            <div class="text-sm font-extrabold text-slate-900 mt-0.5">${formatDurationMinutes(appMins)}</div>
          </div>
        </div>
      </div>

      <!-- Dual-Layer Hexagon Radar Chart + Smart Coaching Tip -->
      <div class="profile-radar-layout">
        <div class="profile-radar-grid">
        <div id="profileRadarSection" class="flex min-w-0 flex-col p-3 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
          <div class="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <h4 class="text-xs sm:text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
              <i data-lucide="hexagon" class="w-4 h-4 shrink-0 text-blue-600" aria-hidden="true"></i>
              ${axes.length === 6 ? escapeHtml(getThemeProfileText('radarTitle')) : `${escapeHtml(radarName)} · ${axes.length} chỉ số`}
            </h4>
            <span class="whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-extrabold ds-info">${typeof getThemeProfileText === 'function' ? getThemeProfileText('overallLabel') : 'Toàn diện'}: <span data-count-target="${overall}" data-count-suffix="/100">0/100</span></span>
          </div>
          ${axes.length ? `<div class="profile-radar-canvas relative w-full">
            <canvas id="profileRadarCanvas"></canvas>
          </div>` : `<div class="space-y-2 text-sm text-slate-600">
            <p>Chưa có chỉ số để tổng hợp.</p>
            <button type="button" onclick="setProfileMode('axes')" class="font-bold text-blue-600 hover:underline">Thêm chỉ số</button>
          </div>`}
        </div>

          ${visibleAxes.length ? `<div id="profilePrimaryAxes" class="profile-primary-axes profile-axis-grid disclosure-card-grid">
            ${visibleAxes.map(renderProfileAxisCard).join('')}
          </div>` : ''}
          </div>
          ${extraAxes.length ? `<details id="profileExtraAxes" class="group" ${extraAxesOpen ? 'open' : ''}>
            ${renderExtraItemsSummary(`${extraAxes.length} chỉ số`)}
            <div class="profile-axis-grid disclosure-card-grid">
              ${extraAxes.map(renderProfileAxisCard).join('')}
            </div>
          </details>` : ''}

          <!-- Smart Coaching Recommendation (Clickable to jump straight to weakest module) -->
          ${weakest ? `<button type="button" onclick="navigateFromProfileAxis('${weakest.target}')"
            class="profile-axis-coaching flex w-full items-start gap-2.5 text-left p-3 rounded-xl ds-warn border text-xs transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2">
            <i data-lucide="lightbulb" class="mt-0.5 w-4 h-4 shrink-0" aria-hidden="true"></i>
            <div class="min-w-0 flex-1 space-y-1">
              <div class="font-extrabold">Ưu tiên nâng điểm: ${escapeHtml(weakest.label)} (${weakest.score}/100)</div>
              <p class="text-[11px] leading-relaxed">${weakest.tip}</p>
            </div>
            <span class="text-[11px] font-bold shrink-0 self-center">Đi tới →</span>
          </button>` : ''}
      </div>

      <!-- Achievements Collection -->
      <div class="space-y-2">
        <h4 class="text-xs sm:text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
          <i data-lucide="trophy" class="w-4 h-4 text-amber-500"></i>
          Bộ sưu tập Thành tựu (${typeof gamificationState !== 'undefined' ? gamificationState.unlockedAchievements.length : 0}/${typeof ACHIEVEMENT_DEFS !== 'undefined' ? ACHIEVEMENT_DEFS.length : 0})
        </h4>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${achListHtml}</div>
      </div>
    </div>
  `;

  lucide.createIcons();
  const canvas = document.getElementById('profileRadarCanvas');
  if (!canvas && profileRadarChart) {
    profileRadarChart.destroy();
    profileRadarChart = null;
  }
  disconnectObservers(profileModalObservers);
  const radarSection = document.getElementById('profileRadarSection');
  if (radarSection) {
    observeScrollReveal(
      radarSection,
      () => {
        if (canvas?.isConnected) renderProfileRadarChart(axes);
        animateProgressNumbers(radarSection);
      },
      profileModalObservers
    );
  }
  const primaryAxesEl = document.getElementById('profilePrimaryAxes');
  if (primaryAxesEl) {
    observeScrollReveal(
      primaryAxesEl,
      () => animateProgressNumbers(primaryAxesEl),
      profileModalObservers
    );
  }
  const extraAxesEl = document.getElementById('profileExtraAxes');
  if (extraAxesEl) {
    const animateExtras = () => {
      if (extraAxesEl.open) animateProgressNumbers(extraAxesEl);
    };
    extraAxesEl.addEventListener('toggle', animateExtras);
    if (extraAxesEl.open) {
      observeScrollReveal(extraAxesEl, animateExtras, profileModalObservers);
    }
  }
}
