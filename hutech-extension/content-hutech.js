// ============================================================================
// KANO SINH VIÊN — HUTECH TIMETABLE CONTENT SCRIPT (API + DOM MULTI-WEEK SYNC)
// 1. Captures HUTECH's own timetable JSON API responses via page-api-hook.js
//    to extract ALL weeks instantaneously without manual clicking.
// 2. Falls back seamlessly to DOM scraping (current week or auto-walk 8 weeks).
// ============================================================================

(function initHutechTimetableSync() {
  const WRAP_ID = 'kano-hutech-sync-wrap';
  const capturedWeeksMap = {}; // { 'YYYY-MM-DD' (Monday): [items...] }
  let capturedApiCount = 0;

  function isTimetablePage() {
    return /thoi-khoa-bieu/i.test(window.location.pathname + window.location.hash);
  }

  function formatDateToIsoLocal(d) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function parseAnyDateToIso(val) {
    if (!val) return '';
    const s = String(val).trim();
    const isoM = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoM) return `${isoM[1]}-${isoM[2].padStart(2, '0')}-${isoM[3].padStart(2, '0')}`;
    const vnM = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (vnM) return `${vnM[3]}-${vnM[2].padStart(2, '0')}-${vnM[1].padStart(2, '0')}`;
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime())) return formatDateToIsoLocal(dt);
    return '';
  }

  function getMondayIso(isoStr) {
    const parts = String(isoStr || '').split('-').map((n) => parseInt(n, 10));
    if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
    const d = new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return formatDateToIsoLocal(d);
  }

  function getVnDayNumFromIso(isoStr) {
    const parts = String(isoStr || '').split('-').map((n) => parseInt(n, 10));
    if (parts.length !== 3 || parts.some(Number.isNaN)) return 0;
    const d = new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
    const g = d.getDay();
    return g === 0 ? 8 : g + 1;
  }

  function mapHeaderToDayNum(text) {
    const t = String(text || '').trim().toLowerCase();
    if (/thứ\s*2|t2\b/.test(t)) return 2;
    if (/thứ\s*3|t3\b/.test(t)) return 3;
    if (/thứ\s*4|t4\b/.test(t)) return 4;
    if (/thứ\s*5|t5\b/.test(t)) return 5;
    if (/thứ\s*6|t6\b/.test(t)) return 6;
    if (/thứ\s*7|t7\b/.test(t)) return 7;
    if (/chủ\s*nhật|cn\b/.test(t)) return 8;
    const n = parseInt(t, 10);
    if (n >= 2 && n <= 8) return n;
    return 0;
  }

  function addCapturedItem(weekStart, item) {
    if (!weekStart || !item || !item.subject || !(item.day >= 2 && item.day <= 8)) return;
    if (!Array.isArray(capturedWeeksMap[weekStart])) capturedWeeksMap[weekStart] = [];
    const key = `${item.day}_${item.startPeriod}_${item.endPeriod}_${item.subject}`;
    const exists = capturedWeeksMap[weekStart].some(
      (x) => `${x.day}_${x.startPeriod}_${x.endPeriod}_${x.subject}` === key
    );
    if (!exists) {
      capturedWeeksMap[weekStart].push(item);
      capturedApiCount++;
    }
  }

  function pickField(obj, keys) {
    if (!obj || typeof obj !== 'object') return undefined;
    const objKeys = Object.keys(obj);
    for (const k of keys) {
      if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
      const lower = k.toLowerCase();
      const matched = objKeys.find((ok) => ok.toLowerCase() === lower);
      if (matched && obj[matched] !== undefined && obj[matched] !== null && obj[matched] !== '') {
        return obj[matched];
      }
    }
    return undefined;
  }

  function formatIsoToVnSlash(isoStr) {
    const p = String(isoStr || '').split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : isoStr;
  }

  function addDaysToIso(isoStr, deltaDays) {
    const p = String(isoStr || '').split('-').map((n) => parseInt(n, 10));
    const d = new Date(p[0], (p[1] || 1) - 1, p[2] || 1, 0, 0, 0, 0);
    d.setDate(d.getDate() + deltaDays);
    return formatDateToIsoLocal(d);
  }

  function buildWeekRangesAround(baseMondayIso, beforeWeeks = 2, afterWeeks = 9) {
    const base = baseMondayIso || getMondayIso(formatDateToIsoLocal(new Date()));
    const ranges = [];
    for (let offset = -beforeWeeks; offset <= afterWeeks; offset++) {
      const mon = addDaysToIso(base, offset * 7);
      const sun = addDaysToIso(mon, 6);
      ranges.push({
        weekStart: mon,
        ngayBD: formatIsoToVnSlash(mon),
        ngayKT: formatIsoToVnSlash(sun),
      });
    }
    return ranges;
  }

  function fetchMultiWeeksViaDirectApi(baseMondayIso) {
    return new Promise((resolve) => {
      const reqId = 'kano_req_' + Date.now();
      const weekRanges = buildWeekRangesAround(baseMondayIso, 2, 9);
      let done = false;

      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        window.removeEventListener('message', onMsg);
        resolve({ ok: false, weeks: {} });
      }, 8000);

      function onMsg(event) {
        if (!event || !event.data || event.data.type !== 'KANO_FETCH_HUTECH_WEEKS_RESULT') return;
        if (event.data.reqId !== reqId) return;
        if (done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);

        if (!event.data.ok || !Array.isArray(event.data.results)) {
          resolve({ ok: false, weeks: {} });
          return;
        }

        const weeksOut = {};
        event.data.results.forEach((entry) => {
          if (!entry || !entry.ok || !entry.data || !entry.weekStart) return;
          // Temporarily parse into capturedWeeksMap with entry.weekStart as inheritedWeekStart
          const before = Array.isArray(capturedWeeksMap[entry.weekStart]) ? capturedWeeksMap[entry.weekStart].length : 0;
          extractFromApiObject(entry.data, entry.weekStart);
          if (Array.isArray(capturedWeeksMap[entry.weekStart]) && capturedWeeksMap[entry.weekStart].length > 0) {
            weeksOut[entry.weekStart] = [...capturedWeeksMap[entry.weekStart]];
          } else if (before > 0) {
            weeksOut[entry.weekStart] = [...capturedWeeksMap[entry.weekStart]];
          }
        });

        resolve({ ok: Object.keys(weeksOut).length > 0, weeks: weeksOut });
      }

      window.addEventListener('message', onMsg);
      window.postMessage({ type: 'KANO_FETCH_HUTECH_WEEKS', reqId, weekRanges }, '*');
    });
  }

  function extractFromApiObject(node, inheritedWeekStart = '') {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((child) => extractFromApiObject(child, inheritedWeekStart));
      return;
    }

    // Detect week container objects (e.g. ds_tuan_tkb with ngay_bat_dau + ds_thoi_khoa_bieu)
    const weekDateRaw = pickField(node, [
      'ngay_bat_dau',
      'ngayBatDau',
      'tu_ngay',
      'tuNgay',
      'startDate',
      'weekStart',
    ]);
    let currentWeekStart = inheritedWeekStart;
    if (weekDateRaw) {
      const parsed = parseAnyDateToIso(weekDateRaw);
      if (parsed) currentWeekStart = getMondayIso(parsed) || currentWeekStart;
    }

    // Try interpreting this object itself as a class entry
    const subjRaw = pickField(node, [
      'ten_mon',
      'tenMon',
      'ten_hoc_phan',
      'tenHocPhan',
      'ten_mh',
      'tenMH',
      'subjectName',
      'subject',
      'mon_hoc',
    ]);
    const codeRaw = pickField(node, ['ma_mon', 'maMon', 'ma_hoc_phan', 'maHocPhan', 'ma_mh']);
    const startPRaw = pickField(node, [
      'tiet_bat_dau',
      'tietBatDau',
      'tiet_bd',
      'tietBD',
      'startPeriod',
      'tu_tiet',
      'tuTiet',
    ]);
    const endPRaw = pickField(node, ['tiet_ket_thuc', 'tietKetThuc', 'tiet_kt', 'endPeriod', 'den_tiet', 'denTiet']);
    const countPRaw = pickField(node, ['so_tiet', 'soTiet', 'so_tiet_hoc']);
    const dayRaw = pickField(node, ['thu_kieu_so', 'thuKieuSo', 'thu', 'dayOfWeek', 'day']);
    const classDateRaw = pickField(node, ['ngay_hoc', 'ngayHoc', 'ngay', 'date']);
    const roomRaw = pickField(node, ['ma_phong', 'maPhong', 'ten_phong', 'tenPhong', 'phong', 'phong_hoc', 'phongHoc', 'room']);
    const groupRaw = pickField(node, ['ma_nhom', 'maNhom', 'nhom', 'nhom_to', 'ten_nhom', 'group']);
    const hkRaw = pickField(node, ['hoc_ky', 'hocKy', 'ten_hoc_ky']);

    if (subjRaw && startPRaw !== undefined) {
      const startPeriod = parseInt(startPRaw, 10);
      let endPeriod = endPRaw !== undefined ? parseInt(endPRaw, 10) : 0;
      if (!endPeriod && countPRaw !== undefined) {
        endPeriod = startPeriod + Math.max(1, parseInt(countPRaw, 10)) - 1;
      }
      if (!endPeriod) endPeriod = startPeriod;

      const classIso = parseAnyDateToIso(classDateRaw);
      const weekStart = (classIso ? getMondayIso(classIso) : '') || currentWeekStart;
      let dayNum = mapHeaderToDayNum(dayRaw);
      if (!dayNum && classIso) dayNum = getVnDayNumFromIso(classIso);

      if (weekStart && dayNum >= 2 && dayNum <= 8 && startPeriod >= 1 && startPeriod <= 15) {
        const subject = codeRaw && !String(subjRaw).includes(String(codeRaw))
          ? `${String(subjRaw).trim()} - ${String(codeRaw).trim()}`
          : String(subjRaw).trim();
        const noteParts = [];
        if (groupRaw) noteParts.push(`Nhóm ${String(groupRaw).trim()}`);
        if (hkRaw) noteParts.push(String(hkRaw).trim());

        addCapturedItem(weekStart, {
          day: dayNum,
          startPeriod,
          endPeriod: Math.min(15, Math.max(startPeriod, endPeriod)),
          subject,
          room: roomRaw ? String(roomRaw).trim() : '',
          note: noteParts.join(' · '),
        });
      }
    }

    // Recurse into nested arrays/objects (e.g. data.ds_tuan_tkb, ds_thoi_khoa_bieu, items...)
    Object.values(node).forEach((val) => {
      if (val && typeof val === 'object') {
        extractFromApiObject(val, currentWeekStart);
      }
    });
  }

  // Listen for API JSON captures from page-api-hook.js
  window.addEventListener('message', (event) => {
    if (!event || !event.data || event.data.type !== 'KANO_HUTECH_API_CAPTURED') return;
    const beforeWeeks = Object.keys(capturedWeeksMap).length;
    const beforeCount = capturedApiCount;
    extractFromApiObject(event.data.data, '');
    if (Object.keys(capturedWeeksMap).length !== beforeWeeks || capturedApiCount !== beforeCount) {
      updateSyncButtonBadge();
    }
  });

  // ==========================================================================
  // DOM SCRAPER (FALLBACK + AUTO-WALK MULTI-WEEK)
  // ==========================================================================
  function detectWeekInfo() {
    const bodyText = document.body ? document.body.innerText : '';
    const m = bodyText.match(/Từ ngày\s+(\d{1,2}\/\d{1,2}\/\d{4})\s+đến\s+(\d{1,2}\/\d{1,2}\/\d{4})/i);
    if (m) {
      return {
        weekLabel: `${m[1]} – ${m[2]}`,
        weekStart: getMondayIso(parseAnyDateToIso(m[1])),
        weekEnd: parseAnyDateToIso(m[2]),
      };
    }
    return { weekLabel: '', weekStart: '', weekEnd: '' };
  }

  function extractClassFromCellText(rawText, dayNum) {
    const clean = String(rawText || '').replace(/\r/g, '').trim();
    if (!clean) return null;
    const periodMatch = clean.match(/Tiết\s*:?\s*(\d{1,2})\s*[-–]\s*(\d{1,2})/i);
    if (!periodMatch) return null;

    const startPeriod = parseInt(periodMatch[1], 10);
    const endPeriod = parseInt(periodMatch[2], 10);
    if (!startPeriod || !endPeriod || endPeriod < startPeriod) return null;

    const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
    const subjectLines = [];
    for (const line of lines) {
      if (/^(Nhóm|Phòng|Tiết|ĐIỂM DANH|HK\d)/i.test(line)) break;
      subjectLines.push(line);
    }
    const subject = subjectLines.join(' ').trim() || lines[0] || 'Môn học HUTECH';
    const roomMatch = clean.match(/Phòng\s*:?\s*([^\n]+?)(?=\s+(?:HK\d|Tiết|Nhóm|ĐIỂM DANH)|$)/i);
    const groupMatch = clean.match(/Nhóm\s*:?\s*([^\s\n]+)/i);
    const hkMatch = clean.match(/\b(HK\d[\s\d-]*)\b/i);

    const noteParts = [];
    if (groupMatch) noteParts.push(`Nhóm ${groupMatch[1].trim()}`);
    if (hkMatch) noteParts.push(hkMatch[1].trim());

    return {
      day: dayNum,
      startPeriod,
      endPeriod,
      subject,
      room: roomMatch ? roomMatch[1].trim() : '',
      note: noteParts.join(' · '),
    };
  }

  function parseWeeklyGridTable(table) {
    const rows = Array.from(table.querySelectorAll('tr'));
    if (rows.length < 2) return [];
    let headerIdx = -1;
    let colToDay = {};
    for (let r = 0; r < Math.min(3, rows.length); r++) {
      const cells = Array.from(rows[r].querySelectorAll('th, td'));
      const tempMap = {};
      let colCursor = 0;
      let matchedDays = 0;
      cells.forEach((cell) => {
        const span = parseInt(cell.getAttribute('colspan'), 10) || 1;
        const dNum = mapHeaderToDayNum(cell.innerText);
        if (dNum) {
          for (let k = 0; k < span; k++) tempMap[colCursor + k] = dNum;
          matchedDays++;
        }
        colCursor += span;
      });
      if (matchedDays >= 4) {
        headerIdx = r;
        colToDay = tempMap;
        break;
      }
    }
    if (headerIdx < 0) return [];

    const occupied = {};
    const results = [];
    const seenKeys = new Set();
    for (let r = headerIdx + 1; r < rows.length; r++) {
      const cells = Array.from(rows[r].querySelectorAll('th, td'));
      let colCursor = 0;
      cells.forEach((cell) => {
        while (occupied[`${r}_${colCursor}`]) colCursor++;
        const rSpan = parseInt(cell.getAttribute('rowspan'), 10) || 1;
        const cSpan = parseInt(cell.getAttribute('colspan'), 10) || 1;
        for (let dr = 0; dr < rSpan; dr++) {
          for (let dc = 0; dc < cSpan; dc++) {
            if (dr > 0 || dc > 0) occupied[`${r + dr}_${colCursor + dc}`] = true;
          }
        }
        const dayNum = colToDay[colCursor];
        if (dayNum) {
          const parsed = extractClassFromCellText(cell.innerText, dayNum);
          if (parsed) {
            const dedupKey = `${parsed.day}_${parsed.startPeriod}_${parsed.endPeriod}_${parsed.subject}`;
            if (!seenKeys.has(dedupKey)) {
              seenKeys.add(dedupKey);
              results.push(parsed);
            }
          }
        }
        colCursor += cSpan;
      });
    }
    return results;
  }

  function parseSemesterTableWithRowspan(table) {
    const rows = Array.from(table.querySelectorAll('tr'));
    if (rows.length < 2) return [];

    // Locate header row containing Mã HP / Tên HP / Tiết BĐ / Phòng / Thời gian học
    let headerIdx = -1;
    let headers = [];
    for (let r = 0; r < Math.min(3, rows.length); r++) {
      const texts = Array.from(rows[r].querySelectorAll('th, td')).map((c) =>
        String(c.innerText || '').trim().toLowerCase()
      );
      if (
        texts.some((t) => /mã\s*hp|mã\s*mh/.test(t)) &&
        texts.some((t) => /tên\s*hp|tên\s*môn/.test(t)) &&
        texts.some((t) => /tiết/.test(t))
      ) {
        headerIdx = r;
        headers = texts;
        break;
      }
    }
    if (headerIdx < 0) return [];

    const colOf = (re) => headers.findIndex((h) => re.test(h));
    const idxCode = colOf(/mã\s*hp|mã\s*mh/);
    const idxName = colOf(/tên\s*hp|tên\s*môn/);
    const idxGroup = colOf(/^nhóm$|nhóm/);
    const idxLabGroup = colOf(/tổ\s*th|tổ/);
    const idxCredits = colOf(/số\s*tc|tín\s*chỉ/);
    const idxStatus = colOf(/tình\s*trạng|trạng\s*thái/);
    const idxDay = colOf(/^thứ$|thứ/);
    const idxStartP = colOf(/tiết\s*bđ|tiết\s*bắt|tiết/);
    const idxNumP = colOf(/số\s*tiết/);
    const idxRoom = colOf(/phòng/);
    const idxRange = colOf(/thời\s*gian\s*học|thời\s*gian/);
    const idxNote = colOf(/ghi\s*chú/);

    // Expand HTML table into a virtual 2D grid resolving all rowspans & colspans
    const grid = [];
    for (let r = headerIdx + 1; r < rows.length; r++) {
      const tr = rows[r];
      if (!grid[r]) grid[r] = [];
      let colCursor = 0;
      const cells = Array.from(tr.querySelectorAll('td, th'));
      cells.forEach((cell) => {
        while (grid[r][colCursor] !== undefined) colCursor++;
        const rSpan = parseInt(cell.getAttribute('rowspan'), 10) || 1;
        const cSpan = parseInt(cell.getAttribute('colspan'), 10) || 1;
        const val = String(cell.innerText || '').replace(/\s+/g, ' ').trim();
        for (let dr = 0; dr < rSpan; dr++) {
          if (!grid[r + dr]) grid[r + dr] = [];
          for (let dc = 0; dc < cSpan; dc++) {
            grid[r + dr][colCursor + dc] = val;
          }
        }
        colCursor += cSpan;
      });
    }

    const out = [];
    for (let r = headerIdx + 1; r < grid.length; r++) {
      const row = grid[r];
      if (!row || row.length < 6) continue;
      const name = idxName >= 0 ? row[idxName] || '' : '';
      const code = idxCode >= 0 ? row[idxCode] || '' : '';
      if (!name && !code) continue;

      const dayRaw = idxDay >= 0 ? row[idxDay] || '' : '';
      const day = mapHeaderToDayNum(dayRaw);
      const startPeriod = idxStartP >= 0 ? parseInt(row[idxStartP], 10) || 0 : 0;
      const periodCount = idxNumP >= 0 ? parseInt(row[idxNumP], 10) || 1 : 1;
      const statusRaw = idxStatus >= 0 ? row[idxStatus] || '' : '';
      const status = /đang xử lý/i.test(statusRaw) ? 'Đang xử lý' : 'Đã khóa';

      out.push({
        code,
        name,
        group: idxGroup >= 0 ? row[idxGroup] || '' : '',
        labGroup: idxLabGroup >= 0 ? row[idxLabGroup] || '' : '',
        credits: idxCredits >= 0 ? parseInt(row[idxCredits], 10) || 0 : 0,
        status,
        day: day || 0,
        startPeriod,
        periodCount,
        room: idxRoom >= 0 ? row[idxRoom] || '' : '',
        dateRange: idxRange >= 0 ? row[idxRange] || '' : '',
        note: idxNote >= 0 ? row[idxNote] || '' : '',
      });
    }
    return out;
  }

  function scrapeSemesterDomIfPresent() {
    const tables = Array.from(document.querySelectorAll('table'));
    for (const tbl of tables) {
      const rows = parseSemesterTableWithRowspan(tbl);
      if (rows.length > 0) {
        // Also detect semester label (e.g. "Học kỳ 1 - Năm học 2026-2027")
        const bodyTxt = document.body ? document.body.innerText : '';
        const semMatch = bodyTxt.match(/Học kỳ\s*\d+\s*[-–]\s*Năm học\s*\d{4}\s*[-–]\s*\d{4}/i);
        return {
          semesterLabel: semMatch ? semMatch[0].trim() : 'TKB Học kỳ',
          rows,
        };
      }
    }
    return null;
  }

  function scrapeCurrentDomWeek() {
    const tables = Array.from(document.querySelectorAll('table'));
    for (const tbl of tables) {
      const weekly = parseWeeklyGridTable(tbl);
      if (weekly.length > 0) return { items: weekly, ...detectWeekInfo() };
    }
    return { items: [], ...detectWeekInfo() };
  }

  function findNextWeekButton() {
    // Look for the '>' button right next to the "Từ ngày ... đến ..." dropdown
    const buttons = Array.from(document.querySelectorAll('button'));
    for (let i = 0; i < buttons.length; i++) {
      const b = buttons[i];
      const txt = (b.innerText || '').trim();
      const aria = (b.getAttribute('aria-label') || b.getAttribute('title') || '').toLowerCase();
      if (txt === '>' || txt === '›' || /tuần sau|next/i.test(aria)) return b;
      const svg = b.querySelector('svg, i');
      if (svg && /right|next/i.test(svg.className ? String(svg.className) : '')) return b;
    }
    // Heuristic: find element containing "Từ ngày" and pick the next sibling button
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.children.length <= 2 && /Từ ngày\s+\d{1,2}\/\d{1,2}\/\d{4}/i.test(node.textContent || '')) {
        let sib = node.nextElementSibling;
        while (sib) {
          if (sib.tagName === 'BUTTON') return sib;
          const innerBtn = sib.querySelector && sib.querySelector('button');
          if (innerBtn) return innerBtn;
          sib = sib.nextElementSibling;
        }
        if (node.parentElement) {
          const pBtns = Array.from(node.parentElement.querySelectorAll('button'));
          if (pBtns.length >= 2) return pBtns[pBtns.length - 1];
        }
      }
    }
    return null;
  }

  async function autoScanMultipleWeeks(maxWeeks = 6, statusCb = () => {}) {
    const weeksMap = {};
    let emptyStreak = 0;

    // 0. Priority 1: Direct parallel fetch via HUTECH's LayTKBDaHocKyTheoTuan API (12 weeks in <1s!)
    statusCb('⚡ Đang gọi API HUTECH (12 tuần)...');
    const curWeekInfo = detectWeekInfo();
    const directRes = await fetchMultiWeeksViaDirectApi(curWeekInfo.weekStart);
    if (directRes.ok && Object.keys(directRes.weeks).length > 0) {
      return { weeks: directRes.weeks, viaApi: true };
    }

    // 1. Include any weeks already captured passively from HUTECH API
    Object.entries(capturedWeeksMap).forEach(([wk, arr]) => {
      if (Array.isArray(arr) && arr.length > 0) weeksMap[wk] = [...arr];
    });

    // If API already captured >= 2 weeks, no clicking needed at all!
    if (Object.keys(weeksMap).length >= 2) {
      return { weeks: weeksMap, viaApi: true };
    }

    // 2. Otherwise, passively walk forward up to maxWeeks via the '>' button
    const first = scrapeCurrentDomWeek();
    if (first.weekStart && first.items.length > 0) {
      weeksMap[first.weekStart] = first.items;
    }

    const nextBtn = findNextWeekButton();
    if (!nextBtn) return { weeks: weeksMap, viaApi: false };

    let lastWeekStart = first.weekStart;
    for (let step = 1; step < maxWeeks; step++) {
      statusCb(`⏳ Đang quét tuần ${step + 1}/${maxWeeks}...`);
      nextBtn.click();

      // Wait up to 1.8s for week header to change
      let cur = detectWeekInfo();
      for (let t = 0; t < 12; t++) {
        await new Promise((r) => setTimeout(r, 150));
        cur = detectWeekInfo();
        if (cur.weekStart && cur.weekStart !== lastWeekStart) break;
      }
      await new Promise((r) => setTimeout(r, 220));

      // Check if API capture filled more weeks during this step
      Object.entries(capturedWeeksMap).forEach(([wk, arr]) => {
        if (Array.isArray(arr) && arr.length > 0) weeksMap[wk] = [...arr];
      });

      const scraped = scrapeCurrentDomWeek();
      if (!scraped.weekStart || scraped.weekStart === lastWeekStart) break;
      lastWeekStart = scraped.weekStart;

      if (scraped.items.length > 0) {
        weeksMap[scraped.weekStart] = scraped.items;
        emptyStreak = 0;
      } else {
        emptyStreak++;
        if (emptyStreak >= 2) break;
      }
    }

    return { weeks: weeksMap, viaApi: false };
  }

  function showInlineToast(text, isError = false) {
    let el = document.getElementById('kano-hutech-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'kano-hutech-toast';
      Object.assign(el.style, {
        position: 'fixed',
        bottom: '148px',
        right: '20px',
        zIndex: '2147483647',
        padding: '10px 14px',
        borderRadius: '12px',
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: '12px',
        fontWeight: '700',
        color: '#ffffff',
        boxShadow: '0 10px 25px rgba(15, 23, 42, 0.25)',
        transition: 'opacity 0.2s ease',
      });
      document.body.appendChild(el);
    }
    el.style.background = isError ? '#dc2626' : '#0f172a';
    el.textContent = text;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = '0'; }, 3500);
  }

  function updateSyncButtonBadge() {
    const multiBtn = document.getElementById('kano-hutech-multi-btn');
    if (!multiBtn) return;
    const semFound = scrapeSemesterDomIfPresent();
    if (semFound && semFound.rows.length > 0) {
      multiBtn.innerHTML = `📋 Đồng bộ TKB Học kỳ (${semFound.rows.length})`;
      return;
    }
    const apiWeeks = Object.keys(capturedWeeksMap).filter((k) => capturedWeeksMap[k].length > 0).length;
    if (apiWeeks >= 2) {
      multiBtn.innerHTML = `⚡ Đồng bộ ${apiWeeks} tuần → Kano`;
    } else {
      multiBtn.innerHTML = '⚡ Đồng bộ TKB → Kano';
    }
  }

  function sendPayloadToKano(payload, onDone) {
    if (
      typeof chrome === 'undefined' ||
      !chrome.runtime ||
      typeof chrome.runtime.sendMessage !== 'function' ||
      !chrome.runtime.id
    ) {
      showPageToast('Extension vừa được tải lại — hãy bấm F5 tải lại trang HUTECH rồi thử lại!');
      onDone(false);
      return;
    }

    try {
      chrome.runtime.sendMessage({ type: 'SYNC_HUTECH_TKB_TO_KANO', payload }, (resp) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          showPageToast('Không kết nối được Extension — hãy bấm F5 tải lại trang HUTECH rồi thử lại!');
          onDone(false);
          return;
        }
        onDone(Boolean(resp && resp.ok));
      });
    } catch (err) {
      showPageToast('Extension vừa được cập nhật — hãy bấm F5 tải lại trang HUTECH rồi thử lại!');
      onDone(false);
    }
  }

  function mountSyncControls() {
    const existing = document.getElementById(WRAP_ID);
    if (!isTimetablePage()) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    const wrap = document.createElement('div');
    wrap.id = WRAP_ID;
    Object.assign(wrap.style, {
      position: 'fixed',
      bottom: '88px',
      right: '20px',
      zIndex: '2147483646',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      fontFamily: 'Inter, system-ui, sans-serif',
    });

    const multiBtn = document.createElement('button');
    multiBtn.id = 'kano-hutech-multi-btn';
    multiBtn.type = 'button';
    multiBtn.innerHTML = '⚡ Đồng bộ TKB → Kano';
    Object.assign(multiBtn.style, {
      padding: '10px 16px',
      borderRadius: '14px',
      border: 'none',
      background: 'linear-gradient(135deg, #2563eb, #4f46e5)',
      color: '#ffffff',
      fontSize: '13px',
      fontWeight: '800',
      cursor: 'pointer',
      boxShadow: '0 10px 24px rgba(37, 99, 235, 0.35)',
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      transition: 'transform 0.15s ease, filter 0.15s ease',
    });

    multiBtn.addEventListener('click', async () => {
      multiBtn.disabled = true;
      try {
        // 1. If user is viewing "XEM TKB HỌC KỲ" table, sync the full 12-column semester table directly!
        const semData = scrapeSemesterDomIfPresent();
        if (semData && semData.rows.length > 0) {
          const payload = {
            source: 'hutech-semester-table',
            syncedAt: new Date().toISOString(),
            mode: 'semester',
            semesterLabel: semData.semesterLabel,
            semesterRows: semData.rows,
            weekLabel: semData.semesterLabel,
          };
          multiBtn.textContent = `⏳ Đang đẩy ${semData.rows.length} dòng TKB Học kỳ...`;
          sendPayloadToKano(payload, (ok) => {
            if (ok) {
              showInlineToast(`Đã đẩy ${semData.rows.length} dòng TKB Học kỳ sang Kano Sinh Viên!`);
            } else {
              showInlineToast('Không gửi được dữ liệu — kiểm tra địa chỉ Kano trong icon Extension.', true);
            }
          });
          return;
        }

        // 2. Otherwise sync multi-week via HUTECH API (12 weeks) or DOM auto-scan
        const { weeks, viaApi } = await autoScanMultipleWeeks(6, (st) => {
          multiBtn.textContent = st;
        });
        const weekKeys = Object.keys(weeks).filter((k) => Array.isArray(weeks[k]) && weeks[k].length > 0);
        if (weekKeys.length === 0) {
          showInlineToast('Không tìm thấy ca học nào để đồng bộ!', true);
          return;
        }
        const totalClasses = weekKeys.reduce((s, k) => s + weeks[k].length, 0);
        const payload = {
          source: viaApi ? 'hutech-api' : 'hutech-multi-scan',
          syncedAt: new Date().toISOString(),
          mode: 'multi-week',
          weekLabel: `${weekKeys.length} tuần (${totalClasses} ca)`,
          weeks,
          items: weeks[weekKeys[0]],
        };
        sendPayloadToKano(payload, (ok) => {
          if (ok) {
            showInlineToast(`Đã đẩy ${weekKeys.length} tuần (${totalClasses} ca học) sang Kano Sinh Viên!`);
          } else {
            showInlineToast('Không gửi được dữ liệu — kiểm tra địa chỉ Kano trong icon Extension.', true);
          }
        });
      } finally {
        multiBtn.disabled = false;
        updateSyncButtonBadge();
      }
    });

    wrap.appendChild(multiBtn);
    document.body.appendChild(wrap);
    updateSyncButtonBadge();
  }

  mountSyncControls();
  let lastHref = window.location.href;
  setInterval(() => {
    if (window.location.href !== lastHref) {
      lastHref = window.location.href;
      setTimeout(mountSyncControls, 300);
    } else if (isTimetablePage()) {
      if (!document.getElementById(WRAP_ID)) mountSyncControls();
      else updateSyncButtonBadge();
    }
  }, 900);
})();
