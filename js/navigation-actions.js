// Keep the original controls in place so restoring a shortcut also restores its live state.
function initNavigationActions() {
  const storageKey = 'kano_sv_hidden_navigation_actions_v1';
  const vault = document.getElementById('navActionVault');
  const vaultSummary = document.getElementById('navActionVaultSummary');
  const vaultList = document.getElementById('navActionVaultList');
  const vaultCount = document.getElementById('navActionVaultCount');
  const editButton = document.getElementById('navActionEditBtn');
  const bottomActions = document.getElementById('mobileNavActions');
  const bottomNav = bottomActions.closest('nav');
  const academicActions = document.querySelector('.mobile-academic-actions');
  const academicEmpty = document.getElementById('mobileAcademicEmpty');
  const timetableItems = document.getElementById('timetableSubmenuItems');
  const timetableToggle = document.getElementById('timetableSubmenuToggleBtn');
  const groups = document.querySelectorAll('[data-nav-action-group]');
  const appGroups = document.querySelectorAll('.sidebar-app-group');
  const definitions = {
    'Sidebar': {
      'nav-dashboard': 'Thời gian', 'nav-study': 'Tự học', 'nav-health': 'Sức khỏe',
      'nav-finance': 'Tài chính', 'nav-mindset': 'Tư duy & Thói quen',
      'nav-timetable': 'Thời khóa biểu',
      'nav-exams': 'Lịch thi', 'nav-grades': 'Bảng điểm', 'nav-dailylog': 'Nhật ký sinh hoạt',
      'nav-progress': 'Tiến bộ của bạn', 'nav-guide': 'Cẩm nang Kano', 'nav-jobs': 'Việc làm sinh viên', sidebarProfileBtn: 'Cấp độ & Level',
      sidebarUserProfileBtn: 'Hồ sơ cá nhân', sidebarThemeBtn: 'Đổi giao diện',
      headerAutoSkyBtn: 'Quỹ đạo Trời / Trăng', sidebarHexHudToggleBtn: 'Sơ đồ lục giác nổi',
      sidebarAiFabToggleBtn: 'Nút nổi Kano AI', sidebarSeasonBtn: 'Hiệu ứng 4 Mùa',
      sidebarProBtn: 'Nâng cấp Kano Pro',
      sidebarInstallBtn: 'Tải Web / App', 'nav-feedback': 'Phản hồi', sidebarSupportBtn: 'Ủng hộ nhà phát triển', sidebarHoursText: 'Quỹ giờ tuần',
    },
    'Header': {
      timeOfDayBadge: 'Khung giờ trong ngày', headerThemeBtn: 'Đổi giao diện',
      headerColorModeBtn: 'Chế độ sáng / tối', headerInstallBtn: 'Tải App',
      headerBudgetBtn: 'Quỹ giờ tuần', headerCmdKBtn: 'Tìm nhanh',
      headerHexHudToggle: 'Sơ đồ lục giác nổi', headerReminderBtn: 'Nhắc việc thông minh',
      headerProfileBtn: 'Hồ sơ cá nhân',
    },
    'Thanh dưới': {
      'mnav-dashboard': 'Thời gian', 'mnav-study': 'Tự học', 'mnav-health': 'Sức khỏe',
      'mnav-finance': 'Tài chính',
    },
  };
  const actions = new Map();
  let hidden = new Set();
  let timetableWasOpen = false;
  const appGroupsWasOpen = new Map();

  function createIcon(name, size) {
    const icon = document.createElement('i');
    icon.dataset.lucide = name;
    icon.className = size;
    icon.setAttribute('aria-hidden', 'true');
    return icon;
  }

  function createActionButton(className, label, icon, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.append(createIcon(icon, 'w-3.5 h-3.5'));
    button.addEventListener('click', handler);
    return button;
  }

  for (const [surface, entries] of Object.entries(definitions)) {
    for (const [id, label] of Object.entries(entries)) {
      const button = document.getElementById(id);
      if (!button) continue;
      const content = button.closest('[data-nav-action-content]') || button;
      const slot = document.createElement('div');
      slot.className = 'nav-action-slot';
      content.before(slot);
      const remove = createActionButton('nav-action-remove ds-danger', `Ẩn ${label} · ${surface}`, 'x', () => {
        hidden.add(id);
        saveAndRender();
        const remaining = [...actions.values()].filter((action) => action.surface === surface && action.remove.getClientRects().length);
        const next = remaining.find((action) => slot.compareDocumentPosition(action.slot) & Node.DOCUMENT_POSITION_FOLLOWING);
        (next?.remove || remaining.at(-1)?.remove || (vaultSummary.getClientRects().length && vault.getBoundingClientRect().right > 0
          ? vaultSummary : document.getElementById('sidebarToggleBtn')))?.focus({ preventScroll: true });
      });
      slot.append(content, remove);
      actions.set(id, { slot, label, surface, remove });
    }
  }

  function render() {
    for (const [id, { slot }] of actions) slot.hidden = hidden.has(id);
    for (const group of groups) group.hidden = !group.querySelector('.nav-action-slot:not([hidden])');
    for (const appGroup of appGroups) {
      const countEl = appGroup.querySelector('.sidebar-app-group-count');
      if (countEl) countEl.textContent = String(appGroup.querySelectorAll('.nav-action-slot:not([hidden])').length);
    }
    const timetableJustRestored = timetableToggle.hidden && !timetableItems.hidden;
    timetableToggle.hidden = timetableItems.hidden;
    if (timetableItems.hidden) toggleTimetableSubmenu(false);
    else if (timetableJustRestored && editButton.getAttribute('aria-pressed') === 'true') toggleTimetableSubmenu(true);
    bottomNav.hidden = !bottomActions.querySelector('.nav-action-slot:not([hidden])');
    document.documentElement.classList.toggle('mobile-nav-empty', bottomNav.hidden);
    const academic = actions.get('mnav-academic');
    if (academic?.slot.hidden) toggleMobileAcademicSheet(false);
    academicEmpty.hidden = Boolean(academicActions.querySelector('.nav-action-slot:not([hidden])'));

    vaultCount.hidden = hidden.size === 0;
    vaultCount.textContent = hidden.size;
    vaultList.replaceChildren();
    if (!hidden.size) {
      const empty = document.createElement('p');
      empty.className = 'nav-action-empty px-2 py-1 text-xs';
      empty.textContent = 'Chưa có nút nào được ẩn.';
      vaultList.append(empty);
    }
    for (const [index, id] of [...hidden].reverse().entries()) {
      const { label, surface } = actions.get(id);
      const restore = createActionButton('nav-action-restore theme-studio-option', `Khôi phục ${label} · ${surface}`, 'plus', () => {
        hidden.delete(id);
        saveAndRender();
        (vaultList.children[Math.min(index, vaultList.children.length - 1)]?.closest('button') || editButton).focus({ preventScroll: true });
      });
      const text = document.createElement('span');
      text.textContent = label;
      const location = document.createElement('small');
      location.textContent = surface;
      restore.prepend(text, location);
      vaultList.append(restore);
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  function saveAndRender() {
    try { localStorage.setItem(storageKey, JSON.stringify([...hidden])); } catch (err) {}
    render();
  }

  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved)) hidden = new Set(saved.filter((id) => actions.has(id)));
  } catch (err) {}

  editButton.addEventListener('click', () => {
    const editing = document.documentElement.classList.toggle('editing-nav-actions');
    editButton.setAttribute('aria-pressed', String(editing));
    editButton.querySelector('span').textContent = editing ? 'Xong' : 'Chỉnh nút';
    if (editing) {
      timetableWasOpen = timetableToggle.getAttribute('aria-expanded') === 'true';
      toggleTimetableSubmenu(true);
      for (const appGroup of appGroups) {
        appGroupsWasOpen.set(appGroup, appGroup.open);
        appGroup.open = true;
      }
    } else {
      toggleTimetableSubmenu(timetableWasOpen);
      for (const appGroup of appGroups) {
        appGroup.open = Boolean(appGroupsWasOpen.get(appGroup));
      }
      vault.open = false;
      vaultSummary.focus({ preventScroll: true });
    }
  });
  render();
}
