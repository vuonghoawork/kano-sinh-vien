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
  const JOBS_CV_PROFILE_KEY = 'kano_sv_cv_profile_v1';
  const JOBS_COMMENTS_KEY = 'kano_sv_job_comments_v1';
  const CAMPUS_ORIGIN_PRESETS = [
    { id: 'hutech_dbp', label: 'HUTECH Điện Biên Phủ (Bình Thạnh)', lat: 10.8018, lng: 106.7145 },
    { id: 'hutech_cnc', label: 'HUTECH Khu CNC (TP. Thủ Đức)', lat: 10.8552, lng: 106.7854 },
    { id: 'lang_dhqg', label: 'Làng ĐH Quốc Gia TP.HCM (Thủ Đức)', lat: 10.8780, lng: 106.8063 },
    { id: 'bk_hcm', label: 'ĐH Bách Khoa TP.HCM (Quận 10)', lat: 10.7721, lng: 106.6579 },
    { id: 'ueh_q3', label: 'ĐH Kinh Tế UEH (Quận 3)', lat: 10.7825, lng: 106.6946 },
    { id: 'bk_hn', label: 'ĐH Bách Khoa Hà Nội (Hai Bà Trưng)', lat: 21.0041, lng: 105.8431 },
    { id: 'vnu_hn', label: 'ĐH Quốc Gia Hà Nội (Cầu Giấy)', lat: 21.0378, lng: 105.7826 },
    { id: 'udn_dn', label: 'ĐH Đà Nẵng (Hải Châu)', lat: 16.0715, lng: 108.2145 },
  ];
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
  let liveFeedSort = 'newest'; // 'newest' | 'salary' | 'nearest'
  let liveFeedPage = 1;
  let liveFeedSearch = '';
  let liveFeedMaxDistanceKm = 0; // 0 = any, 2 | 5 | 10 | 15
  let userLocationState = { enabled: false, loading: false, lat: null, lng: null, label: '', presetId: '', error: '' };
  let groupScannerState = {
    rawText: '',
    minSalaryVnd: 0,
    maxDistanceKm: 0,
    hideScam: true,
    results: [], // parsed group posts
  };
  let cvBuilderState = {
    profile: {
      fullName: '',
      phone: '',
      email: '',
      schoolMajor: 'Sinh viên Đại học',
      yearGpa: 'Năm 2 · GPA 3.2/4.0',
      skills: 'Giao tiếp tốt, Tin học văn phòng, Làm việc nhóm, Đúng giờ, Chịu áp lực tốt',
      experience: 'Tham gia CLB sinh viên, hỗ trợ tổ chức sự kiện trường, từng làm bán thời gian phục vụ/bán hàng.',
      availability: 'Linh hoạt xoay ca theo Thời khóa biểu (trống chiều T2-T6 và cuối tuần).',
    },
    targetJob: null, // { id, title, employer, salaryText, location, snippet, fullDescription, jobType }
    aiTailoredSummary: '',
    aiLoading: false,
  };
  try {
    const savedCvRaw = localStorage.getItem(JOBS_CV_PROFILE_KEY);
    if (savedCvRaw) {
      const parsedCv = JSON.parse(savedCvRaw);
      if (parsedCv && typeof parsedCv === 'object') {
        cvBuilderState.profile = { ...cvBuilderState.profile, ...parsedCv };
      }
    }
  } catch (_) {}
  let activeDetailJobId = '';
  let activeDetailLoading = false;
  const jobDetailCache = new Map(); // { [listId]: detailObj }
  let jobCommentsMap = {}; // { [jobKey]: [{ id, author, text, createdAt }] }
  try {
    const rawCmt = localStorage.getItem(JOBS_COMMENTS_KEY);
    if (rawCmt) jobCommentsMap = JSON.parse(rawCmt) || {};
  } catch (_) {}

  function getJobCommentKey(item) {
    const raw = String(item?.url || item?.id || '').trim().toLowerCase();
    return raw.replace(/[^a-z0-9]/g, '').slice(-32) || 'job';
  }

  function getJobComments(item) {
    const k = getJobCommentKey(item);
    return Array.isArray(jobCommentsMap[k]) ? jobCommentsMap[k] : [];
  }

  function saveJobCommentsLocal() {
    try { localStorage.setItem(JOBS_COMMENTS_KEY, JSON.stringify(jobCommentsMap)); } catch (_) {}
  }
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
    if (/topdev/.test(low)) return { label: 'TOPDEV.VN', cls: 'bg-rose-50 text-rose-700 border-rose-200/80' };
    if (/topcv/.test(low)) return { label: 'TOPCV.VN', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' };
    if (/linkedin/.test(low)) return { label: 'LINKEDIN JOBS', cls: 'bg-sky-50 text-sky-800 border-sky-200/80' };
    if (/upwork/.test(low)) return { label: 'UPWORK (Freelance)', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200/80' };
    if (/vietnamworks/.test(low)) return { label: 'VIETNAMWORKS', cls: 'bg-blue-50 text-blue-800 border-blue-200/80' };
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
    if (liveFeedTierFilter) n++;
    if (liveFeedRegionFilter !== 'all') n++;
    if (liveFeedTypeFilter !== 'all') n++;
    if (liveFeedSalaryUnitFilter !== 'all') n++;
    if (liveFeedSourceFilter !== 'all') n++;
    if (liveFeedMaxDistanceKm > 0) n++;
    if (liveFeedSort !== 'newest') n++;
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

  const VN_LOCATION_CENTROIDS = [
    { re: /quận 1\b|q\.?\s*1\b|bến nghé|bến thành/i, lat: 10.7757, lng: 106.7004 },
    { re: /quận 3\b|q\.?\s*3\b/i, lat: 10.7844, lng: 106.6844 },
    { re: /quận 4\b|q\.?\s*4\b/i, lat: 10.7578, lng: 106.7013 },
    { re: /quận 5\b|q\.?\s*5\b/i, lat: 10.7540, lng: 106.6634 },
    { re: /quận 6\b|q\.?\s*6\b/i, lat: 10.7481, lng: 106.6352 },
    { re: /quận 7\b|q\.?\s*7\b|tân thuận|phú mỹ hưng/i, lat: 10.7340, lng: 106.7218 },
    { re: /quận 8\b|q\.?\s*8\b/i, lat: 10.7241, lng: 106.6286 },
    { re: /quận 10\b|q\.?\s*10\b/i, lat: 10.7746, lng: 106.6679 },
    { re: /quận 11\b|q\.?\s*11\b/i, lat: 10.7629, lng: 106.6500 },
    { re: /quận 12\b|q\.?\s*12\b/i, lat: 10.8672, lng: 106.6413 },
    { re: /bình thạnh/i, lat: 10.8106, lng: 106.7091 },
    { re: /thủ đức|quận 2\b|quận 9\b|thảo điền|linh trung/i, lat: 10.8494, lng: 106.7719 },
    { re: /phú nhuận/i, lat: 10.7992, lng: 106.6803 },
    { re: /tân bình/i, lat: 10.8015, lng: 106.6526 },
    { re: /tân phú/i, lat: 10.7901, lng: 106.6282 },
    { re: /gò vấp/i, lat: 10.8387, lng: 106.6653 },
    { re: /bình tân/i, lat: 10.7652, lng: 106.6038 },
    { re: /nhà bè/i, lat: 10.6953, lng: 106.7049 },
    { re: /bình chánh/i, lat: 10.6874, lng: 106.5939 },
    { re: /ba đình/i, lat: 21.0338, lng: 105.8142 },
    { re: /hoàn kiếm/i, lat: 21.0285, lng: 105.8542 },
    { re: /đống đa/i, lat: 21.0181, lng: 105.8299 },
    { re: /cầu giấy/i, lat: 21.0362, lng: 105.7906 },
    { re: /thanh xuân/i, lat: 20.9938, lng: 105.8114 },
    { re: /hai bà trưng/i, lat: 21.0059, lng: 105.8576 },
    { re: /hà đông/i, lat: 20.9714, lng: 105.7788 },
    { re: /hoàng mai/i, lat: 20.9756, lng: 105.8551 },
    { re: /long biên/i, lat: 21.0365, lng: 105.8938 },
    { re: /từ liêm|mỹ đình/i, lat: 21.0285, lng: 105.7647 },
    { re: /tây hồ/i, lat: 21.0686, lng: 105.8195 },
    { re: /hồ chí minh|tp\.?\s*hcm|sài gòn/i, lat: 10.7769, lng: 106.7009 },
    { re: /hà nội|ha noi/i, lat: 21.0278, lng: 105.8342 },
    { re: /đà nẵng|da nang/i, lat: 16.0544, lng: 108.2022 },
    { re: /cần thơ|can tho/i, lat: 10.0452, lng: 105.7469 },
    { re: /bình dương|dĩ an|thuận an/i, lat: 10.9032, lng: 106.7695 },
    { re: /biên hòa|đồng nai/i, lat: 10.9574, lng: 106.8427 },
  ];

  function haversineKm(lat1, lng1, lat2, lng2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function computeJobDistanceInfo(it) {
    if (!userLocationState.enabled || !Number.isFinite(userLocationState.lat) || !Number.isFinite(userLocationState.lng)) {
      return null;
    }
    let jLat = Number(it.lat);
    let jLng = Number(it.lng);
    let approx = false;
    if (!Number.isFinite(jLat) || !Number.isFinite(jLng) || (Math.abs(jLat) < 0.1 && Math.abs(jLng) < 0.1)) {
      const locText = `${it.address || ''} ${it.location || ''} ${it.title || ''}`;
      const hit = VN_LOCATION_CENTROIDS.find((c) => c.re.test(locText));
      if (!hit) return null;
      jLat = hit.lat;
      jLng = hit.lng;
      approx = true;
    }
    const km = haversineKm(userLocationState.lat, userLocationState.lng, jLat, jLng);
    const text = km < 1 ? `${Math.max(50, Math.round(km * 1000))} m` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
    return { km, approx, label: `${approx ? '~' : ''}${text}` };
  }

  function toggleUserLocationForJobs() {
    if (userLocationState.enabled) {
      userLocationState = { enabled: false, loading: false, lat: null, lng: null, error: '' };
      if (liveFeedSort === 'nearest') liveFeedSort = 'newest';
      renderStudentJobsView();
      return;
    }
    if (!navigator.geolocation) {
      userLocationState.error = 'Trình duyệt không hỗ trợ định vị GPS.';
      renderStudentJobsView();
      return;
    }
    userLocationState.loading = true;
    userLocationState.error = '';
    renderStudentJobsView();
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        userLocationState = {
          enabled: true,
          loading: false,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          error: '',
        };
        liveFeedRegionFilter = 'all';
        liveFeedSort = 'nearest';
        liveFeedPage = 1;
        activeJobsSubTab = 'feed';
        renderStudentJobsView();
        if (typeof showToast === 'function') {
          showToast('📍 Đã bật vị trí hiện tại — đang ưu tiên hiển thị việc làm gần bạn nhất!');
        }
      },
      () => {
        userLocationState = {
          enabled: false,
          loading: false,
          lat: null,
          lng: null,
          error: 'Bạn đã từ chối quyền vị trí hoặc thiết bị không lấy được GPS.',
        };
        renderStudentJobsView();
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 180_000 }
    );
  }

  function setCampusOriginForJobs(presetId) {
    if (!presetId) {
      userLocationState = { enabled: false, loading: false, lat: null, lng: null, label: '', presetId: '', error: '' };
      liveFeedMaxDistanceKm = 0;
      if (liveFeedSort === 'nearest') liveFeedSort = 'newest';
      renderStudentJobsView();
      return;
    }
    if (presetId === 'gps') {
      userLocationState.enabled = false;
      toggleUserLocationForJobs();
      return;
    }
    const found = CAMPUS_ORIGIN_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    userLocationState = {
      enabled: true,
      loading: false,
      lat: found.lat,
      lng: found.lng,
      label: found.label,
      presetId: found.id,
      error: '',
    };
    liveFeedRegionFilter = 'all';
    liveFeedSort = 'nearest';
    liveFeedPage = 1;
    renderStudentJobsView();
    if (typeof showToast === 'function') {
      showToast(`📍 Đã đặt mốc tìm việc tại: ${found.label}`);
    }
  }

  function parseGroupPostsBatch(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return [];
    const blocks = text
      .split(/\n\s*---+\s*\n|\n{2,}/)
      .map((b) => b.trim())
      .filter((b) => b.length >= 15);

    return blocks.map((block, idx) => {
      const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const title = (lines[0] || 'Tin tuyển dụng hội nhóm').replace(/^[\[\(⭐🔥⚡📢🎯👉\s]+/, '').slice(0, 95);
      const low = block.toLowerCase();

      // Detect salary
      const salMatch = block.match(/(\d+(?:[.,]\d+)?\s*(?:[-–~]\s*\d+(?:[.,]\d+)?)?\s*(?:k|nghìn|ngàn|triệu|tr|đ|vnđ)\s*(?:\/\s*(?:giờ|h|tiếng|ca|buổi|ngày|tháng|tuần))?)/i);
      const salaryText = salMatch ? salMatch[1].trim() : 'Thương lượng';
      const salRange = extractClientSalaryRangeVnd({ salaryText });

      // Detect contact phone / Zalo
      const phoneMatch = block.match(/(?:0|\+84)(?:\d[\s.\-]?){8,10}\d/);
      const contact = phoneMatch ? phoneMatch[0].replace(/[\s.\-]/g, '') : '';

      // Detect shifts
      const shiftMatch = block.match(/(?:ca\s*(?:sáng|chiều|tối|đêm|gãy|xoay|linh hoạt)[^.\n,]{0,40}|\d{1,2}h\d{0,2}\s*[-–]\s*\d{1,2}h\d{0,2})/i);
      const shifts = shiftMatch ? shiftMatch[0].trim() : 'Xoay ca / Liên hệ';

      // Detect location
      const locLine = lines.find((l) => /(?:địa chỉ|đ\/c|khu vực|quận|q\.\s*\d|thủ đức|bình thạnh|gò vấp|tân bình|phú nhuận|cầu giấy|đống đa|hai bà trưng|hải châu)/i.test(l));
      const location = locLine
        ? locLine.replace(/^(?:địa chỉ|đ\/c|khu vực|làm tại)\s*:?\s*/i, '').trim().slice(0, 80)
        : 'Khu vực trường / Xem bài đăng';

      // Detect employer / shop
      const empMatch = block.match(/(?:quán|cửa hàng|shop|công ty|nhà hàng|trà sữa|coffee|cafe|cà phê|trung tâm)\s+([^\n,.;]{2,35})/i);
      const employer = empMatch ? empMatch[0].trim() : 'Tin hội nhóm FB/Zalo';

      // Scam detection rules
      const scamFlags = [];
      if (/đóng phí|thu phí|cọc\s*(?:đồng phục|thẻ|hồ sơ|trước)|phí giữ chỗ/i.test(low)) scamFlags.push('Yêu cầu đóng phí/đặt cọc trước');
      if (/việc nhẹ lương cao|không cần kinh nghiệm.*(?:500k|1 triệu|2 triệu)\s*\/\s*ngày|gõ captcha|tương tác đơn hàng|chuyển khoản nhận hoa hồng/i.test(low)) scamFlags.push('Dấu hiệu việc nhẹ lương cao / nhiệm vụ online');
      if (/inbox zalo nhận việc ngay.*(?:500k|800k|1tr)\/ngày/i.test(low)) scamFlags.push('Mức lương bất thường so với việc phổ thông');
      const isScamSuspect = scamFlags.length > 0;

      const jobType = /full[\s-]?time|toàn thời gian/i.test(low)
        ? 'Full-time'
        : /remote|online|tại nhà/i.test(low)
        ? 'Remote'
        : 'Part-time';

      return {
        id: `grp_${Date.now()}_${idx}`,
        title,
        employer,
        salaryText,
        salaryMinVnd: salRange.min,
        salaryMaxVnd: salRange.max,
        location,
        address: location,
        shifts,
        contact,
        jobType,
        tier: 1,
        source: 'Hội nhóm FB/Zalo',
        snippet: block.slice(0, 260),
        fullDescription: block,
        isScamSuspect,
        scamFlags,
      };
    });
  }

  function renderGroupScannerSubTabHtml() {
    const allParsed = groupScannerState.results || [];
    const minSal = Math.max(0, Number(groupScannerState.minSalaryVnd) || 0);
    const maxKm = Math.max(0, Number(groupScannerState.maxDistanceKm) || 0);

    const passed = [];
    let blockedScam = 0;
    let blockedFilter = 0;

    allParsed.forEach((it) => {
      if (groupScannerState.hideScam && it.isScamSuspect) {
        blockedScam += 1;
        return;
      }
      if (minSal > 0) {
        const val = it.salaryMaxVnd || it.salaryMinVnd || 0;
        if (val <= 0 || val < minSal) {
          blockedFilter += 1;
          return;
        }
      }
      const dist = computeJobDistanceInfo(it);
      if (maxKm > 0 && userLocationState.enabled) {
        if (!dist || dist.km > maxKm) {
          blockedFilter += 1;
          return;
        }
      }
      passed.push({ ...it, dist });
    });

    if (userLocationState.enabled) {
      passed.sort((a, b) => (a.dist ? a.dist.km : 9999) - (b.dist ? b.dist.km : 9999));
    }

    return `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 mb-1.5">
              <i data-lucide="radar" class="w-3.5 h-3.5"></i>
              Bộ lọc tự động quét tin Hội nhóm Facebook &amp; Zalo
            </span>
            <h3 class="text-base sm:text-lg font-bold text-slate-900">Quét hàng loạt tin hội nhóm · Lọc lương · Khoảng cách từ Trường/Trọ</h3>
            <p class="text-xs text-slate-500 mt-0.5">Copy nhiều bài đăng từ nhóm Facebook/Zalo (cách nhau bằng dòng trống hoặc <code>---</code>) → tự động lọc theo lương tối thiểu, bán kính từ trường/trọ và loại tin có dấu hiệu lừa đảo.</p>
          </div>
        </div>

        <!-- Auto Filter Criteria Bar -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
          <label class="space-y-1">
            <span class="text-[11px] font-bold text-slate-600">Mốc Trường / Trọ</span>
            <select onchange="setCampusOriginForJobs(this.value)" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white font-semibold text-slate-800">
              <option value="" ${!userLocationState.enabled ? 'selected' : ''}>Chưa chọn mốc</option>
              <option value="gps" ${userLocationState.enabled && !userLocationState.presetId ? 'selected' : ''}>📍 Vị trí GPS hiện tại</option>
              ${CAMPUS_ORIGIN_PRESETS.map((p) => `<option value="${p.id}" ${userLocationState.presetId === p.id ? 'selected' : ''}>🏫 ${esc(p.label)}</option>`).join('')}
            </select>
          </label>
          <label class="space-y-1">
            <span class="text-[11px] font-bold text-slate-600">Lương tối thiểu (VNĐ)</span>
            <input id="sjScannerMinSalary" type="number" min="0" step="5000" value="${groupScannerState.minSalaryVnd || ''}"
              onchange="setGroupScannerFilter('minSalaryVnd', this.value)"
              placeholder="VD: 25000 (giờ) hoặc 3000000"
              class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white font-bold text-slate-800" />
          </label>
          <label class="space-y-1">
            <span class="text-[11px] font-bold text-slate-600">Khoảng cách tối đa</span>
            <select onchange="setGroupScannerFilter('maxDistanceKm', this.value)" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white font-semibold text-slate-800">
              <option value="0" ${maxKm === 0 ? 'selected' : ''}>Mọi khoảng cách</option>
              <option value="2" ${maxKm === 2 ? 'selected' : ''}>≤ 2 km quanh trường/trọ</option>
              <option value="5" ${maxKm === 5 ? 'selected' : ''}>≤ 5 km quanh trường/trọ</option>
              <option value="10" ${maxKm === 10 ? 'selected' : ''}>≤ 10 km</option>
              <option value="15" ${maxKm === 15 ? 'selected' : ''}>≤ 15 km</option>
            </select>
          </label>
          <label class="flex items-center gap-2 pt-4 cursor-pointer font-bold text-slate-700">
            <input type="checkbox" ${groupScannerState.hideScam ? 'checked' : ''} onchange="setGroupScannerFilter('hideScam', this.checked)" class="w-4 h-4 rounded text-blue-600" />
            <span>Tự loại tin nghi lừa đảo</span>
          </label>
        </div>

        <textarea id="sjGroupScannerTextarea" rows="5"
          placeholder="Dán nhiều bài đăng tuyển dụng từ hội nhóm Facebook/Zalo vào đây (cách nhau bằng 1 dòng trống hoặc dấu ---)..."
          class="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 text-xs text-slate-800 focus:outline-none">${esc(groupScannerState.rawText)}</textarea>

        <div class="flex flex-wrap items-center gap-2">
          <button type="button" onclick="runGroupPostsScanner()"
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition">
            <i data-lucide="radar" class="w-3.5 h-3.5"></i> Quét &amp; Lọc tự động
          </button>
          <button type="button" onclick="fillSampleGroupPosts()"
            class="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold transition">
            Dán mẫu 4 tin hội nhóm để thử
          </button>
          ${
            allParsed.length > 0
              ? `<span class="text-xs font-semibold text-slate-600 ml-auto">
                  Quét: <strong>${allParsed.length}</strong> tin · Đạt lọc: <strong class="text-emerald-700">${passed.length}</strong> · Chặn lừa đảo: <strong class="text-rose-600">${blockedScam}</strong> · Không đạt lương/km: <strong>${blockedFilter}</strong>
                </span>`
              : ''
          }
        </div>

        ${
          passed.length > 0
            ? `<div class="sj-cards-grid pt-1">
                ${passed
                  .map(
                    (it) => `
                  <article class="sj-job-card p-4 rounded-2xl bg-white border border-slate-200 border-l-amber-500 flex flex-col justify-between gap-3">
                    <div class="space-y-2">
                      <div class="flex items-start justify-between gap-2">
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">Hội nhóm</span>
                          <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600">${esc(it.jobType)}</span>
                          ${it.dist ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">📍 Cách ${esc(it.dist.label)}</span>` : ''}
                          ${it.isScamSuspect ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-100 text-rose-700">⚠️ Cảnh báo</span>` : `<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700">✓ Sạch</span>`}
                        </div>
                        <span class="shrink-0 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">${esc(it.salaryText)}</span>
                      </div>
                      <h4 class="text-sm font-extrabold text-slate-900 leading-snug">${esc(it.title)}</h4>
                      <div class="text-[11px] text-slate-600 space-y-0.5">
                        <div>🏢 ${esc(it.employer)} · 📍 ${esc(it.location)}</div>
                        <div>⏰ Ca: ${esc(it.shifts)}${it.contact ? ` · 📞 ${esc(it.contact)}` : ''}</div>
                      </div>
                      ${it.scamFlags.length ? `<div class="p-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700 font-semibold">⚠️ ${esc(it.scamFlags.join('; '))}</div>` : ''}
                    </div>
                    <div class="pt-2 border-t border-slate-100 flex items-center gap-1.5 flex-wrap">
                      <button type="button" onclick="openTailoredCvForGroupJob('${it.id}')"
                        class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition">
                        <i data-lucide="file-badge" class="w-3.5 h-3.5"></i> Tạo CV khớp vị trí
                      </button>
                      <button type="button" onclick="saveScannedGroupJob('${it.id}')"
                        class="px-2.5 py-1.5 rounded-xl bg-white hover:bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-bold">Lưu tin</button>
                      <button type="button" onclick="pushScannedGroupJobToKanban('${it.id}')"
                        class="px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold">Đẩy Kanban</button>
                    </div>
                  </article>`
                  )
                  .join('')}
              </div>`
            : allParsed.length > 0
            ? `<div class="p-5 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">Không có tin nào đạt điều kiện lương/khoảng cách hiện tại. Hãy nới rộng mức lương tối thiểu hoặc khoảng cách tối đa.</div>`
            : ''
        }
      </div>`;
  }

  function computeCvMatchData(profile, job) {
    const userSkills = String(profile.skills || '')
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const jdText = `${job?.title || ''} ${job?.jobType || ''} ${job?.snippet || ''} ${job?.fullDescription || ''}`.toLowerCase();

    const keywordCatalog = [
      { label: 'Giao tiếp khách hàng', re: /giao tiếp|phục vụ|bán hàng|tư vấn|cskh|nhà hàng|quán/ },
      { label: 'Pha chế / F&B', re: /pha chế|barista|cà phê|coffee|trà sữa|bếp|f&b/ },
      { label: 'Thu ngân / Tính toán', re: /thu ngân|tính tiền|pos|kế toán|kiểm kho/ },
      { label: 'Tin học văn phòng', re: /excel|word|văn phòng|hành chính|nhập liệu|báo cáo/ },
      { label: 'Marketing / Content / Thiết kế', re: /marketing|content|tiktok|facebook|canva|design|thiết kế|video|seo/ },
      { label: 'Lập trình / CNTT', re: /developer|software|it\b|lập trình|web|react|java|python|sql|data|tester|qa/ },
      { label: 'Tiếng Anh', re: /tiếng anh|english|ielts|toeic|giao tiếp nước ngoài/ },
      { label: 'Làm việc theo ca / Đúng giờ', re: /xoay ca|theo ca|part[\s-]?time|đúng giờ|linh hoạt|cuối tuần/ },
      { label: 'Làm việc nhóm / Chịu áp lực', re: /nhóm|team|nhiệt tình|nhanh nhẹn|chịu áp lực|trách nhiệm/ },
    ];

    const jdKeywords = keywordCatalog.filter((k) => k.re.test(jdText)).map((k) => k.label);
    const matched = [];
    const suggested = [];
    const userSkillLow = `${profile.skills || ''} ${profile.experience || ''} ${profile.availability || ''}`.toLowerCase();

    jdKeywords.forEach((kw) => {
      const cat = keywordCatalog.find((k) => k.label === kw);
      if (cat && cat.re.test(userSkillLow)) matched.push(kw);
      else suggested.push(kw);
    });

    const matchPct = jdKeywords.length > 0 ? Math.min(98, Math.max(55, Math.round((matched.length / jdKeywords.length) * 100))) : 80;
    const autoSummary = job
      ? `Sinh viên năng động (${profile.schoolMajor || 'Đại học'}), mong muốn ứng tuyển vị trí "${job.title}" tại ${job.employer || 'Quý đơn vị'}. Sẵn sàng làm việc ${job.jobType || 'linh hoạt'} (${profile.availability || 'theo ca'}), phát huy thế mạnh ${matched.slice(0, 3).join(', ') || userSkills.slice(0, 3).join(', ') || 'nhanh nhẹn, trung thực và có trách nhiệm'} để đóng góp hiệu quả ngay từ tuần đầu tiên.`
      : `Sinh viên năng động (${profile.schoolMajor || 'Đại học'}), tìm kiếm cơ hội việc làm phù hợp để tích lũy kinh nghiệm thực tế và phát triển kỹ năng chuyên môn.`;

    return { userSkills, jdKeywords, matched, suggested, matchPct, autoSummary };
  }

  function renderCvBuilderSubTabHtml() {
    const p = cvBuilderState.profile;
    const job = cvBuilderState.targetJob || (publicJobsFeed.items && publicJobsFeed.items[0]) || null;
    const match = computeCvMatchData(p, job);
    const summaryText = cvBuilderState.aiTailoredSummary || match.autoSummary;
    const feedChoices = (publicJobsFeed.items || []).slice(0, 30);

    return `
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 mb-1.5">
              <i data-lucide="file-badge" class="w-3.5 h-3.5"></i>
              Tự động tạo CV khớp từng vị trí tuyển dụng
            </span>
            <h3 class="text-base sm:text-lg font-bold text-slate-900">Tạo CV Sinh Viên chuẩn A4 khớp JD trong 1 chạm</h3>
            <p class="text-xs text-slate-500 mt-0.5">Lưu hồ sơ gốc 1 lần — chọn bất kỳ tin tuyển dụng nào (từ Bảng tin hoặc Hội nhóm) để tự động căn chỉnh mục tiêu, từ khóa kỹ năng &amp; xuất PDF chuẩn A4.</p>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <button type="button" onclick="upgradeTailoredCvWithAi()" ${cvBuilderState.aiLoading ? 'disabled' : ''}
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition">
              <i data-lucide="sparkles" class="w-3.5 h-3.5 ${cvBuilderState.aiLoading ? 'animate-spin' : ''}"></i>
              <span>${cvBuilderState.aiLoading ? 'AI đang tinh chỉnh...' : 'Nâng cấp lời văn AI'}</span>
            </button>
            <button type="button" onclick="exportTailoredCvPdf()"
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition">
              <i data-lucide="printer" class="w-3.5 h-3.5"></i>
              <span>Xuất / In PDF (A4)</span>
            </button>
            <button type="button" onclick="copyTailoredCvText()"
              class="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold transition">
              Copy CV Text
            </button>
          </div>
        </div>

        <div class="stk-grid-2">
          <!-- Left: Student Base Profile + Target Job Picker -->
          <div class="space-y-3 text-xs">
            <div class="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2">
              <div class="font-extrabold text-blue-900">1. Vị trí đang tạo CV khớp</div>
              <select onchange="selectCvTargetJobById(this.value)" class="w-full px-2.5 py-2 rounded-xl border border-blue-200 bg-white text-xs font-bold text-slate-800">
                ${job && !feedChoices.some((x) => x.id === job.id) ? `<option value="${esc(job.id)}" selected>★ ${esc(job.title)} — ${esc(job.employer)}</option>` : ''}
                ${feedChoices
                  .map((x) => `<option value="${esc(x.id)}" ${job && job.id === x.id ? 'selected' : ''}>${esc(x.title)} — ${esc(x.employer)}</option>`)
                  .join('')}
              </select>
              <div class="flex flex-wrap items-center gap-2 text-[11px]">
                <span class="px-2 py-0.5 rounded-md bg-emerald-600 text-white font-extrabold">Độ khớp ước tính: ${match.matchPct}%</span>
                ${match.matched.length ? `<span class="text-emerald-800 font-semibold">Khớp: ${esc(match.matched.join(', '))}</span>` : ''}
              </div>
              ${
                match.suggested.length
                  ? `<div class="text-[11px] text-amber-800">💡 Từ khóa JD nên bổ sung vào Kỹ năng: <strong>${esc(match.suggested.join(', '))}</strong></div>`
                  : ''
              }
            </div>

            <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
              <div class="font-extrabold text-slate-900">2. Hồ sơ gốc của bạn (tự lưu trên máy)</div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="text" value="${esc(p.fullName)}" onchange="updateCvProfileField('fullName', this.value)" placeholder="Họ và tên đầy đủ"
                  class="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white font-semibold" />
                <input type="text" value="${esc(p.phone)}" onchange="updateCvProfileField('phone', this.value)" placeholder="Số điện thoại / Zalo"
                  class="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white" />
                <input type="email" value="${esc(p.email)}" onchange="updateCvProfileField('email', this.value)" placeholder="Email liên hệ"
                  class="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white" />
                <input type="text" value="${esc(p.schoolMajor)}" onchange="updateCvProfileField('schoolMajor', this.value)" placeholder="Trường &amp; Chuyên ngành"
                  class="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white" />
              </div>
              <input type="text" value="${esc(p.yearGpa)}" onchange="updateCvProfileField('yearGpa', this.value)" placeholder="Năm học · GPA / Thành tích"
                class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white" />
              <textarea rows="2" onchange="updateCvProfileField('skills', this.value)" placeholder="Kỹ năng nổi bật (cách nhau bằng dấu phẩy)"
                class="w-full p-2.5 rounded-xl border border-slate-200 bg-white">${esc(p.skills)}</textarea>
              <textarea rows="2" onchange="updateCvProfileField('experience', this.value)" placeholder="Kinh nghiệm làm thêm / Hoạt động CLB / Dự án môn học"
                class="w-full p-2.5 rounded-xl border border-slate-200 bg-white">${esc(p.experience)}</textarea>
              <input type="text" value="${esc(p.availability)}" onchange="updateCvProfileField('availability', this.value)" placeholder="Lịch rảnh / Ca làm có thể nhận theo TKB"
                class="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white" />
            </div>
          </div>

          <!-- Right: Live A4 Tailored CV Preview -->
          <div id="sjCvPreviewPaper" class="p-5 rounded-2xl bg-white border-2 border-slate-200 shadow-sm space-y-4 text-xs text-slate-800">
            <div class="pb-3 border-b-2 border-slate-900 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <div class="text-lg font-extrabold text-slate-900 uppercase tracking-tight">${esc(p.fullName || 'NGUYỄN VĂN A (NHẬP TÊN BẠN)')}</div>
                <div class="text-xs font-bold text-blue-700 mt-0.5">Ứng tuyển: ${esc(job?.title || 'Vị trí sinh viên')}</div>
              </div>
              <div class="text-[11px] text-slate-600 sm:text-right space-y-0.5">
                <div>📞 ${esc(p.phone || '09xx xxx xxx')}</div>
                <div>✉️ ${esc(p.email || 'sinhvien@email.com')}</div>
              </div>
            </div>

            <div class="space-y-1">
              <div class="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">Mục tiêu nghề nghiệp (Khớp vị trí)</div>
              <p class="leading-relaxed text-slate-700 whitespace-pre-line">${esc(summaryText)}</p>
            </div>

            <div class="space-y-1">
              <div class="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">Học vấn</div>
              <div class="font-bold text-slate-900">${esc(p.schoolMajor)}</div>
              <div class="text-slate-600">${esc(p.yearGpa)}</div>
            </div>

            <div class="space-y-1.5">
              <div class="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">Kỹ năng nổi bật</div>
              <div class="flex flex-wrap gap-1.5">
                ${match.userSkills
                  .map((sk) => `<span class="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-800">${esc(sk)}</span>`)
                  .join('')}
              </div>
            </div>

            <div class="space-y-1">
              <div class="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">Kinh nghiệm &amp; Hoạt động</div>
              <p class="leading-relaxed text-slate-700 whitespace-pre-line">${esc(p.experience)}</p>
            </div>

            <div class="space-y-1 pt-2 border-t border-slate-100">
              <div class="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">Thời gian làm việc sẵn sàng (Khớp TKB)</div>
              <div class="text-slate-700 font-semibold">${esc(p.availability)}</div>
            </div>
          </div>
        </div>
      </div>`;
  }

  function exportTailoredCvPdf() {
    const paper = document.getElementById('sjCvPreviewPaper');
    if (!paper) return;
    const win = window.open('', '_blank', 'width=860,height=980');
    if (!win) {
      if (typeof showToast === 'function') showToast('Trình duyệt đang chặn popup in PDF — hãy cho phép popup để xuất PDF.');
      return;
    }
    win.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>CV - ${esc(cvBuilderState.profile.fullName || 'Sinh viên')}</title>
      <style>
        body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;padding:28px;color:#0f172a;background:#fff;line-height:1.55;}
        .sheet{max-width:740px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;padding:28px;}
        @media print{body{padding:0;}.sheet{border:none;padding:0;}}
      </style></head><body><div class="sheet">${paper.innerHTML}</div>
      <script>window.onload=function(){setTimeout(function(){window.print();},250);};</script></body></html>`);
    win.document.close();
  }

  function extractChototListId(item) {
    if (item?.adListId) return String(item.adListId).replace(/[^\d]/g, '');
    const m = String(item?.url || '').match(/vieclamtot\.com\/viec-lam\/(\d+)\.htm/i);
    return m ? m[1] : '';
  }

  let jdDescExpanded = false;

  async function openLiveJobDetailModal(feedId) {
    const item = (publicJobsFeed.items || []).find((x) => x.id === feedId);
    if (!item) return;
    activeDetailJobId = feedId;
    activeDetailLoading = false;
    jdDescExpanded = false;
    if (typeof window.kanoPushBackState === 'function') window.kanoPushBackState('job_detail');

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
      if (activeDetailJobId === feedId) {
        renderStudentJobsView();
        const modalBody = document.getElementById('jobDetailModalBody');
        if (modalBody) modalBody.scrollTop = 0;
      }
      return;
    }
    renderStudentJobsView();
    const modalBody = document.getElementById('jobDetailModalBody');
    if (modalBody) modalBody.scrollTop = 0;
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
    const isNoReqVal = (val) => {
      const t = String(val || '').trim();
      if (!t || t === '-' || t === '—' || t === 'N/A') return true;
      return /^(không yêu cầu|khong yeu cau|không cần|không bắt buộc|không đòi hỏi|chưa yêu cầu|không giới hạn|tất cả|bất kỳ|none|no requirement)/i.test(t);
    };

    const education = liveDetail?.education || '';
    const experience = liveDetail?.experience || '';

    const topSpecItems = [
      { icon: 'wallet', label: 'HT trả lương', value: payType },
      { icon: 'graduation-cap', label: 'Học vấn', value: education },
      { icon: 'award', label: 'Kinh nghiệm', value: experience },
    ].filter((x) => !isNoReqVal(x.value));

    const rawSpecs =
      liveDetail?.specs && liveDetail.specs.length
        ? liveDetail.specs
        : [
            { label: 'Loại công việc', value: item.jobType || 'Part-time' },
            { label: 'Hình thức trả lương', value: payType },
            { label: 'Khu vực', value: item.location || 'Việt Nam' },
            { label: 'Tầng nguồn', value: `Tầng ${item.tier}` },
            { label: 'Nguồn cung cấp', value: srcMeta.label },
          ];
    const getJobSpecIcon = (label) => {
      const l = String(label || '').toLowerCase();
      if (/lương|trả|thu nhập|thưởng/.test(l)) return 'wallet';
      if (/loại công việc|hình thức làm|ca làm|toàn thời|bán thời/.test(l)) return 'briefcase';
      if (/ngành|nghề|vị trí|chức vụ|lĩnh vực/.test(l)) return 'layers';
      if (/số lượng|chỉ tiêu|tuyển/.test(l)) return 'users';
      if (/tuổi/.test(l)) return 'calendar-range';
      if (/giới tính/.test(l)) return 'user-round';
      if (/học vấn|bằng cấp|trình độ/.test(l)) return 'graduation-cap';
      if (/kinh nghiệm/.test(l)) return 'award';
      if (/khu vực|địa điểm|quận|tỉnh|thành phố|nơi làm/.test(l)) return 'map-pin';
      if (/quyền lợi|phúc lợi|bảo hiểm|quà/.test(l)) return 'gift';
      if (/thời gian|hạn|ngày|giờ/.test(l)) return 'clock';
      if (/nguồn|tầng|công ty|đăng bởi/.test(l)) return 'building-2';
      return 'sliders-horizontal';
    };

    const specs = rawSpecs.filter((sp) => sp && !isNoReqVal(sp.value));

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
      `<div class="jd-mini-grid">
        ${list
          .map((j) => {
            const jInit = String(j.employer || 'SV').replace(/[^a-zA-ZÀ-ỹ0-9]/g, '').slice(0, 2).toUpperCase() || 'SV';
            const jSaved = Boolean(j.url && savedJobs.some((x) => x.sourceUrl === j.url));
            const jRel = formatRelativeJobDate(j.postedAt);
            return `
            <div class="sj-flat-card p-3 flex flex-col justify-between gap-2 transition">
              <button type="button" onclick="openLiveJobDetailModal('${j.id}')" class="flex items-start gap-2.5 text-left min-w-0">
                ${
                  j.logo
                    ? `<img src="${esc(j.logo)}" alt="" style="width:42px;height:42px;object-fit:cover;" class="rounded-lg border border-slate-200 bg-white shrink-0" onerror="this.style.display='none'" />`
                    : `<div style="width:42px;height:42px;" class="rounded-lg bg-slate-100 border border-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center shrink-0">${esc(jInit)}</div>`
                }
                <div class="min-w-0 flex-1 space-y-0.5">
                  <div class="text-xs font-bold text-slate-900 line-clamp-2 leading-snug">${esc(j.title)}</div>
                  <div class="text-[11px] text-slate-500 truncate">${esc(j.employer)}</div>
                  <div class="text-xs font-bold text-slate-900 tabular-nums">${esc(j.salaryText || 'Thương lượng')}</div>
                  <div class="text-[10px] text-slate-500 truncate inline-flex items-center gap-1"><i data-lucide="map-pin" class="w-3 h-3 shrink-0"></i><span>${esc(j.location)}</span></div>
                </div>
              </button>
              <div class="flex items-center justify-between pt-1.5 border-t border-slate-100 text-[10px] text-slate-500">
                <span>${esc(jRel || `Tầng ${j.tier}`)}</span>
                <button type="button" onclick="quickSaveLiveJob('${j.id}')" title="${jSaved ? 'Bỏ lưu' : 'Lưu bài'}"
                  class="inline-flex items-center justify-center w-7 h-7 rounded-full hover:bg-slate-100 transition ${jSaved ? 'text-slate-900' : 'text-slate-400'}">
                  <i data-lucide="bookmark" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>`;
          })
          .join('')}
      </div>`;

    const initials = employer.replace(/[^a-zA-ZÀ-ỹ0-9]/g, '').slice(0, 2).toUpperCase() || 'SV';
    const detailDist = computeJobDistanceInfo(item);
    const phoneMatch = String(fullDesc || '').match(/(?:0|\+84)(?:\d[\s.\-]?){8,10}\d/);
    const detectedPhone = phoneMatch ? phoneMatch[0].replace(/[\s.\-]/g, '') : '';
    const maskedPhone = detectedPhone ? `${detectedPhone.slice(0, 6)}****` : '';
    const quickChatChips = [
      `Em chào anh/chị, em muốn ứng tuyển vị trí "${title}" ạ.`,
      `Cho em hỏi vị trí "${title}" có hỗ trợ xoay ca theo lịch học sinh viên không ạ?`,
      `Anh/chị cho em hỏi thêm về thời gian làm việc và quyền lợi của vị trí này ạ.`,
    ];

    return `
      <div class="fixed inset-0 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
        style="z-index: 95;"
        onclick="if(event.target===this) closeLiveJobDetailModal()">
        <div class="modal-sheet job-detail-modal-card bg-slate-50 rounded-2xl border border-slate-200 flex flex-col overflow-hidden">
          <!-- Sticky Top Breadcrumb + Monochrome Linear Close Controls -->
          <div class="bg-white border-b border-slate-200 shrink-0">
            <div class="px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0 flex-1">
                <button type="button" onclick="closeLiveJobDetailModal()" aria-label="Quay lại danh sách việc làm"
                  class="sj-flat-btn !px-3 !py-1.5 shrink-0">
                  <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
                  <span>Quay lại</span>
                </button>
                <div class="flex items-center gap-1.5 text-[11px] text-slate-500 min-w-0 truncate">
                  <span class="hidden sm:inline font-medium text-slate-600 shrink-0">Việc làm sinh viên</span>
                  <span class="hidden sm:inline text-slate-300">/</span>
                  <span class="hidden sm:inline shrink-0">Tầng ${item.tier}</span>
                  <span class="hidden sm:inline text-slate-300">/</span>
                  <span class="truncate font-semibold text-slate-900">${esc(title)}</span>
                </div>
              </div>
              <button type="button" onclick="closeLiveJobDetailModal()" aria-label="Đóng chi tiết việc làm"
                class="sj-flat-btn !px-3 !py-1.5 shrink-0">
                <span>Đóng</span>
                <i data-lucide="x" class="w-3.5 h-3.5"></i>
              </button>
            </div>
            <div class="px-4 flex items-center gap-5 border-t border-slate-100 text-xs font-semibold text-slate-500 overflow-x-auto">
              ${images.length > 0 ? `<button type="button" onclick="scrollJobDetailSection('jdSecImages')" class="py-2.5 border-b-2 border-transparent hover:border-slate-900 hover:text-slate-900 whitespace-nowrap transition">Hình ảnh</button>` : ''}
              <button type="button" onclick="scrollJobDetailSection('jdSecDesc')" class="py-2.5 border-b-2 border-slate-900 text-slate-900 whitespace-nowrap transition">Mô tả &amp; Quyền lợi</button>
              ${specs.length > 0 ? `<button type="button" onclick="scrollJobDetailSection('jdSecSpecs')" class="py-2.5 border-b-2 border-transparent hover:border-slate-900 hover:text-slate-900 whitespace-nowrap transition">Đặc điểm công việc</button>` : ''}
              <button type="button" onclick="scrollJobDetailSection('jdSecComments')" class="py-2.5 border-b-2 border-transparent hover:border-slate-900 hover:text-slate-900 whitespace-nowrap transition">Bình luận (${getJobComments(item).length})</button>
              ${similarJobs.length > 0 ? `<button type="button" onclick="scrollJobDetailSection('jdSecSimilar')" class="py-2.5 border-b-2 border-transparent hover:border-slate-900 hover:text-slate-900 whitespace-nowrap transition">Việc làm tương tự</button>` : ''}
            </div>
          </div>

          <!-- Scrollable Content -->
          <div id="jobDetailModalBody" class="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4">
            <!-- Hero Summary Card (Flat & Minimalist Light Mode) -->
            <div class="sj-flat-card p-4 sm:p-5 space-y-4">
              <div class="flex items-start gap-3.5">
                ${
                  logo
                    ? `<img src="${esc(logo)}" alt="" style="width:60px;height:60px;object-fit:cover;" class="rounded-xl border border-slate-200 bg-white shrink-0" onerror="this.style.display='none'" />`
                    : `<div style="width:60px;height:60px;" class="rounded-xl bg-slate-100 border border-slate-200 text-slate-900 font-bold text-base flex items-center justify-center shrink-0">${esc(initials)}</div>`
                }
                <div class="min-w-0 flex-1 space-y-1.5">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    ${isUrgent ? `<span class="sj-mono-pill-strong"><i data-lucide="zap" class="w-3 h-3"></i><span>Tuyển gấp</span></span>` : ''}
                    ${isPartner ? `<span class="sj-mono-pill"><i data-lucide="shield-check" class="w-3 h-3"></i><span>Đối tác</span></span>` : ''}
                    <span class="sj-mono-pill">${esc(srcMeta.label)}</span>
                    ${detailDist ? `<span class="sj-mono-pill"><i data-lucide="map-pin" class="w-3 h-3"></i><span>Cách ${esc(detailDist.label)}</span></span>` : ''}
                  </div>
                  <h2 class="text-base sm:text-lg font-bold text-slate-900 leading-snug">${esc(title)}</h2>
                  <div class="text-xs sm:text-sm font-medium text-slate-500 inline-flex items-center gap-1.5">
                    <i data-lucide="building-2" class="w-3.5 h-3.5 text-slate-400"></i>
                    <span>${esc(employer)}</span>
                  </div>
                  <div class="flex items-center gap-2 flex-wrap pt-0.5">
                    <span class="text-base sm:text-lg font-extrabold text-slate-900 tabular-nums">${esc(salaryText)}</span>
                    ${hasExplicitSalary(salaryText) ? `<span class="sj-mono-pill"><i data-lucide="banknote" class="w-3 h-3"></i><span>Lương rõ ràng</span></span>` : ''}
                  </div>
                  <div class="text-xs text-slate-600 flex items-start gap-1.5">
                    <i data-lucide="map-pin" class="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5"></i>
                    <span>${esc(address)}</span>
                  </div>
                  ${relTime ? `<div class="text-[11px] text-slate-400 inline-flex items-center gap-1"><i data-lucide="clock" class="w-3 h-3"></i><span>${esc(relTime)} · Tầng ${item.tier}</span></div>` : ''}
                </div>
              </div>

              <!-- Dynamic Flat Spec Strip (Hides 'Không yêu cầu' items) -->
              ${
                topSpecItems.length > 0
                  ? `<div class="jd-spec-strip p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs" style="grid-template-columns:repeat(${topSpecItems.length},minmax(0,1fr));">
                      ${topSpecItems
                        .map(
                          (sp) => `
                        <div>
                          <div class="text-[11px] text-slate-500 flex items-center gap-1.5"><i data-lucide="${sp.icon}" class="w-3.5 h-3.5 text-slate-500"></i><span>${esc(sp.label)}</span></div>
                          <div class="font-bold text-slate-900 mt-1 truncate" title="${esc(sp.value)}">${esc(sp.value)}</div>
                        </div>`
                        )
                        .join('')}
                    </div>`
                  : ''
              }

              <!-- Monochrome Flat Pill Action Row -->
              <div class="flex flex-wrap items-center gap-2">
                <button type="button" onclick="quickSaveLiveJob('${item.id}')"
                  title="${isSaved ? 'Bấm để bỏ lưu bài này' : 'Lưu bài vào danh sách theo dõi'}"
                  class="${isSaved ? 'sj-flat-btn-primary' : 'sj-flat-btn'}">
                  <i data-lucide="bookmark" class="w-4 h-4"></i>
                  <span>${isSaved ? 'Đã lưu' : 'Lưu bài'}</span>
                </button>
                <button type="button" onclick="shareLiveJobItem('${item.id}')"
                  title="Chia sẻ tin tuyển dụng"
                  class="sj-flat-btn !px-3">
                  <i data-lucide="share-2" class="w-4 h-4"></i>
                  <span>Chia sẻ</span>
                </button>
                ${
                  detectedPhone
                    ? `<button type="button" onclick="copyJobDetailText('${esc(detectedPhone)}', 'Đã sao chép SĐT liên hệ: ${esc(detectedPhone)}')"
                        class="sj-flat-btn">
                        <i data-lucide="phone" class="w-4 h-4"></i>
                        <span>Hiện số ${esc(maskedPhone)}</span>
                      </button>`
                    : ''
                }
                <button type="button" onclick="closeLiveJobDetailModal(); openTailoredCvForLiveJob('${item.id}')"
                  class="sj-flat-btn">
                  <i data-lucide="file-text" class="w-4 h-4"></i>
                  <span>Tạo CV khớp tin</span>
                </button>
                <a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer"
                  class="sj-flat-btn-primary flex-1"
                  style="min-width:180px;">
                  <i data-lucide="arrow-up-right" class="w-4 h-4"></i>
                  <span>Ứng tuyển</span>
                </a>
              </div>
            </div>

            <!-- 2-Column Main Detail Body -->
            <div class="job-detail-body-grid">
              <div class="space-y-4 min-w-0">
                ${
                  images.length > 0
                    ? `<div id="jdSecImages" class="sj-flat-card p-4 space-y-2.5">
                        <h3 class="text-sm font-bold text-slate-900">Hình ảnh</h3>
                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          ${images
                            .map(
                              (imgUrl) => `
                              <a href="${esc(imgUrl)}" target="_blank" rel="noopener noreferrer" class="block overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                                <img src="${esc(imgUrl)}" alt="Hình ảnh công việc" class="w-full h-24 object-cover transition" loading="lazy" />
                              </a>`
                            )
                            .join('')}
                        </div>
                      </div>`
                    : ''
                }

                <!-- Description & Benefits -->
                <div id="jdSecDesc" class="sj-flat-card p-4 sm:p-5 space-y-3">
                  <div id="jdSecDescHeader" class="flex items-center justify-between gap-2">
                    <h3 class="text-sm font-bold text-slate-900">Mô tả công việc &amp; Quyền lợi</h3>
                    ${activeDetailLoading ? `<span class="text-[11px] font-medium text-slate-500">Đang tải chi tiết...</span>` : ''}
                  </div>
                  <div class="kano-clamp-wrap">
                    <div id="jdSecDescBody" class="space-y-3">
                      <div class="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line break-words">${esc(fullDesc)}</div>

                      ${
                        detectedPhone
                          ? `<div class="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-slate-50 border border-slate-200 text-xs">
                              <i data-lucide="phone" class="w-3.5 h-3.5 text-slate-500"></i>
                              <span class="text-slate-600">SĐT Liên hệ: <strong class="text-slate-900">${esc(maskedPhone)}</strong></span>
                              <button type="button" onclick="copyJobDetailText('${esc(detectedPhone)}', 'Đã sao chép SĐT: ${esc(detectedPhone)}')"
                                class="text-slate-900 underline font-bold">Hiện &amp; copy</button>
                            </div>`
                          : ''
                      }

                      ${
                        item.requirement && !isNoReqVal(item.requirement)
                          ? `<div class="pt-3 border-t border-slate-100 space-y-1.5">
                              <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">Yêu cầu ứng viên</h4>
                              <div class="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line break-words">${esc(item.requirement)}</div>
                            </div>`
                          : ''
                      }

                      ${
                        Array.isArray(item.benefits) && item.benefits.length > 0
                          ? `<div class="pt-3 border-t border-slate-100 space-y-1.5">
                              <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">Phúc lợi nổi bật</h4>
                              <ul class="space-y-1 text-xs sm:text-sm text-slate-700" style="list-style:disc;padding-left:1.25rem;">
                                ${item.benefits.map((b) => `<li>${esc(b)}</li>`).join('')}
                              </ul>
                            </div>`
                          : ''
                      }

                      ${
                        Array.isArray(item.skills) && item.skills.length > 0
                          ? `<div class="pt-3 border-t border-slate-100 space-y-1.5">
                              <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">Kỹ năng liên quan</h4>
                              <div class="flex flex-wrap gap-1.5">
                                ${item.skills.map((s) => `<span class="sj-mono-pill">${esc(s)}</span>`).join('')}
                              </div>
                            </div>`
                          : ''
                      }
                    </div>
                    <div id="jdSecDescFade" class="kano-clamp-fade hidden"></div>
                  </div>
                  <button type="button" id="jdSecDescExpandBtn" onclick="toggleJdDescExpand()" class="kano-expand-toggle-btn hidden">
                    <span>Xem thêm</span>
                    <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
                  </button>
                </div>

                <!-- Job Specifications Grid (Icon-first Flat Minimalist, Hides 'Không yêu cầu') -->
                ${
                  specs.length > 0
                    ? `<div id="jdSecSpecs" class="sj-flat-card p-4 sm:p-5 space-y-3">
                        <div class="flex items-center justify-between gap-2">
                          <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                            <i data-lucide="sliders-horizontal" class="w-4 h-4 text-slate-500"></i>
                            <span>Đặc điểm công việc</span>
                          </h3>
                          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 tabular-nums">${specs.length} tiêu chí</span>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          ${specs
                            .map(
                              (sp) => `
                              <div class="jd-spec-item">
                                <span class="jd-spec-icon">
                                  <i data-lucide="${getJobSpecIcon(sp.label)}" class="w-4 h-4"></i>
                                </span>
                                <div class="min-w-0 flex-1">
                                  <div class="text-[11px] text-slate-500 truncate">${esc(sp.label)}</div>
                                  <div class="font-bold text-slate-900 mt-0.5 leading-snug break-words">${esc(sp.value)}</div>
                                </div>
                              </div>`
                            )
                            .join('')}
                        </div>
                      </div>`
                    : ''
                }
              </div>

              <!-- Right Sidebar Info (Sticky Flat Monochrome Cards) -->
              <div class="jd-right-sticky space-y-4 min-w-0">
                <div class="sj-flat-card p-4 space-y-3">
                  <div class="flex items-center gap-2.5">
                    ${
                      logo
                        ? `<img src="${esc(logo)}" alt="" class="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0" onerror="this.style.display='none'" />`
                        : `<div class="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 text-slate-900 font-bold text-xs flex items-center justify-center shrink-0">${esc(initials)}</div>`
                    }
                    <div class="min-w-0">
                      <div class="text-[11px] text-slate-500">Đăng bởi: <strong class="text-slate-900">${esc(employer)}</strong></div>
                      <div class="text-[11px] text-slate-500 mt-0.5 inline-flex items-center gap-1">
                        <i data-lucide="${isPartner ? 'shield-check' : item.posterType === 'company' ? 'building-2' : 'user'}" class="w-3 h-3"></i>
                        <span>${isPartner ? 'Đối tác xác thực' : item.posterType === 'company' ? 'Công ty' : 'Cá nhân'} · ${esc(srcMeta.label)}</span>
                      </div>
                    </div>
                  </div>
                  <div class="pt-2.5 border-t border-slate-100 space-y-2">
                    <div class="text-[11px] font-semibold text-slate-500">Chat nhanh (bấm để copy gửi NTD):</div>
                    <div class="flex flex-wrap gap-1.5">
                      ${quickChatChips
                        .map(
                          (msg, idx) => `
                          <button type="button" onclick="copyJobDetailText('${esc(msg)}', 'Đã copy mẫu tin nhắn ứng tuyển!')"
                            class="sj-mono-pill hover:border-slate-400 hover:text-slate-900 transition">
                            <i data-lucide="message-square" class="w-3 h-3"></i>
                            <span>${idx === 0 ? 'Ứng tuyển vị trí này' : idx === 1 ? 'Hỏi xoay ca sinh viên' : 'Hỏi thời gian & quyền lợi'}</span>
                          </button>`
                        )
                        .join('')}
                    </div>
                  </div>
                </div>

                <div id="jdSecAssistantCard" class="sj-flat-card p-4 space-y-3">
                  <div class="space-y-1">
                    <div class="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <i data-lucide="sparkles" class="w-3.5 h-3.5 text-slate-700"></i>
                      <span>Trợ lý ứng tuyển Kano</span>
                    </div>
                    <p class="text-[11px] text-slate-500 leading-relaxed">
                      Chuẩn bị CV khớp vị trí, kiểm tra độ an toàn và đối chiếu ca làm với <strong>Thời khóa biểu</strong> trước khi liên hệ.
                    </p>
                  </div>
                  <div class="space-y-2">
                    <button type="button" onclick="closeLiveJobDetailModal(); openTailoredCvForLiveJob('${item.id}')"
                      class="sj-flat-btn-primary w-full">
                      <i data-lucide="file-text" class="w-3.5 h-3.5"></i>
                      <span>Tạo CV khớp vị trí này</span>
                    </button>
                    <button type="button" onclick="closeLiveJobDetailModal(); inspectLiveJobWithAi('${item.id}')"
                      class="sj-flat-btn w-full">
                      <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                      <span>AI soi an toàn &amp; khớp TKB</span>
                    </button>
                    <button type="button" onclick="pushLiveJobToKanban('${item.id}')"
                      class="sj-flat-btn w-full">
                      <i data-lucide="kanban-square" class="w-3.5 h-3.5"></i>
                      <span>Đẩy vào Kanban theo dõi</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Student Comments & Reviews Section -->
            <div id="jdSecComments" class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                  <i data-lucide="message-circle" class="w-4 h-4 text-blue-600"></i>
                  <span>Bình luận &amp; Đánh giá sinh viên (${getJobComments(item).length})</span>
                </h3>
                <span class="text-[11px] text-slate-400">Chia sẻ trải nghiệm phỏng vấn / ca làm</span>
              </div>
              <div class="flex items-center gap-2">
                <input id="jdCommentInput" type="text" placeholder="Viết bình luận, hỏi ca làm hoặc review quán/công ty này..."
                  onkeydown="if(event.key==='Enter'){ event.preventDefault(); submitJobDetailComment('${item.id}'); }"
                  class="flex-1 min-h-[38px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 text-xs text-slate-800 focus:outline-none" />
                <button type="button" onclick="submitJobDetailComment('${item.id}')"
                  class="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0 transition">Gửi</button>
              </div>
              ${
                getJobComments(item).length > 0
                  ? `<div class="space-y-2 pt-1">
                      ${getJobComments(item)
                        .map(
                          (c) => `
                        <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-1">
                          <div class="flex items-center justify-between gap-2">
                            <strong class="text-slate-800">${esc(c.author)}</strong>
                            <span class="text-[10px] text-slate-400">${new Date(c.createdAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</span>
                          </div>
                          <div class="text-slate-700 leading-relaxed">${esc(c.text)}</div>
                        </div>`
                        )
                        .join('')}
                    </div>`
                  : `<div class="text-xs text-slate-400 italic">Chưa có bình luận nào cho tin này — hãy là sinh viên đầu tiên chia sẻ nhé!</div>`
              }
            </div>

            ${
              sameEmployerJobs.length > 0
                ? `<div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
                    <h3 class="text-sm font-extrabold text-slate-900">Việc làm khác của ${esc(employer)}</h3>
                    ${renderMiniJobGrid(sameEmployerJobs)}
                  </div>`
                : ''
            }

            ${
              similarJobs.length > 0
                ? `<div id="jdSecSimilar" class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
                    <h3 class="text-sm font-extrabold text-slate-900">Việc làm tương tự</h3>
                    ${renderMiniJobGrid(similarJobs)}
                  </div>`
                : ''
            }
          </div>
        </div>
      </div>`;
  }

  function renderAdvancedFilterModalHtml(matchCount, meta = {}) {
    if (!advFilterModalOpen) return '';
    const allCount = Number(meta.allCount) || 0;
    const tierCount2 = Number(meta.tierCount2) || 0;
    const tierCount3 = Number(meta.tierCount3) || 0;
    const tierCount4 = Number(meta.tierCount4) || 0;
    const sourceLegendItems = Array.isArray(meta.sourceLegendItems) ? meta.sourceLegendItems : [];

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
    if (liveFeedRegionFilter !== 'all') {
      const regLabels = { hcm: 'TP.HCM', hn: 'Hà Nội', dn: 'Đà Nẵng', remote: 'Remote / Online' };
      activeChips.push({ label: regLabels[liveFeedRegionFilter] || liveFeedRegionFilter, clear: `setLiveJobsRegionFilter('all')` });
    }
    if (liveFeedMaxDistanceKm > 0) activeChips.push({ label: `≤ ${liveFeedMaxDistanceKm} km`, clear: `setLiveJobsMaxDistance(0)` });
    if (liveFeedTierFilter) activeChips.push({ label: `Tầng ${liveFeedTierFilter}`, clear: `setLiveJobsFeedTier(0)` });
    if (liveFeedTypeFilter !== 'all') {
      const typeLabels = { parttime: 'Part-time', fulltime: 'Full-time', remote: 'Remote / Online' };
      activeChips.push({ label: typeLabels[liveFeedTypeFilter] || liveFeedTypeFilter, clear: `setLiveJobsTypeFilter('all')` });
    }
    if (liveFeedSalaryUnitFilter !== 'all') {
      activeChips.push({ label: liveFeedSalaryUnitFilter === 'daily' ? 'Lương giờ / ngày' : 'Lương theo tháng', clear: `setLiveJobsSalaryUnitFilter('all')` });
    }
    if (liveFeedSourceFilter !== 'all') activeChips.push({ label: liveFeedSourceFilter, clear: `setLiveJobsSourceFilter('all')` });
    if (liveFeedSort !== 'newest') {
      activeChips.push({ label: liveFeedSort === 'nearest' ? 'Gần nhất' : 'Có lương trước', clear: `setLiveJobsFeedSort('newest')` });
    }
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
          <div id="advJobFilterModalBody" class="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
            <!-- Section 0: Sắp xếp · Vị trí · Nguồn · Hình thức nhanh -->
            <div class="space-y-3">
              <div class="text-xs font-extrabold uppercase tracking-wider text-slate-400">Sắp xếp, Vị trí &amp; Nguồn tin</div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label class="space-y-1">
                  <span class="font-bold text-slate-700">Sắp xếp kết quả</span>
                  <select onchange="setLiveJobsFeedSort(this.value)"
                    class="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-800">
                    <option value="newest" ${liveFeedSort === 'newest' ? 'selected' : ''}>Mới nhất</option>
                    <option value="nearest" ${liveFeedSort === 'nearest' ? 'selected' : ''}>Gần vị trí hiện tại nhất</option>
                    <option value="salary" ${liveFeedSort === 'salary' ? 'selected' : ''}>Có lương cao trước</option>
                  </select>
                </label>

                <label class="space-y-1">
                  <span class="font-bold text-slate-700">Khu vực</span>
                  <select onchange="setLiveJobsRegionFilter(this.value)"
                    class="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-800">
                    <option value="all" ${liveFeedRegionFilter === 'all' ? 'selected' : ''}>Toàn quốc</option>
                    <option value="hcm" ${liveFeedRegionFilter === 'hcm' ? 'selected' : ''}>Tp Hồ Chí Minh</option>
                    <option value="hn" ${liveFeedRegionFilter === 'hn' ? 'selected' : ''}>Hà Nội</option>
                    <option value="dn" ${liveFeedRegionFilter === 'dn' ? 'selected' : ''}>Đà Nẵng</option>
                    <option value="remote" ${liveFeedRegionFilter === 'remote' ? 'selected' : ''}>Remote / Online</option>
                  </select>
                </label>

                <label class="space-y-1">
                  <span class="font-bold text-slate-700">Mốc Trường / Nơi trọ</span>
                  <select onchange="setCampusOriginForJobs(this.value)"
                    class="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-800">
                    <option value="" ${!userLocationState.enabled ? 'selected' : ''}>Chưa chọn mốc</option>
                    <option value="gps" ${userLocationState.enabled && !userLocationState.presetId ? 'selected' : ''}>📍 Vị trí GPS hiện tại</option>
                    ${CAMPUS_ORIGIN_PRESETS.map((p) => `<option value="${p.id}" ${userLocationState.presetId === p.id ? 'selected' : ''}>🏫 ${esc(p.label)}</option>`).join('')}
                  </select>
                </label>

                <label class="space-y-1">
                  <span class="font-bold text-slate-700">Khoảng cách tối đa</span>
                  <select onchange="setLiveJobsMaxDistance(this.value)"
                    class="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-800">
                    <option value="0" ${liveFeedMaxDistanceKm === 0 ? 'selected' : ''}>Mọi khoảng cách</option>
                    <option value="2" ${liveFeedMaxDistanceKm === 2 ? 'selected' : ''}>≤ 2 km từ trường/trọ</option>
                    <option value="5" ${liveFeedMaxDistanceKm === 5 ? 'selected' : ''}>≤ 5 km từ trường/trọ</option>
                    <option value="10" ${liveFeedMaxDistanceKm === 10 ? 'selected' : ''}>≤ 10 km</option>
                    <option value="15" ${liveFeedMaxDistanceKm === 15 ? 'selected' : ''}>≤ 15 km</option>
                  </select>
                </label>

                <label class="space-y-1">
                  <span class="font-bold text-slate-700">Tầng nguồn tuyển dụng</span>
                  <select onchange="setLiveJobsFeedTier(this.value)"
                    class="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-800">
                    <option value="0" ${!liveFeedTierFilter ? 'selected' : ''}>Tất cả tầng (${allCount})</option>
                    <option value="2" ${liveFeedTierFilter === 2 ? 'selected' : ''}>Tầng 2 · Phổ thông (${tierCount2})</option>
                    <option value="3" ${liveFeedTierFilter === 3 ? 'selected' : ''}>Tầng 3 · Thực tập/Kỹ năng (${tierCount3})</option>
                    <option value="4" ${liveFeedTierFilter === 4 ? 'selected' : ''}>Tầng 4 · Chuỗi/Trường (${tierCount4})</option>
                  </select>
                </label>

                <label class="space-y-1">
                  <span class="font-bold text-slate-700">Nguồn dữ liệu</span>
                  <select onchange="setLiveJobsSourceFilter(this.value)"
                    class="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-800">
                    <option value="all" ${liveFeedSourceFilter === 'all' ? 'selected' : ''}>Tất cả nguồn</option>
                    ${sourceLegendItems
                      .map((s) => `<option value="${esc(s.label)}" ${liveFeedSourceFilter === s.label ? 'selected' : ''}>${esc(s.label)} (${s.count})</option>`)
                      .join('')}
                  </select>
                </label>

                <label class="space-y-1">
                  <span class="font-bold text-slate-700">Hình thức làm việc</span>
                  <select onchange="setLiveJobsTypeFilter(this.value)"
                    class="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-800">
                    <option value="all" ${liveFeedTypeFilter === 'all' ? 'selected' : ''}>Tất cả hình thức</option>
                    <option value="parttime" ${liveFeedTypeFilter === 'parttime' ? 'selected' : ''}>Part-time</option>
                    <option value="fulltime" ${liveFeedTypeFilter === 'fulltime' ? 'selected' : ''}>Full-time</option>
                    <option value="remote" ${liveFeedTypeFilter === 'remote' ? 'selected' : ''}>Remote / Online</option>
                  </select>
                </label>

                <label class="space-y-1">
                  <span class="font-bold text-slate-700">Kiểu trả lương nhanh</span>
                  <select onchange="setLiveJobsSalaryUnitFilter(this.value)"
                    class="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-800">
                    <option value="all" ${liveFeedSalaryUnitFilter === 'all' ? 'selected' : ''}>Tất cả kiểu lương</option>
                    <option value="daily" ${liveFeedSalaryUnitFilter === 'daily' ? 'selected' : ''}>Lương giờ / ngày</option>
                    <option value="monthly" ${liveFeedSalaryUnitFilter === 'monthly' ? 'selected' : ''}>Lương theo tháng</option>
                  </select>
                </label>
              </div>
            </div>

            <!-- Section 1: Mức lương -->
            <div class="space-y-3 pt-3 border-t border-slate-200">
              <div class="text-xs font-extrabold uppercase tracking-wider text-slate-400">Mức lương</div>
              <div class="space-y-2">
                <div class="text-sm font-bold text-slate-900">Lương (VNĐ)</div>
                <div class="flex items-center gap-2">
                  <div class="relative flex-1">
                    <input type="number" min="0" step="50000" value="${esc(advFilters.salaryMin)}"
                      onchange="setAdvJobSalaryBound('salaryMin', this.value)"
                      placeholder="Lương tối thiểu"
                      style="padding-right: 1.75rem;"
                      class="w-full min-h-[40px] pl-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:border-blue-500 focus:outline-none" />
                    <span class="absolute top-1/2 -translate-y-1/2 text-xs text-slate-400" style="right: 0.65rem;">đ</span>
                  </div>
                  <span class="text-slate-400 font-bold">-</span>
                  <div class="relative flex-1">
                    <input type="number" min="0" step="50000" value="${esc(advFilters.salaryMax)}"
                      onchange="setAdvJobSalaryBound('salaryMax', this.value)"
                      placeholder="Lương tối đa"
                      style="padding-right: 1.75rem;"
                      class="w-full min-h-[40px] pl-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:border-blue-500 focus:outline-none" />
                    <span class="absolute top-1/2 -translate-y-1/2 text-xs text-slate-400" style="right: 0.65rem;">đ</span>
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
        if (liveFeedRegionFilter === 'hn' && !/hà nội|cầu giấy|đống đa|thanh xuân|hà đông|hai bà trưng|ba đình|hoàng mai|long biên|tây hồ|từ liêm/i.test(`${it.location || ''} ${it.title || ''}`)) return false;
        if (liveFeedRegionFilter === 'dn' && !/đà nẵng|da nang|hải châu|sơn trà|liên chiểu|thanh khê|ngũ hành sơn|cẩm lệ/i.test(`${it.location || ''} ${it.title || ''}`)) return false;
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
        if (liveFeedMaxDistanceKm > 0 && userLocationState.enabled) {
          const dist = computeJobDistanceInfo(it);
          if (!dist || dist.km > liveFeedMaxDistanceKm) return false;
        }
        if (!matchesAdvancedJobFilters(it)) return false;
        return true;
      })
      .sort((a, b) => {
        if (liveFeedSort === 'nearest' && userLocationState.enabled) {
          const da = computeJobDistanceInfo(a);
          const db = computeJobDistanceInfo(b);
          const ka = da ? da.km : 999999;
          const kb = db ? db.km : 999999;
          if (Math.abs(ka - kb) > 0.05) return ka - kb;
        }
        if (liveFeedSort === 'salary') {
          const sa = hasExplicitSalary(a.salaryText) ? 1 : 0;
          const sb = hasExplicitSalary(b.salaryText) ? 1 : 0;
          if (sa !== sb) return sb - sa;
          if (sa === 1) {
            const ra = extractClientSalaryRangeVnd(a).max || 0;
            const rb = extractClientSalaryRangeVnd(b).max || 0;
            if (ra !== rb) return rb - ra;
          }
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
    const activeFilterCount = advActiveCount + (q ? 1 : 0);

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
        <div class="sj-cards-grid">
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
              const distInfo = computeJobDistanceInfo(it);
              return `
                <article class="sj-flat-card p-4 transition flex flex-col justify-between gap-3">
                  <div class="space-y-2">
                    <div class="flex items-start justify-between gap-2">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="sj-mono-pill">Tầng ${it.tier}</span>
                        <span class="sj-mono-pill">${esc(it.jobType || 'Part-time')}</span>
                        <span class="sj-mono-pill" title="Nguồn cung cấp tin tuyển dụng">${esc(srcMeta.label)}</span>
                        ${distInfo ? `<span class="sj-mono-pill tabular-nums"><i data-lucide="map-pin" class="w-3 h-3"></i><span>Cách ${esc(distInfo.label)}</span></span>` : ''}
                        ${relTime ? `<span class="text-[10px] font-medium text-slate-400">· ${esc(relTime)}</span>` : ''}
                      </div>
                      <span class="shrink-0 tabular-nums ${explicitSal ? 'sj-mono-pill-strong' : 'sj-mono-pill'}">${esc(it.salaryText || 'Thương lượng')}</span>
                    </div>

                    <h4 class="text-sm font-bold text-slate-900 leading-snug">
                      <button type="button" onclick="openLiveJobDetailModal('${it.id}')" class="text-left hover:underline">${esc(it.title)}</button>
                    </h4>

                    <div class="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                      <span class="inline-flex items-center gap-1 min-w-0 font-medium text-slate-700">
                        <i data-lucide="building-2" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i>
                        <span class="truncate sj-trunc-200">${esc(it.employer)}</span>
                      </span>
                      <span class="inline-flex items-center gap-1 min-w-0 text-slate-500">
                        <i data-lucide="map-pin" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i>
                        <span class="truncate sj-trunc-200">${esc(it.location)}</span>
                      </span>
                    </div>

                    ${it.snippet ? `<p class="text-xs text-slate-500 leading-relaxed line-clamp-2">${esc(it.snippet)}</p>` : ''}
                  </div>

                  <div class="sj-card-action-bar">
                    <button type="button" onclick="openLiveJobDetailModal('${it.id}')" class="sj-card-action-btn" title="Xem chi tiết công việc">
                      <i data-lucide="file-text" class="w-4 h-4"></i>
                      <span>Chi tiết</span>
                    </button>
                    <button type="button" onclick="openLiveJobComments('${it.id}')" class="sj-card-action-btn" title="Xem & viết bình luận">
                      <i data-lucide="message-circle" class="w-4 h-4"></i>
                      <span>Bình luận${getJobComments(it).length ? ` (${getJobComments(it).length})` : ''}</span>
                    </button>
                    <button type="button" onclick="shareLiveJobItem('${it.id}')" class="sj-card-action-btn" title="Chia sẻ tin tuyển dụng">
                      <i data-lucide="share-2" class="w-4 h-4"></i>
                      <span>Chia sẻ</span>
                    </button>
                    <button type="button" onclick="quickSaveLiveJob('${it.id}')" data-saved="${isSaved}" class="sj-card-action-btn"
                      title="${isSaved ? 'Bấm để bỏ lưu bài này' : 'Lưu bài vào danh sách theo dõi'}">
                      <i data-lucide="bookmark" class="w-4 h-4"></i>
                      <span>${isSaved ? 'Đã lưu' : 'Lưu bài'}</span>
                    </button>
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
                            class="sj-page-btn px-2 rounded-xl border text-xs font-extrabold tabular-nums transition ${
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

        ${
          activeFilterCount > 0
            ? `<div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-blue-50/70 border border-blue-200/80 text-xs">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-bold text-blue-900">Đang áp dụng ${activeFilterCount} bộ lọc</span>
                  ${userLocationState.enabled && userLocationState.label ? `<span class="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-700 text-[11px] font-bold">📍 ${esc(userLocationState.label)}</span>` : ''}
                  ${liveFeedMaxDistanceKm > 0 ? `<span class="px-2 py-0.5 rounded-full bg-white border border-blue-200 text-blue-700 text-[11px] font-bold">≤ ${liveFeedMaxDistanceKm} km</span>` : ''}
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button type="button" onclick="openAdvJobFilterModal()"
                    class="px-2.5 py-1 rounded-lg bg-white hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold transition">
                    Chỉnh bộ lọc
                  </button>
                  <button type="button" onclick="resetLiveJobsFeedFilters()"
                    class="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition">
                    Xóa tất cả
                  </button>
                </div>
              </div>`
            : ''
        }

        ${bodyHtml}
      </div>
      ${renderAdvancedFilterModalHtml(filtered.length, { allCount: allItems.length, tierCount2, tierCount3, tierCount4, sourceLegendItems })}
      ${renderJobDetailModalHtml()}`;
  }

  function renderStudentJobsView() {
    const container = document.getElementById('studentJobsModuleContainer');
    if (!container) return;
    const prevAdvScroll = document.getElementById('advJobFilterModalBody')?.scrollTop || 0;
    const prevDetailScroll = document.getElementById('jobDetailModalBody')?.scrollTop || 0;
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
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3">
          <div class="sj-top-bar">
            <!-- Left: Location Pill (includes Gần tôi GPS) + Pill Search Input -->
            <div class="sj-top-left">
              <div class="sj-region-pill text-slate-800">
                <i data-lucide="${userLocationState.loading ? 'locate-fixed' : 'map-pin'}" class="w-4 h-4 text-slate-500 shrink-0 ${userLocationState.loading ? 'animate-spin' : ''}"></i>
                <select onchange="setLiveJobsRegionFilter(this.value)"
                  aria-label="Chọn địa điểm tìm việc"
                  class="bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer pr-1">
                  <option value="all" ${liveFeedRegionFilter === 'all' && !userLocationState.enabled ? 'selected' : ''}>Toàn quốc</option>
                  <option value="nearby" ${userLocationState.enabled && !userLocationState.presetId ? 'selected' : ''}>${userLocationState.loading ? 'Đang định vị...' : 'Gần tôi (Vị trí hiện tại)'}</option>
                  <option value="hcm" ${liveFeedRegionFilter === 'hcm' ? 'selected' : ''}>Tp Hồ Chí Minh</option>
                  <option value="hn" ${liveFeedRegionFilter === 'hn' ? 'selected' : ''}>Hà Nội</option>
                  <option value="dn" ${liveFeedRegionFilter === 'dn' ? 'selected' : ''}>Đà Nẵng</option>
                  <option value="remote" ${liveFeedRegionFilter === 'remote' ? 'selected' : ''}>Remote / Online</option>
                </select>
              </div>

              <div class="sj-search-pill">
                <i data-lucide="search" class="w-4 h-4 text-slate-400 shrink-0"></i>
                <input id="studentJobsTopSearchInput" type="text" value="${esc(liveFeedSearch)}"
                  oninput="setLiveJobsFeedSearch(this.value)"
                  onkeydown="if(event.key==='Enter'){ setStudentJobsSubTab('feed'); }"
                  placeholder="Tìm việc làm, quán, quận, kỹ năng..."
                  class="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-slate-800 focus:outline-none" />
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

            <!-- Right: Filter Trigger Button -->
            <div class="flex items-center gap-2 shrink-0">
              <button type="button" onclick="openAdvJobFilterModal()" title="Mở toàn bộ bộ lọc"
                class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-extrabold transition ${
                  advCountTop > 0
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }">
                <i data-lucide="sliders-horizontal" class="w-3.5 h-3.5"></i>
                <span>Lọc${advCountTop > 0 ? ` (${advCountTop})` : ''}</span>
              </button>
            </div>
          </div>

          <!-- Minimal Icon Tab Navigation Bar (Reference Style) -->
          <nav class="sj-icon-nav" aria-label="Điều hướng Việc làm sinh viên">
            <button type="button" onclick="setStudentJobsSubTab('feed')" data-active="${activeJobsSubTab === 'feed'}" class="sj-icon-nav-btn" title="Bảng tin việc làm (${totalLiveCount})">
              <i data-lucide="home" class="w-5 h-5"></i>
              <span>Việc làm</span>
            </button>
            <button type="button" onclick="setStudentJobsSubTab('scanner')" data-active="${activeJobsSubTab === 'scanner'}" class="sj-icon-nav-btn" title="Quét tin hội nhóm Facebook/Zalo">
              <i data-lucide="users" class="w-5 h-5"></i>
              <span>Quét nhóm</span>
            </button>
            <button type="button" onclick="setStudentJobsSubTab('cv')" data-active="${activeJobsSubTab === 'cv'}" class="sj-icon-nav-btn" title="Kano CV Studio · 9 mẫu CV">
              <i data-lucide="file-badge" class="w-5 h-5"></i>
              <span>Tạo CV</span>
            </button>
            <button type="button" onclick="setStudentJobsSubTab('ai')" data-active="${activeJobsSubTab === 'ai'}" class="sj-icon-nav-btn" title="AI Soi tin & Khớp TKB">
              <i data-lucide="sparkles" class="w-5 h-5"></i>
              <span>AI Soi tin</span>
            </button>
            <button type="button" onclick="setStudentJobsSubTab('tiers')" data-active="${activeJobsSubTab === 'tiers'}" class="sj-icon-nav-btn" title="Bản đồ 4 Tầng nguồn tuyển dụng">
              <i data-lucide="layers" class="w-5 h-5"></i>
              <span>4 Tầng</span>
            </button>
            <button type="button" onclick="setStudentJobsSubTab('saved')" data-active="${activeJobsSubTab === 'saved'}" class="sj-icon-nav-btn" title="Bài việc làm đã lưu">
              <span class="relative inline-flex">
                <i data-lucide="bookmark" class="w-5 h-5"></i>
                ${savedJobs.length > 0 ? `<span class="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-extrabold flex items-center justify-center tabular-nums">${savedJobs.length}</span>` : ''}
              </span>
              <span>Đã lưu</span>
            </button>
          </nav>
          ${userLocationState.error ? `<div class="mt-2 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">${esc(userLocationState.error)}</div>` : ''}
        </div>

        ${
          activeJobsSubTab === 'feed'
            ? renderLiveJobsFeedHtml()
            : activeJobsSubTab === 'scanner'
            ? renderGroupScannerSubTabHtml()
            : activeJobsSubTab === 'cv'
            ? (typeof window.renderKanoCvStudioHtml === 'function'
                ? window.renderKanoCvStudioHtml(publicJobsFeed.items || [])
                : renderCvBuilderSubTabHtml())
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
    if (prevAdvScroll > 0) {
      const advBody = document.getElementById('advJobFilterModalBody');
      if (advBody) advBody.scrollTop = prevAdvScroll;
    }
    if (prevDetailScroll > 0) {
      const detailBody = document.getElementById('jobDetailModalBody');
      if (detailBody) detailBody.scrollTop = prevDetailScroll;
    }
    if (activeDetailJobId) {
      requestAnimationFrame(() => syncJdDescClamp());
    }
  }

  function syncJdDescClamp() {
    const descCard = document.getElementById('jdSecDesc');
    const bodyEl = document.getElementById('jdSecDescBody');
    const fadeEl = document.getElementById('jdSecDescFade');
    const btnEl = document.getElementById('jdSecDescExpandBtn');
    const headerEl = document.getElementById('jdSecDescHeader');
    const assistantCard = document.getElementById('jdSecAssistantCard');
    if (!descCard || !bodyEl || !fadeEl || !btnEl) return;

    const assistantH = assistantCard ? Math.round(assistantCard.getBoundingClientRect().height) : 250;
    const headerH = headerEl ? Math.round(headerEl.getBoundingClientRect().height) : 24;
    // Match total card height of #jdSecDesc to #jdSecAssistantCard (padding 36px + header + gap + toggle button 34px)
    const targetBodyH = Math.max(110, assistantH - headerH - 94);

    bodyEl.style.maxHeight = 'none';
    bodyEl.style.overflow = 'visible';
    const fullH = bodyEl.scrollHeight;
    const needsClamp = fullH > targetBodyH + 12;

    if (!needsClamp) {
      fadeEl.classList.add('hidden');
      btnEl.classList.add('hidden');
      return;
    }

    btnEl.classList.remove('hidden');
    if (jdDescExpanded) {
      bodyEl.style.maxHeight = 'none';
      bodyEl.style.overflow = 'visible';
      fadeEl.classList.add('hidden');
      btnEl.innerHTML = '<span>Thu gọn</span><i data-lucide="chevron-up" class="w-3.5 h-3.5"></i>';
    } else {
      bodyEl.style.maxHeight = `${targetBodyH}px`;
      bodyEl.style.overflow = 'hidden';
      fadeEl.classList.remove('hidden');
      btnEl.innerHTML = '<span>Xem thêm</span><i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>';
    }
    if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
      try { lucide.createIcons(); } catch (_) {}
    }
  }
  window.toggleJdDescExpand = () => {
    jdDescExpanded = !jdDescExpanded;
    syncJdDescClamp();
  };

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
    activeJobsSubTab = ['feed', 'scanner', 'cv', 'ai', 'tiers', 'saved'].includes(tab) ? tab : 'feed';
    renderStudentJobsView();
  };
  window.setLiveJobsRegionFilter = (region) => {
    if (region === 'nearby') {
      userLocationState.enabled = false;
      userLocationState.presetId = '';
      toggleUserLocationForJobs();
      return;
    }
    if (userLocationState.enabled && !userLocationState.presetId) {
      userLocationState = { enabled: false, loading: false, lat: null, lng: null, label: '', presetId: '', error: '' };
      if (liveFeedSort === 'nearest') liveFeedSort = 'newest';
    }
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
    if (sort === 'nearest' && !userLocationState.enabled) {
      toggleUserLocationForJobs();
      return;
    }
    liveFeedSort = ['newest', 'salary', 'nearest'].includes(sort) ? sort : 'newest';
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  window.toggleUserLocationForJobs = toggleUserLocationForJobs;
  window.setCampusOriginForJobs = setCampusOriginForJobs;
  window.setLiveJobsMaxDistance = (km) => {
    const val = Math.max(0, Number(km) || 0);
    liveFeedMaxDistanceKm = val;
    if (val > 0 && !userLocationState.enabled) {
      setCampusOriginForJobs('hutech_dbp');
      return;
    }
    liveFeedPage = 1;
    renderStudentJobsView();
  };
  window.setGroupScannerFilter = (field, val) => {
    if (field === 'hideScam') groupScannerState.hideScam = Boolean(val);
    else groupScannerState[field] = Math.max(0, Number(val) || 0);
    if (field === 'maxDistanceKm' && Number(val) > 0 && !userLocationState.enabled) {
      setCampusOriginForJobs('hutech_dbp');
      return;
    }
    renderStudentJobsView();
  };
  window.runGroupPostsScanner = () => {
    const ta = document.getElementById('sjGroupScannerTextarea');
    if (ta) groupScannerState.rawText = ta.value;
    groupScannerState.results = parseGroupPostsBatch(groupScannerState.rawText);
    renderStudentJobsView();
    if (typeof showToast === 'function') {
      showToast(`Đã quét ${groupScannerState.results.length} tin từ hội nhóm!`);
    }
  };
  window.fillSampleGroupPosts = () => {
    groupScannerState.rawText = [
      'TUYỂN NHÂN VIÊN PHỤC VỤ QUÁN CÀ PHÊ GẦN HUTECH\nQuán Coffee Nắng · Địa chỉ: Đường D2, Bình Thạnh\nLương: 28k/giờ + thưởng chuyên cần\nCa sáng 7h-12h hoặc ca tối 17h-22h xoay ca theo lịch học\nLiên hệ Zalo: 0912345678',
      '---',
      'Cần gấp 2 bạn bán hàng cửa hàng tiện lợi Quận 10\nLương 30k/giờ, bao gửi xe, nhận sinh viên năm 1-2\nĐịa chỉ: Lý Thường Kiệt, Quận 10 · ĐT: 0987654321',
      '---',
      'VIỆC NHẸ LƯƠNG CAO 800K/NGÀY TẠI NHÀ\nChỉ cần gõ captcha tương tác đơn hàng, yêu cầu đóng phí đồng phục 250k giữ chỗ, inbox Zalo nhận việc ngay',
      '---',
      'Tuyển CTV Content Marketing Part-time TP. Thủ Đức\nLương: 4.5 triệu/tháng, làm 4 buổi/tuần linh hoạt\nĐịa chỉ: Võ Văn Ngân, Thủ Đức · Liên hệ: 0909112233',
    ].join('\n\n');
    groupScannerState.results = parseGroupPostsBatch(groupScannerState.rawText);
    renderStudentJobsView();
  };
  window.saveScannedGroupJob = (gid) => {
    const item = (groupScannerState.results || []).find((x) => x.id === gid);
    if (!item) return;
    savedJobs.unshift({
      id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: item.title,
      employer: item.employer,
      tier: 1,
      jobType: item.jobType || 'Part-time',
      salaryText: item.salaryText || 'Thương lượng',
      location: item.location || 'Khu vực trường',
      shifts: item.shifts || 'Xoay ca',
      contact: item.contact || '',
      sourceUrl: '',
      safetyScore: item.isScamSuspect ? 35 : 82,
      safetyLevel: item.isScamSuspect ? 'danger' : 'safe',
      scheduleSummary: '',
      status: 'watching',
      createdAt: Date.now(),
    });
    saveStudentJobsState();
    renderStudentJobsView();
    if (typeof showToast === 'function') showToast(`✅ Đã lưu tin "${item.title}" vào danh sách theo dõi!`);
  };
  window.pushScannedGroupJobToKanban = (gid) => {
    const item = (groupScannerState.results || []).find((x) => x.id === gid);
    if (!item) return;
    pushJobDataToKanban(item, '');
  };
  window.openTailoredCvForLiveJob = (feedId) => {
    const item = (publicJobsFeed.items || []).find((x) => x.id === feedId);
    if (!item) return;
    cvBuilderState.targetJob = item;
    cvBuilderState.aiTailoredSummary = '';
    if (typeof window.setKanoCvStudioTargetJob === 'function') window.setKanoCvStudioTargetJob(item);
    activeJobsSubTab = 'cv';
    renderStudentJobsView();
  };
  window.openTailoredCvForGroupJob = (gid) => {
    const item = (groupScannerState.results || []).find((x) => x.id === gid);
    if (!item) return;
    cvBuilderState.targetJob = item;
    cvBuilderState.aiTailoredSummary = '';
    if (typeof window.setKanoCvStudioTargetJob === 'function') window.setKanoCvStudioTargetJob(item);
    activeJobsSubTab = 'cv';
    renderStudentJobsView();
  };
  window.cvStudioPickTargetJob = (id) => {
    const found = (publicJobsFeed.items || []).find((x) => x.id === id) || (groupScannerState.results || []).find((x) => x.id === id);
    if (found && typeof window.setKanoCvStudioTargetJob === 'function') {
      window.setKanoCvStudioTargetJob(found);
      renderStudentJobsView();
    }
  };
  window.selectCvTargetJobById = (id) => {
    const found = (publicJobsFeed.items || []).find((x) => x.id === id) || (groupScannerState.results || []).find((x) => x.id === id);
    if (found) {
      cvBuilderState.targetJob = found;
      cvBuilderState.aiTailoredSummary = '';
      renderStudentJobsView();
    }
  };
  window.updateCvProfileField = (field, val) => {
    cvBuilderState.profile[field] = String(val || '').trim();
    try { localStorage.setItem(JOBS_CV_PROFILE_KEY, JSON.stringify(cvBuilderState.profile)); } catch (_) {}
    renderStudentJobsView();
  };
  window.upgradeTailoredCvWithAi = async () => {
    const p = cvBuilderState.profile;
    const job = cvBuilderState.targetJob || (publicJobsFeed.items && publicJobsFeed.items[0]);
    if (!job) {
      if (typeof showToast === 'function') showToast('Hãy chọn 1 vị trí tuyển dụng trước.');
      return;
    }
    cvBuilderState.aiLoading = true;
    renderStudentJobsView();
    try {
      const prompt = `Viết đoạn "Mục tiêu nghề nghiệp & Giá trị mang lại" (3–4 câu ngắn gọn, chuyên nghiệp, bằng tiếng Việt) cho CV sinh viên ứng tuyển vị trí "${job.title}" tại "${job.employer || 'nhà tuyển dụng'}".\nHồ sơ SV: ${p.schoolMajor}, ${p.yearGpa}. Kỹ năng: ${p.skills}. Kinh nghiệm: ${p.experience}. Lịch rảnh: ${p.availability}.\nMô tả công việc: ${String(job.fullDescription || job.snippet || '').slice(0, 600)}`;
      const resp = await fetch(JOBS_AI_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'jobs', prompt, context: { source: 'kano-cv-builder' } }),
      });
      const json = await resp.json().catch(() => null);
      const reply = String(json?.reply || json?.answer || json?.text || '').trim();
      if (resp.ok && reply) {
        cvBuilderState.aiTailoredSummary = reply;
        if (typeof showToast === 'function') showToast('✨ AI đã nâng cấp lời văn CV khớp vị trí!');
      } else {
        throw new Error(json?.error || 'AI tạm bận');
      }
    } catch (_) {
      if (typeof showToast === 'function') showToast('AI đang bận — đã giữ bản CV tự động khớp chuẩn.');
    }
    cvBuilderState.aiLoading = false;
    renderStudentJobsView();
  };
  window.exportTailoredCvPdf = exportTailoredCvPdf;
  window.copyTailoredCvText = async () => {
    const p = cvBuilderState.profile;
    const job = cvBuilderState.targetJob || (publicJobsFeed.items && publicJobsFeed.items[0]);
    const match = computeCvMatchData(p, job);
    const txt = [
      `CV ỨNG TUYỂN: ${job?.title || 'VIỆC LÀM SINH VIÊN'}`,
      `Họ tên: ${p.fullName || '(Chưa nhập)'}`,
      `Liên hệ: ${p.phone || ''} | ${p.email || ''}`,
      `Học vấn: ${p.schoolMajor} (${p.yearGpa})`,
      '',
      'MỤC TIÊU NGHỀ NGHIỆP:',
      cvBuilderState.aiTailoredSummary || match.autoSummary,
      '',
      `KỸ NĂNG: ${p.skills}`,
      `KINH NGHIỆM / HOẠT ĐỘNG: ${p.experience}`,
      `LỊCH LÀM VIỆC SẴN SÀNG: ${p.availability}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(txt);
      if (typeof showToast === 'function') showToast('✅ Đã copy CV dạng text — dán gửi Zalo/Email ngay!');
    } catch (_) {
      if (typeof showToast === 'function') showToast('Không thể tự sao chép.');
    }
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
    liveFeedMaxDistanceKm = 0;
    liveFeedSearch = '';
    liveFeedSort = 'newest';
    liveFeedPage = 1;
    clearAllAdvFiltersObj();
    renderStudentJobsView();
  };
  window.openAdvJobFilterModal = () => {
    activeJobsSubTab = 'feed';
    advFilterModalOpen = true;
    if (typeof window.kanoPushBackState === 'function') window.kanoPushBackState('job_filter');
    renderStudentJobsView();
  };
  window.isLiveJobDetailModalOpen = () => Boolean(activeDetailJobId);
  window.isAdvJobFilterModalOpen = () => Boolean(advFilterModalOpen);
  window.getStudentJobsSubTab = () => activeJobsSubTab;
  window.closeAdvJobFilterModal = () => {
    advFilterModalOpen = false;
    renderStudentJobsView();
  };
  window.resetAdvJobFilters = () => {
    window.resetLiveJobsFeedFilters();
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
  window.openLiveJobComments = async (feedId) => {
    await openLiveJobDetailModal(feedId);
    setTimeout(() => {
      const sec = document.getElementById('jdSecComments');
      if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const inp = document.getElementById('jdCommentInput');
      if (inp) inp.focus();
    }, 120);
  };
  window.submitJobDetailComment = (feedId) => {
    const item = (publicJobsFeed.items || []).find((x) => x.id === feedId);
    const inp = document.getElementById('jdCommentInput');
    const txt = String(inp?.value || '').trim().slice(0, 400);
    if (!item || !txt) return;
    const u = getSignedInUserForJobs();
    const author = u?.displayName || (u?.email ? u.email.split('@')[0] : 'Sinh viên Kano');
    const key = getJobCommentKey(item);
    if (!Array.isArray(jobCommentsMap[key])) jobCommentsMap[key] = [];
    jobCommentsMap[key].unshift({
      id: `cmt_${Date.now()}`,
      author,
      text: txt,
      createdAt: Date.now(),
    });
    if (jobCommentsMap[key].length > 30) jobCommentsMap[key].length = 30;
    saveJobCommentsLocal();
    renderStudentJobsView();
    if (typeof showToast === 'function') showToast('✅ Đã đăng bình luận!');
  };
  window.shareLiveJobItem = async (feedId) => {
    const item = (publicJobsFeed.items || []).find((x) => x.id === feedId);
    if (!item) return;
    const shareText = `${item.title} — ${item.employer || ''} (${item.salaryText || 'Thương lượng'})\n${item.url || ''}`.trim();
    if (navigator.share) {
      try {
        await navigator.share({ title: item.title, text: `${item.title} (${item.salaryText || ''})`, url: item.url || window.location.href });
        return;
      } catch (_) {}
    }
    try {
      await navigator.clipboard.writeText(shareText);
      if (typeof showToast === 'function') showToast('✅ Đã sao chép thông tin & link việc làm để chia sẻ!');
    } catch (_) {
      if (typeof showToast === 'function') showToast('Không thể sao chép tự động.');
    }
  };
  window.scrollJobDetailSection = (secId) => {
    const el = document.getElementById(secId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  window.copyJobDetailText = async (txt, msg) => {
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      if (typeof showToast === 'function') showToast(msg || 'Đã sao chép!');
    } catch (_) {
      if (typeof showToast === 'function') showToast('Không thể tự sao chép.');
    }
  };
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
    const dupIdx = savedJobs.findIndex((x) => x.sourceUrl && item.url && x.sourceUrl === item.url);
    if (dupIdx >= 0) {
      savedJobs.splice(dupIdx, 1);
      saveStudentJobsState();
      renderStudentJobsView();
      if (typeof showToast === 'function') showToast('Đã bỏ lưu tin khỏi danh sách theo dõi.');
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
