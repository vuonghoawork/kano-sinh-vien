// ============================================================================
// KANO SINH VIÊN — INTERACTIVE AI PRACTICE QUIZ (Gemini-style Quiz UI)
// Placed above Flashcard AI in Tab Kỹ năng Tự học:
//   - Segmented progress bar, live ✓/✕ counters, A/B/C/D option cards
//   - Collapsible "Gợi ý ▾" pill, "Trước" / "Tiếp theo" pill buttons
//   - Fullscreen focus mode, Retry Wrong, and Save to Self-Study log
// ============================================================================

(function initKanoStudyQuiz() {
  'use strict';

  const QUIZ_API_ENDPOINT = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/ai-advisor';
  const QUIZ_CACHE_KEY = 'kano_sv_study_quiz_v1';

  const SAMPLE_QUIZ = {
    title: 'Verb Tenses News Practice',
    topic: 'Verb Tenses News Practice',
    createdAt: Date.now(),
    questions: [
      {
        question: 'Several universities ______ joint research labs, and the first one opens in October.',
        options: ['establish', 'will establish', 'were establishing', 'have established'],
        answer: 3,
        hint: 'Hành động đã hoàn thành trong quá khứ gần và để lại kết quả ở hiện tại (phòng lab đầu tiên sắp mở vào tháng 10).',
        explanation: 'Dùng thì Hiện tại hoàn thành (have established) để diễn tả việc các trường đại học đã thành lập xong các phòng thí nghiệm và kết quả hiện tại là phòng đầu tiên mở cửa vào tháng 10.',
      },
      {
        question: 'By the time the conference starts next Monday, the committee ______ all keynote schedules.',
        options: ['finalizes', 'will have finalized', 'finalized', 'is finalizing'],
        answer: 1,
        hint: 'Chú ý cụm từ "By the time + mốc thời gian tương lai".',
        explanation: 'Cấu trúc "By the time + Hiện tại đơn (chỉ tương lai), S + will have + V3/ed" dùng thì Tương lai hoàn thành.',
      },
      {
        question: 'The city council announced yesterday that public transit fares ______ unchanged until next year.',
        options: ['remain', 'will remain', 'would remain', 'have remained'],
        answer: 2,
        hint: 'Đây là câu tường thuật với động từ chính ở quá khứ ("announced yesterday").',
        explanation: 'Trong câu tường thuật có động từ giới thiệu ở quá khứ (announced), "will" được lùi thì thành "would remain".',
      },
      {
        question: 'While engineers ______ the bridge structure, inspectors discovered minor cracks near the foundation.',
        options: ['upgraded', 'were upgrading', 'have upgraded', 'had upgraded'],
        answer: 1,
        hint: 'Một hành động đang diễn ra trong quá khứ thì hành động khác xen vào.',
        explanation: 'Dùng Quá khứ tiếp diễn (were upgrading) cho hành động nền đang diễn ra, và Quá khứ đơn (discovered) cho sự việc xen vào.',
      },
      {
        question: 'Renewable energy output in the region ______ by more than 30 percent since 2022.',
        options: ['grew', 'grows', 'has grown', 'was growing'],
        answer: 2,
        hint: 'Từ khóa "since 2022" là dấu hiệu kinh điển của thì nào?',
        explanation: 'Cụm "since + mốc thời gian" đi với thì Hiện tại hoàn thành (has grown).',
      },
    ],
  };

  let quizCollapsed = !(typeof window.getSidebarOpenState === 'function' && window.getSidebarOpenState('studyQuizOpen', false));
  let quizFullscreen = false;
  let quizTopicInput = '';
  let quizCount = 10;
  let quizLoading = false;
  let quizError = '';
  let quizDeck = null; // { title, topic, questions: [{ question, options, answer, hint, explanation }], createdAt }
  let quizActiveIndices = [];
  let quizCursor = 0;
  let quizAnswers = {}; // { [qIdx]: selectedOptionIndex }
  let quizHintOpen = false;
  let quizFinished = false;
  let quizMoreModalOpen = false;
  let quizStudyGuideOpen = false;
  let quizMoreCfg = {
    focus: 'all', // 'all' | 'weak'
    count: 10, // 5 | 10 | 20 | custom
    customCount: false,
    difficulty: 'same', // 'easier' | 'same' | 'harder'
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function loadQuizCache() {
    try {
      const raw = localStorage.getItem(QUIZ_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.deck && Array.isArray(parsed.deck.questions) && parsed.deck.questions.length > 0) {
        quizDeck = parsed.deck;
        quizTopicInput = parsed.topicInput || parsed.deck.topic || '';
        quizActiveIndices = Array.isArray(parsed.activeIndices) && parsed.activeIndices.length
          ? parsed.activeIndices.filter((i) => i >= 0 && i < quizDeck.questions.length)
          : quizDeck.questions.map((_, i) => i);
        quizCursor = Math.max(0, Math.min(quizActiveIndices.length - 1, Number(parsed.cursor) || 0));
        quizAnswers = parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {};
        quizFinished = Boolean(parsed.finished);
      }
    } catch (_) {}
  }

  function saveQuizCache() {
    try {
      if (!quizDeck) {
        localStorage.removeItem(QUIZ_CACHE_KEY);
        return;
      }
      localStorage.setItem(
        QUIZ_CACHE_KEY,
        JSON.stringify({
          deck: quizDeck,
          topicInput: quizTopicInput,
          activeIndices: quizActiveIndices,
          cursor: quizCursor,
          answers: quizAnswers,
          finished: quizFinished,
        })
      );
    } catch (_) {}
  }

  function getSignedInUser() {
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

  function computeQuizStats() {
    let correct = 0;
    let wrong = 0;
    if (!quizDeck) return { correct, wrong, answered: 0, total: 0 };
    quizActiveIndices.forEach((qIdx) => {
      const picked = quizAnswers[qIdx];
      if (picked === undefined || picked === null) return;
      if (picked === quizDeck.questions[qIdx]?.answer) correct++;
      else wrong++;
    });
    return { correct, wrong, answered: correct + wrong, total: quizActiveIndices.length };
  }

  function toggleStudyQuizCollapsed(forceOpen) {
    quizCollapsed = typeof forceOpen === 'boolean' ? !forceOpen : !quizCollapsed;
    if (typeof window.setSidebarOpenState === 'function') window.setSidebarOpenState('studyQuizOpen', !quizCollapsed);
    renderStudyQuizSection();
  }
  window.toggleStudyQuizCollapsed = toggleStudyQuizCollapsed;

  function setStudyQuizCount(n) {
    quizCount = Math.max(3, Math.min(15, Number(n) || 10));
    renderStudyQuizSection();
  }
  window.setStudyQuizCount = setStudyQuizCount;

  function loadSampleStudyQuiz() {
    quizDeck = JSON.parse(JSON.stringify(SAMPLE_QUIZ));
    quizTopicInput = quizDeck.topic;
    quizActiveIndices = quizDeck.questions.map((_, i) => i);
    quizCursor = 0;
    quizAnswers = {};
    quizHintOpen = false;
    quizFinished = false;
    quizError = '';
    quizCollapsed = false;
    if (typeof window.setSidebarOpenState === 'function') window.setSidebarOpenState('studyQuizOpen', true);
    saveQuizCache();
    renderStudyQuizSection();
  }
  window.loadSampleStudyQuiz = loadSampleStudyQuiz;

  async function generateStudyAiQuiz(event, customOpts = null) {
    if (event) event.preventDefault();
    const inputEl = document.getElementById('studyAiQuizTopicInput');
    const topic = String(customOpts?.topic ?? (inputEl ? inputEl.value : quizTopicInput)).trim().slice(0, 400);
    quizTopicInput = topic;

    if (!topic) {
      if (typeof showToast === 'function') showToast('Hãy nhập chủ đề bài tập trước nhé!');
      if (inputEl) inputEl.focus();
      return;
    }

    const user = getSignedInUser();
    if (!user || !user.uid) {
      if (typeof showToast === 'function') showToast('Vui lòng đăng nhập Google để tạo bài tập bằng AI (hoặc bấm "Đề mẫu" để thử ngay)!');
      if (typeof window.openAccountSyncModal === 'function') window.openAccountSyncModal();
      return;
    }

    if (quizLoading) return;
    const reqCount = Math.max(3, Math.min(20, Number(customOpts?.count) || quizCount));
    quizLoading = true;
    quizError = '';
    quizMoreModalOpen = false;
    quizStudyGuideOpen = false;
    quizCollapsed = false;
    renderStudyQuizSection();

    try {
      const idToken = await user.getIdToken();
      const resp = await fetch(QUIZ_API_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          uid: user.uid,
          mode: 'quiz',
          snapshot: {
            topic,
            count: reqCount,
            ...(customOpts?.focus ? { focus: customOpts.focus } : {}),
            ...(customOpts?.difficulty ? { difficulty: customOpts.difficulty } : {}),
            ...(Array.isArray(customOpts?.weakNotes) && customOpts.weakNotes.length ? { weakNotes: customOpts.weakNotes } : {}),
          },
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok) {
        throw new Error(data?.error || `Lỗi máy chủ AI (HTTP ${resp.status})`);
      }
      const rawQs = Array.isArray(data?.result?.questions) ? data.result.questions : [];
      const cleaned = rawQs
        .map((q) => {
          const opts = Array.isArray(q?.options) ? q.options.map((o) => String(o || '').trim()).filter(Boolean).slice(0, 4) : [];
          if (!q?.question || opts.length < 2) return null;
          while (opts.length < 4) opts.push(`Lựa chọn ${opts.length + 1}`);
          const ans = Math.max(0, Math.min(opts.length - 1, Number(q.answer) || 0));
          return {
            question: String(q.question).trim(),
            options: opts,
            answer: ans,
            hint: String(q.hint || '').trim(),
            explanation: String(q.explanation || '').trim(),
          };
        })
        .filter(Boolean);

      if (!cleaned.length) {
        throw new Error('AI chưa trả về câu hỏi hợp lệ. Hãy thử lại với chủ đề cụ thể hơn.');
      }

      quizDeck = {
        title: String(data?.result?.title || topic).trim(),
        topic,
        questions: cleaned,
        createdAt: Date.now(),
      };
      quizActiveIndices = cleaned.map((_, i) => i);
      quizCursor = 0;
      quizAnswers = {};
      quizHintOpen = false;
      quizFinished = false;
      saveQuizCache();
      if (typeof triggerHaptic === 'function') triggerHaptic(14);
      if (typeof showToast === 'function') showToast(`✨ Đã tạo ${cleaned.length} câu bài tập: ${quizDeck.title}`);
    } catch (err) {
      quizError = String(err?.message || err || 'Không tạo được bài tập AI lúc này.');
    } finally {
      quizLoading = false;
      renderStudyQuizSection();
    }
  }
  window.generateStudyAiQuiz = generateStudyAiQuiz;

  function selectStudyQuizOption(optIdx) {
    if (!quizDeck || quizFinished) return;
    const qIdx = quizActiveIndices[quizCursor];
    if (qIdx === undefined || quizAnswers[qIdx] !== undefined) return;
    quizAnswers[qIdx] = optIdx;
    saveQuizCache();
    if (typeof triggerHaptic === 'function') {
      triggerHaptic(optIdx === quizDeck.questions[qIdx].answer ? 10 : 18);
    }
    renderStudyQuizSection();
  }
  window.selectStudyQuizOption = selectStudyQuizOption;

  function toggleStudyQuizHint() {
    quizHintOpen = !quizHintOpen;
    renderStudyQuizSection();
  }
  window.toggleStudyQuizHint = toggleStudyQuizHint;

  function stepStudyQuiz(delta) {
    if (!quizDeck || !quizActiveIndices.length) return;
    const next = quizCursor + delta;
    if (next < 0) return;
    if (next >= quizActiveIndices.length) {
      quizFinished = true;
      quizHintOpen = false;
      saveQuizCache();
      renderStudyQuizSection();
      return;
    }
    quizCursor = next;
    quizHintOpen = false;
    saveQuizCache();
    renderStudyQuizSection();
  }
  window.stepStudyQuiz = stepStudyQuiz;

  function jumpStudyQuiz(pos) {
    if (!quizDeck || pos < 0 || pos >= quizActiveIndices.length) return;
    quizFinished = false;
    quizCursor = pos;
    quizHintOpen = false;
    saveQuizCache();
    renderStudyQuizSection();
  }
  window.jumpStudyQuiz = jumpStudyQuiz;

  function resetStudyQuiz(wrongOnly = false) {
    if (!quizDeck) return;
    if (wrongOnly) {
      const missed = quizActiveIndices.filter((qIdx) => quizAnswers[qIdx] !== quizDeck.questions[qIdx]?.answer);
      if (!missed.length) return;
      quizActiveIndices = missed;
      missed.forEach((qIdx) => { delete quizAnswers[qIdx]; });
    } else {
      quizActiveIndices = quizDeck.questions.map((_, i) => i);
      quizAnswers = {};
    }
    quizCursor = 0;
    quizHintOpen = false;
    quizFinished = false;
    saveQuizCache();
    renderStudyQuizSection();
  }
  window.resetStudyQuiz = resetStudyQuiz;

  function clearStudyQuizDeck() {
    quizDeck = null;
    quizActiveIndices = [];
    quizCursor = 0;
    quizAnswers = {};
    quizHintOpen = false;
    quizFinished = false;
    quizFullscreen = false;
    quizError = '';
    saveQuizCache();
    renderStudyQuizSection();
  }
  window.clearStudyQuizDeck = clearStudyQuizDeck;

  function toggleStudyQuizFullscreen() {
    quizFullscreen = !quizFullscreen;
    renderStudyQuizSection();
  }
  window.toggleStudyQuizFullscreen = toggleStudyQuizFullscreen;

  function saveStudyQuizToStudyLog() {
    if (!quizDeck) return;
    const stats = computeQuizStats();
    const pct = stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0;
    if (typeof studyLogs !== 'undefined' && Array.isArray(studyLogs)) {
      const today = new Date().toISOString().slice(0, 10);
      studyLogs.unshift({
        id: 'sl_quiz_' + Date.now(),
        subject: quizDeck.title || 'Bài tập AI',
        technique: 'practice_testing',
        note: `Làm bài tập AI: ${stats.correct}/${stats.total} câu đúng (${pct}%)`,
        date: today,
        nextReview: today,
        stage: 0,
        updatedAt: Date.now(),
      });
      if (typeof saveStudyLogs === 'function') saveStudyLogs();
      if (typeof renderStudyTab === 'function') renderStudyTab();
    }
    if (typeof recordGamificationEvent === 'function') {
      recordGamificationEvent('study_session', { source: 'ai_quiz', score: pct });
    }
    if (typeof showToast === 'function') {
      showToast(`✅ Đã lưu kết quả "${quizDeck.title}" (${stats.correct}/${stats.total} đúng) vào Nhật ký Tự học!`);
    }
  }
  window.saveStudyQuizToStudyLog = saveStudyQuizToStudyLog;

  function openStudyQuizMoreModal() {
    quizMoreModalOpen = true;
    renderStudyQuizSection();
  }
  window.openStudyQuizMoreModal = openStudyQuizMoreModal;

  function closeStudyQuizMoreModal() {
    quizMoreModalOpen = false;
    renderStudyQuizSection();
  }
  window.closeStudyQuizMoreModal = closeStudyQuizMoreModal;

  function setStudyQuizMoreFocus(val) {
    quizMoreCfg.focus = val === 'weak' ? 'weak' : 'all';
    renderStudyQuizSection();
  }
  window.setStudyQuizMoreFocus = setStudyQuizMoreFocus;

  function setStudyQuizMoreCount(val, isCustom = false) {
    quizMoreCfg.customCount = Boolean(isCustom);
    if (!isCustom) {
      quizMoreCfg.count = Math.max(3, Math.min(20, Number(val) || 10));
    }
    renderStudyQuizSection();
  }
  window.setStudyQuizMoreCount = setStudyQuizMoreCount;

  function setStudyQuizMoreDifficulty(val) {
    quizMoreCfg.difficulty = ['easier', 'same', 'harder'].includes(val) ? val : 'same';
    renderStudyQuizSection();
  }
  window.setStudyQuizMoreDifficulty = setStudyQuizMoreDifficulty;

  function submitStudyQuizMoreQuestions() {
    if (!quizDeck) return;
    let countVal = quizMoreCfg.count;
    if (quizMoreCfg.customCount) {
      const inp = document.getElementById('studyQuizMoreCustomCount');
      countVal = Math.max(3, Math.min(20, parseInt(inp?.value, 10) || 10));
      quizMoreCfg.count = countVal;
    }
    const weakNotes = quizActiveIndices
      .filter((qIdx) => quizAnswers[qIdx] !== quizDeck.questions[qIdx]?.answer)
      .map((qIdx) => quizDeck.questions[qIdx]?.question)
      .filter(Boolean)
      .slice(0, 6);
    generateStudyAiQuiz(null, {
      topic: quizDeck.topic || quizDeck.title,
      count: countVal,
      focus: quizMoreCfg.focus,
      difficulty: quizMoreCfg.difficulty,
      weakNotes,
    });
  }
  window.submitStudyQuizMoreQuestions = submitStudyQuizMoreQuestions;

  function reviewStudyQuizAnswers() {
    if (!quizDeck) return;
    quizFinished = false;
    quizCursor = 0;
    quizHintOpen = false;
    quizStudyGuideOpen = false;
    saveQuizCache();
    renderStudyQuizSection();
  }
  window.reviewStudyQuizAnswers = reviewStudyQuizAnswers;

  function sendStudyQuizToFlashcards() {
    if (!quizDeck) return;
    const topicText = quizDeck.topic || quizDeck.title || '';
    if (quizFullscreen) {
      quizFullscreen = false;
      renderStudyQuizSection();
    }
    const fcWrap = document.getElementById('studyAiFlashcardsSection');
    const fcInput = document.getElementById('studyAiFcTopicInput');
    if (fcInput) {
      fcInput.value = topicText;
      fcInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (fcWrap) {
      fcWrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (typeof window.generateStudyAiFlashcards === 'function' && fcInput) {
      window.generateStudyAiFlashcards();
    } else if (typeof showToast === 'function') {
      showToast(`Đã điền chủ đề "${topicText}" xuống mục Flashcard AI bên dưới!`);
    }
  }
  window.sendStudyQuizToFlashcards = sendStudyQuizToFlashcards;

  function toggleStudyQuizGuide() {
    quizStudyGuideOpen = !quizStudyGuideOpen;
    renderStudyQuizSection();
  }
  window.toggleStudyQuizGuide = toggleStudyQuizGuide;

  function buildQuizAnalysisSummary() {
    if (!quizDeck) return { strengths: [], improvements: [], skipped: 0, wrong: 0, correct: 0, total: 0, pct: 0 };
    const strengths = [];
    const improvements = [];
    let correct = 0;
    let wrong = 0;
    let skipped = 0;
    quizActiveIndices.forEach((qIdx, pos) => {
      const q = quizDeck.questions[qIdx];
      if (!q) return;
      const picked = quizAnswers[qIdx];
      if (picked === undefined || picked === null) {
        skipped++;
        improvements.push(`Câu ${pos + 1} (bỏ qua): ${q.question.slice(0, 95)}${q.question.length > 95 ? '…' : ''}`);
      } else if (picked === q.answer) {
        correct++;
        const note = q.explanation || q.hint || q.question;
        strengths.push(`Câu ${pos + 1}: ${note}`);
      } else {
        wrong++;
        const note = q.explanation || `Đáp án đúng là ${['A', 'B', 'C', 'D'][q.answer]}. ${q.options?.[q.answer] || ''}`;
        improvements.push(`Câu ${pos + 1}: ${note}`);
      }
    });
    const total = quizActiveIndices.length;
    const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
    return { strengths, improvements, skipped, wrong, correct, total, pct };
  }

  function renderMoreQuestionsModalHtml(isDark) {
    if (!quizMoreModalOpen) return '';
    const chipCls = (active) =>
      active
        ? (isDark ? 'background:rgba(59,130,246,0.22); border:1px solid #3b82f6; color:#93c5fd;' : 'background:#eff6ff; border:1px solid #2563eb; color:#1d4ed8;')
        : (isDark ? 'background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.14); color:#cbd5e1;' : 'background:#ffffff; border:1px solid #cbd5e1; color:#334155;');
    const cardBg = isDark ? 'background:#1e2025; border:1px solid rgba(255,255,255,0.12); color:#f1f5f9; box-shadow:none;' : 'background:#ffffff; border:1px solid #cbd5e1; color:#0f172a; box-shadow:none;';
    return `
      <div class="fixed inset-0 bg-black/55 flex items-center justify-center p-4" style="z-index:9995;" onclick="if(event.target===this) closeStudyQuizMoreModal()">
        <div class="w-full max-w-sm rounded-2xl p-4 sm:p-5 space-y-4" style="${cardBg}" onclick="event.stopPropagation()">
          <h4 class="text-sm sm:text-base font-extrabold">Thêm câu hỏi khác</h4>

          <div class="space-y-1.5">
            <div class="text-[11.5px] font-bold opacity-80">Tập trung</div>
            <div class="flex flex-wrap gap-1.5">
              <button type="button" onclick="setStudyQuizMoreFocus('all')" style="${chipCls(quizMoreCfg.focus === 'all')}"
                class="px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition">
                ${quizMoreCfg.focus === 'all' ? '✓ ' : ''}Tất cả chủ đề
              </button>
              <button type="button" onclick="setStudyQuizMoreFocus('weak')" style="${chipCls(quizMoreCfg.focus === 'weak')}"
                class="px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition">
                ${quizMoreCfg.focus === 'weak' ? '✓ ' : ''}Mảng cần cải thiện
              </button>
            </div>
          </div>

          <div class="space-y-1.5">
            <div class="text-[11.5px] font-bold opacity-80">Số lượng câu hỏi</div>
            <div class="flex flex-wrap gap-1.5">
              ${[5, 10, 20].map((n) => `
                <button type="button" onclick="setStudyQuizMoreCount(${n}, false)" style="${chipCls(!quizMoreCfg.customCount && quizMoreCfg.count === n)}"
                  class="px-3 py-1.5 rounded-lg text-xs font-bold tabular-nums inline-flex items-center gap-1 transition">
                  ${!quizMoreCfg.customCount && quizMoreCfg.count === n ? '✓ ' : ''}${n}
                </button>
              `).join('')}
              <button type="button" onclick="setStudyQuizMoreCount(${quizMoreCfg.count}, true)" style="${chipCls(quizMoreCfg.customCount)}"
                class="px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition">
                ${quizMoreCfg.customCount ? '✓ ' : ''}Tùy chỉnh
              </button>
            </div>
            ${
              quizMoreCfg.customCount
                ? `<input type="number" id="studyQuizMoreCustomCount" min="3" max="20" value="${Math.min(20, quizMoreCfg.count)}"
                    class="mt-1.5 w-28 px-2.5 py-1.5 rounded-lg border border-slate-400/40 bg-transparent text-xs font-bold tabular-nums" />`
                : ''
            }
          </div>

          <div class="space-y-1.5">
            <div class="text-[11.5px] font-bold opacity-80">Độ khó</div>
            <div class="flex flex-wrap gap-1.5">
              ${[
                ['easier', 'Dễ hơn'],
                ['same', 'Tương đương'],
                ['harder', 'Khó hơn'],
              ].map(([id, lbl]) => `
                <button type="button" onclick="setStudyQuizMoreDifficulty('${id}')" style="${chipCls(quizMoreCfg.difficulty === id)}"
                  class="px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition">
                  ${quizMoreCfg.difficulty === id ? '✓ ' : ''}${lbl}
                </button>
              `).join('')}
            </div>
          </div>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button type="button" onclick="closeStudyQuizMoreModal()"
              class="px-3.5 py-2 rounded-full text-xs font-bold opacity-75 hover:opacity-100 transition">
              Huỷ
            </button>
            <button type="button" onclick="submitStudyQuizMoreQuestions()"
              class="px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm transition">
              Thêm câu hỏi
            </button>
          </div>
        </div>
      </div>
    `;
  }

  function copyStudyQuizShareText() {
    if (!quizDeck) return;
    const stats = computeQuizStats();
    const lines = [
      `📝 ${quizDeck.title} (${stats.correct}/${stats.total} đúng)`,
      ...quizActiveIndices.map((qIdx, pos) => {
        const q = quizDeck.questions[qIdx];
        const letters = ['A', 'B', 'C', 'D'];
        return `${pos + 1}. ${q.question}\n   Đáp án: ${letters[q.answer]}. ${q.options?.[q.answer] || ''}`;
      }),
    ];
    const txt = lines.join('\n\n');
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(txt).then(() => {
        if (typeof showToast === 'function') showToast('📋 Đã sao chép bộ câu hỏi & đáp án!');
      }).catch(() => {});
    }
  }
  window.copyStudyQuizShareText = copyStudyQuizShareText;

  function undoOrResetStudyQuiz() {
    if (!quizDeck) return;
    if (!quizFinished) {
      const qIdx = quizActiveIndices[quizCursor];
      if (qIdx !== undefined && quizAnswers[qIdx] !== undefined) {
        delete quizAnswers[qIdx];
        saveQuizCache();
        renderStudyQuizSection();
        if (typeof showToast === 'function') showToast('Đã hoàn tác câu hiện tại · Bấm lần nữa để làm lại toàn bộ.');
        return;
      }
    }
    resetStudyQuiz(false);
    if (typeof showToast === 'function') showToast('Đã làm lại toàn bộ bài tập từ câu 1.');
  }
  window.undoOrResetStudyQuiz = undoOrResetStudyQuiz;

  function askKanoAiAboutCurrentQuiz() {
    if (!quizDeck) return;
    const qIdx = quizActiveIndices[quizCursor];
    const q = quizDeck.questions[qIdx];
    const letters = ['A', 'B', 'C', 'D'];
    const promptText = q && !quizFinished
      ? `Giải thích chi tiết câu trắc nghiệm này giúp mình:\n${q.question}\n${q.options.map((o, i) => `${letters[i]}. ${o}`).join('\n')}`
      : `Giải thích trọng tâm chủ đề "${quizDeck.title}" giúp mình.`;

    // Keep fullscreen quiz open and raise Kano AI Chat panel right inside it
    if (typeof window.openKanoAiChatbot === 'function') {
      window.openKanoAiChatbot();
    } else {
      const panel = document.getElementById('kanoAiChatPanel');
      if (!panel || panel.classList.contains('hidden')) {
        if (typeof window.toggleKanoAiChatbot === 'function') window.toggleKanoAiChatbot();
        else document.getElementById('kanoAiChatFab')?.click();
      }
    }
    setTimeout(() => {
      const p = document.getElementById('kanoAiChatPanel');
      if (p) p.style.zIndex = '9996';
      const chatInp = document.getElementById('kanoAiChatInput');
      if (chatInp) {
        chatInp.value = promptText;
        if (typeof window.autoResizeKanoAiChatInput === 'function') {
          window.autoResizeKanoAiChatInput(chatInp);
        }
        chatInp.focus();
      }
    }, 80);
  }
  window.askKanoAiAboutCurrentQuiz = askKanoAiAboutCurrentQuiz;

  function renderStudyQuizLoaderHtml() {
    return `
      <div class="ai-fc-loading-shell mt-2">
        <div class="ai-fc-loading-inner">
          <div class="text-sm sm:text-base font-bold tracking-wide">Đang tải bộ Bài tập do AI tạo...</div>
          <div class="flex items-center gap-1.5 text-indigo-400 mt-1" aria-hidden="true">
            <span class="ai-fc-dot"></span>
            <span class="ai-fc-dot"></span>
            <span class="ai-fc-dot"></span>
          </div>
        </div>
      </div>
    `;
  }

  function renderQuizCardHtml(isModal = false) {
    if (!quizDeck || !quizActiveIndices.length) return '';
    const stats = computeQuizStats();
    const letters = ['A', 'B', 'C', 'D'];
    const isDark = document.documentElement.classList.contains('dark');

    // Outer shell mimics Gemini interactive quiz card (sleek dark surface in dark mode, clean crisp card in light mode)
    const shellStyle = isDark
      ? 'background:#16171a; border:1px solid rgba(255,255,255,0.1); color:#f1f5f9;'
      : 'background:#ffffff; border:1px solid rgba(148,163,184,0.32); color:#0f172a;';
    const innerStyle = isDark
      ? 'background:#131417; border:1px solid rgba(255,255,255,0.09);'
      : 'background:#f8fafc; border:1px solid rgba(148,163,184,0.25);';

    // Segmented progress bar
    const segmentsHtml = quizActiveIndices
      .map((qIdx, pos) => {
        const picked = quizAnswers[qIdx];
        const q = quizDeck.questions[qIdx];
        let segBg = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(148,163,184,0.32)';
        if (picked !== undefined && picked !== null) {
          segBg = picked === q.answer ? '#10b981' : '#ef4444';
        } else if (!quizFinished && pos === quizCursor) {
          segBg = isDark ? '#e2e8f0' : '#2563eb';
        }
        return `<button type="button" onclick="jumpStudyQuiz(${pos})" title="Câu ${pos + 1}"
          style="height:4px; border-radius:999px; background:${segBg}; flex:1 1 0; transition:all 0.18s ease; ${!quizFinished && pos === quizCursor ? 'transform:scaleY(1.45);' : ''}"
          aria-label="Chuyển tới câu ${pos + 1}"></button>`;
      })
      .join('');

    let bodyHtml = '';
    if (quizFinished) {
      const analysis = buildQuizAnalysisSummary();
      const badgeTitle = analysis.pct === 100
        ? 'Tuyệt vời!'
        : analysis.pct >= 70
        ? 'Rất tốt!'
        : 'Tiếp tục cố gắng!';
      const headline = analysis.pct === 100
        ? 'Điểm tuyệt đối! Bạn đã nắm vững kiến thức trong bộ câu hỏi này.'
        : analysis.pct >= 70
        ? `Kết quả khả quan! Bạn đã nắm chắc phần lớn kiến thức (${analysis.pct}%).`
        : 'Bạn vừa hoàn thành bài luyện tập — hãy xem lại các điểm cần cải thiện bên dưới.';
      const actionCardStyle = isDark
        ? 'background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.1);'
        : 'background:#ffffff; border:1px solid rgba(148,163,184,0.3);';
      bodyHtml = `
        <div class="space-y-4 pt-1">
          <!-- Headline & Score Progress -->
          <div class="space-y-2.5">
            <div class="inline-flex items-center gap-1.5 text-xs font-extrabold text-blue-500">
              <span>✨</span>
              <span>${badgeTitle}</span>
            </div>
            <h4 class="text-base sm:text-lg font-extrabold leading-snug">${headline}</h4>
            <p class="text-xs opacity-75">Bạn đã trả lời đúng ${analysis.correct}/${analysis.total} câu hỏi (độ chính xác ${analysis.pct}%).</p>
            <div class="space-y-1.5 pt-1">
              <div class="flex items-center justify-between text-xs font-extrabold tabular-nums">
                <span>Đúng ${analysis.correct}/${analysis.total}</span>
                <span>${analysis.pct}%</span>
              </div>
              <div class="w-full h-2 rounded-full overflow-hidden" style="background:${isDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0'};">
                <div class="h-full rounded-full transition-all" style="width:${analysis.pct}%; background:${analysis.pct >= 70 ? '#e2e8f0' : '#f59e0b'}; ${!isDark ? `background:${analysis.pct >= 70 ? '#2563eb' : '#f59e0b'};` : ''}"></div>
              </div>
              <div class="text-[11px] opacity-65">Đã bỏ qua ${analysis.skipped} câu hỏi · ${analysis.wrong} câu trả lời chưa chính xác</div>
            </div>
          </div>

          <!-- Điểm mạnh -->
          <div class="space-y-1.5 pt-2 border-t" style="border-color:${isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0'};">
            <div class="text-xs font-extrabold">Điểm mạnh</div>
            ${
              analysis.strengths.length > 0
                ? `<ul class="space-y-1.5 text-xs opacity-85 leading-relaxed list-disc pl-4">
                    ${analysis.strengths.slice(0, 4).map((item) => `<li>${esc(item)}</li>`).join('')}
                  </ul>`
                : `<p class="text-xs opacity-70">Bạn chưa có câu đúng nào ở lượt này — hãy xem giải thích từng câu và thử lại nhé!</p>`
            }
          </div>

          <!-- Điểm cần cải thiện -->
          <div class="space-y-1.5">
            <div class="text-xs font-extrabold">Điểm cần cải thiện</div>
            ${
              analysis.improvements.length > 0
                ? `<ul class="space-y-1.5 text-xs opacity-85 leading-relaxed list-disc pl-4">
                    ${analysis.improvements.slice(0, 4).map((item) => `<li>${esc(item)}</li>`).join('')}
                  </ul>`
                : `<p class="text-xs opacity-80 leading-relaxed">Duy trì và nâng cao độ khó: Bạn đã đạt điểm tuyệt đối ${analysis.correct}/${analysis.total} trong lượt luyện tập này! Để thử thách bản thân, bạn có thể tạo thêm câu hỏi độ khó cao hơn bên dưới.</p>`
            }
          </div>

          <!-- Tiếp tục học (3 flat cards matching reference video) -->
          <div class="space-y-2 pt-2 border-t" style="border-color:${isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0'};">
            <div class="text-xs font-extrabold">Tiếp tục học</div>
            <div class="divide-y rounded-xl overflow-hidden border" style="border-color:${isDark ? 'rgba(255,255,255,0.09)' : '#e2e8f0'}; background:${isDark ? 'rgba(255,255,255,0.02)' : '#ffffff'};">
              <button type="button" onclick="openStudyQuizMoreModal()"
                class="w-full text-left p-3.5 hover:bg-slate-500/10 transition space-y-1">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs font-extrabold">Thực hành</span>
                  <span class="text-[11px] font-semibold opacity-65">Câu hỏi khác</span>
                </div>
                <p class="text-[11px] opacity-75 leading-snug">Tự chỉnh trọng tâm chủ đề, số lượng câu hỏi và độ khó để tiếp tục luyện tập.</p>
              </button>

              <button type="button" onclick="sendStudyQuizToFlashcards()"
                class="w-full text-left p-3.5 hover:bg-slate-500/10 transition space-y-1">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs font-extrabold" style="color:${isDark ? '#93c5fd' : '#2563eb'};">Sửa đổi</span>
                  <span class="text-[11px] font-semibold opacity-65">Thẻ ghi nhớ</span>
                </div>
                <p class="text-[11px] opacity-75 leading-snug">Tạo bộ thẻ ghi nhớ hoàn chỉnh từ tất cả tài liệu bạn đang học. Phù hợp để bạn ôn tập nhanh và nắm vững các khái niệm chính.</p>
              </button>

              <button type="button" onclick="toggleStudyQuizGuide()"
                class="w-full text-left p-3.5 hover:bg-slate-500/10 transition space-y-1">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs font-extrabold" style="color:${isDark ? '#c4b5fd' : '#7c3aed'};">Học tập</span>
                  <span class="text-[11px] font-semibold opacity-65">Hướng dẫn học tập</span>
                </div>
                <p class="text-[11px] opacity-75 leading-snug">Tạo hướng dẫn học tập toàn diện dựa trên tài liệu bạn đang học. Phù hợp để bạn ôn tập chuyên sâu.</p>
              </button>
            </div>
          </div>

          ${
            quizStudyGuideOpen
              ? `<div class="p-3 rounded-xl space-y-2 text-xs" style="${isDark ? 'background:rgba(59,130,246,0.08); border:1px solid rgba(59,130,246,0.28);' : 'background:#eff6ff; border:1px solid #bfdbfe;'}">
                  <div class="flex items-center justify-between gap-2">
                    <strong class="text-xs font-extrabold">📘 Hướng dẫn ôn tập nhanh — ${esc(quizDeck.title)}</strong>
                    <button type="button" onclick="toggleStudyQuizGuide()" class="text-[11px] font-bold opacity-70 hover:opacity-100">Đóng</button>
                  </div>
                  <ol class="space-y-2 list-decimal pl-4 leading-relaxed">
                    ${quizActiveIndices.map((qIdx) => {
                      const q = quizDeck.questions[qIdx];
                      const ansTxt = q.options?.[q.answer] || '';
                      return `<li><strong>${esc(q.question)}</strong><div class="opacity-85">→ Đáp án: <strong>${letters[q.answer]}. ${esc(ansTxt)}</strong>${q.explanation ? ` — ${esc(q.explanation)}` : ''}</div></li>`;
                    }).join('')}
                  </ol>
                </div>`
              : ''
          }

          <!-- Bottom Action Bar -->
          <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style="border-color:${isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0'};">
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" onclick="reviewStudyQuizAnswers()"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold opacity-85 hover:opacity-100 hover:bg-slate-500/15 transition">
                <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                <span>Xem lại bài kiểm tra</span>
              </button>
              <button type="button" onclick="resetStudyQuiz(false)"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold opacity-85 hover:opacity-100 hover:bg-slate-500/15 transition">
                <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                <span>Làm lại bài kiểm tra</span>
              </button>
              <button type="button" onclick="saveStudyQuizToStudyLog()"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold text-emerald-500 hover:bg-emerald-500/10 transition">
                <i data-lucide="bookmark-check" class="w-3.5 h-3.5"></i>
                <span>Lưu Tự học</span>
              </button>
            </div>
            <button type="button" onclick="openStudyQuizMoreModal()"
              class="px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm transition">
              Làm một bài kiểm tra khác
            </button>
          </div>
        </div>
        ${renderMoreQuestionsModalHtml(isDark)}
      `;
    } else {
      const qIdx = quizActiveIndices[quizCursor];
      const q = quizDeck.questions[qIdx];
      const picked = quizAnswers[qIdx];
      const isAnswered = picked !== undefined && picked !== null;

      const optionsHtml = q.options
        .map((opt, idx) => {
          const isCorrectOpt = idx === q.answer;
          const isPickedOpt = idx === picked;
          let optStyle = isDark
            ? 'background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.12); color:#e2e8f0;'
            : 'background:#ffffff; border:1px solid rgba(148,163,184,0.35); color:#1e293b;';
          let markHtml = '';
          if (isAnswered) {
            if (isCorrectOpt) {
              optStyle = isDark
                ? 'background:rgba(16,185,129,0.16); border:1px solid rgba(16,185,129,0.65); color:#a7f3d0;'
                : 'background:#ecfdf5; border:1px solid #10b981; color:#065f46;';
              markHtml = '<span class="ml-auto text-emerald-500 font-extrabold text-xs shrink-0">✓</span>';
            } else if (isPickedOpt) {
              optStyle = isDark
                ? 'background:rgba(239,68,68,0.16); border:1px solid rgba(239,68,68,0.65); color:#fecaca;'
                : 'background:#fef2f2; border:1px solid #ef4444; color:#991b1b;';
              markHtml = '<span class="ml-auto text-rose-500 font-extrabold text-xs shrink-0">✕</span>';
            } else {
              optStyle += ' opacity:0.55;';
            }
          }
          return `
            <button type="button" onclick="selectStudyQuizOption(${idx})" ${isAnswered ? 'disabled' : ''}
              style="${optStyle}"
              class="w-full text-left px-3.5 py-2.5 rounded-xl text-xs sm:text-[13px] font-medium flex items-center gap-2.5 transition ${isAnswered ? 'cursor-default' : 'hover:brightness-110 active:scale-[0.99] cursor-pointer'}">
              <span class="font-bold opacity-60 shrink-0">${letters[idx]}.</span>
              <span class="min-w-0 flex-1 leading-snug">${esc(opt)}</span>
              ${markHtml}
            </button>`;
        })
        .join('');

      bodyHtml = `
        <div class="space-y-3">
          <div class="text-xs sm:text-sm font-bold leading-relaxed">
            ${quizCursor + 1}. ${esc(q.question)}
          </div>

          <div class="space-y-2">
            ${optionsHtml}
          </div>

          ${
            isAnswered && q.explanation
              ? `<div class="p-2.5 rounded-xl text-[11.5px] leading-relaxed ${
                  picked === q.answer
                    ? isDark ? 'bg-emerald-500/12 border border-emerald-500/30 text-emerald-200' : 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                    : isDark ? 'bg-rose-500/12 border border-rose-500/30 text-rose-200' : 'bg-rose-50 border border-rose-200 text-rose-900'
                }">
                  <strong>${picked === q.answer ? '✓ Chính xác:' : `✕ Chưa đúng (Đáp án ${letters[q.answer]}):`}</strong> ${esc(q.explanation)}
                </div>`
              : ''
          }

          ${
            q.hint
              ? `<div>
                  <button type="button" onclick="toggleStudyQuizHint()"
                    style="${isDark ? 'background:rgba(255,255,255,0.08); color:#e2e8f0;' : 'background:#e2e8f0; color:#334155;'}"
                    class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11.5px] font-bold hover:brightness-110 transition">
                    <span>Gợi ý</span>
                    <i data-lucide="chevron-down" class="w-3.5 h-3.5 transition-transform ${quizHintOpen ? 'rotate-180' : ''}"></i>
                  </button>
                  ${
                    quizHintOpen
                      ? `<div class="mt-2 p-2.5 rounded-xl text-[11.5px] leading-relaxed ${
                          isDark ? 'bg-amber-500/10 border border-amber-500/25 text-amber-200' : 'bg-amber-50 border border-amber-200 text-amber-900'
                        }">
                          💡 ${esc(q.hint)}
                        </div>`
                      : ''
                  }
                </div>`
              : ''
          }

          <div class="flex items-center justify-between gap-2 pt-2">
            <button type="button" onclick="stepStudyQuiz(-1)" ${quizCursor === 0 ? 'disabled' : ''}
              style="${isDark ? 'background:rgba(255,255,255,0.08); color:#e2e8f0;' : 'background:#e2e8f0; color:#334155;'}"
              class="px-4 py-2 rounded-full text-xs font-bold disabled:opacity-35 disabled:cursor-not-allowed hover:brightness-110 transition">
              Trước
            </button>
            <button type="button" onclick="stepStudyQuiz(1)"
              class="px-5 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition">
              ${quizCursor >= quizActiveIndices.length - 1 ? 'Xem kết quả' : 'Tiếp theo'}
            </button>
          </div>
        </div>
      `;
    }

    if (isModal) {
      return `
        <div class="w-full max-w-2xl mx-auto rounded-2xl p-5 sm:p-7 space-y-4" style="${innerStyle} box-shadow:none;">
          ${
            quizFinished
              ? ''
              : `<div class="flex items-center justify-between gap-2 flex-wrap">
                  <h4 class="text-base sm:text-lg font-extrabold truncate">${esc(quizDeck.title)}</h4>
                  <div class="flex items-center gap-2 shrink-0">
                    <span class="text-xs font-semibold opacity-70 tabular-nums">Câu hỏi ${Math.min(quizCursor + 1, stats.total)}/${stats.total}</span>
                    <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold tabular-nums"
                      style="background:rgba(239,68,68,0.18); color:${isDark ? '#fca5a5' : '#b91c1c'};">
                      ✕ ${stats.wrong}
                    </span>
                    <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold tabular-nums"
                      style="background:rgba(16,185,129,0.18); color:${isDark ? '#6ee7b7' : '#047857'};">
                      ✓ ${stats.correct}
                    </span>
                  </div>
                </div>
                <!-- Segmented Progress Bar -->
                <div class="flex items-center gap-1.5" role="navigation" aria-label="Tiến độ câu hỏi">
                  ${segmentsHtml}
                </div>`
          }

          ${bodyHtml}
        </div>
      `;
    }

    return `
      <div class="rounded-2xl p-3 sm:p-4 space-y-3" style="${shellStyle}">
        <!-- Top Utility Bar (matches Gemini quiz chrome) -->
        <div class="flex items-center justify-between gap-2 pb-1">
          <div class="flex items-center gap-2 min-w-0">
            <i data-lucide="help-circle" class="w-4 h-4 text-blue-500 shrink-0"></i>
            <span class="text-xs font-bold truncate">${esc(quizDeck.title)}</span>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" onclick="resetStudyQuiz(false)" title="Làm lại từ đầu" aria-label="Làm lại"
              class="w-7 h-7 rounded-lg inline-flex items-center justify-center opacity-75 hover:opacity-100 hover:bg-slate-500/15 transition">
              <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" onclick="toggleStudyQuizFullscreen()" title="Mở rộng toàn bảng" aria-label="Phóng to"
              class="w-7 h-7 rounded-lg inline-flex items-center justify-center opacity-75 hover:opacity-100 hover:bg-slate-500/15 transition">
              <i data-lucide="maximize-2" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" onclick="clearStudyQuizDeck()" title="Đóng bộ bài tập" aria-label="Đóng"
              class="w-7 h-7 rounded-lg inline-flex items-center justify-center opacity-75 hover:opacity-100 hover:bg-slate-500/15 transition">
              <i data-lucide="x" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>

        <!-- Inner Practice Card -->
        <div class="rounded-xl p-3.5 sm:p-4 space-y-3.5" style="${innerStyle}">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <h4 class="text-sm font-extrabold truncate">${esc(quizDeck.title)}</h4>
            <div class="flex items-center gap-1.5 shrink-0">
              <span class="text-[11.5px] font-semibold opacity-70 tabular-nums">Câu hỏi ${Math.min(quizCursor + 1, stats.total)}/${stats.total}</span>
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums"
                style="background:rgba(239,68,68,0.18); color:${isDark ? '#fca5a5' : '#b91c1c'};">
                ✕ ${stats.wrong}
              </span>
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums"
                style="background:rgba(16,185,129,0.18); color:${isDark ? '#6ee7b7' : '#047857'};">
                ✓ ${stats.correct}
              </span>
            </div>
          </div>

          <!-- Segmented Progress Bar -->
          <div class="flex items-center gap-1.5" role="navigation" aria-label="Tiến độ câu hỏi">
            ${segmentsHtml}
          </div>

          ${bodyHtml}
        </div>
      </div>
    `;
  }

  function getSidebarRightOffsetPx() {
    if (window.innerWidth < 1024) return 0;
    const sb = document.getElementById('appSidebar');
    if (!sb) return 0;
    const r = sb.getBoundingClientRect();
    return r.right > 0 ? Math.round(r.right) : 0;
  }

  function syncFullscreenModal() {
    let modal = document.getElementById('studyQuizFullscreenModal');
    if (!quizFullscreen || (!quizDeck && !quizLoading)) {
      if (modal) modal.remove();
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      return;
    }
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    const isDark = document.documentElement.classList.contains('dark');
    const leftPx = getSidebarRightOffsetPx();
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'studyQuizFullscreenModal';
      document.body.appendChild(modal);
    }
    modal.className = 'fixed flex flex-col overflow-hidden';
    modal.style.zIndex = '9990';
    modal.style.top = '0px';
    modal.style.right = '0px';
    modal.style.bottom = '0px';
    modal.style.left = `${leftPx}px`;
    modal.style.background = isDark ? '#1c1d20' : '#f1f5f9';
    modal.style.color = isDark ? '#f1f5f9' : '#0f172a';

    const headerTitle = quizDeck ? quizDeck.title : 'Bài tập Trắc nghiệm AI';
    const topBarHtml = `
      <div class="flex items-center justify-between gap-3 px-4 sm:px-6 h-14 shrink-0 border-b"
        style="border-color:${isDark ? 'rgba(255,255,255,0.06)' : 'rgba(148,163,184,0.22)'};">
        <div class="flex items-center gap-2.5 min-w-0">
          <i data-lucide="help-circle" class="w-4 h-4 opacity-80 shrink-0"></i>
          <span class="text-sm font-bold truncate">${esc(headerTitle)}</span>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          ${
            quizDeck
              ? `<button type="button" onclick="copyStudyQuizShareText()" title="Sao chép bộ câu hỏi & đáp án" aria-label="Sao chép"
                  class="w-9 h-9 rounded-lg inline-flex items-center justify-center opacity-80 hover:opacity-100 hover:bg-slate-500/15 transition">
                  <i data-lucide="copy" class="w-4 h-4"></i>
                </button>
                <button type="button" onclick="undoOrResetStudyQuiz()" title="Hoàn tác câu hiện tại / Làm lại từ đầu" aria-label="Hoàn tác hoặc làm lại"
                  class="w-9 h-9 rounded-lg inline-flex items-center justify-center opacity-80 hover:opacity-100 hover:bg-slate-500/15 transition">
                  <i data-lucide="rotate-ccw" class="w-4 h-4"></i>
                </button>`
              : ''
          }
          <button type="button" onclick="toggleStudyQuizFullscreen()" title="Thu nhỏ" aria-label="Thu nhỏ"
            class="w-9 h-9 rounded-lg inline-flex items-center justify-center opacity-80 hover:opacity-100 hover:bg-slate-500/15 transition">
            <i data-lucide="minimize-2" class="w-4 h-4"></i>
          </button>
          <button type="button" onclick="toggleStudyQuizFullscreen()" title="Đóng (Esc)" aria-label="Đóng"
            class="w-9 h-9 rounded-lg inline-flex items-center justify-center opacity-80 hover:opacity-100 hover:bg-slate-500/15 transition">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
      </div>
    `;

    const askFabHtml = quizDeck && !quizLoading
      ? `<button type="button" onclick="askKanoAiAboutCurrentQuiz()"
          style="position:fixed; right:1.25rem; bottom:1.25rem; z-index:9992; background:${isDark ? '#282a2f' : '#ffffff'}; border:1px solid ${isDark ? 'rgba(255,255,255,0.12)' : '#cbd5e1'}; color:${isDark ? '#e2e8f0' : '#1e293b'};"
          class="px-4 py-2.5 rounded-2xl text-xs font-bold shadow-xl hover:brightness-110 inline-flex items-center gap-1.5 transition">
          <i data-lucide="sparkles" class="w-3.5 h-3.5 text-blue-500"></i>
          <span>Hỏi Kano AI</span>
        </button>`
      : '';

    modal.innerHTML = `
      ${topBarHtml}
      <div class="flex-1 overflow-y-auto study-scroll px-3 sm:px-6 py-6 sm:py-10 flex items-start sm:items-center justify-center">
        ${quizLoading ? `<div class="w-full max-w-2xl mx-auto">${renderStudyQuizLoaderHtml()}</div>` : renderQuizCardHtml(true)}
      </div>
      ${askFabHtml}
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  window.addEventListener('resize', () => {
    if (quizFullscreen) syncFullscreenModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && quizFullscreen) {
      if (quizMoreModalOpen) {
        closeStudyQuizMoreModal();
      } else {
        toggleStudyQuizFullscreen();
      }
    }
  });

  function renderStudyQuizSection() {
    const host = document.getElementById('studyAiQuizSection');
    if (!host) return;
    const stats = computeQuizStats();
    const badgeText = quizDeck
      ? `${stats.correct}/${stats.total} đúng`
      : 'Trắc nghiệm AI';

    host.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 border border-blue-200/70 inline-flex items-center justify-center shrink-0">
              <i data-lucide="list-checks" class="w-4 h-4"></i>
            </span>
            <div class="min-w-0">
              <h3 class="text-xs sm:text-sm font-extrabold text-slate-900 truncate">Bài tập Trắc nghiệm AI</h3>
              <p class="text-[11px] text-slate-500 truncate">Luyện tập tương tác · Gợi ý &amp; chấm điểm tức thì</p>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="px-2 py-0.5 rounded-full text-[10.5px] font-extrabold ${
              quizDeck ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-blue-50 text-blue-700 border border-blue-200'
            } tabular-nums">${badgeText}</span>
            <button type="button" onclick="toggleStudyQuizCollapsed()"
              class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition">
              ${quizCollapsed ? 'Mở ▾' : 'Thu gọn ▴'}
            </button>
          </div>
        </div>

        ${
          quizCollapsed
            ? ''
            : `
          <form onsubmit="generateStudyAiQuiz(event)" class="space-y-2.5 pt-2 border-t border-slate-100">
            <div class="flex flex-col sm:flex-row gap-2">
              <input type="text" id="studyAiQuizTopicInput" value="${esc(quizTopicInput)}"
                placeholder="VD: Verb Tenses News Practice, Cấu trúc dữ liệu, Kinh tế vi mô..."
                class="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white transition" />
              <div class="flex items-center gap-1.5 shrink-0">
                <select onchange="setStudyQuizCount(this.value)" title="Số câu hỏi"
                  class="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700">
                  ${[5, 8, 10].map((n) => `<option value="${n}" ${quizCount === n ? 'selected' : ''}>${n} câu</option>`).join('')}
                </select>
                <button type="submit" ${quizLoading ? 'disabled' : ''}
                  class="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs transition">
                  <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                  <span>${quizLoading ? 'Đang tạo...' : 'Tạo bài tập'}</span>
                </button>
              </div>
            </div>
            ${
              !quizDeck && !quizLoading
                ? `<div class="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>Nhập chủ đề bất kỳ để AI tạo đề trắc nghiệm kèm gợi ý.</span>
                    <button type="button" onclick="loadSampleStudyQuiz()"
                      class="shrink-0 font-bold text-blue-600 hover:underline">Thử đề mẫu →</button>
                  </div>`
                : ''
            }
          </form>

          ${
            quizError
              ? `<div class="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11.5px] font-semibold">
                  ⚠️ ${esc(quizError)}
                </div>`
              : ''
          }

          ${
            quizLoading
              ? renderStudyQuizLoaderHtml()
              : quizDeck
              ? renderQuizCardHtml(false)
              : ''
          }
        `
        }
      </div>
    `;

    syncFullscreenModal();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }
  window.renderStudyQuizSection = renderStudyQuizSection;

  loadQuizCache();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => renderStudyQuizSection());
  } else {
    renderStudyQuizSection();
  }
})();
