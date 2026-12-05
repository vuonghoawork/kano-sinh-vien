// ============================================================================
// KANO SINH VIÊN — SMART PROACTIVE REMINDERS ENGINE
// Reminds: 15m before Timetable class · 3d/1d/0d before Exam · Water · Sleep
// ============================================================================

const SMART_REMINDER_CFG_KEY = 'kano_sv_reminders_v1';
const SMART_REMINDER_LOG_KEY = 'kano_sv_reminded_log_v1';

let smartReminderCfg = {
  enabled: true,
  classBefore15: true,
  examCountdown: true,
  waterInterval: true,
  sleepReminder: true,
};
let smartReminderTimer = null;

function loadSmartReminderCfg() {
  try {
    const raw = localStorage.getItem(SMART_REMINDER_CFG_KEY);
    if (raw) {
      smartReminderCfg = { ...smartReminderCfg, ...JSON.parse(raw) };
    }
  } catch (e) {}
  updateSmartReminderHeaderBtn();
}

function saveSmartReminderCfg() {
  try {
    localStorage.setItem(SMART_REMINDER_CFG_KEY, JSON.stringify(smartReminderCfg));
  } catch (e) {}
  updateSmartReminderHeaderBtn();
}

function getTodayReminderLog() {
  const today = typeof getOffsetDateStr === 'function' ? getOffsetDateStr(0) : new Date().toISOString().slice(0, 10);
  try {
    const raw = localStorage.getItem(SMART_REMINDER_LOG_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && parsed.date === today && Array.isArray(parsed.keys)) return parsed;
  } catch (e) {}
  return { date: today, keys: [] };
}

function markRemindedToday(key) {
  const log = getTodayReminderLog();
  if (!log.keys.includes(key)) {
    log.keys.push(key);
    try {
      localStorage.setItem(SMART_REMINDER_LOG_KEY, JSON.stringify(log));
    } catch (e) {}
  }
}

function wasRemindedToday(key) {
  return getTodayReminderLog().keys.includes(key);
}

function updateSmartReminderHeaderBtn() {
  const btn = document.getElementById('headerReminderBtn');
  const dot = document.getElementById('headerReminderDot');
  if (!btn) return;
  const enabled = Boolean(smartReminderCfg.enabled);
  btn.dataset.remindersActive = String(enabled);
  if (dot) dot.classList.toggle('hidden', !enabled);
}

function dispatchSmartReminder(title, body, targetTab = '') {
  if (typeof showToast === 'function') {
    showToast(`🔔 ${title}: ${body}`);
  }
  if (typeof triggerHaptic === 'function') triggerHaptic(12);

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const n = new Notification(title, {
        body,
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png',
      });
      n.onclick = () => {
        window.focus();
        if (targetTab && typeof switchTab === 'function') switchTab(targetTab);
        n.close();
      };
    } catch (e) {}
  }
}

function parseHHMMToMinutes(str) {
  const m = String(str || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return -1;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function getSmartReminderStatusSummary() {
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();

  // 1. Next class today
  let nextClass = null;
  if (typeof getTodayTimetableClasses === 'function') {
    const classes = getTodayTimetableClasses() || [];
    for (const c of classes) {
      let startStr = c.start || '';
      if (!startStr && typeof getPeriodTimeRange === 'function' && c.startPeriod) {
        startStr = getPeriodTimeRange(c.startPeriod, c.endPeriod || c.startPeriod).start;
      }
      const sMin = parseHHMMToMinutes(startStr);
      if (sMin >= nowMins) {
        nextClass = { ...c, startStr, minsLeft: sMin - nowMins };
        break;
      }
    }
  }

  // 2. Upcoming exams within 14 days
  const upcomingExams = [];
  if (typeof examsState !== 'undefined' && examsState && examsState.semesters && typeof getExamCountdownInfo === 'function') {
    Object.values(examsState.semesters).forEach((sem) => {
      (sem.rows || []).forEach((r) => {
        const cd = getExamCountdownInfo(r.examDate, r.startTime);
        if (cd.diffDays !== null && cd.diffDays >= 0 && cd.diffDays <= 14) {
          upcomingExams.push({ ...r, diffDays: cd.diffDays, cdLabel: cd.label });
        }
      });
    });
    upcomingExams.sort((a, b) => a.diffDays - b.diffDays);
  }

  // 3. Water & sleep
  const waterCups = typeof healthState !== 'undefined' ? Number(healthState.waterCups) || 0 : 0;
  const waterGoal = typeof healthState !== 'undefined' ? Number(healthState.waterGoal) || 8 : 8;

  return { nextClass, upcomingExams, waterCups, waterGoal };
}

function runSmartReminderCheck() {
  if (!smartReminderCfg.enabled) return;
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const status = getSmartReminderStatusSummary();

  // 1. 15 minutes before Timetable class
  if (smartReminderCfg.classBefore15 && status.nextClass) {
    const nc = status.nextClass;
    if (nc.minsLeft >= 0 && nc.minsLeft <= 15) {
      const key = `class_${nc.subject}_${nc.startStr}`;
      if (!wasRemindedToday(key)) {
        markRemindedToday(key);
        dispatchSmartReminder(
          'Sắp đến giờ học!',
          `${nc.subject} bắt đầu sau ${nc.minsLeft} phút (${nc.startStr}${nc.room ? ` · Phòng ${nc.room}` : ''}).`,
          'timetable'
        );
      }
    }
  }

  // 2. Exam countdown (3 days, 1 day, Today)
  if (smartReminderCfg.examCountdown && status.upcomingExams.length > 0) {
    status.upcomingExams.forEach((ex) => {
      if (ex.diffDays === 3 || ex.diffDays === 1 || ex.diffDays === 0) {
        const key = `exam_${ex.code}_${ex.examDate}_d${ex.diffDays}`;
        if (!wasRemindedToday(key)) {
          markRemindedToday(key);
          const whenTxt = ex.diffDays === 0 ? 'HÔM NAY' : ex.diffDays === 1 ? 'NGÀY MAI' : 'còn 3 ngày nữa';
          dispatchSmartReminder(
            `Nhắc lịch thi (${whenTxt})`,
            `${ex.code} — ${ex.name} (${ex.examDate}${ex.startTime ? ` lúc ${ex.startTime}` : ''}${ex.room ? ` · ${ex.room}` : ''}).`,
            'exams'
          );
        }
      }
    });
  }

  // 3. Water reminder every 90 mins between 08:00 and 21:00 if below goal
  if (smartReminderCfg.waterInterval && now.getHours() >= 8 && now.getHours() <= 21) {
    if (status.waterCups < status.waterGoal) {
      const slot = Math.floor((nowMins - 480) / 90);
      if (slot >= 1) {
        const key = `water_slot_${slot}`;
        if (!wasRemindedToday(key)) {
          markRemindedToday(key);
          dispatchSmartReminder(
            'Nhắc uống nước 💧',
            `Bạn mới uống ${status.waterCups}/${status.waterGoal} ly hôm nay — đứng dậy uống 1 ly nước nhé!`,
            'health'
          );
        }
      }
    }
  }

  // 4. Sleep reminder at 22:45
  if (smartReminderCfg.sleepReminder && nowMins >= 22 * 60 + 45 && nowMins <= 23 * 60 + 30) {
    const key = 'sleep_2245';
    if (!wasRemindedToday(key)) {
      markRemindedToday(key);
      dispatchSmartReminder(
        'Nhắc đi ngủ sớm 🌙',
        'Đã gần 23h — tắt màn hình và ngủ đủ 7–8 tiếng để giữ phong độ học tập ngày mai nhé!',
        'health'
      );
    }
  }
}

function toggleSmartReminderSetting(field, button) {
  const restoreFocus = document.activeElement === button;
  smartReminderCfg[field] = !smartReminderCfg[field];
  saveSmartReminderCfg();
  renderSmartReminderModal();
  if (restoreFocus) document.getElementById(button.id)?.focus({ preventScroll: true });
  if (smartReminderCfg.enabled) runSmartReminderCheck();
}

async function requestSmartNotificationPermission() {
  if (typeof Notification === 'undefined') {
    if (typeof showToast === 'function') showToast('Trình duyệt hiện tại không hỗ trợ thông báo đẩy hệ thống (vẫn nhắc trực tiếp trong web).');
    return;
  }
  try {
    const perm = await Notification.requestPermission();
    renderSmartReminderModal();
    if (perm === 'granted') {
      dispatchSmartReminder('Đã bật Thông báo Kano Sinh Viên!', 'Bạn sẽ nhận nhắc trước ca học 15p, nhắc lịch thi 3 ngày/1 ngày, uống nước & ngủ sớm.');
    } else if (typeof showToast === 'function') {
      showToast('Bạn đã từ chối thông báo hệ thống — web vẫn sẽ hiển thị nhắc việc trực tiếp trên màn hình.');
    }
  } catch (e) {}
}

function openSmartReminderModal() {
  const modal = document.getElementById('smartReminderModal');
  if (!modal) return;
  renderSmartReminderModal();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeSmartReminderModal() {
  const modal = document.getElementById('smartReminderModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function renderSmartReminderModal() {
  const body = document.getElementById('smartReminderBody');
  if (!body) return;
  const st = getSmartReminderStatusSummary();
  const notifPerm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  const permissionTone = {
    granted: 'ds-success', denied: 'ds-danger', default: 'ds-warn', unsupported: 'ds-subtle',
  }[notifPerm];

  const rowToggle = (field, icon, title, desc) => {
    const on = Boolean(smartReminderCfg[field]);
    return `
      <button type="button" id="reminder-toggle-${field}" onclick="toggleSmartReminderSetting('${field}', this)" aria-pressed="${on}"
        aria-label="${title}" aria-describedby="reminder-desc-${field}"
        class="theme-studio-option smart-reminder-rule w-full p-3 rounded-xl border flex items-center justify-between gap-3 text-left transition">
        <div class="flex items-start gap-2.5 min-w-0">
          <span class="smart-reminder-rule-icon ds-surface flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border" aria-hidden="true">
            <i data-lucide="${icon}" class="h-4 w-4"></i>
          </span>
          <div class="min-w-0">
            <div class="text-xs font-extrabold">${title}</div>
            <div id="reminder-desc-${field}" class="smart-reminder-secondary text-[11px] mt-0.5">${desc}</div>
          </div>
        </div>
        <span class="smart-reminder-toggle-state ds-subtle px-2.5 py-1 rounded-full border text-[10px] font-extrabold shrink-0" aria-hidden="true">${on ? 'BẬT' : 'TẮT'}</span>
      </button>
    `;
  };

  body.innerHTML = `
    <div class="space-y-3.5">
      <!-- Live Upcoming Radar -->
      <div class="ds-subtle p-3.5 rounded-2xl border space-y-2 text-xs">
        <div class="font-extrabold flex items-center gap-1.5">
          <i data-lucide="radar" class="w-4 h-4" aria-hidden="true"></i>
          Trạng thái nhắc việc hôm nay
        </div>
        <div class="smart-reminder-secondary space-y-1.5 text-[11px]">
          <div class="flex items-center justify-between gap-2">
            <span>📚 Ca học tiếp theo:</span>
            <strong class="truncate">${
              st.nextClass
                ? `${escapeHtml(st.nextClass.subject)} (${escapeHtml(st.nextClass.startStr)} · còn ${st.nextClass.minsLeft}p)`
                : 'Hôm nay không còn ca học'
            }</strong>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span>📝 Kỳ thi trong 14 ngày tới:</span>
            <strong>${
              st.upcomingExams.length > 0
                ? `${escapeHtml(st.upcomingExams[0].code)} (${escapeHtml(st.upcomingExams[0].cdLabel)})`
                : 'Chưa có lịch thi gần'
            }</strong>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span>💧 Nước uống hôm nay:</span>
            <strong>${st.waterCups} / ${st.waterGoal} ly</strong>
          </div>
        </div>
      </div>

      <!-- Master & Per-Rule Toggles -->
      <div class="space-y-2">
        ${rowToggle('enabled', 'bell-ring', 'Bật Nhắc việc thông minh', 'Hiển thị nhắc tự động trong ứng dụng (và thông báo trình duyệt nếu cấp quyền)')}
        ${rowToggle('classBefore15', 'calendar-clock', 'Nhắc trước ca học TKB 15 phút', 'Tự đọc Thời khóa biểu hôm nay và báo tên môn + phòng học')}
        ${rowToggle('examCountdown', 'clipboard-list', 'Nhắc lịch thi (trước 3 ngày / 1 ngày / Hôm nay)', 'Nhắc sớm để ôn bài và chuẩn bị phòng thi, giờ thi')}
        ${rowToggle('waterInterval', 'droplet', 'Nhắc uống nước định kỳ (mỗi 90 phút)', 'Chỉ nhắc khung 08:00–21:00 khi chưa đạt mục tiêu ly nước')}
        ${rowToggle('sleepReminder', 'moon', 'Nhắc đi ngủ sớm (22:45)', 'Giữ nhịp sinh học ngủ đủ 7–8 tiếng mỗi ngày')}
      </div>

      <!-- Browser Notification Permission -->
      <div class="smart-reminder-section-divider pt-2 flex items-center justify-between gap-2 flex-wrap border-t">
        <span class="smart-reminder-secondary text-[11px] font-semibold">
          Thông báo hệ thống: <strong class="${permissionTone} rounded-md border px-1.5 py-0.5">${
            notifPerm === 'granted' ? 'Đã cấp quyền ✓' : notifPerm === 'denied' ? 'Đang bị chặn' : notifPerm === 'unsupported' ? 'Không hỗ trợ' : 'Chưa bật'
          }</strong>
        </span>
        <div class="flex items-center gap-2">
          ${
            notifPerm !== 'granted' && notifPerm !== 'unsupported'
              ? `<button type="button" onclick="requestSmartNotificationPermission()"
                  class="smart-reminder-action theme-accent-gradient px-3 py-1.5 rounded-xl border text-xs font-bold transition">Bật thông báo đẩy</button>`
              : `<button type="button" onclick="dispatchSmartReminder('Thử nhắc việc thông minh', 'Hệ thống nhắc việc Kano Sinh Viên đang hoạt động ổn định!')"
                  class="theme-studio-option px-3 py-1.5 rounded-xl border text-xs font-bold transition">Thử thông báo</button>`
          }
        </div>
      </div>
    </div>
  `;
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function initSmartReminders() {
  loadSmartReminderCfg();
  if (smartReminderTimer) clearInterval(smartReminderTimer);
  setTimeout(runSmartReminderCheck, 4000);
  smartReminderTimer = setInterval(runSmartReminderCheck, 60000);
}

if (document.readyState === 'complete') {
  setTimeout(initSmartReminders, 200);
} else {
  window.addEventListener('load', () => setTimeout(initSmartReminders, 200));
}
