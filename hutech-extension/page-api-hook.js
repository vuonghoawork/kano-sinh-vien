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
  const HUTECH_GRADES_ENDPOINT = 'https://apisvhvdt.hutech.edu.vn/api/sinhvien/bangdiemsinhvien';
  const HUTECH_EXAMS_ENDPOINT = 'https://apisvhvdt.hutech.edu.vn/api/lichthi/LichThiSinhVien';
  const HUTECH_TUITION_ENDPOINT = 'https://apisvhvdt.hutech.edu.vn/api/SinhVien/LayDSHocPhiTheoHocKy';
  let inMemoryAuthHeader = ''; // Kept strictly in RAM for this tab only
  let origFetchRef = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;

  function looksLikeTimetableUrl(url) {
    const u = String(url || '').toLowerCase();
    return /thoikhoabieu|laytkb|tkb|schedule|timetable/i.test(u);
  }

  function looksLikeGradesUrl(url) {
    const u = String(url || '').toLowerCase();
    return /bangdiemsinhvien|bangdiem|diem-sinh-vien/i.test(u);
  }

  function looksLikeExamsUrl(url) {
    const u = String(url || '').toLowerCase();
    return /lichthisinhvien|\/lichthi\//i.test(u);
  }

  function looksLikeTuitionUrl(url) {
    const u = String(url || '').toLowerCase();
    return /laydshocphitheohocky|layhockyhocphi|hocphi/i.test(u) && !/kiemtraxemhocphi/i.test(u);
  }

  function looksLikeSemesterListUrl(url) {
    const u = String(url || '').toLowerCase();
    return /hocky|hoc-ky|namhoc|nam-hoc|dshk|danhsachhocky/i.test(u);
  }

  const capturedSemesterList = []; // [{ ma_hoc_ky, ten_hoc_ky }]

  function rememberSemestersFromJson(json) {
    try {
      const arr = Array.isArray(json)
        ? json
        : json && Array.isArray(json.data)
        ? json.data
        : null;
      if (!arr || arr.length === 0) return;
      arr.forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const ma = item.ma_hoc_ky || item.maHK || item.maHocKy;
        if (!ma) return;
        const code = String(ma).trim();
        const label = String(item.ten_hoc_ky || item.tenHK || item.tenHocKy || '').trim();
        if (code && !capturedSemesterList.some((x) => x.ma_hoc_ky === code)) {
          capturedSemesterList.push({ ma_hoc_ky: code, ten_hoc_ky: label });
        }
      });
    } catch (e) {}
  }

  function buildCandidateExamMaHks(preferredMaHk) {
    const out = [];
    const pushUniq = (v) => {
      const s = String(v || '').trim();
      if (s && !out.includes(s)) out.push(s);
    };
    pushUniq(preferredMaHk);
    capturedSemesterList.forEach((s) => pushUniq(s.ma_hoc_ky));
    const y = new Date().getFullYear();
    // Try current & adjacent academic semesters (HUTECH uses YYYY1, YYYY2, YYYY3)
    [y, y - 1, y + 1].forEach((yr) => {
      pushUniq(`${yr}1`);
      pushUniq(`${yr}3`);
      pushUniq(`${yr}2`);
    });
    return out;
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
    rememberSemestersFromJson(data);
    const isTkb = looksLikeTimetableUrl(url);
    const isGrades = looksLikeGradesUrl(url);
    const isExams = looksLikeExamsUrl(url);
    const isTuition = looksLikeTuitionUrl(url);
    if (!isTkb && !isGrades && !isExams && !isTuition) return;
    try {
      window.postMessage(
        {
          type: isTuition
            ? 'KANO_HUTECH_TUITION_API_CAPTURED'
            : isExams
            ? 'KANO_HUTECH_EXAMS_API_CAPTURED'
            : isGrades
            ? 'KANO_HUTECH_GRADES_API_CAPTURED'
            : 'KANO_HUTECH_API_CAPTURED',
          url: String(url || ''),
          hasAuth: Boolean(inMemoryAuthHeader || tryGrabTokenFromStorage()),
          capturedAt: Date.now(),
          data,
        },
        '*'
      );
    } catch (e) {}
  }

  // 1. Observe window.fetch passively (never interfere with HUTECH's own responses/errors)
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
          if (res && res.ok && (looksLikeTimetableUrl(reqUrl) || looksLikeGradesUrl(reqUrl) || looksLikeExamsUrl(reqUrl) || looksLikeTuitionUrl(reqUrl) || looksLikeSemesterListUrl(reqUrl))) {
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
          if (this.status < 200 || this.status >= 300) return;
          const url = this.__kanoUrl || this.responseURL || '';
          if (!looksLikeTimetableUrl(url) && !looksLikeGradesUrl(url) && !looksLikeExamsUrl(url) && !looksLikeTuitionUrl(url) && !looksLikeSemesterListUrl(url)) return;
          const txt = typeof this.responseText === 'string' ? this.responseText : '';
          if (!txt || (txt[0] !== '{' && txt[0] !== '[')) return;
          emitApiCapture(url, JSON.parse(txt));
        } catch (e) {}
      });
      return origSend.apply(this, arguments);
    };
  }

  // 3. Direct multi-week fetch handler (throttled in small batches to avoid HUTECH 504 Gateway Timeout)
  window.addEventListener('message', async (event) => {
    if (!event || !event.data) return;

    // 3A-TUITION. Fetch tuition summary & per-semester details (reuses in-memory HUTECH Bearer auth)
    if (event.data.type === 'KANO_FETCH_HUTECH_TUITION') {
      const reqId = event.data.reqId;
      const auth = inMemoryAuthHeader || tryGrabTokenFromStorage();
      if (!auth || !origFetchRef) {
        window.postMessage(
          { type: 'KANO_FETCH_HUTECH_TUITION_RESULT', reqId, ok: false, reason: 'NO_AUTH', data: null },
          '*'
        );
        return;
      }
      try {
        const url = `${HUTECH_TUITION_ENDPOINT}?timestamp=${Date.now()}`;
        const res = await origFetchRef(url, {
          method: 'GET',
          headers: {
            accept: 'application/json, text/plain, */*',
            authorization: auth,
          },
        });
        if (!res.ok) {
          window.postMessage(
            { type: 'KANO_FETCH_HUTECH_TUITION_RESULT', reqId, ok: false, reason: `HTTP_${res.status}`, data: null },
            '*'
          );
          return;
        }
        const json = await res.json();
        window.postMessage(
          { type: 'KANO_FETCH_HUTECH_TUITION_RESULT', reqId, ok: true, data: json },
          '*'
        );
      } catch (err) {
        window.postMessage(
          {
            type: 'KANO_FETCH_HUTECH_TUITION_RESULT',
            reqId,
            ok: false,
            reason: String(err && err.message ? err.message : err),
            data: null,
          },
          '*'
        );
      }
      return;
    }

    // 3A-EXAMS. Fetch exam schedule (auto-detects maHK from captured semester list or current year even on "Xem theo ngày")
    if (event.data.type === 'KANO_FETCH_HUTECH_EXAMS') {
      const reqId = event.data.reqId;
      const preferredMaHK = String(event.data.maHK || '').trim();
      const auth = inMemoryAuthHeader || tryGrabTokenFromStorage();
      if (!auth || !origFetchRef) {
        window.postMessage(
          { type: 'KANO_FETCH_HUTECH_EXAMS_RESULT', reqId, ok: false, reason: 'NO_AUTH', data: null },
          '*'
        );
        return;
      }
      try {
        const candidates = buildCandidateExamMaHks(preferredMaHK);
        let foundData = null;
        let foundMaHk = '';
        let gwErr = 0;

        for (const cand of candidates) {
          if (gwErr >= 2) break;
          const url = `${HUTECH_EXAMS_ENDPOINT}?timestamp=${Date.now()}&maHK=${encodeURIComponent(cand)}`;
          try {
            const res = await origFetchRef(url, {
              method: 'GET',
              headers: {
                accept: 'application/json, text/plain, */*',
                authorization: auth,
              },
            });
            if (res.status === 502 || res.status === 503 || res.status === 504) {
              gwErr++;
              continue;
            }
            if (!res.ok) continue;
            const json = await res.json();
            const list = json && json.data && Array.isArray(json.data.danh_sach_lich_thi_sinh_vien)
              ? json.data.danh_sach_lich_thi_sinh_vien
              : [];
            if (list.length > 0) {
              foundData = json;
              foundMaHk = cand;
              break;
            }
          } catch (e) {}
          await new Promise((r) => setTimeout(r, 80));
        }

        if (foundData) {
          const semInfo = capturedSemesterList.find((s) => s.ma_hoc_ky === foundMaHk);
          window.postMessage(
            {
              type: 'KANO_FETCH_HUTECH_EXAMS_RESULT',
              reqId,
              ok: true,
              maHK: foundMaHk,
              semesterLabel: semInfo ? semInfo.ten_hoc_ky : '',
              data: foundData,
            },
            '*'
          );
        } else {
          window.postMessage(
            { type: 'KANO_FETCH_HUTECH_EXAMS_RESULT', reqId, ok: false, reason: 'EMPTY', data: null },
            '*'
          );
        }
      } catch (err) {
        window.postMessage(
          {
            type: 'KANO_FETCH_HUTECH_EXAMS_RESULT',
            reqId,
            ok: false,
            reason: String(err && err.message ? err.message : err),
            data: null,
          },
          '*'
        );
      }
      return;
    }

    // 3A. Fetch ALL semesters grades (MaHK=all) + gently fetch official diemTongKetHocKyDto for each unique ma_hoc_ky
    if (event.data.type === 'KANO_FETCH_HUTECH_GRADES_ALL') {
      const reqId = event.data.reqId;
      const auth = inMemoryAuthHeader || tryGrabTokenFromStorage();
      if (!auth || !origFetchRef) {
        window.postMessage(
          { type: 'KANO_FETCH_HUTECH_GRADES_ALL_RESULT', reqId, ok: false, reason: 'NO_AUTH', data: null },
          '*'
        );
        return;
      }
      try {
        const url = `${HUTECH_GRADES_ENDPOINT}?timestamp=${Date.now()}&MaHK=all`;
        const res = await origFetchRef(url, {
          method: 'GET',
          headers: {
            accept: 'application/json, text/plain, */*',
            authorization: auth,
          },
        });
        if (!res.ok) {
          window.postMessage(
            { type: 'KANO_FETCH_HUTECH_GRADES_ALL_RESULT', reqId, ok: false, status: res.status, data: null },
            '*'
          );
          return;
        }
        const json = await res.json();

        // Collect unique ma_hoc_ky values so we can fetch each semester's official diemTongKetHocKyDto (GPA & credits)
        const courses = (json && json.data && Array.isArray(json.data.diemMonHocDto)) ? json.data.diemMonHocDto : [];
        const uniqueMaHks = [...new Set(courses.map((c) => c && c.ma_hoc_ky ? String(c.ma_hoc_ky).trim() : '').filter(Boolean))];
        const semesterSummaries = {};
        let gwErr = 0;
        for (let i = 0; i < uniqueMaHks.length; i += 2) {
          if (gwErr >= 2) break;
          const batch = uniqueMaHks.slice(i, i + 2);
          await Promise.all(
            batch.map(async (maHk) => {
              try {
                const sUrl = `${HUTECH_GRADES_ENDPOINT}?timestamp=${Date.now()}&MaHK=${encodeURIComponent(maHk)}`;
                const sRes = await origFetchRef(sUrl, {
                  method: 'GET',
                  headers: {
                    accept: 'application/json, text/plain, */*',
                    authorization: auth,
                  },
                });
                if (sRes.status === 502 || sRes.status === 503 || sRes.status === 504) {
                  gwErr++;
                  return;
                }
                if (!sRes.ok) return;
                const sJson = await sRes.json();
                if (sJson && sJson.data && sJson.data.diemTongKetHocKyDto) {
                  semesterSummaries[maHk] = sJson.data.diemTongKetHocKyDto;
                }
              } catch (e) {}
            })
          );
          if (i + 2 < uniqueMaHks.length && gwErr < 2) {
            await new Promise((r) => setTimeout(r, 120));
          }
        }

        window.postMessage(
          {
            type: 'KANO_FETCH_HUTECH_GRADES_ALL_RESULT',
            reqId,
            ok: true,
            data: json,
            semesterSummaries,
          },
          '*'
        );
      } catch (err) {
        window.postMessage(
          {
            type: 'KANO_FETCH_HUTECH_GRADES_ALL_RESULT',
            reqId,
            ok: false,
            reason: String(err && err.message ? err.message : err),
            data: null,
          },
          '*'
        );
      }
      return;
    }

    // 3B. Fetch multi-week TKB in gentle batches of 2 (prevents 504 Gateway Timeout on HUTECH server)
    if (event.data.type !== 'KANO_FETCH_HUTECH_WEEKS') return;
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
      const results = [];
      let gatewayErrorCount = 0;
      const BATCH_SIZE = 2;
      for (let i = 0; i < weekRanges.length; i += BATCH_SIZE) {
        if (gatewayErrorCount >= 2) break; // Stop immediately if HUTECH gateway is overloaded (502/503/504)
        const batch = weekRanges.slice(i, i + BATCH_SIZE);
        const batchRes = await Promise.all(
          batch.map(async (w) => {
            const url = `${HUTECH_TKB_ENDPOINT}?timestamp=${Date.now()}&ngayBD=${encodeURIComponent(w.ngayBD)}&ngayKT=${encodeURIComponent(w.ngayKT)}`;
            try {
              const res = await origFetchRef(url, {
                method: 'GET',
                headers: {
                  accept: 'application/json, text/plain, */*',
                  authorization: auth,
                },
              });
              if (res.status === 502 || res.status === 503 || res.status === 504) {
                gatewayErrorCount++;
                return { weekStart: w.weekStart, ok: false, status: res.status, data: null };
              }
              if (!res.ok) return { weekStart: w.weekStart, ok: false, status: res.status, data: null };
              const json = await res.json();
              return { weekStart: w.weekStart, ok: true, data: json };
            } catch (err) {
              return { weekStart: w.weekStart, ok: false, data: null };
            }
          })
        );
        results.push(...batchRes);
        if (i + BATCH_SIZE < weekRanges.length && gatewayErrorCount < 2) {
          await new Promise((r) => setTimeout(r, 150));
        }
      }

      window.postMessage(
        {
          type: 'KANO_FETCH_HUTECH_WEEKS_RESULT',
          reqId,
          ok: results.some((r) => r.ok),
          gatewayTimedOut: gatewayErrorCount > 0,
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
