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
  const JOBS_FEED_CACHE_KEY = 'kano_sv_public_jobs_feed_cache_v1';
  const WORKER_BASE = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev';
  const JOBS_AI_ENDPOINT = `${WORKER_BASE}/ai-advisor`;
  const JOBS_FEED_ENDPOINT = `${WORKER_BASE}/jobs/feed`;
  const JOBS_REFRESH_ENDPOINT = `${WORKER_BASE}/jobs/refresh`;
  const JOBS_DETAIL_ENDPOINT = `${WORKER_BASE}/jobs/detail`;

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
  let activeJobsSubTab = 'feed'; // 'feed' | 'ai' | 'tiers' | 'saved'
  let activeTierFilter = 0; // 0 = all, 1..4
  let liveFeedTierFilter = 0; // 0 = all, 2, 3, 4
  let liveFeedRegionFilter = 'all'; // 'all' | 'hcm' | 'hn' | 'remote'
  let liveFeedTypeFilter = 'all'; // 'all' | 'parttime' | 'fulltime' | 'remote'
  let liveFeedSalaryUnitFilter = 'all'; // 'all' | 'daily' | 'monthly'
  let liveFeedSourceFilter = 'all'; // 'all' | exact source label
  const JOBS_PER_PAGE = 12;
  let liveFeedSort = 'newest'; // 'newest' | 'salary'
  let liveFeedPage = 1;
  let liveFeedSearch = '';
  let activeDetailJobId = '';
  let activeDetailLoading = false;
  const jobDetailCache = new Map(); // { [listId]: detailObj }
  let advFilterModalOpen = false;
  let advShowMoreIndustry = false;
  let advShowMoreWorkType = false;
  let advShowMoreExp = false;
  let advShowMoreEdu = false;
  let advFilters = {
    salaryMin: '',
    salaryMax: '',
    payTypes: [], // 'hourly' | 'daily' | 'monthly' | 'piecework'
    workTypes: [], // 'fulltime' | 'parttime' | 'seasonal' | 'home' | 'shift' | 'intern'
    industry: '', // '' | 'sales' | 'service' | 'delivery' | 'housekeeping' | 'barista' | 'it' | 'marketing' | 'tutor' | 'design' | 'office'
    experiences: [], // 'none' | 'lt1' | '1_2' | '3_5' | 'gt10'
    gender: '', // '' | 'any' | 'male' | 'female'
    educations: [], // 'none' | 'c1' | 'c2' | 'c3' | 'vocational' | 'college'
    urgentOnly: false,
    giftOnly: false,
    posterTypes: [], // 'individual' | 'company' | 'partner'
  };
  let publicJobsFeed = { updatedAt: 0, providers: [], byTier: { 2: 0, 3: 0, 4: 0 }, items: [] };
  let publicFeedLoading = false;
  let publicFeedLoadedOnce = false;
  let publicFeedRefreshing = false;
  let publicFeedError = '';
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
    try {
      const cachedFeed = JSON.parse(localStorage.getItem(JOBS_FEED_CACHE_KEY) || 'null');
      if (cachedFeed && Array.isArray(cachedFeed.items)) {
        publicJobsFeed = cachedFeed;
      }
    } catch (_) {}
  }

  async function loadPublicJobsFeed(force = false) {
    if (publicFeedLoading) return;
    if (!force && publicFeedLoadedOnce) return;
    try {
      const cached = JSON.parse(localStorage.getItem(JOBS_FEED_CACHE_KEY) || 'null');
      if (!force && cached && cached._fetchedAt && Date.now() - cached._fetchedAt < 10 * 60_000 && Array.isArray(cached.items)) {
        publicJobsFeed = cached;
        publicFeedLoadedOnce = true;
        return;
      }
    } catch (_) {}

    publicFeedLoading = true;
    publicFeedError = '';
    if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'jobs') renderStudentJobsView();
    try {
      const fetchUrl = force ? `${JOBS_FEED_ENDPOINT}?t=${Date.now()}` : JOBS_FEED_ENDPOINT;
      const resp = await fetch(fetchUrl, { cache: force ? 'no-store' : 'default' });
      const json = await resp.json().catch(() => null);
      if (resp.ok && json && json.ok) {
        publicJobsFeed = {
          updatedAt: Number(json.updatedAt) || 0,
          providers: Array.isArray(json.providers) ? json.providers : [],
          byTier: json.byTier || { 2: 0, 3: 0, 4: 0 },
          items: Array.isArray(json.items) ? json.items : [],
          _fetchedAt: Date.now(),
        };
        try { localStorage.setItem(JOBS_FEED_CACHE_KEY, JSON.stringify(publicJobsFeed)); } catch (_) {}
      }
    } catch (_) {
      publicFeedError = 'Chưa tải được nguồn tin tuyển dụng tự động lúc này.';
    } finally {
      publicFeedLoading = false;
      publicFeedLoadedOnce = true;
      if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'jobs') renderStudentJobsView();
    }
  }

  async function triggerAdminRefreshJobsFeed() {
    const user = getSignedInUserForJobs();
    if (!user) {
      if (typeof showToast === 'function') showToast('Cần đăng nhập tài khoản Admin để đồng bộ nguồn việc làm.');
      return;
    }
    publicFeedRefreshing = true;
    publicFeedError = '';
    renderStudentJobsView();
    try {
      const idToken = await user.getIdToken();
      const resp = await fetch(JOBS_REFRESH_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ uid: user.uid }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json.ok) {
        publicFeedError = json?.error || 'Không thể đồng bộ nguồn việc làm lúc này.';
      } else {
        if ((Number(json.count) || 0) === 0 && json.diagnostics && typeof json.diagnostics === 'object') {
          const diagText = Object.entries(json.diagnostics)
            .map(([k, v]) => `${k}: HTTP ${v.status || 0}${v.error ? ` (${v.error})` : ' (0 kết quả)'}`)
            .join(' · ');
          publicFeedError = `Đồng bộ trả về 0 tin — Chi tiết API: ${diagText}`;
        }
        if (Array.isArray(json.items) && json.items.length > 0) {
          publicJobsFeed = {
            updatedAt: Number(json.updatedAt) || Date.now(),
            providers: Array.isArray(json.providers) ? json.providers : [],
            byTier: json.byTier || { 2: 0, 3: 0, 4: 0 },
            items: json.items,
            _fetchedAt: Date.now(),
          };
          publicFeedLoadedOnce = true;
          try { localStorage.setItem(JOBS_FEED_CACHE_KEY, JSON.stringify(publicJobsFeed)); } catch (_) {}
        }
        if (typeof showToast === 'function') {
          showToast(`✅ Đã đồng bộ ${json.count || 0} tin thật từ ${(json.providers || []).join(', ')}!`);
        }
        if (!Array.isArray(json.items) || json.items.length === 0) {
          await loadPublicJobsFeed(true);
        }
      }
    } catch (_) {
      publicFeedError = 'Lỗi kết nối tới Worker khi đồng bộ tin tuyển dụng.';
    } finally {
      publicFeedRefreshing = false;
      renderStudentJobsView();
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

  function formatRelativeJobDate(ts) {
    const n = Number(ts) || 0;
    if (!n) return '';
    const diffMs = Math.max(0, Date.now() - n);
    const diffHours = Math.floor(diffMs / 3600000);
    if (diffHours < 1) return 'Vừa đăng';
    if (diffHours < 24) return `${diffHours} giờ trước`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays <= 7) return `${diffDays} ngày trước`;
    return new Date(n).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  }

  function hasExplicitSalary(salaryText) {
    const s = String(salaryText || '').toLowerCase();
    return /\d/.test(s) && !/thương lượng|thỏa thuận|xem chi tiết/.test(s);
  }

  function getSourceBadgeMeta(sourceText) {
    const raw = String(sourceText || '').trim();
    const low = raw.toLowerCase();
    if (/topdev/.test(low)) return { label: 'TOPDEV.VN (API)', cls: 'bg-rose-50 text-rose-700 border-rose-200/80' };
    if (/topcv/.test(low)) return { label: 'TOPCV.VN', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' };
    if (/itviec/.test(low)) return { label: 'ITVIEC.COM', cls: 'bg-rose-50 text-rose-800 border-rose-200/80' };
    if (/ybox/.test(low)) return { label: 'YBOX.VN', cls: 'bg-amber-50 text-amber-800 border-amber-200/80' };
    if (/glints/.test(low)) return { label: 'GLINTS', cls: 'bg-sky-50 text-sky-700 border-sky-200/80' };
    if (/vlance/.test(low)) return { label: 'VLANCE.VN', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200/80' };
    if (/vieclam24h/.test(low)) return { label: 'VIECLAM24H', cls: 'bg-blue-50 text-blue-700 border-blue-200/80' };
    if (/careerviet/.test(low)) return { label: 'CAREERVIET', cls: 'bg-blue-50 text-blue-800 border-blue-200/80' };
    if (/jobsgo/.test(low)) return { label: 'JOBSGO', cls: 'bg-cyan-50 text-cyan-800 border-cyan-200/80' };
    if (/studentjob/.test(low)) return { label: 'STUDENTJOB', cls: 'bg-teal-50 text-teal-800 border-teal-200/80' };
    if (/chuỗi f&b/.test(low)) return { label: 'CHUỖI F&B (Chính thống)', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200/80' };
    if (/serper/.test(low)) return { label: 'SERPER (Google VN)', cls: 'bg-sky-50 text-sky-700 border-sky-200/80' };
    if (/jooble/.test(low)) return { label: 'JOOBLE API', cls: 'bg-violet-50 text-violet-700 border-violet-200/80' };
    if (/jsearch|rapidapi/.test(low)) return { label: 'RAPIDAPI (JSearch)', cls: 'bg-amber-50 text-amber-800 border-amber-200/80' };
    if (/apify.*vietnamworks/i.test(low)) return { label: 'APIFY (VietnamWorks)', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' };
    if (/apify/.test(low)) return { label: 'APIFY (Dataset)', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' };
    if (/remotive/.test(low)) return { label: 'REMOTIVE (Remote)', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200/80' };
    if (/việc làm tốt|chợ tốt|vieclamtot/.test(low)) return { label: 'VIỆC LÀM TỐT (Chợ Tốt)', cls: 'bg-orange-50 text-orange-800 border-orange-200/80' };
    return { label: raw || 'Nguồn tuyển dụng', cls: 'bg-slate-100 text-slate-600 border-slate-200/80' };
  }

  function extractClientSalaryRangeVnd(it) {
    const rMin = Number(it.salaryMinVnd) || 0;
    const rMax = Number(it.salaryMaxVnd) || 0;
    if (rMin > 0 || rMax > 0) return { min: rMin, max: rMax || rMin };
    const s = String(it.salaryText || '').toLowerCase();
    const nums = [];
    for (const m of s.matchAll(/(\d+(?:[.,]\d+)?)\s*(triệu|tr|k|nghìn|ngàn|đ|vnđ)?/gi)) {
      const rawNum = Number(String(m[1]).replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
      if (!Number.isFinite(rawNum) || rawNum <= 0) continue;
      const unit = String(m[2] || '').toLowerCase();
      let v = rawNum;
      if (unit === 'triệu' || unit === 'tr') v = rawNum * 1_000_000;
      else if (unit === 'k' || unit === 'nghìn' || unit === 'ngàn') v = rawNum * 1_000;
      else if (rawNum < 100 && /triệu|tr/.test(s)) v = rawNum * 1_000_000;
      else if (rawNum < 1000 && /\bk\b|nghìn|ngàn/.test(s)) v = rawNum * 1_000;
      nums.push(Math.round(v));
    }
    if (nums.length >= 2) return { min: Math.min(nums[0], nums[1]), max: Math.max(nums[0], nums[1]) };
    if (nums.length === 1) return { min: nums[0], max: nums[0] };
    return { min: 0, max: 0 };
  }

  function matchesAdvancedJobFilters(it) {
    const title = String(it.title || '');
    const snippet = String(it.snippet || '');
    const sal = String(it.salaryText || '');
    const employer = String(it.employer || '');
    const full = `${title} ${it.jobType || ''} ${snippet} ${it.location || ''}`;
    const salFull = `${sal} ${title} ${snippet}`;

    // 1. Salary Min / Max
    const minReq = Number(String(advFilters.salaryMin || '').replace(/[^\d]/g, '')) || 0;
    const maxReq = Number(String(advFilters.salaryMax || '').replace(/[^\d]/g, '')) || 0;
    if (minReq > 0 || maxReq > 0) {
      const rng = extractClientSalaryRangeVnd(it);
      if (rng.max <= 0) return false;
      if (minReq > 0 && rng.max < minReq) return false;
      if (maxReq > 0 && rng.min > maxReq) return false;
    }

    // 2. Pay types (Theo giờ / Theo ngày / Theo tháng / Lương khoán)
    if (advFilters.payTypes.length > 0) {
      const ok = advFilters.payTypes.some((pt) => {
        if (pt === 'hourly') return /\/\s*(?:giờ|h|tiếng)|theo\s+giờ|k\s*\/\s*(?:h|giờ)/i.test(salFull);
        if (pt === 'daily') return /\/\s*(?:ngày|ca|buổi)|theo\s+(?:ngày|ca|buổi)|k\s*\/\s*(?:ngày|ca|buổi)/i.test(salFull);
        if (pt === 'monthly') return /\/\s*tháng|theo\s+tháng|vnd\s*\/\s*month|monthly|\b\d+(?:[.,]\d+)?\s*(?:triệu|tr)\b/i.test(salFull);
        if (pt === 'piecework') return /khoán|sản phẩm|hoa hồng|dự án|freelance/i.test(salFull);
        return false;
      });
      if (!ok) return false;
    }

    // 3. Work types
    if (advFilters.workTypes.length > 0) {
      const ok = advFilters.workTypes.some((wt) => {
        if (wt === 'fulltime') return /full[\s-]?time|toàn thời gian|chính thức/i.test(full);
        if (wt === 'parttime') return /part[\s-]?time|bán thời gian/i.test(full);
        if (wt === 'seasonal') return /thời vụ|ngắn hạn|sự kiện|event|pg|pb|tết|ngày sale/i.test(full);
        if (wt === 'home') return /tại nhà|remote|online|sản phẩm|freelance|wfh/i.test(full);
        if (wt === 'shift') return /theo ca|xoay ca|ca sáng|ca chiều|ca tối|ca đêm|ca gãy/i.test(full);
        if (wt === 'intern') return /thực tập|intern\b|fresher/i.test(full);
        return false;
      });
      if (!ok) return false;
    }

    // 4. Industry
    if (advFilters.industry) {
      const indRe = {
        sales: /bán hàng|sale|tư vấn|thu ngân|cửa hàng|shop|store|siêu thị/i,
        service: /phục vụ|bồi bàn|nhà hàng|quán ăn|f&b|bếp|tiệm/i,
        delivery: /giao hàng|shipper|kho|đóng gói|vận chuyển|tài xế/i,
        housekeeping: /tạp vụ|vệ sinh|dọn dẹp|rửa chén|buồng phòng/i,
        barista: /pha chế|barista|cà phê|coffee|trà sữa|quầy nước/i,
        it: /developer|engineer|software|lập trình|it\b|devops|data|tester|qa|ai\b|frontend|backend/i,
        marketing: /marketing|content|truyền thông|seo|social|pr|quảng cáo|qcáo/i,
        tutor: /gia sư|giảng dạy|trợ giảng|tiếng anh|ielts|giáo viên/i,
        design: /thiết kế|design|video|editor|đồ họa|ui\/ux/i,
        office: /văn phòng|hành chính|nhân sự|kế toán|lễ tân|cskh|telesale/i,
      }[advFilters.industry];
      if (indRe && !indRe.test(full)) return false;
    }

    // 5. Experience
    if (advFilters.experiences.length > 0) {
      const ok = advFilters.experiences.some((ex) => {
        if (ex === 'none') return /không yêu cầu(?: kinh nghiệm)?|chưa có kinh nghiệm|sẽ được hướng dẫn|đào tạo|intern|thực tập|fresher|part[\s-]?time/i.test(full);
        if (ex === 'lt1') return /dưới 1 năm|<\s*1\s*năm|6 tháng|fresher|junior/i.test(full);
        if (ex === '1_2') return /1\s*[-–]\s*2\s*năm|1 năm|2 năm|junior|middle/i.test(full);
        if (ex === '3_5') return /3\s*[-–]\s*5\s*năm|3 năm|4 năm|5 năm|senior|trưởng/i.test(full);
        if (ex === 'gt10') return /10\s*năm|trên 10|director|head|principal/i.test(full);
        return false;
      });
      if (!ok) return false;
    }

    // 6. Gender
    if (advFilters.gender === 'male' && !/\bnam\b/i.test(full)) return false;
    if (advFilters.gender === 'female' && !/\bnữ\b/i.test(full)) return false;

    // 7. Education
    if (advFilters.educations.length > 0) {
      const ok = advFilters.educations.some((ed) => {
        if (ed === 'none') return /không yêu cầu bằng|không cần bằng|không yêu cầu|sinh viên|part[\s-]?time/i.test(full);
        if (ed === 'c1') return /cấp 1|tiểu học/i.test(full);
        if (ed === 'c2') return /cấp 2|thcs/i.test(full);
        if (ed === 'c3') return /cấp 3|thpt|tốt nghiệp 12/i.test(full);
        if (ed === 'vocational') return /trung cấp|nghề/i.test(full);
        if (ed === 'college') return /cao đẳng|đại học|sinh viên|cử nhân|kỹ sư|intern/i.test(full);
        return false;
      });
      if (!ok) return false;
    }

    // 8. Urgent & Gift/Bonus
    if (advFilters.urgentOnly && !(it.isUrgent || /tuyển gấp|cần gấp|đi làm ngay|urgent/i.test(`${title} ${snippet}`))) return false;
    if (advFilters.giftOnly && !(it.hasGift || /có thưởng|quà tặng|bao cơm|thưởng nóng|bonus|phụ cấp/i.test(`${title} ${snippet}`))) return false;

    // 9. Poster type
    if (advFilters.posterTypes.length > 0) {
      const inferredPoster =
        it.posterType ||
        (/đối tác|circle k|highlands|gs25|jollibee|golden gate|ministop|lotteria/i.test(`${employer} ${title}`)
          ? 'partner'
          : /công ty|tnhh|cổ phần|group|corp|ltd|jsc|co\.,/i.test(employer)
          ? 'company'
          : 'individual');
      if (!advFilters.posterTypes.includes(inferredPoster)) return false;
    }
    return true;
  }

  function countAdvancedFiltersActive() {
    let n = 0;
    if (String(advFilters.salaryMin || '').trim()) n++;
    if (String(advFilters.salaryMax || '').trim()) n++;
    n += advFilters.payTypes.length;
    n += advFilters.workTypes.length;
    if (advFilters.industry) n++;
    n += advFilters.experiences.length;
    if (advFilters.gender) n++;
    n += advFilters.educations.length;
    if (advFilters.urgentOnly) n++;
    if (advFilters.giftOnly) n++;
    n += advFilters.posterTypes.length;
    return n;
  }

  function extractChototListId(item) {
    if (item?.adListId) return String(item.adListId).replace(/[^\d]/g, '');
    const m = String(item?.url || '').match(/vieclamtot\.com\/viec-lam\/(\d+)\.htm/i);
    return m ? m[1] : '';
  }

  async function openLiveJobDetailModal(feedId) {
    const item = (publicJobsFeed.items || []).find((x) => x.id === feedId);
    if (!item) return;
    activeDetailJobId = feedId;
    activeDetailLoading = false;

    const listId = extractChototListId(item);
    if (listId && !jobDetailCache.has(listId)) {
      activeDetailLoading = true;
      renderStudentJobsView();
      try {
        const resp = await fetch(`${JOBS_DETAIL_ENDPOINT}?listId=${encodeURIComponent(listId)}`, { cache: 'default' });
        const json = await resp.json().catch(() => null);
        if (resp.ok && json?.ok && json.detail) {
          jobDetailCache.set(listId, json.detail);
        }
      } catch (_) {}
      activeDetailLoading = false;
      if (activeDetailJobId === feedId) renderStudentJobsView();
      return;
    }
    renderStudentJobsView();
  }

  function renderJobDetailModalHtml() {
    if (!activeDetailJobId) return '';
    const item = (publicJobsFeed.items || []).find((x) => x.id === activeDetailJobId);
    if (!item) return '';

    const listId = extractChototListId(item);
    const liveDetail = listId ? jobDetailCache.get(listId) : null;
    const srcMeta = getSourceBadgeMeta(item.source);
    const isSaved = Boolean(item.url && savedJobs.some((x) => x.sourceUrl === item.url));

    const title = liveDetail?.title || item.title;
    const employer = liveDetail?.employer || item.employer || 'Nhà tuyển dụng';
    const logo = liveDetail?.logo || item.logo || '';
    const salaryText = liveDetail?.salaryText || item.salaryText || 'Thương lượng';
    const address = liveDetail?.address || item.address || item.location || 'Việt Nam';
    const fullDesc = liveDetail?.body || item.fullDescription || item.snippet || 'Chưa có mô tả chi tiết — bấm "Ứng tuyển tại trang gốc" để xem trực tiếp.';
    const images = (liveDetail?.images && liveDetail.images.length ? liveDetail.images : item.images) || [];
    const isUrgent = Boolean(liveDetail?.isUrgent || item.isUrgent);
    const isPartner = Boolean(liveDetail?.isVerifiedPartner || item.posterType === 'partner');
    const relTime = liveDetail?.dateLabel || formatRelativeJobDate(item.postedAt);

    const payType =
      liveDetail?.payType ||
      (/\/\s*(?:giờ|h|tiếng)/i.test(salaryText)
        ? 'Theo giờ'
        : /\/\s*(?:ngày|ca|buổi)/i.test(salaryText)
        ? 'Theo ngày'
        : /\/\s*tháng|triệu|tr\b/i.test(salaryText)
        ? 'Theo tháng'
        : 'Thỏa thuận');
    const education = liveDetail?.education || 'Không yêu cầu / Xem mô tả';
    const experience = liveDetail?.experience || 'Không yêu cầu / Xem mô tả';

    const specs =
      liveDetail?.specs && liveDetail.specs.length
        ? liveDetail.specs
        : [
            { label: 'Loại công việc', value: item.jobType || 'Part-time' },
            { label: 'Hình thức trả lương', value: payType },
            { label: 'Khu vực', value: item.location || 'Việt Nam' },
            { label: 'Tầng nguồn', value: `Tầng ${item.tier}` },
            { label: 'Nguồn cung cấp', value: srcMeta.label },
          ];

    const allItems = Array.isArray(publicJobsFeed.items) ? publicJobsFeed.items : [];
    const empNorm = employer.toLowerCase().trim();
    const sameEmployerJobs = allItems
      .filter((x) => x.id !== item.id && empNorm.length > 3 && String(x.employer || '').toLowerCase().trim() === empNorm)
      .slice(0, 6);
    const sameIds = new Set([item.id, ...sameEmployerJobs.map((x) => x.id)]);
    const similarJobs = allItems
      .filter((x) => !sameIds.has(x.id) && (Number(x.tier) === Number(item.tier) || String(x.location || '') === String(item.location || '')))
      .slice(0, 6);

    const renderMiniJobGrid = (list) =>
      `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        ${list
          .map(
            (j) => `
            <button type="button" onclick="openLiveJobDetailModal('${j.id}')"
              class="p-3 rounded-xl bg-slate-50 hover:bg-blue-50/60 border border-slate-200/80 hover:border-blue-300 text-left space-y-1 transition">
              <div class="text-xs font-extrabold text-slate-900 line-clamp-2 leading-snug">${esc(j.title)}</div>
              <div class="text-[11px] text-slate-500 truncate">${esc(j.employer)}</div>
              <div class="text-xs font-extrabold text-rose-600">${esc(j.salaryText || 'Thương lượng')}</div>
              <div class="text-[10px] text-slate-400 truncate">📍 ${esc(j.location)}</div>
            </button>`
          )
          .join('')}
      </div>`;

    const initials = employer.replace(/[^a-zA-ZÀ-ỹ0-9]/g, '').slice(0, 2).toUpperCase() || 'SV';

    return `
      <div class="fixed inset-0 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
        style="z-index: 95;"
        onclick="if(event.target===this) closeLiveJobDetailModal()">
        <div class="modal-sheet bg-slate-50 rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl flex flex-col overflow-hidden"
          style="max-height: 92dvh;">
          <!-- Sticky Top Breadcrumb + Close -->
          <div class="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <div class="flex items-center gap-1.5 text-[11px] text-slate-500 min-w-0 truncate">
              <span class="font-semibold text-slate-700 shrink-0">Việc làm sinh viên</span>
              <span>/</span>
              <span class="shrink-0">Tầng ${item.tier}</span>
              <span>/</span>
              <span class="truncate font-bold text-slate-900">${esc(title)}</span>
            </div>
            <button type="button" onclick="closeLiveJobDetailModal()" aria-label="Đóng chi tiết việc làm"
              class="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center font-bold shrink-0">✕</button>
          </div>

          <!-- Scrollable Content -->
          <div class="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4">
            <!-- Hero Summary Card (like Việc Làm Tốt reference) -->
            <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-4">
              <div class="flex items-start gap-3.5">
                ${
                  logo
                    ? `<img src="${esc(logo)}" alt="" class="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-slate-200 bg-white shrink-0" onerror="this.style.display='none'" />`
                    : `<div class="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-slate-900 text-white font-extrabold text-lg flex items-center justify-center shrink-0">${esc(initials)}</div>`
                }
                <div class="min-w-0 flex-1 space-y-1.5">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    ${isUrgent ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-600 text-white">⚡ Tuyển gấp</span>` : ''}
                    ${isPartner ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-200">🛡️ Đối tác xác thực</span>` : ''}
                    <span class="px-2 py-0.5 rounded-md text-[10px] font-bold border ${srcMeta.cls}">Nguồn: ${esc(srcMeta.label)}</span>
                  </div>
                  <h2 class="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">${esc(title)}</h2>
                  <div class="text-xs sm:text-sm font-semibold text-slate-600">${esc(employer)}</div>
                  <div class="text-base sm:text-lg font-extrabold text-rose-600">${esc(salaryText)}</div>
                  <div class="text-xs text-slate-600 flex items-start gap-1.5">
                    <i data-lucide="map-pin" class="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5"></i>
                    <span>${esc(address)}</span>
                  </div>
                  ${relTime ? `<div class="text-[11px] text-slate-400">${esc(relTime)}</div>` : ''}
                </div>
              </div>

              <!-- 3-Column Quick Spec Strip -->
              <div class="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                <div>
                  <div class="text-[11px] text-slate-500 flex items-center gap-1"><i data-lucide="wallet" class="w-3.5 h-3.5 text-blue-600"></i> HT trả lương</div>
                  <div class="font-extrabold text-slate-900 mt-0.5">${esc(payType)}</div>
                </div>
                <div class="border-l border-slate-200 pl-2.5">
                  <div class="text-[11px] text-slate-500 flex items-center gap-1"><i data-lucide="graduation-cap" class="w-3.5 h-3.5 text-blue-600"></i> Học vấn</div>
                  <div class="font-bold text-slate-800 mt-0.5 truncate" title="${esc(education)}">${esc(education)}</div>
                </div>
                <div class="border-l border-slate-200 pl-2.5">
                  <div class="text-[11px] text-slate-500 flex items-center gap-1"><i data-lucide="award" class="w-3.5 h-3.5 text-blue-600"></i> Kinh nghiệm</div>
                  <div class="font-bold text-slate-800 mt-0.5 truncate" title="${esc(experience)}">${esc(experience)}</div>
                </div>
              </div>

              <!-- Action Row -->
              <div class="flex flex-wrap items-center gap-2">
                <button type="button" onclick="quickSaveLiveJob('${item.id}')" ${isSaved ? 'disabled' : ''}
                  class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-bold transition ${
                    isSaved ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white hover:bg-rose-50 text-slate-700 border-slate-200'
                  }">
                  <i data-lucide="${isSaved ? 'check' : 'heart'}" class="w-4 h-4 ${isSaved ? 'text-emerald-600' : 'text-rose-500'}"></i>
                  <span>${isSaved ? 'Đã lưu tin' : 'Lưu tin'}</span>
                </button>
                <button type="button" onclick="closeLiveJobDetailModal(); inspectLiveJobWithAi('${item.id}')"
                  class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition">
                  <i data-lucide="sparkles" class="w-4 h-4"></i>
                  <span>AI soi &amp; khớp TKB</span>
                </button>
                <button type="button" onclick="pushLiveJobToKanban('${item.id}')"
                  class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition">
                  <i data-lucide="kanban-square" class="w-4 h-4 text-blue-600"></i>
                  <span>Đẩy Kanban</span>
                </button>
                <a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer"
                  class="flex-1 min-w-[160px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold shadow-xs transition">
                  <i data-lucide="external-link" class="w-4 h-4"></i>
                  <span>Ứng tuyển tại trang gốc</span>
                </a>
              </div>
            </div>

            <!-- 2-Column Main Detail Body -->
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div class="lg:col-span-2 space-y-4">
                ${
                  images.length > 0
                    ? `<div class="bg-white rounded-2xl border border-slate-200/90 p-4 space-y-2.5">
                        <h3 class="text-sm font-extrabold text-slate-900">Hình ảnh nơi làm việc</h3>
                        <div class="grid grid-cols-3 sm:grid-cols-4 gap-2">
                          ${images
                            .map(
                              (imgUrl) => `
                              <a href="${esc(imgUrl)}" target="_blank" rel="noopener noreferrer" class="block overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                                <img src="${esc(imgUrl)}" alt="Hình ảnh công việc" class="w-full h-24 object-cover hover:scale-105 transition" loading="lazy" />
                              </a>`
                            )
                            .join('')}
                        </div>
                      </div>`
                    : ''
                }

                <!-- Description & Benefits -->
                <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-3">
                  <div class="flex items-center justify-between gap-2">
                    <h3 class="text-sm font-extrabold text-slate-900">Mô tả công việc &amp; Quyền lợi</h3>
                    ${activeDetailLoading ? `<span class="text-[11px] font-semibold text-blue-600">Đang tải chi tiết...</span>` : ''}
                  </div>
                  <div class="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">${esc(fullDesc)}</div>

                  ${
                    item.requirement
                      ? `<div class="pt-3 border-t border-slate-100 space-y-1.5">
                          <h4 class="text-xs font-extrabold uppercase text-slate-500">Yêu cầu ứng viên</h4>
                          <div class="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">${esc(item.requirement)}</div>
                        </div>`
                      : ''
                  }

                  ${
                    Array.isArray(item.benefits) && item.benefits.length > 0
                      ? `<div class="pt-3 border-t border-slate-100 space-y-1.5">
                          <h4 class="text-xs font-extrabold uppercase text-slate-500">Phúc lợi nổi bật</h4>
                          <ul class="list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-700">
                            ${item.benefits.map((b) => `<li>${esc(b)}</li>`).join('')}
                          </ul>
                        </div>`
                      : ''
                  }

                  ${
                    Array.isArray(item.skills) && item.skills.length > 0
                      ? `<div class="pt-3 border-t border-slate-100 space-y-1.5">
                          <h4 class="text-xs font-extrabold uppercase text-slate-500">Kỹ năng liên quan</h4>
                          <div class="flex flex-wrap gap-1.5">
                            ${item.skills.map((s) => `<span class="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200/70 text-[11px] font-bold">${esc(s)}</span>`).join('')}
                          </div>
                        </div>`
                      : ''
                  }
                </div>

                <!-- Job Specifications Grid -->
                <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-3">
                  <h3 class="text-sm font-extrabold text-slate-900">Đặc điểm công việc</h3>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    ${specs
                      .map(
                        (sp) => `
                        <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                          <div class="text-[11px] text-slate-500">${esc(sp.label)}</div>
                          <div class="font-bold text-slate-900 mt-0.5">${esc(sp.value)}</div>
                        </div>`
                      )
                      .join('')}
                  </div>
                </div>
              </div>

              <!-- Right Sidebar Info -->
              <div class="space-y-4">
                <div class="bg-white rounded-2xl border border-slate-200/90 p-4 space-y-3">
                  <div class="flex items-center gap-2.5">
                    ${
                      logo
                        ? `<img src="${esc(logo)}" alt="" class="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0" onerror="this.style.display='none'" />`
                        : `<div class="w-10 h-10 rounded-full bg-slate-900 text-white font-bold text-xs flex items-center justify-center shrink-0">${esc(initials)}</div>`
                    }
                    <div class="min-w-0">
                      <div class="text-[11px] text-slate-500">Đăng bởi</div>
                      <div class="text-xs sm:text-sm font-extrabold text-slate-900 truncate">${esc(employer)}</div>
                    </div>
                  </div>
                  <div class="text-xs text-slate-600 space-y-1">
                    <div>Phân loại: <strong class="text-slate-800">${isPartner ? 'Đối tác xác thực' : item.posterType === 'company' ? 'Công ty / Doanh nghiệp' : 'Cá nhân / Chủ quán'}</strong></div>
                    <div>Nguồn tin: <strong class="text-slate-800">${esc(srcMeta.label)}</strong></div>
                  </div>
                  <a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer"
                    class="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition">
                    <span>Xem bài đăng &amp; liên hệ trực tiếp</span>
                    <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                  </a>
                </div>

                <div class="bg-indigo-50/70 rounded-2xl border border-indigo-200/90 p-4 space-y-2.5">
                  <div class="text-xs font-extrabold text-indigo-900 flex items-center gap-1.5">
                    <i data-lucide="sparkles" class="w-4 h-4 text-indigo-600"></i>
                    <span>Kiểm tra độ an toàn &amp; lịch học</span>
                  </div>
                  <p class="text-[11px] text-indigo-900/80 leading-relaxed">
                    Dùng AI Kano để chấm điểm rủi ro lừa đảo và đối chiếu ca làm việc này với <strong>Thời khóa biểu 7 ngày</strong> thực tế của bạn.
                  </p>
                  <button type="button" onclick="closeLiveJobDetailModal(); inspectLiveJobWithAi('${item.id}')"
                    class="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition">
                    Phân tích tin này bằng AI
                  </button>
                </div>
              </div>
            </div>

            ${
              sameEmployerJobs.length > 0
                ? `<div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-3">
                    <h3 class="text-sm font-extrabold text-slate-900">Việc làm khác của ${esc(employer)}</h3>
                    ${renderMiniJobGrid(sameEmployerJobs)}
                  </div>`
                : ''
            }

            ${
              similarJobs.length > 0
                ? `<div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-3">
                    <h3 class="text-sm font-extrabold text-slate-900">Việc làm tương tự</h3>
                    ${renderMiniJobGrid(similarJobs)}
                  </div>`
                : ''
            }
          </div>
        </div>
      </div>`;
  }

  function renderAdvancedFilterModalHtml(matchCount) {
    if (!advFilterModalOpen) return '';

    const payTypeOpts = [
      { id: 'hourly', label: 'Theo giờ' },
      { id: 'daily', label: 'Theo ngày' },
      { id: 'monthly', label: 'Theo tháng' },
      { id: 'piecework', label: 'Lương khoán' },
    ];
    const workTypeOpts = [
      { id: 'fulltime', label: 'Toàn thời gian' },
      { id: 'parttime', label: 'Bán thời gian' },
      { id: 'seasonal', label: 'Thời vụ' },
      { id: 'home', label: 'Theo sản phẩm / làm tại nhà' },
      { id: 'shift', label: 'Làm theo ca' },
      { id: 'intern', label: 'Thực tập (Intern)' },
    ];
    const industryOpts = [
      { id: 'sales', label: 'Bán hàng' },
      { id: 'service', label: 'Nhân viên phục vụ' },
      { id: 'delivery', label: 'Nhân viên giao hàng' },
      { id: 'housekeeping', label: 'Tạp vụ' },
      { id: 'barista', label: 'Pha chế' },
      { id: 'it', label: 'CNTT / Lập trình' },
      { id: 'marketing', label: 'Marketing / Content' },
      { id: 'tutor', label: 'Gia sư / Giáo dục' },
      { id: 'design', label: 'Thiết kế / Sáng tạo' },
      { id: 'office', label: 'Văn phòng / Hành chính' },
    ];
    const expOpts = [
      { id: 'none', label: 'Không yêu cầu' },
      { id: 'lt1', label: '< 1 năm' },
      { id: '1_2', label: '1–2 năm' },
      { id: '3_5', label: '3–5 năm' },
      { id: 'gt10', label: '> 10 năm' },
    ];
    const genderOpts = [
      { id: '', label: 'Không yêu cầu' },
      { id: 'male', label: 'Nam' },
      { id: 'female', label: 'Nữ' },
    ];
    const eduOpts = [
      { id: 'none', label: 'Không yêu cầu' },
      { id: 'c1', label: 'Cấp 1' },
      { id: 'c2', label: 'Cấp 2' },
      { id: 'c3', label: 'Cấp 3' },
      { id: 'vocational', label: 'Trung cấp / Nghề' },
      { id: 'college', label: 'Cao đẳng / Đại học' },
    ];
    const posterOpts = [
      { id: 'individual', label: 'Cá nhân' },
      { id: 'company', label: 'Công ty' },
      { id: 'partner', label: 'Đối Tác Việc Làm Tốt / Chuỗi lớn' },
    ];

    const activeChips = [];
    if (advFilters.salaryMin) activeChips.push({ label: `Từ ${Number(advFilters.salaryMin).toLocaleString('vi-VN')}đ`, clear: `clearAdvJobFilter('salaryMin')` });
    if (advFilters.salaryMax) activeChips.push({ label: `Đến ${Number(advFilters.salaryMax).toLocaleString('vi-VN')}đ`, clear: `clearAdvJobFilter('salaryMax')` });
    advFilters.payTypes.forEach((id) => {
      const o = payTypeOpts.find((x) => x.id === id);
      if (o) activeChips.push({ label: o.label, clear: `toggleAdvJobArrayFilter('payTypes','${id}')` });
    });
    advFilters.workTypes.forEach((id) => {
      const o = workTypeOpts.find((x) => x.id === id);
      if (o) activeChips.push({ label: o.label, clear: `toggleAdvJobArrayFilter('workTypes','${id}')` });
    });
    if (advFilters.industry) {
      const o = industryOpts.find((x) => x.id === advFilters.industry);
      if (o) activeChips.push({ label: o.label, clear: `setAdvJobIndustry('')` });
    }
    advFilters.experiences.forEach((id) => {
      const o = expOpts.find((x) => x.id === id);
      if (o) activeChips.push({ label: `KN: ${o.label}`, clear: `toggleAdvJobArrayFilter('experiences','${id}')` });
    });
    if (advFilters.gender) {
      activeChips.push({ label: advFilters.gender === 'male' ? 'Nam' : 'Nữ', clear: `setAdvJobGender('')` });
    }
    advFilters.educations.forEach((id) => {
      const o = eduOpts.find((x) => x.id === id);
      if (o) activeChips.push({ label: o.label, clear: `toggleAdvJobArrayFilter('educations','${id}')` });
    });
    if (advFilters.urgentOnly) activeChips.push({ label: 'Việc tuyển gấp', clear: `toggleAdvJobBoolFilter('urgentOnly')` });
    if (advFilters.giftOnly) activeChips.push({ label: 'Tin có quà tặng / thưởng', clear: `toggleAdvJobBoolFilter('giftOnly')` });
    advFilters.posterTypes.forEach((id) => {
      const o = posterOpts.find((x) => x.id === id);
      if (o) activeChips.push({ label: o.label, clear: `toggleAdvJobArrayFilter('posterTypes','${id}')` });
    });

    const renderCheckboxList = (arrKey, opts, showAllFlag, toggleMoreFn) => {
      const list = showAllFlag ? opts : opts.slice(0, 5);
      return `
        <div class="divide-y divide-slate-100">
          ${list
            .map((o) => {
              const checked = advFilters[arrKey].includes(o.id);
              return `
                <label class="flex items-center justify-between py-2.5 cursor-pointer text-xs sm:text-sm text-slate-700 hover:text-slate-900">
                  <span>${o.label}</span>
                  <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleAdvJobArrayFilter('${arrKey}','${o.id}')"
                    class="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
                </label>`;
            })
            .join('')}
        </div>
        ${
          opts.length > 5
            ? `<button type="button" onclick="${toggleMoreFn}()"
                class="w-full py-1.5 text-center text-xs font-bold text-slate-500 hover:text-blue-600 transition">
                ${showAllFlag ? 'Thu gọn ▲' : `Xem thêm (${opts.length - 5}) ▼`}
              </button>`
            : ''
        }`;
    };

    const visibleIndustries = advShowMoreIndustry ? industryOpts : industryOpts.slice(0, 5);

    return `
      <div class="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
        style="z-index: 90;"
        onclick="if(event.target===this) closeAdvJobFilterModal()">
        <div class="modal-sheet bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg flex flex-col overflow-hidden"
          style="max-height: 88dvh;">
          <!-- Modal Header -->
          <div class="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
            <button type="button" onclick="closeAdvJobFilterModal()" aria-label="Đóng lọc nâng cao"
              class="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center font-bold">✕</button>
            <h3 class="text-sm sm:text-base font-extrabold text-slate-900">Lọc Nâng Cao</h3>
            <span class="w-8"></span>
          </div>

          <!-- Modal Scrollable Body -->
          <div class="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
            <!-- Section 1: Mức lương -->
            <div class="space-y-3">
              <div class="text-xs font-extrabold uppercase tracking-wider text-slate-400">Mức lương</div>
              <div class="space-y-2">
                <div class="text-sm font-bold text-slate-900">Lương (VNĐ)</div>
                <div class="flex items-center gap-2">
                  <div class="relative flex-1">
                    <input type="number" min="0" step="50000" value="${esc(advFilters.salaryMin)}"
                      onchange="setAdvJobSalaryBound('salaryMin', this.value)"
                      placeholder="Lương tối thiểu"
                      class="w-full min-h-[40px] pl-3 pr-7 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:border-blue-500 focus:outline-none" />
                    <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">đ</span>
                  </div>
                  <span class="text-slate-400 font-bold">-</span>
                  <div class="relative flex-1">
                    <input type="number" min="0" step="50000" value="${esc(advFilters.salaryMax)}"
                      onchange="setAdvJobSalaryBound('salaryMax', this.value)"
                      placeholder="Lương tối đa"
                      class="w-full min-h-[40px] pl-3 pr-7 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:border-blue-500 focus:outline-none" />
                    <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">đ</span>
                  </div>
                </div>
              </div>

              <div class="space-y-1 pt-1">
                <div class="text-sm font-bold text-slate-900">Hình thức trả lương</div>
                ${renderCheckboxList('payTypes', payTypeOpts, true, '')}
              </div>
            </div>

            <!-- Section 2: Yêu cầu cho ứng viên -->
            <div class="space-y-4 pt-3 border-t border-slate-200">
              <div class="text-xs font-extrabold uppercase tracking-wider text-slate-400">Yêu cầu cho ứng viên</div>

              <div class="space-y-1">
                <div class="text-sm font-bold text-slate-900">Loại công việc</div>
                ${renderCheckboxList('workTypes', workTypeOpts, advShowMoreWorkType, 'toggleAdvShowMoreWorkType')}
              </div>

              <div class="space-y-1 pt-2 border-t border-slate-100">
                <div class="text-sm font-bold text-slate-900">Ngành nghề</div>
                <div class="divide-y divide-slate-100">
                  ${visibleIndustries
                    .map(
                      (ind) => `
                      <label class="flex items-center justify-between py-2.5 cursor-pointer text-xs sm:text-sm text-slate-700 hover:text-slate-900">
                        <span>${ind.label}</span>
                        <input type="radio" name="advJobIndustry" value="${ind.id}" ${advFilters.industry === ind.id ? 'checked' : ''}
                          onclick="setAdvJobIndustry('${advFilters.industry === ind.id ? '' : ind.id}')"
                          class="w-4 h-4 border-slate-300 text-blue-600 focus:ring-blue-500" />
                      </label>`
                    )
                    .join('')}
                </div>
                <button type="button" onclick="toggleAdvShowMoreIndustry()"
                  class="w-full py-1.5 text-center text-xs font-bold text-slate-500 hover:text-blue-600 transition">
                  ${advShowMoreIndustry ? 'Thu gọn ▲' : `Xem thêm (${industryOpts.length - 5}) ▼`}
                </button>
              </div>

              <div class="space-y-1 pt-2 border-t border-slate-100">
                <div class="text-sm font-bold text-slate-900">Kinh nghiệm</div>
                ${renderCheckboxList('experiences', expOpts, advShowMoreExp, 'toggleAdvShowMoreExp')}
              </div>

              <div class="space-y-1 pt-2 border-t border-slate-100">
                <div class="text-sm font-bold text-slate-900">Giới tính</div>
                <div class="divide-y divide-slate-100">
                  ${genderOpts
                    .map(
                      (g) => `
                      <label class="flex items-center justify-between py-2.5 cursor-pointer text-xs sm:text-sm text-slate-700">
                        <span>${g.label}</span>
                        <input type="radio" name="advJobGender" value="${g.id}" ${advFilters.gender === g.id ? 'checked' : ''}
                          onchange="setAdvJobGender('${g.id}')"
                          class="w-4 h-4 border-slate-300 text-blue-600 focus:ring-blue-500" />
                      </label>`
                    )
                    .join('')}
                </div>
              </div>

              <div class="space-y-1 pt-2 border-t border-slate-100">
                <div class="text-sm font-bold text-slate-900">Học vấn tối thiểu</div>
                ${renderCheckboxList('educations', eduOpts, advShowMoreEdu, 'toggleAdvShowMoreEdu')}
              </div>
            </div>

            <!-- Section 3: Tuyển gấp, Quà tặng, Đăng bởi -->
            <div class="space-y-4 pt-3 border-t border-slate-200">
              <div class="flex items-center justify-between py-1">
                <div>
                  <div class="text-sm font-bold text-slate-900">Việc tuyển gấp</div>
                  <div class="text-[11px] text-slate-500">Ưu tiên tin cần đi làm ngay</div>
                </div>
                <button type="button" role="switch" aria-checked="${advFilters.urgentOnly}" onclick="toggleAdvJobBoolFilter('urgentOnly')"
                  class="rounded-full transition p-0.5 ${advFilters.urgentOnly ? 'bg-blue-600' : 'bg-slate-200'}"
                  style="width:44px;height:24px;">
                  <span class="block rounded-full bg-white shadow transition-transform"
                    style="width:20px;height:20px;transform:translateX(${advFilters.urgentOnly ? '20px' : '0px'});"></span>
                </button>
              </div>

              <div class="flex items-center justify-between py-1 pt-2 border-t border-slate-100">
                <div>
                  <div class="text-sm font-bold text-slate-900">Tin đăng có quà tặng / thưởng</div>
                  <div class="text-[11px] text-slate-500">Bao cơm, thưởng nóng, phụ cấp...</div>
                </div>
                <button type="button" role="switch" aria-checked="${advFilters.giftOnly}" onclick="toggleAdvJobBoolFilter('giftOnly')"
                  class="rounded-full transition p-0.5 ${advFilters.giftOnly ? 'bg-blue-600' : 'bg-slate-200'}"
                  style="width:44px;height:24px;">
                  <span class="block rounded-full bg-white shadow transition-transform"
                    style="width:20px;height:20px;transform:translateX(${advFilters.giftOnly ? '20px' : '0px'});"></span>
                </button>
              </div>

              <div class="space-y-1 pt-2 border-t border-slate-100">
                <div class="text-sm font-bold text-slate-900">Đăng bởi</div>
                ${renderCheckboxList('posterTypes', posterOpts, true, '')}
              </div>
            </div>
          </div>

          <!-- Modal Sticky Footer -->
          <div class="px-4 py-3 border-t border-slate-200 bg-slate-50/90 space-y-2.5 shrink-0">
            ${
              activeChips.length > 0
                ? `<div class="flex items-center gap-1.5 flex-wrap text-[11px]">
                    <span class="font-bold text-slate-500">Lọc theo:</span>
                    ${activeChips
                      .map(
                        (c) => `
                        <button type="button" onclick="${c.clear}"
                          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700 font-semibold hover:border-rose-300 hover:text-rose-700">
                          <span>${esc(c.label)}</span><span>×</span>
                        </button>`
                      )
                      .join('')}
                  </div>`
                : ''
            }
            <div class="flex items-center gap-2.5">
              <button type="button" onclick="resetAdvJobFilters()"
                class="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs sm:text-sm font-bold transition">
                Đặt lại
              </button>
              <button type="button" onclick="closeAdvJobFilterModal()"
                class="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold shadow-xs transition">
                Xem ${matchCount.toLocaleString('vi-VN')} kết quả
              </button>
            </div>
          </div>
        </div>
      </div>`;
  }

  function renderLiveJobsFeedHtml() {
    const isAdmin = typeof window.isCurrentUserAdmin === 'function' && window.isCurrentUserAdmin();
    const allItems = Array.isArray(publicJobsFeed.items) ? publicJobsFeed.items : [];
    const savedUrlSet = new Set(savedJobs.map((x) => x.sourceUrl).filter(Boolean));
    const q = String(liveFeedSearch || '').trim().toLowerCase();

    // Count items grouped by normalized source label for the source legend bar
    const sourceCountMap = new Map();
    allItems.forEach((it) => {
      const meta = getSourceBadgeMeta(it.source);
      const cur = sourceCountMap.get(meta.label) || { ...meta, count: 0 };
      cur.count += 1;
      sourceCountMap.set(meta.label, cur);
    });
    const sourceLegendItems = Array.from(sourceCountMap.values());

    const filtered = allItems
      .filter((it) => {
        if (liveFeedTierFilter && Number(it.tier) !== liveFeedTierFilter) return false;
        if (liveFeedSourceFilter !== 'all' && getSourceBadgeMeta(it.source).label !== liveFeedSourceFilter) return false;
        if (liveFeedRegionFilter === 'hcm' && !/hồ chí minh|tp\.?\s*hcm|sài gòn|thủ đức|bình thạnh|tân bình|gò vấp|quận \d/i.test(`${it.location || ''} ${it.title || ''}`)) return false;
        if (liveFeedRegionFilter === 'hn' && !/hà nội|cầu giấy|đống đa|thanh xuân|hà đông|hai bà trưng|ba đình|hoàng mai/i.test(`${it.location || ''} ${it.title || ''}`)) return false;
        if (liveFeedRegionFilter === 'remote' && !/remote|online|tại nhà|freelance/i.test(`${it.location || ''} ${it.jobType || ''} ${it.title || ''}`)) return false;

        const fullHay = `${it.title || ''} ${it.jobType || ''} ${it.snippet || ''} ${it.location || ''}`;
        if (liveFeedTypeFilter === 'parttime' && !/part[\s-]?time|bán thời gian|theo ca|xoay ca|thời vụ|gia sư/i.test(fullHay)) return false;
        if (liveFeedTypeFilter === 'fulltime' && !/full[\s-]?time|toàn thời gian|chính thức/i.test(fullHay)) return false;
        if (liveFeedTypeFilter === 'remote' && !/remote|online|tại nhà|freelance|wfh|work from home/i.test(fullHay)) return false;

        const salHay = `${it.salaryText || ''} ${it.title || ''} ${it.snippet || ''}`;
        if (liveFeedSalaryUnitFilter === 'daily' && !/(?:\/\s*(?:giờ|h|tiếng|ca|buổi|ngày)|k\s*\/\s*(?:giờ|h|ngày|ca|buổi)|theo\s+(?:giờ|ngày|ca|buổi))/i.test(salHay)) return false;
        if (liveFeedSalaryUnitFilter === 'monthly' && !/(?:\/\s*tháng|theo\s+tháng|triệu\s*\/\s*tháng|tr\s*\/\s*tháng|vnd\s*\/\s*month|monthly|\b\d+(?:[.,]\d+)?\s*(?:[-–~]\s*\d+(?:[.,]\d+)?)?\s*(?:triệu|tr)\b)/i.test(salHay)) return false;

        if (q) {
          const hay = `${it.title || ''} ${it.employer || ''} ${it.location || ''} ${it.snippet || ''} ${it.jobType || ''} ${it.salaryText || ''} ${it.source || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (!matchesAdvancedJobFilters(it)) return false;
        return true;
      })
      .sort((a, b) => {
        if (liveFeedSort === 'salary') {
          const sa = hasExplicitSalary(a.salaryText) ? 1 : 0;
          const sb = hasExplicitSalary(b.salaryText) ? 1 : 0;
          if (sa !== sb) return sb - sa;
        }
        return (Number(b.postedAt) || 0) - (Number(a.postedAt) || 0);
      });

    const totalPages = Math.max(1, Math.ceil(filtered.length / JOBS_PER_PAGE));
    if (liveFeedPage > totalPages) liveFeedPage = totalPages;
    if (liveFeedPage < 1) liveFeedPage = 1;
    const startIdx = (liveFeedPage - 1) * JOBS_PER_PAGE;
    const visibleItems = filtered.slice(startIdx, startIdx + JOBS_PER_PAGE);
    const rangeStart = filtered.length === 0 ? 0 : startIdx + 1;
    const rangeEnd = Math.min(filtered.length, startIdx + visibleItems.length);

    const buildPageTokens = (cur, total) => {
      if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
      const pages = [1];
      if (cur > 3) pages.push('...');
      const from = Math.max(2, cur - 1);
      const to = Math.min(total - 1, cur + 1);
      for (let p = from; p <= to; p++) pages.push(p);
      if (cur < total - 2) pages.push('...');
      pages.push(total);
      return pages;
    };

    const advActiveCount = countAdvancedFiltersActive();
    const activeFilterCount =
      (liveFeedTierFilter ? 1 : 0) +
      (liveFeedRegionFilter !== 'all' ? 1 : 0) +
      (liveFeedTypeFilter !== 'all' ? 1 : 0) +
      (liveFeedSalaryUnitFilter !== 'all' ? 1 : 0) +
      (liveFeedSourceFilter !== 'all' ? 1 : 0) +
      (q ? 1 : 0) +
      advActiveCount;

    const tierCount2 = allItems.filter((x) => Number(x.tier) === 2).length;
    const tierCount3 = allItems.filter((x) => Number(x.tier) === 3).length;
    const tierCount4 = allItems.filter((x) => Number(x.tier) === 4).length;

    const updatedLabel = publicJobsFeed.updatedAt
      ? `Cập nhật ${new Date(publicJobsFeed.updatedAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}`
      : 'Tự động cập nhật 07:00 & 20:00 mỗi ngày';

    let bodyHtml = '';
    if (publicFeedLoading && allItems.length === 0) {
      bodyHtml = `<div class="p-8 rounded-2xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">Đang tải danh sách tin tuyển dụng thực tế mới nhất...</div>`;
    } else if (allItems.length === 0) {
      bodyHtml = `
        <div class="p-6 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-600 space-y-2 text-center">
          <div class="font-bold text-slate-800">Chưa có tin tuyển dụng trong bộ nhớ đệm.</div>
          <p>Admin bấm <strong>Đồng bộ tin ngay</strong> ở góc trên để tải ngay các tin tuyển dụng thực tế mới nhất.</p>
        </div>`;
    } else if (filtered.length === 0) {
      bodyHtml = `
        <div class="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500 space-y-2">
          <div>Không tìm thấy tin nào khớp với bộ lọc hiện tại.</div>
          <button type="button" onclick="resetLiveJobsFeedFilters()"
            class="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-blue-600 font-bold hover:bg-blue-50 transition">
            Đặt lại bộ lọc
          </button>
        </div>`;
    } else {
      bodyHtml = `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          ${visibleItems
            .map((it) => {
              const isSaved = Boolean(it.url && savedUrlSet.has(it.url));
              const tierMeta =
                Number(it.tier) === 4
                  ? { badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', accent: 'border-l-emerald-500' }
                  : Number(it.tier) === 3
                  ? { badge: 'bg-indigo-50 text-indigo-700 border-indigo-200', accent: 'border-l-indigo-500' }
                  : { badge: 'bg-blue-50 text-blue-700 border-blue-200', accent: 'border-l-blue-500' };
              const relTime = formatRelativeJobDate(it.postedAt);
              const explicitSal = hasExplicitSalary(it.salaryText);
              const srcMeta = getSourceBadgeMeta(it.source);
              return `
                <article class="group p-4 rounded-2xl bg-white hover:border-blue-300 hover:shadow-sm border border-slate-200/90 border-l-4 ${tierMeta.accent} transition flex flex-col justify-between gap-3">
                  <div class="space-y-2">
                    <div class="flex items-start justify-between gap-2">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${tierMeta.badge}">Tầng ${it.tier}</span>
                        <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600">${esc(it.jobType || 'Part-time')}</span>
                        <span class="px-2 py-0.5 rounded-md text-[10px] font-bold border ${srcMeta.cls}" title="Nguồn cung cấp tin tuyển dụng">Nguồn: ${esc(srcMeta.label)}</span>
                        ${relTime ? `<span class="text-[10px] font-medium text-slate-400">· ${esc(relTime)}</span>` : ''}
                      </div>
                      <span class="shrink-0 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold tabular-nums ${
                        explicitSal
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                          : 'bg-slate-100 text-slate-600 border border-slate-200/80'
                      }">${esc(it.salaryText || 'Thương lượng')}</span>
                    </div>

                    <h4 class="text-sm font-extrabold text-slate-900 leading-snug group-hover:text-blue-700 transition">
                      <button type="button" onclick="openLiveJobDetailModal('${it.id}')" class="text-left hover:underline">${esc(it.title)}</button>
                    </h4>

                    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                      <span class="inline-flex items-center gap-1 min-w-0 font-semibold text-slate-700">
                        <i data-lucide="building-2" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i>
                        <span class="truncate max-w-[200px]">${esc(it.employer)}</span>
                      </span>
                      <span class="inline-flex items-center gap-1 min-w-0">
                        <i data-lucide="map-pin" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i>
                        <span class="truncate max-w-[180px]">${esc(it.location)}</span>
                      </span>
                    </div>

                    ${it.snippet ? `<p class="text-xs text-slate-500 leading-relaxed line-clamp-2">${esc(it.snippet)}</p>` : ''}
                  </div>

                  <div class="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <button type="button" onclick="openLiveJobDetailModal('${it.id}')"
                        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shadow-xs transition">
                        <i data-lucide="file-text" class="w-3.5 h-3.5"></i><span>Xem chi tiết</span>
                      </button>
                      <button type="button" onclick="inspectLiveJobWithAi('${it.id}')"
                        class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-[11px] font-bold transition">
                        <i data-lucide="sparkles" class="w-3.5 h-3.5"></i><span>AI khớp TKB</span>
                      </button>
                      <a href="${esc(it.url)}" target="_blank" rel="noopener noreferrer"
                        class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold transition">
                        <span>Trang gốc</span><i data-lucide="external-link" class="w-3 h-3 text-slate-400"></i>
                      </a>
                    </div>
                    <div class="flex items-center gap-2">
                      <button type="button" onclick="quickSaveLiveJob('${it.id}')" ${isSaved ? 'disabled' : ''}
                        class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                          isSaved
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-white hover:bg-blue-50 text-blue-700 border-blue-200/80'
                        }">
                        <i data-lucide="${isSaved ? 'check' : 'bookmark-plus'}" class="w-3.5 h-3.5"></i>
                        <span>${isSaved ? 'Đã lưu' : 'Lưu'}</span>
                      </button>
                    </div>
                  </div>
                </article>`;
            })
            .join('')}
        </div>
        ${
          totalPages > 1
            ? `<div class="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div class="text-[11px] font-semibold text-slate-500 tabular-nums">
                  Hiển thị <strong class="text-slate-700">${rangeStart}–${rangeEnd}</strong> / ${filtered.length} tin · Trang <strong class="text-slate-700">${liveFeedPage}/${totalPages}</strong>
                </div>
                <nav class="flex items-center gap-1 flex-wrap" aria-label="Phân trang việc làm">
                  <button type="button" onclick="goToLiveJobsPage(${liveFeedPage - 1})" ${liveFeedPage <= 1 ? 'disabled' : ''}
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-bold text-slate-700 transition">
                    <i data-lucide="chevron-left" class="w-3.5 h-3.5"></i>
                    <span>Trước</span>
                  </button>
                  ${buildPageTokens(liveFeedPage, totalPages)
                    .map((tok) =>
                      tok === '...'
                        ? `<span class="px-1.5 text-xs font-bold text-slate-400 select-none">…</span>`
                        : `<button type="button" onclick="goToLiveJobsPage(${tok})" aria-current="${tok === liveFeedPage ? 'page' : 'false'}"
                            class="min-w-[34px] h-[34px] px-2 rounded-xl border text-xs font-extrabold tabular-nums transition ${
                              tok === liveFeedPage
                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                            }">${tok}</button>`
                    )
                    .join('')}
                  <button type="button" onclick="goToLiveJobsPage(${liveFeedPage + 1})" ${liveFeedPage >= totalPages ? 'disabled' : ''}
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-bold text-slate-700 transition">
                    <span>Sau</span>
                    <i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>
                  </button>
                </nav>
              </div>`
            : ''
        }`;
    }

    return `
      <div id="studentJobsLiveFeedTop" class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h3 class="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <i data-lucide="briefcase" class="w-4 h-4 text-blue-600"></i>
              Bảng tin tuyển dụng thực tế
              <span class="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-blue-50 text-blue-700 tabular-nums">${filtered.length} tin</span>
            </h3>
            <p class="text-[11px] text-slate-500 mt-0.5">${esc(updatedLabel)}${sourceLegendItems.length ? ` · ${sourceLegendItems.map((s) => `${s.label} (${s.count})`).join(' · ')}` : ''}</p>
          </div>
          ${
            isAdmin
              ? `<button type="button" onclick="triggerAdminRefreshStudentJobs()" ${publicFeedRefreshing ? 'disabled' : ''}
                  class="inline-flex items-center gap-1.5 self-start sm:self-auto min-h-[36px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition shrink-0">
                  <i data-lucide="refresh-cw" class="w-3.5 h-3.5 ${publicFeedRefreshing ? 'animate-spin' : ''}"></i>
                  <span>${publicFeedRefreshing ? 'Đang đồng bộ...' : 'Đồng bộ tin ngay'}</span>
                </button>`
              : ''
          }
        </div>

        ${publicFeedError ? `<div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">${esc(publicFeedError)}</div>` : ''}

        <!-- Compact 1-Line Quick Dropdowns (Region & Search live in the top pill bar) -->
        <div class="flex flex-wrap items-center gap-2">
          <select onchange="setLiveJobsFeedTier(this.value)" aria-label="Lọc theo tầng nguồn"
            class="flex-1 min-w-[140px] min-h-[36px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition ${liveFeedTierFilter ? 'border-blue-400 bg-blue-50 text-blue-800' : 'border-slate-200 bg-slate-50 hover:bg-white text-slate-700'}">
            <option value="0" ${!liveFeedTierFilter ? 'selected' : ''}>Tất cả tầng (${allItems.length})</option>
            <option value="2" ${liveFeedTierFilter === 2 ? 'selected' : ''}>Tầng 2 · Phổ thông (${tierCount2})</option>
            <option value="3" ${liveFeedTierFilter === 3 ? 'selected' : ''}>Tầng 3 · Thực tập/Kỹ năng (${tierCount3})</option>
            <option value="4" ${liveFeedTierFilter === 4 ? 'selected' : ''}>Tầng 4 · Chuỗi/Trường (${tierCount4})</option>
          </select>

          <select onchange="setLiveJobsTypeFilter(this.value)" aria-label="Lọc theo hình thức làm việc"
            class="flex-1 min-w-[130px] min-h-[36px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition ${liveFeedTypeFilter !== 'all' ? 'border-indigo-400 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-slate-50 hover:bg-white text-slate-700'}">
            <option value="all" ${liveFeedTypeFilter === 'all' ? 'selected' : ''}>Hình thức: Tất cả</option>
            <option value="parttime" ${liveFeedTypeFilter === 'parttime' ? 'selected' : ''}>Part-time</option>
            <option value="fulltime" ${liveFeedTypeFilter === 'fulltime' ? 'selected' : ''}>Full-time</option>
            <option value="remote" ${liveFeedTypeFilter === 'remote' ? 'selected' : ''}>Remote / Online</option>
          </select>

          <select onchange="setLiveJobsSalaryUnitFilter(this.value)" aria-label="Lọc theo kiểu trả lương"
            class="flex-1 min-w-[130px] min-h-[36px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition ${liveFeedSalaryUnitFilter !== 'all' ? 'border-emerald-400 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-slate-50 hover:bg-white text-slate-700'}">
            <option value="all" ${liveFeedSalaryUnitFilter === 'all' ? 'selected' : ''}>Kiểu lương: Tất cả</option>
            <option value="daily" ${liveFeedSalaryUnitFilter === 'daily' ? 'selected' : ''}>Lương giờ / ngày</option>
            <option value="monthly" ${liveFeedSalaryUnitFilter === 'monthly' ? 'selected' : ''}>Lương theo tháng</option>
          </select>

          <select onchange="setLiveJobsSourceFilter(this.value)" aria-label="Lọc theo nguồn dữ liệu"
            class="flex-1 min-w-[145px] min-h-[36px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition ${liveFeedSourceFilter !== 'all' ? 'border-amber-400 bg-amber-50 text-amber-900' : 'border-slate-200 bg-slate-50 hover:bg-white text-slate-700'}">
            <option value="all" ${liveFeedSourceFilter === 'all' ? 'selected' : ''}>Nguồn: Tất cả</option>
            ${sourceLegendItems
              .map(
                (s) =>
                  `<option value="${esc(s.label)}" ${liveFeedSourceFilter === s.label ? 'selected' : ''}>${esc(s.label)} (${s.count})</option>`
              )
              .join('')}
          </select>

          <select onchange="setLiveJobsFeedSort(this.value)" aria-label="Sắp xếp"
            class="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white text-xs font-semibold text-slate-700">
            <option value="newest" ${liveFeedSort === 'newest' ? 'selected' : ''}>Mới nhất</option>
            <option value="salary" ${liveFeedSort === 'salary' ? 'selected' : ''}>Có lương trước</option>
          </select>
          ${
            activeFilterCount > 0
              ? `<button type="button" onclick="resetLiveJobsFeedFilters()" title="Xóa toàn bộ bộ lọc"
                  class="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition shrink-0">
                  Xóa lọc (${activeFilterCount})
                </button>`
              : ''
          }
        </div>

        ${bodyHtml}
      </div>
      ${renderAdvancedFilterModalHtml(filtered.length)}
      ${renderJobDetailModalHtml()}`;
  }

  function renderStudentJobsView() {
    const container = document.getElementById('studentJobsModuleContainer');
    if (!container) return;
    syncSavedJobsFromCloudOnce();
    if (!publicFeedLoadedOnce && !publicFeedLoading) {
      loadPublicJobsFeed(false);
    }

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

    const totalLiveCount = Array.isArray(publicJobsFeed.items) ? publicJobsFeed.items.length : 0;
    const advCountTop = countAdvancedFiltersActive();

    container.innerHTML = `
      <div class="space-y-4">
        <!-- Modern Pill Search & Action Top Bar (inspired by Việc Làm Tốt, tailored to Kano Sinh Viên) -->
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3 sm:p-3.5">
          <div class="flex flex-col lg:flex-row lg:items-center gap-2.5">
            <!-- Left: Location Pill + Pill Search Input -->
            <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 min-w-0">
              <div class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-blue-400/80 bg-blue-50/40 text-slate-800 shrink-0">
                <i data-lucide="map-pin" class="w-4 h-4 text-blue-600 shrink-0"></i>
                <select onchange="setLiveJobsRegionFilter(this.value)"
                  aria-label="Chọn khu vực tìm việc"
                  class="bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer pr-1">
                  <option value="all" ${liveFeedRegionFilter === 'all' ? 'selected' : ''}>Toàn quốc</option>
                  <option value="hcm" ${liveFeedRegionFilter === 'hcm' ? 'selected' : ''}>Tp Hồ Chí Minh</option>
                  <option value="hn" ${liveFeedRegionFilter === 'hn' ? 'selected' : ''}>Hà Nội</option>
                </select>
              </div>

              <div class="flex items-center flex-1 min-w-0 rounded-full bg-slate-100/90 border border-slate-200/80 focus-within:bg-white focus-within:border-blue-500 pl-3.5 pr-1 py-1 transition">
                <i data-lucide="search" class="w-4 h-4 text-slate-400 shrink-0 mr-2"></i>
                <input id="studentJobsTopSearchInput" type="text" value="${esc(liveFeedSearch)}"
                  oninput="setLiveJobsFeedSearch(this.value)"
                  onkeydown="if(event.key==='Enter'){ setStudentJobsSubTab('feed'); }"
                  placeholder="Tìm việc làm, quán, quận, kỹ năng..."
                  class="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none" />
                ${
                  liveFeedSearch
                    ? `<button type="button" onclick="setLiveJobsFeedSearch('')" title="Xóa từ khóa"
                        class="px-2 text-slate-400 hover:text-slate-600 text-xs font-bold">✕</button>`
                    : ''
                }
                <button type="button" onclick="setStudentJobsSubTab('feed')" aria-label="Tìm việc làm"
                  class="w-8 h-8 rounded-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shrink-0 transition">
                  <i data-lucide="search" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>

            <!-- Right: Quick Icon & Pill Actions -->
            <div class="flex items-center gap-1.5 sm:gap-2 flex-wrap lg:flex-nowrap shrink-0">
              <button type="button" onclick="setStudentJobsSubTab('feed')" title="Bảng tin việc làm mới nhất"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold transition ${
                  activeJobsSubTab === 'feed'
                    ? 'bg-blue-50 text-blue-700 border-blue-300'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }">
                <i data-lucide="briefcase" class="w-3.5 h-3.5"></i>
                <span>Việc làm</span>
                <span class="text-[10px] font-extrabold tabular-nums opacity-80">(${totalLiveCount})</span>
              </button>

              <button type="button" onclick="setStudentJobsSubTab('saved')" title="Việc làm đã lưu"
                class="relative inline-flex items-center justify-center w-9 h-9 rounded-full border transition ${
                  activeJobsSubTab === 'saved'
                    ? 'bg-rose-50 text-rose-600 border-rose-300'
                    : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
                }">
                <i data-lucide="heart" class="w-4 h-4"></i>
                ${
                  savedJobs.length > 0
                    ? `<span class="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-extrabold flex items-center justify-center tabular-nums">${savedJobs.length}</span>`
                    : ''
                }
              </button>

              <button type="button" onclick="openAdvJobFilterModal()" title="Bộ lọc nâng cao"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold transition ${
                  advCountTop > 0
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }">
                <i data-lucide="sliders-horizontal" class="w-3.5 h-3.5"></i>
                <span>Lọc${advCountTop > 0 ? ` (${advCountTop})` : ''}</span>
              </button>

              <button type="button" onclick="setStudentJobsSubTab('tiers')" title="Bản đồ 4 Tầng nguồn tuyển dụng"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold transition ${
                  activeJobsSubTab === 'tiers'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }">
                <i data-lucide="layers" class="w-3.5 h-3.5"></i>
                <span>4 Tầng</span>
              </button>

              <button type="button" onclick="setStudentJobsSubTab('ai')"
                class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-extrabold transition shadow-xs ${
                  activeJobsSubTab === 'ai'
                    ? 'bg-indigo-700 text-white'
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                }">
                <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                <span>AI Soi tin</span>
              </button>
            </div>
          </div>
        </div>

        ${
          activeJobsSubTab === 'feed'
            ? renderLiveJobsFeedHtml()
            : activeJobsSubTab === 'ai'
            ? `<!-- AI Real Job URL + Unstructured Post Parser -->
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-4">
          <div>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 mb-1.5">
              <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
              AI xử lý dữ liệu tuyển dụng thực tế
            </span>
            <h3 class="text-base sm:text-lg font-bold text-slate-900">AI Bóc tách tin &amp; Soi dấu hiệu lừa đảo</h3>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">
              Dán <strong>link tin tuyển dụng thật</strong> (Chợ Tốt, TopCV, YBOX, trang tuyển dụng chuỗi...) hoặc <strong>copy nguyên bài đăng Facebook/Zalo</strong> — AI tự tách lương/ca/địa chỉ, chấm điểm an toàn và đối chiếu với <strong>Thời khóa biểu</strong> của bạn.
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
        </div>`
            : activeJobsSubTab === 'tiers'
            ? `<!-- 4-Tier Student Job Sources Map -->
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-4">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 class="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                <i data-lucide="layers" class="w-4 h-4 text-blue-600"></i>
                Bản đồ 4 Tầng Nguồn Tuyển Dụng Sinh Viên
              </h3>
              <p class="text-xs text-slate-500 mt-0.5">Nhập khu vực / tên trường để mở thẳng các nguồn tuyển dụng thật gần nơi trọ, sau đó dán link hoặc bài đăng vào AI để kiểm định.</p>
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
        </div>`
            : `<!-- Saved Jobs Tracker (Synced with Firebase RTDB) -->
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <i data-lucide="bookmark-check" class="w-4 h-4 text-emerald-600"></i>
              Danh sách tin việc làm đã lưu
              <span class="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-slate-100 text-slate-700 tabular-nums">${savedJobs.length}</span>
            </h3>
          </div>
          ${savedJobsHtml}
        </div>`
        }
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
    activeJobsSubTab = 'ai';
    renderStudentJobsView();
    const target = document.getElementById(tier === 1 ? 'studentJobRawInput' : 'studentJobUrlInput');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.focus();
    }
  };
  window.setStudentJobsSubTab = (tab) => {
    activeJobsSubTab = ['feed', 'ai', 'tiers', 'saved'].includes(tab) ? tab : 'feed';
    renderStudentJobsView();
  };
  window.setLiveJobsRegionFilter = (region) => {
    liveFeedRegionFilter = region || 'all';
    liveFeedPage = 1;
    activeJobsSubTab = 'feed';
    renderStudentJobsView();
  };
  window.setLiveJobsTypeFilter = (type) => {
    liveFeedTypeFilter = type || 'all';
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  window.setLiveJobsSalaryUnitFilter = (unit) => {
    liveFeedSalaryUnitFilter = unit || 'all';
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  window.setLiveJobsSourceFilter = (srcLabel) => {
    liveFeedSourceFilter = srcLabel || 'all';
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  window.setLiveJobsFeedSort = (sort) => {
    liveFeedSort = sort === 'salary' ? 'salary' : 'newest';
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  function clearAllAdvFiltersObj() {
    advFilters = {
      salaryMin: '',
      salaryMax: '',
      payTypes: [],
      workTypes: [],
      industry: '',
      experiences: [],
      gender: '',
      educations: [],
      urgentOnly: false,
      giftOnly: false,
      posterTypes: [],
    };
  }

  window.resetLiveJobsFeedFilters = () => {
    liveFeedTierFilter = 0;
    liveFeedRegionFilter = 'all';
    liveFeedTypeFilter = 'all';
    liveFeedSalaryUnitFilter = 'all';
    liveFeedSourceFilter = 'all';
    liveFeedSearch = '';
    liveFeedSort = 'newest';
    liveFeedPage = 1;
    clearAllAdvFiltersObj();
    renderStudentJobsView();
  };
  window.openAdvJobFilterModal = () => {
    activeJobsSubTab = 'feed';
    advFilterModalOpen = true;
    renderStudentJobsView();
  };
  window.closeAdvJobFilterModal = () => {
    advFilterModalOpen = false;
    renderStudentJobsView();
  };
  window.resetAdvJobFilters = () => {
    clearAllAdvFiltersObj();
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  window.setAdvJobSalaryBound = (field, val) => {
    advFilters[field] = String(val || '').replace(/[^\d]/g, '').slice(0, 12);
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  window.clearAdvJobFilter = (field) => {
    advFilters[field] = '';
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  window.toggleAdvJobArrayFilter = (field, value) => {
    const arr = Array.isArray(advFilters[field]) ? advFilters[field] : [];
    const idx = arr.indexOf(value);
    if (idx >= 0) arr.splice(idx, 1);
    else arr.push(value);
    advFilters[field] = arr;
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  window.setAdvJobIndustry = (val) => {
    advFilters.industry = String(val || '');
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  window.setAdvJobGender = (val) => {
    advFilters.gender = String(val || '');
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  window.toggleAdvJobBoolFilter = (field) => {
    advFilters[field] = !advFilters[field];
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  window.toggleAdvShowMoreIndustry = () => { advShowMoreIndustry = !advShowMoreIndustry; renderStudentJobsView(); };
  window.toggleAdvShowMoreWorkType = () => { advShowMoreWorkType = !advShowMoreWorkType; renderStudentJobsView(); };
  window.toggleAdvShowMoreExp = () => { advShowMoreExp = !advShowMoreExp; renderStudentJobsView(); };
  window.toggleAdvShowMoreEdu = () => { advShowMoreEdu = !advShowMoreEdu; renderStudentJobsView(); };
  window.goToLiveJobsPage = (page) => {
    liveFeedPage = Math.max(1, Number(page) || 1);
    renderStudentJobsView();
    const topEl = document.getElementById('studentJobsLiveFeedTop');
    if (topEl) topEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
  window.setLiveJobsFeedTier = (tier) => {
    liveFeedTierFilter = Number(tier) || 0;
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  window.setLiveJobsFeedSearch = (val) => {
    liveFeedSearch = String(val || '').slice(0, 80);
    liveFeedPage = 1;
    activeJobsSubTab = 'feed';
    renderStudentJobsView();
    const inp = document.getElementById('studentJobsTopSearchInput');
    if (inp) {
      inp.focus();
      try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (_) {}
    }
  };
  window.openLiveJobDetailModal = openLiveJobDetailModal;
  window.closeLiveJobDetailModal = () => {
    activeDetailJobId = '';
    activeDetailLoading = false;
    renderStudentJobsView();
  };
  window.pushLiveJobToKanban = (feedId) => {
    const item = (publicJobsFeed.items || []).find((x) => x.id === feedId);
    if (!item) return;
    pushJobDataToKanban(item, item.url || '');
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (activeDetailJobId) {
        activeDetailJobId = '';
        activeDetailLoading = false;
        renderStudentJobsView();
      } else if (advFilterModalOpen) {
        advFilterModalOpen = false;
        renderStudentJobsView();
      }
    }
  });
  window.triggerAdminRefreshStudentJobs = triggerAdminRefreshJobsFeed;
  window.inspectLiveJobWithAi = (feedId) => {
    const item = (publicJobsFeed.items || []).find((x) => x.id === feedId);
    if (!item) return;
    jobUrlInput = item.url || '';
    rawJobInput = `${item.title}\nĐơn vị: ${item.employer}\nKhu vực: ${item.location}\nLương: ${item.salaryText}\n${item.snippet || ''}`.trim();
    sourceTierHint = String(item.tier || '');
    activeJobsSubTab = 'ai';
    renderStudentJobsView();
    const ta = document.getElementById('studentJobUrlInput');
    if (ta) ta.scrollIntoView({ behavior: 'smooth', block: 'center' });
    analyzeStudentJobWithAi();
  };
  window.quickSaveLiveJob = (feedId) => {
    const item = (publicJobsFeed.items || []).find((x) => x.id === feedId);
    if (!item) return;
    const dup = savedJobs.find((x) => x.sourceUrl && item.url && x.sourceUrl === item.url);
    if (dup) {
      if (typeof showToast === 'function') showToast('Tin này đã có trong danh sách theo dõi rồi.');
      return;
    }
    savedJobs.unshift({
      id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: item.title,
      employer: item.employer,
      tier: Number(item.tier) || 2,
      jobType: item.jobType || 'Part-time',
      salaryText: item.salaryText || 'Xem chi tiết',
      location: item.location || 'Việt Nam',
      shifts: 'Xem chi tiết trong tin gốc',
      contact: '',
      sourceUrl: item.url || '',
      safetyScore: Number(item.tier) === 4 ? 92 : 78,
      safetyLevel: 'safe',
      scheduleSummary: '',
      status: 'watching',
      createdAt: Date.now(),
    });
    saveStudentJobsState();
    renderStudentJobsView();
    if (typeof showToast === 'function') showToast(`✅ Đã lưu "${item.title}" vào danh sách theo dõi!`);
  };

  loadStudentJobsState();
})();
