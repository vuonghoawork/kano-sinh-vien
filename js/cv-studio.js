// ============================================================================
// KANO SINH VIÊN — PROFESSIONAL CV STUDIO (INSPIRED BY ITVIEC CV STUDIO)
// - 5 Professional A4 Templates: Minimal, Modern (Recommended), Classic, Polished, Executive
// - Live A4 Preview Canvas + Real-time Profile Editor + Photo Upload + Custom Accent/Font
// - Job-Tailored Match Score & AI Summary Upgrade + Clean A4 PDF Export
// ============================================================================
(function () {
  'use strict';

  const CV_STUDIO_KEY = 'kano_sv_cv_studio_v2';
  const WORKER_AI_ENDPOINT = 'https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/ai-advisor';

  const CV_TEMPLATES = [
    { id: 'formal', name: 'Formal', badge: '', desc: 'Thanh lịch, hộp thông tin nền nhạt & tiêu đề có icon' },
    { id: 'fresh', name: 'Fresh', badge: '', desc: 'Điểm nhấn xanh cốm trẻ trung, đường kẻ hiện đại' },
    { id: 'polished', name: 'Polished', badge: '', desc: 'Cột trái màu đậm chuyên nghiệp, nổi bật dự án' },
    { id: 'vintage', name: 'Vintage', badge: '', desc: 'Nâu trầm cổ điển kết hợp cột phải màu kem' },
    { id: 'classic', name: 'Classic', badge: 'Chuẩn ATS', desc: 'Tối giản học thuật, chuẩn nộp tập đoàn' },
    { id: 'modern', name: 'Modern', badge: 'Nhà tuyển dụng gợi ý', desc: 'Cột trái navy nổi bật, ảnh tròn góc phải' },
    { id: 'cubic', name: 'Cubic', badge: '', desc: 'Góc nhấn đỏ rượu sang trọng, chia cột theo mốc thời gian' },
    { id: 'minimal', name: 'Minimal', badge: '', desc: 'Header xám than hiện đại, chia cột trái/phải gọn gàng' },
    { id: 'stylish', name: 'Stylish', badge: '', desc: 'Header xám cắt chéo, ảnh tròn lớn & tiêu đề đỏ nổi bật' },
  ];

  const ACCENT_PRESETS = [
    { id: 'charcoal', label: 'Xám than', hex: '#374151', soft: '#f3f4f6' },
    { id: 'navy', label: 'Xanh Navy', hex: '#0f294a', soft: '#eff6ff' },
    { id: 'teal', label: 'Xanh Teal', hex: '#0f5c6e', soft: '#ecfeff' },
    { id: 'crimson', label: 'Đỏ rượu', hex: '#9f1239', soft: '#fff1f2' },
    { id: 'indigo', label: 'Chàm hiện đại', hex: '#312e81', soft: '#eef2ff' },
  ];

  let studio = {
    leftMode: 'templates', // 'templates' | 'edit'
    openSections: { personal: true, about: true, edu: false, skills: false, exp: true, extra: false },
    customizeOpen: false,
    templateId: 'minimal',
    accentId: 'charcoal',
    fontScale: 'md', // 'sm' | 'md' | 'lg'
    showAvatar: true,
    showAvailability: true,
    aiLoading: false,
    targetJob: null,
    profile: {
      fullName: '',
      headline: 'SINH VIÊN / FRESHER',
      phone: '',
      email: '',
      dob: '',
      address: '',
      website: '',
      avatarDataUrl: '',
      about: '',
      school: '',
      eduPeriod: '09/2023 - HIỆN TẠI',
      major: '',
      gpa: '',
      skills: 'Giao tiếp tốt, Tin học văn phòng, Làm việc nhóm, Quản lý thời gian',
      languages: 'Tiếng Anh: Trung cấp',
      certificates: '',
      availability: 'Linh hoạt xoay ca theo Thời khóa biểu (trống chiều T2–T6 & cuối tuần)',
      experiences: [
        {
          id: 'exp_1',
          period: '06/2025 - HIỆN TẠI',
          role: 'Dự án cá nhân / Sinh viên làm thêm',
          company: 'CLB / Tự triển khai',
          bullets: 'Phối hợp nhóm triển khai sản phẩm đúng tiến độ.\nChủ động giải quyết vấn đề và báo cáo kết quả rõ ràng.',
          projectName: '',
          techStack: '',
          teamSize: '',
        },
      ],
    },
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(msg, type = 'info') {
    if (typeof showToast === 'function') showToast(msg, type);
  }

  function loadStudio() {
    try {
      const raw = localStorage.getItem(CV_STUDIO_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          studio = {
            ...studio,
            ...parsed,
            aiLoading: false,
            customizeOpen: false,
            profile: {
              ...studio.profile,
              ...(parsed.profile || {}),
              experiences: Array.isArray(parsed.profile?.experiences)
                ? parsed.profile.experiences
                : studio.profile.experiences,
            },
          };
          return;
        }
      }
      // Migrate from v1 CV profile if present
      const oldRaw = localStorage.getItem('kano_sv_cv_profile_v1');
      if (oldRaw) {
        const old = JSON.parse(oldRaw);
        if (old && typeof old === 'object') {
          studio.profile.fullName = old.fullName || '';
          studio.profile.phone = old.phone || '';
          studio.profile.email = old.email || '';
          studio.profile.school = old.schoolMajor || '';
          studio.profile.gpa = old.yearGpa || '';
          studio.profile.skills = old.skills || studio.profile.skills;
          studio.profile.availability = old.availability || studio.profile.availability;
          if (old.experience) {
            studio.profile.experiences[0].bullets = old.experience;
          }
        }
      }
    } catch (_) {}
  }

  function saveStudio() {
    try {
      const { aiLoading, customizeOpen, targetJob, ...persist } = studio;
      localStorage.setItem(CV_STUDIO_KEY, JSON.stringify(persist));
    } catch (_) {}
  }

  function getAccent() {
    return ACCENT_PRESETS.find((a) => a.id === studio.accentId) || ACCENT_PRESETS[0];
  }

  function computeProfileCompletion() {
    const p = studio.profile;
    const checks = [
      Boolean(String(p.fullName || '').trim()),
      Boolean(String(p.headline || '').trim()),
      Boolean(String(p.phone || '').trim()),
      Boolean(String(p.email || '').trim()),
      Boolean(String(p.about || '').trim() || studio.targetJob),
      Boolean(String(p.school || '').trim()),
      Boolean(String(p.skills || '').trim()),
      Array.isArray(p.experiences) && p.experiences.some((e) => String(e.role || '').trim() || String(e.bullets || '').trim()),
      Boolean(String(p.languages || '').trim()),
      Boolean(String(p.address || '').trim() || String(p.website || '').trim()),
    ];
    const done = checks.filter(Boolean).length;
    return Math.round((done / checks.length) * 100);
  }

  function computeJobMatch(job) {
    const p = studio.profile;
    if (!job) return { pct: 0, matched: [], suggested: [] };
    const jdText = `${job.title || ''} ${job.jobType || ''} ${job.snippet || ''} ${job.fullDescription || ''}`.toLowerCase();
    const userHay = `${p.headline} ${p.about} ${p.skills} ${p.major} ${p.languages} ${p.experiences.map((e) => `${e.role} ${e.bullets} ${e.techStack}`).join(' ')}`.toLowerCase();
    const catalog = [
      { label: 'Giao tiếp khách hàng', re: /giao tiếp|phục vụ|bán hàng|tư vấn|cskh|nhà hàng|quán/ },
      { label: 'Pha chế / F&B', re: /pha chế|barista|cà phê|coffee|trà sữa|bếp|f&b/ },
      { label: 'Thu ngân / POS', re: /thu ngân|pos|tính tiền|kế toán|kiểm kho/ },
      { label: 'Tin học văn phòng', re: /excel|word|văn phòng|hành chính|nhập liệu|báo cáo/ },
      { label: 'Marketing / Content / Thiết kế', re: /marketing|content|tiktok|facebook|canva|design|thiết kế|video|seo/ },
      { label: 'Lập trình / CNTT', re: /developer|software|it\b|lập trình|web|react|java|python|sql|html|css|js|data|tester|qa/ },
      { label: 'Tiếng Anh', re: /tiếng anh|english|ielts|toeic/ },
      { label: 'Xoay ca / Đúng giờ', re: /xoay ca|theo ca|part[\s-]?time|đúng giờ|linh hoạt|cuối tuần/ },
      { label: 'Làm việc nhóm', re: /nhóm|team|nhiệt tình|chịu áp lực|trách nhiệm/ },
    ];
    const required = catalog.filter((c) => c.re.test(jdText));
    const matched = required.filter((c) => c.re.test(userHay)).map((c) => c.label);
    const suggested = required.filter((c) => !c.re.test(userHay)).map((c) => c.label);
    const pct = required.length ? Math.min(98, Math.max(50, Math.round((matched.length / required.length) * 100))) : 82;
    return { pct, matched, suggested };
  }

  function getResolvedAbout() {
    const raw = String(studio.profile.about || '').trim();
    if (raw) return raw;
    const job = studio.targetJob;
    if (job) {
      return `Sinh viên năng động (${studio.profile.school || 'Đại học'}), mong muốn ứng tuyển vị trí "${job.title}" tại ${job.employer || 'Quý đơn vị'}. Sẵn sàng học hỏi nhanh, làm việc có trách nhiệm và phát huy thế mạnh ${studio.profile.skills.split(',').slice(0, 3).join(', ')} để đóng góp hiệu quả cho đội ngũ.`;
    }
    return 'Sinh viên nhiệt huyết, ham học hỏi và có tinh thần trách nhiệm cao. Mong muốn áp dụng kiến thức chuyên ngành vào môi trường làm việc thực tế và phát triển kỹ năng nghề nghiệp.';
  }

  function renderAvatarHtml(sizePx, roundedClass) {
    if (!studio.showAvatar) return '';
    const p = studio.profile;
    const initials = String(p.fullName || 'SV')
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((w) => w[0] || '')
      .join('')
      .toUpperCase() || 'SV';
    if (p.avatarDataUrl) {
      return `<img src="${esc(p.avatarDataUrl)}" alt="Avatar" style="width:${sizePx}px;height:${sizePx}px;object-fit:cover;" class="${roundedClass} shrink-0 border-2 border-white/80 bg-white" />`;
    }
    return `<div style="width:${sizePx}px;height:${sizePx}px;font-size:${Math.round(sizePx * 0.34)}px;" class="${roundedClass} shrink-0 bg-amber-100 text-amber-900 font-extrabold flex items-center justify-center border-2 border-white/80">${esc(initials)}</div>`;
  }

  function renderExperiencesHtml(compact = false) {
    const exps = Array.isArray(studio.profile.experiences) ? studio.profile.experiences : [];
    if (exps.length === 0) return '<div style="color:#94a3b8;font-style:italic;">Chưa cập nhật kinh nghiệm / dự án</div>';
    return exps
      .map((e) => {
        const bullets = String(e.bullets || '')
          .split(/\r?\n/)
          .map((b) => b.trim())
          .filter(Boolean);
        return `
          <div style="margin-bottom:${compact ? '10px' : '14px'};">
            ${e.period ? `<div style="font-size:0.86em;color:#64748b;font-weight:600;">${esc(e.period)}</div>` : ''}
            <div style="font-weight:800;color:#0f172a;margin-top:2px;">
              ${esc(e.role || 'Vị trí / Vai trò')}${e.company ? ` <span style="font-weight:500;color:#475569;">| ${esc(e.company)}</span>` : ''}
            </div>
            ${
              bullets.length
                ? `<ul style="margin:5px 0 0 16px;padding:0;list-style:disc;color:#334155;">
                    ${bullets.map((b) => `<li style="margin-bottom:2px;">${esc(b.replace(/^[-•*]\s*/, ''))}</li>`).join('')}
                  </ul>`
                : ''
            }
            ${
              e.projectName || e.techStack || e.teamSize
                ? `<div style="margin-top:6px;padding-left:8px;border-left:2px solid #cbd5e1;font-size:0.92em;color:#334155;">
                    ${e.projectName ? `<div><strong>Dự án:</strong> ${esc(e.projectName)}</div>` : ''}
                    ${e.techStack ? `<div><strong>Công nghệ / Công cụ:</strong> ${esc(e.techStack)}</div>` : ''}
                    ${e.teamSize ? `<div><strong>Quy mô:</strong> ${esc(e.teamSize)}</div>` : ''}
                  </div>`
                : ''
            }
          </div>`;
      })
      .join('');
  }

  function renderCvPaperContent(templateId) {
    const p = studio.profile;
    const acc = getAccent();
    const job = studio.targetJob;
    const displayName = p.fullName || 'Nguyễn Văn A';
    const displayHeadline = p.headline || (job ? job.title.toUpperCase() : 'SINH VIÊN / FRESHER');
    const aboutText = getResolvedAbout();
    const skillsList = String(p.skills || '')
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const fontPx = studio.fontScale === 'sm' ? '11.5px' : studio.fontScale === 'lg' ? '13.5px' : '12.5px';

    const contactRow = (lightText = false) => {
      const col = lightText ? '#e2e8f0' : '#475569';
      const items = [
        p.phone ? `📞 ${esc(p.phone)}` : '',
        p.dob ? `🎂 ${esc(p.dob)}` : '',
        p.email ? `✉️ ${esc(p.email)}` : '',
        p.address ? `📍 ${esc(p.address)}` : '',
        p.website ? `🔗 ${esc(p.website)}` : '',
      ].filter(Boolean);
      if (!items.length) return `<div style="color:${col};font-size:0.9em;">📞 09xx xxx xxx · ✉️ sinhvien@email.com</div>`;
      return `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 14px;color:${col};font-size:0.9em;margin-top:8px;">
        ${items.map((it) => `<div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${it}</div>`).join('')}
      </div>`;
    };

    const eduBlock = `
      <div style="font-weight:800;color:#0f172a;">${esc(p.school || 'Trường Đại học của bạn')}</div>
      <div style="color:#475569;margin-top:2px;">${esc(p.eduPeriod || '09/2023 - HIỆN TẠI')}${p.major ? ` | ${esc(p.major)}` : ''}${p.gpa ? ` · ${esc(p.gpa)}` : ''}</div>`;

    const skillsPills = skillsList.length
      ? `<div style="display:flex;flex-wrap:wrap;gap:5px;">${skillsList
          .map((s) => `<span style="padding:2px 8px;border-radius:6px;background:${acc.soft};color:${acc.hex};font-weight:700;font-size:0.9em;">${esc(s)}</span>`)
          .join('')}</div>`
      : '<span style="color:#94a3b8;font-style:italic;">Cập nhật các kỹ năng chuyên môn của bạn</span>';

    // TEMPLATE 1: FORMAL (Light-tint About/Contact band + square icon section headers)
    if (templateId === 'formal') {
      const fColor = studio.accentId === 'charcoal' ? '#2c5d63' : acc.hex;
      const fSec = (icon, title) => `<div style="display:flex;align-items:center;gap:8px;margin:14px 0 8px;padding-bottom:4px;border-bottom:1.5px solid #cbd5e1;"><span style="width:18px;height:18px;border-radius:4px;background:${fColor};color:#fff;font-size:10px;display:inline-flex;align-items:center;justify-content:center;">${icon}</span><span style="font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:${fColor};">${title}</span></div>`;
      return `
        <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:${fontPx};line-height:1.55;color:#1e293b;background:#fff;padding:24px 28px;">
          <div style="margin-bottom:12px;">
            <div style="font-size:1.7em;font-weight:800;color:${fColor};">${esc(displayName)}</div>
            <div style="font-size:0.92em;font-weight:700;letter-spacing:0.07em;color:#475569;text-transform:uppercase;margin-top:2px;">${esc(displayHeadline)}</div>
          </div>
          <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:14px;padding:12px 14px;border-radius:8px;background:#eef5f5;border:1px solid #d7e7e7;">
            <div style="white-space:pre-line;color:#334155;font-size:0.94em;">${esc(aboutText)}</div>
            <div style="font-size:0.88em;color:#334155;display:grid;gap:4px;align-content:start;">
              ${p.phone ? `<div>📞 ${esc(p.phone)}</div>` : ''}
              ${p.email ? `<div style="word-break:break-all;">✉️ ${esc(p.email)}</div>` : ''}
              ${p.dob ? `<div>🎂 ${esc(p.dob)}</div>` : ''}
              ${p.address ? `<div>📍 ${esc(p.address)}</div>` : ''}
              ${p.website ? `<div style="word-break:break-all;">🔗 ${esc(p.website)}</div>` : ''}
            </div>
          </div>
          ${fSec('★', 'Kỹ năng')}
          ${skillsPills}
          ${fSec('💼', 'Kinh nghiệm làm việc & Dự án')}
          ${renderExperiencesHtml()}
          ${fSec('🎓', 'Học vấn')}
          ${eduBlock}
          ${p.languages ? `${fSec('🌐', 'Ngoại ngữ')}<div>${esc(p.languages)}</div>` : ''}
          ${p.certificates ? `${fSec('🏅', 'Chứng chỉ')}<div style="white-space:pre-line;">${esc(p.certificates)}</div>` : ''}
          ${studio.showAvailability && p.availability ? `${fSec('⏰', 'Lịch sẵn sàng')}<div style="color:#047857;font-weight:600;">${esc(p.availability)}</div>` : ''}
        </div>`;
    }

    // TEMPLATE 2: FRESH (Lime-green geometric accent behind name + crisp black horizontal rules)
    if (templateId === 'fresh') {
      const lime = studio.accentId === 'charcoal' ? '#84cc16' : acc.hex;
      const frTitle = (txt) => `<div style="display:flex;align-items:center;gap:10px;margin:14px 0 8px;"><span style="width:26px;height:2px;background:#0f172a;display:inline-block;"></span><span style="font-weight:900;letter-spacing:0.06em;text-transform:uppercase;color:#0f172a;">${txt}</span></div>`;
      return `
        <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:${fontPx};line-height:1.55;color:#1e293b;background:#fff;padding:24px 28px;border-bottom:6px solid ${lime};">
          <div style="display:grid;grid-template-columns:1.25fr 1fr;gap:14px;align-items:center;padding-bottom:14px;">
            <div style="position:relative;padding:10px 0 10px 14px;">
              <div style="position:absolute;left:0;top:2px;width:44px;height:44px;background:${lime};border-radius:3px;"></div>
              <div style="position:relative;font-size:1.6em;font-weight:900;color:#0f172a;line-height:1.2;">${esc(displayName)}</div>
              <div style="position:relative;font-size:0.9em;font-weight:700;color:#475569;text-transform:uppercase;margin-top:2px;">${esc(displayHeadline)}</div>
            </div>
            <div style="font-size:0.86em;color:#475569;display:grid;gap:3px;">
              ${p.phone ? `<div>📞 ${esc(p.phone)}</div>` : ''}
              ${p.dob ? `<div>🎂 ${esc(p.dob)}</div>` : ''}
              ${p.email ? `<div style="word-break:break-all;">✉️ ${esc(p.email)}</div>` : ''}
              ${p.address ? `<div>📍 ${esc(p.address)}</div>` : ''}
              ${p.website ? `<div style="word-break:break-all;">🔗 ${esc(p.website)}</div>` : ''}
            </div>
          </div>
          ${frTitle('Giới thiệu')}
          <div style="padding-left:36px;white-space:pre-line;color:#334155;">${esc(aboutText)}</div>
          ${frTitle('Học vấn')}
          <div style="padding-left:36px;">${eduBlock}</div>
          ${frTitle('Kỹ năng')}
          <div style="padding-left:36px;">${skillsPills}</div>
          ${frTitle('Kinh nghiệm làm việc')}
          <div style="padding-left:36px;border-left:3px solid ${lime};margin-left:12px;">${renderExperiencesHtml()}</div>
          ${p.languages ? `${frTitle('Ngoại ngữ')}<div style="padding-left:36px;">${esc(p.languages)}</div>` : ''}
          ${studio.showAvailability && p.availability ? `${frTitle('Lịch sẵn sàng')}<div style="padding-left:36px;color:#047857;font-weight:600;">${esc(p.availability)}</div>` : ''}
        </div>`;
    }

    // TEMPLATE 3: VINTAGE (Espresso brown header left + warm cream sidebar right with circular avatar)
    if (templateId === 'vintage') {
      const brown = studio.accentId === 'charcoal' ? '#4e342e' : acc.hex;
      const vSec = `font-size:0.92em;font-weight:800;letter-spacing:0.07em;text-transform:uppercase;color:${brown};border-bottom:1px solid #d6ccc2;padding-bottom:4px;margin:14px 0 8px;`;
      return `
        <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:${fontPx};line-height:1.55;color:#292524;background:#fff;display:grid;grid-template-columns:66% 34%;min-height:820px;">
          <div>
            <div style="background:${brown};color:#fff;padding:24px 24px 20px;">
              <div style="font-size:1.6em;font-weight:800;line-height:1.2;">${esc(displayName)}</div>
              <div style="font-size:0.88em;letter-spacing:0.06em;text-transform:uppercase;opacity:0.88;margin-top:3px;">${esc(displayHeadline)}</div>
              <div style="margin-top:10px;font-size:0.9em;color:#f5ebe0;white-space:pre-line;">${esc(aboutText)}</div>
            </div>
            <div style="padding:14px 24px 24px;">
              <div style="${vSec}">Kỹ năng</div>
              ${skillsPills}
              <div style="${vSec}">Kinh nghiệm &amp; Dự án</div>
              ${renderExperiencesHtml()}
              ${studio.showAvailability && p.availability ? `<div style="${vSec}">Lịch sẵn sàng</div><div style="color:#047857;font-weight:600;">${esc(p.availability)}</div>` : ''}
            </div>
          </div>
          <div style="background:#e8e2da;padding:22px 18px;display:flex;flex-direction:column;gap:14px;">
            <div style="display:flex;justify-content:center;">${renderAvatarHtml(84, 'rounded-full')}</div>
            <div style="font-size:0.86em;color:#44403c;display:grid;gap:5px;padding-bottom:10px;border-bottom:1px solid #d6ccc2;">
              ${p.phone ? `<div>📞 ${esc(p.phone)}</div>` : ''}
              ${p.email ? `<div style="word-break:break-all;">✉️ ${esc(p.email)}</div>` : ''}
              ${p.dob ? `<div>🎂 ${esc(p.dob)}</div>` : ''}
              ${p.address ? `<div>📍 ${esc(p.address)}</div>` : ''}
              ${p.website ? `<div style="word-break:break-all;">🔗 ${esc(p.website)}</div>` : ''}
            </div>
            <div><div style="${vSec};margin-top:0;">Học vấn</div>${eduBlock}</div>
            ${p.certificates ? `<div><div style="${vSec};margin-top:0;">Chứng chỉ</div><div style="white-space:pre-line;">${esc(p.certificates)}</div></div>` : ''}
            ${p.languages ? `<div><div style="${vSec};margin-top:0;">Ngoại ngữ</div><div>${esc(p.languages)}</div></div>` : ''}
          </div>
        </div>`;
    }

    // TEMPLATE 4: STYLISH (Angled light-gray header + large circular avatar right + vibrant crimson 2-col body)
    if (templateId === 'stylish') {
      const red = studio.accentId === 'charcoal' ? '#dc2626' : acc.hex;
      const stH = `font-size:0.92em;font-weight:900;letter-spacing:0.06em;text-transform:uppercase;color:${red};margin:14px 0 7px;`;
      return `
        <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:${fontPx};line-height:1.55;color:#1e293b;background:#fff;">
          <div style="background:linear-gradient(174deg,#eceff1 76%,#ffffff 76.5%);padding:26px 28px 28px;display:flex;align-items:center;justify-content:space-between;gap:16px;">
            <div>
              <div style="font-size:1.75em;font-weight:900;color:#111827;line-height:1.15;">${esc(displayName)}</div>
              <div style="font-size:0.92em;font-weight:700;letter-spacing:0.12em;color:#475569;text-transform:uppercase;margin-top:5px;">${esc(displayHeadline)}</div>
            </div>
            ${renderAvatarHtml(88, 'rounded-full')}
          </div>
          <div style="display:grid;grid-template-columns:36% 64%;gap:22px;padding:4px 28px 26px;">
            <div style="border-right:1px solid #f1f5f9;padding-right:14px;">
              <div style="${stH};margin-top:0;">Thông tin cá nhân</div>
              <div style="font-size:0.88em;color:#334155;display:grid;gap:4px;">
                ${p.phone ? `<div>📞 ${esc(p.phone)}</div>` : ''}
                ${p.email ? `<div style="word-break:break-all;">✉️ ${esc(p.email)}</div>` : ''}
                ${p.dob ? `<div>🎂 ${esc(p.dob)}</div>` : ''}
                ${p.address ? `<div>📍 ${esc(p.address)}</div>` : ''}
                ${p.website ? `<div style="word-break:break-all;">🔗 ${esc(p.website)}</div>` : ''}
              </div>
              <div style="${stH}">Giới thiệu</div>
              <div style="white-space:pre-line;color:#475569;font-size:0.93em;">${esc(aboutText)}</div>
              <div style="${stH}">Học vấn</div>
              ${eduBlock}
              <div style="${stH}">Kỹ năng</div>
              ${skillsPills}
              ${p.languages ? `<div style="${stH}">Ngoại ngữ</div><div>${esc(p.languages)}</div>` : ''}
            </div>
            <div>
              <div style="${stH};margin-top:0;">Kinh nghiệm &amp; Dự án</div>
              ${renderExperiencesHtml()}
              ${p.certificates ? `<div style="${stH}">Chứng chỉ</div><div style="white-space:pre-line;">${esc(p.certificates)}</div>` : ''}
              ${studio.showAvailability && p.availability ? `<div style="${stH}">Lịch sẵn sàng</div><div style="color:#047857;font-weight:600;">${esc(p.availability)}</div>` : ''}
            </div>
          </div>
        </div>`;
    }

    // TEMPLATE 5: MINIMAL (Matches the right-hand preview in ITviec reference!)
    if (templateId === 'minimal') {
      const rowStyle = 'display:grid;grid-template-columns:130px minmax(0,1fr);gap:14px;padding:13px 0;border-bottom:1px solid #e2e8f0;';
      const lblStyle = 'font-weight:800;color:#1e293b;font-size:0.95em;';
      return `
        <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:${fontPx};line-height:1.55;color:#1e293b;background:#fff;">
          <div style="background:${acc.hex};color:#fff;padding:24px 28px;display:flex;align-items:center;gap:18px;">
            ${renderAvatarHtml(76, 'rounded-xl')}
            <div style="min-width:0;flex:1;">
              <div style="font-size:1.65em;font-weight:800;line-height:1.2;">${esc(displayName)}</div>
              <div style="font-size:0.95em;font-weight:700;letter-spacing:0.06em;opacity:0.9;margin-top:3px;text-transform:uppercase;">${esc(displayHeadline)}</div>
              ${contactRow(true)}
            </div>
          </div>
          <div style="padding:10px 28px 26px;">
            <div style="${rowStyle}"><div style="${lblStyle}">Giới thiệu</div><div style="white-space:pre-line;color:#334155;">${esc(aboutText)}</div></div>
            <div style="${rowStyle}"><div style="${lblStyle}">Học vấn</div><div>${eduBlock}</div></div>
            <div style="${rowStyle}"><div style="${lblStyle}">Kỹ năng</div><div>${skillsPills}</div></div>
            <div style="${rowStyle}"><div style="${lblStyle}">Kinh nghiệm làm việc</div><div>${renderExperiencesHtml()}</div></div>
            ${p.languages ? `<div style="${rowStyle}"><div style="${lblStyle}">Ngoại ngữ</div><div>${esc(p.languages)}</div></div>` : ''}
            ${p.certificates ? `<div style="${rowStyle}"><div style="${lblStyle}">Chứng chỉ</div><div style="white-space:pre-line;">${esc(p.certificates)}</div></div>` : ''}
            ${studio.showAvailability && p.availability ? `<div style="display:grid;grid-template-columns:130px minmax(0,1fr);gap:14px;padding:13px 0;"><div style="${lblStyle}">Lịch sẵn sàng</div><div style="color:#047857;font-weight:600;">${esc(p.availability)}</div></div>` : ''}
          </div>
        </div>`;
    }

    // TEMPLATE 2: MODERN (Navy left column + circular photo top-right, like ITviec Modern)
    if (templateId === 'modern') {
      const sideTitle = `font-size:0.92em;font-weight:800;letter-spacing:0.07em;text-transform:uppercase;color:${acc.hex};border-bottom:1.5px solid ${acc.hex};padding-bottom:4px;margin-bottom:8px;`;
      return `
        <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:${fontPx};line-height:1.55;color:#1e293b;background:#fff;display:grid;grid-template-columns:34% 66%;min-height:820px;">
          <div style="background:#f8fafc;border-right:1px solid #e2e8f0;">
            <div style="background:${acc.hex};color:#fff;padding:22px 18px 26px;">
              <div style="font-size:1.45em;font-weight:800;line-height:1.2;">${esc(displayName)}</div>
              <div style="font-size:0.88em;opacity:0.9;margin-top:4px;font-weight:600;">${esc(displayHeadline)}</div>
              <div style="margin-top:12px;font-size:0.86em;display:grid;gap:4px;color:#e2e8f0;">
                ${p.phone ? `<div>📞 ${esc(p.phone)}</div>` : ''}
                ${p.email ? `<div style="word-break:break-all;">✉️ ${esc(p.email)}</div>` : ''}
                ${p.dob ? `<div>🎂 ${esc(p.dob)}</div>` : ''}
                ${p.address ? `<div>📍 ${esc(p.address)}</div>` : ''}
                ${p.website ? `<div style="word-break:break-all;">🔗 ${esc(p.website)}</div>` : ''}
              </div>
            </div>
            <div style="padding:18px;display:grid;gap:16px;">
              <div><div style="${sideTitle}">Học vấn</div>${eduBlock}</div>
              <div><div style="${sideTitle}">Kỹ năng</div>${skillsPills}</div>
              ${p.languages ? `<div><div style="${sideTitle}">Ngoại ngữ</div><div>${esc(p.languages)}</div></div>` : ''}
              ${p.certificates ? `<div><div style="${sideTitle}">Chứng chỉ</div><div style="white-space:pre-line;">${esc(p.certificates)}</div></div>` : ''}
            </div>
          </div>
          <div style="padding:22px 24px;display:flex;flex-direction:column;gap:16px;">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding-bottom:14px;border-bottom:1px solid #e2e8f0;">
              <div style="flex:1;">
                <div style="${sideTitle}">Giới thiệu bản thân</div>
                <div style="white-space:pre-line;color:#334155;">${esc(aboutText)}</div>
              </div>
              ${renderAvatarHtml(68, 'rounded-full')}
            </div>
            <div>
              <div style="${sideTitle}">Kinh nghiệm &amp; Dự án</div>
              ${renderExperiencesHtml()}
            </div>
            ${studio.showAvailability && p.availability ? `<div><div style="${sideTitle}">Thời gian làm việc</div><div style="color:#047857;font-weight:600;">${esc(p.availability)}</div></div>` : ''}
          </div>
        </div>`;
    }

    // TEMPLATE 3: CLASSIC (Clean centered ATS-friendly white layout)
    if (templateId === 'classic') {
      const secTitle = `font-size:0.95em;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:${acc.hex};border-bottom:1.5px solid #cbd5e1;padding-bottom:4px;margin:14px 0 8px;`;
      return `
        <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:${fontPx};line-height:1.55;color:#1e293b;background:#fff;padding:28px 32px;">
          <div style="text-align:center;padding-bottom:14px;border-bottom:2px solid ${acc.hex};">
            <div style="font-size:1.75em;font-weight:800;color:#0f172a;">${esc(displayName)}</div>
            <div style="font-size:0.95em;font-weight:700;color:${acc.hex};letter-spacing:0.06em;margin-top:2px;">${esc(displayHeadline)}</div>
            <div style="margin-top:8px;font-size:0.88em;color:#475569;">
              ${[p.phone, p.email, p.address, p.website].filter(Boolean).map(esc).join('  ·  ') || '09xx xxx xxx  ·  sinhvien@email.com'}
            </div>
          </div>
          <div style="${secTitle}">Mục tiêu &amp; Giới thiệu</div>
          <div style="white-space:pre-line;color:#334155;">${esc(aboutText)}</div>
          <div style="${secTitle}">Kinh nghiệm &amp; Dự án nổi bật</div>
          ${renderExperiencesHtml()}
          <div style="${secTitle}">Học vấn</div>
          ${eduBlock}
          <div style="${secTitle}">Kỹ năng</div>
          ${skillsPills}
          ${p.languages ? `<div style="${secTitle}">Ngoại ngữ</div><div>${esc(p.languages)}</div>` : ''}
          ${p.certificates ? `<div style="${secTitle}">Chứng chỉ</div><div style="white-space:pre-line;">${esc(p.certificates)}</div>` : ''}
          ${studio.showAvailability && p.availability ? `<div style="${secTitle}">Lịch sẵn sàng đi làm</div><div style="color:#047857;font-weight:600;">${esc(p.availability)}</div>` : ''}
        </div>`;
    }

    // TEMPLATE 4: POLISHED (Full solid dark sidebar on the left)
    if (templateId === 'polished') {
      const sideH = 'font-size:0.88em;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#fff;border-bottom:1px solid rgba(255,255,255,0.28);padding-bottom:4px;margin-bottom:8px;';
      const mainH = `font-size:0.95em;font-weight:800;letter-spacing:0.07em;text-transform:uppercase;color:${acc.hex};border-bottom:1.5px solid #e2e8f0;padding-bottom:4px;margin-bottom:8px;`;
      return `
        <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:${fontPx};line-height:1.55;color:#1e293b;background:#fff;display:grid;grid-template-columns:33% 67%;min-height:820px;">
          <div style="background:${acc.hex};color:#f8fafc;padding:24px 18px;display:flex;flex-direction:column;gap:16px;">
            <div style="text-align:center;">
              <div style="display:flex;justify-content:center;margin-bottom:10px;">${renderAvatarHtml(76, 'rounded-full')}</div>
              <div style="font-size:1.35em;font-weight:800;">${esc(displayName)}</div>
              <div style="font-size:0.85em;opacity:0.88;margin-top:3px;">${esc(displayHeadline)}</div>
            </div>
            <div>
              <div style="${sideH}">Liên hệ</div>
              <div style="font-size:0.86em;display:grid;gap:4px;color:#e2e8f0;">
                ${p.phone ? `<div>📞 ${esc(p.phone)}</div>` : ''}
                ${p.email ? `<div style="word-break:break-all;">✉️ ${esc(p.email)}</div>` : ''}
                ${p.dob ? `<div>🎂 ${esc(p.dob)}</div>` : ''}
                ${p.address ? `<div>📍 ${esc(p.address)}</div>` : ''}
                ${p.website ? `<div style="word-break:break-all;">🔗 ${esc(p.website)}</div>` : ''}
              </div>
            </div>
            <div>
              <div style="${sideH}">Học vấn</div>
              <div style="font-weight:700;">${esc(p.school || 'Trường Đại học')}</div>
              <div style="font-size:0.86em;opacity:0.85;">${esc(p.eduPeriod)} ${p.major ? `· ${esc(p.major)}` : ''}</div>
            </div>
            <div>
              <div style="${sideH}">Kỹ năng</div>
              <div style="display:flex;flex-wrap:wrap;gap:4px;">
                ${skillsList.map((s) => `<span style="padding:2px 7px;border-radius:5px;background:rgba(255,255,255,0.16);font-size:0.86em;">${esc(s)}</span>`).join('')}
              </div>
            </div>
            ${p.languages ? `<div><div style="${sideH}">Ngoại ngữ</div><div style="font-size:0.88em;">${esc(p.languages)}</div></div>` : ''}
          </div>
          <div style="padding:24px 26px;display:flex;flex-direction:column;gap:16px;">
            <div><div style="${mainH}">Giới thiệu</div><div style="white-space:pre-line;color:#334155;">${esc(aboutText)}</div></div>
            <div><div style="${mainH}">Kinh nghiệm &amp; Dự án</div>${renderExperiencesHtml()}</div>
            ${p.certificates ? `<div><div style="${mainH}">Chứng chỉ</div><div style="white-space:pre-line;">${esc(p.certificates)}</div></div>` : ''}
            ${studio.showAvailability && p.availability ? `<div><div style="${mainH}">Lịch sẵn sàng</div><div style="color:#047857;font-weight:600;">${esc(p.availability)}</div></div>` : ''}
          </div>
        </div>`;
    }

    // TEMPLATE 9: CUBIC (Burgundy corner triangles + diamond ◆ section headers, like ITviec Cubic)
    const cColor = studio.accentId === 'charcoal' ? '#9f1239' : acc.hex;
    const exH = `font-size:0.94em;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:${cColor};margin:14px 0 6px;display:flex;align-items:center;gap:6px;`;
    return `
      <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:${fontPx};line-height:1.55;color:#1e293b;background:#fff;position:relative;overflow:hidden;padding:26px 30px;">
        <div style="position:absolute;top:0;left:0;width:0;height:0;border-top:34px solid ${cColor};border-right:34px solid transparent;"></div>
        <div style="position:absolute;top:0;right:0;width:0;height:0;border-top:52px solid ${cColor};border-left:32px solid transparent;"></div>
        <div style="padding-bottom:14px;border-bottom:1.5px solid #e2e8f0;position:relative;">
          <div style="font-size:1.7em;font-weight:800;color:${cColor};">${esc(displayName)}</div>
          <div style="font-size:0.95em;font-weight:700;color:#334155;margin-top:2px;">${esc(displayHeadline)}</div>
          ${contactRow(false)}
          <div style="margin-top:10px;white-space:pre-line;color:#334155;">${esc(aboutText)}</div>
        </div>
        <div style="${exH}"><span>◆</span><span>Học vấn</span></div>
        ${eduBlock}
        <div style="${exH}"><span>◆</span><span>Kinh nghiệm &amp; Dự án</span></div>
        ${renderExperiencesHtml()}
        <div style="${exH}"><span>◆</span><span>Kỹ năng</span></div>
        ${skillsPills}
        ${p.languages ? `<div style="${exH}"><span>◆</span><span>Ngoại ngữ</span></div><div>${esc(p.languages)}</div>` : ''}
        ${p.certificates ? `<div style="${exH}"><span>◆</span><span>Chứng chỉ</span></div><div style="white-space:pre-line;">${esc(p.certificates)}</div>` : ''}
        ${studio.showAvailability && p.availability ? `<div style="margin-top:12px;padding:8px 12px;border-radius:8px;background:${acc.soft};color:${cColor};font-weight:700;">⏰ Lịch sẵn sàng: ${esc(p.availability)}</div>` : ''}
      </div>`;
  }

  function renderTemplateThumbCard(tpl) {
    const active = studio.templateId === tpl.id;
    const acc = getAccent();
    let miniGraphic = '';
    if (tpl.id === 'formal') {
      miniGraphic = `<div style="padding:7px;display:grid;gap:5px;"><div style="height:5px;width:62%;background:#2c5d63;border-radius:2px;"></div><div style="height:20px;background:#eef5f5;border-radius:3px;"></div><div style="height:4px;width:35%;background:#2c5d63;border-radius:2px;"></div><div style="height:26px;background:#f1f5f9;border-radius:2px;"></div></div>`;
    } else if (tpl.id === 'fresh') {
      miniGraphic = `<div style="padding:7px;display:grid;gap:5px;"><div style="display:flex;align-items:center;gap:4px;"><div style="width:14px;height:14px;background:#84cc16;border-radius:2px;"></div><div style="height:5px;width:55%;background:#0f172a;border-radius:2px;"></div></div><div style="height:2px;width:25%;background:#0f172a;"></div><div style="height:14px;background:#f1f5f9;border-radius:2px;"></div><div style="height:26px;border-left:2.5px solid #84cc16;background:#f8fafc;"></div></div>`;
    } else if (tpl.id === 'vintage') {
      miniGraphic = `<div style="display:grid;grid-template-columns:64% 36%;height:100%;"><div><div style="height:34%;background:#4e342e;padding:5px;"><div style="height:4px;width:75%;background:#fff;border-radius:2px;"></div><div style="height:3px;width:50%;background:rgba(255,255,255,0.6);margin-top:3px;"></div></div><div style="padding:5px;display:grid;gap:4px;"><div style="height:12px;background:#f1f5f9;border-radius:2px;"></div><div style="height:24px;background:#e2e8f0;border-radius:2px;"></div></div></div><div style="background:#e8e2da;padding:6px;display:grid;gap:5px;align-content:start;"><div style="width:18px;height:18px;border-radius:99px;background:#fff;margin:0 auto;"></div><div style="height:14px;background:#d6ccc2;border-radius:2px;"></div><div style="height:14px;background:#d6ccc2;border-radius:2px;"></div></div></div>`;
    } else if (tpl.id === 'stylish') {
      miniGraphic = `<div style="height:30%;background:linear-gradient(173deg,#eceff1 76%,#fff 77%);padding:6px;display:flex;align-items:center;justify-content:space-between;"><div style="height:5px;width:55%;background:#111827;border-radius:2px;"></div><div style="width:18px;height:18px;border-radius:99px;background:#cbd5e1;"></div></div><div style="display:grid;grid-template-columns:36% 64%;gap:5px;padding:6px;"><div style="display:grid;gap:4px;"><div style="height:3px;background:#dc2626;"></div><div style="height:24px;background:#f1f5f9;"></div></div><div style="display:grid;gap:4px;"><div style="height:3px;background:#dc2626;"></div><div style="height:30px;background:#e2e8f0;"></div></div></div>`;
    } else if (tpl.id === 'minimal') {
      miniGraphic = `<div style="height:28%;background:${acc.hex};padding:6px;display:flex;align-items:center;gap:5px;"><div style="width:18px;height:18px;border-radius:4px;background:#fde68a;"></div><div style="flex:1;"><div style="height:4px;width:60%;background:#fff;border-radius:2px;"></div><div style="height:3px;width:40%;background:rgba(255,255,255,0.6);margin-top:3px;"></div></div></div><div style="padding:7px;display:grid;gap:5px;"><div style="display:grid;grid-template-columns:30% 70%;gap:5px;"><div style="height:4px;background:#94a3b8;border-radius:2px;"></div><div style="height:12px;background:#e2e8f0;border-radius:2px;"></div></div><div style="display:grid;grid-template-columns:30% 70%;gap:5px;"><div style="height:4px;background:#94a3b8;border-radius:2px;"></div><div style="height:22px;background:#e2e8f0;border-radius:2px;"></div></div></div>`;
    } else if (tpl.id === 'modern') {
      miniGraphic = `<div style="display:grid;grid-template-columns:36% 64%;height:100%;"><div style="background:#f1f5f9;"><div style="height:34%;background:#0f294a;padding:5px;"><div style="height:4px;width:75%;background:#fff;border-radius:2px;"></div><div style="height:3px;width:50%;background:rgba(255,255,255,0.6);margin-top:3px;"></div></div><div style="padding:5px;display:grid;gap:4px;"><div style="height:3px;width:70%;background:#0f294a;"></div><div style="height:10px;background:#cbd5e1;border-radius:2px;"></div></div></div><div style="padding:7px;display:grid;gap:5px;"><div style="display:flex;justify-content:space-between;"><div style="height:14px;width:65%;background:#e2e8f0;border-radius:2px;"></div><div style="width:16px;height:16px;border-radius:99px;background:#bfdbfe;"></div></div><div style="height:28px;background:#e2e8f0;border-radius:2px;"></div><div style="height:18px;background:#f1f5f9;border-radius:2px;"></div></div></div>`;
    } else if (tpl.id === 'classic') {
      miniGraphic = `<div style="padding:8px;display:grid;gap:6px;"><div style="text-align:center;"><div style="height:5px;width:55%;background:#1e293b;margin:0 auto;border-radius:2px;"></div><div style="height:3px;width:35%;background:#64748b;margin:3px auto 0;"></div></div><div style="height:1px;background:#cbd5e1;"></div><div style="height:16px;background:#e2e8f0;border-radius:2px;"></div><div style="height:26px;background:#f1f5f9;border-radius:2px;"></div></div>`;
    } else if (tpl.id === 'polished') {
      miniGraphic = `<div style="display:grid;grid-template-columns:34% 66%;height:100%;"><div style="background:#0f5c6e;padding:6px;display:grid;gap:5px;align-content:start;"><div style="width:18px;height:18px;border-radius:99px;background:#e2e8f0;margin:0 auto;"></div><div style="height:3px;background:rgba(255,255,255,0.7);"></div><div style="height:14px;background:rgba(255,255,255,0.2);border-radius:2px;"></div></div><div style="padding:7px;display:grid;gap:5px;"><div style="height:12px;background:#e2e8f0;border-radius:2px;"></div><div style="height:32px;background:#f1f5f9;border-radius:2px;"></div></div></div>`;
    } else {
      miniGraphic = `<div style="position:relative;padding:8px;display:grid;gap:5px;"><div style="position:absolute;top:0;left:0;width:0;height:0;border-top:12px solid #9f1239;border-right:12px solid transparent;"></div><div style="position:absolute;top:0;right:0;width:0;height:0;border-top:16px solid #9f1239;border-left:10px solid transparent;"></div><div style="height:5px;width:55%;background:#9f1239;border-radius:2px;margin-top:4px;"></div><div style="height:12px;background:#f1f5f9;border-radius:2px;"></div><div style="height:26px;background:#e2e8f0;border-radius:2px;"></div></div>`;
    }
    return `
      <button type="button" onclick="cvStudioSelectTemplate('${tpl.id}')" class="text-left group space-y-1.5">
        <div class="relative rounded-lg overflow-hidden bg-white transition" style="aspect-ratio:3/4;border:2.5px solid ${active ? '#22c55e' : 'rgba(255,255,255,0.16)'};box-shadow:${active ? '0 0 0 2px rgba(34,197,94,0.3)' : 'none'};">
          ${miniGraphic}
          ${tpl.badge ? `<span style="position:absolute;left:4px;bottom:4px;padding:2px 6px;border-radius:4px;background:#2563eb;color:#fff;font-size:9px;font-weight:800;">${esc(tpl.badge)}</span>` : ''}
          ${active ? `<span style="position:absolute;right:5px;top:5px;width:18px;height:18px;border-radius:99px;background:#22c55e;color:#fff;font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center;">✓</span>` : ''}
        </div>
        <div class="text-center text-[11px] font-bold ${active ? 'text-emerald-400' : 'text-slate-200 group-hover:text-white'}">${esc(tpl.name)}</div>
      </button>`;
  }

  function renderProfileEditorSidebarHtml(match) {
    const p = studio.profile;
    const os = studio.openSections || { personal: true, about: true, edu: false, skills: false, exp: true, extra: false };
    const completion = computeProfileCompletion();
    const skillsArr = String(p.skills || '')
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const fieldLbl = 'block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1';
    const inpCls = 'w-full px-3 py-2 rounded-lg bg-slate-900/95 border border-slate-700/90 text-white text-xs placeholder:text-slate-500 focus:border-blue-500 focus:outline-none transition';

    const secWrap = (key, icon, title, doneFlag, countText, contentHtml) => `
      <div class="rounded-xl bg-slate-800/95 border ${os[key] ? 'border-slate-600' : 'border-slate-700/80'} overflow-hidden transition">
        <button type="button" onclick="cvStudioToggleSection('${key}')"
          class="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-700/40 transition">
          <div class="flex items-center gap-2 min-w-0">
            <span class="text-sm leading-none">${icon}</span>
            <span class="text-xs font-extrabold text-white truncate">${title}</span>
            ${countText ? `<span class="px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 text-[10px] font-bold">${countText}</span>` : ''}
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="px-1.5 py-0.5 rounded text-[9px] font-extrabold ${doneFlag ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}">${doneFlag ? '✓ Đủ' : 'Cần điền'}</span>
            <span class="text-slate-400 text-[10px] font-bold">${os[key] ? '▲' : '▼'}</span>
          </div>
        </button>
        ${os[key] ? `<div class="px-3.5 pb-3.5 pt-2 border-t border-slate-700/70 space-y-2.5">${contentHtml}</div>` : ''}
      </div>`;

    const personalDone = Boolean(String(p.fullName || '').trim() && (String(p.phone || '').trim() || String(p.email || '').trim()));
    const aboutDone = Boolean(String(p.about || '').trim());
    const eduDone = Boolean(String(p.school || '').trim());
    const skillsDone = skillsArr.length >= 2;
    const expDone = Array.isArray(p.experiences) && p.experiences.some((e) => String(e.role || '').trim());
    const extraDone = Boolean(String(p.languages || '').trim() || String(p.certificates || '').trim());

    const personalHtml = `
      <div class="flex items-center gap-3 p-2.5 rounded-lg bg-slate-900/80 border border-slate-700/80">
        ${
          p.avatarDataUrl
            ? `<img src="${esc(p.avatarDataUrl)}" alt="Avatar" style="width:48px;height:48px;object-fit:cover;" class="rounded-xl border border-slate-600 shrink-0" />`
            : `<div style="width:48px;height:48px;" class="rounded-xl bg-slate-800 border border-dashed border-slate-600 flex items-center justify-center text-slate-400 text-lg shrink-0">👤</div>`
        }
        <div class="flex-1 min-w-0 space-y-1">
          <div class="text-[11px] font-bold text-slate-200">Ảnh chân dung CV</div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <label class="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer transition">
              ${p.avatarDataUrl ? 'Đổi ảnh' : 'Tải ảnh lên'}
              <input type="file" accept="image/*" class="hidden" onchange="cvStudioUploadAvatar(this)" />
            </label>
            ${p.avatarDataUrl ? `<button type="button" onclick="cvStudioClearAvatar()" class="px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-rose-300 text-[11px] font-bold">Xóa ảnh</button>` : ''}
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label class="${fieldLbl}">Họ và tên *</label>
          <input type="text" value="${esc(p.fullName)}" oninput="cvStudioUpdateField('fullName', this.value)" placeholder="VD: Nguyễn Văn A" class="${inpCls} font-semibold" />
        </div>
        <div>
          <label class="${fieldLbl}">Vị trí ứng tuyển *</label>
          <input type="text" value="${esc(p.headline)}" oninput="cvStudioUpdateField('headline', this.value)" placeholder="VD: FRESHER DEVELOPER" class="${inpCls}" />
        </div>
        <div>
          <label class="${fieldLbl}">Số điện thoại / Zalo</label>
          <input type="text" value="${esc(p.phone)}" oninput="cvStudioUpdateField('phone', this.value)" placeholder="09xx xxx xxx" class="${inpCls}" />
        </div>
        <div>
          <label class="${fieldLbl}">Ngày sinh</label>
          <input type="text" value="${esc(p.dob)}" oninput="cvStudioUpdateField('dob', this.value)" placeholder="DD/MM/YYYY" class="${inpCls}" />
        </div>
        <div>
          <label class="${fieldLbl}">Email liên hệ</label>
          <input type="email" value="${esc(p.email)}" oninput="cvStudioUpdateField('email', this.value)" placeholder="email@gmail.com" class="${inpCls}" />
        </div>
        <div>
          <label class="${fieldLbl}">Địa chỉ hiện tại</label>
          <input type="text" value="${esc(p.address)}" oninput="cvStudioUpdateField('address', this.value)" placeholder="Bình Thạnh, TP.HCM" class="${inpCls}" />
        </div>
      </div>
      <div>
        <label class="${fieldLbl}">Portfolio / GitHub / LinkedIn</label>
        <input type="text" value="${esc(p.website)}" oninput="cvStudioUpdateField('website', this.value)" placeholder="https://github.com/..." class="${inpCls}" />
      </div>`;

    const aboutHtml = `
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <span class="text-[11px] text-slate-400">Tóm tắt ngắn gọn 3–4 câu về mục tiêu &amp; giá trị của bạn</span>
        <button type="button" onclick="cvStudioAiUpgradeAbout()" ${studio.aiLoading ? 'disabled' : ''}
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition">
          <span>${studio.aiLoading ? 'Đang viết...' : '✨ AI viết khớp JD'}</span>
        </button>
      </div>
      <textarea rows="4" oninput="cvStudioUpdateField('about', this.value)" placeholder="Nhập giới thiệu bản thân hoặc bấm 'AI viết khớp JD'..." class="${inpCls} leading-relaxed">${esc(p.about)}</textarea>
      <div class="flex items-center gap-1.5 flex-wrap">
        <span class="text-[10px] text-slate-400 font-bold">Mẫu nhanh:</span>
        <button type="button" onclick="cvStudioApplyAboutPreset('parttime')" class="px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-slate-200 text-[10px] font-semibold">Part-time năng động</button>
        <button type="button" onclick="cvStudioApplyAboutPreset('intern')" class="px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-slate-200 text-[10px] font-semibold">Thực tập sinh</button>
        <button type="button" onclick="cvStudioApplyAboutPreset('fresher')" class="px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-slate-200 text-[10px] font-semibold">Fresher mới ra trường</button>
      </div>`;

    const eduHtml = `
      <div>
        <label class="${fieldLbl}">Trường Đại học / Cao đẳng</label>
        <input type="text" value="${esc(p.school)}" oninput="cvStudioUpdateField('school', this.value)" placeholder="VD: Trường ĐH Công Nghệ TP.HCM (HUTECH)" class="${inpCls}" />
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label class="${fieldLbl}">Thời gian học</label>
          <input type="text" value="${esc(p.eduPeriod)}" oninput="cvStudioUpdateField('eduPeriod', this.value)" placeholder="09/2023 - HIỆN TẠI" class="${inpCls}" />
        </div>
        <div>
          <label class="${fieldLbl}">Chuyên ngành</label>
          <input type="text" value="${esc(p.major)}" oninput="cvStudioUpdateField('major', this.value)" placeholder="VD: Công nghệ thông tin" class="${inpCls}" />
        </div>
      </div>
      <div>
        <label class="${fieldLbl}">GPA / Thành tích nổi bật (tuỳ chọn)</label>
        <input type="text" value="${esc(p.gpa)}" oninput="cvStudioUpdateField('gpa', this.value)" placeholder="VD: GPA 3.4/4.0 · Học bổng khuyến khích" class="${inpCls}" />
      </div>`;

    const skillsHtml = `
      <div class="flex flex-wrap gap-1.5">
        ${
          skillsArr.length
            ? skillsArr
                .map(
                  (sk, idx) => `
              <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-500/20 border border-blue-400/40 text-blue-100 text-[11px] font-semibold">
                <span>${esc(sk)}</span>
                <button type="button" onclick="cvStudioRemoveSkill(${idx})" class="text-blue-300 hover:text-rose-300 font-bold">×</button>
              </span>`
                )
                .join('')
            : '<span class="text-[11px] text-slate-400 italic">Chưa có kỹ năng nào</span>'
        }
      </div>
      <div class="flex gap-1.5">
        <input id="cvStudioNewSkillInput" type="text" placeholder="Nhập kỹ năng rồi nhấn Enter (VD: Excel, Giao tiếp, React...)"
          onkeydown="if(event.key==='Enter'){ event.preventDefault(); cvStudioAddSkillFromInput(); }"
          class="${inpCls} flex-1" />
        <button type="button" onclick="cvStudioAddSkillFromInput()" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0">Thêm</button>
      </div>
      ${
        match.suggested.length > 0
          ? `<div class="p-2.5 rounded-lg bg-amber-500/10 border border-amber-400/30 space-y-1.5">
              <div class="text-[10px] text-amber-300 font-bold">💡 Gợi ý từ khóa khớp vị trí đang chọn (bấm để thêm):</div>
              <div class="flex flex-wrap gap-1.5">
                ${match.suggested
                  .map((kw) => `<button type="button" onclick="cvStudioAppendSkill('${esc(kw)}')" class="px-2 py-0.5 rounded-full bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 text-[10px] font-bold">+ ${esc(kw)}</button>`)
                  .join('')}
              </div>
            </div>`
          : ''
      }`;

    const expHtml = `
      <div class="space-y-2.5">
        ${p.experiences
          .map(
            (ex, i) => `
          <div class="p-3 rounded-xl bg-slate-900/90 border border-slate-700/90 space-y-2">
            <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800">
              <span class="text-[11px] font-extrabold text-blue-300">#${i + 1} · ${esc(ex.role || 'Kinh nghiệm / Dự án mới')}</span>
              <div class="flex items-center gap-1">
                ${i > 0 ? `<button type="button" onclick="cvStudioMoveExp(${i},-1)" title="Đưa lên" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold">↑</button>` : ''}
                ${i < p.experiences.length - 1 ? `<button type="button" onclick="cvStudioMoveExp(${i},1)" title="Đưa xuống" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold">↓</button>` : ''}
                ${p.experiences.length > 1 ? `<button type="button" onclick="cvStudioRemoveExp(${i})" class="px-1.5 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-[10px] font-bold">Xóa</button>` : ''}
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label class="${fieldLbl}">Chức danh / Vai trò</label>
                <input type="text" value="${esc(ex.role)}" oninput="cvStudioUpdateExp(${i},'role',this.value)" placeholder="VD: Web Developer / Phục vụ" class="${inpCls}" />
              </div>
              <div>
                <label class="${fieldLbl}">Công ty / Quán / Dự án</label>
                <input type="text" value="${esc(ex.company)}" oninput="cvStudioUpdateExp(${i},'company',this.value)" placeholder="VD: Dự án cá nhân / Highlands" class="${inpCls}" />
              </div>
            </div>
            <div>
              <label class="${fieldLbl}">Thời gian</label>
              <input type="text" value="${esc(ex.period)}" oninput="cvStudioUpdateExp(${i},'period',this.value)" placeholder="VD: 06/2025 - HIỆN TẠI" class="${inpCls}" />
            </div>
            <div>
              <label class="${fieldLbl}">Mô tả công việc &amp; Kết quả (mỗi dòng 1 gạch đầu dòng)</label>
              <textarea rows="3" oninput="cvStudioUpdateExp(${i},'bullets',this.value)" placeholder="- Xây dựng giao diện người dùng...&#10;- Đạt doanh số / KPI..." class="${inpCls} leading-relaxed">${esc(ex.bullets)}</textarea>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label class="${fieldLbl}">Tên dự án</label>
                <input type="text" value="${esc(ex.projectName)}" oninput="cvStudioUpdateExp(${i},'projectName',this.value)" placeholder="Tuỳ chọn" class="${inpCls}" />
              </div>
              <div>
                <label class="${fieldLbl}">Công nghệ / Công cụ</label>
                <input type="text" value="${esc(ex.techStack)}" oninput="cvStudioUpdateExp(${i},'techStack',this.value)" placeholder="HTML, CSS, POS..." class="${inpCls}" />
              </div>
              <div>
                <label class="${fieldLbl}">Quy mô nhóm</label>
                <input type="text" value="${esc(ex.teamSize)}" oninput="cvStudioUpdateExp(${i},'teamSize',this.value)" placeholder="VD: 3 thành viên" class="${inpCls}" />
              </div>
            </div>
          </div>`
          )
          .join('')}
        <button type="button" onclick="cvStudioAddExp()"
          class="w-full py-2 rounded-xl border border-dashed border-emerald-500/60 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-extrabold transition">
          + Thêm Kinh nghiệm / Dự án mới
        </button>
      </div>`;

    const extraHtml = `
      <div>
        <label class="${fieldLbl}">Ngoại ngữ</label>
        <input type="text" value="${esc(p.languages)}" oninput="cvStudioUpdateField('languages', this.value)" placeholder="VD: Tiếng Anh: Trung cấp (TOEIC 650)" class="${inpCls}" />
      </div>
      <div>
        <label class="${fieldLbl}">Chứng chỉ / Giải thưởng (tuỳ chọn)</label>
        <textarea rows="2" oninput="cvStudioUpdateField('certificates', this.value)" placeholder="VD: MOS Excel, Giải Ba NCKH Sinh viên..." class="${inpCls}">${esc(p.certificates)}</textarea>
      </div>
      <div>
        <label class="${fieldLbl}">Lịch sẵn sàng làm việc (Khớp TKB)</label>
        <input type="text" value="${esc(p.availability)}" oninput="cvStudioUpdateField('availability', this.value)" placeholder="VD: Trống chiều T2–T6 & cả ngày cuối tuần" class="${inpCls}" />
      </div>`;

    return `
      <div class="space-y-2.5 text-xs text-slate-200 pb-4">
        <!-- Quick Helper Bar -->
        <div class="p-3 rounded-xl bg-slate-900/90 border border-slate-700 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold text-slate-300">Tiến độ hồ sơ: <strong class="${completion >= 70 ? 'text-emerald-400' : 'text-amber-300'}">${completion}%</strong></span>
            <div class="flex items-center gap-1.5">
              <button type="button" onclick="cvStudioSyncFromKanoProfile()" title="Lấy tên & email từ tài khoản Kano hiện tại"
                class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[10px] font-bold">⚡ Lấy từ Kano</button>
              <button type="button" onclick="cvStudioToggleAllSections()"
                class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 text-[10px] font-bold">Mở/Đóng tất cả</button>
            </div>
          </div>
          <div class="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div class="h-full rounded-full transition-all ${completion >= 70 ? 'bg-emerald-500' : 'bg-amber-400'}" style="width:${completion}%"></div>
          </div>
        </div>

        ${secWrap('personal', '👤', 'Thông tin cá nhân & Ảnh', personalDone, '', personalHtml)}
        ${secWrap('about', '✨', 'Giới thiệu bản thân', aboutDone, '', aboutHtml)}
        ${secWrap('edu', '🎓', 'Học vấn', eduDone, '', eduHtml)}
        ${secWrap('skills', '🛠️', 'Kỹ năng chuyên môn', skillsDone, `${skillsArr.length}`, skillsHtml)}
        ${secWrap('exp', '💼', 'Kinh nghiệm & Dự án', expDone, `${p.experiences.length}`, expHtml)}
        ${secWrap('extra', '🌐', 'Ngoại ngữ, Chứng chỉ & Lịch TKB', extraDone, '', extraHtml)}
      </div>`;
  }

  function renderKanoCvStudioHtml(feedJobs = []) {
    const completion = computeProfileCompletion();
    const job = studio.targetJob || (feedJobs && feedJobs[0]) || null;
    const match = computeJobMatch(job);
    const choices = (Array.isArray(feedJobs) ? feedJobs : []).slice(0, 30);

    return `
      <div class="cv-studio-shell rounded-2xl overflow-hidden border border-slate-700 shadow-xl">
        <!-- Dark Top Studio Header (like ITviec) -->
        <div class="cv-studio-topbar px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-white">
          <button type="button" onclick="setStudentJobsSubTab('feed')"
            class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-white transition">
            <span>←</span><span>Trở lại bảng tin việc làm</span>
          </button>

          <div class="flex items-center gap-2">
            <span class="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-extrabold tracking-tight">Kano</span>
            <span class="text-xs sm:text-sm font-extrabold">Mẫu CV Chuyên Nghiệp</span>
            ${job ? `<span class="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">Khớp JD ${match.pct}%</span>` : ''}
          </div>

          <div class="flex items-center gap-1.5">
            ${
              choices.length > 0
                ? `<select onchange="cvStudioPickTargetJob(this.value)" aria-label="Chọn vị trí khớp CV"
                    class="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-600 text-slate-100 text-[11px] font-semibold" style="max-width:210px;">
                    ${job && !choices.some((c) => c.id === job.id) ? `<option value="${esc(job.id)}" selected>★ ${esc(job.title)}</option>` : ''}
                    ${choices.map((c) => `<option value="${esc(c.id)}" ${job && job.id === c.id ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}
                  </select>`
                : ''
            }
          </div>
        </div>

        <!-- Main Split Workspace: Dark Left Sidebar + Gray Canvas Right -->
        <div class="cv-studio-workspace" data-mode="${studio.leftMode}">
          <!-- Left Sidebar: Switch between Mẫu CV Gallery & Chỉnh sửa hồ sơ -->
          <div class="cv-studio-sidebar p-3 flex flex-col gap-3">
            <div class="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-900/90 border border-slate-700">
              <button type="button" onclick="cvStudioSetLeftMode('templates')"
                class="py-1.5 rounded-lg text-xs font-extrabold transition ${studio.leftMode === 'templates' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-300 hover:text-white'}">
                🎨 Mẫu CV (9)
              </button>
              <button type="button" onclick="cvStudioSetLeftMode('edit')"
                class="py-1.5 rounded-lg text-xs font-extrabold transition ${studio.leftMode === 'edit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-300 hover:text-white'}">
                ✏️ Sửa hồ sơ
              </button>
            </div>

            <div class="flex-1 overflow-y-auto pr-1" style="max-height:660px;">
              ${
                studio.leftMode === 'templates'
                  ? `<div class="grid grid-cols-2 gap-3 pb-2">${CV_TEMPLATES.map(renderTemplateThumbCard).join('')}</div>`
                  : renderProfileEditorSidebarHtml(match)
              }
            </div>
          </div>

          <!-- Right Preview Canvas (Gray studio backdrop + Crisp A4 Sheet) -->
          <div class="cv-studio-canvas p-4 sm:p-6 overflow-y-auto" style="max-height:730px;">
            <div id="kanoCvStudioPaper" class="cv-studio-paper mx-auto bg-white shadow-2xl overflow-hidden">
              ${renderCvPaperContent(studio.templateId)}
            </div>
          </div>
        </div>

        <!-- Dark Bottom Action Bar (like ITviec: Tuỳ chỉnh CV | % hồ sơ | Tải CV PDF) -->
        <div class="cv-studio-footer px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-white relative">
          <div class="flex items-center gap-2 flex-wrap">
            <button type="button" onclick="cvStudioToggleCustomize()"
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-white transition">
              <i data-lucide="sliders-horizontal" class="w-3.5 h-3.5"></i>
              <span>Tuỳ chỉnh CV</span>
            </button>
            <button type="button" onclick="cvStudioSetLeftMode('${studio.leftMode === 'edit' ? 'templates' : 'edit'}')"
              class="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-200 transition">
              ${studio.leftMode === 'edit' ? '🎨 Đổi mẫu CV' : '✏️ Cập nhật hồ sơ'}
            </button>
            <button type="button" onclick="cvStudioCopyText()"
              class="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-200 transition">
              📋 Copy Text
            </button>
          </div>

          ${
            studio.customizeOpen
              ? `<div class="w-full p-3 rounded-xl bg-slate-800 border border-slate-600 flex flex-wrap items-center gap-4 text-xs">
                  <div class="flex items-center gap-1.5">
                    <span class="text-slate-300 font-bold">Màu chủ đạo:</span>
                    ${ACCENT_PRESETS.map(
                      (a) => `<button type="button" onclick="cvStudioSetAccent('${a.id}')" title="${esc(a.label)}"
                        style="width:22px;height:22px;border-radius:99px;background:${a.hex};border:${studio.accentId === a.id ? '2.5px solid #22c55e' : '2px solid rgba(255,255,255,0.4)'};"></button>`
                    ).join('')}
                  </div>
                  <div class="flex items-center gap-1.5">
                    <span class="text-slate-300 font-bold">Cỡ chữ:</span>
                    ${['sm', 'md', 'lg']
                      .map((sz) => `<button type="button" onclick="cvStudioSetFontScale('${sz}')" class="px-2 py-0.5 rounded ${studio.fontScale === sz ? 'bg-blue-600 text-white' : 'bg-slate-700 text-slate-300'} font-bold">${sz === 'sm' ? 'Nhỏ' : sz === 'md' ? 'Vừa' : 'Lớn'}</button>`)
                      .join('')}
                  </div>
                  <label class="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-200">
                    <input type="checkbox" ${studio.showAvatar ? 'checked' : ''} onchange="cvStudioToggleOpt('showAvatar', this.checked)" />
                    <span>Hiện ảnh</span>
                  </label>
                  <label class="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-200">
                    <input type="checkbox" ${studio.showAvailability ? 'checked' : ''} onchange="cvStudioToggleOpt('showAvailability', this.checked)" />
                    <span>Hiện lịch TKB</span>
                  </label>
                </div>`
              : ''
          }

          <div class="flex items-center gap-3 ml-auto flex-wrap">
            <div class="text-[11px] text-slate-300">
              Hoàn thiện hồ sơ: <strong class="${completion >= 70 ? 'text-emerald-400' : 'text-amber-300'}">${completion}%</strong>
              ${completion < 70 ? ' (nên đạt ≥70% trước khi nộp)' : ' · Sẵn sàng xuất PDF!'}
            </div>
            <button type="button" onclick="cvStudioExportPdf()"
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm transition">
              <i data-lucide="download" class="w-3.5 h-3.5"></i>
              <span>Tải CV (PDF A4)</span>
            </button>
          </div>
        </div>
      </div>`;
  }

  function rerenderParentJobs() {
    if (typeof window.renderStudentJobsView === 'function') window.renderStudentJobsView();
  }

  function refreshPaperOnly() {
    const paper = document.getElementById('kanoCvStudioPaper');
    if (paper) paper.innerHTML = renderCvPaperContent(studio.templateId);
  }

  // Public API & window handlers
  window.renderKanoCvStudioHtml = renderKanoCvStudioHtml;
  window.setKanoCvStudioTargetJob = (jobObj) => {
    studio.targetJob = jobObj || null;
    if (jobObj && !studio.profile.headline) {
      studio.profile.headline = String(jobObj.title || '').toUpperCase().slice(0, 60);
    }
    saveStudio();
  };
  window.cvStudioSetLeftMode = (mode) => { studio.leftMode = mode; saveStudio(); rerenderParentJobs(); };
  window.cvStudioToggleSection = (key) => {
    studio.openSections = studio.openSections || {};
    studio.openSections[key] = !studio.openSections[key];
    rerenderParentJobs();
  };
  window.cvStudioToggleAllSections = () => {
    const keys = ['personal', 'about', 'edu', 'skills', 'exp', 'extra'];
    const anyClosed = keys.some((k) => !studio.openSections?.[k]);
    studio.openSections = {};
    keys.forEach((k) => { studio.openSections[k] = anyClosed; });
    rerenderParentJobs();
  };
  window.cvStudioApplyAboutPreset = (type) => {
    const map = {
      parttime: 'Sinh viên năm 1–2 năng động, trung thực và đúng giờ. Có khả năng giao tiếp tốt, tiếp thu nhanh và linh hoạt xoay ca theo Thời khóa biểu, mong muốn đóng góp tích cực vào chất lượng phục vụ của cửa hàng.',
      intern: 'Sinh viên chuyên ngành giàu tinh thần học hỏi, đã thực hành nhiều dự án môn học và hoạt động nhóm. Mong muốn tìm kiếm vị trí Thực tập sinh để vận dụng kiến thức vào công việc thực tế và phát triển lâu dài.',
      fresher: 'Ứng viên Fresher có nền tảng chuyên môn vững, tư duy giải quyết vấn đề tốt và chủ động trong công việc. Sẵn sàng đảm nhận nhiệm vụ thực tế, phối hợp chặt chẽ cùng đội ngũ để hoàn thành mục tiêu đúng hạn.',
    };
    studio.profile.about = map[type] || '';
    saveStudio();
    rerenderParentJobs();
  };
  window.cvStudioAddSkillFromInput = () => {
    const inp = document.getElementById('cvStudioNewSkillInput');
    const val = String(inp?.value || '').trim();
    if (!val) return;
    window.cvStudioAppendSkill(val);
  };
  window.cvStudioRemoveSkill = (idx) => {
    const arr = String(studio.profile.skills || '').split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
    arr.splice(idx, 1);
    studio.profile.skills = arr.join(', ');
    saveStudio();
    rerenderParentJobs();
  };
  window.cvStudioMoveExp = (idx, delta) => {
    const target = idx + delta;
    if (target < 0 || target >= studio.profile.experiences.length) return;
    const arr = studio.profile.experiences;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    saveStudio();
    rerenderParentJobs();
  };
  window.cvStudioSyncFromKanoProfile = () => {
    let filled = 0;
    try {
      const u = typeof window.getKanoCurrentUser === 'function' ? window.getKanoCurrentUser() : null;
      if (u?.displayName && !studio.profile.fullName) { studio.profile.fullName = u.displayName; filled++; }
      if (u?.email && !studio.profile.email) { studio.profile.email = u.email; filled++; }
    } catch (_) {}
    saveStudio();
    rerenderParentJobs();
    toast(filled > 0 ? `✅ Đã tự động điền ${filled} thông tin từ tài khoản Kano!` : 'Thông tin cá nhân của bạn đã có sẵn hoặc chưa đăng nhập tài khoản.');
  };
  window.cvStudioSelectTemplate = (id) => { studio.templateId = id; saveStudio(); rerenderParentJobs(); };
  window.cvStudioToggleCustomize = () => { studio.customizeOpen = !studio.customizeOpen; rerenderParentJobs(); };
  window.cvStudioSetAccent = (id) => { studio.accentId = id; saveStudio(); rerenderParentJobs(); };
  window.cvStudioSetFontScale = (sz) => { studio.fontScale = sz; saveStudio(); rerenderParentJobs(); };
  window.cvStudioToggleOpt = (key, val) => { studio[key] = Boolean(val); saveStudio(); rerenderParentJobs(); };
  window.cvStudioUpdateField = (field, val) => {
    studio.profile[field] = String(val ?? '');
    saveStudio();
    refreshPaperOnly();
  };
  window.cvStudioAppendSkill = (kw) => {
    const cur = String(studio.profile.skills || '').trim();
    if (!cur.toLowerCase().includes(kw.toLowerCase())) {
      studio.profile.skills = cur ? `${cur}, ${kw}` : kw;
      saveStudio();
      rerenderParentJobs();
      toast(`Đã thêm kỹ năng "${kw}" vào CV!`);
    }
  };
  window.cvStudioAddExp = () => {
    studio.profile.experiences.push({
      id: `exp_${Date.now()}`,
      period: '',
      role: '',
      company: '',
      bullets: '',
      projectName: '',
      techStack: '',
      teamSize: '',
    });
    saveStudio();
    rerenderParentJobs();
  };
  window.cvStudioRemoveExp = (idx) => {
    if (studio.profile.experiences.length <= 1) return;
    studio.profile.experiences.splice(idx, 1);
    saveStudio();
    rerenderParentJobs();
  };
  window.cvStudioUpdateExp = (idx, field, val) => {
    if (studio.profile.experiences[idx]) {
      studio.profile.experiences[idx][field] = String(val ?? '');
      saveStudio();
      refreshPaperOnly();
    }
  };
  window.cvStudioUploadAvatar = (input) => {
    const file = input?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const max = 240;
        const scale = Math.min(max / img.width, max / img.height, 1);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        studio.profile.avatarDataUrl = canvas.toDataURL('image/jpeg', 0.82);
        saveStudio();
        rerenderParentJobs();
        toast('Đã cập nhật ảnh đại diện CV!', 'success');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };
  window.cvStudioClearAvatar = () => {
    studio.profile.avatarDataUrl = '';
    saveStudio();
    rerenderParentJobs();
  };
  window.cvStudioAiUpgradeAbout = async () => {
    const p = studio.profile;
    const job = studio.targetJob;
    studio.aiLoading = true;
    rerenderParentJobs();
    try {
      const prompt = `Viết phần "Giới thiệu bản thân" (3-4 câu ngắn gọn, sắc nét, bằng tiếng Việt) cho CV sinh viên${job ? ` ứng tuyển vị trí "${job.title}" tại "${job.employer || 'nhà tuyển dụng'}"` : ''}.\nHọc vấn: ${p.school} (${p.major}). Kỹ năng: ${p.skills}. Kinh nghiệm: ${p.experiences.map((e) => e.role + ' - ' + e.bullets).join('; ').slice(0, 350)}.`;
      const resp = await fetch(WORKER_AI_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'jobs', prompt, context: { source: 'kano-cv-studio' } }),
      });
      const json = await resp.json().catch(() => null);
      const reply = String(json?.reply || json?.answer || json?.text || '').trim();
      if (resp.ok && reply) {
        studio.profile.about = reply;
        saveStudio();
        toast('✨ AI đã viết xong phần Giới thiệu khớp vị trí!', 'success');
      } else {
        throw new Error('AI tạm bận');
      }
    } catch (_) {
      toast('AI đang bận — bạn có thể chỉnh trực tiếp ô Giới thiệu.');
    }
    studio.aiLoading = false;
    rerenderParentJobs();
  };
  window.cvStudioExportPdf = () => {
    const paper = document.getElementById('kanoCvStudioPaper');
    if (!paper) return;
    const win = window.open('', '_blank', 'width=900,height=1050');
    if (!win) {
      toast('Trình duyệt đang chặn popup in PDF — hãy cho phép popup để tải CV PDF.');
      return;
    }
    win.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>CV - ${esc(studio.profile.fullName || 'Sinh viên')}</title>
      <style>
        *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
        body{margin:0;padding:0;background:#fff;}
        @page{size:A4;margin:0;}
      </style></head><body>${paper.innerHTML}
      <script>window.onload=function(){setTimeout(function(){window.print();},260);};</script></body></html>`);
    win.document.close();
  };
  window.cvStudioCopyText = async () => {
    const p = studio.profile;
    const txt = [
      `${(p.fullName || 'SINH VIÊN').toUpperCase()} — ${p.headline || ''}`,
      `Liên hệ: ${[p.phone, p.email, p.address, p.website].filter(Boolean).join(' | ')}`,
      '',
      'GIỚI THIỆU:',
      getResolvedAbout(),
      '',
      `HỌC VẤN: ${p.school} (${p.eduPeriod}${p.major ? ' | ' + p.major : ''})`,
      `KỸ NĂNG: ${p.skills}`,
      '',
      'KINH NGHIỆM & DỰ ÁN:',
      ...p.experiences.map((e) => `- ${e.period ? `[${e.period}] ` : ''}${e.role} | ${e.company}\n  ${e.bullets}`),
      p.languages ? `\nNGOẠI NGỮ: ${p.languages}` : '',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(txt);
      toast('✅ Đã copy nội dung CV dạng text!', 'success');
    } catch (_) {
      toast('Không thể tự sao chép.');
    }
  };

  loadStudio();
})();
