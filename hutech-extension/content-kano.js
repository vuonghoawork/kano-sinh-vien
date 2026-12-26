// ============================================================================
// KANO SINH VIÊN — BRIDGE CONTENT SCRIPT (runs on Kano Sinh Viên web/app)
// Delivers pending HUTECH timetable payloads directly into the Kano web app
// ============================================================================

(function initKanoBridge() {
  function isValidPayload(payload) {
    if (!payload || typeof payload !== 'object') return false;
    if (payload.mode === 'tuition' && Array.isArray(payload.rows) && payload.rows.length > 0) {
      return true;
    }
    if ((payload.mode === 'grades' || payload.mode === 'exams') && payload.semesters && typeof payload.semesters === 'object' && Object.keys(payload.semesters).length > 0) {
      return true;
    }
    if (payload.mode === 'semester' && Array.isArray(payload.semesterRows) && payload.semesterRows.length > 0) {
      return true;
    }
    if (payload.weeks && typeof payload.weeks === 'object' && !Array.isArray(payload.weeks) && Object.keys(payload.weeks).length > 0) {
      return true;
    }
    return Array.isArray(payload.items) && payload.items.length > 0;
  }

  let lastDeliveredFingerprints = new Set();

  function getPayloadFingerprint(payload) {
    try {
      return `${payload?.mode || 'tkb'}:${payload?.syncedAt || ''}:${JSON.stringify(payload).length}`;
    } catch (_) {
      return String(Date.now());
    }
  }

  function deliverPayload(payload) {
    if (!isValidPayload(payload)) return false;
    const fp = getPayloadFingerprint(payload);
    if (lastDeliveredFingerprints.has(fp)) return false;
    lastDeliveredFingerprints.add(fp);
    if (lastDeliveredFingerprints.size > 30) {
      lastDeliveredFingerprints = new Set(Array.from(lastDeliveredFingerprints).slice(-15));
    }
    window.postMessage(
      {
        type:
          payload.mode === 'tuition'
            ? 'KANO_IMPORT_TUITION'
            : payload.mode === 'exams'
            ? 'KANO_IMPORT_EXAMS'
            : payload.mode === 'grades'
            ? 'KANO_IMPORT_GRADES'
            : 'KANO_IMPORT_TIMETABLE',
        payload,
      },
      '*'
    );
    return true;
  }

  async function flushPendingPayloads() {
    try {
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
      const res = await chrome.storage.local.get(['kano_pending_hutech_map', 'kano_pending_hutech_tkb']);
      const map = res && res.kano_pending_hutech_map && typeof res.kano_pending_hutech_map === 'object'
        ? res.kano_pending_hutech_map
        : null;
      let deliveredAny = false;
      if (map) {
        for (const key of ['tkb', 'exams', 'grades', 'tuition']) {
          if (map[key]) {
            deliverPayload(map[key]);
            deliveredAny = true;
          }
        }
      }
      if (!deliveredAny && res && res.kano_pending_hutech_tkb) {
        deliverPayload(res.kano_pending_hutech_tkb);
        deliveredAny = true;
      }
      if (deliveredAny) {
        await chrome.storage.local.remove(['kano_pending_hutech_map', 'kano_pending_hutech_tkb']);
      }
    } catch (err) {
      // Ignore storage errors
    }
  }

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (msg && msg.type === 'DELIVER_TKB_NOW' && msg.payload) {
        deliverPayload(msg.payload);
        if (chrome.storage && chrome.storage.local) {
          chrome.storage.local.get(['kano_pending_hutech_map']).then((res) => {
            const map = res && res.kano_pending_hutech_map ? Object.assign({}, res.kano_pending_hutech_map) : {};
            if (msg.slotKey && map[msg.slotKey]) delete map[msg.slotKey];
            const remainingKeys = Object.keys(map);
            if (remainingKeys.length === 0) {
              chrome.storage.local.remove(['kano_pending_hutech_map', 'kano_pending_hutech_tkb']).catch(() => {});
            } else {
              chrome.storage.local.set({ kano_pending_hutech_map: map }).catch(() => {});
            }
          }).catch(() => {});
        }
        sendResponse({ ok: true });
      }
    });
  }

  // Also automatically deliver as soon as the user switches back to the Kano tab
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) flushPendingPayloads();
  });
  window.addEventListener('focus', () => flushPendingPayloads());

  if (document.readyState === 'complete') {
    setTimeout(flushPendingPayloads, 350);
  } else {
    window.addEventListener('load', () => setTimeout(flushPendingPayloads, 350));
  }
})();
