// ============================================================================
// KANO SINH VIÊN — BRIDGE CONTENT SCRIPT (runs on Kano Sinh Viên web/app)
// Delivers pending HUTECH timetable payloads directly into the Kano web app
// ============================================================================

(function initKanoBridge() {
  function isValidTimetablePayload(payload) {
    if (!payload || typeof payload !== 'object') return false;
    if (payload.mode === 'semester' && Array.isArray(payload.semesterRows) && payload.semesterRows.length > 0) {
      return true;
    }
    if (payload.weeks && typeof payload.weeks === 'object' && !Array.isArray(payload.weeks) && Object.keys(payload.weeks).length > 0) {
      return true;
    }
    return Array.isArray(payload.items) && payload.items.length > 0;
  }

  function deliverPayload(payload) {
    if (!isValidTimetablePayload(payload)) return;
    window.postMessage(
      {
        type: 'KANO_IMPORT_TIMETABLE',
        payload,
      },
      '*'
    );
  }

  async function checkPendingOnLoad() {
    try {
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
      const res = await chrome.storage.local.get(['kano_pending_hutech_tkb']);
      if (res && res.kano_pending_hutech_tkb) {
        deliverPayload(res.kano_pending_hutech_tkb);
        await chrome.storage.local.remove(['kano_pending_hutech_tkb']);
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
          chrome.storage.local.remove(['kano_pending_hutech_tkb']).catch(() => {});
        }
        sendResponse({ ok: true });
      }
    });
  }

  if (document.readyState === 'complete') {
    setTimeout(checkPendingOnLoad, 350);
  } else {
    window.addEventListener('load', () => setTimeout(checkPendingOnLoad, 350));
  }
})();
