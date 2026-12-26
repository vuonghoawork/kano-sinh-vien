// ============================================================================
// KANO SINH VIÊN — INTEGRATED EXAM PRACTICE ENGINE (PORTED FROM LUMINA EXAM)
// PDF / TXT / Paste Text -> Smart Local & Free AI MCQ Generator ->
// Practice Mode (instant citation) & Timed Exam Mode -> Chapter Analytics & Retry Wrong
// ============================================================================

(function initKanoExamPractice() {
  'use strict';

  const HISTORY_KEY = 'kano_sv_exam_practice_history_v1';
  const SESSION_CACHE_KEY = 'kano_sv_exam_practice_session_v1';
  const KANO_AI_ENDPOINT = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/ai-advisor';
  const LETTERS = ['A', 'B', 'C', 'D'];

  const SAMPLE_PAGES = [
    {
      pageNum: 1,
      chapter: 'Chương 1: Khái niệm nền tảng',
      text: `Trí tuệ nhân tạo (Artificial Intelligence) là lĩnh vực khoa học máy tính tập trung xây dựng các hệ thống có khả năng thực hiện nhiệm vụ đòi hỏi trí thông minh con người như nhận thức, suy luận và học tập.
Học máy (Machine Learning) là một nhánh cốt lõi của trí tuệ nhân tạo cho phép mô hình tự cải thiện hiệu suất từ dữ liệu mà không cần lập trình cứng từng quy tắc.
Học có giám sát (Supervised Learning) là phương pháp huấn luyện mô hình dựa trên tập dữ liệu đã được gắn nhãn đầu ra sẵn như bài toán phân loại và hồi quy.`,
    },
    {
      pageNum: 2,
      chapter: 'Chương 2: Học sâu & Mạng nơ-ron',
      text: `Học sâu (Deep Learning) là kỹ thuật học máy sử dụng mạng nơ-ron nhân tạo nhiều tầng ẩn để tự động trích xuất đặc trưng phức tạp từ ảnh, âm thanh và văn bản.
Quá khớp (Overfitting) là hiện tượng mô hình học quá sát dữ liệu huấn luyện bao gồm cả nhiễu, dẫn đến kết quả kém trên dữ liệu kiểm thử mới.
Lan truyền ngược (Backpropagation) là thuật toán tính gradient của hàm mất mát theo từng trọng số để cập nhật tham số mạng nơ-ron bằng phương pháp hạ gradient.`,
    },
    {
      pageNum: 3,
      chapter: 'Chương 3: Đánh giá mô hình',
      text: `Độ chính xác (Accuracy) là tỷ lệ số mẫu dự đoán đúng trên tổng số mẫu, nhưng có thể gây hiểu lầm khi tập dữ liệu bị mất cân bằng lớp.
F1-Score là trung bình điều hòa giữa Precision và Recall, giúp đánh giá cân bằng chất lượng mô hình trên dữ liệu mất cân bằng.
Kiểm định chéo (Cross-Validation) là kỹ thuật chia dữ liệu thành K phần để huấn luyện và đánh giá luân phiên nhằm ước lượng khả năng tổng quát hóa ổn định hơn.`,
    },
  ];

  const st = {
    collapsed: !(typeof window.getSidebarOpenState === 'function' && window.getSidebarOpenState('studyExamPracticeOpen', false)),
    view: 'upload', // 'upload' | 'exam' | 'result' | 'history'
    book: null, // { title, pages: [{ pageNum, chapter, text }], chapters: [] }
    mode: 'practice', // 'practice' | 'exam'
    engine: 'free-ai', // 'free-ai' | 'local'
    count: 10,
    timeMins: 15,
    pageStart: 1,
    pageEnd: 1,
    shuffle: true,
    fullscreen: false,
    hintOpen: false,
    loadingMsg: '',
    errorMsg: '',
    pasteOpen: false,
    pasteTitle: '',
    pasteText: '',
    questions: [],
    currentIndex: 0,
    answers: {},
    flagged: new Set(),
    eliminated: {},
    submitted: false,
    startedAt: 0,
    finishedAt: 0,
    timerSeconds: 0,
    timerInterval: null,
    reviewFilter: 'all',
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(msg) {
    if (typeof showToast === 'function') showToast(msg);
  }

  function shuffleArr(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function saveExamSessionCache() {
    try {
      if (!Array.isArray(st.questions) || st.questions.length === 0) {
        localStorage.removeItem(SESSION_CACHE_KEY);
        return;
      }
      const lightBook = st.book
        ? {
            title: st.book.title || 'Đề ôn thi',
            isImageBook: Boolean(st.book.isImageBook),
            pages: [],
            chapters: Array.isArray(st.book.chapters) ? st.book.chapters : [],
          }
        : null;
      localStorage.setItem(
        SESSION_CACHE_KEY,
        JSON.stringify({
          view: st.view === 'result' ? 'result' : 'exam',
          mode: st.mode,
          book: lightBook,
          questions: st.questions,
          currentIndex: st.currentIndex,
          answers: st.answers,
          flagged: Array.from(st.flagged),
          eliminated: st.eliminated,
          submitted: st.submitted,
          reviewFilter: st.reviewFilter,
          savedAt: Date.now(),
        })
      );
    } catch (_) {}
  }

  function loadExamSessionCache() {
    try {
      const raw = localStorage.getItem(SESSION_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.questions) || !parsed.questions.length) return;
      st.questions = parsed.questions;
      st.book = parsed.book || { title: 'Đề ôn thi gần nhất', pages: [], chapters: [] };
      st.mode = parsed.mode === 'exam' ? 'exam' : 'practice';
      st.view = parsed.view === 'result' ? 'result' : 'exam';
      st.currentIndex = Math.max(0, Math.min(st.questions.length - 1, Number(parsed.currentIndex) || 0));
      st.answers = parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {};
      st.flagged = new Set(Array.isArray(parsed.flagged) ? parsed.flagged : []);
      st.eliminated = parsed.eliminated && typeof parsed.eliminated === 'object' ? parsed.eliminated : {};
      st.submitted = Boolean(parsed.submitted);
      st.reviewFilter = parsed.reviewFilter || 'all';
    } catch (_) {}
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveHistoryEntry(entry) {
    const list = loadHistory();
    list.unshift(entry);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 20)));
    } catch (_) {}
  }

  function detectChapterHeading(text) {
    const lines = String(text || '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
    for (const line of lines.slice(0, 6)) {
      if (/^(chương|phần|bài|unit|chapter|module)\s+[0-9ivx]+/i.test(line) && line.length <= 90) {
        return line;
      }
    }
    return '';
  }

  function cleanPdfVietnameseText(raw) {
    let s = String(raw || '').normalize('NFC');
    // Fix common PDF NFD/spacing artifacts & broken duplicate vowel+diacritic pairs
    s = s
      .replace(/\r/g, '\n')
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      // Collapse accidental double vowels where first has tone/diacritic (e.g., Áánh -> Ánh, Chaập -> Chập)
      .replace(/([ÀÁẢÃẠĂẮẰẲẴẶÂẤẦẨẪẬ])a/g, '$1')
      .replace(/([àáảãạăắằẳẵặâấầẩẫậ])a/g, '$1')
      .replace(/a([àáảãạăắằẳẵặâấầẩẫậ])/g, '$1')
      .replace(/([ÈÉẺẼẸÊẾỀỂỄỆ])e/g, '$1')
      .replace(/([èéẻẽẹêếềểễệ])e/g, '$1')
      .replace(/e([èéẻẽẹêếềểễệ])/g, '$1')
      .replace(/([ÒÓỎÕỌÔỐỒỔỖỘƠỚỜỞỠỢ])o/g, '$1')
      .replace(/([òóỏõọôốồổỗộơớờởỡợ])o/g, '$1')
      .replace(/o([òóỏõọôốồổỗộơớờởỡợ])/g, '$1')
      .replace(/([ÙÚỦŨỤƯỨỪỬỮỰ])u/g, '$1')
      .replace(/([ùúủũụưứừửữự])u/g, '$1')
      .replace(/u([ùúủũụưứừửữự])/g, '$1')
      .trim();
    return s;
  }

  function buildBookFromPages(title, rawPages) {
    let curChap = 'Nội dung chung';
    const pages = rawPages
      .map((p, idx) => {
        const cleanText = cleanPdfVietnameseText(p.text || '');
        const detected = p.chapter || detectChapterHeading(cleanText);
        if (detected) curChap = detected;
        return { pageNum: p.pageNum || idx + 1, chapter: curChap, text: cleanText };
      })
      .filter((p) => p.text.length >= 20);
    const chapters = Array.from(new Set(pages.map((p) => p.chapter)));
    return { title: title || 'Tài liệu ôn thi', pages, chapters };
  }

  function splitTextToPages(text, chunkLen = 1500) {
    const clean = String(text || '').trim();
    if (!clean) return [];
    const out = [];
    for (let i = 0; i < clean.length; i += chunkLen) {
      out.push({ pageNum: out.length + 1, text: clean.slice(i, i + chunkLen) });
    }
    return out;
  }

  function ensurePdfJsLoaded() {
    return new Promise((resolve, reject) => {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve(window.pdfjsLib);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      script.onload = () => {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc =
            'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
          resolve(window.pdfjsLib);
        } else {
          reject(new Error('Không tải được thư viện đọc PDF.'));
        }
      };
      script.onerror = () => reject(new Error('Không thể tải PDF.js (kiểm tra kết nối mạng).'));
      document.head.appendChild(script);
    });
  }

  function compressExamImageFile(file) {
    return new Promise((resolve) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxW = 1024;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          try {
            resolve(canvas.toDataURL('image/jpeg', 0.78));
          } catch (_) {
            resolve(typeof reader.result === 'string' ? reader.result : null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = reader.result;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  async function handleExamImagesUpload(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && f.type && f.type.startsWith('image/'));
    if (!files.length) return;
    const existingPages = st.book?.isImageBook && Array.isArray(st.book.pages) ? [...st.book.pages] : [];
    const baseTitle = st.book?.isImageBook && st.book.title
      ? st.book.title
      : 'Bộ ảnh tài liệu ôn thi';
    for (let i = 0; i < files.length; i++) {
      st.loadingMsg = `Đang nạp ảnh (${i + 1}/${files.length})...`;
      renderExamPracticeSection();
      const dataUrl = await compressExamImageFile(files[i]);
      if (dataUrl) {
        const pageNum = existingPages.length + 1;
        existingPages.push({
          pageNum,
          chapter: `Ảnh ${pageNum}`,
          text: `[Ảnh ${pageNum}: ${files[i].name || 'tài liệu'}]`,
          imageDataUrl: dataUrl,
        });
      }
    }
    st.loadingMsg = '';
    if (!existingPages.length) {
      toast('Không đọc được ảnh tải lên.');
      renderExamPracticeSection();
      return;
    }
    st.book = {
      title: baseTitle,
      isImageBook: true,
      pages: existingPages,
      chapters: existingPages.map((p) => p.chapter),
    };
    st.engine = 'free-ai';
    st.pageStart = 1;
    st.pageEnd = existingPages.length;
    toast(`Đã nạp ${existingPages.length} ảnh tài liệu! Bấm "Tạo Đề Thi & Bắt Đầu" để AI đọc ảnh và tạo đề.`);
    renderExamPracticeSection();
  }

  function removeExamBookImage(idx) {
    if (!st.book?.isImageBook || !Array.isArray(st.book.pages)) return;
    st.book.pages.splice(idx, 1);
    if (!st.book.pages.length) {
      st.book = null;
    } else {
      st.book.pages.forEach((p, i) => {
        p.pageNum = i + 1;
        p.chapter = `Ảnh ${i + 1}`;
      });
      st.book.chapters = st.book.pages.map((p) => p.chapter);
      st.pageStart = 1;
      st.pageEnd = st.book.pages.length;
    }
    renderExamPracticeSection();
  }

  async function handleExamFileUpload(file) {
    if (!file) return;
    st.loadingMsg = `Đang đọc "${file.name}"...`;
    renderExamPracticeSection();
    try {
      const ext = file.name.split('.').pop().toLowerCase();
      let rawPages = [];
      if (ext === 'pdf') {
        const pdfjs = await ensurePdfJsLoaded();
        const buf = await file.arrayBuffer();
        const pdf = await pdfjs.getDocument({ data: buf }).promise;
        for (let i = 1; i <= pdf.numPages; i++) {
          if (i % 5 === 0 || i === pdf.numPages) {
            st.loadingMsg = `Đang trích xuất PDF (${i}/${pdf.numPages} trang)...`;
            renderExamPracticeSection();
          }
          const page = await pdf.getPage(i);
          const tc = await page.getTextContent();
          const text = tc.items
            .map((it) => `${it.str || ''}${it.hasEOL ? '\n' : ' '}`)
            .join('')
            .replace(/ +/g, ' ');
          rawPages.push({ pageNum: i, text });
        }
      } else {
        const txt = await file.text();
        rawPages = splitTextToPages(txt, 1500);
      }

      const book = buildBookFromPages(file.name.replace(/\.[^.]+$/, ''), rawPages);
      if (!book.pages.length) {
        toast('Không trích xuất được chữ từ tài liệu (nếu là PDF scan ảnh, hãy dán văn bản hoặc dùng tài liệu có chữ).');
        st.loadingMsg = '';
        renderExamPracticeSection();
        return;
      }
      st.book = book;
      st.pageStart = book.pages[0].pageNum;
      st.pageEnd = book.pages[book.pages.length - 1].pageNum;
      st.loadingMsg = '';
      toast(`Đã nạp "${book.title}" (${book.pages.length} trang)!`);
      renderExamPracticeSection();
    } catch (err) {
      st.loadingMsg = '';
      toast(err.message || 'Lỗi đọc tài liệu.');
      renderExamPracticeSection();
    }
  }

  // --- Local Smart MCQ Generator (ported from Lumina Exam) ---
  function generateLocalQuestions(pages, targetCount, doShuffle) {
    const sentences = [];
    const defPairs = [];
    for (const p of pages) {
      const rawSents = p.text
        .split(/(?<=[.!?])\s+|\n+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 28 && s.length <= 320);
      for (const s of rawSents) {
        sentences.push({ text: s, page: p.pageNum, chapter: p.chapter });
        const m = s.match(/^([A-ZÀ-Ỹa-zà-ỹ0-9\s()\-]{3,55})\s+(?:là|gồm|chỉ|được định nghĩa là|refers to|is)\s+(.{18,220})$/i);
        if (m) {
          defPairs.push({ term: m[1].trim(), def: m[2].replace(/[.!?]+$/, '').trim(), original: s, page: p.pageNum, chapter: p.chapter });
        }
      }
    }

    const questions = [];
    const used = new Set();

    // 1. Definition questions
    for (const pair of shuffleArr(defPairs)) {
      if (questions.length >= targetCount) break;
      const others = defPairs.filter((x) => x.term !== pair.term);
      if (others.length < 3) continue;
      used.add(pair.original);
      const distractors = shuffleArr(others).slice(0, 3).map((x) => x.term);
      const opts = doShuffle ? shuffleArr([pair.term, ...distractors]) : [pair.term, ...distractors];
      questions.push({
        type: 'Khái niệm',
        chapter: pair.chapter,
        page: pair.page,
        question: `Khái niệm nào sau đây được tài liệu mô tả là: "${pair.def}"?`,
        options: opts,
        correctIndex: opts.indexOf(pair.term),
        explanation: `Theo tài liệu (Trang ${pair.page}): "${pair.original}"`,
      });
    }

    // 2. Cloze fill-in-the-blank
    const termPool = Array.from(new Set(defPairs.map((p) => p.term))).filter((t) => t.length >= 4 && t.length <= 45);
    for (const s of shuffleArr(sentences)) {
      if (questions.length >= targetCount) break;
      if (used.has(s.text)) continue;
      const words = (s.text.match(/[A-Za-zÀ-ỹ0-9-]{5,}/g) || []).filter((w) => w.length <= 24);
      if (!words.length) continue;
      const target = termPool.find((t) => s.text.includes(t)) || words[Math.floor(words.length / 2)];
      const distractors = shuffleArr(
        Array.from(new Set([...termPool, ...sentences.flatMap((x) => x.text.match(/[A-Za-zÀ-ỹ0-9-]{5,}/g) || [])]))
          .filter((w) => w.toLowerCase() !== target.toLowerCase() && !s.text.toLowerCase().includes(w.toLowerCase()))
      ).slice(0, 3);
      if (distractors.length < 3) continue;
      used.add(s.text);
      const opts = doShuffle ? shuffleArr([target, ...distractors]) : [target, ...distractors];
      questions.push({
        type: 'Điền khuyết',
        chapter: s.chapter,
        page: s.page,
        question: `Chọn phương án thích hợp điền vào chỗ trống:\n"${s.text.replace(target, '________')}"`,
        options: opts,
        correctIndex: opts.indexOf(target),
        explanation: `Đáp án đúng: "${target}". Nguyên văn tại Trang ${s.page}: "${s.text}"`,
      });
    }

    // 3. Statement verification fallback
    for (const s of shuffleArr(sentences)) {
      if (questions.length >= targetCount) break;
      if (used.has(s.text) && questions.length >= Math.min(targetCount, sentences.length)) break;
      const others = shuffleArr(sentences.filter((x) => x.text !== s.text)).slice(0, 3);
      if (others.length < 3) break;
      const distractors = others.map((o) =>
        o.text.includes(' không ') ? o.text.replace(' không ', ' luôn luôn ') : `Không đúng khi cho rằng: ${o.text}`
      );
      const opts = doShuffle ? shuffleArr([s.text, ...distractors]) : [s.text, ...distractors];
      questions.push({
        type: 'Nhận định',
        chapter: s.chapter,
        page: s.page,
        question: `Theo tài liệu (${s.chapter}), nhận định nào sau đây là CHÍNH XÁC?`,
        options: opts,
        correctIndex: opts.indexOf(s.text),
        explanation: `Trích dẫn tại Trang ${s.page}: "${s.text}"`,
      });
    }

    return doShuffle ? shuffleArr(questions) : questions;
  }

  async function generateFreeAIQuestions(pages, targetCount) {
    const isImageMode = Boolean(st.book?.isImageBook || pages.some((p) => p.imageDataUrl));
    const batchSize = isImageMode ? Math.min(8, targetCount) : 6;
    const totalBatches = Math.ceil(targetCount / batchSize);
    const all = [];
    for (let b = 0; b < totalBatches; b++) {
      const needed = Math.min(batchSize, targetCount - all.length);
      if (needed <= 0) break;
      st.loadingMsg = isImageMode
        ? `🖼️ AI đang đọc ảnh & tạo đề (${all.length}/${targetCount} câu)...`
        : `⚡ Đang tạo đề AI (${all.length}/${targetCount} câu)...`;
      renderExamPracticeSection();

      const sliceStart = Math.floor((b * pages.length) / totalBatches);
      const sliceEnd = Math.max(sliceStart + 1, Math.floor(((b + 1) * pages.length) / totalBatches));
      const batchPages = pages.slice(sliceStart, sliceEnd);
      const user = typeof window.getKanoCurrentUser === 'function' ? window.getKanoCurrentUser() : null;
      if (!user || !user.uid || typeof user.getIdToken !== 'function') {
        throw new Error('AUTH_REQUIRED');
      }
      const idToken = await user.getIdToken();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), isImageMode ? 45000 : 30000);

      let snapshotPayload;
      if (isImageMode) {
        const imgBatch = batchPages.filter((p) => p.imageDataUrl).slice(0, 4);
        snapshotPayload = {
          title: st.book?.title || 'Bộ ảnh ôn thi',
          count: needed,
          bookText: `Tạo ${needed} câu hỏi trắc nghiệm A/B/C/D bằng tiếng Việt bám sát nội dung chữ, bảng biểu và kiến thức trong ${imgBatch.length} ảnh tài liệu đính kèm (${imgBatch.map((p) => `Ảnh ${p.pageNum}`).join(', ')}).`,
          images: imgBatch.map((p) => p.imageDataUrl),
        };
      } else {
        const step = Math.max(1, Math.floor(batchPages.length / 6));
        const sampled = [];
        for (let i = 0; i < batchPages.length && sampled.length < 6; i += step) {
          sampled.push(`[Trang ${batchPages[i].pageNum} - ${batchPages[i].chapter}]\n${batchPages[i].text.slice(0, 1100)}`);
        }
        snapshotPayload = {
          title: st.book?.title || 'Tài liệu ôn thi',
          count: needed,
          bookText: sampled.join('\n\n'),
        };
      }

      try {
        const res = await fetch(KANO_AI_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            uid: user.uid,
            mode: 'exam_pdf',
            snapshot: snapshotPayload,
          }),
        });
        const data = await res.json().catch(() => ({}));
        const qsList = Array.isArray(data?.result?.questions)
          ? data.result.questions
          : Array.isArray(data?.questions)
          ? data.questions
          : [];
        if (!res.ok || !qsList.length) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        qsList.forEach((item) => {
          const opts = Array.isArray(item?.options) ? item.options.slice(0, 4) : [];
          if (!item?.question || opts.length < 2) return;
          const idx = typeof item.correctIndex === 'number'
            ? item.correctIndex
            : typeof item.answer === 'number'
            ? item.answer
            : 0;
          all.push({
            ...item,
            options: opts,
            correctIndex: Math.max(0, Math.min(opts.length - 1, idx)),
            type: isImageMode ? 'AI đọc ảnh' : (item.type || 'Trắc nghiệm AI'),
          });
        });
      } finally {
        clearTimeout(timer);
      }
    }
    return all.slice(0, targetCount);
  }

  async function startExamGeneration() {
    if (!st.book) return;
    const filtered = st.book.pages.filter((p) => p.pageNum >= st.pageStart && p.pageNum <= st.pageEnd);
    if (!filtered.length) {
      toast('Không có trang nào trong phạm vi bạn chọn.');
      return;
    }
    st.errorMsg = '';
    st.loadingMsg = st.book.isImageBook
      ? '🖼️ AI đang đọc nội dung trong ảnh & biên soạn đề...'
      : '⏳ Đang biên soạn đề trắc nghiệm...';
    renderExamPracticeSection();

    let qs = [];
    try {
      if (st.book.isImageBook) {
        try {
          qs = await generateFreeAIQuestions(filtered, st.count);
        } catch (err) {
          const msg = String(err?.message || err || '');
          st.errorMsg = msg === 'AUTH_REQUIRED'
            ? 'Vui lòng đăng nhập Google để AI đọc nội dung ảnh và tạo đề trắc nghiệm.'
            : `AI chưa đọc được ảnh (${msg || 'lỗi kết nối Worker'}). Hãy đảm bảo Worker Kano đã được deploy bản hỗ trợ đọc ảnh (npx wrangler deploy) hoặc kiểm tra kết nối mạng.`;
          toast(st.errorMsg);
          renderExamPracticeSection();
          return;
        }
      } else if (st.engine === 'free-ai') {
        try {
          qs = await generateFreeAIQuestions(filtered, st.count);
        } catch (_) {
          toast('AI đang bận — tự động chuyển sang bộ tạo đề Offline cục bộ!');
          qs = generateLocalQuestions(filtered, st.count, st.shuffle);
        }
      } else {
        qs = generateLocalQuestions(filtered, st.count, st.shuffle);
      }
    } finally {
      st.loadingMsg = '';
    }

    if (!qs.length) {
      toast('Tài liệu quá ngắn để tạo câu hỏi. Hãy dán thêm nội dung hoặc thử sách mẫu!');
      renderExamPracticeSection();
      return;
    }
    launchSession(qs, st.mode);
  }

  function launchSession(questions, mode) {
    st.questions = questions;
    st.mode = mode;
    st.currentIndex = 0;
    st.answers = {};
    st.flagged = new Set();
    st.eliminated = {};
    st.submitted = false;
    st.startedAt = Date.now();
    st.finishedAt = 0;
    st.view = 'exam';

    clearInterval(st.timerInterval);
    if (mode === 'exam') {
      st.timerSeconds = (Number(st.timeMins) || 15) * 60;
      st.timerInterval = setInterval(() => {
        st.timerSeconds -= 1;
        const tEl = document.getElementById('epTimerDisplay');
        if (tEl) tEl.textContent = formatMmSs(st.timerSeconds);
        if (st.timerSeconds <= 0) {
          clearInterval(st.timerInterval);
          submitExamSession();
        }
      }, 1000);
    }
    saveExamSessionCache();
    renderExamPracticeSection();
  }

  function formatMmSs(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function submitExamSession() {
    if (st.submitted) return;
    st.submitted = true;
    st.finishedAt = Date.now();
    clearInterval(st.timerInterval);
    st.view = 'result';
    st.reviewFilter = 'all';

    let correct = 0;
    st.questions.forEach((q, i) => {
      if (st.answers[i] === q.correctIndex) correct++;
    });
    const pct = st.questions.length ? Math.round((correct / st.questions.length) * 100) : 0;
    saveHistoryEntry({
      date: new Date().toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }),
      book: st.book?.title || 'Đề ôn tập',
      mode: st.mode,
      correct,
      total: st.questions.length,
      pct,
    });

    if (typeof recordStudyTrendEvent === 'function') {
      const delta = pct >= 70 ? 15 : pct >= 40 ? 8 : -5;
      recordStudyTrendEvent(
        `Thi thử trắc nghiệm: ${st.book?.title || 'Đề ôn'} (${correct}/${st.questions.length})`,
        delta,
        delta >= 0 ? 'active' : 'distraction',
        `${pct}% chính xác`,
        'exam_practice'
      );
    }
    saveExamSessionCache();
    renderExamPracticeSection();
  }

  function exportPrintableExam() {
    const win = window.open('', '_blank');
    if (!win) return;
    const qHtml = st.questions
      .map(
        (q, i) => `
      <div style="margin-bottom:14px;">
        <strong>Câu ${i + 1} (${esc(q.chapter || '')} - Tr.${q.page || 1}):</strong> ${esc(q.question)}
        <div style="margin-top:6px;padding-left:14px;">
          ${(q.options || []).map((o, j) => `<div><strong>${LETTERS[j]}.</strong> ${esc(o)}</div>`).join('')}
        </div>
      </div>`
      )
      .join('');
    const keyHtml = st.questions.map((q, i) => `<span><strong>${i + 1}:</strong> ${LETTERS[q.correctIndex] || 'A'}</span>`).join(' | ');
    win.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(st.book?.title || 'Đề ôn thi')}</title><style>body{font-family:system-ui,sans-serif;max-width:800px;margin:24px auto;line-height:1.5;color:#0f172a;padding:0 16px;}</style></head><body><h2>${esc(st.book?.title || 'Đề ôn thi trắc nghiệm')}</h2>${qHtml}<hr><h3>Đáp án</h3><p>${keyHtml}</p><script>window.print();</script></body></html>`);
    win.document.close();
  }

  function renderExamPracticeSection() {
    const host = document.getElementById('studyExamPracticeSection');
    if (!host) return;

    let bodyHtml = '';
    if (!st.collapsed) {
      if (st.view === 'history') {
        const hist = loadHistory();
        bodyHtml = `
          <div class="space-y-3">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-extrabold text-slate-700">Lịch sử làm bài (${hist.length})</span>
              <button type="button" onclick="epSetView('upload')" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700">← Quay lại</button>
            </div>
            ${
              hist.length === 0
                ? `<div class="py-8 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">Chưa có lịch sử làm bài trắc nghiệm nào.</div>`
                : `<div class="space-y-2">${hist
                    .map(
                      (h) => `
                    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs">
                      <div class="min-w-0">
                        <div class="font-bold text-slate-800 truncate">${esc(h.book)}</div>
                        <div class="text-[11px] text-slate-500">${esc(h.date)} · ${h.mode === 'exam' ? 'Thi thử' : 'Ôn luyện'}</div>
                      </div>
                      <span class="px-2.5 py-1 rounded-lg font-extrabold tabular-nums ${h.pct >= 70 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}">${h.correct}/${h.total} (${h.pct}%)</span>
                    </div>`
                    )
                    .join('')}</div>`
            }
          </div>`;
      } else if (st.view === 'exam' && st.questions.length > 0) {
        const q = st.questions[st.currentIndex];
        const chosen = st.answers[st.currentIndex];
        const isAnswered = chosen !== undefined;
        const showExp = st.mode === 'practice' && isAnswered;
        const elim = st.eliminated[st.currentIndex] || [];
        const isFlagged = st.flagged.has(st.currentIndex);
        const answeredCount = Object.keys(st.answers).length;

        const isDark = document.documentElement.classList.contains('dark');
        let liveCorrect = 0;
        let liveWrong = 0;
        st.questions.forEach((item, idx) => {
          const a = st.answers[idx];
          if (a === undefined) return;
          if (a === item.correctIndex) liveCorrect++;
          else liveWrong++;
        });
        const cardStyle = isDark
          ? 'background:#131417; border:1px solid rgba(255,255,255,0.1); color:#f1f5f9;'
          : 'background:#f8fafc; border:1px solid rgba(148,163,184,0.28); color:#0f172a;';
        const segmentsHtml = st.questions
          .map((item, i) => {
            const isCur = i === st.currentIndex;
            const a = st.answers[i];
            const flg = st.flagged.has(i);
            let segBg = isDark ? 'rgba(255,255,255,0.15)' : 'rgba(148,163,184,0.32)';
            if (flg) segBg = '#f59e0b';
            else if (a !== undefined) {
              segBg = st.mode === 'practice' ? (a === item.correctIndex ? '#10b981' : '#ef4444') : '#3b82f6';
            } else if (isCur) {
              segBg = isDark ? '#e2e8f0' : '#2563eb';
            }
            return `<button type="button" onclick="epJumpQuestion(${i})" title="Câu ${i + 1}"
              style="height:4px; border-radius:999px; background:${segBg}; flex:1 1 0; transition:all 0.16s ease; ${isCur ? 'transform:scaleY(1.5);' : ''}"
              aria-label="Chuyển tới câu ${i + 1}"></button>`;
          })
          .join('');

        bodyHtml = `
          <div class="rounded-2xl p-4 sm:p-5 space-y-4" style="${cardStyle}">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 flex-wrap text-xs">
                <span class="font-extrabold truncate max-w-[220px]">${esc(st.book?.title || 'Đề ôn thi')}</span>
                <span class="text-[11px] opacity-65">· ${esc(q.type || 'Trắc nghiệm')} · Tr.${q.page || 1}</span>
              </div>
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-xs font-semibold opacity-75 tabular-nums">Câu ${st.currentIndex + 1}/${st.questions.length}</span>
                ${
                  st.mode === 'exam'
                    ? `<span id="epTimerDisplay" class="px-2 py-0.5 rounded-full text-xs font-extrabold font-mono tabular-nums"
                        style="background:rgba(239,68,68,0.16); color:${isDark ? '#fca5a5' : '#b91c1c'};">${formatMmSs(st.timerSeconds)}</span>`
                    : `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums"
                        style="background:rgba(239,68,68,0.18); color:${isDark ? '#fca5a5' : '#b91c1c'};">✕ ${liveWrong}</span>
                       <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums"
                        style="background:rgba(16,185,129,0.18); color:${isDark ? '#6ee7b7' : '#047857'};">✓ ${liveCorrect}</span>`
                }
                <button type="button" onclick="epUse5050()" ${elim.length > 0 || showExp ? 'disabled' : ''}
                  style="background:${isDark ? 'rgba(245,158,11,0.14)' : '#fef3c7'}; border:1px solid ${isDark ? 'rgba(245,158,11,0.35)' : '#fcd34d'}; color:${isDark ? '#fcd34d' : '#92400e'};"
                  class="ep-flat-btn px-2.5 py-1 rounded-full disabled:opacity-35 text-[11px] font-bold transition">50/50</button>
                <button type="button" onclick="epToggleFlag()"
                  style="${isFlagged
                    ? 'background:#d97706; border:1px solid #d97706; color:#ffffff;'
                    : `background:${isDark ? 'rgba(255,255,255,0.06)' : '#ffffff'}; border:1px solid ${isDark ? 'rgba(255,255,255,0.14)' : '#cbd5e1'}; color:${isDark ? '#cbd5e1' : '#475569'};`}"
                  class="ep-flat-btn px-2.5 py-1 rounded-full text-[11px] font-bold transition">⚑ Đánh dấu</button>
              </div>
            </div>

            <!-- Segmented Progress Bar -->
            <div class="flex items-center gap-1" role="navigation" aria-label="Tiến độ câu hỏi">
              ${segmentsHtml}
            </div>

            <div class="space-y-3 pt-1">
              <div class="text-sm sm:text-[15px] font-bold leading-relaxed whitespace-pre-line">${st.currentIndex + 1}. ${esc(q.question)}</div>
              <div class="space-y-2">
                ${(q.options || [])
                  .map((opt, idx) => {
                    const isElim = elim.includes(idx);
                    const isPicked = chosen === idx;
                    const isCorrect = idx === q.correctIndex;
                    let optStyle = isDark
                      ? 'background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.12); color:#e2e8f0;'
                      : 'background:#ffffff; border:1px solid rgba(148,163,184,0.35); color:#1e293b;';
                    let markHtml = '';
                    if (showExp) {
                      if (isCorrect) {
                        optStyle = isDark
                          ? 'background:rgba(16,185,129,0.16); border:1px solid rgba(16,185,129,0.65); color:#a7f3d0;'
                          : 'background:#ecfdf5; border:1px solid #10b981; color:#065f46;';
                        markHtml = '<span class="ml-auto text-emerald-500 font-extrabold text-xs shrink-0">✓</span>';
                      } else if (isPicked) {
                        optStyle = isDark
                          ? 'background:rgba(239,68,68,0.16); border:1px solid rgba(239,68,68,0.65); color:#fecaca;'
                          : 'background:#fef2f2; border:1px solid #ef4444; color:#991b1b;';
                        markHtml = '<span class="ml-auto text-rose-500 font-extrabold text-xs shrink-0">✕</span>';
                      } else {
                        optStyle += ' opacity:0.55;';
                      }
                    } else if (isPicked) {
                      optStyle = isDark
                        ? 'background:rgba(59,130,246,0.18); border:1px solid #3b82f6; color:#bfdbfe;'
                        : 'background:#eff6ff; border:1px solid #2563eb; color:#1e3a8a;';
                    }
                    return `
                      <button type="button" onclick="epSelectAnswer(${idx})" ${isElim || showExp ? 'disabled' : ''}
                        style="${optStyle}"
                        class="ep-flat-opt w-full px-3.5 py-2.5 rounded-xl text-left text-xs sm:text-[13px] font-medium flex items-center gap-2.5 transition ${isElim ? 'opacity-30 line-through cursor-not-allowed' : showExp ? 'cursor-default' : 'cursor-pointer'}">
                        <span class="font-bold opacity-60 shrink-0">${LETTERS[idx]}.</span>
                        <span class="flex-1 leading-snug">${esc(opt)}</span>
                        ${markHtml}
                      </button>`;
                  })
                  .join('')}
              </div>

              ${
                showExp
                  ? `<div class="p-3 rounded-xl text-xs leading-relaxed ${
                      chosen === q.correctIndex
                        ? isDark ? 'bg-emerald-500/12 border border-emerald-500/30 text-emerald-200' : 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                        : isDark ? 'bg-rose-500/12 border border-rose-500/30 text-rose-200' : 'bg-rose-50 border border-rose-200 text-rose-900'
                    }">
                      <div class="font-extrabold mb-1">${chosen === q.correctIndex ? '✓ Chính xác!' : `✕ Chưa đúng — Đáp án đúng là ${LETTERS[q.correctIndex]}`} · Nguồn: Trang ${q.page || 1}</div>
                      <div>${esc(q.explanation || '')}</div>
                    </div>`
                  : ''
              }

              ${
                q.hint || q.quote
                  ? `<div>
                      <button type="button" onclick="epToggleHint()"
                        style="background:${isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0'}; color:${isDark ? '#e2e8f0' : '#334155'}; border:none;"
                        class="ep-flat-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11.5px] font-bold transition">
                        <span>Gợi ý</span>
                        <i data-lucide="chevron-down" class="w-3.5 h-3.5 transition-transform ${st.hintOpen ? 'rotate-180' : ''}"></i>
                      </button>
                      ${
                        st.hintOpen
                          ? `<div class="mt-2 p-2.5 rounded-xl text-[11.5px] leading-relaxed ${
                              isDark ? 'bg-amber-500/10 border border-amber-500/25 text-amber-200' : 'bg-amber-50 border border-amber-200 text-amber-900'
                            }">
                              💡 ${esc(q.hint || `Gợi ý từ trang ${q.page || 1}: "${q.quote}"`)}
                            </div>`
                          : ''
                      }
                    </div>`
                  : ''
              }
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button type="button" onclick="epStepQuestion(-1)" ${st.currentIndex === 0 ? 'disabled' : ''}
                style="background:${isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0'}; color:${isDark ? '#e2e8f0' : '#334155'}; border:none;"
                class="ep-flat-btn px-4 py-2 rounded-full disabled:opacity-35 disabled:cursor-not-allowed text-xs font-bold transition">Trước</button>
              <span class="text-xs font-semibold opacity-65 tabular-nums">Đã trả lời: ${answeredCount}/${st.questions.length}</span>
              <div class="flex items-center gap-2">
                ${
                  st.currentIndex < st.questions.length - 1
                    ? `<button type="button" onclick="epStepQuestion(1)"
                        style="background:${isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0'}; color:${isDark ? '#e2e8f0' : '#334155'}; border:none;"
                        class="ep-flat-btn px-4 py-2 rounded-full text-xs font-bold transition">Tiếp theo</button>`
                    : ''
                }
                <button type="button" onclick="epSubmitExam()"
                  style="background:#2563eb; color:#ffffff; border:none;"
                  class="ep-flat-btn px-5 py-2 rounded-full hover:bg-blue-700 text-xs font-extrabold transition">Nộp bài</button>
              </div>
            </div>
          </div>`;
      } else if (st.view === 'result') {
        let correct = 0, wrong = 0, skip = 0;
        const chapterMap = {};
        st.questions.forEach((q, i) => {
          const ch = q.chapter || 'Nội dung chung';
          if (!chapterMap[ch]) chapterMap[ch] = { total: 0, correct: 0 };
          chapterMap[ch].total++;
          const a = st.answers[i];
          if (a === undefined) skip++;
          else if (a === q.correctIndex) {
            correct++;
            chapterMap[ch].correct++;
          } else wrong++;
        });
        const pct = st.questions.length ? Math.round((correct / st.questions.length) * 100) : 0;
        const wrongOrFlag = st.questions.filter((q, i) => st.answers[i] !== q.correctIndex || st.flagged.has(i));
        const reviewList = st.questions
          .map((q, i) => ({ q, i, ans: st.answers[i], right: st.answers[i] === q.correctIndex, flag: st.flagged.has(i) }))
          .filter((x) =>
            st.reviewFilter === 'wrong' ? !x.right : st.reviewFilter === 'flagged' ? x.flag : st.reviewFilter === 'correct' ? x.right : true
          );

        const isDark = document.documentElement.classList.contains('dark');
        const surfaceStyle = isDark
          ? 'background:#131417; border:1px solid rgba(255,255,255,0.1); color:#f1f5f9;'
          : 'background:#f8fafc; border:1px solid rgba(148,163,184,0.28); color:#0f172a;';
        const badgeLbl = pct === 100 ? '✨ Tuyệt vời!' : pct >= 70 ? '✨ Rất tốt!' : '✨ Tiếp tục cố gắng!';

        bodyHtml = `
          <div class="rounded-2xl p-4 sm:p-5 space-y-4" style="${surfaceStyle}">
            <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div class="space-y-1.5 flex-1 min-w-0">
                <div class="text-xs font-extrabold text-blue-500">${badgeLbl} · ${esc(st.book?.title || '')}</div>
                <div class="flex items-baseline gap-2 flex-wrap">
                  <span class="text-2xl font-extrabold tabular-nums ${pct >= 70 ? 'text-emerald-500' : 'text-amber-500'}">${pct}%</span>
                  <span class="text-xs font-semibold opacity-75 tabular-nums">Đúng ${correct}/${st.questions.length} câu hỏi</span>
                </div>
                <div class="w-full h-2 rounded-full overflow-hidden" style="background:${isDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0'};">
                  <div class="h-full rounded-full transition-all" style="width:${pct}%; background:${pct >= 70 ? '#10b981' : '#f59e0b'};"></div>
                </div>
                <div class="text-[11px] opacity-70">Đúng: <strong>${correct}</strong> · Sai: <strong class="text-rose-500">${wrong}</strong> · Bỏ trống: <strong>${skip}</strong> · Đánh dấu: <strong>${st.flagged.size}</strong></div>
              </div>
              <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                ${
                  wrongOrFlag.length > 0
                    ? `<button type="button" onclick="epRetryWrong()"
                        style="background:rgba(225,29,72,0.16); border:1px solid rgba(225,29,72,0.45); color:${isDark ? '#fda4af' : '#be123c'};"
                        class="ep-flat-btn px-3.5 py-2 rounded-full text-xs font-extrabold whitespace-nowrap shrink-0 transition">Ôn lại ${wrongOrFlag.length} câu sai</button>`
                    : ''
                }
                <button type="button" onclick="epExportPrint()"
                  style="background:${isDark ? 'rgba(255,255,255,0.07)' : '#ffffff'}; border:1px solid ${isDark ? 'rgba(255,255,255,0.14)' : '#cbd5e1'}; color:${isDark ? '#e2e8f0' : '#334155'};"
                  class="ep-flat-btn px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition">In / Xuất đề</button>
                <button type="button" onclick="epSetView('upload')"
                  style="background:#2563eb; border:none; color:#ffffff;"
                  class="ep-flat-btn px-4 py-2 rounded-full hover:bg-blue-700 text-xs font-extrabold whitespace-nowrap shrink-0 transition">Tạo đề mới</button>
              </div>
            </div>

            <div class="space-y-2 pt-2 border-t" style="border-color:${isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0'};">
              <div class="text-xs font-extrabold">Độ nắm vững theo chương</div>
              ${Object.entries(chapterMap)
                .map(([ch, c]) => {
                  const cp = Math.round((c.correct / c.total) * 100);
                  return `<div class="space-y-1 text-xs">
                    <div class="flex justify-between gap-2"><span class="font-semibold opacity-85 truncate">${esc(ch)}</span><span class="font-bold tabular-nums shrink-0">${c.correct}/${c.total} (${cp}%)</span></div>
                    <div class="w-full h-1.5 rounded-full overflow-hidden" style="background:${isDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0'};"><div class="h-full rounded-full" style="width:${cp}%; background:${cp >= 70 ? '#10b981' : '#f59e0b'};"></div></div>
                  </div>`;
                })
                .join('')}
            </div>

            <div class="space-y-2.5 pt-2 border-t" style="border-color:${isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0'};">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <span class="text-xs font-extrabold">Chi tiết đáp án &amp; giải thích</span>
                <div class="flex flex-wrap gap-1">
                  ${[
                    ['all', 'Tất cả'],
                    ['wrong', 'Câu sai'],
                    ['flagged', 'Đánh dấu'],
                    ['correct', 'Đúng'],
                  ]
                    .map(([id, lbl]) => {
                      const act = st.reviewFilter === id;
                      const pillSt = act
                        ? 'background:#2563eb; color:#ffffff; border:1px solid #2563eb;'
                        : `background:${isDark ? 'rgba(255,255,255,0.06)' : '#ffffff'}; color:${isDark ? '#cbd5e1' : '#475569'}; border:1px solid ${isDark ? 'rgba(255,255,255,0.14)' : '#cbd5e1'};`;
                      return `<button type="button" onclick="epSetReviewFilter('${id}')" style="${pillSt}" class="ep-flat-btn px-2.5 py-1 rounded-full text-[11px] font-bold transition">${lbl}</button>`;
                    })
                    .join('')}
                </div>
              </div>
              <div class="space-y-2">
                ${reviewList
                  .map(
                    ({ q, i, ans, right }) => `
                  <div class="p-3 rounded-xl text-xs space-y-1" style="background:${
                    right
                      ? isDark ? 'rgba(16,185,129,0.08)' : '#ecfdf5'
                      : isDark ? 'rgba(239,68,68,0.08)' : '#fef2f2'
                  }; border:1px solid ${
                    right
                      ? isDark ? 'rgba(16,185,129,0.32)' : '#a7f3d0'
                      : isDark ? 'rgba(239,68,68,0.3)' : '#fecaca'
                  };">
                    <div class="font-bold">Câu ${i + 1}: ${esc(q.question)}</div>
                    <div class="text-[11px] opacity-90">Bạn chọn: <strong>${ans !== undefined ? `${LETTERS[ans]}. ${esc(q.options[ans])}` : 'Bỏ trống'}</strong> · Đáp án đúng: <strong style="color:${isDark ? '#6ee7b7' : '#047857'};">${LETTERS[q.correctIndex]}. ${esc(q.options[q.correctIndex])}</strong></div>
                    ${q.explanation ? `<div class="text-[11px] opacity-75 leading-relaxed">${esc(q.explanation)}</div>` : ''}
                  </div>`
                  )
                  .join('')}
              </div>
            </div>
          </div>`;
      } else {
        // Upload & Configure View
        bodyHtml = `
          <div class="space-y-3.5">
            ${
              st.errorMsg
                ? `<div class="p-3 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-500 text-xs font-semibold leading-relaxed">
                    ⚠️ ${esc(st.errorMsg)}
                  </div>`
                : ''
            }
            ${
              st.loadingMsg
                ? `<div class="ai-fc-loading-shell">
                    <div class="ai-fc-loading-inner">
                      <div class="text-sm sm:text-base font-bold tracking-wide">${esc(st.loadingMsg)}</div>
                      <div class="flex items-center gap-1.5 text-indigo-400 mt-1" aria-hidden="true">
                        <span class="ai-fc-dot"></span>
                        <span class="ai-fc-dot"></span>
                        <span class="ai-fc-dot"></span>
                      </div>
                    </div>
                  </div>`
                : ''
            }
            ${
              !st.book
                ? `<div class="p-5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 text-center space-y-3" onpaste="epHandlePasteImages(event)">
                    <input type="file" id="epFileInput" accept=".pdf,.txt,.md" class="hidden" onchange="epHandleFile(this.files[0]); this.value='';" />
                    <input type="file" id="epImagesInput" accept="image/*" multiple class="hidden" onchange="epHandleImages(this.files); this.value='';" />
                    <div class="text-xs sm:text-sm font-bold text-slate-800">Tải PDF / TXT, gửi nhiều ảnh chụp bài học hoặc dán văn bản để AI tạo đề trắc nghiệm A/B/C/D</div>
                    <p class="text-[11px] text-slate-500">Hỗ trợ đọc trực tiếp nhiều ảnh tài liệu (chụp trang sách, slide, đề cương), chế độ Ôn luyện &amp; Thi thử, gợi ý 50/50 và ôn lại câu sai.</p>
                    <div class="flex flex-wrap items-center justify-center gap-2">
                      <button type="button" onclick="document.getElementById('epFileInput').click()"
                        class="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition">📄 Chọn file PDF / TXT</button>
                      <button type="button" onclick="document.getElementById('epImagesInput').click()"
                        class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition">🖼️ Gửi nhiều ảnh (AI đọc ảnh)</button>
                      <button type="button" onclick="epLoadDemoBook()"
                        class="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition">✨ Thử sách mẫu</button>
                      <button type="button" onclick="epTogglePaste()"
                        class="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition">📋 Dán văn bản</button>
                    </div>
                    ${
                      st.pasteOpen
                        ? `<div class="mt-3 text-left space-y-2 p-3 rounded-xl bg-white border border-slate-200">
                            <input type="text" value="${esc(st.pasteTitle)}" oninput="epSetPasteTitle(this.value)" placeholder="Tên tài liệu / môn học..."
                              class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs" />
                            <textarea rows="5" oninput="epSetPasteText(this.value)" placeholder="Dán nội dung bài giảng, ghi chú hoặc chương sách vào đây..."
                              class="w-full p-2.5 rounded-lg border border-slate-200 text-xs">${esc(st.pasteText)}</textarea>
                            <div class="flex justify-end gap-2">
                              <button type="button" onclick="epTogglePaste()" class="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-500">Hủy</button>
                              <button type="button" onclick="epConfirmPaste()" class="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold">Phân tích tài liệu</button>
                            </div>
                          </div>`
                        : ''
                    }
                  </div>`
                : `<div class="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-3">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <div class="text-xs sm:text-sm font-extrabold text-slate-900">${st.book.isImageBook ? '🖼️' : '📘'} ${esc(st.book.title)}</div>
                        <div class="text-[11px] text-slate-500">${st.book.pages.length} ${st.book.isImageBook ? 'ảnh tài liệu' : `trang · ${st.book.chapters.length} chương`}</div>
                      </div>
                      <div class="flex items-center gap-1.5">
                        ${
                          st.book.isImageBook
                            ? `<input type="file" id="epAddMoreImagesInput" accept="image/*" multiple class="hidden" onchange="epHandleImages(this.files); this.value='';" />
                               <button type="button" onclick="document.getElementById('epAddMoreImagesInput').click()" class="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-bold text-emerald-700">+ Thêm ảnh</button>`
                            : ''
                        }
                        <button type="button" onclick="epResetBook()" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-600">Đổi tài liệu</button>
                      </div>
                    </div>
                    ${
                      st.book.isImageBook
                        ? `<div class="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1">
                            ${st.book.pages.map((p, idx) => `
                              <div style="width:64px; height:64px; border-radius:12px; flex:0 0 auto;" class="relative overflow-hidden border border-slate-200 bg-white">
                                <img src="${p.imageDataUrl}" alt="Ảnh ${idx + 1}" class="w-full h-full object-cover" />
                                <button type="button" onclick="epRemoveImage(${idx})" title="Gỡ ảnh ${idx + 1}"
                                  style="position:absolute; top:2px; right:2px;"
                                  class="w-4 h-4 rounded-full bg-slate-900/80 hover:bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">×</button>
                              </div>`).join('')}
                          </div>`
                        : ''
                    }

                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                      <label class="space-y-1"><span class="text-[11px] font-bold text-slate-600">Chế độ</span>
                        <select onchange="epUpdateCfg('mode', this.value)" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold">
                          <option value="practice" ${st.mode === 'practice' ? 'selected' : ''}>Ôn luyện (giải thích ngay)</option>
                          <option value="exam" ${st.mode === 'exam' ? 'selected' : ''}>Thi thử (tính giờ)</option>
                        </select></label>
                      <label class="space-y-1"><span class="text-[11px] font-bold text-slate-600">Số câu hỏi (tối đa 20)</span>
                        <select onchange="epUpdateCfg('count', Math.min(20, Number(this.value) || 10))" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold">
                          <option value="5" ${st.count === 5 ? 'selected' : ''}>5 câu (Rất nhanh)</option>
                          <option value="10" ${st.count === 10 ? 'selected' : ''}>10 câu (Chuẩn)</option>
                          <option value="15" ${st.count === 15 ? 'selected' : ''}>15 câu (Mở rộng)</option>
                          <option value="20" ${st.count === 20 ? 'selected' : ''}>20 câu (Tối đa)</option>
                        </select></label>
                      <label class="space-y-1"><span class="text-[11px] font-bold text-slate-600">Bộ tạo câu hỏi</span>
                        <select onchange="epUpdateCfg('engine', this.value)" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold">
                          <option value="free-ai" ${st.engine === 'free-ai' ? 'selected' : ''}>AI Miễn Phí (Cloudflare AI)</option>
                          <option value="local" ${st.engine === 'local' ? 'selected' : ''}>Cục bộ Offline (Tức thì)</option>
                        </select></label>
                      <label class="space-y-1 min-w-0"><span class="text-[11px] font-bold text-slate-600">Phạm vi trang</span>
                        <div class="flex items-center gap-1.5 min-w-0">
                          <input type="number" min="1" value="${st.pageStart}" onchange="epUpdateCfg('pageStart', Number(this.value))" class="min-w-0 flex-1 px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-bold" />
                          <input type="number" min="1" value="${st.pageEnd}" onchange="epUpdateCfg('pageEnd', Number(this.value))" class="min-w-0 flex-1 px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-bold" />
                        </div></label>
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer">
                        <input type="checkbox" ${st.shuffle ? 'checked' : ''} onchange="epUpdateCfg('shuffle', this.checked)" class="rounded text-blue-600" />
                        <span>Xáo trộn câu hỏi &amp; đáp án</span>
                      </label>
                      <button type="button" onclick="epStartExam()" ${st.loadingMsg ? 'disabled' : ''}
                        class="theme-accent-gradient px-4 py-2 rounded-xl text-xs font-extrabold shadow-xs hover:brightness-110 transition">
                        ✦ Tạo Đề Thi &amp; Bắt Đầu
                      </button>
                    </div>
                  </div>`
            }
          </div>`;
      }
    }

    host.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <i data-lucide="file-check-2" class="w-5 h-5 text-indigo-600"></i>
              <span>Ôn thi Trắc nghiệm từ PDF &amp; Tài liệu</span>
            </h3>
            <span class="kano-help-tip">
              <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả ôn thi trắc nghiệm" aria-expanded="false">?</button>
              <span class="kano-help-tip-popover" role="tooltip">Tải giáo trình PDF/TXT hoặc dán nội dung để tạo đề trắc nghiệm A/B/C/D (AI Miễn phí hoặc Offline), làm bài có hẹn giờ, gợi ý 50/50, phân tích theo chương và ôn lại câu sai.</span>
            </span>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            ${!st.collapsed && (st.view === 'exam' || st.view === 'result') ? `<button type="button" onclick="epToggleFullscreen()" title="Mở rộng toàn bảng" class="ep-flat-btn px-2.5 py-1 rounded-lg border border-slate-200/80 bg-slate-500/10 hover:bg-slate-500/20 text-[11px] font-bold inline-flex items-center gap-1"><i data-lucide="maximize-2" class="w-3.5 h-3.5"></i><span>Toàn bảng</span></button>` : ''}
            ${!st.collapsed ? `<button type="button" onclick="epSetView('history')" class="ep-flat-btn px-2.5 py-1 rounded-lg border border-slate-200/80 bg-slate-500/10 hover:bg-slate-500/20 text-[11px] font-bold">Lịch sử</button>` : ''}
            <button type="button" onclick="epToggleCollapsed()"
              class="ep-flat-btn px-2.5 py-1 rounded-lg border border-slate-200/80 bg-slate-500/10 hover:bg-slate-500/20 text-[11px] font-bold">
              ${st.collapsed ? 'Mở ▾' : 'Thu gọn ▴'}
            </button>
          </div>
        </div>
        ${st.fullscreen ? '' : bodyHtml}
      </div>
    `;
    syncExamPracticeFullscreen(bodyHtml);
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function syncExamPracticeFullscreen(innerBodyHtml) {
    let modal = document.getElementById('examPracticeFullscreenModal');
    if (!st.fullscreen || st.collapsed || (st.view !== 'exam' && st.view !== 'result')) {
      if (modal) modal.remove();
      if (!document.getElementById('studyQuizFullscreenModal')) {
        document.documentElement.style.overflow = '';
        document.body.style.overflow = '';
      }
      return;
    }
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    const isDark = document.documentElement.classList.contains('dark');
    let leftPx = 0;
    if (window.innerWidth >= 1024) {
      const sb = document.getElementById('appSidebar');
      const r = sb ? sb.getBoundingClientRect() : null;
      if (r && r.right > 0) leftPx = Math.round(r.right);
    }
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'examPracticeFullscreenModal';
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
    modal.innerHTML = `
      <div class="flex items-center justify-between gap-3 px-4 sm:px-6 h-14 shrink-0 border-b"
        style="border-color:${isDark ? 'rgba(255,255,255,0.06)' : 'rgba(148,163,184,0.22)'};">
        <div class="flex items-center gap-2.5 min-w-0">
          <i data-lucide="file-check-2" class="w-4 h-4 opacity-80 shrink-0"></i>
          <span class="text-sm font-bold truncate">${esc(st.book?.title || 'Ôn thi Trắc nghiệm')}</span>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" onclick="epToggleFullscreen()" title="Đóng toàn bảng (Esc)" aria-label="Đóng"
            class="w-9 h-9 rounded-lg inline-flex items-center justify-center opacity-80 hover:opacity-100 hover:bg-slate-500/15 transition">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
      </div>
      <div class="flex-1 overflow-y-auto study-scroll px-3 sm:px-6 py-6 flex items-start justify-center">
        <div class="w-full max-w-3xl mx-auto">${innerBodyHtml}</div>
      </div>
      <button type="button" onclick="epAskKanoAi()"
        style="position:fixed; right:1.25rem; bottom:1.25rem; z-index:9992; background:${isDark ? '#282a2f' : '#ffffff'}; border:1px solid ${isDark ? 'rgba(255,255,255,0.12)' : '#cbd5e1'}; color:${isDark ? '#e2e8f0' : '#1e293b'};"
        class="px-4 py-2.5 rounded-2xl text-xs font-bold hover:brightness-110 inline-flex items-center gap-1.5 transition">
        <i data-lucide="sparkles" class="w-3.5 h-3.5 text-blue-500"></i>
        <span>Hỏi Kano AI</span>
      </button>
    `;
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && st.fullscreen) {
      st.fullscreen = false;
      renderExamPracticeSection();
    }
  });

  window.renderExamPracticeSection = renderExamPracticeSection;
  window.epToggleCollapsed = (forceCollapsed) => {
    st.collapsed = typeof forceCollapsed === 'boolean' ? forceCollapsed : !st.collapsed;
    if (typeof window.setSidebarOpenState === 'function') window.setSidebarOpenState('studyExamPracticeOpen', !st.collapsed);
    renderExamPracticeSection();
  };
  window.epToggleFullscreen = () => {
    st.fullscreen = !st.fullscreen;
    renderExamPracticeSection();
  };
  window.epToggleHint = () => {
    st.hintOpen = !st.hintOpen;
    renderExamPracticeSection();
  };
  window.epAskKanoAi = () => {
    const q = st.questions?.[st.currentIndex];
    const promptText = q && st.view === 'exam'
      ? `Giải thích chi tiết câu trắc nghiệm này giúp mình:\n${q.question}\n${(q.options || []).map((o, i) => `${LETTERS[i]}. ${o}`).join('\n')}`
      : `Tóm tắt kiến thức trọng tâm tài liệu "${st.book?.title || 'Ôn thi'}" giúp mình.`;
    if (typeof window.openKanoAiChatbot === 'function') window.openKanoAiChatbot();
    setTimeout(() => {
      const p = document.getElementById('kanoAiChatPanel');
      if (p) p.style.zIndex = '9996';
      const inp = document.getElementById('kanoAiChatInput');
      if (inp) {
        inp.value = promptText;
        if (typeof window.autoResizeKanoAiChatInput === 'function') window.autoResizeKanoAiChatInput(inp);
        inp.focus();
      }
    }, 80);
  };
  window.epSetView = (v) => {
    clearInterval(st.timerInterval);
    st.fullscreen = false;
    st.hintOpen = false;
    st.view = v;
    if (v === 'upload' && st.book && Array.isArray(st.book.pages) && st.book.pages.length === 0) {
      st.book = null;
    }
    renderExamPracticeSection();
  };
  window.epHandleFile = (f) => handleExamFileUpload(f);
  window.epHandleImages = (files) => handleExamImagesUpload(files);
  window.epRemoveImage = (idx) => removeExamBookImage(idx);
  window.epHandlePasteImages = (e) => {
    const items = e?.clipboardData?.items;
    if (!items) return;
    const imgs = [];
    for (const it of items) {
      if (it && it.kind === 'file' && it.type && it.type.startsWith('image/')) {
        const f = it.getAsFile();
        if (f) imgs.push(f);
      }
    }
    if (imgs.length) {
      e.preventDefault();
      handleExamImagesUpload(imgs);
    }
  };
  window.epLoadDemoBook = () => {
    st.book = buildBookFromPages('Giáo Trình Nhập Môn AI (Bản Mẫu)', SAMPLE_PAGES);
    st.pageStart = 1;
    st.pageEnd = st.book.pages.length;
    renderExamPracticeSection();
  };
  window.epTogglePaste = () => { st.pasteOpen = !st.pasteOpen; renderExamPracticeSection(); };
  window.epSetPasteTitle = (v) => { st.pasteTitle = v; };
  window.epSetPasteText = (v) => { st.pasteText = v; };
  window.epConfirmPaste = () => {
    if (!st.pasteText.trim()) { toast('Hãy dán nội dung tài liệu trước!'); return; }
    const book = buildBookFromPages(st.pasteTitle.trim() || 'Tài liệu ôn thi', splitTextToPages(st.pasteText, 1500));
    if (!book.pages.length) { toast('Nội dung quá ngắn để phân tích.'); return; }
    st.book = book;
    st.pageStart = 1;
    st.pageEnd = book.pages.length;
    st.pasteOpen = false;
    renderExamPracticeSection();
  };
  window.epResetBook = () => { st.book = null; renderExamPracticeSection(); };
  window.epUpdateCfg = (k, v) => { st[k] = v; };
  window.epStartExam = () => startExamGeneration();
  window.epSelectAnswer = (idx) => {
    st.answers[st.currentIndex] = idx;
    saveExamSessionCache();
    renderExamPracticeSection();
  };
  window.epStepQuestion = (delta) => {
    st.currentIndex = Math.max(0, Math.min(st.questions.length - 1, st.currentIndex + delta));
    st.hintOpen = false;
    saveExamSessionCache();
    renderExamPracticeSection();
  };
  window.epJumpQuestion = (idx) => {
    st.currentIndex = Math.max(0, Math.min(st.questions.length - 1, idx));
    st.hintOpen = false;
    saveExamSessionCache();
    renderExamPracticeSection();
  };
  window.epToggleFlag = () => {
    if (st.flagged.has(st.currentIndex)) st.flagged.delete(st.currentIndex);
    else st.flagged.add(st.currentIndex);
    saveExamSessionCache();
    renderExamPracticeSection();
  };
  window.epUse5050 = () => {
    const q = st.questions[st.currentIndex];
    if (!q || st.eliminated[st.currentIndex]) return;
    const wrongs = [0, 1, 2, 3].filter((i) => i !== q.correctIndex);
    st.eliminated[st.currentIndex] = shuffleArr(wrongs).slice(0, 2);
    saveExamSessionCache();
    renderExamPracticeSection();
  };
  window.epSubmitExam = () => submitExamSession();
  window.epSetReviewFilter = (f) => { st.reviewFilter = f; saveExamSessionCache(); renderExamPracticeSection(); };
  window.epRetryWrong = () => {
    const focus = st.questions.filter((q, i) => st.answers[i] !== q.correctIndex || st.flagged.has(i));
    if (!focus.length) return;
    launchSession(focus, 'practice');
  };
  window.epExportPrint = () => exportPrintableExam();

  loadExamSessionCache();
})();
