// ============================================================================
// KANO SINH VIÊN — HUTECH PAGE-WORLD API ENGINE (MAIN WORLD, document_start)
// - Passively observes HUTECH's LayTKBDaHocKyTheoTuan endpoint & in-memory auth
//   header (never persisted to disk or sent outside the page).
// - On user click, fetches multiple weeks directly from HUTECH API in <1s.
// ============================================================================

(function initHutechApiObserver() {
  if (window.__KANO_HUTECH_API_HOOKED__) return;
  window.__KANO_HUTECH_API_HOOKED__ = true;

  const HUTECH_TKB_ENDPOINT = 'https://apisvhvdt.hutech.edu.vn/api/thoikhoabieu/LayTKBDaHocKyTheoTuan';
  let inMemoryAuthHeader = ''; // Kept strictly in RAM for this tab only
  let origFetchRef = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;

  function looksLikeTimetableUrl(url) {
    const u = String(url || '').toLowerCase();
    return /thoikhoabieu|laytkb|tkb|schedule|timetable/i.test(u);
  }

  function extractAuthFromHeaders(headers) {
    if (!headers) return '';
    try {
      if (typeof headers.get === 'function') {
        return headers.get('authorization') || headers.get('Authorization') || '';
      }
      if (Array.isArray(headers)) {
        const pair = headers.find(([k]) => String(k).toLowerCase() === 'authorization');
        return pair ? String(pair[1] || '') : '';
      }
      if (typeof headers === 'object') {
        for (const k of Object.keys(headers)) {
          if (k.toLowerCase() === 'authorization') return String(headers[k] || '');
        }
      }
    } catch (e) {}
    return '';
  }

  function tryGrabTokenFromStorage() {
    if (inMemoryAuthHeader) return inMemoryAuthHeader;
    try {
      for (const store of [window.localStorage, window.sessionStorage]) {
        if (!store) continue;
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          const v = store.getItem(k) || '';
          if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(v.trim())) {
            inMemoryAuthHeader = 'Bearer ' + v.trim();
            return inMemoryAuthHeader;
          }
          if (v.includes('eyJ')) {
            const m = v.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
            if (m) {
              inMemoryAuthHeader = 'Bearer ' + m[0];
              return inMemoryAuthHeader;
            }
          }
        }
      }
    } catch (e) {}
    return '';
  }

  function emitApiCapture(url, data) {
    if (!looksLikeTimetableUrl(url)) return;
    try {
      window.postMessage(
        {
          type: 'KANO_HUTECH_API_CAPTURED',
          url: String(url || ''),
          hasAuth: Boolean(inMemoryAuthHeader || tryGrabTokenFromStorage()),
          capturedAt: Date.now(),
          data,
        },
        '*'
      );
    } catch (e) {}
  }

  // 1. Observe window.fetch passively
  if (typeof window.fetch === 'function') {
    const origFetch = window.fetch;
    origFetchRef = origFetch.bind(window);
    window.fetch = function kanoObservedFetch(input, init) {
      const reqUrl = typeof input === 'string' ? input : (input && input.url) || '';
      const auth =
        extractAuthFromHeaders(init && init.headers) ||
        extractAuthFromHeaders(input && input.headers);
      if (auth && /hutech\.edu\.vn/i.test(reqUrl)) {
        inMemoryAuthHeader = auth;
      }
      const promise = origFetch.apply(this, arguments);
      promise
        .then((res) => {
          if (looksLikeTimetableUrl(reqUrl)) {
            res
              .clone()
              .json()
              .then((json) => emitApiCapture(reqUrl, json))
              .catch(() => {});
          }
        })
        .catch(() => {});
      return promise;
    };
  }

  // 2. Observe XMLHttpRequest passively
  if (typeof XMLHttpRequest !== 'undefined') {
    const origOpen = XMLHttpRequest.prototype.open;
    const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
    const origSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function kanoObservedOpen(method, url) {
      this.__kanoUrl = String(url || '');
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.setRequestHeader = function kanoObservedHeader(name, value) {
      if (
        String(name || '').toLowerCase() === 'authorization' &&
        value &&
        /hutech\.edu\.vn/i.test(this.__kanoUrl || '')
      ) {
        inMemoryAuthHeader = String(value);
      }
      return origSetHeader.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function kanoObservedSend() {
      this.addEventListener('load', function () {
        try {
          const url = this.__kanoUrl || this.responseURL || '';
          if (!looksLikeTimetableUrl(url)) return;
          const txt = typeof this.responseText === 'string' ? this.responseText : '';
          if (!txt || (txt[0] !== '{' && txt[0] !== '[')) return;
          emitApiCapture(url, JSON.parse(txt));
        } catch (e) {}
      });
      return origSend.apply(this, arguments);
    };
  }

  // 3. Direct multi-week fetch handler triggered by content-hutech.js
  window.addEventListener('message', async (event) => {
    if (!event || !event.data || event.data.type !== 'KANO_FETCH_HUTECH_WEEKS') return;
    const reqId = event.data.reqId;
    const weekRanges = Array.isArray(event.data.weekRanges) ? event.data.weekRanges : [];
    const auth = inMemoryAuthHeader || tryGrabTokenFromStorage();

    if (!auth || !origFetchRef || weekRanges.length === 0) {
      window.postMessage(
        {
          type: 'KANO_FETCH_HUTECH_WEEKS_RESULT',
          reqId,
          ok: false,
          reason: !auth ? 'NO_AUTH' : 'NO_RANGES',
          results: [],
        },
        '*'
      );
      return;
    }

    try {
      const results = await Promise.all(
        weekRanges.map(async (w) => {
          const url = `${HUTECH_TKB_ENDPOINT}?timestamp=${Date.now()}&ngayBD=${encodeURIComponent(w.ngayBD)}&ngayKT=${encodeURIComponent(w.ngayKT)}`;
          try {
            const res = await origFetchRef(url, {
              method: 'GET',
              headers: {
                accept: 'application/json, text/plain, */*',
                authorization: auth,
              },
            });
            if (!res.ok) return { weekStart: w.weekStart, ok: false, data: null };
            const json = await res.json();
            return { weekStart: w.weekStart, ok: true, data: json };
          } catch (err) {
            return { weekStart: w.weekStart, ok: false, data: null };
          }
        })
      );

      window.postMessage(
        {
          type: 'KANO_FETCH_HUTECH_WEEKS_RESULT',
          reqId,
          ok: true,
          results,
        },
        '*'
      );
    } catch (err) {
      window.postMessage(
        {
          type: 'KANO_FETCH_HUTECH_WEEKS_RESULT',
          reqId,
          ok: false,
          reason: String(err && err.message ? err.message : err),
          results: [],
        },
        '*'
      );
    }
  });
})();
