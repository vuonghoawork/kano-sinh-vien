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
  let visitorMetricsAuth = null;
  let visitorMetricsDb = null;
  const VISITOR_DATE = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
  let visitorRegisteredDate = '';
  let visitorRegisteredUid = '';
  let visitorSyncPending = false;
  let visitorServerTimeOffset = 0;
  let visitorStatsStarted = false;
  let visitorConnected = false;
  let visitorOnlineRef = null;
  let fbAuth = null;
  let fbDb = null;
  let currentCloudUser = null;
  let currentUserRole = 'member'; // 'admin' | 'member'
  let userRoleResolved = false;
  let activeDbRef = null;
  let activeDbListener = null;
  let backupConnectionRef = null;
  let backupConnectionListener = null;
  let backupConnected = false;
  let backupSnapshotReady = false;
  let activeAnnRef = null;
  let activeAnnListener = null;
  let activeTplRef = null;
  let activeTplListener = null;
  let latestAnnouncement = null;
  let latestSharedTemplate = null;
  const SUPPORT_SETTINGS_PATH = 'public_settings/donation';
  const SUPPORT_SETTINGS_FALLBACK_PATH = 'announcements/donation';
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

  // Keys represented in buildFullBackupPayload (including full UI appearance state).
  const BACKUP_STORAGE_KEYS = new Set([
    'kano_sv_tasks_v2', 'kano_sv_budget_v1', 'kano_sv_study_logs_v1',
    'kano_sv_weekly_history_v1', 'kano_sv_sync_tombstones_v1',
    'kano_sv_health_v1', 'kano_sv_finance_v1', 'kano_sv_mindset_v1',
    'kano_sv_timetable_v1', 'kano_sv_timetable_weeks_v1', 'kano_sv_timetable_semester_v1',
    'kano_sv_grades_v1', 'kano_sv_exams_v1', 'kano_sv_daily_log_v1',
    'kano_sv_daily_plan_v1', 'kano_sv_daily_log_groups_v1', 'kano_sv_profile_v1', 'kano_sv_profile_progress_v1',
    'kano_sv_daily_metrics_v1', 'kano_sv_theme_pack_v1', 'kano_sv_theme_prefs_v1',
    'kano_sv_theme_v1', 'kano_sv_sidebar_collapsed_v1', 'kano_sv_sidebar_width_v1', 'kano_sv_tod_mode',
    'kano_sv_gamification_v1', 'kano_sv_reserves_v1',
  ]);

  const LAST_CLOUD_UID_KEY = 'kano_sv_last_cloud_uid_v1';
  const PENDING_CLOUD_BACKUP_KEY = 'kano_sv_pending_cloud_backup_v1';
  const PERSONAL_EXTRA_STORAGE_KEYS = [
    'kano_sv_bank_finance_seen_v1',
    'kano_sv_ai_chat_history_v1',
    'kano_sv_ai_day_plan_template_v1',
    'kano_sv_ai_dayplan_trials_v1',
    'kano_sv_study_flashcard_deck_v1',
    'kano_sv_pro_sub_cache_v1',
    'kano_sv_visited_sidebar_tabs_v1',
    'kano_sv_student_jobs_v1',
    'kano_sv_student_jobs_area_v1',
    LOCAL_META_KEY,
    PENDING_CLOUD_BACKUP_KEY,
  ];
  const PRESERVED_LOCAL_KEYS = new Set([
    FIREBASE_CFG_KEY,
    DEVICE_ID_KEY,
    'kano_sv_theme_pack_v1',
    'kano_sv_theme_prefs_v1',
    'kano_sv_theme_v1',
    'kano_sv_sidebar_collapsed_v1',
    'kano_sv_sidebar_width_v1',
    'kano_sv_tod_mode',
    'kano_sv_privacy_mode_v1',
    // Both pending QR maps are strictly keyed by UID so each account keeps its own 48h QR across switches
    'kano_sv_pro_pending_orders_v1',
    'kano_sv_support_pending_qr_v1',
  ]);

  function clearPersonalLocalAccountData() {
    try {
      BACKUP_STORAGE_KEYS.forEach((k) => {
        if (!PRESERVED_LOCAL_KEYS.has(k)) localStorage.removeItem(k);
      });
      PERSONAL_EXTRA_STORAGE_KEYS.forEach((k) => {
        if (!PRESERVED_LOCAL_KEYS.has(k)) localStorage.removeItem(k);
      });
    } catch (_) {}
  }

  function isAdminUrlMode() {
    try {
      return new URLSearchParams(window.location.search).get('admin') === '1';
    } catch (e) {
      return false;
    }
  }

  function isCurrentUserSuperAdmin() {
    return currentUserRole === 'admin';
  }

  function isCurrentUserSubAdmin() {
    return currentUserRole === 'sub_admin';
  }

  function isCurrentUserAdmin() {
    return currentUserRole === 'admin' || currentUserRole === 'sub_admin';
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

      startVisitorMetrics(cfg);

      // Always subscribe to public/global announcements & featured template
      attachGlobalChannels();

      fbAuth.onAuthStateChanged(async (user) => {
        detachRealtimeListener();
        detachSupportDonationListener();
        supportDonationOrderCode = '';
        supportDonationConfirmed = false;
        supportDonationLastPaidAt = 0;
        currentCloudUser = user || null;
        primaryAuthResolved = true;
        currentUserRole = 'member';
        userRoleResolved = !currentCloudUser;
        if (currentCloudUser) {
          // Strict account isolation: if browser previously held a different Gmail UID, wipe stale local data and reload cleanly
          try {
            const prevUid = localStorage.getItem(LAST_CLOUD_UID_KEY) || '';
            if (prevUid && prevUid !== user.uid) {
              clearPersonalLocalAccountData();
              localStorage.setItem(LAST_CLOUD_UID_KEY, user.uid);
              window.location.reload();
              return;
            }
            localStorage.setItem(LAST_CLOUD_UID_KEY, user.uid);
          } catch (_) {}
          attachRealtimeListener(user.uid);
          const [role] = await Promise.all([
            resolveUserRole(user),
            typeof window.onKanoAuthChangedForPro === 'function'
              ? Promise.resolve(window.onKanoAuthChangedForPro()).catch(() => {})
              : Promise.resolve(),
          ]);
          if (currentCloudUser !== user) return;
          currentUserRole = role;
          userRoleResolved = true;
          if (typeof window.syncProUiAcrossApp === 'function') {
            window.syncProUiAcrossApp();
          }
          if (typeof window.reconcilePendingThemePack === 'function') {
            window.reconcilePendingThemePack();
          }
          if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'jobs' && typeof window.renderStudentJobsView === 'function') {
            window.renderStudentJobsView();
          }
          updateMemberPresence(user);
        } else {
          if (typeof window.onKanoAuthChangedForPro === 'function') {
            window.onKanoAuthChangedForPro();
          }
          if (typeof window.reconcilePendingThemePack === 'function') {
            window.reconcilePendingThemePack();
          }
        }
        renderFirebaseCloudPanel();
        renderGlobalAnnouncementBanner();
        if (typeof window.onKanoAuthChangedForFeedback === 'function') {
          window.onKanoAuthChangedForFeedback();
        }
        if (typeof window.onKanoAuthChangedForBankFinance === 'function') {
          window.onKanoAuthChangedForBankFinance();
        }
        if (typeof window.refreshKanoActivityTicker === 'function') {
          window.refreshKanoActivityTicker();
        }
        refreshVisitorMetricsForAuthChange();
      });
    }

    return { app: fbApp, auth: fbAuth, db: fbDb };
  }

  function setVisitorCount(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = Number.isFinite(value) ? value.toLocaleString('vi-VN') : '—';
  }

  function getActiveVisitorContext() {
    if (fbAuth && fbAuth.currentUser && fbDb) {
      return { auth: fbAuth, db: fbDb, user: fbAuth.currentUser, isPrimary: true };
    }
    if (visitorMetricsAuth && visitorMetricsAuth.currentUser && visitorMetricsDb) {
      return { auth: visitorMetricsAuth, db: visitorMetricsDb, user: visitorMetricsAuth.currentUser, isPrimary: false };
    }
    return {
      auth: visitorMetricsAuth || fbAuth,
      db: visitorMetricsDb || fbDb,
      user: null,
      isPrimary: false,
    };
  }

  let visitorMetricsCfg = null;
  let lastOnlineCountFetchAt = 0;
  let lastDailyTotalFetchAt = 0;

  function ensureGuestVisitorMetricsApp() {
    if (visitorMetricsAuth && visitorMetricsDb) return true;
    if (!visitorMetricsCfg || !window.firebase) return false;
    try {
      const visitorMetricsApp = window.firebase.apps.find((app) => app.name === 'kano-visitor-metrics') ||
        window.firebase.initializeApp({
          apiKey: visitorMetricsCfg.apiKey,
          authDomain: visitorMetricsCfg.authDomain,
          databaseURL: visitorMetricsCfg.databaseURL,
          projectId: visitorMetricsCfg.projectId,
          appId: visitorMetricsCfg.appId || undefined,
        }, 'kano-visitor-metrics');
      visitorMetricsAuth = visitorMetricsApp.auth();
      visitorMetricsDb = visitorMetricsApp.database();
      visitorMetricsDb.ref('.info/connected').on('value', (snapshot) => {
        if (fbAuth && fbAuth.currentUser) return;
        visitorConnected = snapshot.val() === true;
        if (visitorConnected) {
          registerOnlineVisitor();
          syncVisitorStats();
        } else {
          visitorOnlineRef = null;
          visitorOnlineUid = '';
        }
      });
      visitorMetricsAuth.onAuthStateChanged((user) => {
        if (!primaryAuthResolved) return;
        if (fbAuth && fbAuth.currentUser) return;
        if (user) {
          registerOnlineVisitor();
          syncVisitorStats(true);
        } else if (navigator.onLine) {
          visitorMetricsAuth.signInAnonymously().catch(() => syncVisitorStats());
        }
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  const lastVisitorCounts = { active: NaN, today: NaN, total: NaN };

  function renderConsistentVisitorCounts() {
    const active = lastVisitorCounts.active;
    const today =
      Number.isFinite(lastVisitorCounts.today) && Number.isFinite(active)
        ? Math.max(lastVisitorCounts.today, active)
        : lastVisitorCounts.today;
    const total =
      Number.isFinite(lastVisitorCounts.total) && Number.isFinite(today)
        ? Math.max(lastVisitorCounts.total, today)
        : lastVisitorCounts.total;
    if (Number.isFinite(active)) renderOnlineVisitorCount(active);
    if (Number.isFinite(today)) setVisitorCount('siteVisitorsToday', today);
    if (Number.isFinite(total)) setVisitorCount('siteVisitorsTotal', total);
  }

  async function loadVisitorCounts(date, includeOnline = true, forceRefresh = false) {
    const ctx = getActiveVisitorContext();
    const activeDb = ctx.db;
    const dbUrl = activeDb?.ref().toString() || visitorMetricsCfg?.databaseURL || '';
    if (!dbUrl) return;
    const now = Date.now();
    const wantOnline = includeOnline && (forceRefresh || now - lastOnlineCountFetchAt >= 45_000);
    const wantDailyTotal = forceRefresh || now - lastDailyTotalFetchAt >= 180_000;
    if (!wantOnline && !wantDailyTotal) return;

    const baseUrl = dbUrl.replace(/\/$/, '');
    let idToken = '';
    try {
      if (ctx.user && typeof ctx.user.getIdToken === 'function') {
        idToken = await ctx.user.getIdToken();
      }
    } catch (_) {}

    const paths = [];
    if (wantOnline) {
      lastOnlineCountFetchAt = now;
      paths.push(['siteVisitorsActive', 'online']);
    }
    if (wantDailyTotal) {
      lastDailyTotalFetchAt = now;
      paths.push(['siteVisitorsToday', `daily/${date}`], ['siteVisitorsTotal', 'total']);
    }
    await Promise.all(paths.map(async ([elementId, path]) => {
      let count = NaN;
      try {
        const authParam = idToken ? `&auth=${encodeURIComponent(idToken)}` : '';
        const response = await fetch(`${baseUrl}/site_stats/${path}.json?shallow=true${authParam}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const value = await response.json();
        if (value === null) count = 0;
        else if (typeof value === 'object' && !Array.isArray(value)) count = Object.keys(value).length;
      } catch (_) {
        // Avoid falling back to full-tree .once('value') downloads at scale; keep previous count on transient failure.
      }
      if (!Number.isFinite(count)) return;
      if (elementId === 'siteVisitorsActive') lastVisitorCounts.active = count;
      else if (elementId === 'siteVisitorsToday') lastVisitorCounts.today = count;
      else if (elementId === 'siteVisitorsTotal') lastVisitorCounts.total = count;
    }));
    renderConsistentVisitorCounts();
  }

  function renderOnlineVisitorCount(count) {
    setVisitorCount('siteVisitorsActive', count);
    document.getElementById('siteVisitorStats')?.setAttribute('data-live', String(Number.isFinite(count) && count > 0));
  }

  let visitorOnlineUid = '';
  let primaryAuthResolved = false;
  let visitorRegisterInFlight = false;

  async function clearOnlineVisitorRef() {
    const prevRef = visitorOnlineRef;
    visitorOnlineRef = null;
    visitorOnlineUid = '';
    if (prevRef) {
      try { await prevRef.onDisconnect().cancel(); } catch (_) {}
      try { await prevRef.remove(); } catch (_) {}
    }
  }

  async function registerOnlineVisitor() {
    if (!primaryAuthResolved || visitorRegisterInFlight) return;
    const ctx = getActiveVisitorContext();
    const uid = ctx.user?.uid;
    if (!uid || !ctx.db) return;
    if (visitorOnlineRef && visitorOnlineUid === uid) return;
    visitorRegisterInFlight = true;
    try {
      if (visitorOnlineRef && visitorOnlineUid !== uid) {
        await clearOnlineVisitorRef();
      }
      // If signed in with a real account, also remove any stale anonymous presence from this same browser
      if (ctx.isPrimary && visitorMetricsAuth?.currentUser?.uid && visitorMetricsAuth.currentUser.uid !== uid && visitorMetricsDb) {
        try {
          await visitorMetricsDb.ref(`site_stats/online/${visitorMetricsAuth.currentUser.uid}`).remove();
        } catch (_) {}
      }
      // Every connection gets its own record so closing one tab leaves other tabs online.
      const connection = ctx.db.ref(`site_stats/online/${uid}`).push();
      visitorOnlineRef = connection;
      visitorOnlineUid = uid;
      await connection.onDisconnect().remove();
      if (visitorOnlineRef !== connection) return;
      await connection.set(true);
      if (visitorOnlineRef !== connection) await connection.remove();
    } catch (_) {
      visitorOnlineRef = null;
      visitorOnlineUid = '';
    } finally {
      visitorRegisterInFlight = false;
    }
  }

  async function registerUniqueVisitor(ref, value) {
    try {
      if (!(await ref.once('value')).exists()) await ref.set(value);
      return true;
    } catch (_) {
      // Another tab may have created the same visitor record.
      return ref.once('value').then((snapshot) => snapshot.exists(), () => false);
    }
  }

  let visitorSyncQueuedForce = false;

  async function syncVisitorStats(forceCountRefresh = false) {
    const ctx = getActiveVisitorContext();
    if (!ctx.db || document.hidden || !navigator.onLine) return;
    if (visitorSyncPending) {
      if (forceCountRefresh) visitorSyncQueuedForce = true;
      return;
    }
    visitorSyncPending = true;
    const date = VISITOR_DATE.format(Date.now() + visitorServerTimeOffset);
    try {
      const uid = ctx.user?.uid;
      if (uid) {
        const analytics = ctx.db.ref('site_stats');
        const writes = [];
        if (visitorRegisteredUid !== uid) {
          visitorRegisteredDate = '';
          writes.push(registerUniqueVisitor(analytics.child(`total/${uid}`), true)
            .then((registered) => { if (registered) visitorRegisteredUid = uid; }));
        }
        if (visitorRegisteredDate !== date) {
          writes.push(registerUniqueVisitor(analytics.child(`daily/${date}/${uid}`), true)
            .then((registered) => { if (registered) visitorRegisteredDate = date; }));
        }
        await Promise.allSettled(writes);
      }
      await loadVisitorCounts(date, true, forceCountRefresh);
    } finally {
      visitorSyncPending = false;
      if (visitorSyncQueuedForce) {
        visitorSyncQueuedForce = false;
        syncVisitorStats(true);
      }
    }
  }

  let idleDisconnectTimer = null;
  let rtdbPausedForIdle = false;

  function isPaymentModalOpenForIdleCheck() {
    const proModal = document.getElementById('proUpgradeModal');
    if (proModal && !proModal.classList.contains('hidden')) return true;
    const supportDialog = document.getElementById('supportDialog');
    if (supportDialog && supportDialog.open) return true;
    return false;
  }

  function scheduleIdleRtdbDisconnect() {
    if (idleDisconnectTimer) clearTimeout(idleDisconnectTimer);
    // Target 100 CCU (Firebase Spark): release background-tab WebSocket slot after 2 minutes idle
    idleDisconnectTimer = setTimeout(() => {
      idleDisconnectTimer = null;
      if (!document.hidden || activePush || isPaymentModalOpenForIdleCheck()) return;
      rtdbPausedForIdle = true;
      clearOnlineVisitorRef();
      try { fbDb?.goOffline(); } catch (_) {}
      try { visitorMetricsDb?.goOffline(); } catch (_) {}
    }, 120_000);
  }

  function resumeRtdbFromIdle() {
    if (idleDisconnectTimer) {
      clearTimeout(idleDisconnectTimer);
      idleDisconnectTimer = null;
    }
    if (rtdbPausedForIdle) {
      rtdbPausedForIdle = false;
      try { fbDb?.goOnline(); } catch (_) {}
    }
  }

  async function refreshVisitorMetricsForAuthChange() {
    if (!visitorStatsStarted) return;
    const ctx = getActiveVisitorContext();
    const date = VISITOR_DATE.format(Date.now() + visitorServerTimeOffset);
    if (ctx.isPrimary && ctx.user) {
      // Signed-in user reuses primary fbDb (1 WebSocket per active user)
      if (visitorMetricsDb) {
        try { visitorMetricsDb.goOffline(); } catch (_) {}
      }
      await registerOnlineVisitor();
      await syncVisitorStats(true);
    } else {
      // Target 100 CCU: keep unauthenticated guests on lightweight REST (?shallow=true)
      // instead of consuming Firebase RTDB WebSocket slots reserved for signed-in students.
      await clearOnlineVisitorRef();
      if (visitorMetricsDb) {
        try { visitorMetricsDb.goOffline(); } catch (_) {}
      }
      await loadVisitorCounts(date, true, true);
    }
  }

  function startVisitorMetrics(cfg) {
    if (visitorStatsStarted) return;
    visitorStatsStarted = true;
    visitorMetricsCfg = cfg;
    try {
      const primaryDb = fbDb;
      if (primaryDb) {
        primaryDb.ref('.info/serverTimeOffset').on('value', (snapshot) => {
          visitorServerTimeOffset = Number(snapshot.val()) || 0;
        });
        primaryDb.ref('.info/connected').on('value', (snapshot) => {
          visitorConnected = snapshot.val() === true;
          if (visitorConnected) {
            registerOnlineVisitor();
            syncVisitorStats();
          } else {
            visitorOnlineRef = null;
            visitorOnlineUid = '';
          }
        });
      }
      // Target 100 CCU: jittered 45–60s polling via ?shallow=true (low bandwidth + responsive counts)
      const pollIntervalMs = 45_000 + Math.floor(Math.random() * 15_000);
      setInterval(() => {
        if (document.hidden || !navigator.onLine) return;
        registerOnlineVisitor();
        syncVisitorStats();
      }, pollIntervalMs);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          scheduleIdleRtdbDisconnect();
        } else {
          resumeRtdbFromIdle();
          registerOnlineVisitor();
          syncVisitorStats(true);
        }
      });
      window.addEventListener('online', () => {
        resumeRtdbFromIdle();
        refreshVisitorMetricsForAuthChange();
      });
      window.addEventListener('beforeunload', () => {
        if (visitorOnlineRef) {
          try { visitorOnlineRef.remove(); } catch (_) {}
        }
      });
    } catch (error) {
      visitorStatsStarted = false;
    }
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
        const val = snap ? snap.val() : null;
        if (val === true) return 'admin';
        if (val === 'sub') return 'sub_admin';
      } catch (e) {}
    }
    return 'member';
  }

  const MEMBER_PRESENCE_TS_KEY = 'kano_sv_member_presence_ts_v1';

  function updateMemberPresence(user) {
    if (!fbDb || !user || !user.uid) return;
    try {
      const cacheKey = `${user.uid}:${currentUserRole}`;
      const raw = localStorage.getItem(MEMBER_PRESENCE_TS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.key === cacheKey && Date.now() - Number(parsed.ts || 0) < 15 * 60_000) {
          return;
        }
      }
      localStorage.setItem(MEMBER_PRESENCE_TS_KEY, JSON.stringify({ key: cacheKey, ts: Date.now() }));
    } catch (_) {}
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
    if (typeof window.prefetchFeedbackBadgeOnce === 'function') {
      window.prefetchFeedbackBadgeOnce(fbDb);
    } else if (typeof window.initGlobalFeedbackSync === 'function' && typeof currentActiveTab !== 'undefined' && currentActiveTab === 'feedback') {
      window.initGlobalFeedbackSync(fbDb);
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
    return {
      enabled: value?.enabled === true,
      url: parsedUrl?.protocol === 'https:' && !parsedUrl.username && !parsedUrl.password && parsedUrl.href.length <= 1000 ? parsedUrl.href : '',
      purpose: text('purpose', 280),
      bank,
      recipient,
      account: /^[0-9A-Za-z -]+$/.test(account) ? account : '',
    };
  }

  // Official 6-digit NAPAS Bank BINs for client-side EMVCo VietQR generation
  const VIETQR_BANK_BIN_MAP = {
    MB: '970422', MBBANK: '970422', 'MB BANK': '970422',
    VCB: '970436', VIETCOMBANK: '970436',
    TCB: '970407', TECHCOMBANK: '970407',
    ACB: '970416',
    BIDV: '970418',
    VPB: '970432', VPBANK: '970432', 'VP BANK': '970432',
    TPB: '970423', TPBANK: '970423', 'TP BANK': '970423',
    VIB: '970441',
    MSB: '970426',
    OCB: '970448',
    SHB: '970443',
    STB: '970403', SACOMBANK: '970403',
    CTG: '970415', ICB: '970415', VIETINBANK: '970415',
    VBA: '970405', AGRIBANK: '970405',
    HDB: '970437', HDBANK: '970437',
    SEAB: '970440', SEABANK: '970440',
    LPB: '970449', LPBANK: '970449', LIENVIETPOSTBANK: '970449',
    EIB: '970431', EXIMBANK: '970431',
    SCB: '970429',
    CAKE: '546034',
    UBANK: '546035',
    TIMO: '963388',
    NAB: '970428', NAMABANK: '970428',
    ABB: '970425', ABBANK: '970425',
    BAB: '970409', BACABANK: '970409',
    PVCB: '970412', PVCOMBANK: '970412',
    VCCB: '970454', BVBANK: '970454', VIETCAPITALBANK: '970454',
    SHINHAN: '970424',
    WOORI: '970457',
    HSBC: '458761',
    VAB: '970427', VIETABANK: '970427',
    VIETBANK: '970433',
    NCB: '970419',
    PGBANK: '970430',
    SAIGONBANK: '970400',
    KLB: '970452', KIENLONGBANK: '970452',
    COOPBANK: '970446',
    CBBANK: '970444',
    GPBANK: '970408',
    OCEANBANK: '970414',
  };

  let selectedSupportAmount = 30000; // 0 = custom ("Tuỳ tâm")
  let isCustomSupportMode = false;
  let customSupportAmount = 0;
  let lastCustomAmountDigits = '';
  let preCapSupportDigits = '';
  let justRestoredPreCapDigits = '';
  let justRestoredPreCapUntil = 0;
  let lastCompDataLen = 0;
  let lastCompDataDigits = '';
  let imeHandledUntil = 0;
  let imeHandledDigitsAfterCaret = 0;
  const amountDebugEvents = [];
  window.__kanoAmountDebug = amountDebugEvents;
  function logSupportAmountDebug(phase, extra) {
    amountDebugEvents.push({ t: Date.now() % 100000, phase, amt: customSupportAmount, pre: preCapSupportDigits, ...extra });
    if (amountDebugEvents.length > 30) amountDebugEvents.shift();
  }
  let pendingDeleteFromCap = false;
  let customAmountQrTimer = null;

  function getEffectiveSupportAmount() {
    return isCustomSupportMode ? customSupportAmount : selectedSupportAmount;
  }

  function formatVndDigits(digitsStr) {
    const clean = String(digitsStr || '').replace(/^0+/, '');
    if (!clean) return '';
    return clean.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function resolveVietQrBankBin(bankName) {
    const raw = String(bankName || '').trim().toUpperCase();
    if (!raw) return '';
    if (/^\d{6}$/.test(raw)) return raw;
    if (VIETQR_BANK_BIN_MAP[raw]) return VIETQR_BANK_BIN_MAP[raw];
    const compact = raw.replace(/[^A-Z0-9]/g, '');
    if (VIETQR_BANK_BIN_MAP[compact]) return VIETQR_BANK_BIN_MAP[compact];
    for (const [key, bin] of Object.entries(VIETQR_BANK_BIN_MAP)) {
      if (compact.includes(key.replace(/[^A-Z0-9]/g, ''))) return bin;
    }
    return '';
  }

  function formatEmvTlv(id, value) {
    const val = String(value ?? '');
    return `${id}${String(val.length).padStart(2, '0')}${val}`;
  }

  function computeCrc16CcittFalse(str) {
    let crc = 0xffff;
    for (let i = 0; i < str.length; i++) {
      crc ^= (str.charCodeAt(i) & 0xff) << 8;
      for (let b = 0; b < 8; b++) {
        crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  function buildVietQrPayload(settings, amount, memo = 'Ung ho Kano Sinh Vien') {
    const bin = resolveVietQrBankBin(settings?.bank);
    const acc = String(settings?.account || '').replace(/[^0-9A-Za-z]/g, '');
    if (!bin || !acc) return '';

    const beneficiary = formatEmvTlv('00', bin) + formatEmvTlv('01', acc);
    const merchantInfo =
      formatEmvTlv('00', 'A000000727') +
      formatEmvTlv('01', beneficiary) +
      formatEmvTlv('02', 'QRIBFTTA');

    const hasAmount = Number.isSafeInteger(amount) && amount > 0;
    const cleanMemo = String(memo || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^0-9A-Za-z ._-]/g, '')
      .trim()
      .slice(0, 50);

    let payload = '';
    payload += formatEmvTlv('00', '01'); // Payload Format Indicator
    payload += formatEmvTlv('01', hasAmount ? '12' : '11'); // 12 = Dynamic, 11 = Static
    payload += formatEmvTlv('38', merchantInfo); // NAPAS 247
    payload += formatEmvTlv('53', '704'); // VND
    if (hasAmount) payload += formatEmvTlv('54', String(amount));
    payload += formatEmvTlv('58', 'VN');
    if (cleanMemo) payload += formatEmvTlv('62', formatEmvTlv('08', cleanMemo));
    payload += '6304';
    return payload + computeCrc16CcittFalse(payload);
  }

  let cachedSupportQrPng = '';
  let cachedSupportQrKey = '';

  function escapeSvgText(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function preRenderSvgToPng(svgDataUri, cacheKey) {
    cachedSupportQrKey = cacheKey;
    cachedSupportQrPng = '';
    const img = new Image();
    img.onload = () => {
      if (cachedSupportQrKey !== cacheKey) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 1080;
        canvas.height = 1280;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        cachedSupportQrPng = canvas.toDataURL('image/png');
      } catch (_) {}
    };
    img.src = svgDataUri;
  }

  function renderLocalVietQrDataUrl(settings, amount, customMemo = 'Ung ho Kano Sinh Vien') {
    if (typeof window.qrcode !== 'function') return '';
    const memo = String(customMemo || 'Ung ho Kano Sinh Vien').trim().slice(0, 50) || 'Ung ho Kano Sinh Vien';
    const payload = buildVietQrPayload(settings, amount, memo);
    if (!payload) return '';

    try {
      const qr = window.qrcode(0, 'H');
      qr.addData(payload, 'Byte');
      qr.make();

      const count = qr.getModuleCount();
      const assets = window.KANO_VIETQR_ASSETS || null;

      // Build single crisp SVG path for all dark QR modules (357x357 inside 374x374 navy frame)
      const qrScale = 357 / count;
      let pathParts = [];
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            pathParts.push(`M${c} ${r}h1v1h-1z`);
          }
        }
      }

      const bankRaw = String(settings.bank || '').trim().toUpperCase();
      const isMb = bankRaw === 'MB' || bankRaw === 'MBBANK' || bankRaw === 'MB BANK';
      const bankMark =
        isMb && assets?.mbBank
          ? assets.mbBank
          : `<text x="292" y="515" font-family="Arial, sans-serif" font-size="26" font-weight="bold" fill="#05296c">${escapeSvgText(bankRaw.slice(0, 14))}</text>`;

      const topMark =
        assets?.topVietQr ||
        `<text x="270" y="52" text-anchor="middle" font-family="Arial, sans-serif" font-size="36" font-weight="bold" fill="#05296c">VIETQR</text>`;
      const napasMark =
        assets?.napas247 ||
        `<text x="250" y="515" text-anchor="end" font-family="Arial, sans-serif" font-size="24" font-weight="bold" font-style="italic" fill="#05296c">napas 247</text>`;
      const centerMark = assets?.centerV
        ? `<g transform="translate(92 94) scale(5.852459)"><rect x="25.62" y="25.62" width="9.76" height="9.76" fill="#ffffff"/>${assets.centerV}</g>`
        : '';

      const recipientText = escapeSvgText(String(settings.recipient || '').trim().toUpperCase());
      const accountText = escapeSvgText(String(settings.account || '').trim());
      const amountLine =
        Number.isSafeInteger(amount) && amount > 0
          ? `<text x="270" y="610" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" fill="#262626">Số tiền: ${escapeSvgText(amount.toLocaleString('vi-VN'))} VND</text>`
          : '';

      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="640" viewBox="0 0 540 640" role="img"><rect width="540" height="640" fill="#ffffff"/>${topMark}<rect x="82.25" y="85.25" width="374" height="374" fill="none" stroke="#05296c" stroke-width="2.5"/>${napasMark}<rect x="269.2" y="483" width="1.8" height="51" fill="#002167"/>${bankMark}<g transform="translate(92 94) scale(${qrScale.toFixed(6)})"><path fill="#000000" d="${pathParts.join('')}"/></g>${centerMark}<text x="270" y="562" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" fill="#4a4a4a" font-weight="bold">${recipientText}</text><text x="270" y="586" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" fill="#4a4a4a">${accountText}</text>${amountLine}</svg>`;

      const svgDataUri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      preRenderSvgToPng(svgDataUri, `${payload}__${amount}`);
      return svgDataUri;
    } catch (error) {
      return '';
    }
  }

  function getSupportAmountPresets() {
    return [
      { amount: 15000, label: '☕ Cà phê', popular: false },
      { amount: 30000, label: '🧋 Trà sữa', popular: true },
      { amount: 50000, label: '🍜 Bữa tối', popular: false },
      { amount: 0, label: '✨ Tuỳ tâm', popular: false },
    ];
  }

  let supportDonationOrderCode = '';
  let supportDonationOrderRef = null;
  let supportDonationOrderListener = null;
  let supportDonationFastPollTimer = null;
  let supportDonationConfirmed = false;
  let supportDonationLastPaidAt = 0;

  function generateDonationOrderCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let token = '';
    for (let i = 0; i < 6; i++) token += chars[Math.floor(Math.random() * chars.length)];
    return `KANODON${token}`;
  }

  function formatSupportDonationMemo(orderCode) {
    const token = String(orderCode || '').replace(/^KANODON/i, '').trim();
    return token ? `Ung ho Kano Sinh Vien ${token}` : 'Ung ho Kano Sinh Vien';
  }

  function detachSupportDonationListener() {
    if (supportDonationFastPollTimer) {
      clearInterval(supportDonationFastPollTimer);
      supportDonationFastPollTimer = null;
    }
    if (supportDonationOrderRef && supportDonationOrderListener) {
      try { supportDonationOrderRef.off('value', supportDonationOrderListener); } catch (_) {}
    }
    supportDonationOrderRef = null;
    supportDonationOrderListener = null;
  }

  const SUPPORT_PENDING_QR_KEY = 'kano_sv_support_pending_qr_v1';
  const SUPPORT_QR_TTL_MS = 48 * 60 * 60 * 1000; // 48 giờ

  function loadSavedSupportQrOrder(uid) {
    try {
      const raw = localStorage.getItem(SUPPORT_PENDING_QR_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      const key = String(uid || 'guest');
      // Support both new UID-keyed map and legacy single-object format
      const map = parsed.orderCode ? { [String(parsed.uid || 'guest')]: parsed } : parsed;
      const item = map[key];
      if (!item || !item.orderCode) return null;
      const exp = Number(item.expiresAt) || (Number(item.createdAt) ? Number(item.createdAt) + SUPPORT_QR_TTL_MS : 0);
      if (!exp || Date.now() >= exp) {
        delete map[key];
        localStorage.setItem(SUPPORT_PENDING_QR_KEY, JSON.stringify(map));
        return null;
      }
      return item;
    } catch (_) {
      return null;
    }
  }

  function saveSupportQrOrder(orderCode, uid, createdAt, expiresAt) {
    try {
      const raw = localStorage.getItem(SUPPORT_PENDING_QR_KEY);
      let map = {};
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          map = parsed.orderCode ? { [String(parsed.uid || 'guest')]: parsed } : parsed;
        }
      }
      const key = String(uid || 'guest');
      map[key] = { orderCode, uid: uid || '', createdAt, expiresAt };
      localStorage.setItem(SUPPORT_PENDING_QR_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function attachSupportDonationRealtime(db, orderCode, effectiveAmount, createdAt = Date.now(), expiresAt = Date.now() + SUPPORT_QR_TTL_MS) {
    if (!db || !orderCode || supportDonationOrderRef) return;
    const ref = db.ref(`donation_orders/${orderCode}`);
    ref
      .once('value')
      .then((snap) => {
        const existing = snap && typeof snap.val === 'function' ? snap.val() : null;
        if (existing && existing.orderCode) return;
        return ref.set({
          orderCode,
          uid: currentCloudUser?.uid || '',
          amount: Number(effectiveAmount) || 0,
          status: 'pending',
          createdAt,
          expiresAt,
        });
      })
      .catch(() => {});

    const listener = (snap) => {
      if (supportDonationOrderRef !== ref || supportDonationOrderCode !== orderCode) return;
      const val = snap && typeof snap.val === 'function' ? snap.val() : null;
      if (!val || val.status !== 'paid') return;
      const paidAt = Number(val.paidAt) || 1;
      if (paidAt <= supportDonationLastPaidAt) return;
      supportDonationLastPaidAt = paidAt;
      supportDonationConfirmed = true;
      const paidAmt = Number(val.paidAmount) || Number(effectiveAmount) || 0;
      const count = Number(val.paymentCount) || 1;
      showSupportDonationVerifiedUi(paidAmt, count);
    };
    supportDonationOrderRef = ref;
    supportDonationOrderListener = listener;
    ref.on('value', listener, () => {});
    if (supportDonationFastPollTimer) clearInterval(supportDonationFastPollTimer);
    supportDonationFastPollTimer = setInterval(() => {
      const dlg = document.getElementById('supportDialog');
      if (!supportDonationOrderRef || !dlg || !dlg.open) {
        clearInterval(supportDonationFastPollTimer);
        supportDonationFastPollTimer = null;
        return;
      }
      refreshSupportDonationOrderNow();
    }, 2500);
  }

  function refreshSupportDonationOrderNow() {
    if (supportDonationOrderRef) {
      supportDonationOrderRef.once('value').then((snap) => {
        if (typeof supportDonationOrderListener === 'function') supportDonationOrderListener(snap);
      }).catch(() => {});
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshSupportDonationOrderNow();
    });
    window.addEventListener('focus', refreshSupportDonationOrderNow);
  }

  function ensureSupportDonationOrder(effectiveAmount) {
    const uid = currentCloudUser?.uid || '';
    const now = Date.now();
    let createdAt = now;
    let expiresAt = now + SUPPORT_QR_TTL_MS;
    if (!supportDonationOrderCode) {
      detachSupportDonationListener();
      const saved = loadSavedSupportQrOrder(uid);
      if (saved) {
        supportDonationOrderCode = saved.orderCode;
        createdAt = Number(saved.createdAt) || now;
        expiresAt = Number(saved.expiresAt) || now + SUPPORT_QR_TTL_MS;
      } else {
        supportDonationOrderCode = generateDonationOrderCode();
        saveSupportQrOrder(supportDonationOrderCode, uid, createdAt, expiresAt);
      }
      supportDonationConfirmed = false;
      supportDonationLastPaidAt = 0;
    } else {
      const saved = loadSavedSupportQrOrder(uid);
      if (saved && saved.orderCode === supportDonationOrderCode) {
        createdAt = Number(saved.createdAt) || now;
        expiresAt = Number(saved.expiresAt) || now + SUPPORT_QR_TTL_MS;
      }
    }
    const orderCode = supportDonationOrderCode;
    const transferMemo = formatSupportDonationMemo(orderCode);
    const memoEl = document.getElementById('supportDialogMemo');
    if (memoEl) memoEl.value = transferMemo;

    if (fbDb && !supportDonationOrderRef) {
      attachSupportDonationRealtime(fbDb, orderCode, effectiveAmount, createdAt, expiresAt);
    } else if (!fbDb && !supportDonationOrderRef) {
      ensureFirebaseInitialized()
        .then((res) => {
          if (res && res.db && supportDonationOrderCode === orderCode && !supportDonationConfirmed) {
            attachSupportDonationRealtime(res.db, orderCode, effectiveAmount, createdAt, expiresAt);
          }
        })
        .catch(() => {});
    }
    return transferMemo;
  }

  function showSupportDonationVerifiedUi(paidAmount, paymentCount = 1) {
    const autoStatus = document.getElementById('supportDialogAutoStatus');
    const msg = document.getElementById('supportDialogThanksMsg');
    launchSupportThanksHearts(msg || autoStatus);
    if (typeof triggerHaptic === 'function') triggerHaptic(16);
    if (autoStatus) {
      autoStatus.hidden = true;
      autoStatus.classList.add('hidden');
    }
    if (msg) {
      const amountPart = paidAmount > 0 ? ` (${paidAmount.toLocaleString('vi-VN')} ₫)` : '';
      msg.innerHTML = `<strong>Cảm ơn tấm lòng của bạn rất nhiều${amountPart}! 💖</strong><br>Sự đồng hành của bạn là động lực lớn để mình tiếp tục duy trì và cải tiến Kano Sinh Viên mỗi ngày!`;
      msg.hidden = false;
      msg.classList.remove('hidden');
    }
    if (typeof showToast === 'function') {
      showToast(`💖 Cảm ơn bạn đã ủng hộ${paidAmount > 0 ? ` ${paidAmount.toLocaleString('vi-VN')}đ` : ''} cho Kano Sinh Viên!`);
    }
  }

  function updateSupportQrDisplay(settings, bankAvailable) {
    const qr = document.getElementById('supportDialogQr');
    const scan = document.getElementById('supportDialogScan');
    if (!qr || !scan) return;

    const effectiveAmount = getEffectiveSupportAmount();
    const orderCode = bankAvailable ? ensureSupportDonationOrder(effectiveAmount) : '';
    const targetSrc = bankAvailable ? renderLocalVietQrDataUrl(settings, effectiveAmount, orderCode) : '';

    scan.hidden = !targetSrc;
    if (!targetSrc) {
      qr.removeAttribute('src');
      return;
    }
    qr.src = targetSrc;
  }

  function bindSupportCustomAmountListeners() {
    const input = document.getElementById('supportCustomAmountInput');
    if (!input || input.dataset.amountBound === '1') return;
    input.dataset.amountBound = '1';
    input.addEventListener('beforeinput', onSupportCustomAmountBeforeInput);
    input.addEventListener('keydown', onSupportCustomAmountKeyDown);
    input.addEventListener('input', (evt) => onSupportCustomAmountInput(input, evt));
    input.addEventListener('compositionend', () => syncCanonicalSupportAmountInput(input, imeHandledDigitsAfterCaret));
    input.addEventListener('blur', flushSupportCustomQrNow);
  }

  function syncSupportCustomAmountVisibility(shouldFocus = false) {
    bindSupportCustomAmountListeners();
    const wrap = document.getElementById('supportCustomAmountWrap');
    const input = document.getElementById('supportCustomAmountInput');
    if (!wrap) return;
    wrap.hidden = !isCustomSupportMode;
    lastCustomAmountDigits = customSupportAmount > 0 ? String(customSupportAmount) : '';
    if (input && document.activeElement !== input) {
      input.value = customSupportAmount > 0 ? formatVndDigits(lastCustomAmountDigits) : '';
    }
    if (isCustomSupportMode && input && shouldFocus) {
      setTimeout(() => {
        input.focus();
        const len = input.value.length;
        try { input.setSelectionRange(len, len); } catch (_) {}
      }, 20);
    }
  }

  function flushSupportCustomQrNow() {
    if (customAmountQrTimer) {
      clearTimeout(customAmountQrTimer);
      customAmountQrTimer = null;
      const settings = supportSettings;
      const bankAvailable = Boolean(settings?.enabled && settings.bank && settings.recipient && settings.account);
      updateSupportQrDisplay(settings, bankAvailable);
    }
  }

  function syncCanonicalSupportAmountInput(inputEl, digitsAfterCaret = 0) {
    if (!inputEl) return;
    const formatted = customSupportAmount > 0 ? formatVndDigits(String(customSupportAmount)) : '';
    if (inputEl.value !== formatted) {
      inputEl.value = formatted;
    }
    let nextCaret = formatted.length;
    let seenRight = 0;
    while (nextCaret > 0 && seenRight < digitsAfterCaret) {
      nextCaret--;
      if (/[0-9]/.test(formatted[nextCaret])) seenRight++;
    }
    try {
      inputEl.setSelectionRange(nextCaret, nextCaret);
    } catch (_) {}
  }

  function applyFormattedSupportAmount(inputEl, rawNextVal, digitsAfterCaret, isFullReplace = false) {
    const digits = String(rawNextVal || '').replace(/[^0-9]/g, '').replace(/^0+/, '');
    let parsed = 0;
    if (digits.length > 10) {
      parsed = 1_000_000_001; // Force 1B cap cleanly without MAX_SAFE_INTEGER overflow
    } else if (digits) {
      parsed = parseInt(digits, 10) || 0;
    }
    if (parsed > 1_000_000_000) {
      if (isFullReplace || !preCapSupportDigits) {
        if (!isFullReplace && lastCustomAmountDigits && lastCustomAmountDigits.length <= 9) {
          preCapSupportDigits = lastCustomAmountDigits;
        } else {
          preCapSupportDigits = digits.slice(0, 9);
        }
      }
      parsed = 1_000_000_000;
    } else if (parsed < 1_000_000_000) {
      preCapSupportDigits = '';
    }
    customSupportAmount = parsed;
    lastCustomAmountDigits = parsed > 0 ? String(parsed) : '';

    const formatted = parsed > 0 ? formatVndDigits(lastCustomAmountDigits) : '';
    if (inputEl.value !== formatted) {
      inputEl.value = formatted;
    }

    let nextCaret = formatted.length;
    let seenRight = 0;
    while (nextCaret > 0 && seenRight < digitsAfterCaret) {
      nextCaret--;
      if (/[0-9]/.test(formatted[nextCaret])) seenRight++;
    }
    try {
      inputEl.setSelectionRange(nextCaret, nextCaret);
    } catch (_) {}

    if (customAmountQrTimer) clearTimeout(customAmountQrTimer);
    customAmountQrTimer = setTimeout(() => {
      customAmountQrTimer = null;
      const settings = supportSettings;
      const bankAvailable = Boolean(settings?.enabled && settings.bank && settings.recipient && settings.account);
      updateSupportQrDisplay(settings, bankAvailable);
    }, 150);
  }

  function restorePreCapAmount(inputEl) {
    pendingDeleteFromCap = false;
    if (!preCapSupportDigits) return false;
    const restored = preCapSupportDigits;
    preCapSupportDigits = '';
    justRestoredPreCapDigits = restored;
    justRestoredPreCapUntil = Date.now() + 120;
    lastCompDataLen = restored.length;
    lastCompDataDigits = restored;
    logSupportAmountDebug('restore', { restored });
    applyFormattedSupportAmount(inputEl, restored, 0);
    return true;
  }

  // Intercept standard text insertion/deletion BEFORE browser mutates DOM (prevents IME 1234+5 -> 112345 duplication)
  function onSupportCustomAmountBeforeInput(e) {
    const input = e?.currentTarget || e?.target;
    if (!input) return;
    const type = e.inputType || '';
    const isDeleteType = type === 'deleteContentBackward' || type === 'deleteContentForward';
    logSupportAmountDebug('beforeinput', { type, cancelable: e.cancelable, data: e.data, val: input.value });

    // Ignore trailing IME events (fake deleteContentBackward / insertCompositionText) already handled in keydown
    // Never block explicit paste or cut shortcuts (Ctrl+V / Ctrl+X) right after pressing Ctrl!
    if (Date.now() < imeHandledUntil && type !== 'insertFromPaste' && type !== 'deleteByCut') {
      if (e.cancelable) e.preventDefault();
      return;
    }

    // Prevent double-delete if keydown just restored the 9 pre-cap digits (UniKey / Windows Touch Keyboard / IME)
    if (isDeleteType && justRestoredPreCapDigits && Date.now() < justRestoredPreCapUntil) {
      if (e.cancelable) e.preventDefault();
      return;
    }

    // Flag deletion from 1B cap even when Android Chrome fires non-cancelable beforeinput
    if (isDeleteType && customSupportAmount === 1_000_000_000 && preCapSupportDigits) {
      pendingDeleteFromCap = true;
    }

    if (!e.cancelable) return;
    const start = typeof input.selectionStart === 'number' ? input.selectionStart : input.value.length;
    const end = typeof input.selectionEnd === 'number' ? input.selectionEnd : start;
    const val = input.value;

    if (type === 'insertText' || type === 'insertFromPaste') {
      pendingDeleteFromCap = false;
      const inserted = String(e.data ?? e.dataTransfer?.getData('text') ?? '');
      const cleanInserted = inserted.replace(/[^0-9]/g, '');
      e.preventDefault();
      if (!cleanInserted && start === end) return;
      const isFullReplace = start === 0 && end === val.length && val.length > 0;
      const nextRaw = val.slice(0, start) + cleanInserted + val.slice(end);
      const digitsAfter = val.slice(end).replace(/[^0-9]/g, '').length;
      applyFormattedSupportAmount(input, nextRaw, digitsAfter, isFullReplace);
    } else if (type === 'deleteContentBackward') {
      e.preventDefault();
      if (start === end && customSupportAmount === 1_000_000_000 && preCapSupportDigits) {
        restorePreCapAmount(input);
        return;
      }
      let delStart = start;
      if (start === end) {
        if (start === 0) return;
        delStart = val[start - 1] === '.' && start > 1 ? start - 2 : start - 1;
      }
      const nextRaw = val.slice(0, delStart) + val.slice(end);
      const digitsAfter = val.slice(end).replace(/[^0-9]/g, '').length;
      applyFormattedSupportAmount(input, nextRaw, digitsAfter);
    } else if (type === 'deleteContentForward') {
      e.preventDefault();
      if (start === end && customSupportAmount === 1_000_000_000 && preCapSupportDigits) {
        restorePreCapAmount(input);
        return;
      }
      let delEnd = end;
      if (start === end) {
        if (end >= val.length) return;
        delEnd = val[end] === '.' && end + 1 < val.length ? end + 2 : end + 1;
      }
      const nextRaw = val.slice(0, start) + val.slice(delEnd);
      const digitsAfter = val.slice(delEnd).replace(/[^0-9]/g, '').length;
      applyFormattedSupportAmount(input, nextRaw, digitsAfter);
    }
  }

  // Handle Windows Vietnamese Telex / IME (key === 'Process', keyCode === 229) via physical e.code,
  // plus smooth Backspace fallback across browsers
  function onSupportCustomAmountKeyDown(e) {
    const input = e?.currentTarget || e?.target;
    if (!input) return;
    const isBs = e.key === 'Backspace' || e.code === 'Backspace' || e.keyCode === 8;
    const isDel = e.key === 'Delete' || e.code === 'Delete' || e.keyCode === 46;
    const isProcessIme = e.key === 'Process' || e.keyCode === 229;
    logSupportAmountDebug('keydown', { key: e.key, code: e.code, keyCode: e.keyCode, repeat: e.repeat, val: input.value });

    // On Windows Vietnamese Telex IME, every key arrives as key='Process', keyCode=229 with exact e.code,
    // followed by fake deleteContentBackward + insertCompositionText. Own the state directly from e.code!
    if (isProcessIme && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const code = String(e.code || '');
      const topDigit = !e.shiftKey ? code.match(/^Digit([0-9])$/) : null;
      const padDigit =
        !topDigit && (!e.getModifierState || e.getModifierState('NumLock') !== false)
          ? code.match(/^Numpad([0-9])$/)
          : null;
      const digitMatch = topDigit || padDigit;
      const canonical = customSupportAmount > 0 ? formatVndDigits(String(customSupportAmount)) : '';
      const useDomSel = input.value === canonical && typeof input.selectionStart === 'number';
      const start = useDomSel ? input.selectionStart : canonical.length;
      const end = useDomSel && typeof input.selectionEnd === 'number' ? input.selectionEnd : start;

      if (digitMatch) {
        e.preventDefault();
        const nextRaw = canonical.slice(0, start) + digitMatch[1] + canonical.slice(end);
        const digitsAfter = canonical.slice(end).replace(/[^0-9]/g, '').length;
        imeHandledUntil = Date.now() + 120;
        imeHandledDigitsAfterCaret = digitsAfter;
        applyFormattedSupportAmount(input, nextRaw, digitsAfter);
        return;
      }

      if (isBs || isDel) {
        e.preventDefault();
        imeHandledUntil = Date.now() + 120;
        const isAllSelected = start === 0 && end === canonical.length && canonical.length > 0;
        if (!isAllSelected && customSupportAmount === 1_000_000_000 && preCapSupportDigits) {
          imeHandledDigitsAfterCaret = 0;
          restorePreCapAmount(input);
          return;
        }
        if (isBs) {
          let delStart = start;
          if (start === end) {
            if (start === 0) return;
            delStart = canonical[start - 1] === '.' && start > 1 ? start - 2 : start - 1;
          }
          const nextRaw = canonical.slice(0, delStart) + canonical.slice(end);
          const digitsAfter = canonical.slice(end).replace(/[^0-9]/g, '').length;
          imeHandledDigitsAfterCaret = digitsAfter;
          applyFormattedSupportAmount(input, nextRaw, digitsAfter);
          return;
        }
        let delEnd = end;
        if (start === end) {
          if (end >= canonical.length) return;
          delEnd = canonical[end] === '.' && end + 1 < canonical.length ? end + 2 : end + 1;
        }
        const nextRaw = canonical.slice(0, start) + canonical.slice(delEnd);
        const digitsAfter = canonical.slice(delEnd).replace(/[^0-9]/g, '').length;
        imeHandledDigitsAfterCaret = digitsAfter;
        applyFormattedSupportAmount(input, nextRaw, digitsAfter);
        return;
      }

      // Any other Process/229 key with a known physical code (letters KeyA-Z, punctuation, Space, Shift/Ctrl/Alt/Enter/Tab/Escape)
      // must NOT let IME fire fake deleteContentBackward + insertCompositionText("345hgasdfqwe")
      if (code && !/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Home|End)$/.test(code)) {
        e.preventDefault();
        imeHandledUntil = Date.now() + 120;
        imeHandledDigitsAfterCaret = canonical.slice(end).replace(/[^0-9]/g, '').length;
        syncCanonicalSupportAmountInput(input, imeHandledDigitsAfterCaret);
        return;
      }
    } else if (isProcessIme) {
      // Modifier-combo Process/229 (e.g. ControlLeft while composing)
      imeHandledUntil = Date.now() + 120;
      return;
    }

    if (!isBs && !isDel) return;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const isAllSelected = typeof start === 'number' && start === 0 && end === input.value.length;
    if (!isAllSelected && customSupportAmount === 1_000_000_000 && preCapSupportDigits) {
      e.preventDefault();
      restorePreCapAmount(input);
      return;
    }
    if (isBs && typeof start === 'number' && start === end && start > 1 && input.value[start - 1] === '.') {
      e.preventDefault();
      const nextVal = input.value.slice(0, start - 2) + input.value.slice(start);
      const digitsAfter = input.value.slice(start).replace(/[^0-9]/g, '').length;
      applyFormattedSupportAmount(input, nextVal, digitsAfter);
    }
  }

  // Recover from Android Gboard / IME composition prefix duplication (e.g. "1.234"+5 -> "112345", Backspace -> "1123")
  function recoverImeDuplicatedDigits(rawDigits, prevDigits, evt) {
    if (!evt || !prevDigits) return rawDigits;
    const isComp = evt.inputType === 'insertCompositionText' || evt.isComposing;
    if (!isComp) return rawDigits;
    const dataDigits = typeof evt.data === 'string' ? evt.data.replace(/[^0-9]/g, '') : '';
    if (!dataDigits || rawDigits.length <= dataDigits.length) return rawDigits;
    if (rawDigits.endsWith(dataDigits)) {
      const extraPrefix = rawDigits.slice(0, rawDigits.length - dataDigits.length);
      if (prevDigits.startsWith(extraPrefix) && (dataDigits.startsWith(prevDigits) || prevDigits.startsWith(dataDigits))) {
        return dataDigits;
      }
    }
    return rawDigits;
  }

  // Fallback for IME composition or non-cancelable input events: always show thousand dots live
  function onSupportCustomAmountInput(inputEl, evt) {
    if (!inputEl) return;
    const rawVal = String(inputEl.value || '');
    const caretPos = typeof inputEl.selectionStart === 'number' ? inputEl.selectionStart : rawVal.length;
    const digitsAfterCaret = rawVal.slice(caretPos).replace(/[^0-9]/g, '').length;
    const rawDigits = rawVal.replace(/[^0-9]/g, '');
    const dataDigits = typeof evt?.data === 'string' ? evt.data.replace(/[^0-9]/g, '') : '';
    const isComp = evt?.inputType === 'insertCompositionText' || evt?.isComposing;
    logSupportAmountDebug('input', { type: evt?.inputType, isComp, data: evt?.data, val: rawVal });

    // Re-sync DOM immediately if Windows IME mutated input.value with stale composition text after keydown handled it
    if (Date.now() < imeHandledUntil && evt?.inputType !== 'insertFromPaste' && evt?.inputType !== 'deleteByCut') {
      syncCanonicalSupportAmountInput(inputEl, imeHandledDigitsAfterCaret);
      return;
    }

    // Block stale IME/UniKey orphan input arriving right after restore (including buffered 10+ digit IME strings)
    if (
      justRestoredPreCapDigits &&
      Date.now() < justRestoredPreCapUntil &&
      (rawDigits === '100000000' ||
        rawDigits === '1000000000' ||
        rawDigits.length >= 10 ||
        rawDigits === justRestoredPreCapDigits.slice(0, -1))
    ) {
      applyFormattedSupportAmount(inputEl, justRestoredPreCapDigits, 0);
      return;
    }

    // Ctrl+X (deleteByCut) or clearing the entire field should actually clear to empty, never restore pre-cap digits
    if (evt?.inputType === 'deleteByCut' || (rawDigits === '' && !isComp)) {
      pendingDeleteFromCap = false;
      preCapSupportDigits = '';
      applyFormattedSupportAmount(inputEl, '', 0);
      return;
    }

    // Detect Backspace/Delete while capped at 1 billion across Desktop, UniKey, Windows Touch Keyboard & Android Gboard
    // - Case 1: Normal shrink within <=10 digits
    // - Case 2: IME buffer held 11..15+ digits and shrunk by prefix match (e.g. "543216789123456" -> "54321678912345")
    const isImePrefixShrink =
      isComp &&
      lastCompDataDigits.length >= 10 &&
      dataDigits.length > 0 &&
      dataDigits.length < lastCompDataDigits.length &&
      lastCompDataDigits.startsWith(dataDigits);
    const isGboardShrink =
      isComp &&
      ((rawDigits.length <= 10 && lastCompDataLen > 0 && dataDigits.length < lastCompDataLen) || isImePrefixShrink);
    const isGboardBackToPreCap =
      isComp &&
      rawDigits.length <= 10 &&
      Boolean(preCapSupportDigits) &&
      Boolean(dataDigits) &&
      (dataDigits === preCapSupportDigits ||
        (preCapSupportDigits.startsWith(dataDigits) && dataDigits.length <= preCapSupportDigits.length));
    const isDeleting =
      pendingDeleteFromCap ||
      evt?.inputType === 'deleteContentBackward' ||
      evt?.inputType === 'deleteContentForward' ||
      isGboardShrink ||
      isGboardBackToPreCap ||
      (customSupportAmount === 1_000_000_000 && rawDigits.length < 10);
    pendingDeleteFromCap = false;

    if (isComp) {
      lastCompDataLen = dataDigits.length;
      lastCompDataDigits = dataDigits;
    } else {
      lastCompDataLen = rawDigits.length;
      lastCompDataDigits = rawDigits;
    }

    if (isDeleting && customSupportAmount === 1_000_000_000 && preCapSupportDigits) {
      restorePreCapAmount(inputEl);
      return;
    }

    const safeDigits = recoverImeDuplicatedDigits(rawDigits, lastCustomAmountDigits, evt);
    applyFormattedSupportAmount(inputEl, safeDigits, digitsAfterCaret);
  }

  function selectSupportAmount(amount) {
    if (customAmountQrTimer) {
      clearTimeout(customAmountQrTimer);
      customAmountQrTimer = null;
    }
    const isCustom = !(Number.isSafeInteger(amount) && amount > 0);
    isCustomSupportMode = isCustom;
    selectedSupportAmount = isCustom ? 0 : amount;
    const settings = supportSettings;
    const bankAvailable = Boolean(settings?.enabled && settings.bank && settings.recipient && settings.account);
    const list = document.getElementById('supportDialogAmountList');
    if (list) {
      list.querySelectorAll('button[data-amount]').forEach((btn) => {
        const isSelected = Number(btn.dataset.amount) === selectedSupportAmount;
        btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        btn.classList.toggle('is-selected', isSelected);
      });
    }
    syncSupportCustomAmountVisibility(isCustom);
    updateSupportQrDisplay(settings, bankAvailable);
  }

  function flashSupportButtonCopied(btn, copiedHtml) {
    if (!btn) return;
    if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
    if (btn._copiedTimer) clearTimeout(btn._copiedTimer);
    btn.classList.add('is-copied');
    btn.innerHTML = copiedHtml;
    btn._copiedTimer = setTimeout(() => {
      btn.classList.remove('is-copied');
      if (btn.dataset.origHtml) btn.innerHTML = btn.dataset.origHtml;
      btn._copiedTimer = null;
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }, 2000);
  }

  function downloadSupportQr(btnEl) {
    flushSupportCustomQrNow();
    const qr = document.getElementById('supportDialogQr');
    const btn = btnEl || document.getElementById('supportDialogSaveQrBtn');
    const src = qr?.currentSrc || qr?.src || '';
    if (!src) return;
    const effectiveAmount = getEffectiveSupportAmount();
    const suffix = effectiveAmount > 0 ? `-${effectiveAmount}d` : '';
    const filename = `QR-Ung-ho-Kano-Sinh-Vien${suffix}.png`;

    const triggerDownload = (href) => {
      const a = document.createElement('a');
      a.href = href;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      flashSupportButtonCopied(btn, '<span>✓ Đã lưu QR</span>');
    };

    if (cachedSupportQrPng) {
      triggerDownload(cachedSupportQrPng);
      return;
    }

    if (src.startsWith('data:image/svg+xml')) {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 1080;
          canvas.height = 1280;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          cachedSupportQrPng = canvas.toDataURL('image/png');
          triggerDownload(cachedSupportQrPng);
        } catch (_) {
          triggerDownload(src);
        }
      };
      img.src = src;
      return;
    }

    triggerDownload(src);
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

    const amounts = get('supportDialogAmounts');
    const showAmounts = Boolean(url || bankAvailable);
    amounts.hidden = !showAmounts;
    const presets = showAmounts ? getSupportAmountPresets(settings) : [];
    if (presets.length && !presets.some((p) => p.amount === selectedSupportAmount)) {
      const pop = presets.find((p) => p.popular) || presets[0];
      selectedSupportAmount = pop ? pop.amount : 0;
      isCustomSupportMode = selectedSupportAmount === 0;
    }
    syncSupportCustomAmountVisibility(false);

    const amountButtons = presets.map((preset) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.amount = String(preset.amount);
      const isSelected = preset.amount === selectedSupportAmount;
      btn.className = `support-amount-btn${isSelected ? ' is-selected' : ''}`;
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      btn.onclick = () => selectSupportAmount(preset.amount);
      const priceText = preset.amount > 0 ? `${preset.amount.toLocaleString('vi-VN')} ₫` : 'Tuỳ chọn';
      btn.innerHTML = `<span class="support-amount-label">${preset.label}${preset.popular ? ' <em>Gợi ý</em>' : ''}</span><strong>${priceText}</strong>`;
      return btn;
    });
    get('supportDialogAmountList').replaceChildren(...amountButtons);

    updateSupportQrDisplay(settings, bankAvailable);

    const thanksWrap = get('supportDialogThanksWrap');
    const autoStatus = get('supportDialogAutoStatus');
    const thanksMsg = get('supportDialogThanksMsg');
    if (thanksWrap) thanksWrap.hidden = !bankAvailable;
    if (autoStatus) {
      autoStatus.hidden = supportDonationConfirmed;
      autoStatus.classList.toggle('hidden', supportDonationConfirmed);
    }
    if (thanksMsg && !supportDonationConfirmed) {
      thanksMsg.hidden = true;
      thanksMsg.classList.add('hidden');
      thanksMsg.textContent = '';
    }

    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function launchSupportThanksHearts(originEl) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const dialog = document.getElementById('supportDialog');
    const host = dialog && dialog.open ? dialog : document.body;
    const rect = originEl ? originEl.getBoundingClientRect() : null;
    const hostRect = host === document.body ? { left: 0, top: 0 } : host.getBoundingClientRect();
    const baseX = rect ? rect.left + rect.width / 2 - hostRect.left : host.clientWidth / 2;
    const baseY = rect ? rect.top - hostRect.top : host.clientHeight * 0.65;
    const glyphs = ['💖', '✨', '🎉', '💗', '⭐', '💛'];

    for (let i = 0; i < 14; i++) {
      const p = document.createElement('span');
      p.className = 'support-thanks-particle';
      p.textContent = glyphs[i % glyphs.length];
      const dx = Math.round((Math.random() - 0.5) * 180);
      const dy = -Math.round(65 + Math.random() * 95);
      const rot = Math.round((Math.random() - 0.5) * 45);
      p.style.left = `${Math.round(baseX)}px`;
      p.style.top = `${Math.round(baseY)}px`;
      p.style.setProperty('--dx', `${dx}px`);
      p.style.setProperty('--dy', `${dy}px`);
      p.style.setProperty('--rot', `${rot}deg`);
      p.style.animationDelay = `${Math.round(Math.random() * 140)}ms`;
      host.appendChild(p);
      setTimeout(() => p.remove(), 1550);
    }
  }

  function confirmSupportThankYou(btnEl) {
    const btn = btnEl || document.getElementById('supportDialogThankBtn');
    const msg = document.getElementById('supportDialogThanksMsg');
    launchSupportThanksHearts(btn);
    if (typeof triggerHaptic === 'function') triggerHaptic(14);
    if (btn) btn.hidden = true;
    if (msg) {
      const effectiveAmount = getEffectiveSupportAmount();
      const amountPart =
        effectiveAmount > 0 ? ` (${effectiveAmount.toLocaleString('vi-VN')} ₫)` : '';
      msg.innerHTML = `<strong>Cảm ơn bạn rất nhiều${amountPart}! 💖</strong><br>Sự đồng hành của bạn là động lực rất lớn để mình tiếp tục duy trì và cải tiến Kano Sinh Viên mỗi ngày. Chúc bạn học tập thật hiệu quả!`;
      msg.hidden = false;
    }
  }

  function openSupportDialog() {
    supportDonationOrderCode = '';
    supportDonationConfirmed = false;
    supportDonationLastPaidAt = 0;
    detachSupportDonationListener();
    renderSupportDialog();
    const dialog = document.getElementById('supportDialog');
    if (dialog.open) return;
    if (dialog.dataset.backdropCloseBound !== '1') {
      dialog.dataset.backdropCloseBound = '1';
      dialog.addEventListener('click', (e) => {
        if (e.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const outside =
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom;
        if (outside) dialog.close();
      });
    }
    dialog.querySelector('.support-progress').open = false;
    dialog.addEventListener('close', detachSupportDonationListener, { once: true });
    dialog.showModal();
  }

  async function copySupportField(inputId, label, btnEl) {
    const input = document.getElementById(inputId);
    if (!input?.value) return;
    const status = document.getElementById('supportDialogCopyStatus');
    if (status) status.textContent = '';
    try {
      await navigator.clipboard.writeText(input.value);
      flashSupportButtonCopied(btnEl, '✓ Đã sao chép');
    } catch (error) {
      input.focus();
      input.select();
      try {
        if (document.execCommand('copy')) {
          flashSupportButtonCopied(btnEl, '✓ Đã sao chép');
          return;
        }
      } catch (_) {}
      if (status) status.textContent = `Đã chọn ${label}. Hãy sao chép bằng menu của thiết bị.`;
    }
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
      const raw = Object.fromEntries(fields);
      const settings = normalizeSupportSettings({ ...raw, enabled: fields.has('enabled') });
      const bankComplete = Boolean(settings.bank && settings.recipient && settings.account);
      if ((String(raw.url || '').trim() && !settings.url) ||
          ((settings.bank || settings.recipient || String(raw.account || '').trim()) && !bankComplete) ||
          (settings.enabled && !settings.url && !bankComplete)) {
        setAdminPanelStatus('Nhập đường dẫn HTTPS hợp lệ hoặc điền đầy đủ thông tin ngân hàng (Tên ngân hàng, Người nhận, Số tài khoản).', 'error');
        return;
      }
      if (supportSettingsRef !== ref || currentCloudUser !== user || !isCurrentUserAdmin()) return;
      await ref.set(settings);
      if (currentAdminTab === 'support' && document.getElementById('adminControlModalBody')?.contains(form)) {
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
    if (backupConnectionRef) backupConnectionRef.off('value', backupConnectionListener);
    backupConnectionRef = null;
    backupConnectionListener = null;
    backupConnected = false;
    backupSnapshotReady = false;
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
      backupSnapshotReady = true;
      if (!snapshot.hasChild('payload')) {
        if (isFirstSnapshot) {
          isFirstSnapshot = false;
          markCloudBackupPending(uid);
        }
        scheduleAutoPushToFirebase();
        return;
      }

      const remoteTs = Number(snapshot.child('updatedAt').val()) || 0;
      const deviceId = snapshot.child('deviceId').val();
      const fromOtherDevice = deviceId && deviceId !== myDeviceId;
      const shouldApply = remoteTs > lastAppliedRemoteTs && (fromOtherDevice || isFirstSnapshot);

      isFirstSnapshot = false;
      if (shouldApply) {
        try {
          applyCloudPayload(snapshot.child('payload').val(), remoteTs);
          if (fromOtherDevice && typeof showToast === 'function') {
            showToast('☁️ Đã tự động đồng bộ dữ liệu mới từ thiết bị khác!');
          }
        } catch (err) {
          console.warn('[KanoCloud] Failed to apply remote payload:', err);
        }
      }
      scheduleAutoPushToFirebase();
    };

    activeDbRef.on('value', activeDbListener, () => {
      setCloudSyncStatus(
        'Không đọc được Firebase Realtime DB (kiểm tra Security Rules cho users/$uid).',
        'error'
      );
    });
    backupConnectionRef = fbDb.ref('.info/connected');
    backupConnectionListener = (snapshot) => {
      if (activeDbRef !== listenerRef) return;
      backupConnected = snapshot.val() === true;
      if (backupConnected) scheduleAutoPushToFirebase();
    };
    backupConnectionRef.on('value', backupConnectionListener);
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
          !isApplyingRemoteSync;
        const previous = shouldCheck ? this.getItem(key) : null;
        const res = origSetItem.call(this, key, value);
        if (shouldCheck && hasBackupStorageChange(key, previous, String(value))) {
          const uid = currentCloudUser?.uid || this.getItem(LAST_CLOUD_UID_KEY);
          if (uid) {
            markCloudBackupPending(uid);
            scheduleAutoPushToFirebase();
          }
        }
        return res;
      };
    } catch (e) {}
  }

  function getPendingCloudBackup(uid) {
    try {
      const pending = JSON.parse(localStorage.getItem(PENDING_CLOUD_BACKUP_KEY));
      return pending?.uid === uid ? pending.revision : null;
    } catch (_) {
      return null;
    }
  }

  function markCloudBackupPending(uid) {
    try {
      localStorage.setItem(PENDING_CLOUD_BACKUP_KEY, JSON.stringify({
        uid, revision: `${Date.now()}-${Math.random()}`,
      }));
    } catch (_) {}
  }

  function scheduleAutoPushToFirebase() {
    if (autoPushTimer) clearTimeout(autoPushTimer);
    const uid = currentCloudUser?.uid;
    if (!uid || !backupConnected || !backupSnapshotReady || navigator.onLine === false ||
      isApplyingRemoteSync || loadCloudMeta().autoSync === false || !getPendingCloudBackup(uid)) return;
    autoPushTimer = setTimeout(() => {
      autoPushTimer = null;
      if (currentCloudUser?.uid === uid && backupConnected && navigator.onLine !== false &&
        !isApplyingRemoteSync && loadCloudMeta().autoSync !== false && getPendingCloudBackup(uid)) {
        pushToFirebaseCloud(true);
      }
    }, 3500 + Math.floor(Math.random() * 700));
  }

  async function pushToFirebaseCloud(isSilent = false) {
    if (!currentCloudUser || !fbDb) {
      if (!isSilent) setCloudSyncStatus('Vui lòng đăng nhập Google trước khi đồng bộ.', 'error');
      return false;
    }
    if (!backupConnected || navigator.onLine === false) {
      if (!isSilent) setCloudSyncStatus('Chưa kết nối Firebase. Dữ liệu mới được lưu trên thiết bị.', 'info');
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
      const deviceId = getDeviceId();
      ensureHealthToday();
      const pendingRevision = getPendingCloudBackup(uid);
      const localPayload = JSON.parse(JSON.stringify(buildFullBackupPayload()));
      const localHealth = localPayload.healthState;
      const localHealthSnapshot = JSON.stringify(localHealth);
      let reconcileDailyLogs = false;
      let reconcileFinance = false;
      let reconcileHealth = false;
      const result = await db.ref(`users/${uid}/kano_backup`).transaction((previous) => {
        if (currentCloudUser?.uid !== uid || fbDb !== db) return undefined;
        reconcileDailyLogs = false;
        let hasRemoteFinanceDeletion = false;
        const deletedIds = { ...localPayload.deletedIds };
        for (const [id, ts] of Object.entries(previous?.payload?.deletedIds || {})) {
          if (/^(?:dl_|f_|fin_bk_|hm_)/.test(id) && Number(ts) > (Number(deletedIds[id]) || 0)) {
            deletedIds[id] = Number(ts);
            if (id.startsWith('dl_')) reconcileDailyLogs = true;
            else if (id.startsWith('f_') || id.startsWith('fin_bk_')) hasRemoteFinanceDeletion = true;
          }
        }
        const dailyLogs = mergeDailyLogEntries(previous?.payload?.dailyLogs, localPayload.dailyLogs, deletedIds);
        const localLogs = new Set(localPayload.dailyLogs);
        reconcileDailyLogs ||= dailyLogs.length !== localLogs.size || dailyLogs.some((item) => !localLogs.has(item));
        const localFinance = localPayload.financeState;
        const remoteFinance = previous?.payload?.financeState;
        const transactions = mergeFinanceTransactions(remoteFinance?.transactions, localFinance?.transactions, deletedIds);
        const localTransactions = new Set(localFinance?.transactions);
        reconcileFinance = hasRemoteFinanceDeletion || transactions.length !== localTransactions.size ||
          transactions.some((tx) => !localTransactions.has(tx));
        const mergedHealth = mergeHealthBackupState(previous?.payload?.healthState, localHealth, deletedIds);
        reconcileHealth = Boolean(mergedHealth && JSON.stringify(mergedHealth) !== localHealthSnapshot);
        const prevPayload = previous?.payload || {};
        const prevUiTs = Math.max(Number(prevPayload.uiState?.updatedAt) || 0, Number(prevPayload.themePrefs?.uiUpdatedAt) || 0);
        const locUiTs = Math.max(Number(localPayload.uiState?.updatedAt) || 0, Number(localPayload.themePrefs?.uiUpdatedAt) || 0);
        const keepRemoteUi = prevUiTs > locUiTs && Boolean(prevPayload.activeThemePack || prevPayload.uiState);
        return {
          updatedAt: Math.max(nowTs, (Number(previous?.updatedAt) || 0) + 1),
          deviceId,
          payload: {
            ...localPayload,
            ...(keepRemoteUi ? {
              activeThemePack: prevPayload.activeThemePack || localPayload.activeThemePack,
              themePrefs: { ...(localPayload.themePrefs || {}), ...(prevPayload.themePrefs || {}) },
              ...(prevPayload.uiState ? { uiState: prevPayload.uiState } : {}),
            } : {}),
            deletedIds,
            dailyLogs,
            ...(localFinance || remoteFinance ? { financeState: { ...(localFinance || remoteFinance), transactions } } : {}),
            ...(mergedHealth ? { healthState: mergedHealth } : {}),
          },
        };
      }, undefined, false);
      if (!result.committed || currentCloudUser?.uid !== uid || fbDb !== db) return false;
      if (pendingRevision && getPendingCloudBackup(uid) === pendingRevision) {
        localStorage.removeItem(PENDING_CLOUD_BACKUP_KEY);
      }
      // A newer local edit is already queued for the next push.
      reconcileHealth &&= JSON.stringify(healthState) === localHealthSnapshot;
      if (reconcileDailyLogs || reconcileFinance || reconcileHealth) {
        const committed = result.snapshot.val();
        const merged = {};
        if (reconcileDailyLogs) {
          merged.dailyLogs = committed.payload.dailyLogs || [];
        }
        if (reconcileFinance) merged.financeState = { transactions: committed.payload.financeState?.transactions || [] };
        merged.deletedIds = committed.payload.deletedIds;
        if (reconcileHealth) merged.healthState = committed.payload.healthState;
        applyCloudPayload(merged, committed.updatedAt);
      }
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
    if (!backupConnected || navigator.onLine === false) {
      setCloudSyncStatus('Chưa kết nối Firebase để tải dữ liệu. Dữ liệu trên thiết bị vẫn dùng được.', 'info');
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
      if (typeof refreshBankFinanceFeedNow === 'function') refreshBankFinanceFeedNow();
      setCloudSyncStatus('✓ Đã tải & khôi phục toàn bộ dữ liệu từ Firebase Cloud!', 'success');
      if (typeof triggerHaptic === 'function') triggerHaptic(15);
      if (typeof showToast === 'function') showToast('☁️ Đã tải dữ liệu mới nhất từ Cloud!');
      return true;
    } catch (err) {
      setCloudSyncStatus(err && err.message ? err.message : 'Lỗi khi tải dữ liệu từ Cloud.', 'error');
      return false;
    }
  }

  let googleSignInInFlight = false;

  async function signInFirebaseGoogle() {
    if (googleSignInInFlight) return;
    googleSignInInFlight = true;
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
      } else if (err && err.code === 'auth/cancelled-popup-request') {
        msg = 'Cửa sổ đăng nhập Google trước đó đã được thay thế. Vui lòng hoàn tất ở cửa sổ đang mở.';
      }
      setCloudSyncStatus(msg, 'error');
    } finally {
      googleSignInInFlight = false;
    }
  }

  async function signOutFirebaseCloud() {
    try {
      // Flush latest changes to Cloud for current account before clearing local personal cache
      if (currentCloudUser && fbDb && loadCloudMeta().autoSync !== false) {
        try {
          await pushToFirebaseCloud(true);
        } catch (_) {}
      }
      detachRealtimeListener();
      if (typeof window.onKanoAuthChangedForBankFinance === 'function') {
        try { window.onKanoAuthChangedForBankFinance(); } catch (_) {}
      }
      // Remove online visitor presence BEFORE signOut while auth.uid is still valid
      await clearOnlineVisitorRef();
      if (fbAuth) await fbAuth.signOut();
      currentCloudUser = null;
      currentUserRole = 'member';
      clearPersonalLocalAccountData();
      try {
        localStorage.removeItem(LAST_CLOUD_UID_KEY);
      } catch (_) {}
      renderFirebaseCloudPanel();
      setCloudSyncStatus('Đã đăng xuất và dọn sạch dữ liệu cục bộ để bảo mật tài khoản.', 'info');
      if (typeof showToast === 'function') showToast('Đã đăng xuất & làm sạch dữ liệu trên trình duyệt!');
      setTimeout(() => {
        window.location.reload();
      }, 280);
    } catch (err) {
      setCloudSyncStatus('Lỗi khi đăng xuất.', 'error');
    }
  }

  function toggleFirebaseAutoSync(checked) {
    saveCloudMeta({ autoSync: Boolean(checked) });
    if (checked) scheduleAutoPushToFirebase();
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

  async function saveTickerBarConfig(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (!fbDb || !isCurrentUserAdmin()) {
      setAdminPanelStatus('Chỉ Quản trị viên mới có quyền điều chỉnh thanh thông báo chạy.', 'error');
      return;
    }
    const payload = {
      enabled: Boolean(document.getElementById('adminTickerEnabled')?.checked),
      speedPx: Number(document.getElementById('adminTickerSpeed')?.value) || 46,
      pinnedMessage: String(document.getElementById('adminTickerPinned')?.value || '').trim(),
      showProEvents: Boolean(document.getElementById('adminTickerShowPro')?.checked),
      showDonateEvents: Boolean(document.getElementById('adminTickerShowDonate')?.checked),
      showAnnouncement: Boolean(document.getElementById('adminTickerShowAnn')?.checked),
      showPersonalEvents: Boolean(document.getElementById('adminTickerShowPersonal')?.checked),
      showBankEvents: Boolean(document.getElementById('adminTickerShowBank')?.checked),
      updatedAt: Date.now(),
      updatedBy: currentCloudUser ? currentCloudUser.email || currentCloudUser.displayName : 'Admin',
    };
    const btn = document.getElementById('adminTickerSaveBtn');
    const origText = btn ? btn.dataset.origLabel || btn.textContent : '';
    if (btn) {
      if (!btn.dataset.origLabel) btn.dataset.origLabel = origText;
      btn.disabled = true;
      btn.textContent = 'Đang lưu...';
    }
    try {
      await fbDb.ref('announcements/ticker_config').set(payload);
      if (btn) {
        btn.disabled = false;
        btn.classList.add('is-copied');
        btn.textContent = '✓ Đã lưu cấu hình';
        if (btn._saveFlashTimer) clearTimeout(btn._saveFlashTimer);
        btn._saveFlashTimer = setTimeout(() => {
          btn.classList.remove('is-copied');
          btn.textContent = btn.dataset.origLabel || '💾 Lưu cấu hình thanh chạy (Realtime)';
        }, 1800);
      }
    } catch (err) {
      if (btn) {
        btn.disabled = false;
        btn.classList.remove('is-copied');
        btn.textContent = btn.dataset.origLabel || '💾 Lưu cấu hình thanh chạy (Realtime)';
      }
      setAdminPanelStatus('Không lưu được cấu hình thanh chạy — kiểm tra Firebase Rules cho nhánh /announcements.', 'error');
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

  async function toggleMemberAdminRole(targetUid, makeSubAdmin) {
    if (!fbDb || !targetUid) return;
    if (!isCurrentUserSuperAdmin()) {
      setAdminPanelStatus('Chỉ Quản trị viên mới có quyền cấp hoặc gỡ Phó Admin.', 'error');
      return;
    }
    if (currentCloudUser && targetUid === currentCloudUser.uid) {
      setAdminPanelStatus('Không thể thay đổi quyền Quản trị viên của bản thân tại đây.', 'error');
      return;
    }
    try {
      const currentSnap = await fbDb.ref(`admins/${targetUid}`).once('value');
      if (currentSnap && currentSnap.val() === true) {
        setAdminPanelStatus('Không thể gỡ hoặc thay đổi tài khoản Quản trị viên.', 'error');
        return;
      }
      if (makeSubAdmin) {
        await fbDb.ref(`admins/${targetUid}`).set('sub');
      } else {
        await fbDb.ref(`admins/${targetUid}`).remove();
      }
      await fbDb.ref(`user_directory/${targetUid}/role`).set(makeSubAdmin ? 'sub_admin' : 'member');
      setAdminPanelStatus(
        makeSubAdmin ? '✓ Đã cấp quyền Phó Admin!' : '✓ Đã gỡ quyền Phó Admin (chuyển về Thành viên).',
        'success'
      );
      loadAdminMembersList();
    } catch (err) {
      setAdminPanelStatus('Không đổi được quyền Phó Admin — kiểm tra Firebase Rules cho nhánh /admins.', 'error');
    }
  }

  const ADMIN_PRO_WORKER_URL = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/admin-set-pro';
  const ADMIN_TICKER_FEED_WORKER_URL = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/admin-ticker-feed';

  async function callAdminTickerFeedWorker(payload) {
    if (!currentCloudUser || typeof currentCloudUser.getIdToken !== 'function') {
      throw new Error('Vui lòng đăng nhập lại tài khoản Quản trị viên.');
    }
    const idToken = await currentCloudUser.getIdToken();
    const res = await fetch(ADMIN_TICKER_FEED_WORKER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        actorUid: currentCloudUser.uid,
        ...payload,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Lỗi máy chủ (${res.status})`);
    }
    return data;
  }

  async function loadAdminTickerFeedList() {
    const wrap = document.getElementById('adminTickerFeedListWrap');
    if (!wrap) return;
    if (!fbDb || !isCurrentUserAdmin()) {
      wrap.innerHTML = `<div class="text-[11px] text-slate-400 text-center py-2">Cần đăng nhập Quản trị viên để xem danh sách tin.</div>`;
      return;
    }
    wrap.innerHTML = `<div class="text-[11px] text-slate-400 text-center py-2">Đang tải danh sách tin trên thanh chạy...</div>`;
    try {
      const snap = await fbDb.ref('public_activity_feed').limitToLast(30).once('value');
      const val = (snap && snap.val()) || {};
      const entries = Object.entries(val)
        .filter(([, item]) => item && item.text)
        .map(([key, item]) => ({ key, ...item, id: item.id || key }))
        .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));

      const escapeSafe = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s || '');
      if (entries.length === 0) {
        wrap.innerHTML = `<div class="text-[11px] text-slate-400 text-center py-2.5">Chưa có tin công khai nào trong thanh chạy.</div>`;
        return;
      }

      wrap.innerHTML = `
        <div data-smart-scroll style="max-height: 310px; overflow-y: auto;" class="space-y-1.5 study-scroll pr-1">
          ${entries
            .map((item, idx) => {
              const inputId = `adminTickerItemInput_${idx}`;
              const timeStr = item.createdAt
                ? new Date(Number(item.createdAt)).toLocaleString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    day: '2-digit',
                    month: '2-digit',
                  })
                : '';
              return `
                <div class="p-1.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                  <div class="flex items-center gap-1.5">
                    <span class="text-sm shrink-0" aria-hidden="true">${escapeSafe(item.icon || '📢')}</span>
                    <input type="text" id="${inputId}" value="${escapeSafe(item.text)}" maxlength="240"
                      class="flex-1 min-w-0 px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-medium text-slate-800" />
                  </div>
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[10px] text-slate-400 tabular-nums">${escapeSafe(timeStr)}</span>
                    <div class="flex items-center gap-1">
                      <button type="button" onclick="adminSaveTickerFeedItem('${escapeSafe(item.key)}', '${inputId}', this)"
                        class="pro-copy-btn px-2 py-0.5 rounded-md border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10.5px] font-bold transition">
                        Lưu
                      </button>
                      <button type="button" onclick="adminDeleteTickerFeedItem('${escapeSafe(item.key)}', this)"
                        class="px-2 py-0.5 rounded-md border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-[10.5px] font-bold transition">
                        Xóa
                      </button>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    } catch (err) {
      wrap.innerHTML = `<div class="text-[11px] text-rose-600 text-center py-2">Không tải được danh sách tin thanh chạy.</div>`;
    }
  }

  async function adminAddTickerFeedItem(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const input = document.getElementById('adminNewTickerText');
    const typeSel = document.getElementById('adminNewTickerType');
    const btn = document.getElementById('adminNewTickerAddBtn');
    const text = String(input?.value || '').trim();
    const type = String(typeSel?.value || 'announcement');
    if (!text) return;
    if (btn) {
      btn.disabled = true;
      btn.textContent = '...';
    }
    try {
      await callAdminTickerFeedWorker({ action: 'add', text, type });
      if (input) input.value = '';
      if (btn) {
        btn.disabled = false;
        btn.classList.add('is-copied');
        btn.textContent = '✓ Đã thêm';
        setTimeout(() => {
          btn.classList.remove('is-copied');
          btn.textContent = '+ Thêm tin';
        }, 1500);
      }
      loadAdminTickerFeedList();
    } catch (err) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '+ Thêm tin';
      }
      setAdminPanelStatus(`Không thêm được tin: ${String(err?.message || err)}`, 'error');
    }
  }

  async function adminSaveTickerFeedItem(itemKey, inputId, btnEl) {
    const input = document.getElementById(inputId);
    const text = String(input?.value || '').trim();
    if (!itemKey || !text) return;
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = '...';
    }
    try {
      await callAdminTickerFeedWorker({ action: 'edit', id: itemKey, text });
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.classList.add('is-copied');
        btnEl.textContent = '✓ Đã lưu';
        setTimeout(() => {
          btnEl.classList.remove('is-copied');
          btnEl.textContent = 'Lưu';
        }, 1500);
      }
    } catch (err) {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = 'Lưu';
      }
      setAdminPanelStatus(`Không lưu được tin: ${String(err?.message || err)}`, 'error');
    }
  }

  async function adminDeleteTickerFeedItem(itemKey, btnEl) {
    if (!itemKey) return;
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = '...';
    }
    try {
      await callAdminTickerFeedWorker({ action: 'delete', id: itemKey });
      loadAdminTickerFeedList();
    } catch (err) {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = 'Xóa';
      }
      setAdminPanelStatus(`Không xóa được tin: ${String(err?.message || err)}`, 'error');
    }
  }

  async function callAdminProWorker(payload) {
    if (!currentCloudUser || typeof currentCloudUser.getIdToken !== 'function') {
      throw new Error('Vui lòng đăng nhập lại tài khoản Quản trị viên.');
    }
    const idToken = await currentCloudUser.getIdToken();
    const res = await fetch(ADMIN_PRO_WORKER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        actorUid: currentCloudUser.uid,
        ...payload,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Lỗi máy chủ (${res.status})`);
    }
    return data;
  }

  async function adminSetMemberPro(targetUid, action = 'set', selectId = '') {
    if (!targetUid || !isCurrentUserAdmin()) {
      setAdminPanelStatus('Chỉ Admin hoặc Phó Admin mới có quyền cấp/gỡ Kano Pro.', 'error');
      return;
    }
    const planId =
      action === 'revoke'
        ? 'revoke'
        : String(document.getElementById(selectId)?.value || 'lifetime').trim();
    const planNames = {
      semester: 'Học kỳ (4 tháng)',
      yearly: 'Năm học (12 tháng)',
      lifetime: 'Trọn đời',
    };
    setAdminPanelStatus(
      action === 'revoke' ? 'Đang gỡ gói Kano Pro...' : `Đang cấp Kano Pro (${planNames[planId] || planId})...`,
      'info'
    );
    try {
      await callAdminProWorker({
        action: action === 'revoke' ? 'revoke' : 'set',
        targetUid,
        planId,
      });
      setAdminPanelStatus(
        action === 'revoke'
          ? '✓ Đã gỡ gói Kano Pro của thành viên!'
          : `✓ Đã cấp Kano Pro (${planNames[planId] || planId}) — đồng bộ tức thì tới tài khoản thành viên!`,
        'success'
      );
      if (typeof showToast === 'function') {
        showToast(action === 'revoke' ? 'Đã gỡ gói Kano Pro của thành viên.' : `👑 Đã cấp Kano Pro (${planNames[planId] || planId})!`);
      }
      loadAdminMembersList();
    } catch (err) {
      setAdminPanelStatus(`Không cập nhật được gói Pro: ${String(err?.message || err)}`, 'error');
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
      const [dirSnap, admSnap, subsRes] = await Promise.all([
        fbDb.ref('user_directory').once('value'),
        fbDb.ref('admins').once('value'),
        callAdminProWorker({ action: 'list' }).catch(() => ({ subscriptions: {} })),
      ]);
      const dir = (dirSnap && dirSnap.val()) || {};
      const adminsMap = (admSnap && admSnap.val()) || {};
      const subsMap = (subsRes && subsRes.subscriptions && typeof subsRes.subscriptions === 'object') ? subsRes.subscriptions : {};
      const entries = Object.entries(dir).sort((a, b) => (b[1].lastSeen || 0) - (a[1].lastSeen || 0));
      const canManageSubAdmins = isCurrentUserSuperAdmin();

      const escapeSafe = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s || '');
      if (entries.length === 0) {
        listEl.innerHTML = `<div class="text-xs text-slate-400 py-3 text-center">Chưa có thành viên nào đăng nhập.</div>`;
        return;
      }

      const subAdminNoteHtml = !canManageSubAdmins
        ? `<div class="mb-2 p-2.5 rounded-xl bg-indigo-50 border border-indigo-200/80 text-[11px] text-indigo-800 font-semibold">🛡️ Bạn đang ở vai trò <strong>Phó Admin</strong> — có toàn quyền quản trị (bao gồm cấp/gỡ Kano Pro), ngoại trừ cấp/gỡ Phó Admin (chỉ Admin thực hiện).</div>`
        : '';

      const proPlanLabels = {
        semester: 'Học kỳ',
        yearly: 'Năm học',
        lifetime: 'Trọn đời',
      };

      listEl.innerHTML = `
        ${subAdminNoteHtml}
        <div class="text-[11px] font-bold text-slate-500 mb-2">Tổng cộng: ${entries.length} tài khoản đã tham gia (dữ liệu cá nhân của mỗi người được khóa riêng)</div>
        <div data-smart-scroll class="space-y-2 max-h-64 overflow-y-auto study-scroll pr-1">
          ${entries
            .map(([uid, info], idx) => {
              const isSuper = adminsMap[uid] === true;
              const isSub = adminsMap[uid] === 'sub';
              const isMe = currentCloudUser && currentCloudUser.uid === uid;
              const sub = subsMap[uid] || null;
              const isProActive = Boolean(
                sub &&
                sub.tier === 'pro' &&
                sub.active !== false &&
                (!sub.expiresAt || Number(sub.expiresAt) > Date.now())
              );
              const activePlanId = isProActive ? String(sub.planId || 'lifetime') : '';
              const activePlanLabel = proPlanLabels[activePlanId] || 'Pro';
              const expText =
                isProActive && sub.expiresAt
                  ? ` · HSD ${new Date(Number(sub.expiresAt)).toLocaleDateString('vi-VN')}`
                  : '';

              const seen = info.lastSeen
                ? new Date(info.lastSeen).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
                : '—';
              const badgeCls = isSuper
                ? 'bg-amber-100 text-amber-800'
                : isSub
                ? 'bg-indigo-100 text-indigo-800'
                : 'bg-slate-200 text-slate-700';
              const badgeLabel = isSuper ? '👑 Admin' : isSub ? '🛡️ Phó Admin' : 'Thành viên';
              const proBadgeHtml =
                !isSuper && !isSub && isProActive
                  ? `<span class="pro-badge-pro inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold shrink-0">👑 Pro · ${escapeSafe(activePlanLabel)}</span>`
                  : '';

              const selectId = `adminProPlanSel_${idx}`;
              const proControlsHtml =
                !isSuper && !isSub && !isMe
                  ? `<div class="flex items-center gap-1 flex-wrap">
                       <select id="${selectId}" aria-label="Chọn gói Kano Pro"
                         class="px-1.5 py-1 rounded-lg border border-amber-300 bg-white text-[10.5px] font-bold text-slate-700 focus:outline-none">
                         <option value="semester" ${activePlanId === 'semester' ? 'selected' : ''}>Học kỳ (4T)</option>
                         <option value="yearly" ${activePlanId === 'yearly' ? 'selected' : ''}>Năm học (12T)</option>
                         <option value="lifetime" ${!activePlanId || activePlanId === 'lifetime' ? 'selected' : ''}>Trọn đời</option>
                       </select>
                       <button type="button" onclick="adminSetMemberPro('${escapeSafe(uid)}', 'set', '${selectId}')"
                         class="shrink-0 px-2 py-1 rounded-lg text-[10.5px] font-extrabold border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 transition">
                         ${isProActive ? 'Đổi Pro' : 'Cấp Pro'}
                       </button>
                       ${
                         isProActive
                           ? `<button type="button" onclick="adminSetMemberPro('${escapeSafe(uid)}', 'revoke')"
                                class="shrink-0 px-2 py-1 rounded-lg text-[10.5px] font-bold border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 transition">
                                Gỡ Pro
                              </button>`
                           : ''
                       }
                     </div>`
                  : '';

              let roleActionHtml = '';
              if (isMe) {
                roleActionHtml = `<span class="text-[10px] font-bold text-emerald-600 shrink-0">Bạn</span>`;
              } else if (isSuper) {
                roleActionHtml = `<span class="text-[10px] font-bold text-amber-700 shrink-0">Admin</span>`;
              } else if (canManageSubAdmins) {
                roleActionHtml = `<button type="button" onclick="toggleMemberAdminRole('${escapeSafe(uid)}', ${!isSub})"
                  class="shrink-0 px-2.5 py-1 rounded-lg text-[10.5px] font-bold border transition ${
                    isSub
                      ? 'bg-white border-rose-200 text-rose-600 hover:bg-rose-50'
                      : 'bg-white border-indigo-200 text-indigo-700 hover:bg-indigo-50'
                  }">
                  ${isSub ? 'Gỡ Phó Admin' : 'Cấp Phó Admin'}
                </button>`;
              }

              return `
                <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="text-xs font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                        <span class="truncate">${escapeSafe(info.displayName || 'Sinh viên')}</span>
                        <span class="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${badgeCls}">${badgeLabel}</span>
                        ${proBadgeHtml}
                      </div>
                      <div class="text-[10.5px] text-slate-500 truncate">${escapeSafe(info.email || '')} · Hoạt động: ${seen}${escapeSafe(expText)}</div>
                    </div>
                    ${roleActionHtml}
                  </div>
                  ${proControlsHtml ? `<div class="pt-1.5 border-t border-slate-200/70 flex items-center justify-between gap-2 flex-wrap"><span class="text-[10px] font-bold text-amber-800">👑 Quyền Kano Pro:</span>${proControlsHtml}</div>` : ''}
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
      { id: 'ai', label: '🤖 Cấu hình AI' },
      { id: 'members', label: '👥 Thành viên' },
      { id: 'support', label: '💖 Ủng hộ' },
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
      const tkCfg =
        typeof window.getKanoActivityTickerConfig === 'function'
          ? window.getKanoActivityTickerConfig()
          : {
              enabled: true,
              speedPx: 46,
              showProEvents: true,
              showDonateEvents: true,
              showAnnouncement: true,
              showPersonalEvents: true,
              showBankEvents: true,
              pinnedMessage: '',
            };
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

        <form onsubmit="saveTickerBarConfig(event)" class="mt-4 pt-4 border-t border-slate-200/80 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="text-xs font-extrabold text-slate-800">🎞️ Điều khiển Thanh thông báo chạy (dưới Header)</div>
            <label class="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer">
              <input type="checkbox" id="adminTickerEnabled" ${tkCfg.enabled !== false ? 'checked' : ''} class="w-4 h-4 rounded text-blue-600" />
              <span>Đang bật</span>
            </label>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input type="text" id="adminTickerPinned" value="${escapeSafe(tkCfg.pinnedMessage || '')}"
              placeholder="Dòng chữ ghim riêng trên thanh chạy (tùy chọn)..."
              class="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs" />
            <select id="adminTickerSpeed" class="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold">
              <option value="28" ${Number(tkCfg.speedPx) === 28 ? 'selected' : ''}>Tốc độ: Chậm</option>
              <option value="46" ${!tkCfg.speedPx || Number(tkCfg.speedPx) === 46 ? 'selected' : ''}>Tốc độ: Vừa</option>
              <option value="70" ${Number(tkCfg.speedPx) === 70 ? 'selected' : ''}>Tốc độ: Nhanh</option>
              <option value="96" ${Number(tkCfg.speedPx) === 96 ? 'selected' : ''}>Tốc độ: Rất nhanh</option>
            </select>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] font-semibold text-slate-700">
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" id="adminTickerShowPro" ${tkCfg.showProEvents !== false ? 'checked' : ''} class="w-3.5 h-3.5 rounded text-blue-600" />
              <span>👑 Sự kiện nâng cấp Kano Pro</span>
            </label>
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" id="adminTickerShowDonate" ${tkCfg.showDonateEvents !== false ? 'checked' : ''} class="w-3.5 h-3.5 rounded text-blue-600" />
              <span>💖 Sự kiện Ủng hộ (Donate)</span>
            </label>
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" id="adminTickerShowAnn" ${tkCfg.showAnnouncement !== false ? 'checked' : ''} class="w-3.5 h-3.5 rounded text-blue-600" />
              <span>📢 Thông báo chung Admin</span>
            </label>
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" id="adminTickerShowPersonal" ${tkCfg.showPersonalEvents !== false ? 'checked' : ''} class="w-3.5 h-3.5 rounded text-blue-600" />
              <span>🔔 Nhắc cá nhân (Thi, Tự học, Thu/chi)</span>
            </label>
            <label class="inline-flex items-center gap-2 cursor-pointer sm:col-span-2">
              <input type="checkbox" id="adminTickerShowBank" ${tkCfg.showBankEvents !== false ? 'checked' : ''} class="w-3.5 h-3.5 rounded text-blue-600" />
              <span>🏦 Dòng tiền ngân hàng SePay (chỉ riêng Admin thấy)</span>
            </label>
          </div>
          <button type="submit" id="adminTickerSaveBtn"
            class="pro-copy-btn w-full min-h-[38px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-xs transition">
            💾 Lưu cấu hình thanh chạy (Realtime)
          </button>
        </form>

        <div class="mt-4 pt-4 border-t border-slate-200/80 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="text-xs font-extrabold text-slate-800">📝 Quản lý từng tin trên thanh chạy</div>
            <button type="button" onclick="loadAdminTickerFeedList()"
              class="text-[10.5px] font-bold text-blue-600 hover:underline">Làm mới</button>
          </div>
          <form onsubmit="adminAddTickerFeedItem(event)" class="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
            <select id="adminNewTickerType" class="px-2 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-bold shrink-0">
              <option value="announcement">📢 Tin chung</option>
              <option value="pro">👑 Tin Pro</option>
              <option value="donate">💖 Tin Ủng hộ</option>
            </select>
            <input type="text" id="adminNewTickerText" maxlength="240" required
              placeholder="Thêm tin mới chạy trên thanh thông báo..."
              class="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs" />
            <button type="submit" id="adminNewTickerAddBtn"
              class="pro-copy-btn shrink-0 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold transition">
              + Thêm tin
            </button>
          </form>
          <div id="adminTickerFeedListWrap"></div>
        </div>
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
    } else if (currentAdminTab === 'ai') {
      const activeModel = adminAiConfigState.primaryModel || '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
      const modelCardsHtml = ADMIN_AI_MODELS.map((m) => {
        const selected = activeModel === m.id;
        return `
          <label class="block p-3 rounded-xl border cursor-pointer transition ${
            selected ? 'bg-indigo-50/90 border-indigo-400 shadow-xs' : 'bg-white border-slate-200 hover:bg-slate-50'
          }">
            <div class="flex items-start gap-2.5">
              <input type="radio" name="adminAiModel" value="${m.id}" ${selected ? 'checked' : ''}
                onchange="selectAdminAiModelDraft('${m.id}')"
                class="mt-1 w-4 h-4 text-indigo-600 focus:ring-indigo-500 shrink-0" />
              <div class="min-w-0 flex-1 space-y-1.5">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <strong class="text-xs font-extrabold text-slate-900">${m.name}</strong>
                    <span class="px-1.5 py-0.5 rounded text-[9.5px] font-extrabold ${m.badgeCls}">${m.badge}</span>
                  </div>
                  ${selected ? '<span class="px-2 py-0.5 rounded-full text-[9.5px] font-extrabold bg-emerald-600 text-white">Đang chọn</span>' : ''}
                </div>
                <p class="text-[11px] text-slate-600 leading-snug">${m.desc}</p>
                <div class="grid grid-cols-3 gap-1.5 pt-1 text-[10.5px]">
                  <div class="px-2 py-1 rounded-lg bg-slate-100/80 border border-slate-200/70">
                    <div class="text-slate-500">Neuron / lượt</div>
                    <div class="font-extrabold text-slate-900 tabular-nums">${m.neuronsPerCall}</div>
                  </div>
                  <div class="px-2 py-1 rounded-lg bg-slate-100/80 border border-slate-200/70">
                    <div class="text-slate-500">Lượt miễn phí / ngày</div>
                    <div class="font-extrabold text-emerald-700 tabular-nums">${m.estDailyCalls}</div>
                  </div>
                  <div class="px-2 py-1 rounded-lg bg-slate-100/80 border border-slate-200/70">
                    <div class="text-slate-500">Tốc độ · Chất lượng</div>
                    <div class="font-extrabold text-indigo-700">${m.speedQuality}</div>
                  </div>
                </div>
              </div>
            </div>
          </label>`;
      }).join('');

      const modeRowsHtml = ADMIN_AI_MODES.map((item) => {
        const keyInfo = adminAiConfigState.modeKeyMeta?.[item.id] || { hasKey: false, provider: '', masked: '' };
        const selectedModeModel = adminAiConfigState.modeModels?.[item.id] || '';
        const pendingClear = Boolean(adminAiConfigState.pendingClearModes?.[item.id]);
        const providerBadge = keyInfo.hasKey && !pendingClear
          ? `<span class="px-1.5 py-0.5 rounded text-[9.5px] font-extrabold bg-emerald-100 text-emerald-800">✓ ${
              keyInfo.provider === 'cloudflare' ? 'CF riêng' : keyInfo.provider === 'groq' ? 'Groq riêng' : 'Gemini riêng'
            } (${escapeSafe(keyInfo.masked)})</span>`
          : pendingClear
          ? '<span class="px-1.5 py-0.5 rounded text-[9.5px] font-extrabold bg-rose-100 text-rose-700">Sẽ xóa về dùng chung</span>'
          : '<span class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-slate-100 text-slate-500">Đang dùng chung</span>';
        const modelOpts = [
          `<option value="" ${!selectedModeModel ? 'selected' : ''}>Dùng chung theo model mặc định</option>`,
          ...ADMIN_AI_MODELS.map((m) => `<option value="${m.id}" ${selectedModeModel === m.id ? 'selected' : ''}>${m.name}</option>`),
        ].join('');
        return `
          <div class="p-2.5 rounded-xl border border-slate-200/80 bg-white space-y-1.5">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="text-[11.5px] font-extrabold text-slate-800">${item.icon} ${item.label}</div>
              <div class="flex items-center gap-1.5">
                ${providerBadge}
                ${
                  keyInfo.hasKey && !pendingClear
                    ? `<button type="button" onclick="toggleClearAdminAiModeKey('${item.id}')"
                        class="px-1.5 py-0.5 rounded text-[10px] font-bold text-rose-600 hover:bg-rose-50 border border-rose-200">Xóa key</button>`
                    : pendingClear
                    ? `<button type="button" onclick="toggleClearAdminAiModeKey('${item.id}')"
                        class="px-1.5 py-0.5 rounded text-[10px] font-bold text-slate-600 hover:bg-slate-100 border border-slate-200">Hoàn tác</button>`
                    : ''
                }
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <input type="password" id="adminAiModeKey_${item.id}" autocomplete="off"
                placeholder="${keyInfo.hasKey && !pendingClear ? 'Để trống = giữ nguyên key đã lưu' : 'Dán Gemini Key (AIza...) / Groq (gsk_...) / CF (accountId:token)'}"
                class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50/70 text-[11px] font-mono text-slate-700" />
              <select id="adminAiModeModel_${item.id}"
                class="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700">
                ${modelOpts}
              </select>
            </div>
          </div>`;
      }).join('');

      panelHtml = `
        <form onsubmit="saveAdminAiConfig(event)" class="space-y-3">
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600 leading-relaxed">
            <strong>Hạn mức miễn phí Cloudflare Workers AI:</strong> <strong>10.000 Neurons / ngày</strong> (tự động reset lúc 07:00 sáng VN). Chọn model mặc định dùng chung bên dưới, hoặc gắn <strong>API Key riêng cho từng mục AI</strong> để tách hạn mức sang nhiều tài khoản khác nhau.
          </div>
          <div class="space-y-2 max-h-[32vh] overflow-y-auto study-scroll pr-1">
            ${modelCardsHtml}
          </div>
          <details class="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3" open>
            <summary class="text-xs font-extrabold text-slate-800 cursor-pointer select-none">
              🔑 API Key &amp; Model riêng cho từng mục AI (tách hạn mức tài khoản)
            </summary>
            <p class="mt-1.5 text-[10.5px] text-slate-500 leading-relaxed">
              Mỗi mục để trống sẽ tự động <strong>dùng chung</strong> tài khoản mặc định của Worker. Hỗ trợ 3 loại key:
              <code>AIza...</code> (Google Gemini), <code>ACCOUNT_ID:API_TOKEN</code> (tài khoản Cloudflare khác), hoặc <code>gsk_...</code> (Groq). Key được lưu bảo mật qua Worker (không công khai).
            </p>
            <div class="mt-2.5 space-y-2 max-h-[34vh] overflow-y-auto study-scroll pr-1">
              ${modeRowsHtml}
            </div>
          </details>
          <div class="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
            <label class="space-y-1">
              <span class="block text-[11px] font-bold text-slate-600">Hạn mức Bản Thường (lượt/tuần)</span>
              <input type="number" id="adminAiFreeLimit" min="1" max="100" value="${Number(adminAiConfigState.freeWeeklyLimit) || 2}"
                class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-extrabold tabular-nums" />
            </label>
            <label class="space-y-1">
              <span class="block text-[11px] font-bold text-slate-600">Hạn mức Kano Pro (lượt/tuần)</span>
              <input type="number" id="adminAiProLimit" min="1" max="500" value="${Number(adminAiConfigState.proWeeklyLimit) || 20}"
                class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-extrabold tabular-nums" />
            </label>
          </div>
          <button type="submit"
            class="admin-ai-save-btn theme-studio-option w-full min-h-[40px] px-4 py-2 rounded-xl border text-xs font-extrabold shadow-xs transition">
            Lưu cấu hình AI ngay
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
        <div class="ds-subtle grid grid-cols-2 sm:grid-cols-5 p-1 rounded-xl border gap-1">
          ${tabsHtml}
        </div>
        ${panelHtml}
        <div id="adminPanelStatusBox" class="hidden"></div>
      </div>
    `;

    if (currentAdminTab === 'broadcast') {
      loadAdminTickerFeedList();
    } else if (currentAdminTab === 'members') {
      loadAdminMembersList();
    } else if (currentAdminTab === 'ai') {
      loadAdminAiConfigFromFirebase();
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  const ADMIN_AI_MODELS = [
    {
      id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      name: 'Meta Llama 3.3 70B Fast',
      badge: 'Thông minh nhất',
      badgeCls: 'bg-indigo-100 text-indigo-800',
      neuronsPerCall: '~350 – 500',
      estDailyCalls: '~20 – 28 lượt',
      speedQuality: '2–4s · ★★★★★',
      desc: 'Phân tích GPA, kế hoạch học tập & tiếng Việt sâu sắc nhất. Phù hợp quy mô nhỏ hoặc ưu tiên chất lượng tối đa.',
    },
    {
      id: '@cf/meta/llama-4-scout-17b-16e-instruct',
      name: 'Meta Llama 4 Scout 17B (Vision · Đọc ảnh)',
      badge: 'Đọc ảnh mạnh nhất CF',
      badgeCls: 'bg-purple-100 text-purple-800',
      neuronsPerCall: '~180 – 280',
      estDailyCalls: '~35 – 55 lượt',
      speedQuality: '2–4s · ★★★★★',
      desc: 'Model đa phương thức mới nhất trên Cloudflare AI — chuyên đọc ảnh trang sách, slide, công thức & bảng biểu tiếng Việt cực chuẩn.',
    },
    {
      id: '@cf/google/gemma-3-12b-it',
      name: 'Google Gemma 3 12B',
      badge: 'Cân bằng nhất',
      badgeCls: 'bg-emerald-100 text-emerald-800',
      neuronsPerCall: '~120 – 180',
      estDailyCalls: '~55 – 80 lượt',
      speedQuality: '1.5–3s · ★★★★☆',
      desc: 'Tiếng Việt mượt, thông minh tốt và tiết kiệm Neurons gấp ~3 lần bản 70B. Rất hợp khi có 20–50 sinh viên dùng/ngày.',
    },
    {
      id: '@cf/meta/llama-3.1-8b-instruct-fast',
      name: 'Meta Llama 3.1 8B Fast',
      badge: 'Siêu tiết kiệm',
      badgeCls: 'bg-amber-100 text-amber-900',
      neuronsPerCall: '~50 – 80',
      estDailyCalls: '~125 – 200 lượt',
      speedQuality: '1–2s · ★★★★☆',
      desc: 'Tốc độ phản hồi cực nhanh, tiết kiệm Neurons gấp 6–8 lần. Tối ưu khi đông sinh viên dùng cùng lúc trong gói Free.',
    },
    {
      id: '@cf/meta/llama-3.1-8b-instruct',
      name: 'Meta Llama 3.1 8B Standard',
      badge: 'Nhẹ · Ổn định',
      badgeCls: 'bg-slate-200 text-slate-700',
      neuronsPerCall: '~65 – 95',
      estDailyCalls: '~105 – 150 lượt',
      speedQuality: '1.5–2.5s · ★★★★☆',
      desc: 'Phiên bản chuẩn ổn định cho dữ liệu JSON cấu trúc, tiêu tốn ít Neurons.',
    },
    {
      id: 'gemini_auto',
      name: 'Google Gemini 3.5 Flash (Tự dự phòng CF AI)',
      badge: '0 Neuron*',
      badgeCls: 'bg-sky-100 text-sky-800',
      neuronsPerCall: '0* (hoặc fallback)',
      estDailyCalls: 'Tùy vùng hỗ trợ',
      speedQuality: '2–5s · ★★★★★',
      desc: 'Thử gọi Gemini API trước (0 Neuron Cloudflare nếu PoP nằm vùng hỗ trợ), tự chuyển sang Cloudflare AI nếu bị chặn vùng.',
    },
  ];

  const ADMIN_AI_MODES = [
    { id: 'flashcards', icon: '🃏', label: 'Flashcard AI (Tạo thẻ ghi nhớ)' },
    { id: 'quiz', icon: '✅', label: 'Bài tập Trắc nghiệm AI (Tự học)' },
    { id: 'exam_pdf', icon: '📝', label: 'Ôn thi Trắc nghiệm PDF' },
    { id: 'dayplan', icon: '📅', label: 'Nhật ký sinh hoạt — AI Lập lịch ngày' },
    { id: 'dailylog', icon: '🕒', label: 'Nhật ký sinh hoạt — Tổng kết 24h' },
    { id: 'study', icon: '📚', label: 'Tự học & Giải đề cương' },
    { id: 'chat', icon: '💬', label: 'Trợ lý Chat AI' },
    { id: 'kanban', icon: '🗂️', label: 'Phân tích Kanban & Thời gian' },
    { id: 'finance', icon: '💰', label: 'Phân tích Tài chính' },
    { id: 'health', icon: '💚', label: 'Phân tích Sức khỏe' },
    { id: 'jobs', icon: '💼', label: 'Việc làm sinh viên (Đọc JD)' },
    { id: 'academic', icon: '🎓', label: 'Cố vấn Học tập tổng quát' },
  ];

  const ADMIN_AI_KEYS_ENDPOINT = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/admin-ai-keys';

  let adminAiConfigState = {
    primaryModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    freeWeeklyLimit: 2,
    proWeeklyLimit: 20,
    modeModels: {},
    modeKeyMeta: {},
    pendingClearModes: {},
    loaded: false,
  };

  function selectAdminAiModelDraft(modelId) {
    adminAiConfigState.primaryModel = modelId;
    renderAdminControlModalBody();
  }

  function toggleClearAdminAiModeKey(modeId) {
    if (!adminAiConfigState.pendingClearModes) adminAiConfigState.pendingClearModes = {};
    adminAiConfigState.pendingClearModes[modeId] = !adminAiConfigState.pendingClearModes[modeId];
    renderAdminControlModalBody();
  }

  async function loadAdminAiConfigFromFirebase() {
    if (!fbDb || adminAiConfigState.loaded) return;
    try {
      const snap = await fbDb.ref('announcements/ai_config').once('value');
      const val = snap && typeof snap.val === 'function' ? snap.val() : null;
      if (val && typeof val === 'object') {
        adminAiConfigState = {
          ...adminAiConfigState,
          primaryModel: String(val.primaryModel || adminAiConfigState.primaryModel),
          freeWeeklyLimit: Math.max(1, Math.min(100, Number(val.freeWeeklyLimit) || 2)),
          proWeeklyLimit: Math.max(1, Math.min(500, Number(val.proWeeklyLimit) || 20)),
          modeModels: val.modeModels && typeof val.modeModels === 'object' ? { ...val.modeModels } : {},
          loaded: true,
        };
      } else {
        adminAiConfigState.loaded = true;
      }
      if (currentCloudUser && isCurrentUserSuperAdmin()) {
        try {
          const idToken = await currentCloudUser.getIdToken();
          const resp = await fetch(ADMIN_AI_KEYS_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
            body: JSON.stringify({ uid: currentCloudUser.uid, action: 'get' }),
          });
          const data = await resp.json().catch(() => null);
          if (resp.ok && data?.ok && data.keys) {
            adminAiConfigState.modeKeyMeta = data.keys;
          }
        } catch (_) {}
      }
      if (currentAdminTab === 'ai') renderAdminControlModalBody();
    } catch (_) {
      adminAiConfigState.loaded = true;
    }
  }

  async function saveAdminAiConfig(event) {
    event.preventDefault();
    if (!fbDb || !isCurrentUserAdmin()) {
      setAdminPanelStatus('Chỉ Quản trị viên mới được phép đổi cấu hình AI.', 'error');
      return;
    }
    const submitBtn = event.currentTarget?.querySelector('button[type="submit"]');
    const origBtnText = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang lưu...';
    }
    const freeLimit = Math.max(1, Math.min(100, parseInt(document.getElementById('adminAiFreeLimit')?.value, 10) || 2));
    const proLimit = Math.max(1, Math.min(500, parseInt(document.getElementById('adminAiProLimit')?.value, 10) || 20));
    const modeModels = {};
    const newKeys = {};
    const clearModes = [];
    ADMIN_AI_MODES.forEach((item) => {
      const selVal = String(document.getElementById(`adminAiModeModel_${item.id}`)?.value || '').trim();
      if (selVal) modeModels[item.id] = selVal;
      const keyVal = String(document.getElementById(`adminAiModeKey_${item.id}`)?.value || '').trim();
      if (keyVal) newKeys[item.id] = keyVal;
      else if (adminAiConfigState.pendingClearModes?.[item.id]) clearModes.push(item.id);
    });
    const payload = {
      primaryModel: adminAiConfigState.primaryModel || '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      freeWeeklyLimit: freeLimit,
      proWeeklyLimit: proLimit,
      modeModels,
      updatedAt: Date.now(),
      updatedBy: currentCloudUser?.email || '',
    };
    try {
      await fbDb.ref('announcements/ai_config').set(payload);
      let keySummary = adminAiConfigState.modeKeyMeta || {};
      if (currentCloudUser && isCurrentUserSuperAdmin() && (Object.keys(newKeys).length > 0 || clearModes.length > 0)) {
        const idToken = await currentCloudUser.getIdToken();
        const resp = await fetch(ADMIN_AI_KEYS_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({ uid: currentCloudUser.uid, action: 'save', keys: newKeys, clearModes }),
        });
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data?.ok) {
          throw new Error(data?.error || 'Không lưu được API Key riêng lên Worker.');
        }
        if (data.keys) keySummary = data.keys;
      }
      adminAiConfigState = {
        ...payload,
        modeKeyMeta: keySummary,
        pendingClearModes: {},
        loaded: true,
      };
      const chosen = ADMIN_AI_MODELS.find((m) => m.id === payload.primaryModel);
      const modelLabel = chosen ? chosen.name : payload.primaryModel;
      if (typeof showToast === 'function') showToast(`🤖 Đã lưu cấu hình AI (${modelLabel}) & API Key riêng!`);
      renderAdminControlModalBody();
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = origBtnText || 'Lưu cấu hình AI ngay';
        submitBtn.dataset.origHtml = submitBtn.innerHTML;
        flashSupportButtonCopied(submitBtn, '✓ Đã lưu thành công!');
      }
    } catch (err) {
      setAdminPanelStatus(`Không lưu được cấu hình AI: ${err?.message || err}`, 'error');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = origBtnText || 'Lưu cấu hình AI ngay';
      }
    }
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

  function openAccountSyncModal() {
    if (typeof closeSidebar === 'function') closeSidebar();
    const modal = document.getElementById('accountSyncModal');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    renderFirebaseCloudPanel();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function closeAccountSyncModal() {
    const modal = document.getElementById('accountSyncModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  function continueGuestLocalMode() {
    closeAccountSyncModal();
    if (typeof showToast === 'function') {
      showToast('Đang dùng ngay ở chế độ cục bộ — bạn có thể đăng nhập đồng bộ bất cứ lúc nào!');
    }
  }

  function wrapAvatarWithTierRing(innerAvatarHtml, tier) {
    const meta = {
      admin: { cls: 'kano-avatar-ring--admin', title: 'Quản trị viên Kano Sinh Viên' },
      pro: { cls: 'kano-avatar-ring--pro', title: 'Thành viên Kano Pro' },
      member: { cls: 'kano-avatar-ring--member', title: 'Tài khoản đã đồng bộ Google' },
      guest: { cls: 'kano-avatar-ring--guest', title: 'Chế độ Dùng ngay (Khách)' },
    }[tier] || { cls: 'kano-avatar-ring--guest', title: '' };
    return `<div class="kano-avatar-ring ${meta.cls}" title="${meta.title}"><div class="kano-avatar-ring-inner">${innerAvatarHtml}</div></div>`;
  }

  function renderSidebarAccountCard() {
    const host = document.getElementById('sidebarAccountCard');
    if (!host) return;
    const escapeSafe = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s || '');
    const isAdmin = isCurrentUserAdmin();

    if (currentCloudUser) {
      const displayName = currentCloudUser.displayName || currentCloudUser.email || 'Tài khoản Google';
      const photoUrl = currentCloudUser.photoURL || '';
      const initial = String(displayName).trim().charAt(0).toUpperCase() || 'U';
      const isPro = typeof window.isKanoProActive === 'function' && window.isKanoProActive();
      const tier = isAdmin ? 'admin' : isPro ? 'pro' : 'member';
      const rawAvatar = photoUrl
        ? `<img src="${escapeSafe(photoUrl)}" alt="${escapeSafe(displayName)}" referrerpolicy="no-referrer" class="w-8 h-8 rounded-full object-cover shrink-0" />`
        : `<div class="w-8 h-8 rounded-full theme-accent-gradient text-white text-xs font-extrabold flex items-center justify-center shrink-0">${escapeSafe(initial)}</div>`;
      const avatarHtml = wrapAvatarWithTierRing(rawAvatar, tier);
      const subText = isCurrentUserSuperAdmin()
        ? '👑 Quản trị viên · Đồng bộ 2 chiều'
        : isCurrentUserSubAdmin()
        ? '🛡️ Phó Admin · Đồng bộ 2 chiều'
        : isPro
        ? '✨ Kano Pro · Đồng bộ 2 chiều'
        : 'Đã đồng bộ Cloud Realtime';

      host.innerHTML = `
        <button type="button" onclick="openAccountSyncModal()"
          class="theme-studio-option w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition">
          <div class="relative shrink-0">
            ${avatarHtml}
            <span class="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white"></span>
          </div>
          <div class="min-w-0 flex-1">
            <div class="text-xs font-extrabold text-slate-900 truncate leading-tight">${escapeSafe(displayName)}</div>
            <div class="text-[10px] font-semibold text-slate-500 truncate mt-0.5">${subText}</div>
          </div>
          <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i>
        </button>
      `;
    } else {
      host.innerHTML = `
        <div class="rounded-xl border border-slate-200/80 bg-white/80 p-2 space-y-2">
          <div class="flex items-center gap-2 min-w-0">
            ${wrapAvatarWithTierRing(
              '<div class="w-7 h-7 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center shrink-0"><i data-lucide="user" class="w-3.5 h-3.5"></i></div>',
              'guest'
            )}
            <div class="min-w-0 flex-1">
              <div class="text-[11px] font-extrabold text-slate-800 truncate leading-tight">Chế độ dùng ngay</div>
              <div class="text-[10px] text-slate-500 truncate">Lưu cục bộ · Chưa đồng bộ</div>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-1.5">
            <button type="button" onclick="openAccountSyncModal()"
              class="theme-accent-gradient py-1.5 px-2 rounded-lg text-white text-[11px] font-extrabold flex items-center justify-center gap-1 transition hover:brightness-105">
              <i data-lucide="log-in" class="w-3 h-3"></i>
              <span>Đăng nhập</span>
            </button>
            <button type="button" onclick="continueGuestLocalMode()"
              class="theme-studio-option py-1.5 px-2 rounded-lg border text-[11px] font-bold flex items-center justify-center transition">
              <span>Dùng ngay</span>
            </button>
          </div>
        </div>
      `;
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function renderFirebaseCloudPanel() {
    renderSidebarAccountCard();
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
      const photoUrl = currentCloudUser.photoURL || '';
      const initial = String(displayName).trim().charAt(0).toUpperCase() || 'U';
      const isPro = typeof window.isKanoProActive === 'function' && window.isKanoProActive();
      const tier = isAdmin ? 'admin' : isPro ? 'pro' : 'member';
      const rawAvatar = photoUrl
        ? `<img src="${escapeSafe(photoUrl)}" alt="${escapeSafe(displayName)}" referrerpolicy="no-referrer" class="w-10 h-10 rounded-full object-cover shrink-0" />`
        : `<div class="w-10 h-10 rounded-full theme-accent-gradient text-white text-sm font-extrabold flex items-center justify-center shrink-0">${escapeSafe(initial)}</div>`;
      const avatarHtml = wrapAvatarWithTierRing(rawAvatar, tier);
      const roleBadge = isCurrentUserSuperAdmin()
        ? `<span class="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-extrabold shrink-0">👑 Quản trị viên</span>`
        : isCurrentUserSubAdmin()
        ? `<span class="px-1.5 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[10px] font-extrabold shrink-0">🛡️ Phó Admin</span>`
        : isPro
        ? `<span class="pro-badge-pro inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold shrink-0">👑 Kano Pro</span>`
        : `<span class="px-1.5 py-0.5 rounded-md bg-blue-100 text-blue-800 text-[10px] font-bold shrink-0">Thành viên</span>`;

      container.innerHTML = `
        <div class="space-y-3">
          <div class="flex items-center justify-between gap-2.5 p-3 rounded-2xl bg-emerald-50 border border-emerald-200/80">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="relative shrink-0">
                ${avatarHtml}
                <span class="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white"></span>
              </div>
              <div class="min-w-0">
                <div class="text-xs sm:text-sm font-extrabold text-emerald-900 flex items-center gap-1.5 flex-wrap">
                  <span class="truncate">${escapeSafe(displayName)}</span>
                  ${roleBadge}
                </div>
                <div class="text-[11px] text-emerald-700 truncate mt-0.5">${escapeSafe(email)}</div>
                <div class="text-[10px] text-emerald-600/90 truncate mt-0.5"><span id="firebaseLastSyncTime">${escapeSafe(lastTxt)}</span></div>
              </div>
            </div>
            <button type="button" onclick="signOutFirebaseCloud()"
              class="shrink-0 px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-bold transition">
              Đăng xuất
            </button>
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <button type="button" onclick="pushToFirebaseCloud(false)"
              class="min-h-[42px] px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition">
              <i data-lucide="cloud-upload" class="w-4 h-4"></i>
              <span>Đẩy lên ngay</span>
            </button>
            <button type="button" onclick="pullFromFirebaseCloud()"
              class="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition">
              <i data-lucide="cloud-download" class="w-4 h-4"></i>
              <span>Tải từ Cloud</span>
            </button>
          </div>

          ${
            isAdmin
              ? `<button type="button" onclick="openAdminControlModal('broadcast')"
                  class="w-full min-h-[42px] px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-extrabold flex items-center justify-center gap-1.5 transition">
                  <i data-lucide="shield-check" class="w-4 h-4 text-amber-600"></i>
                  <span>Mở Bảng Quản trị viên (Thông báo · Mẫu · Thành viên · Config)</span>
                </button>`
              : ''
          }

          ${sharedTplBannerHtml}

          <label class="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer pt-1">
            <input type="checkbox" ${meta.autoSync !== false ? 'checked' : ''} onchange="toggleFirebaseAutoSync(this.checked)"
              class="w-4 h-4 rounded text-blue-600 focus:ring-blue-500" />
            <span>Tự động đồng bộ 2 chiều khi có thay đổi (Realtime)</span>
          </label>
          <div id="firebaseSyncStatusBox" class="hidden"></div>
        </div>
      `;
      if (typeof lucide !== 'undefined') lucide.createIcons();
      return;
    }

    container.innerHTML = `
      <div class="space-y-3">
        <p class="text-xs text-slate-500 leading-relaxed">
          Chọn <strong>Đăng nhập bằng Google</strong> để tự động đồng bộ 2 chiều toàn bộ dữ liệu giữa Laptop &amp; Điện thoại, hoặc chọn <strong>Dùng ngay</strong> để lưu dữ liệu trực tiếp trên thiết bị này.
        </p>

        <div class="space-y-2">
          ${
            cfg
              ? `<button type="button" onclick="signInFirebaseGoogle()"
                  class="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition">
                  <i data-lucide="log-in" class="w-4 h-4"></i>
                  <span>Đăng nhập bằng Google (Đồng bộ tài khoản)</span>
                </button>`
              : `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-semibold">
                  Chưa kết nối Firebase Project.
                </div>`
          }
          <button type="button" onclick="continueGuestLocalMode()"
            class="theme-studio-option w-full min-h-[42px] px-4 py-2 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition">
            <i data-lucide="arrow-right-circle" class="w-4 h-4"></i>
            <span>Dùng ngay (Không cần đăng nhập)</span>
          </button>
        </div>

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

  bindAutoPushStorageHook();
  window.addEventListener('online', () => {
    if (fbApp) scheduleAutoPushToFirebase();
    else bootFirebaseCloudSyncIfConfigured();
  });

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
  window.openAccountSyncModal = openAccountSyncModal;
  window.closeAccountSyncModal = closeAccountSyncModal;
  window.continueGuestLocalMode = continueGuestLocalMode;
  window.renderSidebarAccountCard = renderSidebarAccountCard;
  window.renderFirebaseCloudPanel = renderFirebaseCloudPanel;
  window.getKanoFirebaseDb = () => fbDb;
  window.getKanoCurrentUser = () => currentCloudUser;
  window.ensureKanoFirebaseReady = ensureFirebaseInitialized;
  window.isCurrentUserAdmin = isCurrentUserAdmin;
  window.isCurrentUserSuperAdmin = isCurrentUserSuperAdmin;
  window.isCurrentUserSubAdmin = isCurrentUserSubAdmin;
  window.getCurrentUserRole = () => currentUserRole;
  window.isKanoUserRoleResolved = () => primaryAuthResolved && (!currentCloudUser || userRoleResolved);
  window.isKanoApplyingRemoteSync = () => isApplyingRemoteSync;
  window.getKanoSupportBankSettings = () => ({ ...supportSettings });
  window.renderKanoVietQrDataUrl = (amount, memo) => renderLocalVietQrDataUrl(supportSettings, amount, memo);
  window.openSupportDialog = openSupportDialog;
  window.copySupportField = copySupportField;
  window.downloadSupportQr = downloadSupportQr;
  window.selectSupportAmount = selectSupportAmount;
  window.onSupportCustomAmountBeforeInput = onSupportCustomAmountBeforeInput;
  window.onSupportCustomAmountKeyDown = onSupportCustomAmountKeyDown;
  window.onSupportCustomAmountInput = onSupportCustomAmountInput;
  window.flushSupportCustomQrNow = flushSupportCustomQrNow;
  window.confirmSupportThankYou = confirmSupportThankYou;
  window.saveSupportSettings = saveSupportSettings;
  window.retrySupportSettings = retrySupportSettings;
  window.publishGlobalAnnouncement = publishGlobalAnnouncement;
  window.clearGlobalAnnouncement = clearGlobalAnnouncement;
  window.saveTickerBarConfig = saveTickerBarConfig;
  window.loadAdminTickerFeedList = loadAdminTickerFeedList;
  window.adminAddTickerFeedItem = adminAddTickerFeedItem;
  window.adminSaveTickerFeedItem = adminSaveTickerFeedItem;
  window.adminDeleteTickerFeedItem = adminDeleteTickerFeedItem;
  window.dismissGlobalAnnouncement = dismissGlobalAnnouncement;
  window.publishSharedTemplate = publishSharedTemplate;
  window.importFeaturedSharedTemplate = importFeaturedSharedTemplate;
  window.toggleMemberAdminRole = toggleMemberAdminRole;
  window.adminSetMemberPro = adminSetMemberPro;
  window.selectAdminAiModelDraft = selectAdminAiModelDraft;
  window.toggleClearAdminAiModeKey = toggleClearAdminAiModeKey;
  window.saveAdminAiConfig = saveAdminAiConfig;

  if (document.readyState === 'complete') {
    setTimeout(bootFirebaseCloudSyncIfConfigured, 600);
  } else {
    window.addEventListener('load', () => setTimeout(bootFirebaseCloudSyncIfConfigured, 600));
  }
})();
