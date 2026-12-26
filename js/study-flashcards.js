// ============================================================================
// KANO SINH VIÊN — INTERACTIVE AI FLASHCARD DECK (Tab Kỹ năng Tự học)
// Gemini-style segmented progress bar, glowing AI loader, 3D flip cards,
// collapsible hints, text review mode, and 1-click save to Spaced Repetition.
// ============================================================================

(function () {
  const AI_FC_ENDPOINT = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/ai-advisor';
  const AI_FC_CACHE_KEY = 'kano_sv_study_flashcard_deck_v1';

  let fcTopicInput = '';
  let fcCount = 5;
  let fcLoading = false;
  let fcError = '';
  let fcDeck = null; // { title, topic, cards: [{ front, hint, back, explanation }], createdAt }
  let fcActiveIndices = []; // indices into fcDeck.cards (supports "review missed cards only")
  let fcCursor = 0;
  let fcFlipped = false;
  let fcHintOpen = false;
  let fcTextMode = false;
  let fcFinished = false;
  let fcSlideDir = ''; // '' | 'next' | 'prev'
  let fcMarks = {}; // { [cardIdx]: 'good' | 'again' }

  function loadFcCache() {
    try {
      const raw = localStorage.getItem(AI_FC_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.deck && Array.isArray(parsed.deck.cards) && parsed.deck.cards.length > 0) {
        fcDeck = parsed.deck;
        fcTopicInput = parsed.topicInput || parsed.deck.topic || '';
        fcActiveIndices = fcDeck.cards.map((_, i) => i);
        fcMarks = parsed.marks && typeof parsed.marks === 'object' ? parsed.marks : {};
      }
    } catch (_) {}
  }

  function saveFcCache() {
    try {
      if (fcDeck) {
        localStorage.setItem(
          AI_FC_CACHE_KEY,
          JSON.stringify({ deck: fcDeck, topicInput: fcTopicInput, marks: fcMarks })
        );
      }
    } catch (_) {}
  }

  function getFcSignedInUser() {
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

  function getTodayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  async function generateStudyAiFlashcards(event) {
    if (event) event.preventDefault();
    const inputEl = document.getElementById('studyAiFcTopicInput');
    const topic = String(inputEl ? inputEl.value : fcTopicInput).trim().slice(0, 400);
    fcTopicInput = topic;

    if (!topic) {
      if (typeof showToast === 'function') showToast('Hãy nhập chủ đề hoặc nội dung bài học trước nhé!');
      if (inputEl) inputEl.focus();
      return;
    }

    const user = getFcSignedInUser();
    if (!user || !user.uid) {
      if (typeof showToast === 'function') showToast('Vui lòng đăng nhập Google để tạo bộ Flashcard AI!');
      if (typeof window.openAccountSyncModal === 'function') window.openAccountSyncModal();
      return;
    }

    if (fcLoading) return;
    fcLoading = true;
    fcError = '';
    fcFinished = false;
    fcFlipped = false;
    fcHintOpen = false;
    renderStudyFlashcardsSection();

    try {
      const idToken = typeof user.getIdToken === 'function' ? await user.getIdToken() : '';
      const resp = await fetch(AI_FC_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          uid: user.uid,
          mode: 'flashcards',
          snapshot: {
            topic,
            count: (typeof window.isKanoProActive === 'function' && window.isKanoProActive()) ? fcCount : Math.min(5, fcCount),
          },
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        fcError = data.error || `Không thể tạo Flashcard lúc này (HTTP ${resp.status}).`;
        return;
      }

      const rawCards = Array.isArray(data.result?.cards) ? data.result.cards : [];
      const cards = rawCards
        .filter((c) => c && String(c.front || '').trim() && String(c.back || '').trim())
        .map((c) => ({
          front: String(c.front || '').trim(),
          hint: String(c.hint || '').trim(),
          back: String(c.back || '').trim(),
          explanation: String(c.explanation || '').trim(),
        }));

      if (cards.length === 0) {
        fcError = 'AI chưa trả về thẻ hợp lệ. Bạn thử bấm tạo lại nhé!';
        return;
      }

      fcDeck = {
        title: String(data.result?.title || topic).trim().slice(0, 120),
        topic,
        cards,
        createdAt: Date.now(),
      };
      fcActiveIndices = cards.map((_, i) => i);
      fcCursor = 0;
      fcMarks = {};
      fcFlipped = false;
      fcHintOpen = false;
      fcTextMode = false;
      fcFinished = false;
      saveFcCache();
      if (typeof triggerHaptic === 'function') triggerHaptic(14);
    } catch (err) {
      fcError = `Lỗi kết nối: ${String(err?.message || err)}`;
    } finally {
      fcLoading = false;
      renderStudyFlashcardsSection();
    }
  }

  function handleStudyFcPointerMove(e) {
    const cardEl = e.currentTarget;
    if (!cardEl) return;
    const rect = cardEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - py) * 5.5;
    const ry = (px - 0.5) * 6.5;
    cardEl.classList.add('is-tilting');
    cardEl.style.setProperty('--fc-rx', `${rx.toFixed(2)}deg`);
    cardEl.style.setProperty('--fc-ry', `${ry.toFixed(2)}deg`);
  }

  function handleStudyFcPointerLeave(e) {
    const cardEl = e.currentTarget;
    if (!cardEl) return;
    cardEl.classList.remove('is-tilting');
    cardEl.style.setProperty('--fc-rx', '0deg');
    cardEl.style.setProperty('--fc-ry', '0deg');
  }

  function flipStudyFlashcard() {
    if (!fcDeck || fcFinished) return;
    fcFlipped = !fcFlipped;
    if (typeof triggerHaptic === 'function') triggerHaptic(6);

    const cardEl = document.getElementById('studyAiFcCard3d');
    if (cardEl) {
      cardEl.classList.remove('is-tilting');
      cardEl.style.setProperty('--fc-rx', '0deg');
      cardEl.style.setProperty('--fc-ry', '0deg');
      cardEl.classList.toggle('is-flipped', fcFlipped);
      cardEl.setAttribute('aria-pressed', fcFlipped ? 'true' : 'false');
      const flipBtn = document.getElementById('studyAiFcFlipBtn');
      if (flipBtn) flipBtn.textContent = fcFlipped ? 'Mặt trước' : 'Lật thẻ';
      const rateBar = document.getElementById('studyAiFcRateBar');
      if (rateBar) rateBar.classList.toggle('is-visible', fcFlipped);
      return;
    }
    renderStudyFlashcardsSection();
  }

  function toggleStudyFcHint(e) {
    if (e) e.stopPropagation();
    fcHintOpen = !fcHintOpen;
    renderStudyFlashcardsSection();
  }

  function toggleStudyFcTextMode() {
    fcTextMode = !fcTextMode;
    renderStudyFlashcardsSection();
  }

  function jumpStudyFcTo(pos) {
    if (!fcActiveIndices.length) return;
    fcCursor = Math.max(0, Math.min(fcActiveIndices.length - 1, Number(pos) || 0));
    fcFlipped = false;
    fcHintOpen = false;
    fcFinished = false;
    renderStudyFlashcardsSection();
  }

  function stepStudyFc(delta) {
    if (!fcActiveIndices.length) return;
    const next = fcCursor + delta;
    if (next < 0) return;
    if (next >= fcActiveIndices.length) {
      fcFinished = true;
      fcFlipped = false;
      fcHintOpen = false;
      fcSlideDir = '';
      renderStudyFlashcardsSection();
      return;
    }
    fcSlideDir = delta > 0 ? 'next' : 'prev';
    fcCursor = next;
    fcFlipped = false;
    fcHintOpen = false;
    renderStudyFlashcardsSection();
  }

  function markStudyFlashcard(status) {
    if (!fcDeck || !fcActiveIndices.length) return;
    const cardIdx = fcActiveIndices[fcCursor];
    const isGood = status === 'good';
    fcMarks[cardIdx] = isGood ? 'good' : 'again';
    saveFcCache();
    if (typeof triggerHaptic === 'function') triggerHaptic(isGood ? 10 : 8);
    if (typeof window.recordStudyTrendEvent === 'function') {
      const topic = fcDeck.topic || 'Flashcard AI';
      window.recordStudyTrendEvent(
        isGood ? `Flashcard AI: Nhớ tốt (${topic})` : `Flashcard AI: Cần ôn lại (${topic})`,
        isGood ? 8 : -4,
        isGood ? 'active' : 'distraction',
        `Thẻ #${cardIdx + 1}`,
        'flashcards'
      );
    }
    stepStudyFc(1);
  }

  function restartStudyFcDeck(onlyMissed = false) {
    if (!fcDeck) return;
    if (onlyMissed) {
      const missed = fcDeck.cards
        .map((_, i) => i)
        .filter((i) => fcMarks[i] === 'again');
      fcActiveIndices = missed.length > 0 ? missed : fcDeck.cards.map((_, i) => i);
    } else {
      fcActiveIndices = fcDeck.cards.map((_, i) => i);
      fcMarks = {};
      saveFcCache();
    }
    fcCursor = 0;
    fcFlipped = false;
    fcHintOpen = false;
    fcFinished = false;
    fcTextMode = false;
    renderStudyFlashcardsSection();
  }

  function saveMissedFcToSpacedRepetition() {
    if (!fcDeck || typeof studyLogs === 'undefined' || !Array.isArray(studyLogs)) return;
    const missedIndices = fcDeck.cards
      .map((_, i) => i)
      .filter((i) => fcMarks[i] === 'again');
    const targetIndices = missedIndices.length > 0 ? missedIndices : fcDeck.cards.map((_, i) => i);
    const todayStr = getTodayIso();

    targetIndices.forEach((idx, k) => {
      const c = fcDeck.cards[idx];
      if (!c) return;
      studyLogs.unshift({
        id: `st_fc_${Date.now()}_${k}_${Math.floor(Math.random() * 1000)}`,
        topic: `[${fcDeck.title.slice(0, 40)}] ${c.front}`.slice(0, 180),
        summary: `${c.back}${c.explanation ? ` — ${c.explanation}` : ''}`.slice(0, 500),
        gap: fcMarks[idx] === 'again' ? 'Cần ôn kỹ lại từ bộ Flashcard AI' : '',
        method: 'Flashcard AI',
        stage: 0,
        mastered: false,
        nextReviewDate: todayStr,
        createdAt: Date.now(),
      });
    });

    if (typeof saveStudyLogs === 'function') saveStudyLogs();
    if (typeof renderStudyTab === 'function') renderStudyTab();
    if (typeof triggerHaptic === 'function') triggerHaptic(14);
    if (typeof showToast === 'function') {
      showToast(`⚡ Đã lưu ${targetIndices.length} thẻ vào Lịch ôn ngắt quãng 1–3–7–14 ngày!`);
    }
  }

  let fcSectionCollapsed = !(typeof window.getSidebarOpenState === 'function' && window.getSidebarOpenState('studyFlashcardsOpen', false));

  function toggleStudyFcCollapsed(forceCollapsed) {
    fcSectionCollapsed = typeof forceCollapsed === 'boolean' ? forceCollapsed : !fcSectionCollapsed;
    if (typeof window.setSidebarOpenState === 'function') window.setSidebarOpenState('studyFlashcardsOpen', !fcSectionCollapsed);
    renderStudyFlashcardsSection();
  }

  function renderStudyFlashcardsSection() {
    const host = document.getElementById('studyAiFlashcardsSection');
    if (!host) return;
    const esc = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s || '');

    const isProFc =
      (typeof window.isKanoProActive === 'function' && window.isKanoProActive()) ||
      (typeof window.isCurrentUserSuperAdmin === 'function' && window.isCurrentUserSuperAdmin());
    if (!isProFc && fcCount > 5) fcCount = 5;
    const countPills = [5, 8, 12]
      .map((n) => {
        const locked = !isProFc && n > 5;
        return `
        <button type="button" onclick="setStudyFcCount(${n})"
          class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition ${
            fcCount === n && !locked
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
          }"><span>${n} thẻ</span>${locked ? '<span class="px-1 py-0.2 rounded text-[9px] font-extrabold bg-amber-400 text-slate-950">PRO</span>' : ''}</button>`;
      })
      .join('');

    let stageHtml = '';

    if (fcLoading) {
      stageHtml = `
        <div class="ai-fc-loading-shell mt-3">
          <div class="ai-fc-loading-inner">
            <div class="text-sm sm:text-base font-bold tracking-wide">Đang tải bộ Flashcard do AI tạo...</div>
            <div class="flex items-center gap-1.5 text-indigo-400 mt-1" aria-hidden="true">
              <span class="ai-fc-dot"></span>
              <span class="ai-fc-dot"></span>
              <span class="ai-fc-dot"></span>
            </div>
          </div>
        </div>`;
    } else if (fcError) {
      stageHtml = `
        <div class="mt-3 p-3.5 rounded-2xl border border-rose-200 bg-rose-50 text-xs text-rose-900 flex items-start gap-2">
          <i data-lucide="alert-circle" class="w-4 h-4 text-rose-600 shrink-0 mt-0.5"></i>
          <span>${esc(fcError)}</span>
        </div>`;
    } else if (fcDeck && Array.isArray(fcDeck.cards) && fcDeck.cards.length > 0) {
      const total = fcActiveIndices.length;
      const goodCount = fcDeck.cards.filter((_, i) => fcMarks[i] === 'good').length;
      const againCount = fcDeck.cards.filter((_, i) => fcMarks[i] === 'again').length;

      // Segmented Progress Bar (exact Gemini Quiz/Flashcard layout)
      const segmentsHtml = fcActiveIndices
        .map((cardIdx, pos) => {
          const mark = fcMarks[cardIdx];
          const isCurrent = !fcFinished && pos === fcCursor;
          const barColor = isCurrent
            ? 'background-color:#3b82f6;'
            : mark === 'good'
            ? 'background-color:#22c55e;'
            : mark === 'again'
            ? 'background-color:#f87171;'
            : 'background-color:rgba(148,163,184,0.32);';
          const topIcon =
            mark === 'good'
              ? '<span class="text-[10px] font-extrabold text-emerald-500 leading-none">✓</span>'
              : mark === 'again'
              ? '<span class="text-[10px] font-extrabold text-rose-400 leading-none">×</span>'
              : '<span class="text-[10px] opacity-0 leading-none">·</span>';
          return `
            <button type="button" onclick="jumpStudyFcTo(${pos})" title="Thẻ ${pos + 1}"
              class="flex-1 flex flex-col items-center gap-1 group focus:outline-none">
              ${topIcon}
              <span class="w-full h-1 rounded-full transition-all" style="${barColor}"></span>
            </button>`;
        })
        .join('');

      let bodyHtml = '';
      if (fcTextMode) {
        // Full Text Review Mode ("Chế độ xem văn bản")
        bodyHtml = `
          <div class="space-y-2.5 max-h-[420px] overflow-y-auto study-scroll pr-1">
            ${fcDeck.cards
              .map(
                (c, i) => `
                <div class="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-1.5">
                  <div class="flex items-start justify-between gap-2">
                    <div class="text-xs sm:text-sm font-extrabold text-slate-900">${i + 1}. ${esc(c.front)}</div>
                    ${
                      fcMarks[i] === 'good'
                        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 shrink-0">✓ Đã nhớ</span>'
                        : fcMarks[i] === 'again'
                        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800 shrink-0">× Cần ôn</span>'
                        : ''
                    }
                  </div>
                  <div class="text-xs text-emerald-800 font-bold">👉 ${esc(c.back)}</div>
                  ${c.explanation ? `<p class="text-[11px] text-slate-600 leading-relaxed">${esc(c.explanation)}</p>` : ''}
                </div>`
              )
              .join('')}
          </div>`;
      } else if (fcFinished) {
        // End-of-Deck Summary
        const pct = Math.round((goodCount / fcDeck.cards.length) * 100);
        bodyHtml = `
          <div class="p-5 sm:p-6 rounded-2xl border border-slate-200/80 bg-slate-50/70 text-center space-y-4">
            <div class="text-3xl">${pct >= 80 ? '🎉' : pct >= 50 ? '💪' : '📚'}</div>
            <div class="space-y-1">
              <h4 class="text-base sm:text-lg font-extrabold text-slate-900">Hoàn thành bộ Flashcard!</h4>
              <p class="text-xs text-slate-600">
                Đã nhớ: <strong class="text-emerald-600">${goodCount}</strong> · Cần ôn lại: <strong class="text-rose-600">${againCount}</strong> (${pct}% thành thạo)
              </p>
            </div>
            <div class="flex flex-wrap items-center justify-center gap-2">
              ${
                againCount > 0
                  ? `<button type="button" onclick="restartStudyFcDeck(true)"
                       class="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-extrabold transition">
                       Ôn lại ${againCount} thẻ chưa nhớ
                     </button>`
                  : ''
              }
              <button type="button" onclick="saveMissedFcToSpacedRepetition()"
                class="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-xs transition">
                ⚡ Lưu ${againCount > 0 ? `${againCount} thẻ chưa nhớ` : 'bộ thẻ'} vào Lịch ôn 1–3–7–14
              </button>
              <button type="button" onclick="restartStudyFcDeck(false)"
                class="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition">
                Làm lại từ đầu
              </button>
            </div>
          </div>`;
      } else {
        const cardIdx = fcActiveIndices[fcCursor];
        const card = fcDeck.cards[cardIdx];
        const slideCls = fcSlideDir === 'next' ? 'is-slide-next' : fcSlideDir === 'prev' ? 'is-slide-prev' : '';
        fcSlideDir = '';
        bodyHtml = `
          <div class="space-y-3.5">
            <!-- 3D Flip Card -->
            <div class="ai-fc-stage ${slideCls}">
              <div id="studyAiFcCard3d" onclick="flipStudyFlashcard()" onmousemove="handleStudyFcPointerMove(event)" onmouseleave="handleStudyFcPointerLeave(event)" class="ai-fc-card-3d ${fcFlipped ? 'is-flipped' : ''}" role="button" tabindex="0" aria-pressed="${fcFlipped ? 'true' : 'false'}" aria-label="Bấm để lật thẻ Flashcard">
                <!-- FRONT FACE -->
                <div class="ai-fc-face bg-slate-50 border border-slate-200/90">
                  <div class="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-400">
                    <span>MẶT TRƯỚC · CÂU HỎI ${fcCursor + 1}</span>
                    <span class="inline-flex items-center gap-1 text-blue-600">
                      <i data-lucide="rotate-cw" class="w-3 h-3"></i> Bấm để lật
                    </span>
                  </div>
                  <div class="my-auto py-3 text-base sm:text-lg font-extrabold text-slate-900 leading-relaxed text-center">
                    ${esc(card.front)}
                  </div>
                  <div class="text-center text-[11px] text-slate-400">Tự nhẩm đáp án rồi bấm thẻ (hoặc phím Space) để lật</div>
                </div>

                <!-- BACK FACE -->
                <div class="ai-fc-face ai-fc-face--back bg-emerald-50/70 border border-emerald-300/80">
                  <div class="flex items-center justify-between gap-2 text-[11px] font-bold text-emerald-700">
                    <span>MẶT SAU · ĐÁP ÁN &amp; GIẢI THÍCH</span>
                    <span class="inline-flex items-center gap-1">
                      <i data-lucide="rotate-ccw" class="w-3 h-3"></i> Lật lại
                    </span>
                  </div>
                  <div class="my-auto py-2 space-y-2.5">
                    <div class="text-sm sm:text-base font-extrabold text-slate-900 leading-relaxed">
                      ${esc(card.back)}
                    </div>
                    ${
                      card.explanation
                        ? `<div class="p-2.5 rounded-xl bg-white/80 border border-emerald-200/80 text-xs text-slate-700 leading-relaxed">
                             <strong>💡 Giải thích / Ví dụ:</strong> ${esc(card.explanation)}
                           </div>`
                        : ''
                    }
                  </div>
                  <div class="text-[10.5px] text-emerald-700/80 font-semibold text-center">Đánh giá mức độ ghi nhớ của bạn bên dưới</div>
                </div>
              </div>
            </div>

            <!-- Hint + Self-Rating + Prev/Next Footer -->
            <div class="space-y-2.5">
              <div id="studyAiFcRateBar" class="ai-fc-rate-bar ${fcFlipped ? 'is-visible' : ''} grid grid-cols-2 gap-2.5">
                <button type="button" onclick="markStudyFlashcard('again')"
                  class="ai-fc-btn-again py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition">
                  <span>✗ Cần ôn lại</span>
                </button>
                <button type="button" onclick="markStudyFlashcard('good')"
                  class="ai-fc-btn-good py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition">
                  <span>✓ Đã nhớ</span>
                </button>
              </div>

              <div class="flex items-center justify-between gap-2 flex-wrap pt-1">
                <div>
                  ${
                    card.hint
                      ? `<button type="button" onclick="toggleStudyFcHint(event)"
                           class="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-slate-800 transition">
                           <span>${fcHintOpen ? 'Ẩn gợi ý' : 'Hiện gợi ý'}</span>
                           <i data-lucide="${fcHintOpen ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
                         </button>`
                      : ''
                  }
                </div>
                <div class="flex items-center gap-2">
                  ${
                    fcCursor > 0
                      ? `<button type="button" onclick="stepStudyFc(-1)"
                           class="px-4 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition">
                           Quay lại
                         </button>`
                      : ''
                  }
                  <button type="button" id="studyAiFcFlipBtn" onclick="flipStudyFlashcard()"
                    class="px-3.5 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition">
                    ${fcFlipped ? 'Mặt trước' : 'Lật thẻ'}
                  </button>
                  <button type="button" onclick="stepStudyFc(1)"
                    class="px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-xs transition">
                    ${fcCursor === total - 1 ? 'Hoàn thành' : 'Tiếp theo'}
                  </button>
                </div>
              </div>

              ${
                fcHintOpen && card.hint
                  ? `<div class="p-3 rounded-xl bg-amber-50 border border-amber-200/80 text-xs text-amber-900">
                       <strong>💡 Gợi ý:</strong> ${esc(card.hint)}
                     </div>`
                  : ''
              }
            </div>
          </div>`;
      }

      stageHtml = `
        <div class="mt-4 pt-4 border-t border-slate-200/70 space-y-3.5">
          <!-- Deck Header + Mode Toggle -->
          <div class="flex items-start justify-between gap-3 flex-wrap">
            <h4 class="text-sm sm:text-base font-extrabold text-slate-900 leading-snug">${esc(fcDeck.title)}</h4>
            <button type="button" onclick="toggleStudyFcTextMode()"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold shrink-0 transition">
              <i data-lucide="${fcTextMode ? 'layers' : 'list'}" class="w-3.5 h-3.5"></i>
              <span>${fcTextMode ? 'Chế độ lật thẻ' : 'Chế độ xem văn bản'}</span>
            </button>
          </div>

          <!-- Segmented Progress Bar + Counter -->
          <div class="flex items-center gap-3">
            <div class="flex-1 flex items-end gap-1.5">${segmentsHtml}</div>
            <span class="text-xs font-extrabold text-slate-500 tabular-nums shrink-0">${Math.min(fcCursor + 1, total)} / ${total}</span>
          </div>

          ${bodyHtml}
        </div>`;
    }

    host.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3.5">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2 flex-wrap min-w-0">
            <h3 class="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <i data-lucide="layers" class="w-4 h-4 text-indigo-600 shrink-0"></i>
              <span>Luyện thẻ Flashcard AI (Lật thẻ Active Recall)</span>
            </h3>
            <span class="kano-help-tip">
              <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả flashcard AI" aria-expanded="false">?</button>
              <span class="kano-help-tip-popover" role="tooltip">Nhập chủ đề hoặc tên chương học — AI tự tạo bộ thẻ 2 mặt kèm gợi ý, chấm nhớ/chưa nhớ và lưu thẳng vào lịch ôn 1–3–7–14 ngày.</span>
            </span>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            ${!fcSectionCollapsed ? countPills : ''}
            <button type="button" onclick="toggleStudyFcCollapsed()"
              class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-600">
              ${fcSectionCollapsed ? 'Mở ▾' : 'Thu gọn ▴'}
            </button>
          </div>
        </div>

        ${
          fcSectionCollapsed
            ? ''
            : `<form onsubmit="generateStudyAiFlashcards(event)" class="flex flex-col sm:flex-row gap-2">
                <input id="studyAiFcTopicInput" type="text" maxlength="400" value="${esc(fcTopicInput)}"
                  oninput="setStudyFcTopicInput(this.value)"
                  placeholder="Nhập chủ đề cần học (VD: Four Corners 4A Unit 1, Mô hình OSI 7 tầng, Chuẩn hóa CSDL 1NF-3NF)..."
                  class="theme-field flex-1 min-w-0 min-h-[42px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
                <button type="submit" ${fcLoading ? 'disabled' : ''}
                  class="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold shadow-sm inline-flex items-center justify-center gap-1.5 shrink-0 transition">
                  <i data-lucide="sparkles" class="w-4 h-4"></i>
                  <span>${fcLoading ? 'Đang tạo...' : 'Tạo Flashcard AI'}</span>
                </button>
              </form>
              ${stageHtml}`
        }
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  window.toggleStudyFcCollapsed = toggleStudyFcCollapsed;

  window.renderStudyFlashcardsSection = renderStudyFlashcardsSection;
  window.generateStudyAiFlashcards = generateStudyAiFlashcards;
  window.setStudyFcTopicInput = (v) => { fcTopicInput = String(v || '').slice(0, 400); };
  window.setStudyFcCount = (n) => {
    const isProFc =
      (typeof window.isKanoProActive === 'function' && window.isKanoProActive()) ||
      (typeof window.isCurrentUserSuperAdmin === 'function' && window.isCurrentUserSuperAdmin());
    const num = Number(n);
    if (!isProFc && num > 5) {
      if (typeof window.openProUpgradeModal === 'function') window.openProUpgradeModal({ reason: 'flashcards_pro' });
      return;
    }
    fcCount = [5, 8, 12].includes(num) ? num : 5;
    renderStudyFlashcardsSection();
  };
  window.renderStudyFlashcardsSection = renderStudyFlashcardsSection;
  window.flipStudyFlashcard = flipStudyFlashcard;
  window.handleStudyFcPointerMove = handleStudyFcPointerMove;
  window.handleStudyFcPointerLeave = handleStudyFcPointerLeave;
  window.toggleStudyFcHint = toggleStudyFcHint;
  window.toggleStudyFcTextMode = toggleStudyFcTextMode;
  window.jumpStudyFcTo = jumpStudyFcTo;
  window.stepStudyFc = stepStudyFc;
  window.markStudyFlashcard = markStudyFlashcard;
  window.restartStudyFcDeck = restartStudyFcDeck;
  window.saveMissedFcToSpacedRepetition = saveMissedFcToSpacedRepetition;

  // Keyboard shortcuts when Study tab is active (Space = flip, ArrowLeft/Right = prev/next)
  document.addEventListener('keydown', (e) => {
    if (!fcDeck || fcFinished || fcTextMode) return;
    if (typeof currentActiveTab === 'undefined' || currentActiveTab !== 'study') return;
    const tag = String(document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable) return;
    if (e.code === 'Space') {
      e.preventDefault();
      flipStudyFlashcard();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepStudyFc(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepStudyFc(-1);
    }
  });

  // Boot on load
  const boot = () => {
    loadFcCache();
    renderStudyFlashcardsSection();
  };
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(boot, 120);
  } else {
    window.addEventListener('DOMContentLoaded', boot);
  }
})();
