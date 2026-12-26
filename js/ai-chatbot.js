// ============================================================================
// KANO SINH VIÊN — IN-WEB AI CHATBOT (CONTEXT-AWARE + 1-CLICK ACTIONS)
// - Floating button + sleek chat panel synced with current app theme
// - Reads live Timetable, Exams, Grades, Kanban Tasks, Finance & 24h Plans
// - Executes 1-click actions (add expense/income, Kanban task, 24h plan, open tab)
// ============================================================================
(function () {
  const CHAT_ENDPOINT = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/ai-advisor';
  const CHAT_STORAGE_KEY = 'kano_sv_ai_chat_history_v1';
  const MAX_STORED_MESSAGES = 24;

  const QUICK_PROMPTS = [
    'Hôm nay & ngày mai mình có lịch học hay lịch thi gì?',
    'Ghi chi 35k cơm trưa và thêm việc ôn bài 2 tiếng vào Kanban',
    'Tổng quan công việc đang tồn và chi tiêu gần đây của mình',
    'Gợi ý khung giờ trống tối nay để ôn tập hiệu quả',
  ];

  let chatOpen = false;
  let chatLoading = false;
  let chatMessages = loadChatHistory();
  let chatLatestQuota = null;

  function loadChatHistory() {
    try {
      const raw = localStorage.getItem(CHAT_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(-MAX_STORED_MESSAGES) : [];
    } catch (_) {
      return [];
    }
  }

  function saveChatHistory() {
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(chatMessages.slice(-MAX_STORED_MESSAGES)));
    } catch (_) {}
  }

  function escapeHtmlSafe(str) {
    if (typeof escapeHtml === 'function') return escapeHtml(str);
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatChatMarkdown(text) {
    const safe = escapeHtmlSafe(String(text || '').trim());
    return safe
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/70 text-[11px]">$1</code>')
      .replace(/\n/g, '<br>');
  }

  function getIsoDateOffset(offsetDays = 0) {
    if (typeof getOffsetDateStr === 'function') return getOffsetDateStr(offsetDays);
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getSignedInUser() {
    try {
      if (typeof window.getKanoCurrentUser === 'function') {
        const u = window.getKanoCurrentUser();
        if (u && u.uid) return u;
      }
      if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
        const app = firebase.apps.find((a) => a.name === 'kano-cloud') || firebase.apps[0];
        if (app && typeof app.auth === 'function') return app.auth().currentUser || null;
      }
    } catch (_) {}
    return null;
  }

  function buildStudentLiveContext() {
    const today = getIsoDateOffset(0);
    const tomorrow = getIsoDateOffset(1);

    // Timetable classes & exams from dailyLogPlans (auto-synced) or examEntries
    const plansArr = typeof dailyLogPlans !== 'undefined' && Array.isArray(dailyLogPlans) ? dailyLogPlans : [];
    const todayPlans = plansArr
      .filter((p) => p && p.date === today)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''))
      .slice(0, 14)
      .map((p) => ({ start: p.startTime, end: p.endTime, name: String(p.name || '').slice(0, 60) }));

    const tomorrowPlans = plansArr
      .filter((p) => p && p.date === tomorrow)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''))
      .slice(0, 10)
      .map((p) => ({ start: p.startTime, end: p.endTime, name: String(p.name || '').slice(0, 60) }));

    // Active Kanban tasks
    const activeTasks =
      typeof tasks !== 'undefined' && Array.isArray(tasks)
        ? tasks
            .filter((t) => t && !t.completed)
            .slice(0, 10)
            .map((t) => ({
              title: String(t.title || '').slice(0, 70),
              category: t.category || 'must',
              deadline: t.deadline || '',
              hours: Number(t.hours) || 1,
            }))
        : [];

    // Upcoming exams
    const examsArr = typeof examEntries !== 'undefined' && Array.isArray(examEntries) ? examEntries : [];
    const upcomingExams = examsArr
      .filter((e) => e && e.date && e.date >= today)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .slice(0, 6)
      .map((e) => ({
        date: e.date,
        time: e.startTime || e.time || '',
        subject: String(e.subject || e.name || '').slice(0, 60),
        room: e.room || '',
      }));

    // Grades summary
    let gpaSummary = null;
    if (typeof gradeEntries !== 'undefined' && Array.isArray(gradeEntries) && gradeEntries.length > 0) {
      const graded = gradeEntries.filter((g) => g && Number(g.score4) > 0);
      const totalCr = graded.reduce((s, g) => s + (Number(g.credits) || 0), 0);
      const weighted = graded.reduce((s, g) => s + (Number(g.score4) || 0) * (Number(g.credits) || 0), 0);
      gpaSummary = {
        totalCourses: gradeEntries.length,
        gpa4: totalCr > 0 ? Number((weighted / totalCr).toFixed(2)) : null,
      };
    }

    // Finance summary (this month)
    let financeSummary = null;
    if (typeof financeState !== 'undefined' && financeState && Array.isArray(financeState.transactions)) {
      const monthPrefix = today.slice(0, 7);
      let monthIncome = 0;
      let monthExpense = 0;
      financeState.transactions.forEach((tx) => {
        if (!tx || !String(tx.date || '').startsWith(monthPrefix)) return;
        const amt = Number(tx.amount) || 0;
        if (tx.type === 'income') monthIncome += amt;
        else monthExpense += amt;
      });
      financeSummary = {
        month: monthPrefix,
        monthIncome,
        monthExpense,
        balance: monthIncome - monthExpense,
        budget: Number(financeState.monthlyBudget) || 0,
      };
    }

    return {
      today,
      tomorrow,
      todayPlans,
      tomorrowPlans,
      activeTasks,
      upcomingExams,
      gpaSummary,
      financeSummary,
    };
  }

  function normalizeHHMM(val) {
    const str = String(val || '').trim().replace(/[hH]/g, ':');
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

  function executeKanoAiChatAction(msgIdx, actIdx) {
    const msg = chatMessages[msgIdx];
    const act = msg && Array.isArray(msg.actions) ? msg.actions[actIdx] : null;
    if (!act || act._done) return;

    const type = String(act.type || '').trim();
    let success = false;

    if ((type === 'add_expense' || type === 'add_income') && typeof financeState !== 'undefined' && Array.isArray(financeState.transactions)) {
      const amount = Math.max(1000, Math.round(Number(act.amount) || 0));
      const title = String(act.title || act.label || (type === 'add_income' ? 'Thu nhập' : 'Chi tiêu')).slice(0, 72);
      const validCats = ['food', 'transport', 'study', 'rent', 'shopping', 'income', 'other'];
      const category = type === 'add_income' ? 'income' : validCats.includes(act.category) ? act.category : 'other';
      financeState.transactions.unshift({
        id: 'f_ai_' + Date.now(),
        type: type === 'add_income' ? 'income' : 'expense',
        title,
        amount,
        category,
        date: getIsoDateOffset(0),
      });
      if (typeof saveFinance === 'function') saveFinance();
      if (typeof renderFinanceTab === 'function') renderFinanceTab();
      if (typeof syncProfileScoresLive === 'function') syncProfileScoresLive();
      if (typeof showToast === 'function') {
        showToast(`💰 Đã ghi ${type === 'add_income' ? 'thu' : 'chi'} ${amount.toLocaleString('vi-VN')}đ (${title})!`);
      }
      success = true;
    } else if (type === 'add_task' && typeof tasks !== 'undefined' && Array.isArray(tasks)) {
      const title = String(act.title || act.label || 'Công việc mới').slice(0, 90);
      const cat = ['must', 'perf', 'attr'].includes(act.category) ? act.category : 'must';
      tasks.unshift({
        id: `t_chat_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        title: `✨ ${title}`,
        category: cat,
        hours: Math.max(0.5, Math.min(8, Number(act.hours) || 1.5)),
        deadline: /^\d{4}-\d{2}-\d{2}$/.test(String(act.deadline || '')) ? act.deadline : '',
        note: 'Tạo từ Trợ lý Chat Kano AI',
        completed: false,
        createdAt: Date.now(),
      });
      if (typeof saveTasks === 'function') saveTasks();
      if (typeof renderDashboard === 'function') renderDashboard();
      if (typeof showToast === 'function') showToast(`⚡ Đã thêm "${title}" vào bảng Kanban!`);
      success = true;
    } else if (type === 'add_plan' && typeof dailyLogPlans !== 'undefined' && Array.isArray(dailyLogPlans)) {
      const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(act.date || '')) ? act.date : getIsoDateOffset(0);
      const startTime = normalizeHHMM(act.start || '19:30') || '19:30';
      const endTime = normalizeHHMM(act.end || '21:00') || '21:00';
      const dP = dateStr.split('-').map(Number);
      const sP = startTime.split(':').map(Number);
      const eP = endTime.split(':').map(Number);
      const startMs = new Date(dP[0], dP[1] - 1, dP[2], sP[0], sP[1], 0, 0).getTime();
      const endMs = new Date(dP[0], dP[1] - 1, dP[2], eP[0], eP[1], 0, 0).getTime();
      if (endMs > startMs) {
        const name = String(act.name || act.title || act.label || 'Ôn tập AI').slice(0, 90);
        const sec = Math.max(60, Math.floor((endMs - startMs) / 1000));
        const cat = typeof getDailyLogHexCategory === 'function' ? getDailyLogHexCategory(act.category || 'study') : 'axis-study';
        dailyLogPlans.push({
          id: `dp_chat_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          date: dateStr,
          name,
          category: cat,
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
        if (typeof saveDailyPlans === 'function') saveDailyPlans();
        if (typeof renderDailyLogView === 'function') renderDailyLogView();
        if (typeof showToast === 'function') showToast(`⏱️ Đã xếp "${name}" (${startTime}–${endTime}) vào Đồng hồ 24h!`);
        success = true;
      }
    } else if (type === 'open_tab' && act.tab) {
      if (typeof switchTab === 'function') {
        switchTab(String(act.tab));
        if (window.innerWidth < 768) closeKanoAiChatbot();
        success = true;
      }
    }

    if (success) {
      if (type !== 'open_tab') {
        act._done = true;
        saveChatHistory();
        renderChatMessages();
      }
      if (typeof triggerHaptic === 'function') triggerHaptic(10);
    }
  }

  const AI_FAB_VISIBLE_KEY = 'kano_sv_ai_fab_visible_v1';
  let isAiFabEnabled = true;
  try {
    const savedFabVis = localStorage.getItem(AI_FAB_VISIBLE_KEY);
    if (savedFabVis === '0') isAiFabEnabled = false;
  } catch (_) {}

  function syncKanoAiFabVisibilityUi() {
    const fab = document.getElementById('kanoAiChatFab');
    if (fab) {
      fab.classList.toggle('hidden', !isAiFabEnabled || chatOpen);
    }
    const toggleBtn = document.getElementById('sidebarAiFabToggleBtn');
    const badge = document.getElementById('sidebarAiFabBadge');
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', String(isAiFabEnabled));
      toggleBtn.title = isAiFabEnabled ? 'Tắt nút nổi Trợ lý Kano AI' : 'Bật nút nổi Trợ lý Kano AI';
    }
    if (badge) {
      badge.textContent = isAiFabEnabled ? 'Đang bật' : 'Đang tắt';
      badge.className = isAiFabEnabled
        ? 'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-indigo-600 text-white shrink-0'
        : 'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-200 text-slate-600 shrink-0';
    }
  }

  function toggleKanoAiFabVisible(forceVal) {
    isAiFabEnabled = typeof forceVal === 'boolean' ? forceVal : !isAiFabEnabled;
    try {
      localStorage.setItem(AI_FAB_VISIBLE_KEY, isAiFabEnabled ? '1' : '0');
    } catch (_) {}
    if (!isAiFabEnabled && chatOpen) {
      closeKanoAiChatbot();
    }
    syncKanoAiFabVisibilityUi();
    if (isAiFabEnabled && typeof repositionFloatingWidgetsForBell === 'function') {
      requestAnimationFrame(() => repositionFloatingWidgetsForBell(false));
    }
    if (typeof triggerHaptic === 'function') triggerHaptic(10);
    if (typeof showToast === 'function') {
      showToast(isAiFabEnabled ? 'Đã bật nút nổi Kano AI' : 'Đã tắt nút nổi Kano AI (bật lại trong Menu trái)');
    }
  }

  function ensureChatbotDom() {
    if (document.getElementById('kanoAiChatFab')) return;

    const fab = document.createElement('div');
    fab.id = 'kanoAiChatFab';
    fab.setAttribute('role', 'button');
    fab.setAttribute('tabindex', '0');
    fab.className = 'kano-ai-chat-fab hover-card';
    fab.setAttribute('aria-label', 'Mở Trợ lý Chat Kano AI (kéo để di chuyển)');
    fab.setAttribute('title', 'Chat với Trợ lý AI Kano · Kéo để di chuyển');
    fab.onclick = (e) => {
      if (e.target && e.target.closest && e.target.closest('.hex-hud-close')) return;
      if (fab.dataset.justDragged === '1') return;
      toggleKanoAiChatbot();
    };
    fab.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleKanoAiChatbot();
      }
    };
    fab.innerHTML = `
      <button type="button" onclick="event.stopPropagation(); if (typeof toggleKanoAiFabVisible === 'function') toggleKanoAiFabVisible(false);"
        title="Tắt nút nổi Kano AI" aria-label="Tắt nút nổi Kano AI"
        class="hover-reveal-inline hex-hud-close absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full border text-[10px] font-bold flex items-center justify-center shadow-xs transition">
        ×
      </button>
      <span class="kano-ai-chat-fab-icon"><i data-lucide="sparkles" class="w-4 h-4"></i></span>
      <span class="kano-ai-chat-fab-label">Kano AI</span>
    `;
    document.body.appendChild(fab);
    syncKanoAiFabVisibilityUi();
    if (typeof initDraggableAiFab === 'function') {
      initDraggableAiFab();
    }

    const panel = document.createElement('section');
    panel.id = 'kanoAiChatPanel';
    panel.className = 'kano-ai-chat-panel hidden';
    panel.setAttribute('aria-label', 'Trợ lý Chat Kano AI');
    panel.innerHTML = `
      <header id="kanoAiChatHeader" class="kano-ai-chat-header" title="Kéo để di chuyển khung chat">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="kano-ai-chat-avatar">
            <i data-lucide="sparkles" class="w-4 h-4"></i>
          </div>
          <div class="min-w-0">
            <div class="text-xs sm:text-sm font-extrabold truncate">Trợ lý Chat Kano AI</div>
            <div id="kanoAiChatSub" class="text-[10.5px] opacity-75 truncate">Hiểu TKB · Điểm · Tài chính · Đồng hồ 24h</div>
          </div>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" onclick="clearKanoAiChatHistory()" title="Xóa đoạn chat" aria-label="Xóa đoạn chat"
            class="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
          <button type="button" onclick="closeKanoAiChatbot()" title="Thu gọn" aria-label="Thu gọn"
            class="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
      </header>
      <div id="kanoAiChatBody" class="kano-ai-chat-body"></div>
      <form id="kanoAiChatForm" class="kano-ai-chat-footer" onsubmit="handleKanoAiChatSubmit(event)">
        <textarea id="kanoAiChatInput" rows="1" maxlength="1500"
          placeholder="Hỏi lịch học, ghi chi tiêu, xếp giờ ôn bài..."
          class="kano-ai-chat-input"
          oninput="autoResizeKanoAiChatInput(this)"
          onkeydown="handleKanoAiChatKeydown(event)"></textarea>
        <button id="kanoAiChatSendBtn" type="submit" class="kano-ai-chat-send" aria-label="Gửi tin nhắn">
          <i data-lucide="send-horizontal" class="w-4 h-4"></i>
        </button>
      </form>
    `;
    document.body.appendChild(panel);
    if (typeof initDraggableAiPanel === 'function') {
      initDraggableAiPanel();
    }
    if (window.lucide?.createIcons) lucide.createIcons();
  }

  function renderChatMessages() {
    const body = document.getElementById('kanoAiChatBody');
    const sub = document.getElementById('kanoAiChatSub');
    if (!body) return;

    if (sub && chatLatestQuota) {
      sub.textContent = `Còn ${chatLatestQuota.remaining}/${chatLatestQuota.limit} lượt AI tuần này`;
    }

    const user = getSignedInUser();
    const parts = [];

    if (!user) {
      parts.push(`
        <div class="kano-ai-chat-notice">
          <span>Đăng nhập Google để trò chuyện và cho AI thao tác trên dữ liệu của bạn.</span>
          <button type="button" onclick="window.openAccountSyncModal && window.openAccountSyncModal()"
            class="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shrink-0 transition">
            Đăng nhập
          </button>
        </div>
      `);
    }

    if (chatMessages.length === 0) {
      const chipsHtml = QUICK_PROMPTS.map(
        (q) => `<button type="button" onclick="sendKanoAiChatMessage(${JSON.stringify(q).replace(/"/g, '&quot;')})" class="kano-ai-chat-chip">${escapeHtmlSafe(q)}</button>`
      ).join('');
      parts.push(`
        <div class="kano-ai-chat-welcome">
          <div class="text-xs font-extrabold mb-1">Chào bạn! Mình là Trợ lý Kano AI ✨</div>
          <p class="text-[11.5px] opacity-80 leading-relaxed mb-3">
            Bạn có thể hỏi lịch học, lịch thi, điểm GPA, hoặc nhắn tự nhiên như <em>"Ghi chi 35k ăn trưa"</em>, <em>"Xếp 2 tiếng tối nay ôn bài"</em> để mình thao tác giúp ngay!
          </p>
          <div class="flex flex-col gap-1.5">${chipsHtml}</div>
        </div>
      `);
    } else {
      chatMessages.forEach((m, msgIdx) => {
        const isUser = m.role === 'user';
        const actionsHtml =
          !isUser && Array.isArray(m.actions) && m.actions.length > 0
            ? `<div class="mt-2 flex flex-wrap gap-1.5">
                ${m.actions
                  .map((act, actIdx) => {
                    const done = Boolean(act._done);
                    return `<button type="button" ${done ? 'disabled' : ''} onclick="executeKanoAiChatAction(${msgIdx}, ${actIdx})"
                      class="kano-ai-chat-action-btn ${done ? 'is-done' : ''}">
                      ${done ? '✓ ' : '⚡ '}${escapeHtmlSafe(act.label || act.title || 'Thực hiện')}
                    </button>`;
                  })
                  .join('')}
              </div>`
            : '';

        const isLastMsg = msgIdx === chatMessages.length - 1;
        const followUpsHtml =
          !isUser && isLastMsg && !chatLoading && Array.isArray(m.followUps) && m.followUps.length > 0
            ? `<div class="mt-2 flex flex-wrap gap-1.5">
                ${m.followUps
                  .slice(0, 2)
                  .map(
                    (f) => `<button type="button" onclick="sendKanoAiChatMessage(${JSON.stringify(String(f)).replace(/"/g, '&quot;')})"
                      class="kano-ai-chat-followup">${escapeHtmlSafe(f)}</button>`
                  )
                  .join('')}
              </div>`
            : '';

        parts.push(`
          <div class="kano-ai-chat-row ${isUser ? 'is-user' : 'is-bot'}">
            <div class="kano-ai-chat-bubble ${isUser ? 'is-user' : 'is-bot'}">
              <div>${formatChatMarkdown(m.text)}</div>
              ${actionsHtml}
            </div>
            ${followUpsHtml}
          </div>
        `);
      });
    }

    if (chatLoading) {
      parts.push(`
        <div class="kano-ai-chat-row is-bot">
          <div class="kano-ai-chat-bubble is-bot">
            <span class="kano-ai-chat-typing"><i></i><i></i><i></i></span>
          </div>
        </div>
      `);
    }

    body.innerHTML = parts.join('');
    body.scrollTop = body.scrollHeight;
  }

  async function sendKanoAiChatMessage(rawText) {
    const text = String(rawText || '').trim();
    if (!text || chatLoading) return;

    const user = getSignedInUser();
    if (!user || !user.uid) {
      if (typeof showToast === 'function') showToast('Vui lòng đăng nhập Google để trò chuyện với Trợ lý Kano AI.');
      if (typeof openAccountSyncModal === 'function') openAccountSyncModal();
      return;
    }

    if (!chatOpen) openKanoAiChatbot();

    const inputEl = document.getElementById('kanoAiChatInput');
    if (inputEl) {
      inputEl.value = '';
      inputEl.style.height = 'auto';
    }

    const historyForApi = chatMessages.slice(-6).map((m) => ({
      role: m.role === 'user' ? 'user' : 'assistant',
      text: String(m.text || '').slice(0, 350),
    }));

    chatMessages.push({ role: 'user', text, ts: Date.now() });
    chatLoading = true;
    saveChatHistory();
    renderChatMessages();

    const sendBtn = document.getElementById('kanoAiChatSendBtn');
    if (sendBtn) sendBtn.disabled = true;

    try {
      const idToken = typeof user.getIdToken === 'function' ? await user.getIdToken() : '';
      const resp = await fetch(CHAT_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          uid: user.uid,
          mode: 'chat',
          snapshot: {
            message: text,
            history: historyForApi,
            context: buildStudentLiveContext(),
          },
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (data?.quota) chatLatestQuota = data.quota;

      if (!resp.ok || !data?.ok) {
        chatMessages.push({
          role: 'assistant',
          text: String(data?.error || 'Xin lỗi, mình chưa thể phản hồi lúc này. Bạn thử nhắn lại sau vài giây nhé!'),
          actions: [],
          followUps: [],
          ts: Date.now(),
        });
      } else {
        const res = data?.result || {};
        const replyText = String(res.reply || res.summary || 'Mình đã nhận được yêu cầu của bạn!').trim();
        const actions = Array.isArray(res.actions) ? res.actions.slice(0, 3) : [];
        const followUps = Array.isArray(res.followUps) ? res.followUps.slice(0, 2) : [];
        chatMessages.push({
          role: 'assistant',
          text: replyText,
          actions,
          followUps,
          ts: Date.now(),
        });
      }
    } catch (err) {
      chatMessages.push({
        role: 'assistant',
        text: `Không thể kết nối Trợ lý AI lúc này (${String(err?.message || 'lỗi mạng')}).`,
        actions: [],
        followUps: [],
        ts: Date.now(),
      });
    } finally {
      chatLoading = false;
      saveChatHistory();
      renderChatMessages();
      if (sendBtn) sendBtn.disabled = false;
      const inp = document.getElementById('kanoAiChatInput');
      if (inp && chatOpen) inp.focus();
    }
  }

  function handleKanoAiChatSubmit(e) {
    if (e) e.preventDefault();
    const inputEl = document.getElementById('kanoAiChatInput');
    if (!inputEl) return;
    sendKanoAiChatMessage(inputEl.value);
  }

  let chatEnterArmedAt = 0;
  let chatEnterArmTimer = null;

  function resetChatEnterArm() {
    chatEnterArmedAt = 0;
    if (chatEnterArmTimer) {
      clearTimeout(chatEnterArmTimer);
      chatEnterArmTimer = null;
    }
    const sendBtn = document.getElementById('kanoAiChatSendBtn');
    if (sendBtn) sendBtn.removeAttribute('data-enter-armed');
  }

  function autoResizeKanoAiChatInput(el) {
    const inp = el || document.getElementById('kanoAiChatInput');
    if (!inp) return;
    resetChatEnterArm();
    inp.style.height = 'auto';
    inp.style.height = `${Math.min(180, Math.max(54, inp.scrollHeight))}px`;
  }

  function handleKanoAiChatKeydown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      const inp = document.getElementById('kanoAiChatInput');
      if (!inp || !inp.value.trim()) return;
      const now = Date.now();
      if (chatEnterArmedAt && now - chatEnterArmedAt <= 2500) {
        resetChatEnterArm();
        handleKanoAiChatSubmit();
      } else {
        chatEnterArmedAt = now;
        const sendBtn = document.getElementById('kanoAiChatSendBtn');
        if (sendBtn) sendBtn.setAttribute('data-enter-armed', '1');
        if (typeof showToast === 'function') {
          showToast('Nhấn Enter lần nữa để gửi tin nhắn');
        }
        if (chatEnterArmTimer) clearTimeout(chatEnterArmTimer);
        chatEnterArmTimer = setTimeout(resetChatEnterArm, 2600);
      }
    } else if (chatEnterArmedAt && e.key !== 'Shift' && e.key !== 'Control' && e.key !== 'Alt') {
      resetChatEnterArm();
    }
  }

  function openKanoAiChatbot() {
    ensureChatbotDom();
    chatOpen = true;
    const panel = document.getElementById('kanoAiChatPanel');
    const fab = document.getElementById('kanoAiChatFab');
    if (fab) {
      fab.classList.add('is-active');
      fab.classList.add('hidden');
    }
    if (panel) {
      panel.classList.remove('hidden');
      panel.classList.add('is-open');
      if (typeof initDraggableAiPanel === 'function') initDraggableAiPanel();
      if (typeof positionFloatingAiPanel === 'function') positionFloatingAiPanel(false);
      if (typeof positionFloatingHexHud === 'function') positionFloatingHexHud(true);
      if (typeof applySavedFocusPosition === 'function') applySavedFocusPosition(true);
    }
    renderChatMessages();
    if (window.lucide?.createIcons) lucide.createIcons();
    setTimeout(() => {
      const inp = document.getElementById('kanoAiChatInput');
      if (inp) inp.focus();
    }, 60);
  }

  function closeKanoAiChatbot() {
    chatOpen = false;
    const panel = document.getElementById('kanoAiChatPanel');
    const fab = document.getElementById('kanoAiChatFab');
    if (panel) {
      panel.classList.add('hidden');
      panel.classList.remove('is-open');
    }
    if (fab) {
      fab.classList.remove('is-active');
      fab.classList.toggle('hidden', !isAiFabEnabled);
    }
    syncKanoAiFabVisibilityUi();
    if (typeof repositionFloatingWidgetsForBell === 'function') {
      repositionFloatingWidgetsForBell(true);
    }
  }

  function toggleKanoAiChatbot() {
    if (chatOpen) closeKanoAiChatbot();
    else openKanoAiChatbot();
  }

  function clearKanoAiChatHistory() {
    chatMessages = [];
    saveChatHistory();
    renderChatMessages();
    if (typeof showToast === 'function') showToast('Đã xóa lịch sử trò chuyện Kano AI.');
  }

  window.openKanoAiChatbot = openKanoAiChatbot;
  window.closeKanoAiChatbot = closeKanoAiChatbot;
  window.toggleKanoAiChatbot = toggleKanoAiChatbot;
  window.toggleKanoAiFabVisible = toggleKanoAiFabVisible;
  window.isKanoAiFabEnabled = () => isAiFabEnabled;
  window.sendKanoAiChatMessage = sendKanoAiChatMessage;
  window.handleKanoAiChatSubmit = handleKanoAiChatSubmit;
  window.openKanoAiChatbot = openKanoAiChatbot;
  window.autoResizeKanoAiChatInput = autoResizeKanoAiChatInput;
  window.handleKanoAiChatKeydown = handleKanoAiChatKeydown;
  window.executeKanoAiChatAction = executeKanoAiChatAction;
  window.clearKanoAiChatHistory = clearKanoAiChatHistory;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ensureChatbotDom);
  } else {
    ensureChatbotDom();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && chatOpen) closeKanoAiChatbot();
  });
})();
