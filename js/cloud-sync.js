// ============================================================================
// KANO SINH VIÊN — 2-WAY REALTIME CLOUD SYNC + ADMIN / MEMBER ROLE SYSTEM
// Features:
// 1. Google Sign-In + Realtime 2-Way Sync (users/$uid/kano_backup)
// 2. Role-Based Access Control: Admin (/admins/$uid === true) vs Member
// 3. Auto-hides technical Firebase Config UI from regular Members
// 4. Realtime Global Announcement Banner (Admin broadcast -> all users)
// 5. Shared Starter Templates (Admin publishes Kanban/Habit pack -> 1-click import)
// 6. Lightweight Member Directory (presence only; private data stays 100% isolated)
// ============================================================================

(function initKanoCloudSyncModule() {
  const FIREBASE_CFG_KEY = 'kano_sv_firebase_cfg_v1';
  const DEVICE_ID_KEY = 'kano_sv_device_id_v1';
  const LOCAL_META_KEY = 'kano_sv_cloud_meta_v1';
  const DISMISSED_ANN_KEY = 'kano_sv_dismissed_ann_v1';

  // Cấu hình mặc định của project Firebase (thành viên mở web là bấm Đăng nhập Google ngay)
  const DEFAULT_FIREBASE_CONFIG = {
    apiKey: 'AIzaSyBt9MZjUJdpCRSl5ZefIo4uvk1yD5UgPrY',
    authDomain: 'kano-sinh-vien-sync.firebaseapp.com',
    databaseURL: 'https://kano-sinh-vien-sync-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'kano-sinh-vien-sync',
    appId: '1:326981130332:web:aab08a9aed8c791121ee99',
  };

  // Tùy chọn: điền thêm Gmail Admin tại đây (bảo mật thực sự vẫn khóa ở Firebase Security Rules /admins/$uid)
  const ADMIN_EMAILS = [];

  // Internal state
  let fbSdkPromise = null;
  let fbApp = null;
  let fbAuth = null;
  let fbDb = null;
  let currentCloudUser = null;
  let currentUserRole = 'member'; // 'admin' | 'member'
  let activeDbRef = null;
  let activeDbListener = null;
  let activeAnnRef = null;
  let activeAnnListener = null;
  let activeTplRef = null;
  let activeTplListener = null;
  let latestAnnouncement = null;
  let latestSharedTemplate = null;
  const SUPPORT_SETTINGS_PATH = 'public_settings/donation';
  const SUPPORT_SETTINGS_FALLBACK_PATH = 'announcements/donation';
  const SUPPORT_QR_LIMIT = 128 * 1024;
  let supportSettings = null;
  let supportSettingsLoaded = false;
  let supportSettingsError = '';
  let stopSupportSettingsListener = null;
  let supportSettingsRef = null;
  let isApplyingRemoteSync = false;
  let autoPushTimer = null;
  let activePush = null;
  let lastAppliedRemoteTs = 0;
  let storageHookBound = false;
  let currentAdminTab = 'broadcast';

  // Keys represented in buildFullBackupPayload. UI-only preferences stay local.
  const BACKUP_STORAGE_KEYS = new Set([
    'kano_sv_tasks_v2', 'kano_sv_budget_v1', 'kano_sv_study_logs_v1',
    'kano_sv_weekly_history_v1', 'kano_sv_sync_tombstones_v1',
    'kano_sv_health_v1', 'kano_sv_finance_v1', 'kano_sv_mindset_v1',
    'kano_sv_timetable_v1', 'kano_sv_timetable_weeks_v1', 'kano_sv_timetable_semester_v1',
    'kano_sv_grades_v1', 'kano_sv_exams_v1', 'kano_sv_daily_log_v1',
    'kano_sv_daily_plan_v1', 'kano_sv_daily_log_groups_v1', 'kano_sv_profile_v1',
    'kano_sv_daily_metrics_v1', 'kano_sv_theme_pack_v1', 'kano_sv_theme_prefs_v1',
    'kano_sv_gamification_v1',
  ]);

  function isAdminUrlMode() {
    try {
      return new URLSearchParams(window.location.search).get('admin') === '1';
    } catch (e) {
      return false;
    }
  }

  function isCurrentUserAdmin() {
    return currentUserRole === 'admin';
  }

  function getDeviceId() {
    try {
      let id = localStorage.getItem(DEVICE_ID_KEY);
      if (!id) {
        id = 'dev_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
        localStorage.setItem(DEVICE_ID_KEY, id);
      }
      return id;
    } catch (e) {
      return 'dev_temp';
    }
  }

  function loadCloudMeta() {
    try {
      const raw = localStorage.getItem(LOCAL_META_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (e) {}
    return { lastSyncAt: '', lastSyncDir: '', autoSync: true };
  }

  function saveCloudMeta(patch) {
    const next = { ...loadCloudMeta(), ...patch };
    try {
      localStorage.setItem(LOCAL_META_KEY, JSON.stringify(next));
    } catch (e) {}
    return next;
  }

  function hasValidFirebaseConfig(cfg) {
    return Boolean(cfg && cfg.apiKey && cfg.authDomain && cfg.projectId);
  }

  function normalizeFirebaseConfig(cfg) {
    if (!hasValidFirebaseConfig(cfg)) return null;
    const projectId = String(cfg.projectId || '').trim();
    const databaseURL =
      String(cfg.databaseURL || '').trim().replace(/\/+$/, '') ||
      `https://${projectId}-default-rtdb.asia-southeast1.firebasedatabase.app`;
    return {
      apiKey: String(cfg.apiKey || '').trim(),
      authDomain: String(cfg.authDomain || '').trim(),
      databaseURL,
      projectId,
      appId: String(cfg.appId || '').trim(),
    };
  }

  function getEffectiveFirebaseConfig() {
    // Allow local override (e.g. Admin testing a custom DB URL) first
    try {
      const raw = localStorage.getItem(FIREBASE_CFG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (hasValidFirebaseConfig(parsed)) {
          return { ...normalizeFirebaseConfig(parsed), source: 'local' };
        }
      }
    } catch (e) {}
    if (hasValidFirebaseConfig(DEFAULT_FIREBASE_CONFIG)) {
      return { ...normalizeFirebaseConfig(DEFAULT_FIREBASE_CONFIG), source: 'bundled' };
    }
    return null;
  }

  function parseFirebaseConfigInput(rawText, manualDbUrl = '') {
    const txt = String(rawText || '').trim();
    const dbUrlClean = String(manualDbUrl || '').trim().replace(/\/+$/, '');
    if (!txt) return null;
    try {
      const parsed = JSON.parse(txt);
      if (hasValidFirebaseConfig(parsed)) {
        if (dbUrlClean) parsed.databaseURL = dbUrlClean;
        return normalizeFirebaseConfig(parsed);
      }
    } catch (e) {
      const pick = (key) => {
        const m = txt.match(new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`));
        return m ? m[1].trim() : '';
      };
      const extracted = {
        apiKey: pick('apiKey'),
        authDomain: pick('authDomain'),
        databaseURL: dbUrlClean || pick('databaseURL'),
        projectId: pick('projectId'),
        appId: pick('appId'),
      };
      if (hasValidFirebaseConfig(extracted)) return normalizeFirebaseConfig(extracted);
    }
    return null;
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (existing.dataset.loaded === '1') return resolve();
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('Không tải được Firebase SDK')), { once: true });
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => {
        s.dataset.loaded = '1';
        resolve();
      };
      s.onerror = () => {
        s.remove();
        reject(new Error('Không tải được Firebase SDK (kiểm tra kết nối mạng).'));
      };
      document.head.appendChild(s);
    });
  }

  async function ensureFirebaseInitialized() {
    const cfg = getEffectiveFirebaseConfig();
    if (!cfg) {
      throw new Error('Chưa cấu hình Firebase (cần apiKey, authDomain, databaseURL, projectId).');
    }

    if (!fbSdkPromise) {
      const base = 'https://www.gstatic.com/firebasejs/10.12.5';
      fbSdkPromise = loadScriptOnce(`${base}/firebase-app-compat.js`)
        .then(() => loadScriptOnce(`${base}/firebase-auth-compat.js`))
        .then(() => loadScriptOnce(`${base}/firebase-database-compat.js`))
        .catch((error) => {
          fbSdkPromise = null;
          throw error;
        });
    }
    await fbSdkPromise;

    if (!window.firebase) {
      throw new Error('Firebase SDK chưa sẵn sàng.');
    }

    if (!fbApp) {
      const existing = window.firebase.apps && window.firebase.apps.find((a) => a.name === 'kano-cloud');
      fbApp =
        existing ||
        window.firebase.initializeApp(
          {
            apiKey: cfg.apiKey,
            authDomain: cfg.authDomain,
            databaseURL: cfg.databaseURL,
            projectId: cfg.projectId,
            appId: cfg.appId || undefined,
          },
          'kano-cloud'
        );
      fbAuth = fbApp.auth();
      fbDb = fbApp.database();

      // Always subscribe to public/global announcements & featured template
      attachGlobalChannels();

      fbAuth.onAuthStateChanged(async (user) => {
        detachRealtimeListener();
        currentCloudUser = user || null;
        currentUserRole = 'member';
        if (currentCloudUser) {
          const role = await resolveUserRole(user);
          if (currentCloudUser !== user) return;
          currentUserRole = role;
          updateMemberPresence(user);
          attachRealtimeListener(user.uid);
          bindAutoPushStorageHook();
        }
        renderFirebaseCloudPanel();
        renderGlobalAnnouncementBanner();
      });
    }

    return { app: fbApp, auth: fbAuth, db: fbDb };
  }

  async function resolveUserRole(user) {
    if (!user) return 'member';
    const emailLower = String(user.email || '').toLowerCase();
    if (ADMIN_EMAILS.some((e) => String(e || '').toLowerCase() === emailLower)) {
      return 'admin';
    }
    if (fbDb && user.uid) {
      try {
        const snap = await fbDb.ref(`admins/${user.uid}`).once('value');
        if (snap && snap.val() === true) {
          return 'admin';
        }
      } catch (e) {}
    }
    return 'member';
  }

  function updateMemberPresence(user) {
    if (!fbDb || !user || !user.uid) return;
    try {
      fbDb
        .ref(`user_directory/${user.uid}`)
        .set({
          displayName: user.displayName || 'Sinh viên Kano',
          email: user.email || '',
          lastSeen: Date.now(),
          role: currentUserRole,
        })
        .catch(() => {});
    } catch (e) {}
  }

  function setCloudSyncStatus(msg, tone = 'info') {
    const box = document.getElementById('firebaseSyncStatusBox');
    if (!box) return;
    const cls =
      tone === 'error'
        ? 'bg-rose-50 border-rose-200 text-rose-700'
        : tone === 'success'
        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
        : 'bg-blue-50 border-blue-200 text-blue-700';
    box.className = `p-2.5 rounded-xl border text-[11px] font-semibold leading-snug ${cls}`;
    box.textContent = msg;
    box.classList.remove('hidden');
  }

  function setAdminPanelStatus(msg, tone = 'info') {
    const box = document.getElementById('adminPanelStatusBox');
    if (!box) return;
    const cls =
      tone === 'error'
        ? 'bg-rose-50 border-rose-200 text-rose-700'
        : tone === 'success'
        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
        : 'bg-blue-50 border-blue-200 text-blue-700';
    box.className = `p-2.5 rounded-xl border text-[11px] font-semibold leading-snug ${cls}`;
    box.textContent = msg;
    box.classList.remove('hidden');
  }

  // =========================================================================
  // GLOBAL ANNOUNCEMENTS & SHARED TEMPLATES (REALTIME)
  // =========================================================================
  function refreshSupportSettingsUi() {
    renderSupportDialog();
    if (currentAdminTab === 'support' && document.getElementById('adminControlModal')?.classList.contains('flex')) {
      renderAdminControlModalBody();
    }
  }

  function resetSupportSettings() {
    stopSupportSettingsListener?.();
    stopSupportSettingsListener = null;
    supportSettingsRef = null;
    supportSettings = null;
    supportSettingsLoaded = false;
    supportSettingsError = '';
  }

  function isSupportPermissionError(error) {
    return String(error?.code || '').toUpperCase() === 'PERMISSION_DENIED';
  }

  function attachSupportSettings(path = SUPPORT_SETTINGS_PATH) {
    resetSupportSettings();
    refreshSupportSettingsUi();
    const ref = fbDb.ref(path);
    const onValue = (snapshot) => {
      if (supportSettingsRef !== ref) return;
      supportSettings = normalizeSupportSettings(snapshot.val());
      const firstRead = !supportSettingsLoaded;
      supportSettingsLoaded = true;
      if (firstRead) refreshSupportSettingsUi();
      else renderSupportDialog();
    };
    supportSettingsRef = ref;
    stopSupportSettingsListener = () => ref.off('value', onValue);
    ref.on('value', onValue, (error) => {
      if (supportSettingsRef !== ref) return;
      const denied = isSupportPermissionError(error);
      if (denied && path === SUPPORT_SETTINGS_PATH) {
        attachSupportSettings(SUPPORT_SETTINGS_FALLBACK_PATH);
        return;
      }
      resetSupportSettings();
      supportSettingsError = denied
        ? 'Firebase chưa cấp quyền đọc cấu hình ủng hộ.'
        : 'Mất kết nối với Firebase khi đọc cấu hình ủng hộ.';
      refreshSupportSettingsUi();
    });
  }

  async function retrySupportSettings() {
    try {
      if (fbDb) attachSupportSettings();
      else await ensureFirebaseInitialized();
    } catch (error) {
      supportSettingsError = 'Chưa kết nối được với Firebase để đọc cấu hình ủng hộ.';
      refreshSupportSettingsUi();
    }
  }

  function attachGlobalChannels() {
    if (!fbDb) return;
    attachSupportSettings();
    if (!activeAnnRef) {
      let lastSeenAnnId = '';
      let isFirstAnnSnap = true;
      activeAnnRef = fbDb.ref('announcements/current');
      activeAnnListener = (snap) => {
        const nextAnn = snap && typeof snap.val === 'function' ? snap.val() : null;
        latestAnnouncement = nextAnn;
        renderGlobalAnnouncementBanner();
        const annId = nextAnn && nextAnn.active ? String(nextAnn.id || nextAnn.updatedAt || '') : '';
        if (!isFirstAnnSnap && annId && annId !== lastSeenAnnId && nextAnn && nextAnn.message) {
          if (typeof showToast === 'function') {
            showToast(`📢 ${nextAnn.title ? `${nextAnn.title}: ` : ''}${nextAnn.message}`);
          }
        }
        if (annId) lastSeenAnnId = annId;
        isFirstAnnSnap = false;
      };
      activeAnnRef.on('value', activeAnnListener, (err) => {
        console.warn('[KanoCloud] Không đọc được announcements/current (kiểm tra Security Rules):', err);
      });
    }
    if (!activeTplRef) {
      activeTplRef = fbDb.ref('shared_templates/featured');
      activeTplListener = (snap) => {
        latestSharedTemplate = snap && typeof snap.val === 'function' ? snap.val() : null;
        renderFirebaseCloudPanel();
      };
      activeTplRef.on('value', activeTplListener, (err) => {
        console.warn('[KanoCloud] Không đọc được shared_templates/featured:', err);
      });
    }
  }

  function normalizeSupportSettings(value) {
    const text = (field, limit) => typeof value?.[field] === 'string' ? value[field].trim().slice(0, limit) : '';
    const url = text('url', 1000);
    let parsedUrl;
    try { parsedUrl = new URL(url); } catch (error) {}
    const bank = text('bank', 100);
    const recipient = text('recipient', 100);
    const account = text('account', 40);
    const qr = typeof value?.qr === 'string' ? value.qr : '';
    return {
      enabled: value?.enabled === true,
      url: parsedUrl?.protocol === 'https:' && !parsedUrl.username && !parsedUrl.password && parsedUrl.href.length <= 1000 ? parsedUrl.href : '',
      purpose: text('purpose', 280),
      bank,
      recipient,
      account: /^[0-9A-Za-z -]+$/.test(account) ? account : '',
      qr: qr.length <= Math.ceil(SUPPORT_QR_LIMIT / 3) * 4 + 32 &&
        /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(qr) ? qr : '',
      amounts: Array.isArray(value?.amounts) ? [...new Set(value.amounts.filter((amount) =>
        Number.isSafeInteger(amount) && amount > 0 && amount <= 1_000_000_000))].slice(0, 3) : [],
    };
  }

  function renderSupportDialog() {
    const get = (id) => document.getElementById(id);
    const settings = supportSettings;
    const url = settings?.enabled ? settings.url : '';
    const bankAvailable = Boolean(settings?.enabled && settings.bank && settings.recipient && settings.account);
    const link = get('supportDialogLink');
    if (!link) return;
    if (url) link.href = url;
    else link.removeAttribute('href');
    link.hidden = !url;
    get('supportDialogBank').hidden = !bankAvailable;
    const unavailable = get('supportDialogUnavailable');
    unavailable.hidden = Boolean(url || bankAvailable);
    unavailable.textContent = supportSettingsLoaded
      ? 'Kênh ủng hộ chưa được công bố.'
      : supportSettingsError || 'Đang chờ cấu hình ủng hộ từ Firebase…';
    get('supportDialogDescription').textContent = (url || bankAvailable) && settings.purpose ||
      'Cảm ơn bạn đã dùng Kano Sinh Viên. Sự ủng hộ của bạn giúp duy trì và cải tiến ứng dụng.';
    get('supportDialogBankName').value = bankAvailable ? settings.bank : '';
    get('supportDialogRecipient').textContent = bankAvailable ? settings.recipient : '';
    get('supportDialogAccount').value = bankAvailable ? settings.account : '';
    get('supportDialogCopyStatus').textContent = '';
    const qr = get('supportDialogQr');
    const qrSource = bankAvailable ? settings.qr : '';
    get('supportDialogScan').hidden = !qrSource;
    if (qrSource) qr.src = qrSource;
    else qr.removeAttribute('src');

    const amounts = get('supportDialogAmounts');
    amounts.hidden = !(url || bankAvailable) || !settings.amounts.length;
    const amountItems = amounts.hidden ? [] : settings.amounts.map((amount) => {
      const item = document.createElement('li');
      item.textContent = amount.toLocaleString('vi-VN') + ' ₫';
      return item;
    });
    get('supportDialogAmountList').replaceChildren(...amountItems);
  }

  function openSupportDialog() {
    renderSupportDialog();
    const dialog = document.getElementById('supportDialog');
    if (dialog.open) return;
    dialog.querySelector('.support-progress').open = false;
    dialog.showModal();
  }

  async function copySupportField(inputId, label) {
    const input = document.getElementById(inputId);
    if (!input?.value) return;
    const status = document.getElementById('supportDialogCopyStatus');
    try {
      await navigator.clipboard.writeText(input.value);
      status.textContent = `Đã sao chép ${label}.`;
    } catch (error) {
      input.focus();
      input.select();
      status.textContent = `Đã chọn ${label}. Hãy sao chép bằng menu của thiết bị.`;
    }
  }

  function isValidSupportQrFile(file) {
    return file.size > 0 && file.size <= SUPPORT_QR_LIMIT && /^image\/(png|jpeg|webp)$/.test(file.type);
  }

  function renderSupportQrStatus(form, savedQr = supportSettings?.qr) {
    const { qrFile, removeQr } = form.elements;
    const file = qrFile.files[0];
    const status = form.querySelector('[data-support-qr-status]');
    if (file) {
      status.textContent = isValidSupportQrFile(file)
        ? 'Đã có ảnh QR. Bấm lưu để cập nhật.'
        : 'Chọn ảnh QR PNG, JPEG hoặc WebP tối đa 128 KB.';
    } else if (savedQr && removeQr.checked) {
      status.textContent = 'Ảnh QR sẽ được gỡ khi lưu.';
    } else {
      status.textContent = savedQr ? 'Đã có ảnh QR.' : 'Chưa có ảnh QR.';
    }
  }

  function onSupportQrChange(input) {
    const form = input.form;
    const { qrFile, removeQr } = form.elements;
    if (input === qrFile && qrFile.files.length) removeQr.checked = false;
    if (input === removeQr && removeQr.checked) qrFile.value = '';
    renderSupportQrStatus(form);
  }

  async function saveSupportSettings(event) {
    event.preventDefault();
    const ref = supportSettingsRef;
    const user = currentCloudUser;
    if (!ref || !user || !isCurrentUserAdmin() || !supportSettingsLoaded) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const qrFile = form.elements.qrFile.files[0];
      if (qrFile && !isValidSupportQrFile(qrFile)) {
        setAdminPanelStatus('Chọn ảnh QR PNG, JPEG hoặc WebP tối đa 128 KB.', 'error');
        return;
      }
      const qr = qrFile ? await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(qrFile);
      }).catch(() => '') : fields.has('removeQr') ? '' : supportSettings?.qr || '';
      const raw = Object.fromEntries(fields);
      const amounts = raw.amounts.trim() ? raw.amounts.trim().split(/[ ,]+/).map(Number) : [];
      const settings = normalizeSupportSettings({ ...raw, enabled: fields.has('enabled'), qr, amounts });
      if (qrFile && !settings.qr) {
        setAdminPanelStatus('Không đọc được ảnh QR. Hãy chọn lại ảnh.', 'error');
        return;
      }
      const bankComplete = Boolean(settings.bank && settings.recipient && settings.account);
      if (qr && !qrFile && ['bank', 'recipient', 'account'].some((field) => settings[field] !== supportSettings?.[field])) {
        setAdminPanelStatus('Khi đổi tài khoản nhận tiền, hãy thay hoặc gỡ ảnh QR cũ.', 'error');
        return;
      }
      if ((raw.url.trim() && !settings.url) || ((settings.bank || settings.recipient || raw.account.trim() || qr) && !bankComplete) ||
          (settings.enabled && !settings.url && !bankComplete) || amounts.length !== settings.amounts.length) {
        setAdminPanelStatus('Nhập đường dẫn HTTPS hoặc đủ thông tin ngân hàng. Mức gợi ý gồm tối đa 3 số tiền nguyên, cách nhau bằng dấu phẩy.', 'error');
        return;
      }
      if (supportSettingsRef !== ref || currentCloudUser !== user || !isCurrentUserAdmin()) return;
      await ref.set(settings);
      if (currentAdminTab === 'support' && document.getElementById('adminControlModalBody')?.contains(form)) {
        form.elements.qrFile.value = '';
        form.elements.removeQr.checked = false;
        renderSupportQrStatus(form, settings.qr);
        setAdminPanelStatus(settings.enabled
          ? 'Đã lưu và công bố kênh ủng hộ.'
          : 'Đã lưu bản nháp. Để mở kênh cho người dùng, chọn “Công bố kênh ủng hộ” rồi bấm “Lưu và công bố”.', 'success');
      }
    } catch (error) {
      const message = isSupportPermissionError(error)
        ? 'Firebase chưa cấp quyền lưu cấu hình ủng hộ cho tài khoản này. Hãy kiểm tra quyền quản trị viên trong Firebase.'
        : 'Chưa lưu được cấu hình ủng hộ. Hãy kiểm tra kết nối rồi thử lại.';
      setAdminPanelStatus(message, 'error');
    } finally {
      submit.disabled = false;
    }
  }

  function renderGlobalAnnouncementBanner() {
    const host = document.getElementById('globalAnnouncementHost');
    if (!host) return;
    const ann = latestAnnouncement;
    if (!ann || !ann.active || !ann.message) {
      host.classList.add('hidden');
      host.innerHTML = '';
      return;
    }

    try {
      const dismissedId = localStorage.getItem(DISMISSED_ANN_KEY) || '';
      if (dismissedId && String(ann.id || ann.updatedAt) === dismissedId) {
        host.classList.add('hidden');
        return;
      }
    } catch (e) {}

    const escapeSafe = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s || '');
    const toneMap = {
      warning: 'bg-amber-50 border-amber-200 text-amber-900',
      success: 'bg-emerald-50 border-emerald-200 text-emerald-900',
      info: 'bg-blue-50 border-blue-200 text-blue-900',
    };
    const toneCls = toneMap[ann.tone] || toneMap.info;
    const annKey = String(ann.id || ann.updatedAt || '1');

    host.className = `mb-4 rounded-2xl border px-3.5 py-2.5 flex items-start sm:items-center justify-between gap-3 shadow-xs ${toneCls}`;
    host.innerHTML = `
      <div class="flex items-start gap-2.5 min-w-0">
        <i data-lucide="megaphone" class="w-4 h-4 shrink-0 mt-0.5"></i>
        <div class="text-xs leading-snug min-w-0">
          ${ann.title ? `<strong class="font-extrabold mr-1">${escapeSafe(ann.title)}:</strong>` : ''}
          <span>${escapeSafe(ann.message)}</span>
          ${
            ann.linkUrl
              ? `<a href="${escapeSafe(ann.linkUrl)}" target="_blank" rel="noopener noreferrer"
                  class="inline-flex items-center gap-0.5 ml-2 font-extrabold underline">
                  ${escapeSafe(ann.linkLabel || 'Xem chi tiết →')}
                </a>`
              : ''
          }
        </div>
      </div>
      <button type="button" onclick="dismissGlobalAnnouncement('${escapeSafe(annKey)}')" title="Đóng thông báo"
        class="p-1 rounded-lg hover:bg-black/5 shrink-0 transition">
        <i data-lucide="x" class="w-3.5 h-3.5"></i>
      </button>
    `;
    host.classList.remove('hidden');
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function dismissGlobalAnnouncement(annKey) {
    try {
      localStorage.setItem(DISMISSED_ANN_KEY, String(annKey || ''));
    } catch (e) {}
    const host = document.getElementById('globalAnnouncementHost');
    if (host) host.classList.add('hidden');
  }

  function importFeaturedSharedTemplate() {
    const tpl = latestSharedTemplate;
    if (!tpl) return;
    let addedTasks = 0;
    let addedHabits = 0;

    if (Array.isArray(tpl.tasks) && typeof tasks !== 'undefined' && Array.isArray(tasks)) {
      const existingTitles = new Set(tasks.map((t) => String(t.title || '').trim().toLowerCase()));
      tpl.tasks.forEach((item, idx) => {
        const title = String(item.title || '').trim();
        if (!title || existingTitles.has(title.toLowerCase())) return;
        tasks.unshift({
          id: 't_tpl_' + Date.now() + '_' + idx,
          title,
          hours: Number(item.hours) || 2,
          category: ['must', 'perf', 'attr'].includes(item.category) ? item.category : 'perf',
          deadline: typeof getOffsetDateStr === 'function' ? getOffsetDateStr(Number(item.daysFromNow) || 3) : '',
          completed: false,
        });
        addedTasks++;
      });
      if (addedTasks > 0 && typeof saveTasks === 'function') saveTasks();
    }

    if (Array.isArray(tpl.habits) && typeof mindsetState !== 'undefined' && Array.isArray(mindsetState.habits)) {
      const existingH = new Set(mindsetState.habits.map((h) => String(h.title || '').trim().toLowerCase()));
      tpl.habits.forEach((h, idx) => {
        const title = String(h.title || h || '').trim();
        if (!title || existingH.has(title.toLowerCase())) return;
        mindsetState.habits.unshift({
          id: 'h_tpl_' + Date.now() + '_' + idx,
          title,
          principle: h.principle || 'Mẫu từ Quản trị viên',
          dates: [],
        });
        addedHabits++;
      });
      if (addedHabits > 0 && typeof saveMindset === 'function') saveMindset();
    }

    if (typeof renderDashboard === 'function') renderDashboard();
    if (typeof renderMindsetModule === 'function') renderMindsetModule();
    if (typeof showToast === 'function') {
      if (addedTasks + addedHabits > 0) {
        showToast(`Đã nạp mẫu "${tpl.title || 'Kano'}": +${addedTasks} việc Kanban, +${addedHabits} thói quen!`);
      } else {
        showToast('Bạn đã có sẵn toàn bộ mục trong mẫu này rồi!');
      }
    }
  }

  // =========================================================================
  // PER-USER REALTIME 2-WAY SYNC
  // =========================================================================
  function detachRealtimeListener() {
    clearTimeout(autoPushTimer);
    autoPushTimer = null;
    if (activeDbRef && activeDbListener) {
      try {
        activeDbRef.off('value', activeDbListener);
      } catch (e) {}
    }
    activeDbRef = null;
    activeDbListener = null;
    lastAppliedRemoteTs = 0;
  }

  function attachRealtimeListener(uid) {
    if (!fbDb || !uid) return;
    detachRealtimeListener();
    const myDeviceId = getDeviceId();
    activeDbRef = fbDb.ref(`users/${uid}/kano_backup`);
    let isFirstSnapshot = true;

    const listenerRef = activeDbRef;
    activeDbListener = (snapshot) => {
      if (activeDbRef !== listenerRef || currentCloudUser?.uid !== uid) return;
      if (!snapshot.hasChild('payload')) {
        if (isFirstSnapshot) {
          isFirstSnapshot = false;
          if (loadCloudMeta().autoSync !== false) scheduleAutoPushToFirebase();
        }
        return;
      }

      const remoteTs = Number(snapshot.child('updatedAt').val()) || 0;
      const deviceId = snapshot.child('deviceId').val();
      const fromOtherDevice = deviceId && deviceId !== myDeviceId;
      const shouldApply = remoteTs > lastAppliedRemoteTs && (fromOtherDevice || isFirstSnapshot);

      isFirstSnapshot = false;
      if (!shouldApply) return;

      try {
        applyCloudPayload(snapshot.child('payload').val(), remoteTs);
        if (fromOtherDevice && typeof showToast === 'function') {
          showToast('☁️ Đã tự động đồng bộ dữ liệu mới từ thiết bị khác!');
        }
      } catch (err) {
        console.warn('[KanoCloud] Failed to apply remote payload:', err);
      }
    };

    activeDbRef.on('value', activeDbListener, () => {
      setCloudSyncStatus(
        'Không đọc được Firebase Realtime DB (kiểm tra Security Rules cho users/$uid).',
        'error'
      );
    });
  }

  function applyCloudPayload(payload, remoteTs) {
    isApplyingRemoteSync = true;
    try {
      applyFullBackupPayload(payload, { merge: true, activeViewOnly: true });
      lastAppliedRemoteTs = Math.max(lastAppliedRemoteTs, remoteTs);
      updateCloudSyncTimestamp(saveCloudMeta({ lastSyncAt: new Date().toISOString(), lastSyncDir: 'pull' }));
    } finally {
      isApplyingRemoteSync = false;
    }
  }

  function hasBackupStorageChange(key, before, after) {
    if (before === after) return false;
    if (key !== 'kano_sv_daily_metrics_v1' || !before) return true;
    try {
      const previousMetrics = JSON.parse(before);
      const nextMetrics = JSON.parse(after);
      const fields = new Set([...Object.keys(previousMetrics), ...Object.keys(nextMetrics)]);
      return [...fields].some((field) => field !== 'appUsageSeconds' && previousMetrics[field] !== nextMetrics[field]);
    } catch (error) {
      return true;
    }
  }

  function bindAutoPushStorageHook() {
    if (storageHookBound) return;
    storageHookBound = true;
    try {
      const proto = Storage.prototype;
      const origSetItem = proto.setItem;
      proto.setItem = function patchedCloudSetItem(key, value) {
        const shouldCheck =
          this === window.localStorage &&
          BACKUP_STORAGE_KEYS.has(key) &&
          currentCloudUser &&
          !isApplyingRemoteSync;
        const previous = shouldCheck ? this.getItem(key) : null;
        const res = origSetItem.call(this, key, value);
        if (shouldCheck && hasBackupStorageChange(key, previous, String(value))) {
          scheduleAutoPushToFirebase();
        }
        return res;
      };
    } catch (e) {}
  }

  function scheduleAutoPushToFirebase() {
    if (autoPushTimer) clearTimeout(autoPushTimer);
    autoPushTimer = setTimeout(() => {
      autoPushTimer = null;
      if (currentCloudUser && !isApplyingRemoteSync && loadCloudMeta().autoSync !== false) {
        pushToFirebaseCloud(true);
      }
    }, 2500);
  }

  async function pushToFirebaseCloud(isSilent = false) {
    if (!currentCloudUser || !fbDb) {
      if (!isSilent) setCloudSyncStatus('Vui lòng đăng nhập Google trước khi đồng bộ.', 'error');
      return false;
    }
    if (typeof buildFullBackupPayload !== 'function') return false;

    const uid = currentCloudUser.uid;
    const db = fbDb;
    if (activePush?.uid === uid && activePush.db === db) {
      if (isSilent) {
        activePush.pending = true;
        return activePush.promise;
      }
      await activePush.promise;
      return currentCloudUser?.uid === uid && fbDb === db ? pushToFirebaseCloud(false) : false;
    }

    clearTimeout(autoPushTimer);
    autoPushTimer = null;
    const request = { uid, db, pending: false };
    activePush = request;
    request.promise = writeFirebaseBackup(uid, db, isSilent).finally(() => {
      if (activePush !== request) return;
      activePush = null;
      if (request.pending && currentCloudUser?.uid === uid && fbDb === db) scheduleAutoPushToFirebase();
    });
    return request.promise;
  }

  async function writeFirebaseBackup(uid, db, isSilent) {
    if (!isSilent) setCloudSyncStatus('Đang đẩy dữ liệu lên Firebase Realtime DB...', 'info');
    try {
      const nowTs = Date.now();
      const record = {
        updatedAt: nowTs,
        deviceId: getDeviceId(),
        payload: buildFullBackupPayload(),
      };
      await db.ref(`users/${uid}/kano_backup`).set(record);
      if (currentCloudUser?.uid !== uid || fbDb !== db) return false;
      updateCloudSyncTimestamp(saveCloudMeta({ lastSyncAt: new Date(nowTs).toISOString(), lastSyncDir: 'push' }));
      if (!isSilent) {
        setCloudSyncStatus('✓ Đã đẩy dữ liệu lên Cloud — các thiết bị khác sẽ tự nhận trong 1–2 giây!', 'success');
        if (typeof triggerHaptic === 'function') triggerHaptic(14);
        if (typeof showToast === 'function') showToast('☁️ Đã đồng bộ dữ liệu lên Cloud!');
      }
      return true;
    } catch (err) {
      const msg = err && err.message ? err.message : 'Lỗi đẩy dữ liệu lên Firebase.';
      if (!isSilent) setCloudSyncStatus(msg, 'error');
      return false;
    }
  }

  async function pullFromFirebaseCloud() {
    if (!currentCloudUser || !fbDb) {
      setCloudSyncStatus('Vui lòng đăng nhập Google trước khi tải dữ liệu.', 'error');
      return false;
    }
    const uid = currentCloudUser.uid;
    const db = fbDb;
    setCloudSyncStatus('Đang tải bản sao lưu mới nhất từ Cloud...', 'info');
    try {
      const snap = await db.ref(`users/${uid}/kano_backup`).once('value');
      if (currentCloudUser?.uid !== uid || fbDb !== db) return false;
      if (!snap.hasChild('payload')) {
        setCloudSyncStatus('Tài khoản này chưa có bản sao lưu trên Cloud — hãy bấm "Đẩy lên ngay".', 'info');
        return false;
      }
      applyCloudPayload(snap.child('payload').val(), Number(snap.child('updatedAt').val()) || 0);
      setCloudSyncStatus('✓ Đã tải & khôi phục toàn bộ dữ liệu từ Firebase Cloud!', 'success');
      if (typeof triggerHaptic === 'function') triggerHaptic(15);
      if (typeof showToast === 'function') showToast('☁️ Đã tải dữ liệu mới nhất từ Cloud!');
      return true;
    } catch (err) {
      setCloudSyncStatus(err && err.message ? err.message : 'Lỗi khi tải dữ liệu từ Cloud.', 'error');
      return false;
    }
  }

  async function signInFirebaseGoogle() {
    try {
      setCloudSyncStatus('Đang mở cửa sổ đăng nhập Google...', 'info');
      const { auth } = await ensureFirebaseInitialized();
      const provider = new window.firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await auth.signInWithPopup(provider);
      } catch (popupErr) {
        if (
          popupErr &&
          (popupErr.code === 'auth/popup-blocked' ||
            popupErr.code === 'auth/operation-not-supported-in-this-environment')
        ) {
          await auth.signInWithRedirect(provider);
          return;
        }
        throw popupErr;
      }
      setCloudSyncStatus('✓ Đăng nhập thành công! Chế độ đồng bộ 2 chiều Realtime đang hoạt động.', 'success');
      if (typeof showToast === 'function') showToast('Đã bật đồng bộ 2 chiều Realtime!');
    } catch (err) {
      let msg = err && err.message ? err.message : 'Đăng nhập Google thất bại.';
      if (err && err.code === 'auth/configuration-not-found') {
        msg =
          'Chưa bật Firebase Authentication / Google Sign-In! Vào Firebase Console → Build → Authentication → bấm "Get started" → tab Sign-in method → chọn Google → bật Enable → Save.';
      } else if (err && err.code === 'auth/unauthorized-domain') {
        msg =
          'Domain hiện tại chưa được thêm vào Authorized domains trong Firebase Auth (Authentication → Settings → Authorized domains).';
      } else if (err && err.code === 'auth/popup-closed-by-user') {
        msg = 'Bạn đã đóng cửa sổ đăng nhập Google.';
      }
      setCloudSyncStatus(msg, 'error');
    }
  }

  async function signOutFirebaseCloud() {
    try {
      detachRealtimeListener();
      if (fbAuth) await fbAuth.signOut();
      currentCloudUser = null;
      currentUserRole = 'member';
      renderFirebaseCloudPanel();
      setCloudSyncStatus('Đã đăng xuất khỏi đồng bộ Cloud. Dữ liệu cục bộ trên máy vẫn được giữ nguyên.', 'info');
      if (typeof showToast === 'function') showToast('Đã đăng xuất Cloud Sync');
    } catch (err) {
      setCloudSyncStatus('Lỗi khi đăng xuất.', 'error');
    }
  }

  function toggleFirebaseAutoSync(checked) {
    saveCloudMeta({ autoSync: Boolean(checked) });
    setCloudSyncStatus(
      checked
        ? 'Đã bật tự động đẩy khi có thay đổi.'
        : 'Đã tạm tắt tự động đẩy — bạn vẫn có thể bấm nút Đẩy / Tải thủ công.',
      'info'
    );
  }

  async function saveFirebaseConfigFromInput() {
    const inp = document.getElementById('firebaseConfigInput');
    const dbUrlInp = document.getElementById('firebaseDbUrlInput');
    if (!inp) return;
    const manualDbUrl = dbUrlInp ? dbUrlInp.value.trim() : '';
    const parsed = parseFirebaseConfigInput(inp.value, manualDbUrl);
    if (!parsed) {
      setCloudSyncStatus(
        'Cấu hình chưa hợp lệ — hãy dán đoạn firebaseConfig từ Firebase Console (có apiKey, authDomain, projectId).',
        'error'
      );
      return;
    }
    try {
      localStorage.setItem(FIREBASE_CFG_KEY, JSON.stringify(parsed));
    } catch (e) {}
    fbApp = null;
    fbAuth = null;
    fbDb = null;
    resetSupportSettings();
    renderFirebaseCloudPanel();
    const msg = `✓ Đã lưu cấu hình Firebase (${parsed.projectId})!`;
    setCloudSyncStatus(msg, 'success');
    setAdminPanelStatus(msg, 'success');
    try {
      await ensureFirebaseInitialized();
    } catch (e) {}
  }

  function clearFirebaseConfig() {
    detachRealtimeListener();
    try {
      localStorage.removeItem(FIREBASE_CFG_KEY);
    } catch (e) {}
    fbApp = null;
    fbAuth = null;
    fbDb = null;
    resetSupportSettings();
    currentCloudUser = null;
    currentUserRole = 'member';
    renderFirebaseCloudPanel();
    setCloudSyncStatus('Đã khôi phục về cấu hình Firebase mặc định của ứng dụng.', 'info');
  }

  function copyCurrentUserUid() {
    if (!currentCloudUser || !currentCloudUser.uid) return;
    navigator.clipboard
      .writeText(currentCloudUser.uid)
      .then(() => {
        if (typeof showToast === 'function') showToast('Đã sao chép UID của bạn!');
      })
      .catch(() => {});
  }

  // =========================================================================
  // ADMIN CONTROL PANEL (BROADCAST, SHARED TEMPLATES, MEMBERS & CONFIG)
  // =========================================================================
  function openAdminControlModal(tab = 'broadcast') {
    if (!currentCloudUser || !isCurrentUserAdmin()) {
      if (typeof showToast === 'function') showToast('Chỉ Quản trị viên đã xác thực mới có quyền mở bảng điều khiển này.');
      return;
    }
    currentAdminTab = tab;
    const modal = document.getElementById('adminControlModal');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    renderAdminControlModalBody();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function closeAdminControlModal() {
    const modal = document.getElementById('adminControlModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  function setAdminControlTab(tab) {
    currentAdminTab = tab;
    renderAdminControlModalBody();
  }

  async function publishGlobalAnnouncement(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (!fbDb || !isCurrentUserAdmin()) {
      setAdminPanelStatus('Bạn cần đăng nhập bằng tài khoản Quản trị viên (đã khai báo /admins/$uid = true) để phát thông báo.', 'error');
      return;
    }
    const title = (document.getElementById('adminAnnTitle')?.value || '').trim();
    const message = (document.getElementById('adminAnnMessage')?.value || '').trim();
    const tone = document.getElementById('adminAnnTone')?.value || 'info';
    const linkUrl = (document.getElementById('adminAnnLinkUrl')?.value || '').trim();
    const linkLabel = (document.getElementById('adminAnnLinkLabel')?.value || '').trim();
    if (!message) {
      setAdminPanelStatus('Vui lòng nhập nội dung thông báo.', 'error');
      return;
    }
    try {
      await fbDb.ref('announcements/current').set({
        id: 'ann_' + Date.now(),
        active: true,
        title,
        message,
        tone,
        linkUrl,
        linkLabel,
        updatedAt: Date.now(),
        author: currentCloudUser ? currentCloudUser.email || currentCloudUser.displayName : 'Admin',
      });
      setAdminPanelStatus('✓ Đã phát thông báo Realtime tới toàn bộ thành viên!', 'success');
      if (typeof showToast === 'function') showToast('📢 Đã phát thông báo chung!');
    } catch (err) {
      setAdminPanelStatus('Không phát được thông báo — kiểm tra quyền /admins/$uid trong Firebase Rules.', 'error');
    }
  }

  async function clearGlobalAnnouncement() {
    if (!fbDb || !isCurrentUserAdmin()) return;
    try {
      await fbDb.ref('announcements/current').set({ active: false, updatedAt: Date.now() });
      setAdminPanelStatus('✓ Đã gỡ thông báo chung khỏi màn hình mọi thành viên.', 'success');
      renderAdminControlModalBody();
    } catch (err) {
      setAdminPanelStatus('Lỗi khi gỡ thông báo.', 'error');
    }
  }

  async function publishSharedTemplate(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (!fbDb || !isCurrentUserAdmin()) {
      setAdminPanelStatus('Chỉ Quản trị viên mới có quyền phát mẫu chung.', 'error');
      return;
    }
    const title = (document.getElementById('adminTplTitle')?.value || '').trim() || 'Mẫu học tập từ Admin';
    const tasksRaw = (document.getElementById('adminTplTasks')?.value || '').trim();
    const habitsRaw = (document.getElementById('adminTplHabits')?.value || '').trim();

    const parsedTasks = tasksRaw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [tTitle, hrs, cat] = line.split('|').map((s) => s.trim());
        return { title: tTitle, hours: parseFloat(hrs) || 2, category: cat || 'perf', daysFromNow: 3 };
      });
    const parsedHabits = habitsRaw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((hTitle) => ({ title: hTitle, principle: title }));

    if (parsedTasks.length === 0 && parsedHabits.length === 0) {
      setAdminPanelStatus('Nhập ít nhất 1 dòng việc Kanban hoặc Thói quen.', 'error');
      return;
    }

    try {
      await fbDb.ref('shared_templates/featured').set({
        id: 'tpl_' + Date.now(),
        title,
        tasks: parsedTasks,
        habits: parsedHabits,
        updatedAt: Date.now(),
      });
      setAdminPanelStatus(`✓ Đã phát mẫu "${title}" (${parsedTasks.length} việc, ${parsedHabits.length} thói quen) cho thành viên!`, 'success');
      if (typeof showToast === 'function') showToast('📦 Đã phát mẫu chung cho thành viên!');
    } catch (err) {
      setAdminPanelStatus('Lỗi khi phát mẫu — kiểm tra Firebase Rules cho shared_templates.', 'error');
    }
  }

  async function toggleMemberAdminRole(targetUid, makeAdmin) {
    if (!fbDb || !isCurrentUserAdmin() || !targetUid) return;
    if (currentCloudUser && targetUid === currentCloudUser.uid && !makeAdmin) {
      setAdminPanelStatus('Không thể tự gỡ quyền Admin của chính mình tại đây.', 'error');
      return;
    }
    try {
      if (makeAdmin) {
        await fbDb.ref(`admins/${targetUid}`).set(true);
      } else {
        await fbDb.ref(`admins/${targetUid}`).remove();
      }
      await fbDb.ref(`user_directory/${targetUid}/role`).set(makeAdmin ? 'admin' : 'member');
      setAdminPanelStatus(makeAdmin ? '✓ Đã cấp quyền Quản trị viên!' : '✓ Đã chuyển về Thành viên.', 'success');
      loadAdminMembersList();
    } catch (err) {
      setAdminPanelStatus('Không đổi được quyền — kiểm tra Firebase Rules cho nhánh /admins.', 'error');
    }
  }

  async function loadAdminMembersList() {
    const listEl = document.getElementById('adminMembersListWrap');
    if (!listEl) return;
    if (!fbDb || !isCurrentUserAdmin()) {
      listEl.innerHTML = `<div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">Đăng nhập bằng tài khoản Quản trị viên để xem danh sách thành viên.</div>`;
      return;
    }
    listEl.innerHTML = `<div class="text-xs text-slate-400 py-3 text-center">Đang tải danh sách thành viên...</div>`;
    try {
      const [dirSnap, admSnap] = await Promise.all([
        fbDb.ref('user_directory').once('value'),
        fbDb.ref('admins').once('value'),
      ]);
      const dir = (dirSnap && dirSnap.val()) || {};
      const adminsMap = (admSnap && admSnap.val()) || {};
      const entries = Object.entries(dir).sort((a, b) => (b[1].lastSeen || 0) - (a[1].lastSeen || 0));

      const escapeSafe = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s || '');
      if (entries.length === 0) {
        listEl.innerHTML = `<div class="text-xs text-slate-400 py-3 text-center">Chưa có thành viên nào đăng nhập.</div>`;
        return;
      }

      listEl.innerHTML = `
        <div class="text-[11px] font-bold text-slate-500 mb-2">Tổng cộng: ${entries.length} tài khoản đã tham gia (dữ liệu cá nhân của mỗi người được khóa riêng)</div>
        <div data-smart-scroll class="space-y-2 max-h-56 overflow-y-auto study-scroll pr-1">
          ${entries
            .map(([uid, info]) => {
              const isAdm = adminsMap[uid] === true;
              const isMe = currentCloudUser && currentCloudUser.uid === uid;
              const seen = info.lastSeen
                ? new Date(info.lastSeen).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
                : '—';
              return `
                <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-slate-900 flex items-center gap-1.5 truncate">
                      <span class="truncate">${escapeSafe(info.displayName || 'Sinh viên')}</span>
                      <span class="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                        isAdm ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-700'
                      }">${isAdm ? '👑 Admin' : 'Thành viên'}</span>
                    </div>
                    <div class="text-[10.5px] text-slate-500 truncate">${escapeSafe(info.email || '')} · Hoạt động: ${seen}</div>
                  </div>
                  ${
                    !isMe
                      ? `<button type="button" onclick="toggleMemberAdminRole('${escapeSafe(uid)}', ${!isAdm})"
                          class="shrink-0 px-2.5 py-1 rounded-lg text-[10.5px] font-bold border transition ${
                            isAdm
                              ? 'bg-white border-rose-200 text-rose-600 hover:bg-rose-50'
                              : 'bg-white border-blue-200 text-blue-700 hover:bg-blue-50'
                          }">
                          ${isAdm ? 'Gỡ Admin' : 'Cấp Admin'}
                        </button>`
                      : `<span class="text-[10px] font-bold text-emerald-600 shrink-0">Bạn</span>`
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    } catch (err) {
      listEl.innerHTML = `<div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">Không đọc được danh sách thành viên (kiểm tra Security Rules cho user_directory).</div>`;
    }
  }

  function renderAdminControlModalBody() {
    const body = document.getElementById('adminControlModalBody');
    if (!body) return;
    const escapeSafe = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s || '');
    const cfg = getEffectiveFirebaseConfig();
    const ann = latestAnnouncement || {};
    const tpl = latestSharedTemplate || {};

    const tabsHtml = [
      { id: 'broadcast', label: '📢 Thông báo chung' },
      { id: 'template', label: '📦 Phát mẫu' },
      { id: 'members', label: '👥 Thành viên & Config' },
      { id: 'support', label: 'Ủng hộ' },
    ]
      .map(
        (t) => `
        <button type="button" onclick="setAdminControlTab('${t.id}')" aria-pressed="${currentAdminTab === t.id}"
          class="theme-studio-option py-2 px-2 rounded-lg border text-[11px] font-extrabold transition">
          ${t.label}
        </button>
      `
      )
      .join('');

    let panelHtml = '';
    if (currentAdminTab === 'broadcast') {
      panelHtml = `
        <form onsubmit="publishGlobalAnnouncement(event)" class="space-y-2.5">
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input type="text" id="adminAnnTitle" value="${escapeSafe(ann.active ? ann.title || '' : '')}"
              placeholder="Tiêu đề ngắn (VD: Lịch thi)"
              class="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold" />
            <select id="adminAnnTone" class="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold">
              <option value="info" ${ann.tone === 'info' ? 'selected' : ''}>Thông tin (Xanh)</option>
              <option value="warning" ${ann.tone === 'warning' ? 'selected' : ''}>Lưu ý (Vàng)</option>
              <option value="success" ${ann.tone === 'success' ? 'selected' : ''}>Tin vui (Lục)</option>
            </select>
          </div>
          <textarea id="adminAnnMessage" rows="2" required placeholder="Nội dung thông báo gửi Realtime tới mọi thành viên..."
            class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs">${escapeSafe(
              ann.active ? ann.message || '' : ''
            )}</textarea>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input type="url" id="adminAnnLinkUrl" value="${escapeSafe(ann.active ? ann.linkUrl || '' : '')}"
              placeholder="Link đính kèm (tùy chọn)"
              class="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs" />
            <input type="text" id="adminAnnLinkLabel" value="${escapeSafe(ann.active ? ann.linkLabel || '' : '')}"
              placeholder="Chữ nút link (VD: Tải Extension mới)"
              class="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs" />
          </div>
          <div class="flex items-center gap-2 pt-1">
            <button type="submit"
              class="flex-1 min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-xs transition">
              📢 Phát thông báo ngay
            </button>
            <button type="button" onclick="clearGlobalAnnouncement()"
              class="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 text-xs font-bold transition">
              Gỡ thông báo
            </button>
          </div>
        </form>
      `;
    } else if (currentAdminTab === 'template') {
      const existingTasksTxt = Array.isArray(tpl.tasks)
        ? tpl.tasks.map((t) => `${t.title} | ${t.hours || 2} | ${t.category || 'perf'}`).join('\n')
        : 'Ôn tập đề cương giữa kỳ | 3 | must\nLàm bài tập thực hành tuần | 2 | perf';
      const existingHabitsTxt = Array.isArray(tpl.habits)
        ? tpl.habits.map((h) => h.title || h).join('\n')
        : 'Ôn bài cũ 20 phút mỗi tối\nĐọc tài liệu tiếng Anh 15 phút';

      panelHtml = `
        <form onsubmit="publishSharedTemplate(event)" class="space-y-2.5">
          <input type="text" id="adminTplTitle" value="${escapeSafe(tpl.title || 'Bộ mẫu ôn thi cuối kỳ')}"
            placeholder="Tên gói mẫu chung..."
            class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold" />
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Việc Kanban (mỗi dòng: Tên việc | Số giờ | must/perf/attr)</label>
            <textarea id="adminTplTasks" rows="3"
              class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono">${escapeSafe(existingTasksTxt)}</textarea>
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Thói quen kỷ luật (mỗi dòng 1 thói quen)</label>
            <textarea id="adminTplHabits" rows="2"
              class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs">${escapeSafe(existingHabitsTxt)}</textarea>
          </div>
          <button type="submit"
            class="w-full min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-xs transition">
            📦 Phát mẫu cho toàn bộ thành viên
          </button>
        </form>
      `;
    } else if (currentAdminTab === 'support') {
      const settings = supportSettings || normalizeSupportSettings(null);
      const field = (name, label, max, value, type = 'text') => `
        <label class="block text-xs font-semibold">${label}
          <input type="${type}" name="${name}" maxlength="${max}" value="${escapeSafe(value)}"
            class="theme-field block mt-1 w-full rounded-xl border px-3 py-2 text-sm" />
        </label>`;
      panelHtml = supportSettingsLoaded ? `
        <form onsubmit="saveSupportSettings(event)" class="ds-subtle space-y-3 rounded-xl border p-3.5">
          <p class="support-dialog-copy text-xs">Khi công bố, người dùng sẽ thấy thông tin bên dưới trong mục Ủng hộ nhà phát triển.</p>
          ${field('url', 'Đường dẫn nhận ủng hộ (HTTPS)', 1000, settings.url, 'url')}
          ${field('purpose', 'Lời nhắn hoặc mục đích ủng hộ', 280, settings.purpose)}
          ${field('bank', 'Tên ngân hàng', 100, settings.bank)}
          ${field('recipient', 'Tên người nhận', 100, settings.recipient)}
          ${field('account', 'Số tài khoản công khai', 40, settings.account)}
          <label class="block text-xs font-semibold">Ảnh QR chuyển khoản (tùy chọn, tối đa 128 KB)
            <input type="file" name="qrFile" accept="image/png,image/jpeg,image/webp" class="block mt-1 w-full text-xs"
              onchange="onSupportQrChange(this)" />
          </label>
          <p class="support-dialog-copy text-xs" data-support-qr-status role="status">${settings.qr ? 'Đã có ảnh QR.' : 'Chưa có ảnh QR.'}</p>
          <label class="flex items-center gap-2 text-xs"><input type="checkbox" name="removeQr" onchange="onSupportQrChange(this)" /> Gỡ ảnh QR hiện tại</label>
          ${field('amounts', 'Mức gợi ý bằng VNĐ (tùy chọn, ví dụ 20000, 50000, 100000)', 50, settings.amounts.join(', '))}
          <label class="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" name="enabled" ${settings.enabled ? 'checked' : ''}
              onchange="this.form.elements.saveSupport.textContent = this.checked ? 'Lưu và công bố' : 'Lưu bản nháp'" />
            Công bố kênh ủng hộ
          </label>
          <button type="submit" name="saveSupport" class="theme-accent-gradient w-full rounded-xl px-4 py-2.5 text-sm font-bold">
            ${settings.enabled ? 'Lưu và công bố' : 'Lưu bản nháp'}
          </button>
        </form>` : `<div class="ds-subtle rounded-xl border p-3 text-xs" aria-live="polite">
          <p>${supportSettingsError || 'Đang chờ cấu hình ủng hộ từ Firebase…'}</p>
          ${supportSettingsError ? '<button type="button" onclick="retrySupportSettings()" class="mt-2 rounded-xl border px-3 py-2 font-bold">Thử lại</button>' : ''}
        </div>`;
    } else {
      const cfgJsonPreview = cfg
        ? JSON.stringify(
            {
              apiKey: cfg.apiKey,
              authDomain: cfg.authDomain,
              databaseURL: cfg.databaseURL,
              projectId: cfg.projectId,
              appId: cfg.appId || '',
            },
            null,
            2
          )
        : '';

      panelHtml = `
        <div class="space-y-3">
          ${
            currentCloudUser
              ? `<div class="p-2.5 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-2 text-[11px]">
                  <div class="min-w-0">
                    <span class="font-bold text-blue-900">UID của bạn:</span>
                    <code class="font-mono text-blue-700 break-all">${escapeSafe(currentCloudUser.uid)}</code>
                  </div>
                  <button type="button" onclick="copyCurrentUserUid()"
                    class="shrink-0 px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[10.5px] font-bold">Copy UID</button>
                </div>`
              : ''
          }

          <div id="adminMembersListWrap"></div>

          <details class="rounded-xl border border-slate-200/80 bg-slate-50 p-3">
            <summary class="text-xs font-bold text-slate-700 cursor-pointer select-none">
              ⚙️ Cấu hình Firebase (chỉ hiển thị cho Quản trị viên)
            </summary>
            <div class="mt-2.5 space-y-2">
              <textarea id="firebaseConfigInput" rows="4"
                placeholder="Dán đoạn firebaseConfig từ Firebase Console..."
                class="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-[11px] font-mono text-slate-700">${escapeSafe(
                  cfgJsonPreview
                )}</textarea>
              <input type="text" id="firebaseDbUrlInput" value="${escapeSafe(cfg && cfg.databaseURL ? cfg.databaseURL : '')}"
                placeholder="Database URL (https://...firebasedatabase.app)"
                class="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-[11px] font-mono text-slate-700" />
              <div class="flex items-center justify-between gap-2">
                <button type="button" onclick="saveFirebaseConfigFromInput()"
                  class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold transition">
                  Lưu cấu hình
                </button>
                <button type="button" onclick="clearFirebaseConfig()"
                  class="text-[11px] font-semibold text-rose-500 hover:underline">
                  Về mặc định
                </button>
              </div>
            </div>
          </details>
        </div>
      `;
    }

    body.innerHTML = `
      <div class="space-y-3.5">
        <div class="ds-subtle grid grid-cols-2 sm:grid-cols-4 p-1 rounded-xl border gap-1">
          ${tabsHtml}
        </div>
        ${panelHtml}
        <div id="adminPanelStatusBox" class="hidden"></div>
      </div>
    `;

    if (currentAdminTab === 'members') {
      loadAdminMembersList();
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  // =========================================================================
  // MAIN CLOUD PANEL INSIDE #installAppModal
  // =========================================================================
  function formatCloudSyncTimestamp(meta) {
    return meta.lastSyncAt
      ? `${meta.lastSyncDir === 'pull' ? 'Nhận' : 'Đẩy'} lúc ${new Date(meta.lastSyncAt).toLocaleString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
          day: '2-digit',
          month: '2-digit',
        })}`
      : 'Chưa đồng bộ lần nào';
  }

  function updateCloudSyncTimestamp(meta) {
    const label = document.getElementById('firebaseLastSyncTime');
    if (label) label.textContent = formatCloudSyncTimestamp(meta);
  }

  function renderFirebaseCloudPanel() {
    const container = document.getElementById('firebaseCloudSyncContainer');
    if (!container) return;

    const cfg = getEffectiveFirebaseConfig();
    const meta = loadCloudMeta();
    const lastTxt = formatCloudSyncTimestamp(meta);

    const escapeSafe = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s || '');
    const isAdmin = isCurrentUserAdmin();

    const sharedTplBannerHtml =
      latestSharedTemplate && (latestSharedTemplate.tasks?.length || latestSharedTemplate.habits?.length)
        ? `<div class="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200/80 flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="text-[11px] font-extrabold text-indigo-900 truncate">📦 Mẫu mới: ${escapeSafe(
                latestSharedTemplate.title || 'Mẫu từ Admin'
              )}</div>
              <div class="text-[10px] text-indigo-700">${(latestSharedTemplate.tasks || []).length} việc Kanban · ${(
            latestSharedTemplate.habits || []
          ).length} thói quen</div>
            </div>
            <button type="button" onclick="importFeaturedSharedTemplate()"
              class="shrink-0 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-extrabold transition">
              Nạp mẫu
            </button>
          </div>`
        : '';

    if (currentCloudUser) {
      const displayName = currentCloudUser.displayName || currentCloudUser.email || 'Tài khoản Google';
      const email = currentCloudUser.email || '';
      const roleBadge = isAdmin
        ? `<span class="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-extrabold shrink-0">👑 Quản trị viên</span>`
        : `<span class="px-1.5 py-0.5 rounded-md bg-blue-100 text-blue-800 text-[10px] font-bold shrink-0">Thành viên</span>`;

      container.innerHTML = `
        <div class="space-y-2.5">
          <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200/80">
            <div class="min-w-0">
              <div class="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5 flex-wrap">
                <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
                <span class="truncate">${escapeSafe(displayName)}</span>
                ${roleBadge}
              </div>
              <div class="text-[10.5px] text-emerald-700 truncate mt-0.5">${escapeSafe(email)} · <span id="firebaseLastSyncTime">${escapeSafe(lastTxt)}</span></div>
            </div>
            <button type="button" onclick="signOutFirebaseCloud()"
              class="shrink-0 px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-bold transition">
              Đăng xuất
            </button>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <button type="button" onclick="pushToFirebaseCloud(false)"
              class="min-h-[38px] px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition">
              <i data-lucide="cloud-upload" class="w-3.5 h-3.5"></i>
              <span>Đẩy lên ngay</span>
            </button>
            <button type="button" onclick="pullFromFirebaseCloud()"
              class="min-h-[38px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition">
              <i data-lucide="cloud-download" class="w-3.5 h-3.5"></i>
              <span>Tải từ Cloud</span>
            </button>
          </div>

          ${
            isAdmin
              ? `<button type="button" onclick="openAdminControlModal('broadcast')"
                  class="w-full min-h-[38px] px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-extrabold flex items-center justify-center gap-1.5 transition">
                  <i data-lucide="shield-check" class="w-4 h-4 text-amber-600"></i>
                  <span>Mở Bảng Quản trị viên (Thông báo · Mẫu · Thành viên · Config)</span>
                </button>`
              : ''
          }

          ${sharedTplBannerHtml}

          <label class="flex items-center gap-2 text-[11px] font-semibold text-slate-600 cursor-pointer">
            <input type="checkbox" ${meta.autoSync !== false ? 'checked' : ''} onchange="toggleFirebaseAutoSync(this.checked)"
              class="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500" />
            <span>Tự động đồng bộ 2 chiều khi có thay đổi (Realtime)</span>
          </label>
          <div id="firebaseSyncStatusBox" class="hidden"></div>
        </div>
      `;
      if (typeof lucide !== 'undefined') lucide.createIcons();
      return;
    }

    container.innerHTML = `
      <div class="space-y-2.5">
        <p class="text-[11px] text-slate-500 leading-relaxed">
          Đăng nhập bằng tài khoản Google trên Laptop &amp; Điện thoại để <strong>tự động đồng bộ 2 chiều Realtime</strong> toàn bộ dữ liệu (dữ liệu của mỗi tài khoản được bảo mật riêng biệt).
        </p>

        ${
          cfg
            ? `<button type="button" onclick="signInFirebaseGoogle()"
                class="w-full min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition">
                <i data-lucide="log-in" class="w-4 h-4"></i>
                <span>Đăng nhập bằng Google (Đồng bộ 2 chiều)</span>
              </button>`
            : `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-semibold">
                Chưa kết nối Firebase Project.
              </div>`
        }

        ${sharedTplBannerHtml}

        <div id="firebaseSyncStatusBox" class="hidden"></div>
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function bootFirebaseCloudSyncIfConfigured() {
    if (!getEffectiveFirebaseConfig()) return;
    retrySupportSettings();
  }

  // Expose public API
  window.renderFirebaseCloudPanel = renderFirebaseCloudPanel;
  window.signInFirebaseGoogle = signInFirebaseGoogle;
  window.signOutFirebaseCloud = signOutFirebaseCloud;
  window.pushToFirebaseCloud = pushToFirebaseCloud;
  window.pullFromFirebaseCloud = pullFromFirebaseCloud;
  window.toggleFirebaseAutoSync = toggleFirebaseAutoSync;
  window.saveFirebaseConfigFromInput = saveFirebaseConfigFromInput;
  window.clearFirebaseConfig = clearFirebaseConfig;
  window.copyCurrentUserUid = copyCurrentUserUid;
  window.openAdminControlModal = openAdminControlModal;
  window.closeAdminControlModal = closeAdminControlModal;
  window.setAdminControlTab = setAdminControlTab;
  window.openSupportDialog = openSupportDialog;
  window.copySupportField = copySupportField;
  window.onSupportQrChange = onSupportQrChange;
  window.saveSupportSettings = saveSupportSettings;
  window.retrySupportSettings = retrySupportSettings;
  window.publishGlobalAnnouncement = publishGlobalAnnouncement;
  window.clearGlobalAnnouncement = clearGlobalAnnouncement;
  window.dismissGlobalAnnouncement = dismissGlobalAnnouncement;
  window.publishSharedTemplate = publishSharedTemplate;
  window.importFeaturedSharedTemplate = importFeaturedSharedTemplate;
  window.toggleMemberAdminRole = toggleMemberAdminRole;

  if (document.readyState === 'complete') {
    setTimeout(bootFirebaseCloudSyncIfConfigured, 600);
  } else {
    window.addEventListener('load', () => setTimeout(bootFirebaseCloudSyncIfConfigured, 600));
  }
})();
