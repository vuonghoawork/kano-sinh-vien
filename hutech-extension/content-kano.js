// ============================================================================
// KANO SINH VIÊN — BRIDGE CONTENT SCRIPT (runs on Kano Sinh Viên web/app)
// Delivers pending HUTECH timetable payloads directly into the Kano web app
// ============================================================================

(function initKanoBridge() {
  function deliverPayload(payload) {
    if (!payload || !Array.isArray(payload.items) || payload.items.length === 0) return;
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
      const res = await chrome.storage.local.get(['kano_pending_hutech_tkb']);
      if (res && res.kano_pending_hutech_tkb) {
        deliverPayload(res.kano_pending_hutech_tkb);
        await chrome.storage.local.remove(['kano_pending_hutech_tkb']);
      }
    } catch (err) {
      // Ignore storage errors
    }
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === 'DELIVER_TKB_NOW' && msg.payload) {
      deliverPayload(msg.payload);
      chrome.storage.local.remove(['kano_pending_hutech_tkb']).catch(() => {});
      sendResponse({ ok: true });
    }
  });

  if (document.readyState === 'complete') {
    setTimeout(checkPendingOnLoad, 350);
  } else {
    window.addEventListener('load', () => setTimeout(checkPendingOnLoad, 350));
  }
})();
