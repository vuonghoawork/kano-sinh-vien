// ============================================================================
// KANO SINH VIÊN — PERSISTENT STORAGE & INDEXEDDB UPGRADE ENGINE
// - Tự động xin quyền lưu trữ bền vững (navigator.storage.persist())
// - Đồng bộ & nâng cấp toàn bộ khóa `kano_sv_*` lên IndexedDB (hỗ trợ >5MB tới vài GB)
// - Giữ giao diện đọc/ghi đồng bộ qua RAM cache, tự động vượt giới hạn 5MB của localStorage
// ============================================================================

(function initKanoStorageEngine() {
  const DB_NAME = 'KanoSinhVienDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'kv_store';
  const KEY_PREFIX = 'kano_sv_';
  const PENDING_MIRROR_PREFIX = 'kano:storage-pending:';

  const memoryCache = new Map();
  let dbInstance = null;

  const status = {
    idbSupported: typeof indexedDB !== 'undefined',
    idbReady: false,
    persisted: false,
    persistSupported: Boolean(navigator.storage && typeof navigator.storage.persist === 'function'),
    usageBytes: 0,
    quotaBytes: 0,
    localStorageOverflow: false,
    syncedKeys: 0,
  };
  window.kanoStorageStatus = status;

  const nativeLocalStorage = window.localStorage;
  const origGetItem = Storage.prototype.getItem;
  const origSetItem = Storage.prototype.setItem;
  const origRemoveItem = Storage.prototype.removeItem;

  function isAppKey(key) {
    return typeof key === 'string' && key.startsWith(KEY_PREFIX);
  }

  function openIdb() {
    return new Promise((resolve, reject) => {
      if (!status.idbSupported) return resolve(null);
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = (e) => resolve(e.target.result);
        req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
      } catch (err) {
        reject(err);
      }
    });
  }

  function idbGetAllEntries(db) {
    return new Promise((resolve) => {
      if (!db) return resolve([]);
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const entries = [];
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            entries.push([String(cursor.key), String(cursor.value)]);
            cursor.continue();
          } else {
            resolve(entries);
          }
        };
        cursorReq.onerror = () => resolve(entries);
      } catch (err) {
        resolve([]);
      }
    });
  }

  function idbPut(key, value, onCommit) {
    if (!dbInstance) return;
    try {
      const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(String(value), key);
      if (onCommit) tx.oncomplete = onCommit;
    } catch (err) {
      // Ignore background IDB write error
    }
  }

  function idbDelete(key, onCommit) {
    if (!dbInstance) return;
    try {
      const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      if (onCommit) tx.oncomplete = onCommit;
    } catch (err) {
      // Ignore background IDB delete error
    }
  }

  // Keep the synchronous mirror authoritative until IndexedDB commits the same change.
  function markPendingMirror(key) {
    const marker = PENDING_MIRROR_PREFIX + key;
    const revision = `${Date.now()}-${Math.random()}`;
    try { origSetItem.call(nativeLocalStorage, marker, revision); } catch (_) { return null; }
    return () => {
      if (origGetItem.call(nativeLocalStorage, marker) === revision) origRemoveItem.call(nativeLocalStorage, marker);
    };
  }

  // Transparently intercept localStorage for `kano_sv_*` keys so ALL modules gain IndexedDB >5MB capacity
  Storage.prototype.getItem = function patchedGetItem(key) {
    if (this === nativeLocalStorage && isAppKey(key) && memoryCache.has(key)) {
      return memoryCache.get(key);
    }
    return origGetItem.call(this, key);
  };

  Storage.prototype.setItem = function patchedSetItem(key, value) {
    const strVal = String(value);
    if (this === nativeLocalStorage && isAppKey(key)) {
      memoryCache.set(key, strVal);
      status.syncedKeys = memoryCache.size;
      let onCommit;
      try {
        origSetItem.call(this, key, strVal);
        onCommit = markPendingMirror(key);
      } catch (quotaErr) {
        // Data exceeded 5MB localStorage limit — safely stored in IndexedDB + RAM cache!
        status.localStorageOverflow = true;
        const previousMirror = origGetItem.call(this, key);
        const marker = origGetItem.call(this, PENDING_MIRROR_PREFIX + key);
        onCommit = () => {
          if (memoryCache.get(key) !== strVal || origGetItem.call(this, key) !== previousMirror ||
            origGetItem.call(this, PENDING_MIRROR_PREFIX + key) !== marker) return;
          origRemoveItem.call(this, key);
          origRemoveItem.call(this, PENDING_MIRROR_PREFIX + key);
        };
      }
      idbPut(key, strVal, onCommit);
      return;
    }
    return origSetItem.call(this, key, strVal);
  };

  Storage.prototype.removeItem = function patchedRemoveItem(key) {
    if (this === nativeLocalStorage && isAppKey(key)) {
      memoryCache.delete(key);
      status.syncedKeys = memoryCache.size;
      let onCommit;
      try {
        origRemoveItem.call(this, key);
        onCommit = markPendingMirror(key);
      } catch (err) {}
      idbDelete(key, onCommit);
      return;
    }
    return origRemoveItem.call(this, key);
  };

  function formatStorageBytes(bytes) {
    const b = Math.max(0, Number(bytes) || 0);
    if (b >= 1024 * 1024 * 1024) return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
    if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${b} B`;
  }

  async function refreshStorageEstimate() {
    try {
      if (navigator.storage && typeof navigator.storage.persisted === 'function') {
        status.persisted = await navigator.storage.persisted();
        // Automatically retry requesting persistent storage silently if not yet granted
        if (!status.persisted && typeof navigator.storage.persist === 'function') {
          status.persisted = Boolean(await navigator.storage.persist());
        }
      }
      if (navigator.storage && typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        status.usageBytes = est.usage || 0;
        status.quotaBytes = est.quota || 0;
      }
    } catch (err) {
      // Ignore storage API errors
    }
    renderStorageHealthPanel();
  }

  async function requestPersistentStorage(showFeedback = false) {
    if (!navigator.storage || typeof navigator.storage.persist !== 'function') {
      status.persistSupported = false;
      renderStorageHealthPanel();
      if (showFeedback && typeof showToast === 'function') {
        showToast('Trình duyệt hiện tại không hỗ trợ API Persistent Storage');
      }
      return false;
    }
    try {
      let already = false;
      if (typeof navigator.storage.persisted === 'function') {
        already = await navigator.storage.persisted();
      }
      const granted = already || (await navigator.storage.persist());
      status.persisted = Boolean(granted);
      await refreshStorageEstimate();
      if (showFeedback && typeof showToast === 'function') {
        showToast(
          granted
            ? 'Đã bật Lưu trữ bền vững (Persistent Storage)!'
            : 'Trình duyệt tạm chưa cấp quyền bền vững (cài PWA lên màn hình chính để ưu tiên cao nhất)'
        );
      }
      return status.persisted;
    } catch (err) {
      return false;
    }
  }

  function renderStorageHealthPanel() {
    const el = document.getElementById('storageHealthPanel');
    if (!el) return;

    const usageStr = formatStorageBytes(status.usageBytes);
    const quotaStr = status.quotaBytes > 0 ? formatStorageBytes(status.quotaBytes) : 'Mở rộng (IDB)';
    const persistBadge = status.persisted
      ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800">Đã bật bền vững</span>'
      : '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800">Chế độ chuẩn</span>';
    const idbBadge = status.idbReady
      ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-100 text-blue-800">IndexedDB Active</span>'
      : '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-200 text-slate-700">LocalStorage</span>';

    el.innerHTML = `
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <span class="text-xs font-bold text-slate-800">Bộ nhớ ứng dụng &amp; Bảo vệ dữ liệu</span>
        <div class="flex items-center gap-1.5 flex-wrap">
          ${idbBadge}
          ${persistBadge}
        </div>
      </div>
      <div class="text-[11px] text-slate-500 mt-1.5 space-y-1">
        <div>Đang dùng: <strong class="text-slate-700">${usageStr}</strong> / <strong class="text-slate-700">${quotaStr}</strong>${status.localStorageOverflow ? ' · <span class="text-blue-600 font-bold">Đã tự động chuyển kho lớn &gt;5MB</span>' : ''}</div>
        ${
          !status.persisted && status.persistSupported
            ? '<div class="text-[10px] text-slate-400">Cài ứng dụng (PWA) hoặc lưu dấu trang để trình duyệt tự bật chế độ bảo vệ bền vững.</div>'
            : ''
        }
      </div>
    `;
  }

  async function hydrateFromIndexedDB() {
    try {
      dbInstance = await openIdb();
      if (!dbInstance) return;
      status.idbReady = true;

      const idbEntries = await idbGetAllEntries(dbInstance);
      const pendingKeys = [];
      for (let i = 0; i < nativeLocalStorage.length; i++) {
        const key = nativeLocalStorage.key(i);
        if (key?.startsWith(PENDING_MIRROR_PREFIX)) pendingKeys.push(key);
      }
      const pendingMarkers = new Set(pendingKeys);
      idbEntries.forEach(([k, v]) => {
        if (isAppKey(k) && !pendingMarkers.has(PENDING_MIRROR_PREFIX + k) && !memoryCache.has(k)) {
          memoryCache.set(k, v);
        }
      });
      for (const marker of pendingKeys) {
        const key = marker.slice(PENDING_MIRROR_PREFIX.length);
        const revision = origGetItem.call(nativeLocalStorage, marker);
        const value = origGetItem.call(nativeLocalStorage, key);
        const onCommit = () => {
          if (origGetItem.call(nativeLocalStorage, marker) === revision) origRemoveItem.call(nativeLocalStorage, marker);
        };
        if (value === null) {
          memoryCache.delete(key);
          idbDelete(key, onCommit);
        } else {
          memoryCache.set(key, value);
          idbPut(key, value, onCommit);
        }
      }

      // 2. Migrate any existing localStorage `kano_sv_*` keys not yet in IndexedDB
      try {
        for (let i = 0; i < nativeLocalStorage.length; i++) {
          const k = nativeLocalStorage.key(i);
          if (!isAppKey(k)) continue;
          const lsVal = origGetItem.call(nativeLocalStorage, k);
          if (lsVal !== null && !memoryCache.has(k)) {
            memoryCache.set(k, lsVal);
            idbPut(k, lsVal);
          }
        }
      } catch (err) {
        // Ignore localStorage enumeration errors
      }

      status.syncedKeys = memoryCache.size;
    } catch (err) {
      status.idbReady = false;
    } finally {
      // Request persistent storage & storage estimate in background
      requestPersistentStorage(false);
    }
  }

  // Automatically re-request persistent storage right after the user installs the PWA
  window.addEventListener('appinstalled', () => {
    requestPersistentStorage(false);
  });

  // Expose globally with a safe 600ms startup timeout so app never stalls on restricted browsers
  const hydratePromise = hydrateFromIndexedDB();
  window.kanoStorageReady = Promise.race([
    hydratePromise,
    new Promise((resolve) => setTimeout(resolve, 600)),
  ]);
  window.requestKanoPersistentStorage = requestPersistentStorage;
  window.refreshKanoStoragePanel = refreshStorageEstimate;
})();
