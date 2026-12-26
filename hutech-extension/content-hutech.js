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
  let capturedGradesApiPayload = null;
  let capturedExamsApiPayload = null;
  let capturedTuitionApiPayload = null;
  let lastCapturedExamMaHk = '';

  function isTimetablePage() {
    return /thoi-khoa-bieu/i.test(window.location.pathname + window.location.hash);
  }

  function isGradesPage() {
    return /bang-diem/i.test(window.location.pathname + window.location.hash);
  }

  function isExamsPage() {
    return /lich-thi/i.test(window.location.pathname + window.location.hash);
  }

  function isTuitionPage() {
    return /hoc-phi/i.test(window.location.pathname + window.location.hash);
  }

  function isSupportedHutechPage() {
    return isTimetablePage() || isGradesPage() || isExamsPage() || isTuitionPage();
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
      }, 15000);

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

  let silentAutoSyncTimer = null;
  const lastSilentSyncHashes = { tkb: '', exams: '', grades: '', tuition: '' };

  function parseVnMoneyNumber(val) {
    if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
    const s = String(val ?? '').trim();
    if (!s) return 0;
    const neg = /^-/.test(s) || /\(.*\)/.test(s);
    const digits = s.replace(/[^\d]/g, '');
    if (!digits) return 0;
    const n = parseInt(digits, 10) || 0;
    return neg ? -n : n;
  }

  function extractTuitionDetailItems(node) {
    if (!node || typeof node !== 'object') return [];
    const arrCandidates = [
      pickField(node, ['ds_phai_thu', 'danh_sach_phai_thu', 'dsPhaiThu', 'chi_tiet', 'chiTiet', 'ds_mon_hoc', 'dsMonHoc', 'items', 'details']),
    ].filter(Array.isArray);
    if (!arrCandidates.length) {
      for (const v of Object.values(node)) {
        if (Array.isArray(v) && v.length > 0 && typeof v[0] === 'object') {
          const sample = v[0];
          if (pickField(sample, ['ma_mon', 'maMon', 'ma_mh', 'maMH', 'dien_giai', 'dienGiai', 'ten_mon', 'tenMon', 'phai_thu', 'phaiThu'])) {
            arrCandidates.push(v);
            break;
          }
        }
      }
    }
    const list = arrCandidates[0] || [];
    return list
      .map((it) => {
        if (!it || typeof it !== 'object') return null;
        const code = String(pickField(it, ['ma_mon', 'maMon', 'ma_mh', 'maMH', 'ma_hoc_phan', 'maHocPhan']) || '').trim();
        const name = String(pickField(it, ['dien_giai', 'dienGiai', 'ten_mon', 'tenMon', 'ten_hoc_phan', 'tenHocPhan', 'noi_dung', 'noiDung']) || '').trim();
        if (!code && !name) return null;
        return {
          code,
          name,
          credits: Number(pickField(it, ['so_tchp', 'soTCHP', 'so_tin_chi', 'soTinChi', 'stc', 'tc_hp']) || 0) || 0,
          docCredits: Number(pickField(it, ['stc_tai_lieu', 'stcTaiLieu', 'so_tc_tai_lieu']) || 0) || 0,
          factorK: Number(pickField(it, ['he_so_k', 'heSoK', 'he_so', 'heSo']) || 1) || 1,
          amount: parseVnMoneyNumber(pickField(it, ['so_tien', 'soTien', 'hoc_phi', 'hocPhi', 'thanh_tien', 'thanhTien'])),
          discount: parseVnMoneyNumber(pickField(it, ['mien_giam', 'mienGiam', 'giam_tru', 'giamTru'])),
          payable: parseVnMoneyNumber(pickField(it, ['phai_thu', 'phaiThu', 'phai_dong', 'phaiDong', 'con_phai_thu'])),
        };
      })
      .filter(Boolean);
  }

  function extractTuitionReceipts(node) {
    if (!node || typeof node !== 'object') return [];
    const arr = pickField(node, ['ds_phieu_thu', 'dsPhieuThu', 'phieu_thu', 'phieuThu', 'ds_da_thu', 'dsDaThu', 'receipts']);
    if (!Array.isArray(arr)) return [];
    return arr
      .map((r) => {
        if (!r || typeof r !== 'object') return null;
        const no = String(pickField(r, ['so_phieu', 'soPhieu', 'ma_phieu', 'maPhieu', 'so_bien_lai']) || '').trim();
        const date = String(pickField(r, ['ngay_thu', 'ngayThu', 'ngay_dong', 'ngayDong', 'ngay']) || '').trim();
        const amount = parseVnMoneyNumber(pickField(r, ['so_tien', 'soTien', 'da_thu', 'daThu', 'so_tien_thu']));
        if (!no && !amount) return null;
        return { no, date, amount };
      })
      .filter(Boolean);
  }

  function parseTuitionApiPayload(rawJson) {
    if (!rawJson || typeof rawJson !== 'object') return null;
    const root = rawJson.data !== undefined ? rawJson.data : rawJson;
    const rows = [];

    const collectArrays = (node) => {
      if (!node || typeof node !== 'object') return [];
      if (Array.isArray(node)) return [node];
      const found = [];
      for (const v of Object.values(node)) {
        if (Array.isArray(v) && v.length > 0 && typeof v[0] === 'object') {
          found.push(v);
        } else if (v && typeof v === 'object') {
          found.push(...collectArrays(v));
        }
      }
      return found;
    };

    const candidateLists = collectArrays(root);
    const bestList = candidateLists.find((arr) =>
      arr.some(
        (item) =>
          item &&
          typeof item === 'object' &&
          (pickField(item, ['ten_hoc_ky', 'tenHocKy', 'nien_hoc_hoc_ky', 'nienHocHocKy', 'hoc_ky', 'hocKy', 'ma_hoc_ky', 'maHocKy']) !== undefined ||
            pickField(item, ['phai_thu', 'phaiThu', 'hoc_phi', 'hocPhi', 'con_no', 'conNo', 'da_thu', 'daThu']) !== undefined)
      )
    );

    if (Array.isArray(bestList)) {
      bestList.forEach((item, idx) => {
        if (!item || typeof item !== 'object') return;
        const semester = String(
          pickField(item, ['ten_hoc_ky', 'tenHocKy', 'nien_hoc_hoc_ky', 'nienHocHocKy', 'hoc_ky', 'hocKy', 'ten_hk', 'tenHK', 'ma_hoc_ky', 'maHocKy']) || ''
        ).trim();
        const installment = String(
          pickField(item, ['dot', 'ten_dot', 'tenDot', 'dot_dong', 'dotDong', 'han_dong', 'hanDong', 'thoi_gian_dong']) || ''
        ).trim();
        const gross = parseVnMoneyNumber(pickField(item, ['hoc_phi_chua_giam', 'hocPhiChuaGiam', 'hp_chua_giam', 'hpChuaGiam', 'hoc_phi', 'hocPhi', 'tong_hoc_phi', 'tongHocPhi']));
        const discount = parseVnMoneyNumber(pickField(item, ['mien_giam', 'mienGiam', 'so_tien_mien_giam', 'soTienMienGiam']));
        const carryOver = parseVnMoneyNumber(pickField(item, ['ton_no_hk_truoc', 'tonNoHkTruoc', 'no_hk_truoc', 'noHkTruoc', 'ton_no', 'tonNo']));
        const payable = parseVnMoneyNumber(pickField(item, ['phai_thu', 'phaiThu', 'tong_phai_thu', 'tongPhaiThu', 'phai_dong', 'phaiDong']));
        const paid = parseVnMoneyNumber(pickField(item, ['da_thu', 'daThu', 'da_dong', 'daDong', 'tong_da_thu', 'tongDaThu']));
        const remainingRaw = pickField(item, ['con_no', 'conNo', 'con_phai_dong', 'conPhaiDong', 'con_lai', 'conLai']);
        const remaining = remainingRaw !== undefined ? parseVnMoneyNumber(remainingRaw) : payable - paid;
        if (!semester && !gross && !payable && !paid && !remaining) return;
        rows.push({
          id: `hp_${idx}_${Date.now()}`,
          semester: semester || `Học kỳ ${idx + 1}`,
          installment,
          gross,
          discount,
          carryOver,
          payable,
          paid,
          remaining,
          details: extractTuitionDetailItems(item),
          receipts: extractTuitionReceipts(item),
        });
      });
    }

    if (rows.length === 0) return null;
    return {
      source: 'hutech-tuition-api',
      mode: 'tuition',
      syncedAt: Date.now(),
      updatedNote: '',
      totalRows: rows.length,
      rows,
    };
  }

  function scrapeTuitionDom() {
    const tables = Array.from(document.querySelectorAll('table'));
    const targetTable = tables.find((tbl) => {
      const txt = (tbl.innerText || '').toLowerCase();
      return (txt.includes('phải thu') || txt.includes('đã thu') || txt.includes('còn nợ')) && (txt.includes('học kỳ') || txt.includes('niên học'));
    });
    if (!targetTable) return null;

    const headerCells = Array.from(targetTable.querySelectorAll('thead th, thead td, tr:first-child th')).map((c) =>
      (c.innerText || '').trim().toLowerCase()
    );
    const findCol = (patterns, fallback) => {
      const idx = headerCells.findIndex((h) => patterns.some((p) => h.includes(p)));
      return idx >= 0 ? idx : fallback;
    };
    const colStt = findCol(['stt'], 0);
    const colSem = findCol(['niên học', 'học kỳ'], 1);
    const colInst = findCol(['đợt', 'hạn đóng'], 2);
    const colGross = findCol(['chưa giảm', 'học phí'], 3);
    const colDisc = findCol(['miễn giảm'], 4);
    const colCarry = findCol(['tồn nợ', 'hk trước'], 5);
    const colPayable = findCol(['phải thu'], 6);
    const colPaid = findCol(['đã thu', 'đã đóng'], 7);
    const colRem = findCol(['còn nợ', 'còn lại'], 8);

    const rows = [];
    let footerTotals = null;
    const allTrs = Array.from(targetTable.querySelectorAll('tbody tr, tfoot tr'));
    let lastStt = '';
    let lastSemester = '';

    allTrs.forEach((tr, idx) => {
      const cellEls = Array.from(tr.querySelectorAll('td, th'));
      const cells = cellEls.map((td) => (td.innerText || '').trim());
      if (cells.length < 4) return;
      const joined = cells.join(' ').toLowerCase();

      if (joined.includes('tổng cộng')) {
        // Parse footer totals row (colspan on first cell)
        const nums = cells.filter((c) => /^-?[\d.,]+$/.test(c.replace(/\s+/g, ''))).map(parseVnMoneyNumber);
        if (nums.length >= 5) {
          footerTotals = {
            gross: nums[0],
            discount: nums[1],
            payable: nums[nums.length - 3],
            paid: nums[nums.length - 2],
            remaining: nums[nums.length - 1],
          };
        }
        return;
      }

      // Handle rowspan where sub-installment rows omit STT and Semester cells
      const expectedCols = Math.max(headerCells.length, 10);
      const offset = cells.length < expectedCols ? expectedCols - cells.length : 0;
      const getCell = (colIdx) => {
        const real = colIdx - offset;
        return real >= 0 && real < cells.length ? cells[real] : '';
      };

      const sttRaw = getCell(colStt);
      const semRaw = getCell(colSem).replace(/^\s*[-•]\s*/, '').trim();
      if (sttRaw) lastStt = sttRaw;
      if (semRaw) lastSemester = semRaw;

      const sttText = sttRaw || lastStt || String(rows.length + 1);
      const semText = semRaw || lastSemester || `Học kỳ ${rows.length + 1}`;
      const instRaw = getCell(colInst);
      const instLines = instRaw
        .split(/\n+/)
        .map((s) => s.trim())
        .filter((s) => s && s !== '-');

      let installmentBadge = '';
      let installmentDate = '';
      let installmentMulti = [];
      if (instLines.length === 2 && /^[A-Z]$/i.test(instLines[0])) {
        installmentBadge = instLines[0].toUpperCase();
        installmentDate = instLines[1];
      } else if (instLines.length > 0) {
        installmentMulti = instLines;
      }

      const instEl = cellEls[colInst - offset];
      const isUrgentInst = Boolean(
        instEl && /orange|amber|red|rose|#f97316|#ea580c|#d97706/i.test((instEl.innerHTML || '') + ' ' + (instEl.className || ''))
      );

      const gross = parseVnMoneyNumber(getCell(colGross));
      const discount = parseVnMoneyNumber(getCell(colDisc));
      const carryOver = parseVnMoneyNumber(getCell(colCarry));
      const payable = parseVnMoneyNumber(getCell(colPayable));
      const paid = parseVnMoneyNumber(getCell(colPaid));
      const remaining = parseVnMoneyNumber(getCell(colRem));

      if (!semText && !payable && !paid && !remaining) return;
      rows.push({
        id: `hp_dom_${idx}_${Date.now()}`,
        stt: sttText,
        semester: semText,
        installment: instLines.join(' · '),
        installmentBadge,
        installmentDate,
        installmentMulti,
        isUrgentInst,
        gross,
        discount,
        carryOver,
        payable,
        paid,
        remaining,
        details: [],
        receipts: [],
      });
    });

    if (rows.length === 0) return null;
    const noteMatch = (document.body.innerText || '').match(/Dữ liệu cập nhật vào lúc:[^\n)]+/i);
    return {
      source: 'hutech-tuition-dom',
      mode: 'tuition',
      syncedAt: Date.now(),
      updatedNote: noteMatch ? noteMatch[0].trim() : '',
      footerTotals,
      totalRows: rows.length,
      rows,
    };
  }

  function mergeTuitionDomAndApi(domPayload, apiPayload) {
    if (domPayload && domPayload.totalRows > 0) {
      const apiRows = apiPayload && Array.isArray(apiPayload.rows) ? apiPayload.rows : [];
      if (apiRows.length > 0) {
        domPayload.rows.forEach((dr) => {
          const normSem = String(dr.semester || '').toLowerCase().replace(/\s+/g, ' ').trim();
          const matched = apiRows.find((ar) => {
            const aSem = String(ar.semester || '').toLowerCase().replace(/\s+/g, ' ').trim();
            return aSem && (aSem === normSem || aSem.includes(normSem) || normSem.includes(aSem));
          });
          if (matched) {
            if (!dr.details.length && Array.isArray(matched.details) && matched.details.length) {
              dr.details = matched.details;
            }
            if (!dr.receipts.length && Array.isArray(matched.receipts) && matched.receipts.length) {
              dr.receipts = matched.receipts;
            }
          }
        });
      }
      return domPayload;
    }
    return apiPayload;
  }

  function fetchTuitionViaDirectApi() {
    return new Promise((resolve) => {
      const reqId = 'kano_tuition_' + Date.now();
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        window.removeEventListener('message', onMsg);
        resolve(null);
      }, 10000);

      function onMsg(event) {
        if (!event || !event.data || event.data.type !== 'KANO_FETCH_HUTECH_TUITION_RESULT') return;
        if (event.data.reqId !== reqId) return;
        if (done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);
        if (!event.data.ok || !event.data.data) {
          resolve(null);
          return;
        }
        resolve(parseTuitionApiPayload(event.data.data));
      }

      window.addEventListener('message', onMsg);
      window.postMessage({ type: 'KANO_FETCH_HUTECH_TUITION', reqId }, '*');
    });
  }

  function buildPayloadHash(kind, payload) {
    try {
      const copy = Object.assign({}, payload, { syncedAt: 0 });
      return `${kind}:${JSON.stringify(copy).length}:${JSON.stringify(copy).slice(0, 200)}`;
    } catch (_) {
      return `${kind}:${Date.now()}`;
    }
  }

  function scheduleSilentAutoSync(kind) {
    if (silentAutoSyncTimer) clearTimeout(silentAutoSyncTimer);
    silentAutoSyncTimer = setTimeout(() => {
      silentAutoSyncTimer = null;
      let payload = null;
      let summaryLabel = '';

      if (kind === 'tuition') {
        const merged = mergeTuitionDomAndApi(scrapeTuitionDom(), capturedTuitionApiPayload);
        if (merged && merged.totalRows > 0) {
          payload = Object.assign({}, merged, { syncedAt: Date.now() });
          summaryLabel = `Học phí (${payload.totalRows} học kỳ/đợt)`;
        }
      } else if (kind === 'exams' && capturedExamsApiPayload && capturedExamsApiPayload.totalRows > 0) {
        payload = Object.assign({}, capturedExamsApiPayload, { syncedAt: Date.now() });
        summaryLabel = `${payload.totalRows} môn Lịch thi`;
      } else if (kind === 'grades' && capturedGradesApiPayload && capturedGradesApiPayload.totalRows > 0) {
        payload = Object.assign({}, capturedGradesApiPayload, { syncedAt: Date.now() });
        summaryLabel = `${payload.totalRows} môn Bảng điểm`;
      } else if (kind === 'tkb') {
        const semData = scrapeSemesterDomIfPresent();
        if (semData && semData.rows.length > 0) {
          payload = {
            source: 'hutech-semester-table',
            mode: 'semester',
            semesterLabel: semData.semesterLabel,
            semesterRows: semData.rows,
            syncedAt: Date.now(),
          };
          summaryLabel = `TKB Học kỳ (${semData.rows.length} môn)`;
        } else {
          const weekKeys = Object.keys(capturedWeeksMap);
          if (weekKeys.length > 0) {
            const totalItems = weekKeys.reduce((s, k) => s + (capturedWeeksMap[k]?.length || 0), 0);
            if (totalItems > 0) {
              const info = detectWeekInfo();
              payload = {
                source: 'hutech-api-auto',
                mode: 'weeks',
                weekLabel: info.weekLabel || `${weekKeys.length} tuần`,
                weeks: capturedWeeksMap,
                syncedAt: Date.now(),
              };
              summaryLabel = `TKB ${weekKeys.length} tuần (${totalItems} buổi)`;
            }
          }
        }
      }

      if (!payload) return;
      const hash = buildPayloadHash(kind, payload);
      if (lastSilentSyncHashes[kind] === hash) return;

      sendPayloadToKano(
        payload,
        (ok) => {
          if (ok) {
            lastSilentSyncHashes[kind] = hash;
            showInlineToast(`✓ Tự động đồng bộ ngầm ${summaryLabel} → Kano!`);
          }
        },
        { silent: true }
      );
    }, 1100);
  }

  // Listen for API JSON captures from page-api-hook.js
  window.addEventListener('message', (event) => {
    if (!event || !event.data) return;
    if (event.data.type === 'KANO_HUTECH_TUITION_API_CAPTURED') {
      const parsed = parseTuitionApiPayload(event.data.data);
      if (parsed && parsed.totalRows > 0) {
        capturedTuitionApiPayload = parsed;
        updateSyncButtonBadge();
        scheduleSilentAutoSync('tuition');
      }
      return;
    }
    if (event.data.type === 'KANO_HUTECH_EXAMS_API_CAPTURED') {
      const mUrl = String(event.data.url || '').match(/[?&]maHK=([^&]+)/i);
      if (mUrl && mUrl[1]) lastCapturedExamMaHk = decodeURIComponent(mUrl[1]);
      const parsed = parseExamsApiPayload(event.data.data, detectSelectedGradesSemesterLabel());
      if (parsed && parsed.totalRows > 0) {
        capturedExamsApiPayload = parsed;
        updateSyncButtonBadge();
        scheduleSilentAutoSync('exams');
      }
      return;
    }
    if (event.data.type === 'KANO_HUTECH_GRADES_API_CAPTURED') {
      const parsed = parseGradesApiPayload(event.data.data);
      if (parsed && parsed.totalRows > 0) {
        // Prefer keeping a multi-semester (MaHK=all) capture if we already have one
        const prevSemCount = capturedGradesApiPayload ? Object.keys(capturedGradesApiPayload.semesters || {}).length : 0;
        const newSemCount = Object.keys(parsed.semesters || {}).length;
        if (!capturedGradesApiPayload || newSemCount >= prevSemCount || parsed.totalRows >= capturedGradesApiPayload.totalRows) {
          capturedGradesApiPayload = parsed;
        }
        updateSyncButtonBadge();
        scheduleSilentAutoSync('grades');
      }
      return;
    }
    if (event.data.type !== 'KANO_HUTECH_API_CAPTURED') return;
    const beforeWeeks = Object.keys(capturedWeeksMap).length;
    const beforeCount = capturedApiCount;
    extractFromApiObject(event.data.data, '');
    if (Object.keys(capturedWeeksMap).length !== beforeWeeks || capturedApiCount !== beforeCount) {
      updateSyncButtonBadge();
      scheduleSilentAutoSync('tkb');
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

  function cleanGradeSummaryVal(raw) {
    return String(raw || '')
      .replace(/\?/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function detectSelectedGradesSemesterLabel() {
    const selects = Array.from(document.querySelectorAll('select'));
    for (const sel of selects) {
      const opt = sel.options && sel.options[sel.selectedIndex];
      const txt = opt ? opt.textContent.trim() : '';
      if (/học kỳ|tất cả/i.test(txt)) return txt;
    }
    const candidates = Array.from(document.querySelectorAll('[role="combobox"], .ant-select-selection-item, .MuiSelect-select, .v-select__selection, input, button'));
    for (const el of candidates) {
      const txt = (el.value || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (/^Học kỳ\s+\d+\s+năm học\s+\d{4}\s*[-–]\s*\d{4}$/i.test(txt) || /^Tất cả$/i.test(txt)) {
        return txt;
      }
    }
    return 'Học kỳ hiện tại';
  }

  function scrapeGradesDom() {
    if (!isGradesPage()) return null;
    const tables = Array.from(document.querySelectorAll('table'));
    const selectedLabel = detectSelectedGradesSemesterLabel();
    const semesters = {};

    const ensureSem = (lbl) => {
      const key = String(lbl || 'Học kỳ hiện tại').replace(/\s+/g, ' ').trim();
      if (!semesters[key]) {
        semesters[key] = {
          label: key,
          rows: [],
          summary: { gpaSem4: '', gpaCum4: '', creditsEarned: '', creditsCum: '' },
        };
      }
      return semesters[key];
    };

    tables.forEach((table) => {
      const trs = Array.from(table.querySelectorAll('tr'));
      if (trs.length < 2) return;

      // Locate header row containing Mã HP & Tên HP
      let headerIdx = -1;
      let colMap = null;
      for (let i = 0; i < Math.min(3, trs.length); i++) {
        const cells = Array.from(trs[i].querySelectorAll('th, td')).map((c) =>
          (c.innerText || c.textContent || '').replace(/\?/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
        );
        const joined = cells.join(' | ');
        if (joined.includes('mã hp') && joined.includes('tên hp')) {
          headerIdx = i;
          const findCol = (re, fallback) => {
            const idx = cells.findIndex((c) => re.test(c));
            return idx >= 0 ? idx : fallback;
          };
          colMap = {
            code: findCol(/mã\s*hp/, 0),
            name: findCol(/tên\s*hp/, 1),
            credits: findCol(/\bstc\b|số\s*tc/, 2),
            pctKt: findCol(/%kt|%\s*kt/, 3),
            pctThi: findCol(/%thi|%\s*thi/, 4),
            kt1: findCol(/kt1|kt\s*1/, 5),
            kt2: findCol(/kt2|kt\s*2/, 6),
            thi1: findCol(/thi\s*l1|thi\s*1/, 7),
            tk10: findCol(/tk\s*\(10\)/, 8),
            tkCh: findCol(/tk\s*\(ch\)/, 9),
            tk4: findCol(/tk\s*\(4\)/, 10),
            inProgram: findCol(/ctđt|chương trình/, 11),
          };
          break;
        }
      }
      if (headerIdx < 0 || !colMap) return;

      let currentSem = selectedLabel && !/^tất cả$/i.test(selectedLabel) ? selectedLabel : 'Học kỳ hiện tại';

      for (let r = headerIdx + 1; r < trs.length; r++) {
        const tr = trs[r];
        const cellEls = Array.from(tr.querySelectorAll('td, th'));
        if (cellEls.length === 0) continue;
        const texts = cellEls.map((c) => (c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim());
        const fullLine = texts.join(' ').trim();
        if (!fullLine) continue;

        // Check if this row is a semester title divider (common in "Tất cả" mode)
        const semTitleMatch = fullLine.match(/Học kỳ\s+\d+\s*[-–,]?\s*năm học\s+\d{4}\s*[-–]\s*\d{4}/i);
        if (semTitleMatch && cellEls.length <= 3) {
          currentSem = semTitleMatch[0].replace(/\s+/g, ' ').trim();
          ensureSem(currentSem);
          continue;
        }

        // Check if this row is one of the 4 semester summary rows
        const lowerLine = fullLine.toLowerCase();
        if (/điểm trung bình học kỳ|điểm trung bình tích lũy|số tín chỉ đạt|số tín chỉ tích lũy/.test(lowerLine)) {
          const semObj = ensureSem(currentSem);
          const valRaw = texts.length >= 2 ? texts.slice(1).join(' ').trim() : fullLine.split(':').slice(1).join(':').trim();
          const val = cleanGradeSummaryVal(valRaw);
          if (lowerLine.includes('điểm trung bình học kỳ')) semObj.summary.gpaSem4 = val;
          else if (lowerLine.includes('điểm trung bình tích lũy')) semObj.summary.gpaCum4 = val;
          else if (lowerLine.includes('số tín chỉ đạt')) semObj.summary.creditsEarned = val;
          else if (lowerLine.includes('số tín chỉ tích lũy')) semObj.summary.creditsCum = val;
          continue;
        }

        // Regular course row (must have a course code or course name)
        if (texts.length < 5) continue;
        const getVal = (idx) => (idx >= 0 && idx < texts.length ? texts[idx] : '');
        const code = getVal(colMap.code).trim();
        const name = getVal(colMap.name).trim();
        if (!code && !name) continue;
        if (/^mã\s*hp$/i.test(code)) continue;

        const semObj = ensureSem(currentSem);
        semObj.rows.push({
          code,
          name,
          credits: getVal(colMap.credits),
          pctKt: getVal(colMap.pctKt),
          pctThi: getVal(colMap.pctThi),
          kt1: getVal(colMap.kt1),
          kt2: getVal(colMap.kt2),
          thi1: getVal(colMap.thi1),
          tk10: getVal(colMap.tk10),
          tkCh: getVal(colMap.tkCh),
          tk4: getVal(colMap.tk4),
          inProgram: getVal(colMap.inProgram) || 'Trong CTĐT',
        });
      }
    });

    const semKeys = Object.keys(semesters).filter((k) => semesters[k].rows.length > 0);
    if (semKeys.length === 0) return null;

    const totalRows = semKeys.reduce((s, k) => s + semesters[k].rows.length, 0);
    return {
      source: 'hutech-grades-dom',
      syncedAt: new Date().toISOString(),
      mode: 'grades',
      activeSemester: /^tất cả$/i.test(selectedLabel) ? 'Tất cả' : semKeys[0],
      semesters,
      totalRows,
    };
  }

  function formatMaHkToSemesterLabel(maHkRaw, fallbackName = '', namHocRaw = '') {
    const fb = String(fallbackName || '').replace(/\s+/g, ' ').trim();
    if (/học\s*kỳ\s*\d+/i.test(fb) && /\d{4}\s*[-–]\s*\d{4}/.test(fb)) {
      return fb;
    }
    const ma = String(maHkRaw || '').trim();
    const m = ma.match(/^(\d{4})(\d)$/);
    if (m) {
      const yr = parseInt(m[1], 10);
      const hk = parseInt(m[2], 10);
      return `Học kỳ ${hk} năm học ${yr} - ${yr + 1}`;
    }
    if (fb && namHocRaw) {
      return `${fb} năm học ${String(namHocRaw).trim()}`.replace(/\s+/g, ' ').trim();
    }
    if (fb) return fb;
    if (ma) return `Học kỳ ${ma}`;
    return 'Học kỳ hiện tại';
  }

  function formatGpa4Text(val) {
    if (val === undefined || val === null || val === '') return '';
    const s = String(val).trim();
    if (!s) return '';
    if (s.includes('/')) return s;
    const n = parseFloat(s.replace(',', '.'));
    return Number.isNaN(n) ? s : `${n.toFixed(2)} / 4.00`;
  }

  function pickFieldByRegex(obj, regexes) {
    if (!obj || typeof obj !== 'object') return undefined;
    const objKeys = Object.keys(obj);
    for (const re of regexes) {
      const matched = objKeys.find((ok) => re.test(ok));
      if (matched && obj[matched] !== undefined && obj[matched] !== null && obj[matched] !== '') {
        return obj[matched];
      }
    }
    return undefined;
  }

  function formatGradeCellVal(val) {
    if (val === undefined || val === null) return '';
    const s = String(val).trim();
    return s === 'null' || s === 'undefined' ? '' : s;
  }

  function formatGradeScoreVal(val) {
    const s = formatGradeCellVal(val);
    if (!s) return '';
    if (/^[+-]?\d+([.,]\d+)?$/.test(s)) {
      const num = parseFloat(s.replace(',', '.'));
      if (!Number.isNaN(num)) return num.toFixed(1);
    }
    return s;
  }

  function parseGradesApiPayload(rawJson, semesterSummaries = {}) {
    if (!rawJson || typeof rawJson !== 'object') return null;

    const semesters = {};
    const semCodeToLabel = {};
    const ensureSem = (lbl, maHkCode = '') => {
      const key = String(lbl || 'Học kỳ hiện tại').replace(/\s+/g, ' ').trim();
      if (!semesters[key]) {
        semesters[key] = {
          label: key,
          maHocKy: maHkCode || '',
          rows: [],
          summary: { gpaSem4: '', gpaCum4: '', creditsEarned: '', creditsCum: '' },
        };
      }
      if (maHkCode) {
        semesters[key].maHocKy = semesters[key].maHocKy || maHkCode;
        semCodeToLabel[maHkCode] = key;
      }
      return semesters[key];
    };

    const extractSummaryInto = (obj, semObj) => {
      if (!obj || typeof obj !== 'object') return;
      const gpaSem =
        pickField(obj, ['dtb_hk', 'dtb_hk_he4', 'diemTBHK4', 'dtbHK4', 'tbhk4', 'diemTrungBinhHocKy4', 'diemTrungBinhHK4', 'gpaHocKy', 'diemTBHK_He4', 'diem_tb_hk_4', 'dtb_hk4']) ??
        pickFieldByRegex(obj, [/(dtb|diem.*tb|gpa).*(hk|hocky)/i, /^tbhk.*4$/i]);
      const gpaCum =
        pickField(obj, ['dtb_tl', 'dtb_tich_luy_he_4', 'diemTBTL4', 'dtbTL4', 'tbtl4', 'diemTrungBinhTichLuy4', 'diemTrungBinhTL4', 'gpaTichLuy', 'diemTBTL_He4', 'diem_tb_tl_4', 'dtb_tl4']) ??
        pickFieldByRegex(obj, [/(dtb|diem.*tb|gpa).*(tl|tichluy)/i, /^tbtl.*4$/i]);
      // Note: In HUTECH diemTongKetHocKyDto, `stc` is creditsEarned and `stc_tl` is creditsCum
      const isSummaryDto = obj.dtb_hk !== undefined || obj.dtb_tl !== undefined || obj.stc_tl !== undefined;
      const tcDat =
        pickField(obj, [
          ...(isSummaryDto ? ['stc'] : []),
          'so_tin_chi_dat_hk', 'soTCDat', 'soTinChiDat', 'tcDatHK', 'tongTCDatHK', 'soTinChiDatHK', 'tinChiDat', 'so_tc_dat',
        ]) ?? pickFieldByRegex(obj, [/(so_?tc|tinchi|tc).*(dat)/i]);
      const tcCum =
        pickField(obj, ['stc_tl', 'so_tin_chi_dat_tich_luy', 'soTCTL', 'soTinChiTichLuy', 'tcTichLuy', 'tongTCTL', 'tinChiTichLuy', 'so_tc_tich_luy', 'so_tc_tl']) ??
        pickFieldByRegex(obj, [/(so_?tc|tinchi|tc|stc).*(tl|tichluy)/i]);
      if (gpaSem !== undefined && !semObj.summary.gpaSem4) semObj.summary.gpaSem4 = formatGpa4Text(gpaSem);
      if (gpaCum !== undefined && !semObj.summary.gpaCum4) semObj.summary.gpaCum4 = formatGpa4Text(gpaCum);
      if (tcDat !== undefined && !semObj.summary.creditsEarned) semObj.summary.creditsEarned = formatGradeCellVal(tcDat);
      if (tcCum !== undefined && !semObj.summary.creditsCum) semObj.summary.creditsCum = formatGradeCellVal(tcCum);
    };

    const tryPushCourseRow = (obj, inheritedSemLabel) => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
      const codeRaw = pickField(obj, ['ma_hp', 'maHP', 'maMH', 'ma_mh', 'maMon', 'ma_mon', 'maHocPhan', 'ma_hoc_phan', 'maMonHoc', 'ma_mon_hoc', 'courseCode']);
      const nameRaw = pickField(obj, ['ten_hp', 'tenHP', 'tenMH', 'ten_mh', 'tenMon', 'ten_mon', 'tenHocPhan', 'ten_hoc_phan', 'tenMonHoc', 'ten_mon_hoc', 'courseName']);
      if (!codeRaw && !nameRaw) return false;

      const maHk = formatGradeCellVal(pickField(obj, ['ma_hoc_ky', 'maHK', 'ma_hk', 'hocKy', 'hoc_ky', 'maHocKy', 'nhhk', 'maNHHK']));
      const tenHk = pickField(obj, ['ten_hoc_ky', 'tenHocKy', 'tenHK', 'ten_hk', 'hocKyNamHoc', 'tenHocKyNamHoc', 'tenNHHK']);
      const namHoc = pickField(obj, ['nam_hoc', 'namHoc']);
      const semLabel =
        maHk || tenHk
          ? formatMaHkToSemesterLabel(maHk, tenHk, namHoc)
          : inheritedSemLabel || 'Học kỳ hiện tại';

      const semObj = ensureSem(semLabel, maHk);

      const inProgRaw =
        pickField(obj, ['trong_ctdt', 'trongCTDT', 'hpTrongCTDT', 'laMonTrongCTDT', 'isTrongCTDT', 'inProgram', 'ctdt', 'laTrongCTDT', 'monTrongCTDT']) ??
        pickFieldByRegex(obj, [/ctdt|chuongtrinh/i]);
      let inProgram = 'Trong CTĐT';
      if (inProgRaw === false || inProgRaw === 0 || String(inProgRaw).toLowerCase() === 'false' || /ngoài/i.test(String(inProgRaw || ''))) {
        inProgram = 'Ngoài CTĐT';
      } else if (typeof inProgRaw === 'string' && inProgRaw.trim() && !/^(true|1)$/i.test(inProgRaw.trim())) {
        inProgram = inProgRaw.trim();
      }

      const code = formatGradeCellVal(codeRaw);
      const name = formatGradeCellVal(nameRaw);
      const dupKey = `${code}__${name}`;
      if (semObj.rows.some((r) => `${r.code}__${r.name}` === dupKey)) return true;

      const creditsRaw =
        pickField(obj, ['stc', 'soTC', 'so_tc', 'soTinChi', 'so_tin_chi', 'tinChi', 'dvht', 'soDVHT', 'credits']) ??
        pickFieldByRegex(obj, [/^(so_?)?(tc|tin_?chi|stc|dvht)$/i]);

      const pctKtRaw =
        pickField(obj, ['phan_tram_kiem_tra', 'phanTramKiemTra', 'phanTramKT', 'phan_tram_kt', 'tyLeKT', 'ty_le_kt', 'tiLeKT', 'ti_le_kt', 'ptKT', 'pt_kt', 'trongSoKT', 'ptKiemTra', 'phanTramQT', 'tyLeQT', 'ptQT', 'pctKt']) ??
        pickFieldByRegex(obj, [/(pt|phan_?tram|ty_?le|ti_?le|trong_?so).*(kt|kiem_?tra|qt|qua_?trinh)/i]);

      const pctThiRaw =
        pickField(obj, ['phan_tram_thi', 'phanTramThi', 'tyLeThi', 'ty_le_thi', 'tiLeThi', 'ti_le_thi', 'ptThi', 'pt_thi', 'trongSoThi', 'ptThiCuoiKy', 'pctThi']) ??
        pickFieldByRegex(obj, [/(pt|phan_?tram|ty_?le|ti_?le|trong_?so).*(thi|ck|cuoi_?ky)/i]);

      const kt1Raw =
        pickField(obj, ['diem_kiem_tra_1', 'diemKiemTra1', 'diemKT1', 'diem_kt1', 'diem_kt_1', 'dkt1', 'kt1', 'kT1', 'diemQuaTrinh1', 'diemQT1', 'diemCC', 'diem_cc', 'diemBT1']) ??
        pickFieldByRegex(obj, [/^(diem_?)?(kt|kiem_?tra|qt|qua_?trinh|dkt)_?1$/i]);

      const kt2Raw =
        pickField(obj, ['diem_kiem_tra_2', 'diemKiemTra2', 'diemKT2', 'diem_kt2', 'diem_kt_2', 'dkt2', 'kt2', 'kT2', 'diemQuaTrinh2', 'diemQT2', 'diemQT', 'diem_qt', 'diemKT', 'diem_kt', 'diemGK', 'diem_gk', 'diemGiuaKy', 'diemTH', 'diemBT']) ??
        pickFieldByRegex(obj, [/^(diem_?)?(kt|kiem_?tra|qt|qua_?trinh|dkt)_?2$/i, /^(diem_?)?(kt|qt|gk|giua_?ky)$/i]);

      const thi1Raw =
        pickField(obj, ['diem_thi', 'diemThi', 'diemThi1', 'diem_thi1', 'diem_thi_1', 'dthi1', 'thiL1', 'thi_l1', 'thi1', 'diemThiL1', 'diem_thi_l1', 'diemThiLan1', 'thiLan1', 'diemCK', 'diem_ck', 'diemCuoiKy']) ??
        pickFieldByRegex(obj, [/^(diem_?)?(thi|dthi)(_?l(an)?_?1|_?1)?$/i, /^(diem_?)?(ck|cuoi_?ky)$/i]);

      const tk10Raw =
        pickField(obj, ['diem_he_10', 'diemHe10', 'diemTK10', 'diem_tk10', 'diem_tk_10', 'dtk10', 'tk10', 'diemTK', 'diem_tk', 'diemTongKet', 'diemTongKet10', 'diem10', 'tongKet10', 'diemHP']) ??
        pickFieldByRegex(obj, [/^(diem_?)?(tk|tong_?ket|dtk|he)_?10$/i, /^(diem_?)?tong_?ket$/i]);

      const tkChRaw =
        pickField(obj, ['diem_chu', 'diemChu', 'diemTKCH', 'diem_tk_ch', 'diemTKChu', 'dtkCH', 'tkCH', 'tkCh', 'tkChu', 'diem_tk_chu', 'diemHeChu', 'diem_he_chu', 'diemChuHP']) ??
        pickFieldByRegex(obj, [/^(diem_?)?(tk_?)?(ch|chu|he_?chu)$/i]);

      const tk4Raw =
        pickField(obj, ['diem_he_4', 'diemHe4', 'diemTK4', 'diem_tk4', 'diem_tk_4', 'dtk4', 'tk4', 'diem_he4', 'diem_tk_so', 'diemTongKet4', 'diem4', 'tongKet4']) ??
        pickFieldByRegex(obj, [/^(diem_?)?(tk|tong_?ket|dtk|he)_?4$/i]);

      semObj.rows.push({
        code,
        name,
        credits: formatGradeCellVal(creditsRaw),
        pctKt: formatGradeCellVal(pctKtRaw),
        pctThi: formatGradeCellVal(pctThiRaw),
        kt1: formatGradeScoreVal(kt1Raw),
        kt2: formatGradeScoreVal(kt2Raw),
        thi1: formatGradeScoreVal(thi1Raw),
        tk10: formatGradeScoreVal(tk10Raw),
        tkCh: formatGradeCellVal(tkChRaw).toUpperCase(),
        tk4: formatGradeScoreVal(tk4Raw),
        inProgram,
        nhom: formatGradeCellVal(pickField(obj, ['nhom', 'ma_nhom'])),
        to: formatGradeCellVal(pickField(obj, ['to', 'to_th', 'ma_to'])),
        tichLuy: obj.tich_luy === undefined ? true : Boolean(obj.tich_luy),
        daCoDiem: obj.da_co_diem === undefined ? Boolean(tk10Raw || tkChRaw || tk4Raw) : Boolean(obj.da_co_diem),
        daChuyen: Boolean(obj.da_chuyen),
        maHocKy: maHk,
      });
      return true;
    };

    const walk = (node, inheritedSemLabel = '') => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach((child) => walk(child, inheritedSemLabel));
        return;
      }

      // Detect if this object is a semester container (has semester metadata + nested course array)
      const maHk = pickField(node, ['maHK', 'ma_hk', 'hocKy', 'hoc_ky', 'maHocKy', 'ma_hoc_ky']);
      const tenHk = pickField(node, ['tenHocKy', 'ten_hoc_ky', 'tenHK', 'ten_hk', 'hocKyNamHoc', 'tenHocKyNamHoc']);
      const namHoc = pickField(node, ['namHoc', 'nam_hoc']);
      let curSemLabel = inheritedSemLabel;
      if (maHk || tenHk) {
        curSemLabel = formatMaHkToSemesterLabel(maHk, tenHk, namHoc);
        const semObj = ensureSem(curSemLabel);
        extractSummaryInto(node, semObj);
      }

      // If this node itself is a course row, record it
      const pushed = tryPushCourseRow(node, curSemLabel);
      if (pushed) return;

      // Otherwise recurse into child arrays/objects
      Object.values(node).forEach((val) => {
        if (val && typeof val === 'object') walk(val, curSemLabel);
      });
    };

    walk(rawJson, '');

    // Apply top-level single-semester summary (diemTongKetHocKyDto) if present
    const topDto = rawJson && rawJson.data && rawJson.data.diemTongKetHocKyDto;
    if (topDto && typeof topDto === 'object') {
      const mhk = formatGradeCellVal(topDto.ma_hoc_ky);
      const targetLbl = (mhk && semCodeToLabel[mhk]) || Object.keys(semesters)[0];
      if (targetLbl && semesters[targetLbl]) {
        extractSummaryInto(topDto, semesters[targetLbl]);
      }
    }

    // Apply per-semester official summaries fetched for each unique ma_hoc_ky
    if (semesterSummaries && typeof semesterSummaries === 'object') {
      Object.entries(semesterSummaries).forEach(([maHk, dto]) => {
        const lbl = semCodeToLabel[maHk];
        if (lbl && semesters[lbl] && dto) {
          extractSummaryInto(dto, semesters[lbl]);
        }
      });
    }

    // Remove empty semesters
    Object.keys(semesters).forEach((k) => {
      if (!semesters[k].rows || semesters[k].rows.length === 0) delete semesters[k];
    });

    const semKeys = Object.keys(semesters);
    if (semKeys.length === 0) return null;

    const totalRows = semKeys.reduce((s, k) => s + semesters[k].rows.length, 0);
    return {
      source: 'hutech-grades-api-all',
      syncedAt: new Date().toISOString(),
      mode: 'grades',
      activeSemester: semKeys.length > 1 ? 'Tất cả' : semKeys[0],
      semesters,
      totalRows,
    };
  }

  function fetchAllGradesViaDirectApi() {
    return new Promise((resolve) => {
      const reqId = 'kano_grades_req_' + Date.now();
      let done = false;

      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        window.removeEventListener('message', onMsg);
        resolve(null);
      }, 10000);

      function onMsg(event) {
        if (!event || !event.data || event.data.type !== 'KANO_FETCH_HUTECH_GRADES_ALL_RESULT') return;
        if (event.data.reqId !== reqId || done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);

        if (!event.data.ok || !event.data.data) {
          resolve(null);
          return;
        }
        resolve(parseGradesApiPayload(event.data.data, event.data.semesterSummaries || {}));
      }

      window.addEventListener('message', onMsg);
      window.postMessage({ type: 'KANO_FETCH_HUTECH_GRADES_ALL', reqId }, '*');
    });
  }

  function parseExamsApiPayload(rawJson, fallbackSemLabel = '') {
    if (!rawJson || typeof rawJson !== 'object') return null;
    const list =
      (rawJson.data && Array.isArray(rawJson.data.danh_sach_lich_thi_sinh_vien) && rawJson.data.danh_sach_lich_thi_sinh_vien) ||
      (Array.isArray(rawJson.danh_sach_lich_thi_sinh_vien) && rawJson.danh_sach_lich_thi_sinh_vien) ||
      (Array.isArray(rawJson.data) && rawJson.data) ||
      [];
    if (list.length === 0) return null;

    const semesters = {};
    list.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const maHk = formatGradeCellVal(pickField(item, ['ma_hoc_ky', 'maHK', 'ma_hk']));
      const semLbl = maHk
        ? formatMaHkToSemesterLabel(maHk, fallbackSemLabel)
        : fallbackSemLabel || 'Học kỳ hiện tại';
      if (!semesters[semLbl]) {
        semesters[semLbl] = { label: semLbl, maHocKy: maHk, rows: [] };
      }
      const code = formatGradeCellVal(pickField(item, ['ma_hp', 'maHP', 'ma_mh']));
      const name = formatGradeCellVal(pickField(item, ['ten_hp', 'tenHP', 'ten_mh']));
      if (!code && !name) return;
      semesters[semLbl].rows.push({
        id: formatGradeCellVal(pickField(item, ['ma_lich_thi'])) || `ex_${Date.now()}_${idx}`,
        code,
        name,
        group: formatGradeCellVal(pickField(item, ['nhom', 'nhom_thi'])),
        labGroup: formatGradeCellVal(pickField(item, ['to', 'to_thi'])),
        examDate: formatGradeCellVal(pickField(item, ['ngay_thi', 'ngayThi'])),
        startTime: formatGradeCellVal(pickField(item, ['gio_thi', 'gioThi', 'gio_bd'])),
        duration: formatGradeCellVal(pickField(item, ['so_phut', 'soPhut'])),
        room: formatGradeCellVal(pickField(item, ['phong_thi', 'phongThi', 'phong'])),
        format: formatGradeCellVal(pickField(item, ['hinh_thuc_thi', 'hinhThucThi'])),
        status: formatGradeCellVal(pickField(item, ['tinh_trang_don', 'tinh_trang_lich_thi', 'ghi_chu'])),
        maHocKy: maHk,
      });
    });

    const semKeys = Object.keys(semesters).filter((k) => semesters[k].rows.length > 0);
    if (semKeys.length === 0) return null;
    const totalRows = semKeys.reduce((s, k) => s + semesters[k].rows.length, 0);
    return {
      source: 'hutech-exams-api',
      syncedAt: new Date().toISOString(),
      mode: 'exams',
      activeSemester: semKeys[0],
      semesters,
      totalRows,
    };
  }

  function scrapeExamsDom() {
    if (!isExamsPage()) return null;
    const tables = Array.from(document.querySelectorAll('table'));
    const selectedLabel = detectSelectedGradesSemesterLabel();
    const semKey = selectedLabel && !/^tất cả$/i.test(selectedLabel) ? selectedLabel : 'Học kỳ hiện tại';
    const rows = [];

    tables.forEach((table) => {
      const trs = Array.from(table.querySelectorAll('tr'));
      if (trs.length < 2) return;
      let headerIdx = -1;
      let colMap = null;
      for (let i = 0; i < Math.min(3, trs.length); i++) {
        const cells = Array.from(trs[i].querySelectorAll('th, td')).map((c) =>
          (c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase()
        );
        const joined = cells.join(' | ');
        if (joined.includes('mã hp') && (joined.includes('ngày thi') || joined.includes('giờ bđ'))) {
          headerIdx = i;
          const findCol = (re, fb) => {
            const idx = cells.findIndex((c) => re.test(c));
            return idx >= 0 ? idx : fb;
          };
          colMap = {
            code: findCol(/mã\s*hp/, 0),
            name: findCol(/tên\s*hp/, 1),
            group: findCol(/nhóm/, 2),
            labGroup: findCol(/tổ/, 3),
            examDate: findCol(/ngày\s*thi/, 4),
            startTime: findCol(/giờ/, 5),
            duration: findCol(/số\s*phút|phút/, 6),
            room: findCol(/phòng/, 7),
            format: findCol(/hình\s*thức/, 8),
            status: findCol(/tình\s*trạng/, 9),
          };
          break;
        }
      }
      if (headerIdx < 0 || !colMap) return;

      for (let r = headerIdx + 1; r < trs.length; r++) {
        const texts = Array.from(trs[r].querySelectorAll('td, th')).map((c) =>
          (c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim()
        );
        if (texts.length < 5) continue;
        const getVal = (idx) => (idx >= 0 && idx < texts.length ? texts[idx] : '');
        const code = getVal(colMap.code);
        const name = getVal(colMap.name);
        if (!code && !name) continue;
        rows.push({
          code,
          name,
          group: getVal(colMap.group),
          labGroup: getVal(colMap.labGroup),
          examDate: getVal(colMap.examDate),
          startTime: getVal(colMap.startTime),
          duration: getVal(colMap.duration),
          room: getVal(colMap.room),
          format: getVal(colMap.format),
          status: getVal(colMap.status),
        });
      }
    });

    if (rows.length === 0) return null;
    return {
      source: 'hutech-exams-dom',
      syncedAt: new Date().toISOString(),
      mode: 'exams',
      activeSemester: semKey,
      semesters: { [semKey]: { label: semKey, rows } },
      totalRows: rows.length,
    };
  }

  function fetchExamsViaDirectApi(maHK = '') {
    return new Promise((resolve) => {
      const reqId = 'kano_exams_req_' + Date.now();
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        window.removeEventListener('message', onMsg);
        resolve(null);
      }, 10000);
      function onMsg(event) {
        if (!event || !event.data || event.data.type !== 'KANO_FETCH_HUTECH_EXAMS_RESULT') return;
        if (event.data.reqId !== reqId || done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);
        if (!event.data.ok || !event.data.data) {
          resolve(null);
          return;
        }
        if (event.data.maHK) lastCapturedExamMaHk = event.data.maHK;
        const lbl = event.data.semesterLabel || detectSelectedGradesSemesterLabel();
        resolve(parseExamsApiPayload(event.data.data, lbl));
      }
      window.addEventListener('message', onMsg);
      window.postMessage({ type: 'KANO_FETCH_HUTECH_EXAMS', reqId, maHK: maHK || '' }, '*');
    });
  }

  function updateSyncButtonBadge() {
    const multiBtn = document.getElementById('kano-hutech-multi-btn');
    if (!multiBtn) return;
    if (isTuitionPage()) {
      const tFound = capturedTuitionApiPayload || scrapeTuitionDom();
      if (tFound && tFound.totalRows > 0) {
        multiBtn.innerHTML = `💰 Đồng bộ Học phí (${tFound.totalRows} đợt)`;
      } else {
        multiBtn.innerHTML = '💰 Đồng bộ Học phí → Kano';
      }
      return;
    }
    if (isExamsPage()) {
      const eFound = capturedExamsApiPayload || scrapeExamsDom();
      if (eFound && eFound.totalRows > 0) {
        multiBtn.innerHTML = `📝 Đồng bộ Lịch thi (${eFound.totalRows} môn)`;
      } else {
        multiBtn.innerHTML = '📝 Đồng bộ Lịch thi → Kano';
      }
      return;
    }
    if (isGradesPage()) {
      if (capturedGradesApiPayload && capturedGradesApiPayload.totalRows > 0) {
        const sCnt = Object.keys(capturedGradesApiPayload.semesters || {}).length;
        multiBtn.innerHTML = `📊 Đồng bộ Bảng điểm (${capturedGradesApiPayload.totalRows} môn · ${sCnt} HK)`;
        return;
      }
      const gFound = scrapeGradesDom();
      if (gFound && gFound.totalRows > 0) {
        multiBtn.innerHTML = `📊 Đồng bộ toàn bộ Bảng điểm (${gFound.totalRows}+ môn)`;
      } else {
        multiBtn.innerHTML = '📊 Đồng bộ toàn bộ Bảng điểm → Kano';
      }
      return;
    }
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

  function sendPayloadToKano(payload, onDone, options = {}) {
    const isSilent = Boolean(options && options.silent);
    if (
      typeof chrome === 'undefined' ||
      !chrome.runtime ||
      typeof chrome.runtime.sendMessage !== 'function' ||
      !chrome.runtime.id
    ) {
      if (!isSilent) showInlineToast('Extension vừa được tải lại — hãy bấm F5 tải lại trang HUTECH rồi thử lại!', true);
      onDone(false);
      return;
    }

    try {
      chrome.runtime.sendMessage({ type: 'SYNC_HUTECH_TKB_TO_KANO', payload, silent: isSilent }, (resp) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          if (!isSilent) showInlineToast('Không kết nối được Extension — hãy bấm F5 tải lại trang HUTECH rồi thử lại!', true);
          onDone(false, chrome.runtime.lastError.message);
          return;
        }
        onDone(Boolean(resp && resp.ok), resp && resp.error ? resp.error : '');
      });
    } catch (err) {
      if (!isSilent) showInlineToast('Extension vừa được cập nhật — hãy bấm F5 tải lại trang HUTECH rồi thử lại!', true);
      onDone(false, String(err && err.message ? err.message : err));
    }
  }

  function mountSyncControls() {
    const existing = document.getElementById(WRAP_ID);
    if (!isSupportedHutechPage()) {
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
        // 0T. If user is on "HỌC PHÍ" page, combine exact DOM table (A/B installments, carry-over, totals) + API details
        if (isTuitionPage()) {
          multiBtn.textContent = '⚡ Đang lấy Học phí từ HUTECH...';
          let apiTuition = capturedTuitionApiPayload;
          if (!apiTuition || apiTuition.totalRows === 0) {
            apiTuition = await fetchTuitionViaDirectApi();
            if (apiTuition && apiTuition.totalRows > 0) {
              capturedTuitionApiPayload = apiTuition;
            }
          }
          const domTuition = scrapeTuitionDom();
          const tuitionPayload = mergeTuitionDomAndApi(domTuition, apiTuition);
          if (!tuitionPayload || tuitionPayload.totalRows === 0) {
            showInlineToast('Không tìm thấy dữ liệu Học phí — hãy tải lại trang (F5) rồi thử lại!', true);
            return;
          }
          multiBtn.textContent = `⏳ Đang đẩy ${tuitionPayload.totalRows} đợt Học phí...`;
          sendPayloadToKano(tuitionPayload, (ok, errMsg) => {
            if (ok) {
              showInlineToast(`Đã đẩy Học phí (${tuitionPayload.totalRows} học kỳ/đợt) sang Kano Sinh Viên!`);
            } else if (errMsg) {
              showInlineToast(`Không gửi được dữ liệu (${errMsg}) — kiểm tra địa chỉ Kano trong icon Extension.`, true);
            }
          });
          return;
        }

        // 0A. If user is on "LỊCH THI" page (works on BOTH "Xem theo ngày" and "Xem theo danh sách")
        if (isTuitionPage()) {
      const tFound = capturedTuitionApiPayload || scrapeTuitionDom();
      if (tFound && tFound.totalRows > 0) {
        multiBtn.innerHTML = `💰 Đồng bộ Học phí (${tFound.totalRows} đợt)`;
      } else {
        multiBtn.innerHTML = '💰 Đồng bộ Học phí → Kano';
      }
      return;
    }
    if (isExamsPage()) {
          multiBtn.textContent = '⚡ Đang lấy Lịch thi từ HUTECH...';
          let examsPayload = capturedExamsApiPayload;
          if (!examsPayload || examsPayload.totalRows === 0) {
            examsPayload = await fetchExamsViaDirectApi(lastCapturedExamMaHk);
            if (examsPayload && examsPayload.totalRows > 0) {
              capturedExamsApiPayload = examsPayload;
            }
          }
          const domExams = scrapeExamsDom();
          if ((!examsPayload || examsPayload.totalRows === 0) && domExams && domExams.totalRows > 0) {
            examsPayload = domExams;
          }
          if (!examsPayload || examsPayload.totalRows === 0) {
            showInlineToast('Không tìm thấy môn thi nào trong học kỳ đang chọn!', true);
            return;
          }
          multiBtn.textContent = `⏳ Đang đẩy ${examsPayload.totalRows} môn thi...`;
          sendPayloadToKano(examsPayload, (ok, errMsg) => {
            if (ok) {
              showInlineToast(`Đã đẩy ${examsPayload.totalRows} môn Lịch thi sang Kano Sinh Viên!`);
            } else if (errMsg) {
              showInlineToast(`Không gửi được dữ liệu (${errMsg}) — kiểm tra địa chỉ Kano trong icon Extension.`, true);
            }
          });
          return;
        }

        // 0. If user is on "BẢNG ĐIỂM" page, fetch ALL semesters via MaHK=all API (fallback to DOM)
        if (isGradesPage()) {
          multiBtn.textContent = '⚡ Đang lấy toàn bộ Bảng điểm (MaHK=all)...';
          let gradesPayload = await fetchAllGradesViaDirectApi();
          if (!gradesPayload || gradesPayload.totalRows === 0) {
            gradesPayload = capturedGradesApiPayload;
          }
          const domPayload = scrapeGradesDom();
          if ((!gradesPayload || gradesPayload.totalRows === 0) && domPayload && domPayload.totalRows > 0) {
            gradesPayload = domPayload;
          } else if (gradesPayload && domPayload && domPayload.semesters) {
            // Enrich any missing semester summary & cell values from currently visible DOM
            const domRowsByCode = {};
            Object.values(domPayload.semesters).forEach((domSem) => {
              (domSem.rows || []).forEach((dr) => {
                if (dr.code) domRowsByCode[dr.code.toUpperCase()] = dr;
              });
            });
            Object.entries(gradesPayload.semesters).forEach(([semK, targetSem]) => {
              const domSem = domPayload.semesters[semK];
              if (domSem && domSem.summary) {
                targetSem.summary.gpaSem4 = targetSem.summary.gpaSem4 || domSem.summary.gpaSem4 || '';
                targetSem.summary.gpaCum4 = targetSem.summary.gpaCum4 || domSem.summary.gpaCum4 || '';
                targetSem.summary.creditsEarned = targetSem.summary.creditsEarned || domSem.summary.creditsEarned || '';
                targetSem.summary.creditsCum = targetSem.summary.creditsCum || domSem.summary.creditsCum || '';
              }
              (targetSem.rows || []).forEach((row) => {
                const dr = row.code ? domRowsByCode[row.code.toUpperCase()] : null;
                if (!dr) return;
                ['credits', 'pctKt', 'pctThi', 'kt1', 'kt2', 'thi1', 'tk10', 'tkCh', 'tk4', 'inProgram'].forEach((f) => {
                  if ((row[f] === '' || row[f] === undefined) && dr[f] !== '' && dr[f] !== undefined) {
                    row[f] = dr[f];
                  }
                });
              });
            });
          }

          if (!gradesPayload || gradesPayload.totalRows === 0) {
            showInlineToast('Không tìm thấy dữ liệu Bảng điểm — hãy tải lại trang hoặc chọn "Tất cả" rồi thử lại!', true);
            return;
          }
          const semCount = Object.keys(gradesPayload.semesters || {}).length;
          multiBtn.textContent = `⏳ Đang đẩy ${gradesPayload.totalRows} môn (${semCount} học kỳ)...`;
          sendPayloadToKano(gradesPayload, (ok, errMsg) => {
            if (ok) {
              showInlineToast(`Đã đẩy toàn bộ ${gradesPayload.totalRows} môn (${semCount} học kỳ) sang Kano Sinh Viên!`);
            } else if (errMsg) {
              showInlineToast(`Không gửi được dữ liệu (${errMsg}) — kiểm tra địa chỉ Kano trong icon Extension.`, true);
            }
          });
          return;
        }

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
    } else if (isSupportedHutechPage()) {
      if (!document.getElementById(WRAP_ID)) mountSyncControls();
      else updateSyncButtonBadge();
    }
  }, 900);
})();
