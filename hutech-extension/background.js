// ============================================================================
// KANO SINH VIÊN — HUTECH TIMETABLE SYNC EXTENSION (BACKGROUND SERVICE WORKER)
// ============================================================================

const DEFAULT_KANO_URL = 'https://vuonghoawork.github.io/kano-sinh-vien';

function encodePayloadBase64(obj) {
  const json = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getKanoAppUrl() {
  try {
    const res = await chrome.storage.local.get(['kanoAppUrl']);
    const raw = (res.kanoAppUrl || DEFAULT_KANO_URL).trim();
    return raw.replace(/\/+$/, '') || DEFAULT_KANO_URL;
  } catch (err) {
    return DEFAULT_KANO_URL;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'SYNC_HUTECH_TKB_TO_KANO') return;

  (async () => {
    try {
      const payload = msg.payload;
      const baseUrl = await getKanoAppUrl();

      // Store pending payload so any open/new Kano tab receives it via content-kano.js
      const count =
        payload.mode === 'semester' && Array.isArray(payload.semesterRows)
          ? payload.semesterRows.length
          : payload.weeks && typeof payload.weeks === 'object'
          ? Object.values(payload.weeks).reduce((sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0), 0)
          : Array.isArray(payload.items)
          ? payload.items.length
          : 0;
      const metaLabel = payload.semesterLabel || payload.weekLabel || '';

      await chrome.storage.local.set({
        kano_pending_hutech_tkb: payload,
        kano_last_sync_meta: {
          syncedAt: payload.syncedAt,
          count,
          weekLabel: metaLabel,
        },
      });

      // Check if a Kano Sinh Vien tab is already open on the target URL
      const cleanBase = baseUrl.replace(/#.*$/, '');
      const buildImportUrl = (hashData) =>
        /\.html?$/i.test(cleanBase)
          ? `${cleanBase}#import-tkb=${hashData}`
          : `${cleanBase.replace(/\/+$/, '')}/#import-tkb=${hashData}`;

      const allTabs = await chrome.tabs.query({});
      const existingTab = allTabs.find(
        (t) => typeof t.url === 'string' && t.url.split('#')[0].replace(/\/+$/, '') === cleanBase.replace(/\/+$/, '')
      );

      if (existingTab && existingTab.id) {
        await chrome.tabs.update(existingTab.id, { active: true });
        if (existingTab.windowId) {
          await chrome.windows.update(existingTab.windowId, { focused: true });
        }
        // Trigger direct delivery to the already-open tab
        try {
          await chrome.tabs.sendMessage(existingTab.id, {
            type: 'DELIVER_TKB_NOW',
            payload,
          });
        } catch (err) {
          // Fallback via URL hash (works even without content script on file:///)
          const hashData = encodePayloadBase64(payload);
          await chrome.tabs.update(existingTab.id, {
            url: buildImportUrl(hashData),
          });
        }
      } else {
        const hashData = encodePayloadBase64(payload);
        await chrome.tabs.create({
          url: buildImportUrl(hashData),
        });
      }

      sendResponse({ ok: true });
    } catch (err) {
      sendResponse({ ok: false, error: String(err && err.message ? err.message : err) });
    }
  })();

  return true; // keep async message channel open
});
