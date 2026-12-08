// ============================================================================
// KANO SINH VIÊN — USER FEEDBACK & 5-STAR RATING MODULE
// Modern App Store / Google Play / Notion style feedback & star rating system
// ============================================================================

const FEEDBACK_STORAGE_KEY = 'kano_sv_user_feedback_v1';
const FEEDBACK_VOTES_KEY = 'kano_sv_feedback_votes_v1';

const FEEDBACK_RATING_META = {
  1: { emoji: '😞', label: 'Rất chưa hài lòng', sub: 'Hãy cho biết điều khiến bạn khó chịu để mình sửa sớm nhé!' },
  2: { emoji: '😕', label: 'Chưa ổn lắm', sub: 'Còn điểm nào bất tiện? Mình rất muốn lắng nghe.' },
  3: { emoji: '😐', label: 'Tạm ổn', sub: 'App dùng được nhưng vẫn có thể tốt hơn nữa.' },
  4: { emoji: '😊', label: 'Rất tốt', sub: 'Cảm ơn bạn! Còn thiếu chút gì để đạt 5 sao không?' },
  5: { emoji: '🤩', label: 'Tuyệt vời!', sub: 'Cảm ơn bạn đã yêu thích Kano Sinh Viên!' },
};

const FEEDBACK_CATEGORIES = [
  { id: 'feature', icon: '✨', label: 'Góp ý tính năng' },
  { id: 'bug', icon: '🐞', label: 'Báo lỗi' },
  { id: 'ui', icon: '🎨', label: 'Giao diện & UX' },
  { id: 'praise', icon: '💖', label: 'Cảm nhận / Khen ngợi' },
];

const FEEDBACK_QUICK_TAGS = [
  'Dễ sử dụng',
  'Giao diện đẹp',
  'Kanban hữu ích',
  'Nhật ký 24h hay',
  'Tốc độ mượt',
  'Cần thêm tính năng',
  'Lỗi hiển thị mobile',
  'Đồng bộ dữ liệu',
];

let feedbackEntries = [];
let feedbackVotes = {}; // { [fbId]: 'up' | 'down' }
let feedbackOpenComments = new Set();
let feedbackSortFilter = 'newest'; // 'newest' | 'helpful' | '5star' | 'low'
let feedbackCloudRef = null;
let feedbackCloudListener = null;
let feedbackCloudPath = 'app_feedback';
let feedbackCloudConnected = false;
let feedbackCloudInitialized = false;
let feedbackCloudError = '';
let feedbackKnownIds = new Set();
let feedbackDraft = {
  rating: 0,
  hoverRating: 0,
  category: 'feature',
  tags: [],
  message: '',
  author: '',
};

const FEEDBACK_CLOUD_PATHS = ['app_feedback', 'announcements/feedback'];
const FEEDBACK_PUBLIC_RTDB_BASE = 'https://kano-sinh-vien-sync-default-rtdb.asia-southeast1.firebasedatabase.app';
let feedbackRestFetched = false;
let feedbackAutoPushDone = false;

async function fetchPublicFeedbackRestFallback() {
  if (feedbackRestFetched || feedbackCloudConnected) return;
  feedbackRestFetched = true;
  for (const p of FEEDBACK_CLOUD_PATHS) {
    try {
      const resp = await fetch(`${FEEDBACK_PUBLIC_RTDB_BASE}/${p}.json`, { cache: 'no-store' });
      if (!resp.ok) continue;
      const val = await resp.json();
      if (val && typeof val === 'object') {
        const remoteList = [];
        Object.entries(val).forEach(([key, item]) => {
          const norm = normalizeFeedbackEntry({ ...(item || {}), syncedToCloud: true }, key);
          if (norm) remoteList.push(norm);
        });
        if (remoteList.length > 0) {
          const remoteIds = new Set(remoteList.map((x) => x.id));
          const localUnsynced = feedbackEntries.filter((x) => x && !x.syncedToCloud && !remoteIds.has(x.id));
          feedbackEntries = [...remoteList, ...localUnsynced].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          feedbackKnownIds = new Set(feedbackEntries.map((x) => x.id));
          saveFeedbackEntries();
          if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'feedback') {
            renderFeedbackView();
          }
          return;
        }
      }
    } catch (_) {}
  }
}

function normalizeFeedbackEntry(raw, fallbackId = '') {
  if (!raw || typeof raw !== 'object') return null;
  const rating = Math.max(1, Math.min(5, Number(raw.rating) || 0));
  if (rating < 1 || rating > 5) return null;
  const id = String(raw.id || fallbackId || '').trim();
  if (!id) return null;
  const rawComments = Array.isArray(raw.comments)
    ? raw.comments
    : raw.comments && typeof raw.comments === 'object'
      ? Object.entries(raw.comments).map(([ck, cv]) => ({ ...(cv || {}), id: (cv && cv.id) || ck }))
      : [];
  const comments = rawComments
    .filter((c) => c && typeof c === 'object' && String(c.text || '').trim())
    .map((c, idx) => ({
      id: String(c.id || `cmt_${idx}`),
      author: String(c.author || 'Sinh viên ẩn danh').trim().slice(0, 60) || 'Sinh viên ẩn danh',
      text: String(c.text || '').trim().slice(0, 400),
      isAdmin: Boolean(c.isAdmin),
      createdAt: Number(c.createdAt) || 0,
    }))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  return {
    id,
    rating,
    category: FEEDBACK_CATEGORIES.some((c) => c.id === raw.category) ? raw.category : 'feature',
    tags: Array.isArray(raw.tags) ? raw.tags.map((t) => String(t).slice(0, 40)).slice(0, 10) : [],
    message: String(raw.message || '').trim().slice(0, 600),
    author: String(raw.author || 'Sinh viên ẩn danh').trim().slice(0, 60) || 'Sinh viên ẩn danh',
    createdAt: Number(raw.createdAt) || 0,
    likes: Math.max(0, Number(raw.likes) || 0),
    dislikes: Math.max(0, Number(raw.dislikes) || 0),
    comments,
    syncedToCloud: Boolean(raw.syncedToCloud),
  };
}

function detachGlobalFeedbackSync() {
  if (feedbackCloudRef && feedbackCloudListener) {
    try { feedbackCloudRef.off('value', feedbackCloudListener); } catch (_) {}
  }
  feedbackCloudRef = null;
  feedbackCloudListener = null;
}

function initGlobalFeedbackSync(dbInstance, pathIdx = 0) {
  const db =
    dbInstance ||
    (typeof window.getKanoFirebaseDb === 'function' ? window.getKanoFirebaseDb() : null) ||
    (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length && typeof firebase.database === 'function'
      ? firebase.database()
      : null);
  if (!db) {
    if (typeof window.ensureKanoFirebaseReady === 'function') {
      window.ensureKanoFirebaseReady()
        .then((res) => {
          if (res && res.db) initGlobalFeedbackSync(res.db, pathIdx);
        })
        .catch(() => {});
    }
    return;
  }

  const path = FEEDBACK_CLOUD_PATHS[pathIdx] || FEEDBACK_CLOUD_PATHS[0];
  if (feedbackCloudRef && feedbackCloudPath === path) return;

  detachGlobalFeedbackSync();
  feedbackCloudPath = path;
  const ref = db.ref(path);
  let isFirstSnapshot = true;

  const listener = (snap) => {
    if (feedbackCloudRef !== ref) return;
    feedbackCloudConnected = true;
    feedbackCloudError = '';
    const val = snap && typeof snap.val === 'function' ? snap.val() : null;
    const remoteList = [];
    if (val && typeof val === 'object') {
      Object.entries(val).forEach(([key, item]) => {
        const norm = normalizeFeedbackEntry({ ...(item || {}), syncedToCloud: true }, key);
        if (norm) remoteList.push(norm);
      });
    }

    const remoteIds = new Set(remoteList.map((x) => x.id));
    // Keep only local unsynced drafts that haven't been pushed yet; deleted remote items disappear for everyone
    const localUnsynced = feedbackEntries.filter((x) => x && !x.syncedToCloud && !remoteIds.has(x.id));
    const merged = [...remoteList, ...localUnsynced].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    // Detect newly arrived feedback from another user for realtime notification
    if (!isFirstSnapshot) {
      const newlyArrived = remoteList.find((x) => !feedbackKnownIds.has(x.id));
      if (newlyArrived && typeof currentActiveTab !== 'undefined' && currentActiveTab === 'feedback') {
        if (typeof showToast === 'function') {
          showToast(`⭐ ${newlyArrived.author} vừa đánh giá ${newlyArrived.rating} sao!`);
        }
      }
    }

    feedbackKnownIds = new Set(merged.map((x) => x.id));
    feedbackEntries = merged;
    feedbackCloudInitialized = true;
    isFirstSnapshot = false;
    saveFeedbackEntries();

    // Auto-push any locally saved unsynced feedback so other users & guests can see them too
    if (!feedbackAutoPushDone && localUnsynced.length > 0) {
      feedbackAutoPushDone = true;
      localUnsynced.forEach((draftItem) => {
        trySyncFeedbackToCloud(draftItem).then((ok) => {
          if (ok) {
            draftItem.syncedToCloud = true;
            saveFeedbackEntries();
          }
        });
      });
    }

    if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'feedback') {
      renderFeedbackView();
    }
  };

  feedbackCloudRef = ref;
  feedbackCloudListener = listener;
  ref.on('value', listener, (err) => {
    if (feedbackCloudRef !== ref) return;
    const denied = String(err?.code || '').toUpperCase() === 'PERMISSION_DENIED';
    if (denied && pathIdx + 1 < FEEDBACK_CLOUD_PATHS.length) {
      initGlobalFeedbackSync(db, pathIdx + 1);
      return;
    }
    feedbackCloudConnected = false;
    feedbackCloudError = denied ? 'PERMISSION_DENIED' : 'OFFLINE';
    if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'feedback') {
      renderFeedbackView();
    }
  });
}

window.initGlobalFeedbackSync = initGlobalFeedbackSync;

function copyFeedbackFirebaseRules(btnEl) {
  const snippet = `"app_feedback": {\n  ".read": true,\n  "$fbId": {\n    ".write": "(!data.exists() && newData.exists()) || (auth != null && root.child('admins').child(auth.uid).val() === true)",\n    "likes": { ".write": true },\n    "dislikes": { ".write": true },\n    "comments": {\n      "$cmtId": {\n        ".write": "(!data.exists() && newData.exists()) || (auth != null && root.child('admins').child(auth.uid).val() === true)"\n      }\n    }\n  }\n}`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(snippet).then(() => {
      if (btnEl) {
        const orig = btnEl.textContent;
        btnEl.textContent = '✓ Đã sao chép Rules';
        setTimeout(() => { btnEl.textContent = orig; }, 2000);
      }
      if (typeof showToast === 'function') showToast('Đã sao chép quy tắc app_feedback cho Firebase Rules!');
    }).catch(() => {});
  }
}

function loadFeedbackEntries() {
  try {
    const raw = localStorage.getItem(FEEDBACK_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    feedbackEntries = Array.isArray(parsed)
      ? parsed.map((x) => normalizeFeedbackEntry(x, x?.id)).filter(Boolean)
      : [];
  } catch (e) {
    feedbackEntries = [];
  }
  try {
    const rawV = localStorage.getItem(FEEDBACK_VOTES_KEY);
    const parsedV = rawV ? JSON.parse(rawV) : {};
    feedbackVotes = parsedV && typeof parsedV === 'object' ? parsedV : {};
  } catch (e) {
    feedbackVotes = {};
  }
}

function saveFeedbackVotes() {
  try {
    localStorage.setItem(FEEDBACK_VOTES_KEY, JSON.stringify(feedbackVotes));
  } catch (e) {}
}

function getFeedbackDbSafe() {
  return (
    (typeof window.getKanoFirebaseDb === 'function' ? window.getKanoFirebaseDb() : null) ||
    (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length && typeof firebase.database === 'function'
      ? firebase.database()
      : null)
  );
}

function setFeedbackSortFilter(mode) {
  feedbackSortFilter = mode || 'newest';
  renderFeedbackView();
}

function voteFeedbackEntry(id, voteType) {
  const item = feedbackEntries.find((x) => x.id === id);
  if (!item) return;
  const prev = feedbackVotes[id] || '';
  item.likes = Math.max(0, Number(item.likes) || 0);
  item.dislikes = Math.max(0, Number(item.dislikes) || 0);

  if (prev === voteType) {
    // Toggle off
    delete feedbackVotes[id];
    if (voteType === 'up') item.likes = Math.max(0, item.likes - 1);
    else item.dislikes = Math.max(0, item.dislikes - 1);
  } else {
    if (prev === 'up') item.likes = Math.max(0, item.likes - 1);
    if (prev === 'down') item.dislikes = Math.max(0, item.dislikes - 1);
    feedbackVotes[id] = voteType;
    if (voteType === 'up') item.likes += 1;
    else item.dislikes += 1;
  }

  saveFeedbackVotes();
  saveFeedbackEntries();
  try {
    const db = getFeedbackDbSafe();
    if (db) {
      db.ref(`${feedbackCloudPath}/${id}`).update({ likes: item.likes, dislikes: item.dislikes }).catch(() => {});
    }
  } catch (_) {}
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
  renderFeedbackView();
}

function toggleFeedbackComments(id) {
  if (feedbackOpenComments.has(id)) feedbackOpenComments.delete(id);
  else feedbackOpenComments.add(id);
  renderFeedbackView();
  if (feedbackOpenComments.has(id)) {
    setTimeout(() => {
      document.getElementById(`feedbackCommentInput_${id}`)?.focus();
    }, 30);
  }
}

function submitFeedbackComment(event, id) {
  event.preventDefault();
  const item = feedbackEntries.find((x) => x.id === id);
  if (!item) return;
  const inputEl = document.getElementById(`feedbackCommentInput_${id}`);
  const text = String(inputEl?.value || '').trim().slice(0, 400);
  if (!text) return;

  const isAdmin = canDeleteFeedback();
  const authorName =
    (isAdmin ? 'Quản trị viên Kano' : '') ||
    (feedbackDraft.author && feedbackDraft.author.trim()) ||
    (typeof userProfile !== 'undefined' && userProfile?.name) ||
    'Sinh viên ẩn danh';

  const comment = {
    id: `cmt_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    author: authorName.slice(0, 60),
    text,
    isAdmin,
    createdAt: Date.now(),
  };

  if (!Array.isArray(item.comments)) item.comments = [];
  item.comments.push(comment);
  feedbackOpenComments.add(id);
  saveFeedbackEntries();
  try {
    const db = getFeedbackDbSafe();
    if (db) {
      db.ref(`${feedbackCloudPath}/${id}/comments/${comment.id}`).set(comment).catch(() => {});
    }
  } catch (_) {}
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  if (typeof showToast === 'function') showToast('Đã gửi bình luận!');
  renderFeedbackView();
}

function deleteFeedbackComment(fbId, cmtId) {
  if (!canDeleteFeedback()) return;
  const item = feedbackEntries.find((x) => x.id === fbId);
  if (!item || !Array.isArray(item.comments)) return;
  item.comments = item.comments.filter((c) => c.id !== cmtId);
  saveFeedbackEntries();
  try {
    const db = getFeedbackDbSafe();
    if (db) {
      db.ref(`${feedbackCloudPath}/${fbId}/comments/${cmtId}`).remove().catch(() => {});
    }
  } catch (_) {}
  renderFeedbackView();
  if (typeof showToast === 'function') showToast('Đã xóa bình luận.');
}

function saveFeedbackEntries() {
  try {
    localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(feedbackEntries));
  } catch (e) {}
}

function formatFeedbackDate(ts) {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${hh}:${mm} · ${dd}/${mo}/${yyyy}`;
  } catch (e) {
    return '';
  }
}

function renderFeedbackStarIcons(rating, sizeCls = 'w-4 h-4') {
  let html = '';
  for (let i = 1; i <= 5; i++) {
    const filled = i <= rating;
    html += `<svg viewBox="0 0 24 24" class="${sizeCls} ${filled ? 'text-amber-400 fill-amber-400' : 'text-slate-300 fill-none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
  }
  return html;
}

function syncFeedbackStarVisuals() {
  const active = feedbackDraft.hoverRating || feedbackDraft.rating;
  document.querySelectorAll('#feedbackStarGroup .feedback-star-btn').forEach((btn) => {
    const val = Number(btn.dataset.star) || 0;
    const isOn = val <= active;
    btn.classList.toggle('is-active', isOn);
    btn.setAttribute('aria-checked', val === feedbackDraft.rating ? 'true' : 'false');
  });

  const sentimentEl = document.getElementById('feedbackRatingSentiment');
  if (sentimentEl) {
    const meta = FEEDBACK_RATING_META[active];
    if (meta) {
      sentimentEl.innerHTML = `<span class="text-base leading-none">${meta.emoji}</span> <strong>${escapeHtml(meta.label)}</strong> <span class="text-slate-500 font-normal hidden sm:inline">— ${escapeHtml(meta.sub)}</span>`;
    } else {
      sentimentEl.innerHTML = '<span class="text-slate-400 font-medium">Chạm vào ngôi sao để đánh giá mức độ hài lòng (1 – 5 sao)</span>';
    }
  }

  const submitBtn = document.getElementById('feedbackSubmitBtn');
  if (submitBtn) {
    submitBtn.disabled = feedbackDraft.rating < 1;
  }
}

function setFeedbackRating(val) {
  const n = Math.max(1, Math.min(5, Number(val) || 0));
  feedbackDraft.rating = n;
  feedbackDraft.hoverRating = 0;
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  syncFeedbackStarVisuals();
}

function hoverFeedbackRating(val) {
  feedbackDraft.hoverRating = Math.max(0, Math.min(5, Number(val) || 0));
  syncFeedbackStarVisuals();
}

function setFeedbackCategory(catId) {
  if (!FEEDBACK_CATEGORIES.some((c) => c.id === catId)) return;
  feedbackDraft.category = catId;
  document.querySelectorAll('#feedbackCategoryGroup .feedback-chip').forEach((btn) => {
    const active = btn.dataset.cat === catId;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function toggleFeedbackTag(tag) {
  const idx = feedbackDraft.tags.indexOf(tag);
  if (idx >= 0) feedbackDraft.tags.splice(idx, 1);
  else feedbackDraft.tags.push(tag);
  document.querySelectorAll('#feedbackQuickTags .feedback-tag-chip').forEach((btn) => {
    const active = feedbackDraft.tags.includes(btn.dataset.tag);
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function onFeedbackMessageInput(el) {
  feedbackDraft.message = String(el?.value || '').slice(0, 600);
  const counter = document.getElementById('feedbackCharCount');
  if (counter) counter.textContent = `${feedbackDraft.message.length}/600`;
}

async function trySyncFeedbackToCloud(entry) {
  try {
    let db =
      (typeof window.getKanoFirebaseDb === 'function' ? window.getKanoFirebaseDb() : null) ||
      (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length && typeof firebase.database === 'function'
        ? firebase.database()
        : null);
    if (!db && typeof window.ensureKanoFirebaseReady === 'function') {
      const res = await window.ensureKanoFirebaseReady().catch(() => null);
      if (res && res.db) db = res.db;
    }
    if (!db) return false;
    const uid =
      typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser
        ? firebase.auth().currentUser.uid
        : 'guest';
    const payload = {
      id: entry.id,
      rating: entry.rating,
      category: entry.category,
      tags: entry.tags,
      message: entry.message,
      author: entry.author,
      createdAt: entry.createdAt,
      likes: Number(entry.likes) || 0,
      dislikes: Number(entry.dislikes) || 0,
      comments: Array.isArray(entry.comments) ? entry.comments : [],
      uid,
    };

    const tryPaths = [feedbackCloudPath, ...FEEDBACK_CLOUD_PATHS.filter((p) => p !== feedbackCloudPath)];
    for (const p of tryPaths) {
      try {
        await db.ref(`${p}/${entry.id}`).set(payload);
        feedbackCloudPath = p;
        feedbackCloudConnected = true;
        feedbackCloudError = '';
        if (!feedbackCloudRef) initGlobalFeedbackSync(db, FEEDBACK_CLOUD_PATHS.indexOf(p));
        return true;
      } catch (err) {
        if (String(err?.code || '').toUpperCase() === 'PERMISSION_DENIED') {
          feedbackCloudError = 'PERMISSION_DENIED';
          continue;
        }
        throw err;
      }
    }
    return false;
  } catch (e) {
    return false;
  }
}

async function submitUserFeedback(event) {
  event.preventDefault();
  if (feedbackDraft.rating < 1 || feedbackDraft.rating > 5) {
    if (typeof showToast === 'function') showToast('Hãy chọn số sao (1 – 5 sao) trước khi gửi nhé!');
    return;
  }

  const msgEl = document.getElementById('feedbackMessageInput');
  const authorEl = document.getElementById('feedbackAuthorInput');
  const submitBtn = document.getElementById('feedbackSubmitBtn');

  const message = String(msgEl?.value || '').trim().slice(0, 600);
  const author = String(authorEl?.value || '').trim().slice(0, 60) || 'Sinh viên ẩn danh';

  const entry = {
    id: `fb_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    rating: feedbackDraft.rating,
    category: feedbackDraft.category || 'feature',
    tags: [...feedbackDraft.tags],
    message,
    author,
    createdAt: Date.now(),
    likes: 0,
    dislikes: 0,
    comments: [],
    syncedToCloud: false,
  };

  if (submitBtn) submitBtn.disabled = true;

  feedbackKnownIds.add(entry.id);
  feedbackEntries.unshift(entry);
  saveFeedbackEntries();

  const synced = await trySyncFeedbackToCloud(entry);
  if (synced) {
    entry.syncedToCloud = true;
    saveFeedbackEntries();
  }

  // Reset draft cleanly
  feedbackDraft = {
    rating: 0,
    hoverRating: 0,
    category: 'feature',
    tags: [],
    message: '',
    author: author === 'Sinh viên ẩn danh' ? '' : author,
  };

  if (typeof triggerHaptic === 'function') triggerHaptic(14);
  if (typeof showToast === 'function') {
    showToast('Cảm ơn bạn đã gửi phản hồi & đánh giá cho Kano Sinh Viên! 💖');
  }
  renderFeedbackView();
}

function canDeleteFeedback() {
  return Boolean(typeof window !== 'undefined' && typeof window.isCurrentUserAdmin === 'function' && window.isCurrentUserAdmin());
}

function deleteFeedbackEntry(id) {
  if (!canDeleteFeedback()) {
    if (typeof showToast === 'function') showToast('Chỉ tài khoản Quản trị viên mới được phép xóa phản hồi.');
    return;
  }
  const prev = [...feedbackEntries];
  const deletedItem = feedbackEntries.find((x) => x.id === id);
  feedbackEntries = feedbackEntries.filter((x) => x.id !== id);
  saveFeedbackEntries();
  try {
    const db =
      (typeof window.getKanoFirebaseDb === 'function' ? window.getKanoFirebaseDb() : null) ||
      (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length && typeof firebase.database === 'function'
        ? firebase.database()
        : null);
    if (db) {
      db.ref(`${feedbackCloudPath}/${id}`).remove().catch(() => {});
    }
  } catch (_) {}
  renderFeedbackView();
  if (typeof pushUndoAction === 'function') {
    pushUndoAction('Đã xóa phản hồi', () => {
      feedbackEntries = prev;
      saveFeedbackEntries();
      if (deletedItem && deletedItem.syncedToCloud) {
        trySyncFeedbackToCloud(deletedItem);
      }
      renderFeedbackView();
    });
  } else if (typeof showToast === 'function') {
    showToast('Đã xóa phản hồi.');
  }
}

function renderFeedbackView() {
  const wrap = document.getElementById('feedbackViewWrap');
  if (!wrap) return;
  if (!feedbackCloudRef) {
    fetchPublicFeedbackRestFallback();
    initGlobalFeedbackSync();
  }

  if (!feedbackDraft.author && typeof userProfile !== 'undefined' && userProfile?.name) {
    feedbackDraft.author = userProfile.name;
  }

  const total = feedbackEntries.length;
  const avg = total > 0 ? (feedbackEntries.reduce((s, e) => s + (Number(e.rating) || 0), 0) / total).toFixed(1) : '0.0';
  const counts = [0, 0, 0, 0, 0, 0];
  feedbackEntries.forEach((e) => {
    const r = Math.max(1, Math.min(5, Number(e.rating) || 0));
    if (r >= 1 && r <= 5) counts[r]++;
  });

  const starButtonsHtml = [1, 2, 3, 4, 5]
    .map(
      (n) => `
      <button type="button" role="radio" aria-checked="${feedbackDraft.rating === n ? 'true' : 'false'}"
        aria-label="${n} sao" data-star="${n}"
        onclick="setFeedbackRating(${n})"
        onmouseenter="hoverFeedbackRating(${n})"
        onmouseleave="hoverFeedbackRating(0)"
        class="feedback-star-btn p-1.5 sm:p-2 rounded-xl transition ${n <= feedbackDraft.rating ? 'is-active' : ''}">
        <svg viewBox="0 0 24 24" class="w-8 h-8 sm:w-9 sm:h-9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
        </svg>
      </button>`
    )
    .join('');

  const categoryButtonsHtml = FEEDBACK_CATEGORIES.map((c) => {
    const active = feedbackDraft.category === c.id;
    return `
      <button type="button" data-cat="${c.id}" aria-pressed="${active ? 'true' : 'false'}"
        onclick="setFeedbackCategory('${c.id}')"
        class="feedback-chip px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${active ? 'is-active' : ''}">
        <span>${c.icon}</span>
        <span>${escapeHtml(c.label)}</span>
      </button>`;
  }).join('');

  const quickTagsHtml = FEEDBACK_QUICK_TAGS.map((tag) => {
    const active = feedbackDraft.tags.includes(tag);
    return `
      <button type="button" data-tag="${escapeHtml(tag)}" aria-pressed="${active ? 'true' : 'false'}"
        onclick="toggleFeedbackTag('${escapeHtml(tag)}')"
        class="feedback-tag-chip px-2.5 py-1.5 rounded-full border text-[11px] font-semibold transition ${active ? 'is-active' : ''}">
        ${escapeHtml(tag)}
      </button>`;
  }).join('');

  const distBarsHtml = [5, 4, 3, 2, 1]
    .map((star) => {
      const cnt = counts[star];
      const pct = total > 0 ? Math.round((cnt / total) * 100) : 0;
      return `
        <div class="flex items-center gap-2 text-xs">
          <span class="w-7 font-bold text-slate-600 tabular-nums shrink-0">${star} ★</span>
          <div class="flex-1 h-2 rounded-full bg-slate-200/80 overflow-hidden">
            <div class="feedback-bar-fill h-full rounded-full transition-all duration-300" style="width:${pct}%"></div>
          </div>
          <span class="w-6 text-right text-[11px] font-semibold text-slate-500 tabular-nums shrink-0">${cnt}</span>
        </div>`;
    })
    .join('');

  const isAdmin = canDeleteFeedback();
  let visibleEntries = [...feedbackEntries];
  if (feedbackSortFilter === '5star') {
    visibleEntries = visibleEntries.filter((e) => Number(e.rating) === 5);
  } else if (feedbackSortFilter === 'low') {
    visibleEntries = visibleEntries.filter((e) => Number(e.rating) <= 3);
  }
  if (feedbackSortFilter === 'helpful') {
    visibleEntries.sort((a, b) => (Number(b.likes) || 0) - (Number(a.likes) || 0) || (b.createdAt || 0) - (a.createdAt || 0));
  } else {
    visibleEntries.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  const filterBtnsHtml = [
    ['newest', 'Mới nhất'],
    ['helpful', 'Hữu ích nhất'],
    ['5star', '5 ★'],
    ['low', '1–3 ★'],
  ]
    .map(
      ([key, lbl]) => `
      <button type="button" onclick="setFeedbackSortFilter('${key}')"
        class="px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
          feedbackSortFilter === key
            ? 'bg-blue-600 text-white border-blue-600'
            : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
        }">${lbl}</button>`
    )
    .join('');

  const historyHtml =
    visibleEntries.length === 0
      ? `<div class="py-8 px-4 text-center rounded-xl border border-dashed border-slate-300/80 text-xs text-slate-400 space-y-1">
           <div class="text-lg">💬</div>
           <p class="font-semibold text-slate-500">${total === 0 ? 'Chưa có phản hồi nào' : 'Không có phản hồi phù hợp bộ lọc này'}</p>
           <p>${total === 0 ? 'Hãy chọn số sao và chia sẻ trải nghiệm đầu tiên của bạn về Kano Sinh Viên nhé!' : 'Thử chọn lại bộ lọc "Mới nhất" để xem tất cả đánh giá.'}</p>
         </div>`
      : visibleEntries
          .map((item) => {
            const cat = FEEDBACK_CATEGORIES.find((c) => c.id === item.category) || FEEDBACK_CATEGORIES[0];
            const myVote = feedbackVotes[item.id] || '';
            const likesCount = Math.max(0, Number(item.likes) || 0);
            const comments = Array.isArray(item.comments) ? item.comments : [];
            const isCommentsOpen = feedbackOpenComments.has(item.id);
            const tagsHtml = Array.isArray(item.tags) && item.tags.length
              ? `<div class="flex flex-wrap gap-1 mt-2">${item.tags
                  .map(
                    (t) =>
                      `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200/80">${escapeHtml(t)}</span>`
                  )
                  .join('')}</div>`
              : '';
            const deleteBtnHtml = isAdmin
              ? `<button type="button" onclick="deleteFeedbackEntry('${item.id}')" title="Xóa phản hồi (Quản trị viên)" aria-label="Xóa phản hồi"
                    class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>`
              : '';
            const commentsBlockHtml = isCommentsOpen
              ? `<div class="mt-2.5 pt-2.5 border-t border-slate-200/70 space-y-2">
                   ${
                     comments.length > 0
                       ? `<div class="space-y-1.5">${comments
                           .map(
                             (c) => `
                             <div class="p-2.5 rounded-lg ${c.isAdmin ? 'bg-blue-50/80 border border-blue-200/70' : 'bg-white border border-slate-200/80'} text-xs space-y-0.5">
                               <div class="flex items-center justify-between gap-2">
                                 <div class="flex items-center gap-1.5 flex-wrap text-[11px]">
                                   <strong class="${c.isAdmin ? 'text-blue-800' : 'text-slate-800'}">${escapeHtml(c.author)}</strong>
                                   ${c.isAdmin ? '<span class="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-extrabold">Nhà phát triển</span>' : ''}
                                   <span class="text-slate-400 tabular-nums">${formatFeedbackDate(c.createdAt)}</span>
                                 </div>
                                 ${
                                   isAdmin
                                     ? `<button type="button" onclick="deleteFeedbackComment('${item.id}', '${c.id}')" title="Xóa bình luận"
                                         class="p-0.5 rounded text-slate-400 hover:text-rose-600 transition">
                                         <i data-lucide="x" class="w-3 h-3"></i>
                                       </button>`
                                     : ''
                                 }
                               </div>
                               <p class="text-slate-700 leading-relaxed break-words">${escapeHtml(c.text)}</p>
                             </div>`
                           )
                           .join('')}</div>`
                       : `<p class="text-[11px] text-slate-400">Chưa có bình luận nào. Hãy là người đầu tiên phản hồi!</p>`
                   }
                   <form onsubmit="submitFeedbackComment(event, '${item.id}')" class="flex items-center gap-1.5">
                     <input id="feedbackCommentInput_${item.id}" type="text" maxlength="400" autocomplete="off"
                       placeholder="Viết bình luận phản hồi..."
                       class="flex-1 min-w-0 min-h-[34px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500" />
                     <button type="submit"
                       class="min-h-[34px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shrink-0 transition">
                       Gửi
                     </button>
                   </form>
                 </div>`
              : '';
            return `
              <article class="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-1.5">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <div class="inline-flex items-center gap-0.5" aria-label="${item.rating} trên 5 sao">${renderFeedbackStarIcons(item.rating, 'w-3.5 h-3.5')}</div>
                      <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200/70">${cat.icon} ${escapeHtml(cat.label)}</span>
                    </div>
                    <div class="text-[11px] font-semibold text-slate-500 mt-1">
                      <strong class="text-slate-700">${escapeHtml(item.author || 'Sinh viên ẩn danh')}</strong>
                      <span class="opacity-50"> · </span>
                      <span class="tabular-nums">${formatFeedbackDate(item.createdAt)}</span>
                      ${item.syncedToCloud ? '<span class="ml-1.5 text-emerald-600 font-bold">· ☁ Đã gửi</span>' : ''}
                    </div>
                  </div>
                  ${deleteBtnHtml}
                </div>
                ${item.message ? `<p class="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line break-words pt-1">${escapeHtml(item.message)}</p>` : ''}
                ${tagsHtml}
                ${likesCount > 0 ? `<div class="text-[11px] text-slate-500 pt-1">${likesCount} người thấy bài đánh giá này hữu ích</div>` : ''}
                <div class="flex items-center justify-between gap-2 flex-wrap pt-2 mt-1 border-t border-slate-200/60">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-[11px] text-slate-400 hidden sm:inline">Hữu ích?</span>
                    <button type="button" onclick="voteFeedbackEntry('${item.id}', 'up')" aria-pressed="${myVote === 'up' ? 'true' : 'false'}"
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold transition ${
                        myVote === 'up'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border-slate-200'
                      }">
                      <i data-lucide="thumbs-up" class="w-3 h-3"></i>
                      <span>Thích${likesCount > 0 ? ` (${likesCount})` : ''}</span>
                    </button>
                    <button type="button" onclick="voteFeedbackEntry('${item.id}', 'down')" aria-pressed="${myVote === 'down' ? 'true' : 'false'}"
                      title="Không hữu ích"
                      class="inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] font-bold transition ${
                        myVote === 'down'
                          ? 'bg-slate-700 text-white border-slate-700'
                          : 'bg-white hover:bg-slate-100 text-slate-500 border-slate-200'
                      }">
                      <i data-lucide="thumbs-down" class="w-3 h-3"></i>
                    </button>
                  </div>
                  <button type="button" onclick="toggleFeedbackComments('${item.id}')" aria-expanded="${isCommentsOpen ? 'true' : 'false'}"
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold transition ${
                      isCommentsOpen
                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                        : 'bg-white hover:bg-blue-50 text-slate-600 hover:text-blue-700 border-slate-200'
                    }">
                    <i data-lucide="message-circle" class="w-3 h-3"></i>
                    <span>Bình luận${comments.length > 0 ? ` (${comments.length})` : ''}</span>
                  </button>
                </div>
                ${commentsBlockHtml}
              </article>`;
          })
          .join('');

  wrap.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <!-- Left: Submit Feedback & 5-Star Rating Form -->
      <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-5">
        <div class="flex items-start gap-3">
          <div class="w-10 h-10 rounded-xl theme-accent-gradient flex items-center justify-center text-white shadow-xs shrink-0">
            <i data-lucide="message-square-plus" class="w-5 h-5"></i>
          </div>
          <div class="min-w-0">
            <h2 class="text-base sm:text-xl font-bold text-slate-900">Phản hồi &amp; Đánh giá ứng dụng</h2>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">
              Ý kiến của bạn giúp Kano Sinh Viên ngày càng mượt mà và hữu ích hơn cho sinh viên.
            </p>
          </div>
        </div>

        <form onsubmit="submitUserFeedback(event)" class="space-y-4">
          <!-- 5-Star Rating Block -->
          <div class="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-center space-y-2.5">
            <div class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Bạn đánh giá Kano Sinh Viên mấy sao?</div>
            <div id="feedbackStarGroup" role="radiogroup" aria-label="Đánh giá từ 1 đến 5 sao" class="inline-flex items-center justify-center gap-1 sm:gap-2">
              ${starButtonsHtml}
            </div>
            <div id="feedbackRatingSentiment" class="text-xs sm:text-sm text-slate-700 min-h-[1.5rem] flex items-center justify-center gap-1.5 flex-wrap"></div>
          </div>

          <!-- Category Selector -->
          <div class="space-y-2">
            <label class="block text-xs font-bold text-slate-700">Chủ đề phản hồi</label>
            <div id="feedbackCategoryGroup" class="flex flex-wrap gap-2">
              ${categoryButtonsHtml}
            </div>
          </div>

          <!-- Quick Tags -->
          <div class="space-y-2">
            <label class="block text-xs font-bold text-slate-700">Chọn nhanh cảm nhận <span class="font-normal text-slate-400">(tuỳ chọn)</span></label>
            <div id="feedbackQuickTags" class="flex flex-wrap gap-1.5">
              ${quickTagsHtml}
            </div>
          </div>

          <!-- Detailed Message -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label for="feedbackMessageInput" class="text-xs font-bold text-slate-700">Nội dung góp ý <span class="font-normal text-slate-400">(tuỳ chọn)</span></label>
              <span id="feedbackCharCount" class="text-[11px] font-semibold text-slate-400 tabular-nums">${feedbackDraft.message.length}/600</span>
            </div>
            <textarea id="feedbackMessageInput" rows="3" maxlength="600"
              oninput="onFeedbackMessageInput(this)"
              placeholder="Bạn thích tính năng nào nhất, hoặc gặp lỗi / muốn bổ sung tính năng gì..."
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition">${escapeHtml(feedbackDraft.message)}</textarea>
          </div>

          <!-- Author Name + Submit -->
          <div class="flex flex-col sm:flex-row sm:items-end gap-3 pt-1">
            <div class="flex-1 min-w-0">
              <label for="feedbackAuthorInput" class="block text-xs font-bold text-slate-700 mb-1">Tên hiển thị <span class="font-normal text-slate-400">(tuỳ chọn)</span></label>
              <input id="feedbackAuthorInput" type="text" maxlength="60" value="${escapeHtml(feedbackDraft.author)}"
                placeholder="VD: Minh Anh (để trống nếu ẩn danh)"
                class="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition" />
            </div>
            <button type="submit" id="feedbackSubmitBtn" ${feedbackDraft.rating < 1 ? 'disabled' : ''}
              class="theme-accent-gradient min-h-[42px] px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-extrabold shadow-sm hover:brightness-105 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 transition shrink-0">
              <i data-lucide="send" class="w-4 h-4"></i>
              <span>Gửi phản hồi</span>
            </button>
          </div>
        </form>
      </div>

      <!-- Right: Rating Summary + Submitted History -->
      <div class="lg:col-span-5 space-y-5">
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-4">
          <h3 class="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <i data-lucide="star" class="w-4 h-4 text-amber-500"></i>
            <span>Đánh giá cộng đồng</span>
          </h3>
          <div class="flex items-center gap-4">
            <div class="text-center shrink-0 pr-3 border-r border-slate-200/80">
              <div class="text-3xl sm:text-4xl font-extrabold text-slate-900 tabular-nums leading-none">${avg}</div>
              <div class="inline-flex items-center gap-0.5 mt-1.5">${renderFeedbackStarIcons(Math.round(Number(avg)), 'w-3.5 h-3.5')}</div>
              <div class="text-[11px] font-semibold text-slate-500 mt-1 tabular-nums">${total} đánh giá</div>
            </div>
            <div class="flex-1 space-y-1.5 min-w-0">
              ${distBarsHtml}
            </div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <i data-lucide="messages-square" class="w-4 h-4 text-blue-600"></i>
              <span>Phản hồi từ người dùng</span>
            </h3>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 tabular-nums">${total}</span>
          </div>
          ${total > 0 ? `<div class="flex flex-wrap gap-1.5">${filterBtnsHtml}</div>` : ''}
          ${
            feedbackCloudError === 'PERMISSION_DENIED' && isAdmin
              ? `<div class="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 space-y-2">
                   <p><strong>Firebase chưa cấp quyền đọc/ghi nhánh <code>app_feedback</code></strong> nên phản hồi chưa đồng bộ sang tài khoản khác.</p>
                   <button type="button" onclick="copyFeedbackFirebaseRules(this)" class="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition">
                     Sao chép Firebase Rules
                   </button>
                 </div>`
              : ''
          }
          <div class="study-scroll space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            ${historyHtml}
          </div>
        </div>
      </div>
    </div>
  `;

  syncFeedbackStarVisuals();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

loadFeedbackEntries();
