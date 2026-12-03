// ============================================================================
// KANO SINH VIÊN — HUTECH TIMETABLE CONTENT SCRIPT (hocvudientu.hutech.edu.vn)
// Parses weekly & semester timetable tables and pushes directly to Kano app
// ============================================================================

(function initHutechTimetableSync() {
  const BTN_ID = 'kano-hutech-sync-fab';

  function isTimetablePage() {
    return /thoi-khoa-bieu/i.test(window.location.pathname + window.location.hash);
  }

  function parseVnDateToIso(ddmmyyyy) {
    const m = String(ddmmyyyy || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (!m) return '';
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }

  function detectWeekInfo() {
    const bodyText = document.body ? document.body.innerText : '';
    const m = bodyText.match(/Từ ngày\s+(\d{1,2}\/\d{1,2}\/\d{4})\s+đến\s+(\d{1,2}\/\d{1,2}\/\d{4})/i);
    if (m) {
      return {
        weekLabel: `${m[1]} – ${m[2]}`,
        weekStart: parseVnDateToIso(m[1]),
        weekEnd: parseVnDateToIso(m[2]),
      };
    }
    return { weekLabel: '', weekStart: '', weekEnd: '' };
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
    return 0;
  }

  function extractClassFromCellText(rawText, dayNum) {
    const clean = String(rawText || '').replace(/\r/g, '').trim();
    if (!clean) return null;

    // Must contain period info like "Tiết: 2 - 6" or "Tiết 7-11"
    const periodMatch = clean.match(/Tiết\s*:?\s*(\d{1,2})\s*[-–]\s*(\d{1,2})/i);
    if (!periodMatch) return null;

    const startPeriod = parseInt(periodMatch[1], 10);
    const endPeriod = parseInt(periodMatch[2], 10);
    if (!startPeriod || !endPeriod || endPeriod < startPeriod) return null;

    const lines = clean
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    // Subject name is the leading line(s) before "Nhóm:" / "Phòng:" / "Tiết:"
    const subjectLines = [];
    for (const line of lines) {
      if (/^(Nhóm|Phòng|Tiết|ĐIỂM DANH|HK\d)/i.test(line)) break;
      subjectLines.push(line);
    }
    const subject = subjectLines.join(' ').trim() || lines[0] || 'Môn học HUTECH';

    const roomMatch = clean.match(/Phòng\s*:?\s*([^\n]+?)(?=\s+(?:HK\d|Tiết|Nhóm|ĐIỂM DANH)|$)/i);
    const groupMatch = clean.match(/Nhóm\s*:?\s*([^\s\n]+)/i);
    const hkMatch = clean.match(/\b(HK\d[\s\d-]*)\b/i);

    const room = roomMatch ? roomMatch[1].trim() : '';
    const noteParts = [];
    if (groupMatch) noteParts.push(`Nhóm ${groupMatch[1].trim()}`);
    if (hkMatch) noteParts.push(hkMatch[1].trim());

    return {
      day: dayNum,
      startPeriod,
      endPeriod,
      subject,
      room,
      note: noteParts.join(' · '),
    };
  }

  function parseWeeklyGridTable(table) {
    const rows = Array.from(table.querySelectorAll('tr'));
    if (rows.length < 2) return [];

    // 1. Find header row with Thứ 2..Chủ nhật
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

    // 2. Walk rows tracking rowspan occupancy so each cell maps to its exact weekday column
    const occupied = {}; // key: `${rowIdx}_${colIdx}` -> true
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
            if (dr > 0 || dc > 0) {
              occupied[`${r + dr}_${colCursor + dc}`] = true;
            }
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

  function parseSemesterListTable(table) {
    const rows = Array.from(table.querySelectorAll('tr'));
    if (rows.length < 2) return [];
    const headerCells = Array.from(rows[0].querySelectorAll('th, td')).map((c) =>
      c.innerText.trim().toLowerCase()
    );
    const subjectCol = headerCells.findIndex((t) => /tên\s*(học phần|môn)|môn học/.test(t));
    const dayCol = headerCells.findIndex((t) => /^thứ$/.test(t) || /thứ/.test(t));
    const periodCol = headerCells.findIndex((t) => /tiết/.test(t));
    const roomCol = headerCells.findIndex((t) => /phòng/.test(t));
    if (subjectCol < 0 || dayCol < 0 || periodCol < 0) return [];

    const results = [];
    const seenKeys = new Set();
    for (let r = 1; r < rows.length; r++) {
      const cells = Array.from(rows[r].querySelectorAll('td'));
      if (cells.length <= Math.max(subjectCol, dayCol, periodCol)) continue;
      const subject = cells[subjectCol].innerText.trim();
      const dayRaw = cells[dayCol].innerText.trim();
      const dayNum = mapHeaderToDayNum(dayRaw) || (parseInt(dayRaw, 10) >= 2 && parseInt(dayRaw, 10) <= 8 ? parseInt(dayRaw, 10) : 0);
      const pText = cells[periodCol].innerText.trim();
      const pm = pText.match(/(\d{1,2})\s*[-–]\s*(\d{1,2})/);
      const room = roomCol >= 0 && cells[roomCol] ? cells[roomCol].innerText.trim() : '';

      if (subject && dayNum && pm) {
        const startPeriod = parseInt(pm[1], 10);
        const endPeriod = parseInt(pm[2], 10);
        const dedupKey = `${dayNum}_${startPeriod}_${endPeriod}_${subject}`;
        if (!seenKeys.has(dedupKey)) {
          seenKeys.add(dedupKey);
          results.push({ day: dayNum, startPeriod, endPeriod, subject, room, note: 'TKB Học kỳ' });
        }
      }
    }
    return results;
  }

  function scrapeHutechTimetable() {
    const tables = Array.from(document.querySelectorAll('table'));
    for (const tbl of tables) {
      const weekly = parseWeeklyGridTable(tbl);
      if (weekly.length > 0) {
        return { mode: 'weekly', items: weekly, ...detectWeekInfo() };
      }
    }
    for (const tbl of tables) {
      const sem = parseSemesterListTable(tbl);
      if (sem.length > 0) {
        return { mode: 'semester', items: sem, weekLabel: 'TKB Học kỳ', weekStart: '', weekEnd: '' };
      }
    }
    return { mode: 'weekly', items: [], ...detectWeekInfo() };
  }

  function showInlineToast(text, isError = false) {
    let el = document.getElementById('kano-hutech-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'kano-hutech-toast';
      Object.assign(el.style, {
        position: 'fixed',
        bottom: '140px',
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
    el._t = setTimeout(() => {
      el.style.opacity = '0';
    }, 3200);
  }

  function mountSyncButton() {
    const existing = document.getElementById(BTN_ID);
    if (!isTimetablePage()) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    const btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.type = 'button';
    btn.innerHTML = '📅 Đồng bộ TKB → Kano';
    Object.assign(btn.style, {
      position: 'fixed',
      bottom: '88px',
      right: '20px',
      zIndex: '2147483646',
      padding: '10px 16px',
      borderRadius: '14px',
      border: 'none',
      background: 'linear-gradient(135deg, #2563eb, #4f46e5)',
      color: '#ffffff',
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: '13px',
      fontWeight: '800',
      cursor: 'pointer',
      boxShadow: '0 10px 24px rgba(37, 99, 235, 0.35)',
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      transition: 'transform 0.15s ease, filter 0.15s ease',
    });

    btn.addEventListener('mouseenter', () => {
      btn.style.filter = 'brightness(1.08)';
      btn.style.transform = 'translateY(-1px)';
    });
    btn.addEventListener('mouseleave', () => {
      btn.style.filter = '';
      btn.style.transform = '';
    });

    btn.addEventListener('click', () => {
      const scraped = scrapeHutechTimetable();
      if (!scraped.items || scraped.items.length === 0) {
        showInlineToast('Chưa thấy ca học nào trong bảng TKB tuần này!', true);
        return;
      }
      const payload = {
        source: 'hutech-extension',
        syncedAt: new Date().toISOString(),
        mode: scraped.mode,
        weekLabel: scraped.weekLabel,
        weekStart: scraped.weekStart,
        weekEnd: scraped.weekEnd,
        items: scraped.items,
      };
      btn.disabled = true;
      btn.textContent = `⏳ Đang đẩy ${scraped.items.length} ca học...`;
      chrome.runtime.sendMessage({ type: 'SYNC_HUTECH_TKB_TO_KANO', payload }, (resp) => {
        btn.disabled = false;
        btn.innerHTML = '📅 Đồng bộ TKB → Kano';
        if (resp && resp.ok) {
          showInlineToast(`Đã gửi ${scraped.items.length} ca học sang Kano Sinh Viên!`);
        } else {
          showInlineToast('Không gửi được dữ liệu — kiểm tra URL Kano trong icon Extension.', true);
        }
      });
    });

    document.body.appendChild(btn);
  }

  // Initial mount + watch SPA URL changes (Angular/React/Vue portals)
  mountSyncButton();
  let lastHref = window.location.href;
  setInterval(() => {
    if (window.location.href !== lastHref) {
      lastHref = window.location.href;
      setTimeout(mountSyncButton, 300);
    } else if (isTimetablePage() && !document.getElementById(BTN_ID)) {
      mountSyncButton();
    }
  }, 800);
})();
