// ============================================================================
// KANO SINH VIÊN — VIỆC LÀM SINH VIÊN (4 TẦNG NGUỒN THỰC TẾ + AI BÓC TÁCH)
// 100% dữ liệu thực tế:
//   - Link mở thẳng 4 tầng nguồn tuyển dụng thật (Facebook, Chợ Tốt, TopCV, Chuỗi F&B...)
//   - Dán link tin tuyển dụng thật (URL) hoặc copy nội dung tin thật từ Facebook / Zalo
//     -> Cloudflare Worker đọc trang thật + Workers AI bóc tách, soi lừa đảo & đối chiếu TKB
//   - Lưu & đồng bộ danh sách tin việc làm thật lên Firebase RTDB (`users/{uid}/student_jobs`)
// ============================================================================
(function () {
  const JOBS_STORAGE_KEY = 'kano_sv_student_jobs_v1';
  const JOBS_AREA_KEY = 'kano_sv_student_jobs_area_v1';
  const JOBS_AI_ENDPOINT = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/ai-advisor';

  const JOB_TIERS = [
    {
      tier: 1,
      badge: 'Tầng 1 · ~60–70% tin phổ thông',
      title: 'Hội nhóm Facebook & Nhóm Zalo theo khu vực trường',
      safetyLabel: 'Cần AI lọc kỹ',
      safetyTone: 'amber',
      icon: 'users',
      jobTypes: ['Phục vụ cà phê / nhà hàng', 'Cửa hàng tiện lợi', 'Gia sư', 'Chạy sự kiện (PG/PB)', 'Phát tờ rơi', 'Kho vận thời vụ'],
      strength: 'Chủ quán nhỏ, quản lý cửa hàng và trung tâm gia sư đăng tin nhiều nhất vì miễn phí, tiếp cận nhanh sinh viên ngay quanh cụm KTX và quận/phường tập trung trường đại học.',
      caution: 'Dữ liệu hoàn toàn phi cấu trúc (viết tự do), lặp lại nhiều lần và lẫn rất nhiều tin lừa đảo ("việc nhẹ lương cao", thu phí đồng phục, đa cấp). Copy nguyên bài đăng thật dán vào khung AI ở trên để lọc trước khi liên hệ.',
      links: [
        { name: 'Tìm nhóm FB Việc làm SV', buildUrl: (area) => `https://www.facebook.com/search/groups/?q=${encodeURIComponent(`việc làm sinh viên ${area || ''}`.trim())}` },
        { name: 'Tìm bài đăng Part-time FB', buildUrl: (area) => `https://www.facebook.com/search/posts/?q=${encodeURIComponent(`tuyển nhân viên part time sinh viên ${area || ''}`.trim())}` },
      ],
    },
    {
      tier: 2,
      badge: 'Tầng 2 · Theo vị trí địa lý',
      title: 'Sàn việc làm phổ thông gần nơi trọ',
      safetyLabel: 'Dữ liệu rõ ràng',
      safetyTone: 'blue',
      icon: 'map-pin',
      jobTypes: ['Bán hàng', 'Thu ngân', 'Pha chế', 'Giao hàng', 'Telesales', 'Tạp vụ'],
      strength: 'Dữ liệu đã được phân chia sẵn thành các trường rõ ràng (mức lương theo giờ/tháng, quận/huyện, ca làm việc, số điện thoại liên hệ). Rất mạnh ở mảng tìm việc gần nơi trọ.',
      caution: 'Bạn có thể copy trực tiếp link bài đăng từ các sàn này dán vào ô URL bên trên để AI tự đọc và đối chiếu ca làm với Thời khóa biểu.',
      links: [
        { name: 'Việc Làm Tốt (Chợ Tốt)', buildUrl: (area) => `https://www.vieclamtot.com/viec-lam?q=${encodeURIComponent(`sinh viên ${area || ''}`.trim())}` },
        { name: 'Vieclam24h', buildUrl: (area) => `https://vieclam24h.vn/tim-kiem-viec-lam-nhanh?q=${encodeURIComponent(`bán thời gian ${area || ''}`.trim())}` },
        { name: 'StudentJob', buildUrl: () => 'https://studentjob.vn/' },
        { name: 'Vieclam.net', buildUrl: () => 'https://vieclam.net/' },
      ],
    },
    {
      tier: 3,
      badge: 'Tầng 3 · Thực tập & Kỹ năng',
      title: 'Cổng thông tin thực tập & việc làm văn phòng / kỹ năng',
      safetyLabel: 'Ít tin rác · Cần CV',
      safetyTone: 'indigo',
      icon: 'briefcase',
      jobTypes: ['Thực tập sinh (Intern) có lương / dấu mộc', 'CTV Marketing / Content / Thiết kế', 'Gia sư trực tuyến', 'Dự án Freelance năm 3–4'],
      strength: 'Tin đăng có thông tin doanh nghiệp và mô tả công việc (JD) bài bản, ít tin rác nhưng đòi hỏi ứng viên có CV.',
      caution: 'Dán link JD hoặc nội dung JD thực tế vào khung AI để rút gọn yêu cầu kỹ năng, kiểm tra mức trợ cấp và độ khớp lịch học.',
      links: [
        { name: 'TopCV (Thực tập)', buildUrl: () => 'https://www.topcv.vn/tim-viec-lam-thuc-tap-sinh' },
        { name: 'YBOX.vn', buildUrl: () => 'https://ybox.vn/tuyen-dung' },
        { name: 'Glints', buildUrl: () => 'https://glints.com/vn/opportunities/jobs/explore?jobTypes=INTERNSHIP' },
        { name: 'vLance (Freelance)', buildUrl: () => 'https://www.vlance.vn/viec-lam-freelance' },
      ],
    },
    {
      tier: 4,
      badge: 'Tầng 4 · Chính thống & Chuỗi lớn',
      title: 'Kênh chính thống của Trường & Fanpage chuỗi bán lẻ / F&B',
      safetyLabel: 'An toàn gần tuyệt đối',
      safetyTone: 'emerald',
      icon: 'shield-check',
      jobTypes: ['Circle K · GS25 · Ministop', 'Highlands Coffee · Jollibee · Lotteria', 'Trung tâm Hỗ trợ Sinh viên', 'Đoàn – Hội các trường đại học'],
      strength: 'Độ an toàn gần như tuyệt đối vì nhà tuyển dụng đã được xác thực, thường tuyển số lượng lớn theo đợt khai trương cửa hàng mới hoặc mùa cao điểm.',
      caution: 'Luôn nộp hồ sơ qua trang tuyển dụng chính thức hoặc văn phòng Trung tâm Hỗ trợ Sinh viên của trường.',
      links: [
        { name: 'Circle K', buildUrl: () => 'https://www.circlek.com.vn/vi/co-hoi-nghe-nghiep/' },
        { name: 'GS25', buildUrl: () => 'https://gs25.com.vn/tuyen-dung' },
        { name: 'Ministop', buildUrl: () => 'https://www.ministop.vn/tuyen-dung' },
        { name: 'Highlands Coffee', buildUrl: () => 'https://www.highlandscoffee.com.vn/vn/nghe-nghiep.html' },
        { name: 'Jollibee', buildUrl: () => 'https://jollibee.com.vn/tuyen-dung' },
        { name: 'Lotteria', buildUrl: () => 'https://www.lotteria.vn/tuyen-dung' },
        { name: 'Trung tâm HT SV', buildUrl: (area) => `https://www.google.com/search?q=${encodeURIComponent(`Trung tâm hỗ trợ sinh viên việc làm ${area || ''}`.trim())}` },
      ],
    },
  ];

  const JOB_STATUS_OPTIONS = [
    { id: 'watching', label: 'Đang xem' },
    { id: 'applied', label: 'Đã ứng tuyển' },
    { id: 'interview', label: 'Phỏng vấn' },
    { id: 'accepted', label: 'Trúng tuyển' },
    { id: 'skipped', label: 'Bỏ qua' },
  ];

  let savedJobs = [];
  let activeTierFilter = 0; // 0 = all, 1..4
  let studentArea = '';
  let jobUrlInput = '';
  let rawJobInput = '';
  let sourceTierHint = '';
  let aiParsingLoading = false;
  let aiParsingError = '';
  let aiParsedPreview = null; // { data, model, sourceUrl, saved, pushedKanban, quota }
  let latestJobsAiQuota = null;
  let cloudSyncedUid = '';

  function esc(str) {
    return typeof escapeHtml === 'function'
      ? escapeHtml(str)
      : String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
  }

  function getSignedInUserForJobs() {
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

  function getFirebaseDbForJobs() {
    if (typeof window.getKanoFirebaseDb === 'function') return window.getKanoFirebaseDb();
    try {
      if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
        const app = firebase.apps.find((a) => a.name === 'kano-cloud') || firebase.apps[0];
        if (app && typeof app.database === 'function') return app.database();
      }
    } catch (_) {}
    return null;
  }

  function loadStudentJobsState() {
    try {
      const raw = localStorage.getItem(JOBS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      savedJobs = Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      savedJobs = [];
    }
    try {
      studentArea = String(localStorage.getItem(JOBS_AREA_KEY) || '').trim();
    } catch (_) {
      studentArea = '';
    }
  }

  function saveStudentJobsState() {
    const trimmed = savedJobs.slice(0, 60);
    savedJobs = trimmed;
    try {
      localStorage.setItem(JOBS_STORAGE_KEY, JSON.stringify(trimmed));
    } catch (_) {}
    const user = getSignedInUserForJobs();
    const db = getFirebaseDbForJobs();
    if (user?.uid && db) {
      try {
        db.ref(`users/${user.uid}/student_jobs`).set(trimmed).catch(() => {});
      } catch (_) {}
    }
  }

  function syncSavedJobsFromCloudOnce() {
    const user = getSignedInUserForJobs();
    const db = getFirebaseDbForJobs();
    if (!user?.uid) {
      cloudSyncedUid = '';
      return;
    }
    if (!db || cloudSyncedUid === user.uid) return;
    cloudSyncedUid = user.uid;
    db.ref(`users/${user.uid}/student_jobs`)
      .once('value')
      .then((snap) => {
        const val = snap && typeof snap.val === 'function' ? snap.val() : null;
        if (!Array.isArray(val) || !val.length) return;
        const map = new Map();
        [...val, ...savedJobs].forEach((item) => {
          if (item && item.id) map.set(item.id, item);
        });
        savedJobs = Array.from(map.values())
          .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
          .slice(0, 60);
        try { localStorage.setItem(JOBS_STORAGE_KEY, JSON.stringify(savedJobs)); } catch (_) {}
        if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'jobs') {
          renderStudentJobsView();
        }
      })
      .catch(() => {});
  }

  function parseTimeToMins(t) {
    const m = String(t || '').match(/(\d{1,2})\s*[:hH]\s*(\d{2})/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  }

  function buildStudentFreeSlotsSummary() {
    const slots = [];
    const now = new Date();
    const blocks = [
      { label: 'Sáng', start: '07:30', end: '11:30', sMin: 450, eMin: 690 },
      { label: 'Chiều', start: '13:30', end: '17:00', sMin: 810, eMin: 1020 },
      { label: 'Tối', start: '18:00', end: '22:00', sMin: 1080, eMin: 1320 },
    ];
    for (let offset = 0; offset < 7; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      const jsDay = d.getDay();
      const vnDayNum = jsDay === 0 ? 8 : jsDay + 1;
      const vnDayName = vnDayNum === 8 ? 'CN' : `T${vnDayNum}`;
      const diffMon = jsDay === 0 ? -6 : 1 - jsDay;
      const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffMon);
      const monIso = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(mon.getDate()).padStart(2, '0')}`;

      let dayClasses = [];
      if (typeof timetableWeeks !== 'undefined' && timetableWeeks && Array.isArray(timetableWeeks[monIso])) {
        dayClasses = timetableWeeks[monIso].filter((c) => Number(c?.day) === vnDayNum);
      } else if (typeof timetableState !== 'undefined' && Array.isArray(timetableState)) {
        dayClasses = timetableState.filter((c) => Number(c?.day) === vnDayNum);
      }
      const busy = dayClasses
        .map((c) => ({ s: parseTimeToMins(c.start), e: parseTimeToMins(c.end) }))
        .filter((x) => x.s !== null && x.e !== null && x.e > x.s);
      const freeLabels = blocks
        .filter((b) => !busy.some((iv) => iv.s < b.eMin && iv.e > b.sMin))
        .map((b) => `${b.label} (${b.start}–${b.end})`);
      if (freeLabels.length) slots.push(`${vnDayName}: ${freeLabels.join(', ')}`);
    }
    return slots;
  }

  function normalizeJobUrlInput(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(trimmed)) return `https://${trimmed}`;
    return trimmed;
  }

  async function analyzeStudentJobWithAi() {
    const cleanUrl = normalizeJobUrlInput(jobUrlInput);
    const cleanText = String(rawJobInput || '').trim();
    if (!cleanUrl && cleanText.length < 15) {
      aiParsingError = 'Hãy dán link tin tuyển dụng thật (URL) hoặc copy nội dung bài đăng thật (ít nhất 15 ký tự) để AI phân tích.';
      renderStudentJobsView();
      return;
    }
    if (cleanUrl) jobUrlInput = cleanUrl;

    const user = getSignedInUserForJobs();
    if (!user) {
      aiParsingError = 'Vui lòng đăng nhập Google (ở menu trái) để sử dụng AI đọc tin thực tế, kiểm định lừa đảo và đối chiếu Thời khóa biểu.';
      renderStudentJobsView();
      if (typeof showToast === 'function') {
        showToast('🔐 Hãy đăng nhập Google để chạy AI phân tích tin tuyển dụng thực tế!');
      }
      return;
    }

    aiParsingLoading = true;
    aiParsingError = '';
    renderStudentJobsView();

    try {
      const idToken = await user.getIdToken();
      const freeSlots = buildStudentFreeSlotsSummary();
      const resp = await fetch(JOBS_AI_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          uid: user.uid,
          mode: 'jobs',
          snapshot: {
            jobUrl: cleanUrl || '',
            rawText: cleanText.slice(0, 3500),
            sourceHint: sourceTierHint ? Number(sourceTierHint) : null,
            studentArea: studentArea || '',
            freeSlots,
          },
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json.ok || !json.result) {
        if (json?.code === 'QUOTA_EXCEEDED' && typeof window.openProUpgradeModal === 'function') {
          window.openProUpgradeModal({ reason: 'ai_quota' });
        }
        aiParsingError = json?.error || 'Không thể phân tích tin tuyển dụng lúc này. Vui lòng thử lại.';
      } else {
        if (json.quota) latestJobsAiQuota = json.quota;
        aiParsedPreview = {
          data: json.result,
          model: String(json.model || 'Cloudflare Workers AI'),
          sourceUrl: cleanUrl || '',
          saved: false,
          pushedKanban: false,
        };
        if (typeof showToast === 'function') {
          showToast('✨ AI đã bóc tách xong dữ liệu thực tế và kiểm định độ an toàn!');
        }
      }
    } catch (_) {
      aiParsingError = 'Lỗi kết nối tới máy chủ AI. Kiểm tra mạng và thử lại.';
    } finally {
      aiParsingLoading = false;
      renderStudentJobsView();
    }
  }

  function saveParsedJobToTracker() {
    if (!aiParsedPreview?.data) return;
    if (aiParsedPreview.saved) {
      if (typeof showToast === 'function') showToast('Tin này đã có trong danh sách theo dõi rồi.');
      return;
    }
    const d = aiParsedPreview.data;
    const titleStr = String(d.title || 'Việc làm sinh viên').slice(0, 120);
    const employerStr = String(d.employer || 'Chưa nêu rõ').slice(0, 80);
    const urlStr = String(aiParsedPreview.sourceUrl || '').slice(0, 400);
    const dup = savedJobs.find(
      (x) =>
        (urlStr && x.sourceUrl && x.sourceUrl === urlStr) ||
        (x.title.toLowerCase() === titleStr.toLowerCase() && x.employer.toLowerCase() === employerStr.toLowerCase())
    );
    if (dup) {
      aiParsedPreview.saved = true;
      renderStudentJobsView();
      if (typeof showToast === 'function') showToast('Tin tuyển dụng này đã có sẵn trong danh sách theo dõi.');
      return;
    }
    const entry = {
      id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: titleStr,
      employer: employerStr,
      tier: Math.max(1, Math.min(4, Number(d.tier) || 1)),
      jobType: String(d.jobType || 'Part-time').slice(0, 40),
      salaryText: String(d.salaryText || 'Thỏa thuận').slice(0, 80),
      location: String(d.location || 'Chưa nêu rõ').slice(0, 100),
      shifts: String(d.shifts || 'Chưa nêu rõ').slice(0, 120),
      contact: String(d.contact || '').slice(0, 80),
      sourceUrl: urlStr,
      safetyScore: Math.max(0, Math.min(100, Number(d.safetyScore) || 50)),
      safetyLevel: ['safe', 'caution', 'danger'].includes(d.safetyLevel) ? d.safetyLevel : 'caution',
      scheduleSummary: String(d.scheduleFit?.summary || '').slice(0, 200),
      status: 'watching',
      createdAt: Date.now(),
    };
    savedJobs.unshift(entry);
    aiParsedPreview.saved = true;
    saveStudentJobsState();
    renderStudentJobsView();
    if (typeof showToast === 'function') {
      showToast(`✅ Đã lưu "${entry.title}" vào danh sách theo dõi!`);
    }
  }

  function pushJobDataToKanban(d, sourceUrl = '') {
    if (typeof tasks === 'undefined' || !Array.isArray(tasks)) {
      if (typeof showToast === 'function') showToast('Không thể thêm vào bảng Kanban lúc này.');
      return false;
    }
    const taskTitle = `Ứng tuyển: ${String(d.title || 'Việc làm SV').slice(0, 55)}${d.employer && d.employer !== 'Chưa nêu rõ' ? ` (${d.employer})` : ''}`;
    const contentLines = [
      `Mức lương: ${d.salaryText || 'Chưa nêu rõ'}`,
      `Ca làm: ${d.shifts || 'Chưa nêu rõ'}`,
      `Khu vực: ${d.location || 'Chưa nêu rõ'}`,
      d.contact ? `Liên hệ: ${d.contact}` : '',
      sourceUrl ? `Link tin gốc: ${sourceUrl}` : '',
    ].filter(Boolean).join('\n');
    tasks.unshift({
      id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      title: taskTitle,
      content: contentLines,
      hours: 1,
      category: 'perf',
      deadline: '',
      completed: false,
    });
    if (typeof saveTasks === 'function') saveTasks();
    if (typeof renderDashboard === 'function') renderDashboard();
    if (typeof showToast === 'function') {
      showToast('⚡ Đã thêm thẻ ứng tuyển vào bảng Kanban (Nhóm Tích lũy)!', 'success');
    }
    return true;
  }

  function pushParsedJobToKanban() {
    if (!aiParsedPreview?.data) return;
    if (aiParsedPreview.pushedKanban) {
      if (typeof showToast === 'function') showToast('Thẻ ứng tuyển này đã được đẩy sang Kanban rồi.');
      return;
    }
    if (pushJobDataToKanban(aiParsedPreview.data, aiParsedPreview.sourceUrl || '')) {
      aiParsedPreview.pushedKanban = true;
      renderStudentJobsView();
    }
  }

  function renderSafetyPill(level, score) {
    if (level === 'danger') {
      return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-100 text-rose-800 border border-rose-200">🚨 Nguy cơ lừa đảo · ${score}/100</span>`;
    }
    if (level === 'safe') {
      return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">🛡️ An toàn · ${score}/100</span>`;
    }
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-100 text-amber-800 border border-amber-200">⚠️ Cần kiểm tra · ${score}/100</span>`;
  }

  function renderAiPreviewHtml() {
    if (aiParsingLoading) {
      return `
        <div class="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-indigo-800 text-xs sm:text-sm font-semibold flex items-center gap-2.5">
          <i data-lucide="sparkles" class="w-4 h-4 animate-spin shrink-0"></i>
          <span>AI đang tải &amp; bóc tách tin tuyển dụng thực tế, kiểm định dấu hiệu lừa đảo và đối chiếu lịch học (TKB)...</span>
        </div>`;
    }
    if (!aiParsedPreview?.data) return '';
    const d = aiParsedPreview.data;
    const reqs = Array.isArray(d.requirements) ? d.requirements.filter(Boolean).slice(0, 5) : [];
    const flags = Array.isArray(d.scamFlags) ? d.scamFlags.filter(Boolean).slice(0, 5) : [];
    const checks = Array.isArray(d.actionChecklist) ? d.actionChecklist.filter(Boolean).slice(0, 4) : [];
    const fit = d.scheduleFit || {};
    const fitBadge =
      fit.fitLevel === 'good'
        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
        : fit.fitLevel === 'conflict'
        ? 'bg-rose-50 border-rose-200 text-rose-800'
        : 'bg-blue-50 border-blue-200 text-blue-800';

    return `
      <div class="p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
          <div class="space-y-1 min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap">
              ${renderSafetyPill(d.safetyLevel, Math.round(Number(d.safetyScore) || 0))}
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">${esc(d.tierLabel || `Tầng ${d.tier || 1}`)}</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/80 text-slate-700">${esc(d.jobType || 'Part-time')}</span>
            </div>
            <h4 class="text-sm sm:text-base font-extrabold text-slate-900">${esc(d.title || 'Tin tuyển dụng')}</h4>
            <p class="text-xs text-slate-600 font-medium">Đơn vị: <strong class="text-slate-800">${esc(d.employer || 'Chưa nêu rõ')}</strong></p>
          </div>
          <div class="flex items-center gap-2 shrink-0 flex-wrap">
            <button type="button" onclick="saveParsedStudentJob()" ${aiParsedPreview.saved ? 'disabled' : ''}
              class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition ${
                aiParsedPreview.saved
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }">
              <i data-lucide="${aiParsedPreview.saved ? 'check' : 'bookmark-plus'}" class="w-3.5 h-3.5"></i>
              <span>${aiParsedPreview.saved ? 'Đã lưu theo dõi' : 'Lưu theo dõi'}</span>
            </button>
            <button type="button" onclick="pushParsedStudentJobToKanban()" ${aiParsedPreview.pushedKanban ? 'disabled' : ''}
              class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition ${
                aiParsedPreview.pushedKanban
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
              }">
              <i data-lucide="${aiParsedPreview.pushedKanban ? 'check' : 'kanban-square'}" class="w-3.5 h-3.5 ${aiParsedPreview.pushedKanban ? 'text-emerald-600' : 'text-blue-600'}"></i>
              <span>${aiParsedPreview.pushedKanban ? 'Đã đẩy Kanban' : 'Đẩy sang Kanban'}</span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <div class="p-2.5 rounded-xl bg-white border border-slate-200/80">
            <div class="text-[10px] font-bold uppercase text-slate-400">Mức lương</div>
            <div class="font-extrabold text-emerald-700 mt-0.5">${esc(d.salaryText || 'Chưa nêu rõ')}</div>
          </div>
          <div class="p-2.5 rounded-xl bg-white border border-slate-200/80">
            <div class="text-[10px] font-bold uppercase text-slate-400">Ca làm việc</div>
            <div class="font-bold text-slate-800 mt-0.5">${esc(d.shifts || 'Chưa nêu rõ')}</div>
          </div>
          <div class="p-2.5 rounded-xl bg-white border border-slate-200/80">
            <div class="text-[10px] font-bold uppercase text-slate-400">Khu vực</div>
            <div class="font-bold text-slate-800 mt-0.5">${esc(d.location || 'Chưa nêu rõ')}</div>
          </div>
          <div class="p-2.5 rounded-xl bg-white border border-slate-200/80">
            <div class="text-[10px] font-bold uppercase text-slate-400">Liên hệ</div>
            <div class="font-bold text-slate-800 mt-0.5 break-all">${esc(d.contact || 'Nhắn tin trực tiếp')}</div>
          </div>
        </div>

        ${
          fit.summary
            ? `<div class="p-3 rounded-xl border text-xs flex items-start gap-2 ${fitBadge}">
                <i data-lucide="calendar-clock" class="w-4 h-4 shrink-0 mt-0.5"></i>
                <div><strong>Đối chiếu Thời khóa biểu:</strong> ${esc(fit.summary)}</div>
              </div>`
            : ''
        }

        ${
          flags.length
            ? `<div class="space-y-1.5">
                <div class="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Điểm cần lưu ý / Cảnh báo an toàn</div>
                ${flags
                  .map(
                    (f) => `
                  <div class="p-2.5 rounded-xl border text-xs ${
                    f.severity === 'high'
                      ? 'bg-rose-50 border-rose-200 text-rose-900'
                      : f.severity === 'medium'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-white border-slate-200 text-slate-700'
                  }">
                    <strong>${esc(f.title)}:</strong> ${esc(f.detail)}
                  </div>`
                  )
                  .join('')}
              </div>`
            : ''
        }

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          ${
            reqs.length
              ? `<div class="p-3 rounded-xl bg-white border border-slate-200/80 space-y-1">
                  <div class="font-extrabold text-slate-800">Yêu cầu chính</div>
                  <ul class="list-disc pl-4 space-y-0.5 text-slate-600">${reqs.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
                </div>`
              : ''
          }
          ${
            checks.length
              ? `<div class="p-3 rounded-xl bg-white border border-slate-200/80 space-y-1">
                  <div class="font-extrabold text-slate-800">Checklist ứng tuyển an toàn</div>
                  <ul class="list-disc pl-4 space-y-0.5 text-slate-600">${checks.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
                </div>`
              : ''
          }
        </div>
      </div>`;
  }

  function renderStudentJobsView() {
    const container = document.getElementById('studentJobsModuleContainer');
    if (!container) return;
    syncSavedJobsFromCloudOnce();

    const visibleTiers = activeTierFilter ? JOB_TIERS.filter((t) => t.tier === activeTierFilter) : JOB_TIERS;
    const toneMap = {
      amber: { soft: 'bg-amber-50/70 border-amber-200', badge: 'bg-amber-100 text-amber-800', icon: 'text-amber-600' },
      blue: { soft: 'bg-blue-50/70 border-blue-200', badge: 'bg-blue-100 text-blue-800', icon: 'text-blue-600' },
      indigo: { soft: 'bg-indigo-50/70 border-indigo-200', badge: 'bg-indigo-100 text-indigo-800', icon: 'text-indigo-600' },
      emerald: { soft: 'bg-emerald-50/70 border-emerald-200', badge: 'bg-emerald-100 text-emerald-800', icon: 'text-emerald-600' },
    };

    const filterBtns = [
      { id: 0, label: 'Tất cả 4 tầng' },
      { id: 1, label: 'Tầng 1 · FB/Zalo' },
      { id: 2, label: 'Tầng 2 · Sàn gần trọ' },
      { id: 3, label: 'Tầng 3 · Thực tập/CV' },
      { id: 4, label: 'Tầng 4 · Trường/Chuỗi' },
    ]
      .map(
        (f) => `
        <button type="button" onclick="setStudentJobsTierFilter(${f.id})"
          class="px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
            activeTierFilter === f.id
              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
              : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
          }">${f.label}</button>`
      )
      .join('');

    const tiersHtml = visibleTiers
      .map((t) => {
        const pal = toneMap[t.safetyTone] || toneMap.blue;
        return `
          <div class="p-4 rounded-2xl border ${pal.soft} space-y-3 flex flex-col justify-between">
            <div class="space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="space-y-1 min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold ${pal.badge}">${esc(t.badge)}</span>
                    <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white/90 text-slate-700 border border-slate-200/80">${esc(t.safetyLabel)}</span>
                  </div>
                  <h4 class="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <i data-lucide="${t.icon}" class="w-4 h-4 ${pal.icon} shrink-0"></i>
                    <span>${esc(t.title)}</span>
                  </h4>
                </div>
              </div>

              <div class="flex flex-wrap gap-1.5">
                ${t.jobTypes
                  .map((jt) => `<span class="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-white/90 text-slate-700 border border-slate-200/70">${esc(jt)}</span>`)
                  .join('')}
              </div>

              <p class="text-xs text-slate-700 leading-relaxed"><strong>Đặc điểm:</strong> ${esc(t.strength)}</p>
              <p class="text-xs text-slate-600 leading-relaxed"><strong>Lưu ý:</strong> ${esc(t.caution)}</p>
            </div>

            <div class="pt-2 border-t border-slate-200/70 flex flex-wrap items-center gap-1.5">
              ${t.links
                .map(
                  (lk) => `
                  <a href="${esc(lk.buildUrl(studentArea))}" target="_blank" rel="noopener noreferrer"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 text-[11px] font-bold transition">
                    <span>${esc(lk.name)}</span>
                    <i data-lucide="external-link" class="w-3 h-3 text-slate-400"></i>
                  </a>`
                )
                .join('')}
              <button type="button" onclick="focusStudentJobAiParser(${t.tier})"
                class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition ml-auto">
                <i data-lucide="sparkles" class="w-3 h-3"></i>
                <span>Phân tích tin Tầng ${t.tier}</span>
              </button>
            </div>
          </div>`;
      })
      .join('');

    const savedJobsHtml =
      savedJobs.length === 0
        ? `<div class="p-6 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
             Chưa có tin việc làm nào được lưu. Dán link tin hoặc nội dung bài đăng thật từ Facebook / Zalo / Sàn việc làm vào khung AI bên trên rồi bấm <strong>Lưu theo dõi</strong>.
           </div>`
        : `<div class="grid grid-cols-1 md:grid-cols-2 gap-3">
             ${savedJobs
               .map((j) => {
                 const statusOpts = JOB_STATUS_OPTIONS.map(
                   (opt) => `<option value="${opt.id}" ${j.status === opt.id ? 'selected' : ''}>${opt.label}</option>`
                 ).join('');
                 return `
                   <div class="p-3.5 rounded-2xl bg-white border border-slate-200/80 space-y-2.5">
                     <div class="flex items-start justify-between gap-2">
                       <div class="min-w-0 space-y-1">
                         <div class="flex items-center gap-1.5 flex-wrap">
                           ${renderSafetyPill(j.safetyLevel, j.safetyScore)}
                           <span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600">Tầng ${j.tier}</span>
                         </div>
                         <div class="text-xs sm:text-sm font-extrabold text-slate-900 truncate">${esc(j.title)}</div>
                         <div class="text-[11px] text-slate-500 truncate">${esc(j.employer)} · ${esc(j.location)}</div>
                       </div>
                       <button type="button" onclick="deleteSavedStudentJob('${j.id}')" title="Xóa tin đã lưu"
                         class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0">
                         <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                       </button>
                     </div>
                     <div class="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
                       <span>💰 <strong class="text-emerald-700">${esc(j.salaryText)}</strong></span>
                       <span>🕒 ${esc(j.shifts)}</span>
                       ${j.contact ? `<span>📞 ${esc(j.contact)}</span>` : ''}
                     </div>
                     ${j.scheduleSummary ? `<p class="text-[11px] text-blue-700 bg-blue-50/70 px-2.5 py-1.5 rounded-lg">${esc(j.scheduleSummary)}</p>` : ''}
                     <div class="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                       <div class="flex items-center gap-2 flex-wrap">
                         <select onchange="updateSavedStudentJobStatus('${j.id}', this.value)"
                           class="text-[11px] font-bold px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
                           ${statusOpts}
                         </select>
                         <button type="button" onclick="pushSavedStudentJobToKanban('${j.id}')"
                           class="text-[11px] font-bold text-indigo-600 hover:underline inline-flex items-center gap-0.5">
                           <i data-lucide="kanban-square" class="w-3 h-3"></i><span>Kanban</span>
                         </button>
                         ${
                           j.sourceUrl
                             ? `<a href="${esc(j.sourceUrl)}" target="_blank" rel="noopener noreferrer"
                                 class="text-[11px] font-bold text-blue-600 hover:underline inline-flex items-center gap-0.5">
                                 <span>Mở tin gốc</span><i data-lucide="external-link" class="w-3 h-3"></i>
                               </a>`
                             : ''
                         }
                       </div>
                       <span class="text-[10px] text-slate-400">${new Date(j.createdAt || Date.now()).toLocaleDateString('vi-VN')}</span>
                     </div>
                   </div>`;
               })
               .join('')}
           </div>`;

    container.innerHTML = `
      <div class="space-y-5">
        <!-- AI Real Job URL + Unstructured Post Parser -->
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-4">
          <div>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 mb-1.5">
              <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
              AI xử lý dữ liệu tuyển dụng thực tế
            </span>
            <h2 class="text-base sm:text-xl font-bold text-slate-900">Việc làm Sinh viên · AI Bóc tách &amp; Soi lừa đảo</h2>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">
              Dán <strong>link tin tuyển dụng thật</strong> (Chợ Tốt, TopCV, YBOX, trang tuyển dụng chuỗi...) hoặc <strong>copy nguyên bài đăng Facebook/Zalo</strong> — AI tự đọc, tách lương/ca/địa chỉ, phát hiện dấu hiệu lừa đảo và đối chiếu với <strong>Thời khóa biểu</strong> của bạn.
            </p>
          </div>

          <div class="space-y-2.5">
            <input id="studentJobUrlInput" type="url" value="${esc(jobUrlInput)}"
              oninput="setStudentJobUrlInput(this.value)"
              placeholder="Link tin tuyển dụng thực tế (tuỳ chọn, VD: https://www.vieclamtot.com/... hoặc https://www.topcv.vn/...)"
              class="w-full min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-blue-500 focus:outline-none text-xs sm:text-sm text-slate-800" />

            <textarea id="studentJobRawInput" rows="4"
              oninput="setStudentJobRawInput(this.value)"
              placeholder="Hoặc dán nguyên văn bài đăng phi cấu trúc copy từ Hội nhóm Facebook, Nhóm Zalo, JD..."
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-blue-500 focus:outline-none text-xs sm:text-sm text-slate-800 leading-relaxed">${esc(rawJobInput)}</textarea>

            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div class="flex items-center gap-2 flex-wrap">
                <select id="studentJobTierHintSelect" onchange="setStudentJobSourceHint(this.value)"
                  class="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700">
                  <option value="" ${!sourceTierHint ? 'selected' : ''}>Tự động nhận diện Tầng nguồn</option>
                  <option value="1" ${sourceTierHint === '1' ? 'selected' : ''}>Tầng 1 · Hội nhóm Facebook / Zalo</option>
                  <option value="2" ${sourceTierHint === '2' ? 'selected' : ''}>Tầng 2 · Sàn việc làm phổ thông</option>
                  <option value="3" ${sourceTierHint === '3' ? 'selected' : ''}>Tầng 3 · Cổng thực tập / Kỹ năng</option>
                  <option value="4" ${sourceTierHint === '4' ? 'selected' : ''}>Tầng 4 · Trường / Chuỗi chính thống</option>
                </select>
                ${
                  rawJobInput || jobUrlInput
                    ? `<button type="button" onclick="clearStudentJobParser()"
                        class="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold transition">Xóa ô nhập</button>`
                    : ''
                }
              </div>
              <div class="flex items-center gap-2 flex-wrap">
                ${
                  latestJobsAiQuota && Number.isFinite(latestJobsAiQuota.remaining)
                    ? `<span class="text-[11px] font-semibold text-slate-500 tabular-nums">Còn ${latestJobsAiQuota.remaining}/${latestJobsAiQuota.limit} lượt AI tuần này</span>`
                    : ''
                }
                <button type="button" onclick="analyzeStudentJobWithAi()" ${aiParsingLoading ? 'disabled' : ''}
                  class="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold shadow-sm transition">
                  <i data-lucide="sparkles" class="w-4 h-4"></i>
                  <span>${aiParsingLoading ? 'AI đang đọc & phân tích...' : 'AI Phân tích & Soi lừa đảo'}</span>
                </button>
              </div>
            </div>
          </div>

          ${
            aiParsingError
              ? `<div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">${esc(aiParsingError)}</div>`
              : ''
          }
          ${renderAiPreviewHtml()}
        </div>

        <!-- 4-Tier Student Job Sources Map -->
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-4">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 class="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                <i data-lucide="layers" class="w-4 h-4 text-blue-600"></i>
                Bản đồ 4 Tầng Nguồn Tuyển Dụng Sinh Viên
              </h3>
              <p class="text-xs text-slate-500 mt-0.5">Chọn khu vực / tên trường để mở thẳng các nguồn tuyển dụng thật gần nơi trọ, sau đó dán link hoặc bài đăng vào AI bên trên để kiểm định.</p>
            </div>
            <div class="flex items-center gap-2">
              <div class="relative flex-1 sm:w-64">
                <input type="text" value="${esc(studentArea)}"
                  onchange="setStudentJobArea(this.value)"
                  placeholder="Khu vực / Trường (VD: Bình Thạnh, Thủ Đức)..."
                  class="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-medium text-slate-700" />
              </div>
            </div>
          </div>

          <div class="flex flex-wrap gap-1.5">${filterBtns}</div>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">${tiersHtml}</div>
        </div>

        <!-- Saved Jobs Tracker (Synced with Firebase RTDB) -->
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <i data-lucide="bookmark-check" class="w-4 h-4 text-emerald-600"></i>
              Danh sách tin việc làm đã lưu
              <span class="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-slate-100 text-slate-700 tabular-nums">${savedJobs.length}</span>
            </h3>
          </div>
          ${savedJobsHtml}
        </div>
      </div>
    `;

    if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
      lucide.createIcons();
    }
  }

  window.renderStudentJobsView = renderStudentJobsView;
  window.analyzeStudentJobWithAi = analyzeStudentJobWithAi;
  window.saveParsedStudentJob = saveParsedJobToTracker;
  window.pushParsedStudentJobToKanban = pushParsedJobToKanban;
  window.setStudentJobsTierFilter = (tier) => {
    activeTierFilter = Number(tier) || 0;
    renderStudentJobsView();
  };
  window.setStudentJobArea = (val) => {
    studentArea = String(val || '').trim().slice(0, 80);
    try { localStorage.setItem(JOBS_AREA_KEY, studentArea); } catch (_) {}
    renderStudentJobsView();
  };
  window.setStudentJobUrlInput = (val) => {
    jobUrlInput = String(val || '').trim().slice(0, 600);
  };
  window.setStudentJobRawInput = (val) => {
    rawJobInput = String(val || '').slice(0, 4000);
  };
  window.setStudentJobSourceHint = (val) => {
    sourceTierHint = String(val || '');
  };
  window.clearStudentJobParser = () => {
    jobUrlInput = '';
    rawJobInput = '';
    aiParsedPreview = null;
    aiParsingError = '';
    renderStudentJobsView();
  };
  window.focusStudentJobAiParser = (tier) => {
    sourceTierHint = String(tier || '');
    renderStudentJobsView();
    const target = document.getElementById(tier === 1 ? 'studentJobRawInput' : 'studentJobUrlInput');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.focus();
    }
  };
  window.updateSavedStudentJobStatus = (jobId, status) => {
    const item = savedJobs.find((x) => x.id === jobId);
    if (!item) return;
    item.status = status;
    saveStudentJobsState();
    if (typeof showToast === 'function') showToast('Đã cập nhật trạng thái ứng tuyển!');
  };
  window.deleteSavedStudentJob = (jobId) => {
    savedJobs = savedJobs.filter((x) => x.id !== jobId);
    saveStudentJobsState();
    renderStudentJobsView();
  };
  window.pushSavedStudentJobToKanban = (jobId) => {
    const item = savedJobs.find((x) => x.id === jobId);
    if (!item) return;
    pushJobDataToKanban(item, item.sourceUrl || '');
  };

  loadStudentJobsState();
})();
