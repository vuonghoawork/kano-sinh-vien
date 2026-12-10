// ============================================================================
// KANO SINH VIÊN — SMART PROACTIVE REMINDERS ENGINE
// Reminds: 15m before Timetable class · 3d/1d/0d before Exam · Water · Sleep
// ============================================================================

const SMART_REMINDER_CFG_KEY = 'kano_sv_reminders_v1';
const SMART_REMINDER_LOG_KEY = 'kano_sv_reminded_log_v1';
const REMINDER_INBOX_KEY = 'kano_reminder_inbox_v1';
const reminderPageTitle = document.title;
const desktopReminderQuery = window.matchMedia('(min-width: 1024px)');
let reminderInbox = [];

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
  const permissionGranted = typeof Notification !== 'undefined' && Notification.permission === 'granted';
  if (dot) dot.classList.toggle('hidden', !permissionGranted);
}

function updateReminderInbox(edit) {
  try {
    const saved = JSON.parse(localStorage.getItem(REMINDER_INBOX_KEY));
    if (Array.isArray(saved)) reminderInbox = saved.filter((item) => !item.read);
  } catch (error) {}

  if (edit) {
    edit(reminderInbox);
    try { localStorage.setItem(REMINDER_INBOX_KEY, JSON.stringify(reminderInbox)); } catch (error) {}
  }

  const unread = reminderInbox.length;
  const title = desktopReminderQuery.matches && unread ? `(${unread}) ${reminderPageTitle}` : reminderPageTitle;
  if (document.title !== title) document.title = title;

  const inbox = document.getElementById('desktopReminderInbox');
  if (!inbox) return;
  const wasHidden = inbox.hidden;
  inbox.hidden = unread === 0;
  if (inbox.hidden) inbox.open = false;
  if (wasHidden !== inbox.hidden) {
    if (typeof repositionFloatingWidgetsForBell === 'function') {
      repositionFloatingWidgetsForBell(true);
    } else {
      if (typeof positionFloatingAiFab === 'function') positionFloatingAiFab(true);
      if (typeof positionFloatingHexHud === 'function') positionFloatingHexHud(true);
    }
  }
  const count = document.getElementById('desktopReminderCount');
  count.hidden = unread === 0;
  count.textContent = unread;
  inbox.querySelector('summary').setAttribute('aria-label', `Hộp thông báo, ${unread} chưa đọc`);
  document.getElementById('desktopReminderReadAll').disabled = unread === 0;

  const list = document.getElementById('desktopReminderList');
  const focusedId = list.contains(document.activeElement) ? document.activeElement.dataset.reminderId : '';
  const items = reminderInbox.map((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme-studio-option desktop-reminder-item';
    button.dataset.reminderId = item.id;
    button.setAttribute('data-unread', '');
    const title = document.createElement('strong');
    title.textContent = item.title;
    const message = document.createElement('small');
    message.textContent = item.body;
    button.append(title, message);
    button.addEventListener('click', () => {
      dismissReminder(item.id);
      if (item.targetTab && typeof switchTab === 'function') {
        inbox.open = false;
        switchTab(item.targetTab);
      }
      const focusTarget = inbox.hidden
        ? document.getElementById('headerReminderBtn')
        : inbox.open ? list.firstElementChild : inbox.querySelector('summary');
      focusTarget?.focus({ preventScroll: true });
    });
    return button;
  });
  list.replaceChildren(...items);
  items.find((item) => item.dataset.reminderId === focusedId)?.focus({ preventScroll: true });
}

function dismissReminder(id) {
  updateReminderInbox((items) => {
    const index = items.findIndex((entry) => entry.id === id);
    if (index !== -1) items.splice(index, 1);
  });
}

async function dispatchSmartReminder(title, body, targetTab = '') {
  const reminderId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  updateReminderInbox((items) => {
    items.unshift({ id: reminderId, title, body, targetTab });
    if (items.length > 50) items.length = 50;
  });
  if (typeof showToast === 'function') {
    showToast(`🔔 ${title}: ${body}`);
  }
  if (typeof triggerHaptic === 'function') triggerHaptic(12);

  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;

  const options = { body, icon: './icons/icon-192.png', badge: './icons/icon-192.png', data: { targetTab, reminderId } };
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.active) {
      await registration.showNotification(title, options);
      return true;
    }
  } catch (error) {
    // Fall back to a page notification when the service worker is unavailable.
  }

  try {
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      dismissReminder(reminderId);
      if (targetTab && typeof switchTab === 'function') switchTab(targetTab);
      notification.close();
    };
    return true;
  } catch (error) {
    return false;
  }
}

async function testSmartNotification() {
  const status = document.getElementById('smartReminderTestStatus');
  const sent = await dispatchSmartReminder('Thử nhắc việc thông minh', 'Đây là thông báo thử từ Kano Sinh Viên.');
  if (!status) return;
  if (sent) {
    status.textContent = 'Trình duyệt đã nhận yêu cầu gửi. Hãy kiểm tra trung tâm thông báo và chế độ Không làm phiền.';
  } else if (location.protocol === 'file:' || !window.isSecureContext) {
    status.textContent = 'Thông báo hệ thống cần địa chỉ HTTPS hoặc localhost trên thiết bị đang thử.';
  } else if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
    status.textContent = 'Hãy cho phép thông báo cho trang này trong cài đặt trình duyệt rồi thử lại.';
  } else {
    status.textContent = 'Trình duyệt chưa gửi được thông báo hệ thống. Tải lại trang và thử lại.';
  }
}

navigator.serviceWorker?.addEventListener('message', (event) => {
  if (event.data?.type !== 'kano-reminder-open-tab') return;
  const { reminderId, targetTab } = event.data;
  if (typeof reminderId === 'string') dismissReminder(reminderId);
  if (typeof targetTab === 'string' && targetTab && typeof switchTab === 'function') switchTab(targetTab);
});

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

  // 1. 45 minutes before Timetable class
  if (smartReminderCfg.classBefore15 && status.nextClass) {
    const nc = status.nextClass;
    if (nc.minsLeft >= 0 && nc.minsLeft <= 45) {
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

  // 4. Sleep reminder at 22:15
  if (smartReminderCfg.sleepReminder && nowMins >= 22 * 60 + 15 && nowMins <= 23 * 60 + 30) {
    const key = 'sleep_2215';
    if (!wasRemindedToday(key)) {
      markRemindedToday(key);
      dispatchSmartReminder(
        'Nhắc đi ngủ sớm 🌙',
        'Đã 22:15 — chuẩn bị tắt màn hình và ngủ đủ 7–8 tiếng để giữ phong độ học tập ngày mai nhé!',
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
    updateSmartReminderHeaderBtn();
    renderSmartReminderModal();
    if (perm === 'granted') {
      await testSmartNotification();
    } else if (typeof showToast === 'function') {
      showToast('Bạn đã từ chối thông báo hệ thống — web vẫn sẽ hiển thị nhắc việc trực tiếp trên màn hình.');
    }
  } catch (e) {
    if (typeof showToast === 'function') showToast('Trình duyệt chưa cấp được quyền thông báo. Hãy kiểm tra cài đặt quyền của trang.');
  }
}

function openSmartReminderModal() {
  const modal = document.getElementById('smartReminderModal');
  if (!modal) return;
  attachTelegramLinkWatcher();
  fetchTelegramBotUsernameOnce();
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

// ============================================================================
// PERSONAL TELEGRAM REMINDER BOT CONNECTION (1-Click Deep-Link)
// ============================================================================
const KANO_WEBHOOK_BASE = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev';
let tgBotUsernameCache = '';
let tgBotInfoFetching = false;
let tgLinkState = null; // null | { chatId, username, firstName, enabled, nightlyTkb, exam1h }
let tgLinkRef = null;
let tgLinkListener = null;
let tgLinkWatchedUid = '';

function getReminderSignedInUser() {
  if (typeof window.getKanoCurrentUser === 'function') {
    const u = window.getKanoCurrentUser();
    if (u && u.uid) return u;
  }
  return null;
}

function fetchTelegramBotUsernameOnce() {
  if (tgBotUsernameCache || tgBotInfoFetching) return;
  tgBotInfoFetching = true;
  fetch(`${KANO_WEBHOOK_BASE}/bot-info`, { cache: 'no-store' })
    .then((r) => r.json())
    .then((data) => {
      if (data && data.botUsername) {
        tgBotUsernameCache = String(data.botUsername).replace(/^@/, '').trim();
        const modal = document.getElementById('smartReminderModal');
        if (modal && !modal.classList.contains('hidden')) renderSmartReminderModal();
      }
    })
    .catch(() => {})
    .finally(() => {
      tgBotInfoFetching = false;
    });
}

function attachTelegramLinkWatcher() {
  const user = getReminderSignedInUser();
  const uid = user?.uid || '';
  if (!uid) {
    if (tgLinkRef && tgLinkListener) {
      try { tgLinkRef.off('value', tgLinkListener); } catch (_) {}
    }
    tgLinkRef = null;
    tgLinkListener = null;
    tgLinkWatchedUid = '';
    tgLinkState = null;
    return;
  }
  if (tgLinkWatchedUid === uid && tgLinkRef) return;
  if (tgLinkRef && tgLinkListener) {
    try { tgLinkRef.off('value', tgLinkListener); } catch (_) {}
  }
  tgLinkRef = null;
  tgLinkListener = null;
  tgLinkWatchedUid = uid;

  const db = typeof window.getKanoFirebaseDb === 'function' ? window.getKanoFirebaseDb() : null;
  if (!db) return;
  const ref = db.ref(`telegram_links/${uid}`);
  const listener = (snap) => {
    if (tgLinkRef !== ref) return;
    const val = snap && typeof snap.val === 'function' ? snap.val() : null;
    tgLinkState = val && val.chatId ? val : null;
    const modal = document.getElementById('smartReminderModal');
    if (modal && !modal.classList.contains('hidden')) renderSmartReminderModal();
  };
  tgLinkRef = ref;
  tgLinkListener = listener;
  ref.on('value', listener, () => {});
}

function toggleTelegramReminderPref(field) {
  const user = getReminderSignedInUser();
  const db = typeof window.getKanoFirebaseDb === 'function' ? window.getKanoFirebaseDb() : null;
  if (!user || !user.uid || !db || !tgLinkState) return;
  const nextVal = tgLinkState[field] === false ? true : false;
  tgLinkState[field] = nextVal;
  db.ref(`telegram_links/${user.uid}/${field}`).set(nextVal).catch(() => {});
  renderSmartReminderModal();
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
}

function disconnectTelegramBot() {
  const user = getReminderSignedInUser();
  const db = typeof window.getKanoFirebaseDb === 'function' ? window.getKanoFirebaseDb() : null;
  if (!user || !user.uid || !db) return;
  db.ref(`telegram_links/${user.uid}`).remove().catch(() => {});
  tgLinkState = null;
  renderSmartReminderModal();
  if (typeof showToast === 'function') showToast('Đã ngắt kết nối Bot Telegram.');
}

function renderTelegramReminderSectionHtml() {
  const user = getReminderSignedInUser();
  if (!user || !user.uid) {
    return `
      <div class="ds-subtle p-3.5 rounded-2xl border space-y-2 text-xs">
        <div class="flex items-center justify-between gap-2">
          <div class="font-extrabold flex items-center gap-1.5">
            <i data-lucide="send" class="w-4 h-4 text-sky-500"></i>
            <span>Bot Nhắc lịch Telegram (Miễn phí)</span>
          </div>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200/80">20:00 &amp; Thi 1h</span>
        </div>
        <p class="smart-reminder-secondary text-[11px] leading-relaxed">
          Nhận tin nhắn nhắc TKB ngày mai lúc <strong>20:00 mỗi tối</strong> và cảnh báo <strong>trước giờ thi 1 tiếng</strong> trực tiếp trên Telegram.
        </p>
        <button type="button" onclick="closeSmartReminderModal(); window.openAccountSyncModal && window.openAccountSyncModal();"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">
          <i data-lucide="log-in" class="w-3.5 h-3.5"></i>
          <span>Đăng nhập Google để kết nối Telegram</span>
        </button>
      </div>`;
  }

  if (tgLinkState && tgLinkState.chatId) {
    const tgDisplay = tgLinkState.username ? `@${tgLinkState.username}` : (tgLinkState.firstName || 'Telegram');
    const nightlyOn = tgLinkState.nightlyTkb !== false && tgLinkState.enabled !== false;
    const exam1hOn = tgLinkState.exam1h !== false && tgLinkState.enabled !== false;
    return `
      <div class="ds-subtle p-3.5 rounded-2xl border space-y-2.5 text-xs">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="font-extrabold flex items-center gap-1.5">
            <i data-lucide="send" class="w-4 h-4 text-sky-500"></i>
            <span>Bot Nhắc lịch Telegram</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200/80">✓ Đã kết nối (${escapeHtml(tgDisplay)})</span>
          </div>
          <button type="button" onclick="disconnectTelegramBot()"
            class="text-[11px] font-bold text-rose-500 hover:underline">Ngắt kết nối</button>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" onclick="toggleTelegramReminderPref('nightlyTkb')"
            class="px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition ${
              nightlyOn ? 'bg-sky-50 text-sky-800 border-sky-200' : 'bg-slate-100 text-slate-500 border-slate-200'
            }">
            📅 Nhắc TKB 20:00: ${nightlyOn ? 'BẬT' : 'TẮT'}
          </button>
          <button type="button" onclick="toggleTelegramReminderPref('exam1h')"
            class="px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition ${
              exam1hOn ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-slate-100 text-slate-500 border-slate-200'
            }">
            ⏰ Nhắc thi trước 1 tiếng: ${exam1hOn ? 'BẬT' : 'TẮT'}
          </button>
        </div>
        <p class="smart-reminder-secondary text-[10.5px]">Mẹo: Nhắn <code>/today</code> hoặc <code>/tomorrow</code> cho Bot bất cứ lúc nào để xem nhanh lịch.</p>
      </div>`;
  }

  const deepLink = tgBotUsernameCache
    ? `https://t.me/${encodeURIComponent(tgBotUsernameCache)}?start=link_${encodeURIComponent(user.uid)}`
    : '';
  return `
    <div class="ds-subtle p-3.5 rounded-2xl border space-y-2.5 text-xs">
      <div class="flex items-center justify-between gap-2">
        <div class="font-extrabold flex items-center gap-1.5">
          <i data-lucide="send" class="w-4 h-4 text-sky-500"></i>
          <span>Bot Nhắc lịch Telegram (Miễn phí)</span>
        </div>
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200/80">1 chạm</span>
      </div>
      <p class="smart-reminder-secondary text-[11px] leading-relaxed">
        Bấm nút dưới rồi chọn <strong>Start (Bắt đầu)</strong> trên Telegram để tự động nhận lịch học ngày mai lúc <strong>20:00 mỗi tối</strong> &amp; nhắc <strong>trước giờ thi 1 tiếng</strong>.
      </p>
      ${
        deepLink
          ? `<a href="${deepLink}" target="_blank" rel="noopener noreferrer"
               class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-extrabold shadow-xs hover:brightness-105 transition"
               style="background:linear-gradient(135deg,#0ea5e9 0%,#0284c7 100%);">
               <i data-lucide="send" class="w-3.5 h-3.5"></i>
               <span>Kết nối Telegram ngay</span>
               <i data-lucide="external-link" class="w-3 h-3 opacity-80"></i>
             </a>`
          : `<span class="smart-reminder-secondary text-[11px] italic">Đang lấy liên kết Bot Telegram...</span>`
      }
    </div>`;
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
        ${rowToggle('classBefore15', 'calendar-clock', 'Nhắc trước ca học TKB 45 phút', 'Tự đọc Thời khóa biểu hôm nay và báo tên môn + phòng học')}
        ${rowToggle('examCountdown', 'clipboard-list', 'Nhắc lịch thi (trước 3 ngày / 1 ngày / Hôm nay)', 'Nhắc sớm để ôn bài và chuẩn bị phòng thi, giờ thi')}
        ${rowToggle('waterInterval', 'droplet', 'Nhắc uống nước định kỳ (mỗi 90 phút)', 'Chỉ nhắc khung 08:00–21:00 khi chưa đạt mục tiêu ly nước')}
        ${rowToggle('sleepReminder', 'moon', 'Nhắc đi ngủ sớm (22:15)', 'Giữ nhịp sinh học ngủ đủ 7–8 tiếng mỗi ngày')}
      </div>

      <!-- Personal Telegram Reminder Bot -->
      ${renderTelegramReminderSectionHtml()}

      <!-- Browser Notification Permission -->
      <div class="smart-reminder-section-divider pt-2 flex items-center justify-between gap-2 flex-wrap border-t">
        <span class="smart-reminder-secondary text-[11px] font-semibold">
          Thông báo hệ thống: <strong class="${permissionTone} rounded-md border px-1.5 py-0.5">${
            notifPerm === 'granted' ? 'Đã cấp quyền ✓' : notifPerm === 'denied' ? 'Đang bị chặn' : notifPerm === 'unsupported' ? 'Không hỗ trợ' : 'Chưa bật'
          }</strong>
        </span>
        <div class="flex items-center gap-2">
          ${
            notifPerm === 'default'
              ? `<button type="button" onclick="requestSmartNotificationPermission()"
                  class="smart-reminder-action theme-accent-gradient px-3 py-1.5 rounded-xl border text-xs font-bold transition">Bật thông báo hệ thống</button>`
              : `<button type="button" onclick="testSmartNotification()"
                  class="theme-studio-option px-3 py-1.5 rounded-xl border text-xs font-bold transition">Thử thông báo</button>`
          }
        </div>
        <p id="smartReminderTestStatus" class="smart-reminder-secondary w-full text-[11px]" aria-live="polite"></p>
      </div>
    </div>
  `;
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function initSmartReminders() {
  loadSmartReminderCfg();
  const url = new URL(window.location.href);
  const openedReminder = url.searchParams.get('kanoReminder');
  if (openedReminder) {
    dismissReminder(openedReminder);
    url.searchParams.delete('kanoReminder');
    history.replaceState(history.state, '', url);
  }
  if (smartReminderTimer) clearInterval(smartReminderTimer);
  setTimeout(runSmartReminderCheck, 4000);
  smartReminderTimer = setInterval(runSmartReminderCheck, 60000);
}

const reminderInboxPanel = document.getElementById('desktopReminderInbox');
if (reminderInboxPanel) {
  document.getElementById('desktopReminderReadAll').addEventListener('click', () => {
    updateReminderInbox((items) => { items.length = 0; });
    document.getElementById('headerReminderBtn')?.focus({ preventScroll: true });
  });
  reminderInboxPanel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !reminderInboxPanel.open) return;
    event.stopPropagation();
    reminderInboxPanel.open = false;
    reminderInboxPanel.querySelector('summary').focus({ preventScroll: true });
  });
  desktopReminderQuery.addEventListener('change', () => updateReminderInbox());
  window.addEventListener('storage', (event) => {
    if (event.key === REMINDER_INBOX_KEY) {
      if (event.newValue === null) reminderInbox = [];
      updateReminderInbox();
    }
  });
  updateReminderInbox();
}

window.addEventListener('focus', updateSmartReminderHeaderBtn);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) updateSmartReminderHeaderBtn();
});

if (typeof Notification !== 'undefined' && navigator.permissions?.query) {
  navigator.permissions.query({ name: 'notifications' })
    .then((permission) => {
      permission.addEventListener('change', updateSmartReminderHeaderBtn);
      updateSmartReminderHeaderBtn();
    })
    .catch(() => {
      // Focus and visibility events cover browsers without a permission observer.
    });
}

if (document.readyState === 'complete') {
  setTimeout(initSmartReminders, 200);
} else {
  window.addEventListener('load', () => setTimeout(initSmartReminders, 200));
}
