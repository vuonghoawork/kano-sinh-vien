// ============================================================================
// KANO SINH VIÊN — THEME PACK ENGINE (7 THEMES: DEFAULT + 6 STYLES)
// Keeps layout 100% fixed while transforming visuals, lexicon, icons, SFX & FX
// ============================================================================

const THEME_PACK_KEY = 'kano_sv_theme_pack_v1';
const THEME_PREFS_KEY = 'kano_sv_theme_prefs_v1';

const THEME_PACKS = {
  default: {
    id: 'default',
    name: 'Tiêu chuẩn',
    tagline: 'Giao diện mặc định sạch sẽ, hiện đại & cân bằng',
    unlockXp: 0,
    previewBg: 'linear-gradient(135deg, #eff6ff, #dbeafe)',
    previewAccent: '#2563eb',
    metaColor: '#2563eb',
    chartColors: { must: '#ea580c', perf: '#2563eb', attr: '#059669', indiff: '#64748b', rev: '#e11d48' },
    ranks: ['Tân binh Kano', 'Người giữ nhịp', 'Tối ưu thời gian', 'Chuyên gia tập trung', 'Bậc thầy Kano'],
    lexicon: {
      brandSubtitle: 'Web & App tối ưu tự học',
      addTaskBtn: 'Thêm việc nhanh',
      deepWorkBtn: 'Deep Work',
      deepWorkTitle: 'Phiên Deep Work',
      doneBanner: 'Hoàn thành xuất sắc!',
      categories: {
        must: 'Sống còn',
        perf: 'Tích lũy',
        attr: 'Đột phá',
        indiff: 'Bận rộn ảo',
        rev: 'Phản tác dụng',
      },
      tabs: {
        dashboard: 'Quản lý thời gian',
        study: 'Kỹ năng tự học',
        health: 'Quản lý sức khỏe',
        finance: 'Quản lý tài chính',
        mindset: 'Tư duy & Thói quen',
        timetable: 'Thời khóa biểu',
        dailylog: 'Nhật ký sinh hoạt',
        guide: 'Cẩm nang Kano',
      },
    },
    particles: ['#2563eb', '#10b981', '#f59e0b'],
  },

  minimal: {
    id: 'minimal',
    name: 'Tối giản',
    tagline: 'Đơn sắc tinh gọn, loại bỏ mọi chi tiết gây nhiễu',
    unlockXp: 0,
    previewBg: 'linear-gradient(135deg, #fafafa, #e4e4e7)',
    previewAccent: '#18181b',
    metaColor: '#18181b',
    chartColors: { must: '#52525b', perf: '#18181b', attr: '#059669', indiff: '#a1a1aa', rev: '#dc2626' },
    ranks: ['Khởi điểm', 'Tập trung', 'Tinh gọn', 'Sâu sắc', 'Thuần khiết'],
    lexicon: {
      brandSubtitle: 'Không gian làm việc tinh gọn',
      addTaskBtn: 'Tạo đầu việc',
      deepWorkBtn: 'Tập trung',
      deepWorkTitle: 'Khung tập trung',
      doneBanner: 'Đã hoàn tất.',
      categories: {
        must: 'Thiết yếu',
        perf: 'Cốt lõi',
        attr: 'Tạo khác biệt',
        indiff: 'Dư thừa',
        rev: 'Gây hại',
      },
      tabs: {
        dashboard: 'Thời gian 40-40-20',
        study: 'Tự học chủ động',
        health: 'Sức khỏe & Năng lượng',
        finance: 'Tài chính tinh gọn',
        mindset: 'Tư duy & Kỷ luật',
        guide: 'Cẩm nang Kano',
      },
    },
    particles: ['#18181b', '#71717a', '#d4d4d8'],
  },

  glass: {
    id: 'glass',
    name: 'Kính mờ',
    tagline: 'Hiệu ứng Glassmorphism trong suốt trên nền cực quang',
    unlockXp: 0,
    previewBg: 'linear-gradient(135deg, #c7d2fe, #fbcfe8, #bae6fd)',
    previewAccent: '#4f46e5',
    metaColor: '#4f46e5',
    chartColors: { must: '#f97316', perf: '#4f46e5', attr: '#06b6d4', indiff: '#64748b', rev: '#ec4899' },
    ranks: ['Ánh sáng đầu', 'Khúc xạ', 'Lăng kính', 'Cực quang', 'Tinh thể'],
    lexicon: {
      brandSubtitle: 'Không gian kính mờ hiện đại',
      addTaskBtn: 'Thêm việc mới',
      deepWorkBtn: 'Flow State',
      deepWorkTitle: 'Trạng thái Flow',
      doneBanner: 'Rực rỡ! Đã xong!',
      categories: {
        must: 'Nền tảng',
        perf: 'Tăng tốc',
        attr: 'Tỏa sáng',
        indiff: 'Nhiễu sóng',
        rev: 'Ngược dòng',
      },
      tabs: {
        dashboard: 'Flow Thời gian',
        study: 'Kỹ năng tự học',
        health: 'Sức khỏe & Phục hồi',
        finance: 'Tài chính cá nhân',
        mindset: 'Tư duy & Thói quen',
        guide: 'Cẩm nang Kano',
      },
    },
    particles: ['#6366f1', '#ec4899', '#38bdf8', '#a855f7'],
  },

  clay: {
    id: 'clay',
    name: 'Đất sét 3D',
    tagline: 'Nút bấm nổi phồng mềm mại, thân thiện kiểu Claymorphism',
    unlockXp: 0,
    previewBg: 'linear-gradient(135deg, #f3e8ff, #ddd6fe)',
    previewAccent: '#7c3aed',
    metaColor: '#7c3aed',
    chartColors: { must: '#fb923c', perf: '#7c3aed', attr: '#10b981', indiff: '#94a3b8', rev: '#f43f5e' },
    ranks: ['Nặn khuôn', 'Tạo hình', 'Nghệ nhân', 'Sáng tạo', 'Bậc thầy 3D'],
    lexicon: {
      brandSubtitle: 'Studio quản lý mềm mại 3D',
      addTaskBtn: 'Tạo thẻ việc',
      deepWorkBtn: 'Tập trung sâu',
      deepWorkTitle: 'Phiên tập trung 3D',
      doneBanner: 'Tuyệt vời lắm!',
      categories: {
        must: 'Sống còn',
        perf: 'Tích lũy',
        attr: 'Đột phá',
        indiff: 'Bận rộn ảo',
        rev: 'Phản tác dụng',
      },
      tabs: {
        dashboard: 'Quản lý thời gian',
        study: 'Góc tự học',
        health: 'Sức khỏe 3D',
        finance: 'Ví sinh viên',
        mindset: 'Thói quen & Thành tựu',
        guide: 'Cẩm nang Kano',
      },
    },
    particles: ['#8b5cf6', '#f472b6', '#34d399', '#fbbf24'],
  },

  pixel: {
    id: 'pixel',
    name: 'Gameplay 2D',
    tagline: 'Phong cách game 8-bit: Main Quest, Farm XP & Boss Raid',
    unlockXp: 60,
    previewBg: 'linear-gradient(135deg, #dcfce7, #fde047)',
    previewAccent: '#16a34a',
    metaColor: '#16a34a',
    chartColors: { must: '#ea580c', perf: '#0284c7', attr: '#16a34a', indiff: '#64748b', rev: '#dc2626' },
    ranks: ['Lv.1 Novice', 'Lv.2 Explorer', 'Lv.3 Pixel Knight', 'Lv.4 Boss Slayer', 'Lv.5 Grandmaster'],
    lexicon: {
      brandSubtitle: '8-Bit Study Quest RPG',
      addTaskBtn: '+ Nhận Quest',
      deepWorkBtn: 'Focus Buff',
      deepWorkTitle: 'Focus Buff Timer',
      doneBanner: 'QUEST CLEAR!',
      categories: {
        must: 'Main Quest',
        perf: 'Farm XP',
        attr: 'Boss Raid',
        indiff: 'Side Trap',
        rev: 'Debuff',
      },
      tabs: {
        dashboard: 'Quest Thời gian',
        study: 'Skill Tree & Ôn tập',
        health: 'HP & Stamina Bar',
        finance: 'Gold & Inventory',
        mindset: 'Stats & Trophies',
        guide: 'Kano Codex & Map',
      },
    },
    particles: ['#22c55e', '#facc15', '#38bdf8', '#f97316'],
  },

  wuxia: {
    id: 'wuxia',
    name: 'Kiếm Hiệp',
    tagline: 'Cổ trang Long Vân Rồng Trung Hoa, đỏ chu sa & viền vàng hoàng kim',
    unlockXp: 120,
    previewBg: 'linear-gradient(135deg, #7f1d1d, #d4af37)',
    previewAccent: '#991b1b',
    metaColor: '#991b1b',
    chartColors: { must: '#b45309', perf: '#991b1b', attr: '#047857', indiff: '#78716c', rev: '#7f1d1d' },
    ranks: ['Luyện Khí', 'Trúc Cơ', 'Kim Đan', 'Nguyên Anh', 'Nhất Đại Tông Sư'],
    lexicon: {
      brandSubtitle: 'Giang Hồ Tự Học Bí Kíp',
      addTaskBtn: 'Lập Quân Lệnh',
      deepWorkBtn: 'Bế Quan',
      deepWorkTitle: 'Bế Quan Tu Luyện',
      doneBanner: 'ĐẠT · LĨNH NGỘ!',
      categories: {
        must: 'Căn Cơ',
        perf: 'Nội Công',
        attr: 'Tuyệt Kỹ',
        indiff: 'Tạp Niệm',
        rev: 'Tâm Ma',
      },
      tabs: {
        dashboard: 'Bàn Cờ Thời Gian',
        study: 'Tàng Kinh Các',
        health: 'Luyện Khí Dưỡng Sinh',
        finance: 'Ngân Khố Giang Hồ',
        mindset: 'Tâm Pháp & Công Trạng',
        guide: 'Trận Đồ & Bí Kíp',
      },
    },
    particles: ['#b91c1c', '#d97706', '#1c1917', '#ef4444'],
  },

  retro: {
    id: 'retro',
    name: 'Hoài Cổ 90s',
    tagline: 'Giao diện máy tính cổ điển thập niên 90: xanh rêu & khung nổi 3D',
    unlockXp: 180,
    previewBg: 'linear-gradient(135deg, #008080, #d4d0c8)',
    previewAccent: '#0f766e',
    metaColor: '#008080',
    chartColors: { must: '#0f766e', perf: '#1e3a8a', attr: '#047857', indiff: '#6b7280', rev: '#991b1b' },
    ranks: ['Trang giấy đầu', 'Ghi chép chăm', 'Người lưu trữ', 'Biên tập viên', 'Học giả cổ điển'],
    lexicon: {
      brandSubtitle: 'Nhật ký học tập cổ điển',
      addTaskBtn: 'Ghi vào sổ',
      deepWorkBtn: 'Bấm giờ học',
      deepWorkTitle: 'Đồng hồ cát tập trung',
      doneBanner: 'Đã gạch sổ hoàn thành!',
      categories: {
        must: 'Bắt buộc',
        perf: 'Tích góp',
        attr: 'Bứt phá',
        indiff: 'Xao nhãng',
        rev: 'Hại sức',
      },
      tabs: {
        dashboard: 'Sổ tay Thời gian',
        study: 'Góc tự học',
        health: 'Nhật ký Sức khỏe',
        finance: 'Sổ thu chi',
        mindset: 'Rèn luyện & Tổng kết',
        guide: 'Cẩm nang Kano',
      },
    },
    particles: ['#c2410c', '#d97706', '#15803d', '#92400e'],
  },

  lofi: {
    id: 'lofi',
    name: 'Lofi Đèn Bàn',
    tagline: 'Ánh đèn vàng ấm giảm ánh sáng xanh, cực dịu mắt khi học khuya',
    unlockXp: 0,
    previewBg: 'linear-gradient(135deg, #291f1a, #92400e)',
    previewAccent: '#d97706',
    metaColor: '#191411',
    chartColors: { must: '#fb923c', perf: '#fbbf24', attr: '#34d399', indiff: '#a8a29e', rev: '#f87171' },
    ranks: ['Tách trà đầu', 'Ngọn đèn đêm', 'Góc học yên tĩnh', 'Nhịp điệu Lofi', 'Bậc thầy Tĩnh tâm'],
    lexicon: {
      brandSubtitle: 'Góc học khuya dịu mắt · Lofi',
      addTaskBtn: 'Thêm việc mới',
      deepWorkBtn: 'Học tập trung',
      deepWorkTitle: 'Phiên Lofi Focus',
      doneBanner: 'Nhẹ nhàng hoàn thành!',
      categories: {
        must: 'Sống còn',
        perf: 'Tích lũy',
        attr: 'Đột phá',
        indiff: 'Bận rộn ảo',
        rev: 'Phản tác dụng',
      },
      tabs: {
        dashboard: 'Bàn học Thời gian',
        study: 'Góc tự học đêm',
        health: 'Nghỉ ngơi & Năng lượng',
        finance: 'Quỹ chi tiêu',
        mindset: 'Tư duy & Thói quen',
        guide: 'Cẩm nang Kano',
      },
    },
    particles: ['#f59e0b', '#fbbf24', '#fcd34d', '#d97706'],
  },

  brutal: {
    id: 'brutal',
    name: 'Neobrutalism',
    tagline: 'Tân thô mộc viền đen đậm, bóng cứng & màu khối năng lượng cao',
    unlockXp: 0,
    previewBg: 'linear-gradient(135deg, #fef08a, #f9a8d4)',
    previewAccent: '#ec4899',
    metaColor: '#ec4899',
    chartColors: { must: '#f97316', perf: '#ec4899', attr: '#10b981', indiff: '#52525b', rev: '#ef4444' },
    ranks: ['Starter', 'Maker', 'Builder', 'Shipper', 'Iconic Pro'],
    lexicon: {
      brandSubtitle: 'Bold Focus Workspace',
      addTaskBtn: '+ Tạo việc ngay',
      deepWorkBtn: 'Deep Sprint',
      deepWorkTitle: 'Deep Sprint Timer',
      doneBanner: 'SHIPPED! XONG!',
      categories: {
        must: 'Must-Do',
        perf: 'Tích lũy',
        attr: 'Đột phá',
        indiff: 'Nhiễu',
        rev: 'Cắt bỏ',
      },
      tabs: {
        dashboard: 'Time Workspace',
        study: 'Kỹ năng tự học',
        health: 'Energy & Health',
        finance: 'Cashflow & Budget',
        mindset: 'Habits & Mindset',
        guide: 'Cẩm nang Kano',
      },
    },
    particles: ['#ec4899', '#facc15', '#06b6d4', '#09090b'],
  },

  bento: {
    id: 'bento',
    name: 'Bento Grid Layout',
    tagline: 'Bố cục khối hộp mô-đun kiểu Apple/Linear bo tròn sắc sảo, tối ưu tập trung',
    unlockXp: 0,
    previewBg: 'linear-gradient(135deg, #e2e8f0, #dbeafe)',
    previewAccent: '#2563eb',
    metaColor: '#eef2f6',
    chartColors: { must: '#ea580c', perf: '#2563eb', attr: '#059669', indiff: '#64748b', rev: '#e11d48' },
    ranks: ['Module 01', 'Grid Planner', 'Flow Architect', 'System Pro', 'Bento Master'],
    lexicon: {
      brandSubtitle: 'Modular Student Bento OS',
      addTaskBtn: '+ Thêm khối việc',
      deepWorkBtn: 'Focus Block',
      deepWorkTitle: 'Bento Focus Block',
      doneBanner: 'Hoàn tất khối mục tiêu!',
      categories: {
        must: 'Sống còn',
        perf: 'Tích lũy',
        attr: 'Đột phá',
        indiff: 'Bận rộn ảo',
        rev: 'Phản tác dụng',
      },
      tabs: {
        dashboard: 'Bento Thời gian',
        study: 'Tự học Mô-đun',
        health: 'Thể chất & Năng lượng',
        finance: 'Tài chính Cá nhân',
        mindset: 'Tư duy & Thói quen',
        guide: 'Cẩm nang Kano',
      },
    },
    particles: ['#2563eb', '#0ea5e9', '#10b981', '#6366f1'],
  },

  skeuo: {
    id: 'skeuo',
    name: 'Skeuomorphism',
    tagline: 'Chất liệu giấy nhám, nút nổi 3D & ánh sáng vật lý chân thực như sổ tay thật',
    unlockXp: 0,
    previewBg: 'linear-gradient(135deg, #e7e1d5, #d6c7ae)',
    previewAccent: '#b45309',
    metaColor: '#e7e1d5',
    chartColors: { must: '#c2410c', perf: '#b45309', attr: '#15803d', indiff: '#78716c', rev: '#b91c1c' },
    ranks: ['Bút chì mới', 'Sổ tay gọn', 'Kỹ sư giấy', 'Nghệ nhân lịch', 'Chủ nhân Bàn gỗ'],
    lexicon: {
      brandSubtitle: 'Sổ tay Sinh viên · Vật lý 3D',
      addTaskBtn: 'Ghi việc vào sổ',
      deepWorkBtn: 'Bấm đồng hồ',
      deepWorkTitle: 'Đồng hồ Bấm giờ Học',
      doneBanner: 'Đã gạch xong đầu việc!',
      categories: {
        must: 'Sống còn',
        perf: 'Tích lũy',
        attr: 'Đột phá',
        indiff: 'Bận rộn ảo',
        rev: 'Phản tác dụng',
      },
      tabs: {
        dashboard: 'Sổ Quản lý Thời gian',
        study: 'Vở Kỹ năng Tự học',
        health: 'Nhật ký Thể chất',
        finance: 'Sổ Chi tiêu',
        mindset: 'Sổ Thói quen',
        guide: 'Cẩm nang Kano',
      },
    },
    particles: ['#b45309', '#d97706', '#15803d', '#92400e'],
  },

  cyber: {
    id: 'cyber',
    name: 'Cyber Terminal',
    tagline: 'Màn hình code Neon đêm dành cho sinh viên IT & Kỹ thuật',
    unlockXp: 90,
    previewBg: 'linear-gradient(135deg, #042f2e, #0f172a)',
    previewAccent: '#10b981',
    metaColor: '#040b0e',
    chartColors: { must: '#f59e0b', perf: '#10b981', attr: '#06b6d4', indiff: '#64748b', rev: '#f43f5e' },
    ranks: ['Junior Dev', 'Code Runner', 'Sys Architect', 'Cyber Lead', 'Root Master'],
    lexicon: {
      brandSubtitle: 'KanoOS // Dev Study Terminal',
      addTaskBtn: '+ New Task()',
      deepWorkBtn: 'Run Focus',
      deepWorkTitle: 'Focus Process :: Running',
      doneBanner: 'BUILD SUCCESS [200 OK]',
      categories: {
        must: 'P0 · Critical',
        perf: 'P1 · Core',
        attr: 'P2 · Boost',
        indiff: 'No-Op',
        rev: 'Bug / Leak',
      },
      tabs: {
        dashboard: 'Time :: 40-40-20',
        study: 'Memory Cache',
        health: 'System Vitality',
        finance: 'Resource Pool',
        mindset: 'Core Habits & Logs',
        guide: 'Kano Docs',
      },
    },
    particles: ['#10b981', '#06b6d4', '#34d399', '#22d3ee'],
  },
};

const THEME_ORDER = ['default', 'minimal', 'bento', 'glass', 'clay', 'skeuo', 'lofi', 'brutal', 'pixel', 'cyber', 'wuxia', 'retro'];

// Theme User Preferences
let activeThemePack = 'default';
let themePrefs = {
  roleplayLabels: true,
  soundEnabled: true,
  fxEnabled: true,
  unlockAllFree: false,
};

// ============================================================================
// CUSTOM SVG ICON PACK PER THEME (Ultra-lightweight inline SVGs)
// ============================================================================
function getThemeBrandIconSvg(themeId) {
  if (themeId === 'wuxia') {
    // Stylized Chinese Dragon Crest SVG
    return `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
      <path d="M4 18c2-4 5-4 7-7s-1-6 3-7c3-.8 6 1 6 4 0 2-1.5 3.5-3.5 3.5-1.5 0-2.5-1-2-2.2" />
      <path d="M13 4l-1-2M16 4l1-2M20 8l2-.5M16.5 11.5c1.5 1 1.5 2.5 0 3.5" />
      <circle cx="17.5" cy="7.5" r="0.8" fill="currentColor" />
      <path d="M7 15c1.5 1 3 1 4 0" />
    </svg>`;
  }
  if (themeId === 'pixel') {
    // 8-bit Pixel Sword/Gem
    return `<svg viewBox="0 0 16 16" class="w-5 h-5" fill="currentColor" shape-rendering="crispEdges">
      <rect x="11" y="1" width="4" height="4"/>
      <rect x="9" y="3" width="4" height="4"/>
      <rect x="7" y="5" width="4" height="4"/>
      <rect x="5" y="7" width="4" height="4"/>
      <rect x="2" y="8" width="6" height="2"/>
      <rect x="6" y="10" width="2" height="4"/>
      <rect x="2" y="12" width="3" height="3"/>
    </svg>`;
  }
  if (themeId === 'retro') {
    // Classic 90s Desktop Computer / Floppy Icon
    return `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="4" width="18" height="12" rx="1" />
      <path d="M8 20h8" />
      <path d="M12 16v4" />
      <path d="M7 8h4" />
    </svg>`;
  }
  if (themeId === 'clay') {
    // Soft 3D Sparkle Cube
    return `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="4" y="4" width="16" height="16" rx="5" />
      <circle cx="9.5" cy="9.5" r="1.5" fill="currentColor" />
      <path d="M8 15c1.2 1 2.8 1.5 4 1.5s2.8-.5 4-1.5" />
    </svg>`;
  }
  if (themeId === 'glass') {
    // Prism Diamond
    return `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <polygon points="12 2 22 9 12 22 2 9 12 2" />
      <line x1="2" y1="9" x2="22" y2="9" />
      <line x1="12" y1="2" x2="12" y2="22" />
    </svg>`;
  }
  if (themeId === 'cyber') {
    return `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="4 17 10 11 4 5" />
      <line x1="12" y1="19" x2="20" y2="19" />
    </svg>`;
  }
  if (themeId === 'lofi') {
    return `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
      <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
      <line x1="6" y1="2" x2="6" y2="4" />
      <line x1="10" y1="2" x2="10" y2="4" />
    </svg>`;
  }
  if (themeId === 'brutal') {
    return `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>`;
  }
  if (themeId === 'bento') {
    return `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="3" width="8" height="10" rx="2.5" />
      <rect x="13" y="3" width="8" height="6" rx="2.5" />
      <rect x="13" y="11" width="8" height="10" rx="2.5" />
      <rect x="3" y="15" width="8" height="6" rx="2.5" />
    </svg>`;
  }
  if (themeId === 'skeuo') {
    return `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
      <path d="M8 7h6" />
      <path d="M8 11h8" />
    </svg>`;
  }
  // Default / Minimal: Layers
  return `<svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <polygon points="12 2 2 7 12 12 22 7 12 2" />
    <polyline points="2 17 12 22 22 17" />
    <polyline points="2 12 12 17 22 12" />
  </svg>`;
}

// ============================================================================
// SYNTHESIZED WEB AUDIO SFX PER THEME (100% Offline, Zero External Files)
// ============================================================================
function playThemeSfx(kind = 'complete') {
  if (!themePrefs.soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    if (activeThemePack === 'pixel') {
      // 8-bit chiptune arpeggio
      const notes = kind === 'achievement' ? [523, 659, 784, 1046] : [523, 659, 784];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, now + i * 0.065);
        gain.gain.setValueAtTime(0.08, now + i * 0.065);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.065 + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.065);
        osc.stop(now + i * 0.065 + 0.1);
      });
    } else if (activeThemePack === 'wuxia') {
      // Pentatonic resonant pluck / temple bell
      const notes = kind === 'achievement' ? [392, 440, 587, 784] : [392, 587];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.11);
        gain.gain.setValueAtTime(0.14, now + i * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.11);
        osc.stop(now + i * 0.11 + 0.58);
      });
    } else if (activeThemePack === 'clay' || activeThemePack === 'glass' || activeThemePack === 'bento') {
      // Soft bubbly marimba chime
      const notes = kind === 'achievement' ? [587, 740, 880] : [587, 880];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.08);
        gain.gain.setValueAtTime(0.12, now + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.32);
      });
    } else if (activeThemePack === 'skeuo') {
      // Warm tactile wooden click + soft bell
      const notes = kind === 'achievement' ? [440, 554, 659] : [494, 659];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.075);
        gain.gain.setValueAtTime(0.11, now + i * 0.075);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.075 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.075);
        osc.stop(now + i * 0.075 + 0.24);
      });
    } else {
      // Crisp gentle chime (default / minimal / retro)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(kind === 'achievement' ? 784 : 660, now);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  } catch (err) {
    // Ignore audio context restriction errors
  }
}

// ============================================================================
// MICRO-FX CELEBRATION OVERLAY (Particles & Themed Banners)
// ============================================================================
function triggerThemeCelebration(customText, xpGain = 0) {
  if (!themePrefs.fxEnabled) return;
  const layer = document.getElementById('themeFxLayer');
  if (!layer) return;

  const pack = getCurrentThemePack();
  const label = customText || pack.lexicon.doneBanner;
  const xpText = xpGain > 0 ? ` +${xpGain} điểm` : '';

  // 1. Floating Themed Banner
  const banner = document.createElement('div');
  if (activeThemePack === 'wuxia') {
    banner.className = 'fx-banner wuxia-seal px-5 py-2.5 rounded-sm font-extrabold text-sm sm:text-base flex items-center gap-2';
    banner.innerHTML = `<span>印</span><span>${label}${xpText}</span>`;
  } else if (activeThemePack === 'pixel') {
    banner.className = 'fx-banner pixel-banner px-4 py-2 font-extrabold text-xs sm:text-sm uppercase tracking-wider';
    banner.textContent = `★ ${label}${xpText} ★`;
  } else {
    banner.className = 'fx-banner px-4 py-2 rounded-2xl bg-slate-900/90 text-white font-bold text-xs sm:text-sm shadow-xl flex items-center gap-2';
    banner.textContent = `✨ ${label}${xpText}`;
  }
  layer.appendChild(banner);
  setTimeout(() => banner.remove(), 1850);

  // 2. Lightweight Burst Particles (Skip heavy particles in minimal mode)
  if (activeThemePack === 'minimal') return;

  const count = window.innerWidth < 640 ? 12 : 20;
  const cx = window.innerWidth / 2;
  const cy = Math.min(200, window.innerHeight * 0.28);

  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = 'fx-particle';
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const dist = 55 + Math.random() * 95;
    const tx = Math.cos(angle) * dist;
    const ty = Math.sin(angle) * dist - 20;
    const color = pack.particles[i % pack.particles.length];
    const size = activeThemePack === 'pixel' ? 8 : 6 + Math.random() * 6;

    p.style.left = `${cx}px`;
    p.style.top = `${cy}px`;
    p.style.width = `${size}px`;
    p.style.height = `${size}px`;
    p.style.backgroundColor = color;
    p.style.borderRadius = activeThemePack === 'pixel' ? '0px' : '9999px';
    p.style.setProperty('--tx', `${tx}px`);
    p.style.setProperty('--ty', `${ty}px`);
    p.style.setProperty('--rot', `${Math.round(Math.random() * 360)}deg`);

    layer.appendChild(p);
    setTimeout(() => p.remove(), 1000);
  }
}

// ============================================================================
// THEME STATE & APPLICATION HELPERS
// ============================================================================
function getCurrentThemePack() {
  return THEME_PACKS[activeThemePack] || THEME_PACKS.default;
}

function getCategoryDisplayName(catId) {
  const pack = getCurrentThemePack();
  if (themePrefs.roleplayLabels && pack.lexicon && pack.lexicon.categories[catId]) {
    return pack.lexicon.categories[catId];
  }
  return THEME_PACKS.default.lexicon.categories[catId] || catId;
}

function getTabDisplayTitle(tabId) {
  const pack = getCurrentThemePack();
  if (themePrefs.roleplayLabels && pack.lexicon && pack.lexicon.tabs[tabId]) {
    return pack.lexicon.tabs[tabId];
  }
  return THEME_PACKS.default.lexicon.tabs[tabId] || (typeof TAB_TITLES !== 'undefined' && TAB_TITLES[tabId]) || tabId;
}

function isThemeUnlocked(themeId) {
  const pack = THEME_PACKS[themeId];
  if (!pack) return false;
  if (pack.unlockXp === 0 || themePrefs.unlockAllFree) return true;
  if (typeof gamificationState !== 'undefined') {
    return gamificationState.xp >= pack.unlockXp;
  }
  return false;
}

function loadThemePackSettings() {
  try {
    const savedTheme = localStorage.getItem(THEME_PACK_KEY);
    if (savedTheme && THEME_PACKS[savedTheme]) {
      activeThemePack = savedTheme;
    }
    const rawPrefs = localStorage.getItem(THEME_PREFS_KEY);
    if (rawPrefs) {
      themePrefs = { ...themePrefs, ...JSON.parse(rawPrefs) };
    }
  } catch (err) {
    activeThemePack = 'default';
  }
}

function saveThemePackSettings() {
  try {
    localStorage.setItem(THEME_PACK_KEY, activeThemePack);
    localStorage.setItem(THEME_PREFS_KEY, JSON.stringify(themePrefs));
  } catch (err) {
    // Ignore storage errors
  }
}

function applyThemePack(themeId, silent = false) {
  if (!THEME_PACKS[themeId]) themeId = 'default';
  if (!isThemeUnlocked(themeId)) {
    themeId = 'default';
  }

  activeThemePack = themeId;
  saveThemePackSettings();

  const pack = getCurrentThemePack();
  document.documentElement.setAttribute('data-theme', themeId);

  // Update browser theme-color meta
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    const isDarkTheme = themeId === 'lofi' || themeId === 'cyber';
    themeMeta.setAttribute(
      'content',
      isDarkTheme ? pack.metaColor : document.documentElement.classList.contains('dark') ? '#0f172a' : pack.metaColor
    );
  }

  // Update Brand Logo SVG & Subtitle
  const brandIcon = document.getElementById('sidebarBrandIcon');
  if (brandIcon) brandIcon.innerHTML = getThemeBrandIconSvg(themeId);

  const brandSub = document.getElementById('sidebarBrandSubtitle');
  if (brandSub) {
    brandSub.textContent = themePrefs.roleplayLabels ? pack.lexicon.brandSubtitle : THEME_PACKS.default.lexicon.brandSubtitle;
  }

  // Update Key Fixed-Position Action Labels
  const addBtnLabel = document.getElementById('toolbarAddTaskLabel');
  if (addBtnLabel) {
    addBtnLabel.textContent = themePrefs.roleplayLabels ? pack.lexicon.addTaskBtn : THEME_PACKS.default.lexicon.addTaskBtn;
  }
  const dwBtnLabel = document.getElementById('toolbarDeepWorkLabel');
  if (dwBtnLabel) {
    dwBtnLabel.textContent = themePrefs.roleplayLabels ? pack.lexicon.deepWorkBtn : THEME_PACKS.default.lexicon.deepWorkBtn;
  }
  const dwTitle = document.getElementById('focusWidgetHeaderTitle');
  if (dwTitle) {
    dwTitle.textContent = themePrefs.roleplayLabels ? pack.lexicon.deepWorkTitle : THEME_PACKS.default.lexicon.deepWorkTitle;
  }

  // Update Sidebar & Header Tab Labels (positions remain 100% fixed)
  ['dashboard', 'study', 'health', 'finance', 'mindset', 'timetable', 'dailylog', 'guide'].forEach((tid) => {
    const navLabel = document.getElementById(`nav-label-${tid}`);
    if (navLabel) navLabel.textContent = getTabDisplayTitle(tid);
  });

  if (typeof currentActiveTab !== 'undefined') {
    const headerSec = document.getElementById('headerCurrentSection');
    if (headerSec) headerSec.textContent = getTabDisplayTitle(currentActiveTab);
  }

  // Sync KANO_CATEGORIES colors & names if already initialized
  if (typeof KANO_CATEGORIES !== 'undefined') {
    Object.keys(pack.chartColors).forEach((catId) => {
      if (KANO_CATEGORIES[catId]) {
        KANO_CATEGORIES[catId].colorHex = pack.chartColors[catId];
        KANO_CATEGORIES[catId].name = getCategoryDisplayName(catId);
      }
    });
  }

  // Sync Dashboard ideal 40-40-20 target sentence with active theme lexicon
  const targetLegend = document.getElementById('dashboardTargetLegend');
  if (targetLegend) {
    targetLegend.innerHTML =
      `Mục tiêu lý tưởng: <strong class="text-orange-600">40% ${getCategoryDisplayName('must')}</strong> · ` +
      `<strong class="text-blue-600">40% ${getCategoryDisplayName('perf')}</strong> · ` +
      `<strong class="text-emerald-600">20% ${getCategoryDisplayName('attr')}</strong> · ` +
      `<strong class="text-slate-500">0% ${getCategoryDisplayName('indiff')}</strong> · ` +
      `<strong class="text-rose-600">0% ${getCategoryDisplayName('rev')}</strong>`;
  }

  // Sync Kano category <select> options in unified Add/Edit Task modal
  ['quickTaskCategory'].forEach((selId) => {
    const sel = document.getElementById(selId);
    if (!sel) return;
    const metas = {
      must: '🔴 {name} (Must-be) — Mục tiêu 40%',
      perf: '🔵 {name} (Performance) — Mục tiêu 40%',
      attr: '🟢 {name} (Attractive) — Mục tiêu 20%',
      indiff: '⚪ {name} (Indifferent) — Mục tiêu 0%',
      rev: '🟣 {name} (Reverse) — Mục tiêu 0%',
    };
    Array.from(sel.options).forEach((opt) => {
      if (metas[opt.value]) {
        opt.textContent = metas[opt.value].replace('{name}', getCategoryDisplayName(opt.value));
      }
    });
  });

  // Re-render live views so names, icons, chart colors update immediately
  if (typeof renderDashboard === 'function') renderDashboard();
  if (typeof renderStudyTab === 'function') renderStudyTab();
  if (typeof renderHandbook === 'function') renderHandbook();
  if (typeof selectYear === 'function' && typeof currentSelectedYear !== 'undefined') {
    selectYear(currentSelectedYear);
  }
  if (typeof kanoChart !== 'undefined' && kanoChart) {
    const darkSurface =
      document.documentElement.classList.contains('dark') ||
      themeId === 'lofi' ||
      themeId === 'cyber';
    const tickColor = darkSurface ? '#94a3b8' : '#64748b';
    const titleColor = darkSurface ? '#cbd5e1' : '#475569';
    const gridColor = darkSurface ? 'rgba(148, 163, 184, 0.14)' : '#f1f5f9';

    kanoChart.options.scales.x.ticks.color = tickColor;
    kanoChart.options.scales.x.title.color = titleColor;
    kanoChart.options.scales.x.grid.color = gridColor;
    kanoChart.options.scales.y.ticks.color = tickColor;
    kanoChart.options.scales.y.title.color = titleColor;
    kanoChart.options.scales.y.grid.color = gridColor;

    kanoChart.data.datasets.forEach((ds) => {
      const c = pack.chartColors[ds.catId];
      if (c) {
        ds.borderColor = c;
        ds.backgroundColor = c;
      }
      if (typeof KANO_CATEGORIES !== 'undefined' && KANO_CATEGORIES[ds.catId]) {
        ds.label = `${KANO_CATEGORIES[ds.catId].name} (${KANO_CATEGORIES[ds.catId].en})`;
      }
    });
    kanoChart.update();
  }
  if (typeof renderGamificationWidgets === 'function') renderGamificationWidgets();
  if (typeof renderFloatingHexHud === 'function') renderFloatingHexHud();
  if (typeof renderReviewTab === 'function') renderReviewTab();
  if (typeof renderThemeStudioModal === 'function') renderThemeStudioModal();

  if (!silent && typeof showToast === 'function') {
    playThemeSfx('complete');
    showToast(`Đã chuyển sang giao diện: ${pack.name}`);
  }
}

function cycleNextThemePack() {
  const unlocked = THEME_ORDER.filter((tid) => isThemeUnlocked(tid));
  if (!unlocked.length) return;
  const currentIdx = unlocked.indexOf(activeThemePack);
  const nextId = unlocked[(currentIdx + 1) % unlocked.length];
  applyThemePack(nextId, false);
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  if (typeof recordGamificationEvent === 'function') {
    recordGamificationEvent('theme_switch', { themeId: nextId });
  }
}

function toggleThemePref(key) {
  themePrefs[key] = !themePrefs[key];
  saveThemePackSettings();
  applyThemePack(activeThemePack, true);
  if (typeof showToast === 'function') {
    if (key === 'roleplayLabels') {
      showToast(themePrefs.roleplayLabels ? 'Đã bật ngôn ngữ nhập vai theo theme' : 'Đã giữ nhãn Kano tiêu chuẩn');
    } else if (key === 'soundEnabled') {
      showToast(themePrefs.soundEnabled ? 'Đã bật âm thanh hiệu ứng' : 'Đã tắt âm thanh hiệu ứng');
    } else if (key === 'fxEnabled') {
      showToast(themePrefs.fxEnabled ? 'Đã bật hiệu ứng ăn mừng' : 'Đã tắt hiệu ứng ăn mừng');
    } else if (key === 'unlockAllFree') {
      showToast(themePrefs.unlockAllFree ? 'Đã mở khóa tự do toàn bộ 12 giao diện!' : 'Đã bật lại chế độ mở khóa theo điểm');
    }
  }
}
