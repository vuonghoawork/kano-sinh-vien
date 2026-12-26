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

function normalizeKanoUrl(rawUrl) {
  let u = String(rawUrl || '').trim();
  if (!u) return DEFAULT_KANO_URL;
  if (!/^(https?:\/\/|file:\/\/\/)/i.test(u)) {
    if (/^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u)) {
      u = 'http://' + u;
    } else if (/^[a-zA-Z]:[\\/]/.test(u)) {
      u = 'file:///' + u.replace(/\\/g, '/');
    } else {
      u = 'https://' + u;
    }
  }
  return u.replace(/\/+$/, '') || DEFAULT_KANO_URL;
}

function canonicalUrlForMatch(u) {
  return String(u || '')
    .split('#')[0]
    .split('?')[0]
    .replace(/\/index\.html?$/i, '')
    .replace(/\/+$/, '')
    .toLowerCase();
}

async function getKanoAppUrl() {
  try {
    const res = await chrome.storage.local.get(['kanoAppUrl']);
    return normalizeKanoUrl(res.kanoAppUrl || DEFAULT_KANO_URL);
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
      const isGrades = payload && payload.mode === 'grades';
      const isExams = payload && payload.mode === 'exams';
      const isTuition = payload && payload.mode === 'tuition';
      const count = isTuition
        ? (Array.isArray(payload.rows) ? payload.rows.length : 0)
        : isGrades || isExams
        ? Object.values(payload.semesters || {}).reduce(
            (sum, sem) => sum + (sem && Array.isArray(sem.rows) ? sem.rows.length : 0),
            0
          )
        : payload.mode === 'semester' && Array.isArray(payload.semesterRows)
        ? payload.semesterRows.length
        : payload.weeks && typeof payload.weeks === 'object'
        ? Object.values(payload.weeks).reduce((sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0), 0)
        : Array.isArray(payload.items)
        ? payload.items.length
        : 0;
      const metaLabel = isTuition
        ? `Học phí (${count} học kỳ/đợt)`
        : isExams
        ? `Lịch thi (${payload.activeSemester || 'HUTECH'})`
        : isGrades
        ? `Bảng điểm (${payload.activeSemester || 'HUTECH'})`
        : payload.semesterLabel || payload.weekLabel || '';

      const silent = Boolean(msg.silent);
      const slotKey = isTuition ? 'tuition' : isExams ? 'exams' : isGrades ? 'grades' : 'tkb';
      const prevStore = await chrome.storage.local.get(['kano_pending_hutech_map']).catch(() => ({}));
      const nextMap = Object.assign({}, prevStore.kano_pending_hutech_map || {});
      nextMap[slotKey] = payload;

      await chrome.storage.local.set({
        kano_pending_hutech_tkb: payload,
        kano_pending_hutech_map: nextMap,
        kano_last_sync_meta: {
          syncedAt: payload.syncedAt,
          count,
          weekLabel: metaLabel,
        },
      });

      // Check if a Kano Sinh Vien tab is already open on the target URL
      const cleanBase = baseUrl.replace(/#.*$/, '');
      const isFileUrl = /^file:\/\//i.test(cleanBase);
      const hashPrefix = isTuition ? '#import-tuition=' : isExams ? '#import-exams=' : isGrades ? '#import-grades=' : '#import-tkb=';
      const cleanTabHash = isTuition ? '#timetable' : isExams ? '#exams' : isGrades ? '#grades' : '';
      const buildImportUrl = (hashData) =>
        /\.html?$/i.test(cleanBase)
          ? `${cleanBase}${hashPrefix}${hashData}`
          : `${cleanBase.replace(/\/+$/, '')}/${hashPrefix}${hashData}`;
      const buildCleanOpenUrl = () =>
        /\.html?$/i.test(cleanBase)
          ? `${cleanBase}${cleanTabHash}`
          : `${cleanBase.replace(/\/+$/, '')}/${cleanTabHash}`;

      const targetCanon = canonicalUrlForMatch(cleanBase);
      const allTabs = await chrome.tabs.query({});
      const kanoTabs = allTabs.filter(
        (t) =>
          typeof t.url === 'string' &&
          (canonicalUrlForMatch(t.url) === targetCanon ||
            /vuonghoawork\.github\.io\/kano-sinh-vien/i.test(t.url) ||
            /kanosinhvien\.pages\.dev/i.test(t.url))
      );
      const existingTab = kanoTabs[0];

      if (silent) {
        // Silent auto-sync: push directly to any open Kano tab without stealing focus or opening new tabs.
        // If no Kano tab is open yet, it stays safely queued in chrome.storage.local until Kano is opened/focused.
        let deliveredToAny = false;
        for (const tab of kanoTabs) {
          if (!tab.id) continue;
          try {
            await chrome.tabs.sendMessage(tab.id, {
              type: 'DELIVER_TKB_NOW',
              payload,
              slotKey,
            });
            deliveredToAny = true;
          } catch (_) {}
        }
        sendResponse({ ok: true, delivered: deliveredToAny, queued: !deliveredToAny });
        return;
      }

      if (existingTab && existingTab.id) {
        try {
          await chrome.tabs.update(existingTab.id, { active: true });
        } catch (e) {}
        if (existingTab.windowId) {
          try {
            await chrome.windows.update(existingTab.windowId, { focused: true });
          } catch (e) {}
        }
        // Trigger direct delivery to the already-open tab
        try {
          await chrome.tabs.sendMessage(existingTab.id, {
            type: 'DELIVER_TKB_NOW',
            payload,
            slotKey,
          });
        } catch (err) {
          // Content script wasn't active yet on this tab: use hash for small/file:// payloads, or reload for large http/https payloads (content-kano.js reads chrome.storage.local on load)
          const hashData = encodePayloadBase64(payload);
          if (isFileUrl || hashData.length <= 6000) {
            await chrome.tabs.update(existingTab.id, {
              url: buildImportUrl(hashData),
            });
          } else {
            await chrome.tabs.reload(existingTab.id);
          }
        }
      } else {
        const hashData = encodePayloadBase64(payload);
        const openUrl = isFileUrl || hashData.length <= 6000 ? buildImportUrl(hashData) : buildCleanOpenUrl();
        await chrome.tabs.create({ url: openUrl });
      }

      sendResponse({ ok: true, delivered: true });
    } catch (err) {
      sendResponse({ ok: false, error: String(err && err.message ? err.message : err) });
    }
  })();

  return true; // keep async message channel open
});
