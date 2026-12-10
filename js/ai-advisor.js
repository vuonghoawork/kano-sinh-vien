// ============================================================================
// KANO SINH VIÊN — UNIFIED 6-MODE AI ASSISTANT (Trợ lý AI Toàn diện)
// Modes:
//   1. academic : Bảng điểm + Lịch thi + Khung giờ trống TKB -> Chiến lược GPA & Lịch ôn
//   2. study    : Tự học Active Recall -> Sinh thẻ câu hỏi/đáp án + Lưu lịch ôn 1-3-7-14
//   3. finance  : Tài chính Sinh viên -> Hạn mức chi an toàn/ngày + Cảnh báo cảm tính
//   4. kanban   : Quản lý Thời gian 40-40-20 -> Tách ghi chú lộn xộn thành thẻ Kanban
//   5. dailylog : Nhật ký 24h -> Tổng kết Kế hoạch vs Thực tế + Gợi ý lịch ngày mai
//   6. health   : Sức khỏe -> Phân tích nhịp sinh học + Thói quen nhỏ dễ làm ngay
// ============================================================================

(function () {
  const AI_ADVISOR_ENDPOINT = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/ai-advisor';
  const AI_ADVISOR_CACHE_KEY = 'kano_sv_ai_advisor_cache_v2';

  const AI_MODES = [
    { id: 'academic', icon: '🎓', label: 'Học vụ', sub: 'Phân tích bảng điểm, cảnh báo dồn lịch thi & xếp lịch ôn theo TKB.' },
    { id: 'study', icon: '🧠', label: 'Tự học', sub: 'Tạo thẻ câu hỏi Active Recall & gợi ý Feynman đưa thẳng vào lịch ôn 1–3–7–14 ngày.' },
    { id: 'finance', icon: '💰', label: 'Tài chính', sub: 'Tính hạn mức chi an toàn mỗi ngày, phát hiện khoản chi cảm tính & gợi ý tiết kiệm.' },
    { id: 'kanban', icon: '⚡', label: 'Kanban', sub: 'Biến ghi chú lộn xộn thành danh sách việc chuẩn 40–40–20 và đưa thẳng vào bảng.' },
    { id: 'dailylog', icon: '⏱️', label: 'Nhật ký 24h', sub: 'So sánh Kế hoạch vs Thực tế hôm nay và đề xuất khung giờ vàng cho ngày mai.' },
    { id: 'health', icon: '🩺', label: 'Sức khỏe', sub: 'Phân tích nhịp sinh học, thói quen ngủ/uống nước và gợi ý điều chỉnh phù hợp TKB.' },
  ];

  let aiActiveMode = 'academic';
  let aiAdvisorTargetGpa = 3.2;
  let aiStudyInputText = '';
  let aiKanbanInputText = '';
  let aiAdvisorLoading = false;
  let aiAdvisorError = '';
  let aiResultsByMode = {}; // { [mode]: { result, generatedAt, model, targetGpa } }
  let aiLatestQuota = null;

  function loadAiAdvisorCache() {
    try {
      const raw = localStorage.getItem(AI_ADVISOR_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.results && typeof parsed.results === 'object') aiResultsByMode = parsed.results;
          if (parsed.quota) aiLatestQuota = parsed.quota;
          if (parsed.targetGpa) aiAdvisorTargetGpa = Number(parsed.targetGpa) || 3.2;
        }
      }
    } catch (_) {}
  }

  function saveAiAdvisorCache() {
    try {
      localStorage.setItem(
        AI_ADVISOR_CACHE_KEY,
        JSON.stringify({
          results: aiResultsByMode,
          quota: aiLatestQuota,
          targetGpa: aiAdvisorTargetGpa,
        })
      );
    } catch (_) {}
  }

  function getAiSignedInUser() {
    if (typeof window.getKanoCurrentUser === 'function') {
      const u = window.getKanoCurrentUser();
      if (u && u.uid) return u;
    }
    try {
      if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
        const app = firebase.apps.find((a) => a.name === 'kano-cloud') || firebase.apps[0];
        if (app && typeof app.auth === 'function') return app.auth().currentUser || null;
      }
    } catch (_) {}
    return null;
  }

  function getIsoDateOffset(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function parseTimeToMins(t) {
    const m = String(t || '').match(/(\d{1,2})\s*[:hH]\s*(\d{2})/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  }

  function computeNext7DaysFreeSlots() {
    const slots = [];
    const now = new Date();
    const candidateBlocks = [
      { label: 'Sáng', start: '08:00', end: '11:00', sMin: 480, eMin: 660 },
      { label: 'Chiều', start: '14:00', end: '17:00', sMin: 840, eMin: 1020 },
      { label: 'Tối', start: '19:30', end: '21:30', sMin: 1170, eMin: 1290 },
    ];

    for (let offset = 0; offset < 7; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const jsDay = d.getDay();
      const vnDayNum = jsDay === 0 ? 8 : jsDay + 1;
      const vnDayName = vnDayNum === 8 ? 'Chủ nhật' : `Thứ ${vnDayNum}`;

      const diffMon = jsDay === 0 ? -6 : 1 - jsDay;
      const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffMon);
      const monIso = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(mon.getDate()).padStart(2, '0')}`;

      let dayClasses = [];
      if (typeof timetableWeeks !== 'undefined' && timetableWeeks && Array.isArray(timetableWeeks[monIso])) {
        dayClasses = timetableWeeks[monIso].filter((c) => Number(c?.day) === vnDayNum);
      } else if (typeof timetableState !== 'undefined' && Array.isArray(timetableState)) {
        dayClasses = timetableState.filter((c) => Number(c?.day) === vnDayNum);
      }

      const busyIntervals = dayClasses
        .map((c) => ({ s: parseTimeToMins(c.start), e: parseTimeToMins(c.end) }))
        .filter((x) => x.s !== null && x.e !== null && x.e > x.s);

      for (const blk of candidateBlocks) {
        if (!busyIntervals.some((b) => b.s < blk.eMin && b.e > blk.sMin)) {
          slots.push({ dayLabel: `${vnDayName} (${dd}/${mm})`, date: iso, session: blk.label, start: blk.start, end: blk.end });
        }
      }
    }
    return slots.slice(0, 14);
  }

  // ==========================================================================
  // SNAPSHOT BUILDERS FOR ALL 6 MODES (100% ANONYMIZED)
  // ==========================================================================
  function buildSnapshotForMode(mode) {
    const todayIso = getIsoDateOffset(0);

    if (mode === 'study') {
      const typed = String(aiStudyInputText || '').trim().slice(0, 1200);
      if (typed) {
        return { today: todayIso, focusTopic: typed };
      }
      const existingTopics =
        typeof studyLogs !== 'undefined' && Array.isArray(studyLogs)
          ? studyLogs.slice(0, 5).map((s) => `${s.subject || ''}: ${s.topic || ''}`.trim())
          : [];
      return { today: todayIso, existingStudyTopics: existingTopics };
    }

    if (mode === 'finance') {
      const fin = typeof financeState !== 'undefined' && financeState ? financeState : { monthlyBudget: 3500000, transactions: [] };
      const allCats = typeof getAllFinanceCategories === 'function' ? getAllFinanceCategories() : {};
      const txs = Array.isArray(fin.transactions) ? fin.transactions : [];
      let totalIncome = 0;
      let totalExpense = 0;
      const byCategory = {};
      txs.forEach((t) => {
        const amt = Number(t?.amount) || 0;
        if (t?.type === 'income') totalIncome += amt;
        else {
          totalExpense += amt;
          const cname = allCats[t?.category]?.name || t?.category || 'Khác';
          byCategory[cname] = (byCategory[cname] || 0) + amt;
        }
      });
      const now = new Date();
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      const daysLeftInMonth = Math.max(1, daysInMonth - now.getDate() + 1);
      return {
        today: todayIso,
        monthlyBudget: Number(fin.monthlyBudget) || 3500000,
        totalIncome,
        totalExpense,
        balance: totalIncome - totalExpense,
        daysLeftInMonth,
        byCategory,
        recentTransactions: txs.slice(0, 15).map((t) => ({
          type: t.type,
          amount: t.amount,
          title: String(t.title || '').slice(0, 50),
          category: allCats[t.category]?.name || t.category || '',
          date: t.date || '',
        })),
      };
    }

    if (mode === 'kanban') {
      const list = typeof tasks !== 'undefined' && Array.isArray(tasks) ? tasks : [];
      const hoursByCat = { must: 0, perf: 0, attr: 0, indiff: 0, rev: 0 };
      list.forEach((t) => {
        if (t && hoursByCat[t.category] !== undefined) hoursByCat[t.category] += Number(t.hours) || 0;
      });
      const totalPlannedHours = Object.values(hoursByCat).reduce((a, b) => a + b, 0);
      return {
        today: todayIso,
        rawBrainDump: String(aiKanbanInputText || '').trim().slice(0, 1200),
        weeklyBudgetHours: typeof weeklyBudgetHours !== 'undefined' ? Number(weeklyBudgetHours) || 35 : 35,
        totalPlannedHours,
        hoursByCat,
        activeTasksCount: list.filter((t) => !t.completed).length,
      };
    }

    if (mode === 'dailylog') {
      const dateStr = typeof dailyLogSelectedDate !== 'undefined' && dailyLogSelectedDate ? dailyLogSelectedDate : todayIso;
      const plans = (typeof dailyLogPlans !== 'undefined' && Array.isArray(dailyLogPlans) ? dailyLogPlans : [])
        .filter((p) => p && p.date === dateStr)
        .slice(0, 15)
        .map((p) => ({
          title: String(p.title || '').slice(0, 60),
          category: p.category || '',
          mins: p.endMs && p.startMs ? Math.round((p.endMs - p.startMs) / 60000) : 0,
        }));
      const actuals = (typeof dailyLogActuals !== 'undefined' && Array.isArray(dailyLogActuals) ? dailyLogActuals : [])
        .filter((a) => a && a.date === dateStr)
        .slice(0, 15)
        .map((a) => ({
          title: String(a.title || '').slice(0, 60),
          category: a.category || '',
          mins: a.endMs && a.startMs ? Math.round((a.endMs - a.startMs) / 60000) : 0,
        }));
      return {
        date: dateStr,
        tomorrowDate: getIsoDateOffset(1),
        plannedCount: plans.length,
        actualCount: actuals.length,
        plans,
        actuals,
      };
    }

    if (mode === 'health') {
      const h = typeof healthState !== 'undefined' && healthState ? healthState : {};
      const todayKey = typeof getTodayDateStr === 'function' ? getTodayDateStr() : todayIso;
      const dayLog = (h.logs && h.logs[todayKey]) || {};
      const metrics = typeof getAllHealthMetrics === 'function' ? getAllHealthMetrics() : [];
      const metricsSummary = metrics.map((m) => ({
        name: m.name,
        harmful: Boolean(m.isHarmful),
        value: Number(dayLog[m.id] || 0),
        goal: Number(m.goal || 0),
        unit: m.unit || '',
      }));
      const score = typeof getModuleScore === 'function' ? getModuleScore('health') : 60;
      const freeSlots = computeNext7DaysFreeSlots().slice(0, 4);
      return {
        today: todayIso,
        healthScore: score,
        metricsSummary,
        upcomingFreeSlots: freeSlots,
      };
    }

    // Default: 'academic'
    let currentCumGpa = null;
    let currentCumCredits = 0;
    const pendingCourses = [];
    const lowGradeCourses = [];
    if (typeof gradesState !== 'undefined' && gradesState && gradesState.semesters) {
      const semKeys = typeof getSortedGradeSemesterKeys === 'function' ? getSortedGradeSemesterKeys() : Object.keys(gradesState.semesters);
      for (const k of semKeys) {
        const sem = gradesState.semesters[k];
        const sm = sem?.summary || {};
        if (currentCumGpa === null && sm.gpaCum4) currentCumGpa = parseFloat(sm.gpaCum4);
        if (!currentCumCredits && sm.creditsCum) currentCumCredits = parseInt(sm.creditsCum, 10) || 0;
        for (const r of sem?.rows || []) {
          const stc = parseInt(r.credits, 10) || 0;
          const tk4 = parseFloat(r.tk4);
          const hasFinal = r.tk4 !== '' && !Number.isNaN(tk4);
          if (!hasFinal && stc > 0 && r.name) {
            pendingCourses.push({ name: String(r.name).slice(0, 60), credits: stc, pctKt: r.pctKt || '', pctThi: r.pctThi || '', kt1: r.kt1 || '', kt2: r.kt2 || '' });
          } else if (hasFinal && tk4 <= 1.5 && stc > 0 && r.name) {
            lowGradeCourses.push({ name: String(r.name).slice(0, 60), credits: stc, letter: r.tkCh || '', tk4 });
          }
        }
      }
    }
    const upcomingExams = [];
    if (typeof examsState !== 'undefined' && examsState && examsState.semesters) {
      const nowMs = Date.now() - 86400000;
      const limitMs = Date.now() + 28 * 86400000;
      for (const sem of Object.values(examsState.semesters)) {
        for (const ex of sem?.rows || []) {
          const m = String(ex.examDate || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
          if (!m) continue;
          const dt = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
          if (dt.getTime() >= nowMs && dt.getTime() <= limitMs) {
            upcomingExams.push({ name: String(ex.name || ex.code || '').slice(0, 60), examDate: ex.examDate, startTime: ex.startTime || '', format: ex.format || '' });
          }
        }
      }
    }
    return {
      today: todayIso,
      targetGpa: Number(aiAdvisorTargetGpa) || 3.2,
      currentCumGpa,
      currentCumCredits,
      pendingCourses: pendingCourses.slice(0, 12),
      lowGradeCourses: lowGradeCourses.slice(0, 6),
      upcomingExams: upcomingExams.slice(0, 12),
      freeSlots: computeNext7DaysFreeSlots(),
    };
  }

  // ==========================================================================
  // 1-CLICK ACTION IMPORTERS (Kanban, Study Logs, Daily Log)
  // ==========================================================================
  function addSingleAiPlanToKanban(idx) {
    const planList = aiResultsByMode.academic?.result?.studyPlan;
    if (!Array.isArray(planList) || !planList[idx]) return;
    const item = planList[idx];
    const cat = ['must', 'perf', 'attr'].includes(item.kanoCategory) ? item.kanoCategory : 'must';
    const title = String(item.taskTitle || `Ôn ${item.subject || 'bài học'}`).slice(0, 90);
    if (typeof tasks !== 'undefined' && Array.isArray(tasks)) {
      tasks.unshift({
        id: `t_ai_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        title: `✨ ${title}`,
        category: cat,
        hours: Math.max(0.5, Math.min(6, Number(item.hours) || 2)),
        deadline: item.date || '',
        note: `Gợi ý AI (${item.dayLabel || ''} ${item.start || ''}-${item.end || ''} · ${item.method || 'Active Recall'})`,
        completed: false,
        createdAt: Date.now(),
      });
      if (typeof saveTasks === 'function') saveTasks();
      if (typeof renderDashboard === 'function') renderDashboard();
      if (typeof triggerHaptic === 'function') triggerHaptic(10);
      if (typeof showToast === 'function') showToast(`Đã thêm "${title}" vào Kanban!`);
    }
  }

  function normalizeAiClockHHMM(rawVal) {
    const str = String(rawVal || '').trim().replace(/[hH]/g, ':');
    if (str === '24:00') return '23:59';
    const m = str.match(/(\d{1,2}):(\d{1,2})/);
    if (!m) return '';
    let h = parseInt(m[1], 10);
    let min = parseInt(m[2], 10);
    if (Number.isNaN(h) || Number.isNaN(min)) return '';
    if (h >= 24) return '23:59';
    h = Math.max(0, Math.min(23, h));
    min = Math.max(0, Math.min(59, min));
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  function pushSessionToDailyLogPlans(dateStr, startRaw, endRaw, label, rawCat = 'study', idx = 0) {
    if (typeof dailyLogPlans === 'undefined' || !Array.isArray(dailyLogPlans)) return false;
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || '').trim())
      ? String(dateStr).trim()
      : getIsoDateOffset(0);
    const startTime = normalizeAiClockHHMM(startRaw);
    const endTime = normalizeAiClockHHMM(endRaw);
    if (!startTime || !endTime) return false;

    const dP = safeDate.split('-').map(Number);
    const sP = startTime.split(':').map(Number);
    const eP = endTime.split(':').map(Number);
    const startMs = new Date(dP[0], dP[1] - 1, dP[2], sP[0], sP[1], 0, 0).getTime();
    const endMs = new Date(dP[0], dP[1] - 1, dP[2], eP[0], eP[1], 0, 0).getTime();
    if (endMs <= startMs) return false;

    const cleanName = String(label || 'Ôn tập AI').trim().slice(0, 100);
    const exists = dailyLogPlans.some(
      (p) => p && p.date === safeDate && p.startTime === startTime && p.endTime === endTime && String(p.name || '').trim() === cleanName
    );
    if (exists) return 'duplicate';

    const sec = Math.max(60, Math.floor((endMs - startMs) / 1000));
    const resolvedCat = typeof getDailyLogHexCategory === 'function' ? getDailyLogHexCategory(rawCat) : 'axis-study';
    dailyLogPlans.push({
      id: `dp_ai_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
      date: safeDate,
      name: cleanName,
      category: resolvedCat,
      startTime,
      endTime,
      startMs,
      endMs,
      seconds: sec,
      minutes: Math.max(1, Math.round(sec / 60)),
      autoTrack: false,
      fromAiPlan: true,
      updatedAt: Date.now(),
    });
    return true;
  }

  function addSingleAiPlanToDailyLog(idx) {
    const planList = aiResultsByMode.academic?.result?.studyPlan;
    if (!Array.isArray(planList) || !planList[idx]) return;
    const item = planList[idx];
    const title = String(item.taskTitle || `Ôn ${item.subject || 'bài học'}`).slice(0, 90);
    const res = pushSessionToDailyLogPlans(item.date, item.start, item.end, `[AI Ôn] ${title}`, 'study', idx);
    if (res === 'duplicate') {
      if (typeof showToast === 'function') showToast(`Phiên "${title}" đã có sẵn trong Đồng hồ 24h rồi!`);
      return;
    }
    if (!res) {
      if (typeof showToast === 'function') showToast('Phiên ôn này chưa có khung giờ hợp lệ để đưa vào Đồng hồ 24h.');
      return;
    }
    if (typeof saveDailyPlans === 'function') saveDailyPlans();
    if (typeof renderDailyLogView === 'function') renderDailyLogView();
    if (typeof triggerHaptic === 'function') triggerHaptic(10);
    if (typeof showToast === 'function') {
      showToast(`⏱️ Đã đưa "${title}" (${item.start}–${item.end}, ${item.dayLabel || item.date}) vào Đồng hồ 24h!`);
    }
  }

  function importAllAiPlanToDailyLog() {
    const planList = aiResultsByMode.academic?.result?.studyPlan;
    if (!Array.isArray(planList) || !planList.length) return;
    let added = 0;
    let skipped = 0;
    planList.forEach((item, i) => {
      const title = String(item.taskTitle || `Ôn ${item.subject || 'bài học'}`).slice(0, 90);
      const res = pushSessionToDailyLogPlans(item.date, item.start, item.end, `[AI Ôn] ${title}`, 'study', i);
      if (res === true) added += 1;
      else if (res === 'duplicate') skipped += 1;
    });
    if (added > 0) {
      if (typeof saveDailyPlans === 'function') saveDailyPlans();
      if (typeof renderDailyLogView === 'function') renderDailyLogView();
      if (typeof triggerHaptic === 'function') triggerHaptic(12);
    }
    if (typeof showToast === 'function') {
      if (added > 0) {
        showToast(`⏱️ Đã đưa ${added} phiên ôn thi vào Kế hoạch Đồng hồ 24h theo đúng ngày trống TKB!`);
      } else if (skipped > 0) {
        showToast('Tất cả các phiên ôn này đã có sẵn trong Kế hoạch Đồng hồ 24h rồi!');
      } else {
        showToast('Chưa có phiên ôn hợp lệ để đưa vào Đồng hồ 24h.');
      }
    }
  }

  function importAllAiPlanToKanbanAndDailyLog() {
    const isPro = typeof window.isKanoProActive === 'function' && window.isKanoProActive();
    if (!isPro) {
      if (typeof window.openProUpgradeModal === 'function') window.openProUpgradeModal({ reason: 'ai_bulk' });
      return;
    }
    const planList = aiResultsByMode.academic?.result?.studyPlan;
    if (!Array.isArray(planList) || !planList.length) return;
    let addedKanban = 0;
    let addedDaily = 0;
    planList.forEach((item, i) => {
      const cat = ['must', 'perf', 'attr'].includes(item.kanoCategory) ? item.kanoCategory : 'must';
      const title = String(item.taskTitle || `Ôn ${item.subject || 'bài học'}`).slice(0, 90);
      if (typeof tasks !== 'undefined' && Array.isArray(tasks)) {
        tasks.unshift({
          id: `t_ai_${Date.now()}_${i}_${Math.floor(Math.random() * 1000)}`,
          title: `✨ ${title}`,
          category: cat,
          hours: Math.max(0.5, Math.min(6, Number(item.hours) || 2)),
          deadline: item.date || '',
          note: `Lịch ôn AI (${item.dayLabel || ''} ${item.start || ''}-${item.end || ''})`,
          completed: false,
          createdAt: Date.now(),
        });
        addedKanban += 1;
      }
      if (pushSessionToDailyLogPlans(item.date, item.start, item.end, `[AI Ôn] ${title}`, 'study', i) === true) {
        addedDaily += 1;
      }
    });
    if (addedKanban > 0) {
      if (typeof saveTasks === 'function') saveTasks();
      if (typeof renderDashboard === 'function') renderDashboard();
    }
    if (addedDaily > 0) {
      if (typeof saveDailyPlans === 'function') saveDailyPlans();
      if (typeof renderDailyLogView === 'function') renderDailyLogView();
    }
    if (typeof showToast === 'function') showToast(`⚡ Đã đưa ${addedKanban} phiên ôn AI vào Kanban${addedDaily > 0 ? ` & ${addedDaily} lịch vào Đồng hồ 24h` : ''}!`);
  }

  function addAiFlashcardToStudy(idx, silent = false) {
    const cards = aiResultsByMode.study?.result?.flashcards;
    if (!Array.isArray(cards) || !cards[idx]) return false;
    const c = cards[idx];
    if (typeof studyLogs === 'undefined' || !Array.isArray(studyLogs)) return false;
    const subj = String(c.subject || '').trim().slice(0, 50);
    const q = String(c.question || '').trim().slice(0, 140);
    studyLogs.unshift({
      id: `st_ai_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
      topic: (subj ? `[${subj}] ${q}` : q || 'Thẻ ôn tập AI').slice(0, 180),
      summary: String(c.answer || '').trim().slice(0, 500),
      gap: '',
      method: 'Active Recall (AI)',
      stage: 0,
      mastered: false,
      nextReviewDate: getIsoDateOffset(0),
      createdAt: Date.now(),
    });
    if (!silent) {
      if (typeof saveStudyLogs === 'function') saveStudyLogs();
      if (typeof renderStudyTab === 'function') renderStudyTab();
      if (typeof showToast === 'function') showToast('🧠 Đã lưu thẻ câu hỏi vào Lịch ôn 1–3–7–14 ngày!');
    }
    return true;
  }

  function addAllAiFlashcardsToStudy() {
    const cards = aiResultsByMode.study?.result?.flashcards;
    if (!Array.isArray(cards) || !cards.length) return;
    let cnt = 0;
    cards.forEach((_, i) => {
      if (addAiFlashcardToStudy(i, true)) cnt += 1;
    });
    if (cnt > 0) {
      if (typeof saveStudyLogs === 'function') saveStudyLogs();
      if (typeof renderStudyTab === 'function') renderStudyTab();
      if (typeof showToast === 'function') showToast(`🧠 Đã lưu toàn bộ ${cnt} thẻ Active Recall vào Lịch ôn!`);
    }
  }

  function addAiKanbanTask(idx, silent = false) {
    const list = aiResultsByMode.kanban?.result?.generatedTasks;
    if (!Array.isArray(list) || !list[idx]) return false;
    const t = list[idx];
    if (typeof tasks === 'undefined' || !Array.isArray(tasks)) return false;
    const cat = ['must', 'perf', 'attr'].includes(t.category) ? t.category : 'must';
    tasks.unshift({
      id: `t_aik_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
      title: String(t.title || 'Công việc AI').slice(0, 90),
      category: cat,
      hours: Math.max(0.5, Math.min(8, Number(t.hours) || 1.5)),
      deadline: String(t.deadline || ''),
      note: String(t.reason || 'Phân loại bởi Trợ lý AI Kano'),
      completed: false,
      createdAt: Date.now(),
    });
    if (!silent) {
      if (typeof saveTasks === 'function') saveTasks();
      if (typeof renderDashboard === 'function') renderDashboard();
      if (typeof showToast === 'function') showToast(`⚡ Đã thêm "${t.title}" vào Kanban!`);
    }
    return true;
  }

  function addAllAiKanbanTasks() {
    const list = aiResultsByMode.kanban?.result?.generatedTasks;
    if (!Array.isArray(list) || !list.length) return;
    let cnt = 0;
    list.forEach((_, i) => {
      if (addAiKanbanTask(i, true)) cnt += 1;
    });
    if (cnt > 0) {
      if (typeof saveTasks === 'function') saveTasks();
      if (typeof renderDashboard === 'function') renderDashboard();
      if (typeof showToast === 'function') showToast(`⚡ Đã đưa toàn bộ ${cnt} công việc vào bảng Kanban!`);
    }
  }

  function addAiTomorrowPlan(idx) {
    const list = aiResultsByMode.dailylog?.result?.tomorrowSuggestions;
    if (!Array.isArray(list) || !list[idx]) return;
    const s = list[idx];
    const tomorrow = getIsoDateOffset(1);
    const cat = s.category === 'health' ? 'health' : s.category === 'rest' ? 'leisure' : 'study';
    const res = pushSessionToDailyLogPlans(
      tomorrow,
      s.start || '08:30',
      s.end || '10:30',
      `[AI] ${String(s.title || 'Kế hoạch ngày mai').slice(0, 70)}`,
      cat,
      idx
    );
    if (res === 'duplicate') {
      if (typeof showToast === 'function') showToast(`Kế hoạch "${s.title}" đã có sẵn trong ngày mai rồi!`);
      return;
    }
    if (!res) return;
    if (typeof saveDailyPlans === 'function') saveDailyPlans();
    if (typeof renderDailyLogView === 'function') renderDailyLogView();
    if (typeof showToast === 'function') showToast(`⏱️ Đã thêm "${s.title}" vào Đồng hồ 24h ngày mai (${tomorrow})!`);
  }

  // ==========================================================================
  // MODAL + RUNNER + RENDERERS
  // ==========================================================================
  function ensureAiAdvisorModal() {
    let modal = document.getElementById('aiAdvisorModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'aiAdvisorModal';
    modal.className = 'hidden fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs items-end sm:items-center justify-center p-0 sm:p-4';
    modal.style.zIndex = '90';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'aiAdvisorModalTitle');
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeAiAdvisorModal();
    });
    modal.innerHTML = `
      <div class="modal-sheet bg-white w-full overflow-y-auto study-scroll rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200/80 p-5 sm:p-6"
        style="max-width: 780px; max-height: 90vh;">
        <div class="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3 sm:hidden"></div>
        <div class="flex items-center justify-between gap-3 mb-3.5">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-xl theme-accent-gradient flex items-center justify-center shrink-0 shadow-xs text-white">
              <i data-lucide="sparkles" class="w-5 h-5"></i>
            </div>
            <div class="min-w-0">
              <h3 id="aiAdvisorModalTitle" class="text-base sm:text-lg font-extrabold text-slate-900 truncate">Trợ lý AI Kano Sinh Viên</h3>
              <p id="aiAdvisorModalSubtitle" class="text-[11px] sm:text-xs text-slate-500">Phân tích thông minh trên toàn bộ các phân hệ học tập &amp; cuộc sống.</p>
            </div>
          </div>
          <button type="button" onclick="closeAiAdvisorModal()" aria-label="Đóng"
            class="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0">
            <i data-lucide="x" class="w-5 h-5"></i>
          </button>
        </div>
        <div id="aiAdvisorModalBody"></div>
      </div>
    `;
    document.body.appendChild(modal);
    return modal;
  }

  async function runAiAcademicAnalysis() {
    const user = getAiSignedInUser();
    if (!user || !user.uid) {
      if (typeof showToast === 'function') showToast('Vui lòng đăng nhập Google để sử dụng Trợ lý AI!');
      closeAiAdvisorModal();
      if (typeof window.openAccountSyncModal === 'function') window.openAccountSyncModal();
      return;
    }
    if (aiAdvisorLoading) return;

    const mode = aiActiveMode;
    if (mode === 'study' && !String(aiStudyInputText || '').trim()) {
      const el = document.getElementById('aiStudyTopicInput');
      if (el) aiStudyInputText = el.value;
    }
    if (mode === 'kanban') {
      const el = document.getElementById('aiKanbanBrainDumpInput');
      if (el) aiKanbanInputText = el.value;
    }

    aiAdvisorLoading = true;
    aiAdvisorError = '';
    renderAiAdvisorModalContent();

    try {
      const idToken = typeof user.getIdToken === 'function' ? await user.getIdToken() : '';
      const snapshot = buildSnapshotForMode(mode);

      const resp = await fetch(AI_ADVISOR_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ uid: user.uid, mode, snapshot }),
      });
      const data = await resp.json().catch(() => ({}));

      if (!resp.ok || !data.ok) {
        aiAdvisorError = data.error || `Không thể kết nối Trợ lý AI (HTTP ${resp.status}).`;
        if (data.quota) aiLatestQuota = data.quota;
        return;
      }

      aiLatestQuota = data.quota || aiLatestQuota;
      aiResultsByMode[mode] = {
        result: data.result,
        model: data.model || '',
        targetGpa: aiAdvisorTargetGpa,
        generatedAt: Date.now(),
      };
      saveAiAdvisorCache();
      if (typeof triggerHaptic === 'function') triggerHaptic(14);
    } catch (err) {
      aiAdvisorError = `Lỗi kết nối mạng: ${String(err?.message || err)}`;
    } finally {
      aiAdvisorLoading = false;
      renderAiAdvisorModalContent();
    }
  }

  function renderResultHtmlForMode(mode, entry) {
    const r = entry?.result;
    if (!r) return '';

    const headlineHtml = r.headline
      ? `<div class="p-3.5 rounded-2xl border border-indigo-200/80 bg-indigo-50/70 text-xs sm:text-sm font-extrabold text-indigo-950 leading-relaxed">✨ ${escapeHtml(r.headline)}</div>`
      : '';
    const tipsHtml = Array.isArray(r.quickTips) && r.quickTips.length
      ? `<div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5 text-xs text-slate-700"><div class="font-extrabold text-slate-900">💡 Lời khuyên nhanh</div><ul class="space-y-1">${r.quickTips.map((t) => `<li class="flex items-start gap-1.5"><span class="text-indigo-500 font-bold">•</span><span>${escapeHtml(t)}</span></li>`).join('')}</ul></div>`
      : '';

    if (mode === 'study') {
      const cards = (Array.isArray(r.flashcards) ? r.flashcards : [])
        .map((c, idx) => `
          <div class="p-3 rounded-xl border border-slate-200/80 bg-white space-y-1.5">
            <div class="flex items-start justify-between gap-2">
              <div class="text-xs font-extrabold text-slate-900">❓ ${escapeHtml(c.question || '')}</div>
              <button type="button" onclick="addAiFlashcardToStudy(${idx})"
                class="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 text-[10.5px] font-bold shrink-0 transition">+ Lịch ôn</button>
            </div>
            <p class="text-[11px] text-slate-600 leading-relaxed bg-slate-50 rounded-lg p-2 border border-slate-100"><strong>Đáp án:</strong> ${escapeHtml(c.answer || '')}</p>
          </div>`)
        .join('');
      return `
        <div class="space-y-4">
          ${headlineHtml}
          ${r.feynmanTip ? `<div class="p-3 rounded-xl border border-emerald-200 bg-emerald-50/80 text-xs text-emerald-900"><strong>🎯 Mẹo Feynman:</strong> ${escapeHtml(r.feynmanTip)}</div>` : ''}
          ${cards ? `<div class="space-y-2"><div class="flex items-center justify-between gap-2 flex-wrap"><h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Bộ thẻ Active Recall</h4><button type="button" onclick="addAllAiFlashcardsToStudy()" class="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold transition">⚡ Lưu tất cả vào Lịch ôn 1–3–7–14</button></div><div class="space-y-2">${cards}</div></div>` : ''}
          ${tipsHtml}
        </div>`;
    }

    if (mode === 'finance') {
      const warns = (Array.isArray(r.warnings) ? r.warnings : [])
        .map((w) => `<div class="p-3 rounded-xl border text-xs ${w.severity === 'high' ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-amber-50 border-amber-200 text-amber-900'}"><div class="font-extrabold">⚠️ ${escapeHtml(w.title || '')}</div><p class="text-[11px] mt-0.5">${escapeHtml(w.detail || '')}</p></div>`)
        .join('');
      const steps = (Array.isArray(r.actionSteps) ? r.actionSteps : [])
        .map((s) => `<div class="p-3 rounded-xl border border-slate-200/80 bg-white space-y-1"><div class="flex items-center justify-between gap-2"><strong class="text-xs font-extrabold text-slate-900">${escapeHtml(s.title || '')}</strong>${s.savingEstimate ? `<span class="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold shrink-0">${escapeHtml(s.savingEstimate)}</span>` : ''}</div><p class="text-[11px] text-slate-600">${escapeHtml(s.advice || '')}</p></div>`)
        .join('');
      return `
        <div class="space-y-4">
          ${headlineHtml}
          ${r.safeDailySpend ? `<div class="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-900 flex items-center justify-between gap-2 flex-wrap"><span class="text-xs font-bold">💰 Mức chi an toàn mỗi ngày:</span><strong class="text-base font-extrabold">${escapeHtml(r.safeDailySpend)}</strong></div>` : ''}
          ${warns ? `<div class="space-y-2">${warns}</div>` : ''}
          ${steps ? `<div class="space-y-2"><h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Hành động tối ưu ngay</h4><div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">${steps}</div></div>` : ''}
          ${tipsHtml}
        </div>`;
    }

    if (mode === 'kanban') {
      const catNames = { must: '🔴 Sống còn (40%)', perf: '🔵 Tích lũy (40%)', attr: '🟢 Đột phá (20%)' };
      const rows = (Array.isArray(r.generatedTasks) ? r.generatedTasks : [])
        .map((t, idx) => `
          <div class="p-3 rounded-xl border border-slate-200/80 bg-white flex items-center justify-between gap-2.5">
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5 flex-wrap text-[10.5px]">
                <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold">${catNames[t.category] || '🔴 Sống còn'}</span>
                <span class="font-bold text-indigo-700">${Number(t.hours) || 1.5}h</span>
                ${t.deadline ? `<span class="text-slate-400">Hạn ${escapeHtml(t.deadline)}</span>` : ''}
              </div>
              <div class="text-xs font-extrabold text-slate-900 mt-1">${escapeHtml(t.title || '')}</div>
              ${t.reason ? `<div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(t.reason)}</div>` : ''}
            </div>
            <button type="button" onclick="addAiKanbanTask(${idx})"
              class="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 text-[11px] font-bold shrink-0 transition">+ Kanban</button>
          </div>`)
        .join('');
      return `
        <div class="space-y-4">
          ${headlineHtml}
          ${r.ratioFeedback ? `<div class="p-3 rounded-xl border border-blue-200 bg-blue-50/70 text-xs text-blue-900"><strong>📊 Cân bằng 40–40–20:</strong> ${escapeHtml(r.ratioFeedback)}</div>` : ''}
          ${rows ? `<div class="space-y-2"><div class="flex items-center justify-between gap-2 flex-wrap"><h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Thẻ Kanban AI đề xuất</h4><button type="button" onclick="addAllAiKanbanTasks()" class="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold transition">⚡ Thêm tất cả vào Kanban</button></div><div class="space-y-2">${rows}</div></div>` : ''}
          ${tipsHtml}
        </div>`;
    }

    if (mode === 'dailylog') {
      const rows = (Array.isArray(r.tomorrowSuggestions) ? r.tomorrowSuggestions : [])
        .map((s, idx) => `
          <div class="p-3 rounded-xl border border-slate-200/80 bg-white flex items-center justify-between gap-2.5">
            <div class="min-w-0 flex-1">
              <div class="text-[11px] font-extrabold text-indigo-700 tabular-nums">${escapeHtml(s.start || '')} – ${escapeHtml(s.end || '')}</div>
              <div class="text-xs font-extrabold text-slate-900 mt-0.5">${escapeHtml(s.title || '')}</div>
              ${s.reason ? `<div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(s.reason)}</div>` : ''}
            </div>
            <button type="button" onclick="addAiTomorrowPlan(${idx})"
              class="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 text-[11px] font-bold shrink-0 transition">+ Lịch ngày mai</button>
          </div>`)
        .join('');
      return `
        <div class="space-y-4">
          ${headlineHtml}
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            ${r.peakWindow ? `<div class="p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-900"><strong>🔥 Khung giờ vàng:</strong><div class="mt-0.5">${escapeHtml(r.peakWindow)}</div></div>` : ''}
            ${r.distractionAlert ? `<div class="p-3 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900"><strong>⚠️ Điểm trôi thời gian:</strong><div class="mt-0.5">${escapeHtml(r.distractionAlert)}</div></div>` : ''}
          </div>
          ${rows ? `<div class="space-y-2"><h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Đề xuất khung giờ cho ngày mai</h4><div class="space-y-2">${rows}</div></div>` : ''}
          ${tipsHtml}
        </div>`;
    }

    if (mode === 'health') {
      const risks = (Array.isArray(r.riskAlerts) ? r.riskAlerts : [])
        .map((w) => `<div class="p-3 rounded-xl border text-xs ${w.severity === 'high' ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-amber-50 border-amber-200 text-amber-900'}"><div class="font-extrabold">⚠️ ${escapeHtml(w.title || '')}</div><p class="text-[11px] mt-0.5">${escapeHtml(w.detail || '')}</p></div>`)
        .join('');
      const habits = (Array.isArray(r.microHabits) ? r.microHabits : [])
        .map((h) => `<div class="p-3 rounded-xl border border-slate-200/80 bg-white space-y-1"><div class="flex items-center justify-between gap-2"><strong class="text-xs font-extrabold text-slate-900">🌱 ${escapeHtml(h.title || '')}</strong>${h.timing ? `<span class="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-bold shrink-0">${escapeHtml(h.timing)}</span>` : ''}</div><p class="text-[11px] text-slate-600">${escapeHtml(h.impact || '')}</p></div>`)
        .join('');
      return `
        <div class="space-y-4">
          ${headlineHtml}
          ${r.statusLevel ? `<div class="text-xs font-bold text-slate-600">Trạng thái năng lượng: <span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-extrabold">${escapeHtml(r.statusLevel)}</span></div>` : ''}
          ${risks ? `<div class="space-y-2">${risks}</div>` : ''}
          ${habits ? `<div class="space-y-2"><h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Thói quen nhỏ dễ làm ngay</h4><div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">${habits}</div></div>` : ''}
          ${tipsHtml}
        </div>`;
    }

    // Default: 'academic'
    const isPro = typeof window.isKanoProActive === 'function' && window.isKanoProActive();
    const gpaCards = (Array.isArray(r.gpaStrategy) ? r.gpaStrategy : [])
      .map((g) => {
        const prioCls = g.priority === 'high' ? 'bg-rose-50 text-rose-700 border-rose-200' : g.priority === 'medium' ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200';
        const prioTxt = g.priority === 'high' ? 'Ưu tiên cao' : g.priority === 'medium' ? 'Cần chú ý' : 'Ổn định';
        return `<div class="p-3 rounded-xl border border-slate-200/80 bg-white space-y-1.5"><div class="flex items-start justify-between gap-2"><strong class="text-xs font-extrabold text-slate-900">${escapeHtml(g.course || '')}${g.credits ? ` <span class="text-slate-400 font-semibold">(${g.credits} TC)</span>` : ''}</strong><span class="px-2 py-0.5 rounded-md border text-[10px] font-extrabold shrink-0 ${prioCls}">${prioTxt}</span></div>${g.minFinalScore ? `<div class="text-[11px] font-bold text-indigo-700">🎯 Điểm thi tối thiểu: <strong>${escapeHtml(g.minFinalScore)}</strong></div>` : ''}<p class="text-[11px] text-slate-600 leading-relaxed">${escapeHtml(g.advice || '')}</p></div>`;
      })
      .join('');
    const warningsHtml = (Array.isArray(r.examWarnings) ? r.examWarnings : [])
      .map((w) => `<div class="p-3 rounded-xl border text-xs space-y-0.5 ${w.severity === 'high' ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-amber-50 border-amber-200 text-amber-900'}"><div class="font-extrabold">⚠️ ${escapeHtml(w.title || '')}</div><p class="text-[11px] opacity-90">${escapeHtml(w.detail || '')}</p></div>`)
      .join('');
    const planRows = (Array.isArray(r.studyPlan) ? r.studyPlan : [])
      .map((p, idx) => `<div class="p-3 rounded-xl border border-slate-200/80 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"><div class="min-w-0 flex-1"><div class="flex items-center gap-1.5 flex-wrap text-[10.5px]"><span class="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-extrabold border border-indigo-200/70">${escapeHtml(p.dayLabel || p.date || '')}</span><span class="font-bold text-slate-600 tabular-nums">${escapeHtml(p.start || '')}–${escapeHtml(p.end || '')}</span>${p.method ? `<span class="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold">${escapeHtml(p.method)}</span>` : ''}</div><div class="text-xs font-extrabold text-slate-900 mt-1 truncate">${escapeHtml(p.taskTitle || p.subject || '')}</div></div><div class="flex items-center gap-1.5 shrink-0"><button type="button" onclick="addSingleAiPlanToDailyLog(${idx})" title="Đưa phiên ôn này vào Kế hoạch Đồng hồ 24h đúng ngày trống TKB" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-[11px] font-bold transition"><i data-lucide="clock" class="w-3 h-3"></i><span>+ Đồng hồ 24h</span></button><button type="button" onclick="addSingleAiPlanToKanban(${idx})" class="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 text-[11px] font-bold transition">+ Kanban</button></div></div>`)
      .join('');

    return `
      <div class="space-y-4">
        ${headlineHtml}
        ${warningsHtml ? `<div class="space-y-2"><h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Cảnh báo lịch thi</h4>${warningsHtml}</div>` : ''}
        ${gpaCards ? `<div class="space-y-2"><h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Chiến lược điểm số &amp; GPA (${entry.targetGpa || aiAdvisorTargetGpa})</h4><div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">${gpaCards}</div></div>` : ''}
        ${planRows ? `<div class="space-y-2"><div class="flex items-center justify-between gap-2 flex-wrap"><h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Lịch ôn gợi ý theo giờ trống TKB</h4><div class="flex items-center gap-1.5 flex-wrap"><button type="button" onclick="importAllAiPlanToDailyLog()" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-[11px] font-extrabold transition"><i data-lucide="clock" class="w-3.5 h-3.5"></i><span>Đẩy hết vào Đồng hồ 24h</span></button><button type="button" onclick="importAllAiPlanToKanbanAndDailyLog()" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold transition"><i data-lucide="zap" class="w-3.5 h-3.5"></i><span>Kanban &amp; Đồng hồ 24h${!isPro ? ' (PRO)' : ''}</span></button></div></div><div class="space-y-2">${planRows}</div></div>` : ''}
        ${tipsHtml}
      </div>`;
  }

  function renderAiAdvisorModalContent() {
    const body = document.getElementById('aiAdvisorModalBody');
    if (!body) return;

    const modeMeta = AI_MODES.find((m) => m.id === aiActiveMode) || AI_MODES[0];
    const subEl = document.getElementById('aiAdvisorModalSubtitle');
    if (subEl) subEl.textContent = modeMeta.sub;

    const user = getAiSignedInUser();
    const isPro = typeof window.isKanoProActive === 'function' && window.isKanoProActive();
    const cachedEntry = aiResultsByMode[aiActiveMode] || null;

    const modeBarHtml = AI_MODES.map((m) => {
      const active = m.id === aiActiveMode;
      return `
        <button type="button" onclick="switchAiAdvisorMode('${m.id}')"
          class="px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold whitespace-nowrap transition ${
            active ? 'bg-blue-600 text-white border-blue-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }">${m.icon} ${m.label}</button>`;
    }).join('');

    const quotaBadge = aiLatestQuota
      ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200/80">Còn ${aiLatestQuota.remaining}/${aiLatestQuota.limit} lượt tuần này</span>`
      : `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200/80">${isPro ? 'Kano Pro · 30 lượt/tuần' : 'Bản Thường · 5 lượt/tuần'}</span>`;

    let controlInnerHtml = '';
    if (aiActiveMode === 'academic') {
      const targetBtns = [[2.0, 'Qua môn 2.0'], [2.5, 'Khá 2.5'], [3.2, 'Giỏi 3.2'], [3.6, 'Xuất sắc 3.6']]
        .map(([v, lbl]) => `<button type="button" onclick="setAiAdvisorTargetGpa(${v})" class="px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition ${Math.abs(aiAdvisorTargetGpa - v) < 0.01 ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50'}">${lbl}</button>`)
        .join('');
      controlInnerHtml = `<div class="flex flex-wrap gap-1.5">${targetBtns}</div>`;
    } else if (aiActiveMode === 'study') {
      controlInnerHtml = `
        <textarea id="aiStudyTopicInput" rows="2" maxlength="1200" oninput="setAiStudyInput(this.value)"
          placeholder="Nhập tên chương học hoặc dán đoạn ghi chép bài giảng (VD: Mô hình OSI 7 tầng và chức năng từng tầng)..."
          class="theme-field w-full px-3 py-2 rounded-xl border text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/30">${escapeHtml(aiStudyInputText)}</textarea>`;
    } else if (aiActiveMode === 'kanban') {
      controlInnerHtml = `
        <textarea id="aiKanbanBrainDumpInput" rows="2" maxlength="1200" oninput="setAiKanbanInput(this.value)"
          placeholder="Gõ nhanh mọi việc đang rối trong đầu (VD: thứ 6 nộp báo cáo Mạng, ôn giữa kỳ Giải tích, học IELTS 1h, mua đồ)... hoặc để trống để AI cân bằng lại tỷ lệ 40-40-20."
          class="theme-field w-full px-3 py-2 rounded-xl border text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/30">${escapeHtml(aiKanbanInputText)}</textarea>`;
    } else {
      controlInnerHtml = `<p class="text-[11px] text-slate-500">AI sẽ đọc trực tiếp số liệu ẩn danh hiện có ở tab <strong>${modeMeta.label}</strong> của bạn để phân tích ngay.</p>`;
    }

    let resultHtml = '';
    if (aiAdvisorLoading) {
      resultHtml = `
        <div class="py-10 px-4 rounded-2xl border border-indigo-200/80 bg-indigo-50/40 text-center space-y-3.5">
          <div class="kano-ai-loader-wrap" aria-hidden="true">
            <div class="kano-ai-loader-halo"></div>
            <svg viewBox="0 0 68 68" class="kano-ai-loader-outer">
              <defs>
                <linearGradient id="kanoAiGradOuter" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#38bdf8"></stop>
                  <stop offset="50%" stop-color="#818cf8"></stop>
                  <stop offset="100%" stop-color="#c084fc"></stop>
                </linearGradient>
              </defs>
              <circle cx="34" cy="34" r="30" fill="none" stroke="rgba(129,140,248,0.16)" stroke-width="3.2"></circle>
              <circle cx="34" cy="34" r="30" fill="none" stroke="url(#kanoAiGradOuter)" stroke-width="3.6" stroke-linecap="round" stroke-dasharray="62 130"></circle>
            </svg>
            <svg viewBox="0 0 52 52" class="kano-ai-loader-inner">
              <circle cx="26" cy="26" r="22" fill="none" stroke="rgba(56,189,248,0.45)" stroke-width="2" stroke-linecap="round" stroke-dasharray="16 20 8 24"></circle>
            </svg>
            <i data-lucide="sparkles" class="w-6 h-6 kano-ai-loader-core"></i>
          </div>
          <div class="space-y-1.5">
            <div class="text-sm font-extrabold text-indigo-900">Trợ lý AI đang phân tích dữ liệu ${modeMeta.label}...</div>
            <div class="kano-ai-shimmer-track"><div class="kano-ai-shimmer-bar"></div></div>
            <p class="text-xs text-slate-500 pt-0.5">Thường mất 2–5 giây, không gửi tên hay MSSV cá nhân của bạn.</p>
          </div>
        </div>`;
    } else if (aiAdvisorError) {
      resultHtml = `
        <div class="p-4 rounded-2xl border border-rose-200 bg-rose-50 text-xs text-rose-900 space-y-2">
          <div class="font-extrabold flex items-center gap-1.5"><i data-lucide="alert-circle" class="w-4 h-4 text-rose-600"></i><span>Không thể phân tích lúc này</span></div>
          <p>${escapeHtml(aiAdvisorError)}</p>
        </div>`;
    } else if (cachedEntry && cachedEntry.result) {
      resultHtml = renderResultHtmlForMode(aiActiveMode, cachedEntry);
    } else {
      resultHtml = `
        <div class="py-7 px-4 rounded-2xl border border-dashed border-slate-300 text-center space-y-1.5 text-xs text-slate-500">
          <div class="text-2xl">${modeMeta.icon}✨</div>
          <p class="font-bold text-slate-700">Sẵn sàng phân tích mục ${modeMeta.label}!</p>
          <p>${modeMeta.sub}</p>
        </div>`;
    }

    body.innerHTML = `
      <div class="space-y-4">
        <div class="flex items-center gap-1.5 overflow-x-auto pb-1 study-scroll">${modeBarHtml}</div>
        <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="text-xs font-extrabold text-slate-700">${modeMeta.icon} Chế độ: ${modeMeta.label}</span>
            ${quotaBadge}
          </div>
          ${controlInnerHtml}
          <div class="flex justify-end">
            ${
              user
                ? `<button type="button" onclick="runAiAcademicAnalysis()" ${aiAdvisorLoading ? 'disabled' : ''}
                     class="min-h-[38px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm disabled:opacity-50 inline-flex items-center gap-1.5 transition">
                     <i data-lucide="sparkles" class="w-4 h-4"></i>
                     <span>${cachedEntry?.result ? 'Phân tích lại' : `Phân tích AI (${modeMeta.label})`}</span>
                   </button>`
                : `<button type="button" onclick="closeAiAdvisorModal(); window.openAccountSyncModal && window.openAccountSyncModal();"
                     class="min-h-[38px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition">
                     <i data-lucide="log-in" class="w-4 h-4"></i>
                     <span>Đăng nhập Google để dùng AI</span>
                   </button>`
            }
          </div>
        </div>
        ${resultHtml}
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function openAiAdvisorModal(mode) {
    loadAiAdvisorCache();
    if (mode && AI_MODES.some((m) => m.id === mode)) {
      aiActiveMode = mode;
    }
    aiAdvisorError = '';
    const modal = ensureAiAdvisorModal();
    renderAiAdvisorModalContent();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }

  function switchAiAdvisorMode(mode) {
    if (!AI_MODES.some((m) => m.id === mode) || aiAdvisorLoading) return;
    aiActiveMode = mode;
    aiAdvisorError = '';
    renderAiAdvisorModalContent();
  }

  function closeAiAdvisorModal() {
    const modal = document.getElementById('aiAdvisorModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  window.openAiAdvisorModal = openAiAdvisorModal;
  window.closeAiAdvisorModal = closeAiAdvisorModal;
  window.switchAiAdvisorMode = switchAiAdvisorMode;
  window.setAiAdvisorTargetGpa = (val) => { aiAdvisorTargetGpa = Math.max(1.0, Math.min(4.0, Number(val) || 3.2)); renderAiAdvisorModalContent(); };
  window.setAiStudyInput = (val) => { aiStudyInputText = String(val || '').slice(0, 1200); };
  window.setAiKanbanInput = (val) => { aiKanbanInputText = String(val || '').slice(0, 1200); };
  window.runAiAcademicAnalysis = runAiAcademicAnalysis;
  window.addSingleAiPlanToKanban = addSingleAiPlanToKanban;
  window.addSingleAiPlanToDailyLog = addSingleAiPlanToDailyLog;
  window.importAllAiPlanToDailyLog = importAllAiPlanToDailyLog;
  window.importAllAiPlanToKanbanAndDailyLog = importAllAiPlanToKanbanAndDailyLog;
  window.addAiFlashcardToStudy = addAiFlashcardToStudy;
  window.addAllAiFlashcardsToStudy = addAllAiFlashcardsToStudy;
  window.addAiKanbanTask = addAiKanbanTask;
  window.addAllAiKanbanTasks = addAllAiKanbanTasks;
  window.addAiTomorrowPlan = addAiTomorrowPlan;

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAiAdvisorModal();
  });
})();
