// ============================================================================
// KANO SINH VIÊN — 2-WAY REALTIME CLOUD SYNC (FIREBASE AUTH + REALTIME DB)
// Supports Google Sign-In, instant cross-device realtime updates (PC <-> Mobile),
// debounced auto-push on local edits, and per-user isolated security rules.
// ============================================================================

(function initKanoCloudSyncModule() {
  const FIREBASE_CFG_KEY = 'kano_sv_firebase_cfg_v1';
  const DEVICE_ID_KEY = 'kano_sv_device_id_v1';
  const LOCAL_META_KEY = 'kano_sv_cloud_meta_v1';

  // Chủ app có thể dán sẵn cấu hình Firebase của mình tại đây để bạn bè chỉ cần
  // bấm 1 nút "Đăng nhập bằng Google" mà không cần tự cấu hình gì thêm:
  const DEFAULT_FIREBASE_CONFIG = {
    apiKey: '',
    authDomain: '',
    databaseURL: '',
    projectId: '',
    appId: '',
  };

  // Internal state
  let fbSdkPromise = null;
  let fbApp = null;
  let fbAuth = null;
  let fbDb = null;
  let currentCloudUser = null;
  let activeDbRef = null;
  let activeDbListener = null;
  let isApplyingRemoteSync = false;
  let autoPushTimer = null;
  let lastAppliedRemoteTs = 0;
  let storageHookBound = false;

  const IGNORED_SYNC_KEYS = new Set([
    FIREBASE_CFG_KEY,
    DEVICE_ID_KEY,
    LOCAL_META_KEY,
    'kano_sv_gist_sync_v1',
  ]);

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
      String(cfg.databaseURL || '').trim() ||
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
    if (hasValidFirebaseConfig(DEFAULT_FIREBASE_CONFIG)) {
      return { ...normalizeFirebaseConfig(DEFAULT_FIREBASE_CONFIG), source: 'bundled' };
    }
    try {
      const raw = localStorage.getItem(FIREBASE_CFG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (hasValidFirebaseConfig(parsed)) {
          return { ...normalizeFirebaseConfig(parsed), source: 'local' };
        }
      }
    } catch (e) {}
    return null;
  }

  function parseFirebaseConfigInput(rawText, manualDbUrl = '') {
    const txt = String(rawText || '').trim();
    const dbUrlClean = String(manualDbUrl || '').trim().replace(/\/+$/, '');
    if (!txt) return null;
    // Allow pasting either pure JSON or full <script> JS snippet from Firebase Console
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
      s.onerror = () => reject(new Error('Không tải được Firebase SDK (kiểm tra kết nối mạng).'));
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
        .then(() => loadScriptOnce(`${base}/firebase-database-compat.js`));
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

      fbAuth.onAuthStateChanged((user) => {
        currentCloudUser = user || null;
        if (currentCloudUser) {
          attachRealtimeListener(currentCloudUser.uid);
          bindAutoPushStorageHook();
        } else {
          detachRealtimeListener();
        }
        renderFirebaseCloudPanel();
      });
    }

    return { app: fbApp, auth: fbAuth, db: fbDb };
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

  function detachRealtimeListener() {
    if (activeDbRef && activeDbListener) {
      try {
        activeDbRef.off('value', activeDbListener);
      } catch (e) {}
    }
    activeDbRef = null;
    activeDbListener = null;
  }

  function extractPayloadFromRemoteRecord(val) {
    if (!val || typeof val !== 'object') return null;
    if (typeof val.payloadJson === 'string' && val.payloadJson.trim()) {
      return JSON.parse(val.payloadJson);
    }
    if (val.payload && typeof val.payload === 'object') {
      return val.payload;
    }
    return null;
  }

  function attachRealtimeListener(uid) {
    if (!fbDb || !uid) return;
    detachRealtimeListener();
    const myDeviceId = getDeviceId();
    activeDbRef = fbDb.ref(`users/${uid}/kano_backup`);
    let isFirstSnapshot = true;

    activeDbListener = (snapshot) => {
      const val = snapshot && typeof snapshot.val === 'function' ? snapshot.val() : null;
      let remotePayload = null;
      try {
        remotePayload = extractPayloadFromRemoteRecord(val);
      } catch (e) {
        remotePayload = null;
      }

      if (!remotePayload) {
        if (isFirstSnapshot) {
          isFirstSnapshot = false;
          // First time ever on this account: seed cloud with current device data
          pushToFirebaseCloud(false);
        }
        return;
      }

      const remoteTs = Number(val.updatedAt) || 0;
      const fromOtherDevice = val.deviceId && val.deviceId !== myDeviceId;
      const shouldApply =
        remoteTs > lastAppliedRemoteTs &&
        (fromOtherDevice || isFirstSnapshot);

      isFirstSnapshot = false;
      if (!shouldApply) return;

      lastAppliedRemoteTs = remoteTs;
      isApplyingRemoteSync = true;
      try {
        if (typeof applyFullBackupPayload === 'function') {
          applyFullBackupPayload(remotePayload);
        }
        saveCloudMeta({ lastSyncAt: new Date().toISOString(), lastSyncDir: 'pull' });
        renderFirebaseCloudPanel();
        if (fromOtherDevice && typeof showToast === 'function') {
          showToast('☁️ Đã tự động đồng bộ dữ liệu mới từ thiết bị khác!');
        }
      } catch (err) {
        console.warn('[KanoCloud] Failed to apply remote payload:', err);
      } finally {
        setTimeout(() => {
          isApplyingRemoteSync = false;
        }, 400);
      }
    };

    activeDbRef.on('value', activeDbListener, (err) => {
      setCloudSyncStatus(
        'Không đọc được Firebase Realtime DB: ' + (err && err.message ? err.message : 'Kiểm tra Security Rules cho users/$uid.'),
        'error'
      );
    });
  }

  function bindAutoPushStorageHook() {
    if (storageHookBound) return;
    storageHookBound = true;
    try {
      const proto = Storage.prototype;
      const origSetItem = proto.setItem;
      proto.setItem = function patchedCloudSetItem(key, value) {
        const res = origSetItem.call(this, key, value);
        if (
          this === window.localStorage &&
          typeof key === 'string' &&
          key.startsWith('kano_sv_') &&
          !IGNORED_SYNC_KEYS.has(key) &&
          currentCloudUser &&
          !isApplyingRemoteSync
        ) {
          const meta = loadCloudMeta();
          if (meta.autoSync !== false) {
            scheduleAutoPushToFirebase();
          }
        }
        return res;
      };
    } catch (e) {}
  }

  function scheduleAutoPushToFirebase() {
    if (autoPushTimer) clearTimeout(autoPushTimer);
    autoPushTimer = setTimeout(() => {
      autoPushTimer = null;
      if (currentCloudUser && !isApplyingRemoteSync) {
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

    if (!isSilent) setCloudSyncStatus('Đang đẩy dữ liệu lên Firebase Realtime DB...', 'info');
    try {
      const nowTs = Date.now();
      const payloadJson = JSON.stringify(buildFullBackupPayload());
      const record = {
        updatedAt: nowTs,
        deviceId: getDeviceId(),
        sizeBytes: payloadJson.length,
        payloadJson,
      };
      lastAppliedRemoteTs = nowTs;
      await fbDb.ref(`users/${currentCloudUser.uid}/kano_backup`).set(record);
      saveCloudMeta({ lastSyncAt: new Date(nowTs).toISOString(), lastSyncDir: 'push' });
      renderFirebaseCloudPanel();
      if (!isSilent) {
        setCloudSyncStatus(
          `✓ Đã đẩy dữ liệu lên Cloud (${Math.round((payloadJson.length / 1024) * 10) / 10} KB) — các thiết bị khác sẽ tự nhận trong 1–2 giây!`,
          'success'
        );
        if (typeof triggerHaptic === 'function') triggerHaptic(14);
        if (typeof showToast === 'function') showToast('☁️ Đã đồng bộ dữ liệu lên Cloud!');
      }
      return true;
    } catch (err) {
      const msg = err && err.message ? err.message : 'Lỗi đẩy dữ liệu lên Firebase.';
      console.error('[KanoCloud] Push failed:', err);
      setCloudSyncStatus(`Lỗi đẩy dữ liệu: ${msg}`, 'error');
      return false;
    }
  }

  async function pullFromFirebaseCloud() {
    if (!currentCloudUser || !fbDb) {
      setCloudSyncStatus('Vui lòng đăng nhập Google trước khi tải dữ liệu.', 'error');
      return false;
    }
    setCloudSyncStatus('Đang tải bản sao lưu mới nhất từ Cloud...', 'info');
    try {
      const snap = await fbDb.ref(`users/${currentCloudUser.uid}/kano_backup`).once('value');
      const val = snap && typeof snap.val === 'function' ? snap.val() : null;
      const remotePayload = extractPayloadFromRemoteRecord(val);
      if (!remotePayload) {
        setCloudSyncStatus('Tài khoản này chưa có bản sao lưu trên Cloud — hãy bấm "Đẩy lên ngay".', 'info');
        return false;
      }
      isApplyingRemoteSync = true;
      lastAppliedRemoteTs = Number(val.updatedAt) || Date.now();
      if (typeof applyFullBackupPayload === 'function') {
        applyFullBackupPayload(remotePayload);
      }
      saveCloudMeta({ lastSyncAt: new Date().toISOString(), lastSyncDir: 'pull' });
      renderFirebaseCloudPanel();
      setCloudSyncStatus('✓ Đã tải & khôi phục toàn bộ dữ liệu từ Firebase Cloud!', 'success');
      if (typeof triggerHaptic === 'function') triggerHaptic(15);
      if (typeof showToast === 'function') showToast('☁️ Đã tải dữ liệu mới nhất từ Cloud!');
      setTimeout(() => {
        isApplyingRemoteSync = false;
      }, 400);
      return true;
    } catch (err) {
      isApplyingRemoteSync = false;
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
        // Fallback to redirect on strict mobile PWAs / popup-blocked browsers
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
      if (err && err.code === 'auth/unauthorized-domain') {
        msg = 'Domain hiện tại chưa được thêm vào Authorized domains trong Firebase Auth (Authentication → Settings → Authorized domains).';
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
      checked ? 'Đã bật tự động đẩy khi có thay đổi.' : 'Đã tạm tắt tự động đẩy — bạn vẫn có thể bấm nút Đẩy / Tải thủ công.',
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
    renderFirebaseCloudPanel();
    setCloudSyncStatus(
      `✓ Đã lưu cấu hình Firebase (${parsed.projectId})! Hãy đảm bảo đã tạo Realtime Database & dán đúng Database URL nếu chọn khu vực khác Singapore.`,
      'success'
    );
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
    currentCloudUser = null;
    renderFirebaseCloudPanel();
    setCloudSyncStatus('Đã xóa cấu hình Firebase cục bộ trên máy này.', 'info');
  }

  function renderFirebaseCloudPanel() {
    const container = document.getElementById('firebaseCloudSyncContainer');
    if (!container) return;

    const cfg = getEffectiveFirebaseConfig();
    const meta = loadCloudMeta();
    const lastTxt = meta.lastSyncAt
      ? `${meta.lastSyncDir === 'pull' ? 'Nhận' : 'Đẩy'} lúc ${new Date(meta.lastSyncAt).toLocaleString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
          day: '2-digit',
          month: '2-digit',
        })}`
      : 'Chưa đồng bộ lần nào';

    const escapeSafe = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s || '');

    if (currentCloudUser) {
      const displayName = currentCloudUser.displayName || currentCloudUser.email || 'Tài khoản Google';
      const email = currentCloudUser.email || '';
      container.innerHTML = `
        <div class="space-y-2.5">
          <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200/80">
            <div class="min-w-0">
              <div class="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5 truncate">
                <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
                <span class="truncate">${escapeSafe(displayName)}</span>
              </div>
              <div class="text-[10.5px] text-emerald-700 truncate">${escapeSafe(email)} · ${escapeSafe(lastTxt)}</div>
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

    const cfgJsonPreview = cfg && cfg.source === 'local' ? JSON.stringify({
      apiKey: cfg.apiKey,
      authDomain: cfg.authDomain,
      databaseURL: cfg.databaseURL,
      projectId: cfg.projectId,
      appId: cfg.appId || '',
    }, null, 2) : '';

    container.innerHTML = `
      <div class="space-y-2.5">
        <p class="text-[11px] text-slate-500 leading-relaxed">
          Đăng nhập cùng 1 tài khoản Google trên Laptop &amp; Điện thoại để <strong>tự động đồng bộ 2 chiều Realtime</strong> toàn bộ TKB, Kanban, Nhật ký, Tài chính, Sức khỏe.
        </p>

        ${
          cfg
            ? `<button type="button" onclick="signInFirebaseGoogle()"
                class="w-full min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition">
                <i data-lucide="log-in" class="w-4 h-4"></i>
                <span>Đăng nhập bằng Google (Đồng bộ 2 chiều)</span>
              </button>`
            : `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-semibold">
                Chưa kết nối Firebase Project. Dán cấu hình <code>firebaseConfig</code> miễn phí bên dưới (hoặc dán sẵn vào <code>js/cloud-sync.js</code> để bạn bè dùng 1 chạm).
              </div>`
        }

        <details ${!cfg ? 'open' : ''} class="rounded-xl border border-slate-200/80 bg-white p-2.5">
          <summary class="text-[11px] font-bold text-slate-700 cursor-pointer select-none">
            ⚙️ Cấu hình Firebase Realtime DB ${cfg ? '(Đã kết nối)' : '(Thiết lập 1 lần)'}
          </summary>
          <div class="mt-2 space-y-2">
            <textarea id="firebaseConfigInput" rows="4"
              placeholder='Dán nguyên đoạn firebaseConfig từ Firebase Console...'
              class="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-[11px] font-mono text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30">${escapeSafe(
                cfgJsonPreview
              )}</textarea>
            <input type="text" id="firebaseDbUrlInput" value="${escapeSafe(cfg && cfg.databaseURL ? cfg.databaseURL : '')}"
              placeholder="Database URL (trong Build → Realtime Database, VD: https://...firebasedatabase.app)"
              class="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-[11px] font-mono text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
            <div class="flex items-center justify-between gap-2">
              <button type="button" onclick="saveFirebaseConfigFromInput()"
                class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold transition">
                Lưu cấu hình Firebase
              </button>
              ${
                cfg && cfg.source === 'local'
                  ? `<button type="button" onclick="clearFirebaseConfig()" class="text-[11px] font-semibold text-rose-500 hover:underline">Xóa cấu hình</button>`
                  : `<a href="https://console.firebase.google.com/" target="_blank" rel="noopener noreferrer" class="text-[11px] font-bold text-blue-600 hover:underline">Mở Firebase Console →</a>`
              }
            </div>
          </div>
        </details>

        <div id="firebaseSyncStatusBox" class="hidden"></div>
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  // Auto-resume existing Firebase session silently on page load if configured
  function bootFirebaseCloudSyncIfConfigured() {
    if (!getEffectiveFirebaseConfig()) return;
    ensureFirebaseInitialized().catch(() => {});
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

  if (document.readyState === 'complete') {
    setTimeout(bootFirebaseCloudSyncIfConfigured, 600);
  } else {
    window.addEventListener('load', () => setTimeout(bootFirebaseCloudSyncIfConfigured, 600));
  }
})();
