// ============================================================================
// KANO SINH VIÊN — USER FEEDBACK & 5-STAR RATING MODULE
// Modern App Store / Google Play / Notion style feedback & star rating system
// ============================================================================

const FEEDBACK_STORAGE_KEY = 'kano_sv_user_feedback_v1';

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
let feedbackOpenComments = new Set();
let feedbackActiveReplyTarget = ''; // `${fbId}::${cmtId}`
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
  anonymous: false,
  anonymousName: '',
};

const FEEDBACK_ANON_PREFIXES = [
  'Sinh viên Ẩn danh',
  'Bạn học Bí ẩn',
  'Cú đêm Chăm chỉ',
  'Chiến thần Deadline',
  'Học bá Thầm lặng',
  'Mèo Chăm Ôn Thi',
  'Ngôi sao Ẩn danh',
  'Tân binh Kano',
  'Thánh Săn A+',
  'Ong Chăm Thư Viện',
  'Kỵ sĩ Giảng Đường',
  'Cao thủ Chạy Bài',
  'Cáo Nhỏ Thông Thái',
  'Người Bạn Cùng Bàn',
  'Tín đồ Cà Phê Sữa',
];

function generateRandomAnonymousName() {
  const used = new Set();
  (Array.isArray(feedbackEntries) ? feedbackEntries : []).forEach((e) => {
    if (e?.author) used.add(String(e.author).trim().toLowerCase());
    if (Array.isArray(e?.comments)) {
      e.comments.forEach((c) => {
        if (c?.author) used.add(String(c.author).trim().toLowerCase());
      });
    }
  });
  for (let i = 0; i < 20; i++) {
    const prefix = FEEDBACK_ANON_PREFIXES[Math.floor(Math.random() * FEEDBACK_ANON_PREFIXES.length)];
    const num = Math.floor(100 + Math.random() * 900);
    const candidate = `${prefix} #${num}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  const fallbackPrefix = FEEDBACK_ANON_PREFIXES[Math.floor(Math.random() * FEEDBACK_ANON_PREFIXES.length)];
  return `${fallbackPrefix} #${Math.floor(1000 + Math.random() * 9000)}`;
}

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

function normalizeVotersMap(rawVoters) {
  const out = {};
  if (rawVoters && typeof rawVoters === 'object') {
    Object.entries(rawVoters).forEach(([uid, v]) => {
      if (uid && (v === 'up' || v === 'down')) out[String(uid)] = v;
    });
  }
  return out;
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
    .map((c, idx) => {
      const cVoters = normalizeVotersMap(c.voters);
      const cVoterUps = Object.values(cVoters).filter((v) => v === 'up').length;
      const cVoterDowns = Object.values(cVoters).filter((v) => v === 'down').length;
      return {
        id: String(c.id || `cmt_${idx}`),
        parentId: String(c.parentId || '').trim(),
        replyToAuthor: String(c.replyToAuthor || '').trim().slice(0, 60),
        author: String(c.author || 'Sinh viên ẩn danh').trim().slice(0, 60) || 'Sinh viên ẩn danh',
        text: String(c.text || '').trim().slice(0, 400),
        isAdmin: Boolean(c.isAdmin),
        adminRole: String(c.adminRole || ''),
        uid: String(c.uid || '').trim(),
        likes: Math.max(cVoterUps, Number(c.likes) || 0),
        dislikes: Math.max(cVoterDowns, Number(c.dislikes) || 0),
        voters: cVoters,
        createdAt: Number(c.createdAt) || 0,
      };
    })
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  const voters = normalizeVotersMap(raw.voters);
  const voterUps = Object.values(voters).filter((v) => v === 'up').length;
  const voterDowns = Object.values(voters).filter((v) => v === 'down').length;

  return {
    id,
    rating,
    category: FEEDBACK_CATEGORIES.some((c) => c.id === raw.category) ? raw.category : 'feature',
    tags: Array.isArray(raw.tags) ? raw.tags.map((t) => String(t).slice(0, 40)).slice(0, 10) : [],
    message: String(raw.message || '').trim().slice(0, 600),
    author: String(raw.author || 'Sinh viên ẩn danh').trim().slice(0, 60) || 'Sinh viên ẩn danh',
    isAdmin: Boolean(raw.isAdmin),
    adminRole: String(raw.adminRole || ''),
    uid: String(raw.uid || '').trim(),
    createdAt: Number(raw.createdAt) || 0,
    likes: Math.max(voterUps, Number(raw.likes) || 0),
    dislikes: Math.max(voterDowns, Number(raw.dislikes) || 0),
    voters,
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
  const ref = db.ref(path).limitToLast(100);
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

    // Auto-push any locally saved unsynced feedback when signed in
    if (!feedbackAutoPushDone && localUnsynced.length > 0 && getFeedbackSignedInUser()) {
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

const FEEDBACK_PREFETCH_TS_KEY = 'kano_sv_feedback_prefetch_ts_v1';
let feedbackPrefetchInFlight = false;

function prefetchFeedbackBadgeOnce(dbInstance, pathIdx = 0) {
  if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'feedback') {
    initGlobalFeedbackSync(dbInstance, pathIdx);
    return;
  }
  if (feedbackCloudRef || feedbackPrefetchInFlight) return;
  try {
    const lastTs = Number(localStorage.getItem(FEEDBACK_PREFETCH_TS_KEY)) || 0;
    if (lastTs && Date.now() - lastTs < 5 * 60_000 && feedbackEntries.length > 0) return;
  } catch (_) {}

  const db =
    dbInstance ||
    (typeof window.getKanoFirebaseDb === 'function' ? window.getKanoFirebaseDb() : null) ||
    (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length && typeof firebase.database === 'function'
      ? firebase.database()
      : null);
  if (!db) return;

  const path = FEEDBACK_CLOUD_PATHS[pathIdx] || FEEDBACK_CLOUD_PATHS[0];
  feedbackPrefetchInFlight = true;
  db.ref(path)
    .limitToLast(100)
    .once('value')
    .then((snap) => {
      feedbackPrefetchInFlight = false;
      const val = snap && typeof snap.val === 'function' ? snap.val() : null;
      const remoteList = [];
      if (val && typeof val === 'object') {
        Object.entries(val).forEach(([key, item]) => {
          const norm = normalizeFeedbackEntry({ ...(item || {}), syncedToCloud: true }, key);
          if (norm) remoteList.push(norm);
        });
      }
      if (remoteList.length > 0) {
        const remoteIds = new Set(remoteList.map((x) => x.id));
        const localUnsynced = feedbackEntries.filter((x) => x && !x.syncedToCloud && !remoteIds.has(x.id));
        feedbackEntries = [...remoteList, ...localUnsynced].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        feedbackKnownIds = new Set(feedbackEntries.map((x) => x.id));
        feedbackCloudInitialized = true;
        saveFeedbackEntries();
      }
      try { localStorage.setItem(FEEDBACK_PREFETCH_TS_KEY, String(Date.now())); } catch (_) {}
    })
    .catch((err) => {
      feedbackPrefetchInFlight = false;
      const denied = String(err?.code || '').toUpperCase() === 'PERMISSION_DENIED';
      if (denied && pathIdx + 1 < FEEDBACK_CLOUD_PATHS.length) {
        prefetchFeedbackBadgeOnce(db, pathIdx + 1);
      }
    });
}

window.initGlobalFeedbackSync = initGlobalFeedbackSync;
window.detachGlobalFeedbackSync = detachGlobalFeedbackSync;
window.prefetchFeedbackBadgeOnce = prefetchFeedbackBadgeOnce;

function copyFeedbackFirebaseRules(btnEl) {
  const snippet = `"app_feedback": {\n  ".read": true,\n  "$fbId": {\n    ".write": "auth != null && ((!data.exists() && newData.exists()) || root.child('admins').child(auth.uid).val() === true)",\n    ".validate": "newData.hasChildren(['id', 'rating', 'createdAt']) && newData.child('rating').isNumber() && newData.child('rating').val() >= 1 && newData.child('rating').val() <= 5",\n    "likes": { ".write": "auth != null", ".validate": "newData.isNumber() && newData.val() >= 0" },\n    "dislikes": { ".write": "auth != null", ".validate": "newData.isNumber() && newData.val() >= 0" },\n    "voters": {\n      "$uid": {\n        ".write": "auth != null && auth.uid == $uid",\n        ".validate": "newData.val() === 'up' || newData.val() === 'down'"\n      }\n    },\n    "comments": {\n      "$cmtId": {\n        ".write": "auth != null && ((!data.exists() && newData.exists()) || root.child('admins').child(auth.uid).val() === true)",\n        ".validate": "newData.hasChildren(['id', 'author', 'text', 'createdAt'])",\n        "likes": { ".write": "auth != null", ".validate": "newData.isNumber() && newData.val() >= 0" },\n        "dislikes": { ".write": "auth != null", ".validate": "newData.isNumber() && newData.val() >= 0" },\n        "voters": {\n          "$uid": {\n            ".write": "auth != null && auth.uid == $uid",\n            ".validate": "newData.val() === 'up' || newData.val() === 'down'"\n          }\n        }\n      }\n    }\n  }\n}`;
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
}

function requireSignedInForFeedbackAction(actionLabel = 'tương tác') {
  const user = getFeedbackSignedInUser();
  if (user && user.uid) return user;
  if (typeof showToast === 'function') {
    showToast(`Vui lòng đăng nhập Google để ${actionLabel} (chỉ mất 1 chạm)!`);
  }
  if (typeof window.openAccountSyncModal === 'function') {
    window.openAccountSyncModal();
  }
  return null;
}

function applyFirebaseCounterDelta(ref, delta, fallbackVal) {
  if (!ref || !delta) return Promise.resolve();
  if (typeof ref.transaction === 'function') {
    return ref.transaction((curr) => Math.max(0, (Number(curr) || 0) + delta)).catch(() => {
      return ref.set(Math.max(0, Number(fallbackVal) || 0)).catch(() => {});
    });
  }
  return ref.set(Math.max(0, Number(fallbackVal) || 0)).catch(() => {});
}

function onKanoAuthChangedForFeedback() {
  if (!feedbackDraft.anonymous) {
    feedbackDraft.author = resolveFeedbackDefaultAuthor();
  }
  if (typeof currentActiveTab !== 'undefined' && currentActiveTab === 'feedback') {
    renderFeedbackView();
  }
}
window.onKanoAuthChangedForFeedback = onKanoAuthChangedForFeedback;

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

function getEffectiveFeedbackVote(targetObj) {
  const user = getFeedbackSignedInUser();
  if (!user || !user.uid) return '';
  // Cloud voters/$uid is the cross-device source of truth for signed-in accounts
  return (targetObj && targetObj.voters && targetObj.voters[user.uid]) || '';
}

async function voteFeedbackEntry(id, voteType) {
  const user = requireSignedInForFeedbackAction('bình chọn Hữu ích / Không');
  if (!user) return;
  const item = feedbackEntries.find((x) => x.id === id);
  if (!item) return;
  const uid = user.uid;
  if (!item.voters || typeof item.voters !== 'object') item.voters = {};

  const prev = item.voters[uid] || '';
  item.likes = Math.max(0, Number(item.likes) || 0);
  item.dislikes = Math.max(0, Number(item.dislikes) || 0);
  let likesDelta = 0;
  let dislikesDelta = 0;
  let nextVote = null;

  if (prev === voteType) {
    // Toggle off
    delete item.voters[uid];
    if (voteType === 'up') {
      item.likes = Math.max(0, item.likes - 1);
      likesDelta = -1;
    } else {
      item.dislikes = Math.max(0, item.dislikes - 1);
      dislikesDelta = -1;
    }
  } else {
    if (prev === 'up') {
      item.likes = Math.max(0, item.likes - 1);
      likesDelta -= 1;
    }
    if (prev === 'down') {
      item.dislikes = Math.max(0, item.dislikes - 1);
      dislikesDelta -= 1;
    }
    nextVote = voteType;
    item.voters[uid] = voteType;
    if (voteType === 'up') {
      item.likes += 1;
      likesDelta += 1;
    } else {
      item.dislikes += 1;
      dislikesDelta += 1;
    }
  }

  saveFeedbackEntries();
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
  renderFeedbackView();

  try {
    const db = getFeedbackDbSafe();
    if (!db) return;
    if (!item.syncedToCloud) {
      const ok = await trySyncFeedbackToCloud(item);
      if (ok) {
        item.syncedToCloud = true;
        saveFeedbackEntries();
      }
      return;
    }
    await Promise.all([
      applyFirebaseCounterDelta(db.ref(`${feedbackCloudPath}/${id}/likes`), likesDelta, item.likes),
      applyFirebaseCounterDelta(db.ref(`${feedbackCloudPath}/${id}/dislikes`), dislikesDelta, item.dislikes),
      db.ref(`${feedbackCloudPath}/${id}/voters/${uid}`).set(nextVote).catch(() => {}),
    ]);
  } catch (_) {}
}

function toggleFeedbackComments(id) {
  if (feedbackOpenComments.has(id)) feedbackOpenComments.delete(id);
  else feedbackOpenComments.add(id);
  renderFeedbackView();
  if (feedbackOpenComments.has(id)) {
    setTimeout(() => {
      document.getElementById(`feedbackCommentInput_${id}`)?.focus({ preventScroll: true });
    }, 30);
  }
}

function getFeedbackSignedInUser() {
  if (typeof window !== 'undefined' && typeof window.getKanoCurrentUser === 'function') {
    const u = window.getKanoCurrentUser();
    if (u) return u;
  }
  try {
    if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
      const app = firebase.apps.find((a) => a.name === 'kano-cloud') || firebase.apps[0];
      if (app && typeof app.auth === 'function') return app.auth().currentUser || null;
    }
  } catch (_) {}
  return null;
}

function resolveFeedbackDefaultAuthor() {
  const user = getFeedbackSignedInUser();
  if (user) {
    const displayName = String(user.displayName || '').trim();
    if (displayName) return displayName.slice(0, 60);
    const emailPrefix = String(user.email || '').split('@')[0].trim();
    if (emailPrefix) return emailPrefix.slice(0, 60);
  }
  const localName = typeof userProfile !== 'undefined' && userProfile?.name ? String(userProfile.name).trim() : '';
  return (localName || 'Sinh viên Kano').slice(0, 60);
}

function toggleFeedbackAnonymousMode() {
  feedbackDraft.anonymous = !feedbackDraft.anonymous;
  if (feedbackDraft.anonymous) {
    feedbackDraft.anonymousName = generateRandomAnonymousName();
    feedbackDraft.author = feedbackDraft.anonymousName;
  } else {
    feedbackDraft.anonymousName = '';
    feedbackDraft.author = resolveFeedbackDefaultAuthor();
  }
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
  renderFeedbackView();
}

function shuffleFeedbackAnonymousName() {
  feedbackDraft.anonymous = true;
  feedbackDraft.anonymousName = generateRandomAnonymousName();
  feedbackDraft.author = feedbackDraft.anonymousName;
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
  renderFeedbackView();
}

function toggleCommentReplyBox(fbId, cmtId) {
  if (!requireSignedInForFeedbackAction('trả lời bình luận')) return;
  const key = `${fbId}::${cmtId}`;
  feedbackActiveReplyTarget = feedbackActiveReplyTarget === key ? '' : key;
  feedbackOpenComments.add(fbId);
  renderFeedbackView();
  if (feedbackActiveReplyTarget === key) {
    setTimeout(() => {
      document.getElementById(`feedbackReplyInput_${fbId}_${cmtId}`)?.focus({ preventScroll: true });
    }, 30);
  }
}

async function voteFeedbackComment(fbId, cmtId, voteType) {
  const user = requireSignedInForFeedbackAction('bình chọn bình luận');
  if (!user) return;
  const item = feedbackEntries.find((x) => x.id === fbId);
  if (!item || !Array.isArray(item.comments)) return;
  const cmt = item.comments.find((c) => c.id === cmtId);
  if (!cmt) return;

  const uid = user.uid;
  if (!cmt.voters || typeof cmt.voters !== 'object') cmt.voters = {};

  const prev = cmt.voters[uid] || '';
  cmt.likes = Math.max(0, Number(cmt.likes) || 0);
  cmt.dislikes = Math.max(0, Number(cmt.dislikes) || 0);
  let likesDelta = 0;
  let dislikesDelta = 0;
  let nextVote = null;

  if (prev === voteType) {
    delete cmt.voters[uid];
    if (voteType === 'up') {
      cmt.likes = Math.max(0, cmt.likes - 1);
      likesDelta = -1;
    } else {
      cmt.dislikes = Math.max(0, cmt.dislikes - 1);
      dislikesDelta = -1;
    }
  } else {
    if (prev === 'up') {
      cmt.likes = Math.max(0, cmt.likes - 1);
      likesDelta -= 1;
    }
    if (prev === 'down') {
      cmt.dislikes = Math.max(0, cmt.dislikes - 1);
      dislikesDelta -= 1;
    }
    nextVote = voteType;
    cmt.voters[uid] = voteType;
    if (voteType === 'up') {
      cmt.likes += 1;
      likesDelta += 1;
    } else {
      cmt.dislikes += 1;
      dislikesDelta += 1;
    }
  }

  saveFeedbackEntries();
  if (typeof triggerHaptic === 'function') triggerHaptic(8);
  renderFeedbackView();

  try {
    const db = getFeedbackDbSafe();
    if (!db) return;
    if (!item.syncedToCloud) {
      const ok = await trySyncFeedbackToCloud(item);
      if (ok) {
        item.syncedToCloud = true;
        saveFeedbackEntries();
      }
      return;
    }
    await Promise.all([
      applyFirebaseCounterDelta(db.ref(`${feedbackCloudPath}/${fbId}/comments/${cmtId}/likes`), likesDelta, cmt.likes),
      applyFirebaseCounterDelta(db.ref(`${feedbackCloudPath}/${fbId}/comments/${cmtId}/dislikes`), dislikesDelta, cmt.dislikes),
      db.ref(`${feedbackCloudPath}/${fbId}/comments/${cmtId}/voters/${uid}`).set(nextVote).catch(() => {}),
    ]);
  } catch (_) {}
}

async function submitFeedbackComment(event, id, parentCmtId = '') {
  event.preventDefault();
  const user = requireSignedInForFeedbackAction('gửi bình luận');
  if (!user) return;
  const item = feedbackEntries.find((x) => x.id === id);
  if (!item) return;
  const inputId = parentCmtId ? `feedbackReplyInput_${id}_${parentCmtId}` : `feedbackCommentInput_${id}`;
  const inputEl = document.getElementById(inputId);
  const text = String(inputEl?.value || '').trim().slice(0, 400);
  if (!text) return;

  const parentCmt = parentCmtId && Array.isArray(item.comments)
    ? item.comments.find((c) => c.id === parentCmtId)
    : null;
  const isAdmin = canDeleteFeedback() && !feedbackDraft.anonymous;
  const adminRole = isAdmin ? (typeof window.isCurrentUserSubAdmin === 'function' && window.isCurrentUserSubAdmin() ? 'sub_admin' : 'admin') : '';
  const authorEl = document.getElementById('feedbackAuthorInput');
  const manualAuthor = String(authorEl?.value || feedbackDraft.author || '').trim();
  const authorName = (
    feedbackDraft.anonymous
      ? (feedbackDraft.anonymousName || generateRandomAnonymousName())
      : (manualAuthor || resolveFeedbackDefaultAuthor())
  ).slice(0, 60);

  const comment = {
    id: `cmt_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    parentId: parentCmt ? parentCmt.id : '',
    replyToAuthor: parentCmt ? parentCmt.author : '',
    author: authorName.slice(0, 60),
    text,
    isAdmin,
    adminRole,
    uid: user.uid,
    likes: 0,
    dislikes: 0,
    createdAt: Date.now(),
  };

  if (!Array.isArray(item.comments)) item.comments = [];
  item.comments.push(comment);
  feedbackOpenComments.add(id);
  feedbackActiveReplyTarget = '';
  saveFeedbackEntries();
  if (typeof triggerHaptic === 'function') triggerHaptic(10);
  if (typeof showToast === 'function') showToast(parentCmt ? 'Đã gửi phản hồi!' : 'Đã gửi bình luận!');
  renderFeedbackView();

  try {
    const db = getFeedbackDbSafe();
    if (!db) return;
    // Ensure parent review exists on Firebase first so $fbId/.validate passes
    if (!item.syncedToCloud) {
      const ok = await trySyncFeedbackToCloud(item);
      if (ok) {
        item.syncedToCloud = true;
        saveFeedbackEntries();
      }
      return;
    }
    await db.ref(`${feedbackCloudPath}/${id}/comments/${comment.id}`).set(comment);
  } catch (_) {}
}

function deleteFeedbackComment(fbId, cmtId) {
  if (!canDeleteFeedback()) return;
  const item = feedbackEntries.find((x) => x.id === fbId);
  if (!item || !Array.isArray(item.comments)) return;
  // Also collect all descendant nested replies so no orphan replies remain
  const toRemove = new Set([cmtId]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    item.comments.forEach((c) => {
      if (c.parentId && toRemove.has(c.parentId) && !toRemove.has(c.id)) {
        toRemove.add(c.id);
        expanded = true;
      }
    });
  }
  item.comments = item.comments.filter((c) => !toRemove.has(c.id));
  saveFeedbackEntries();
  try {
    const db = getFeedbackDbSafe();
    if (db) {
      toRemove.forEach((rid) => {
        db.ref(`${feedbackCloudPath}/${fbId}/comments/${rid}`).remove().catch(() => {});
      });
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
    html += `<svg viewBox="0 0 24 24" class="${sizeCls}" fill="${filled ? '#f59e0b' : 'none'}" stroke="${filled ? '#f59e0b' : '#94a3b8'}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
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
    const isSignedIn = Boolean(getFeedbackSignedInUser()?.uid);
    submitBtn.disabled = isSignedIn ? feedbackDraft.rating < 1 : false;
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
    const signedIn = getFeedbackSignedInUser();
    const uid = signedIn && signedIn.uid ? signedIn.uid : 'guest';
    const commentsMap = {};
    if (Array.isArray(entry.comments)) {
      entry.comments.forEach((c) => {
        if (c && c.id && c.text) commentsMap[c.id] = c;
      });
    }
    const votersMap = normalizeVotersMap(entry.voters);
    const payload = {
      id: entry.id,
      rating: entry.rating,
      category: entry.category,
      tags: entry.tags,
      message: entry.message,
      author: entry.author,
      isAdmin: Boolean(entry.isAdmin),
      adminRole: String(entry.adminRole || ''),
      createdAt: entry.createdAt,
      likes: Number(entry.likes) || 0,
      dislikes: Number(entry.dislikes) || 0,
      ...(Object.keys(votersMap).length > 0 ? { voters: votersMap } : {}),
      ...(Object.keys(commentsMap).length > 0 ? { comments: commentsMap } : {}),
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
  const user = requireSignedInForFeedbackAction('gửi đánh giá & phản hồi');
  if (!user) return;
  if (feedbackDraft.rating < 1 || feedbackDraft.rating > 5) {
    if (typeof showToast === 'function') showToast('Hãy chọn số sao (1 – 5 sao) trước khi gửi nhé!');
    return;
  }

  const msgEl = document.getElementById('feedbackMessageInput');
  const authorEl = document.getElementById('feedbackAuthorInput');
  const submitBtn = document.getElementById('feedbackSubmitBtn');

  const message = String(msgEl?.value || '').trim().slice(0, 600);
  const manualAuthor = String(authorEl?.value || '').trim().slice(0, 60);
  const author = (
    feedbackDraft.anonymous
      ? (feedbackDraft.anonymousName || generateRandomAnonymousName())
      : (manualAuthor || resolveFeedbackDefaultAuthor())
  ).slice(0, 60);

  const isAdminAuthor = canDeleteFeedback() && !feedbackDraft.anonymous;
  const adminAuthorRole = isAdminAuthor ? (typeof window.isCurrentUserSubAdmin === 'function' && window.isCurrentUserSubAdmin() ? 'sub_admin' : 'admin') : '';
  const entry = {
    id: `fb_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    rating: feedbackDraft.rating,
    category: feedbackDraft.category || 'feature',
    tags: [...feedbackDraft.tags],
    message,
    author,
    isAdmin: isAdminAuthor,
    adminRole: adminAuthorRole,
    uid: user.uid,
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

  // Non-blocking Telegram notification to Admin when a new review/bug is submitted
  try {
    fetch('https://kano-sinh-vien-webhook.kanosinhvien.workers.dev/notify-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rating: entry.rating,
        category: entry.category,
        author: entry.author,
        message: entry.message,
        tags: entry.tags,
      }),
    }).catch(() => {});
  } catch (_) {}

  // Reset draft cleanly (preserve anonymous toggle preference with a fresh or current name)
  feedbackDraft = {
    rating: 0,
    hoverRating: 0,
    category: 'feature',
    tags: [],
    message: '',
    author: feedbackDraft.anonymous ? feedbackDraft.anonymousName : resolveFeedbackDefaultAuthor(),
    anonymous: feedbackDraft.anonymous,
    anonymousName: feedbackDraft.anonymousName,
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

function getFeedbackAvatarColors(name) {
  const palette = [
    'bg-blue-600 text-white',
    'bg-emerald-600 text-white',
    'bg-amber-600 text-white',
    'bg-indigo-600 text-white',
    'bg-rose-600 text-white',
    'bg-teal-600 text-white',
  ];
  const s = String(name || 'K');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

function renderFeedbackAdminBadge(compact = false, adminRole = 'admin') {
  const sizePx = compact ? 15 : 18;
  const pillCls = compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]';
  const isSub = adminRole === 'sub_admin';
  const label = isSub ? 'Phó Admin' : 'Quản trị viên';
  const title = isSub ? 'Phó Admin chính thức đã xác thực' : 'Quản trị viên chính thức đã xác thực';
  const fill = isSub ? '#6366F1' : '#F59E0B';
  const stroke = isSub ? '#4338CA' : '#B45309';
  const pillStyle = isSub
    ? 'background:linear-gradient(135deg,#1e1b4b 0%,#312e81 100%);color:#c7d2fe;border:1px solid rgba(99,102,241,0.65);box-shadow:0 1px 2px rgba(15,23,42,0.18);'
    : 'background:linear-gradient(135deg,#1e293b 0%,#0f172a 100%);color:#fde68a;border:1px solid rgba(245,158,11,0.6);box-shadow:0 1px 2px rgba(15,23,42,0.18);';
  return `<span title="${title}" class="inline-flex items-center gap-1 shrink-0"><svg viewBox="0 0 24 24" class="shrink-0" width="${sizePx}" height="${sizePx}" aria-hidden="true" style="width:${sizePx}px;height:${sizePx}px;filter:drop-shadow(0 1px 1.5px rgba(15,23,42,0.28));"><path d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34z" fill="${fill}" stroke="${stroke}" stroke-width="0.9"></path><path d="M8.6 12.3l2.2 2.2 4.7-4.9" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path></svg><span class="${pillCls} rounded-md font-extrabold tracking-wide whitespace-nowrap" style="${pillStyle}">${label}</span></span>`;
}

function renderFacebookCommentTree(fbId, comments, isAdmin) {
  if (!Array.isArray(comments) || comments.length === 0) {
    return `<p class="text-[11px] text-slate-400">Chưa có bình luận nào. Hãy là người đầu tiên phản hồi!</p>`;
  }
  const byId = new Map(comments.map((c) => [c.id, c]));
  const childrenMap = new Map();
  const roots = [];
  comments.forEach((c) => {
    if (c.parentId && byId.has(c.parentId)) {
      if (!childrenMap.has(c.parentId)) childrenMap.set(c.parentId, []);
      childrenMap.get(c.parentId).push(c);
    } else {
      roots.push(c);
    }
  });

  function renderNode(c, depth) {
    const cVote = getEffectiveFeedbackVote(c, `cmt:${c.id}`);
    const cLikes = Math.max(0, Number(c.likes) || 0);
    const kids = childrenMap.get(c.id) || [];
    const isReplying = feedbackActiveReplyTarget === `${fbId}::${c.id}`;
    const avatarSize = depth === 0 ? 'w-7 h-7 text-[11px]' : 'w-6 h-6 text-[10px]';
    const letter = String(c.author || 'K').trim().charAt(0).toUpperCase() || 'K';
    const avatarCls = getFeedbackAvatarColors(c.author);
    const showMention = Boolean(c.replyToAuthor && depth >= 2);

    const replyFormHtml = isReplying
      ? `<form onsubmit="submitFeedbackComment(event, '${fbId}', '${c.id}')" class="flex items-center gap-1.5 mt-1.5 pl-1">
           <input id="feedbackReplyInput_${fbId}_${c.id}" type="text" maxlength="400" autocomplete="off"
             placeholder="Phản hồi ${escapeHtml(c.author)}..."
             class="theme-field flex-1 min-w-0 min-h-[32px] px-2.5 py-1 rounded-full border text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500" />
           <button type="submit"
             class="feedback-mini-btn min-h-[32px] px-3 py-1 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shrink-0 transition">
             Gửi
           </button>
         </form>`
      : '';

    const childrenHtml = kids.length > 0
      ? `<div class="${depth < 2 ? 'fb-reply-branch mt-2 space-y-2' : 'mt-2 space-y-2'}">${kids
          .map((child) => renderNode(child, depth + 1))
          .join('')}</div>`
      : '';

    return `
      <div class="${depth > 0 && depth <= 2 ? 'fb-reply-node' : ''}">
        <div class="flex items-start gap-2">
          <div class="${avatarSize} rounded-full ${avatarCls} flex items-center justify-center font-extrabold shrink-0 mt-0.5 shadow-xs" aria-hidden="true">
            ${escapeHtml(letter)}
          </div>
          <div class="min-w-0 flex-1">
            <div class="fb-comment-bubble ${c.isAdmin ? 'is-admin' : ''} inline-block max-w-full rounded-2xl px-3 py-2 text-xs">
              <div class="flex items-center gap-1.5 flex-wrap">
                <strong class="${c.isAdmin ? 'text-blue-700' : 'text-slate-900'} font-bold">${escapeHtml(c.author)}</strong>
                ${c.isAdmin ? renderFeedbackAdminBadge(true, c.adminRole || 'admin') : ''}
              </div>
              <p class="text-slate-700 leading-relaxed break-words mt-0.5">${
                showMention ? `<span class="font-bold text-blue-600 mr-1">@${escapeHtml(c.replyToAuthor)}</span>` : ''
              }${escapeHtml(c.text)}</p>
            </div>
            <div class="flex items-center gap-1.5 flex-wrap mt-1 pl-1 text-[11px]">
              <span class="text-slate-400 tabular-nums text-[10px]">${formatFeedbackDate(c.createdAt)}</span>
              <button type="button" onclick="voteFeedbackComment('${fbId}', '${c.id}', 'up')" aria-pressed="${cVote === 'up' ? 'true' : 'false'}"
                class="feedback-mini-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-bold transition ${
                  cVote === 'up'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border-slate-200'
                }">
                <i data-lucide="thumbs-up" class="w-2.5 h-2.5"></i>
                <span>Thích${cLikes > 0 ? ` (${cLikes})` : ''}</span>
              </button>
              <button type="button" onclick="voteFeedbackComment('${fbId}', '${c.id}', 'down')" aria-pressed="${cVote === 'down' ? 'true' : 'false'}"
                title="Không hữu ích"
                class="feedback-mini-btn inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full border text-[10.5px] font-bold transition ${
                  cVote === 'down'
                    ? 'bg-slate-700 text-white border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-500 border-slate-200'
                }">
                <i data-lucide="thumbs-down" class="w-2.5 h-2.5"></i>
              </button>
              <button type="button" onclick="toggleCommentReplyBox('${fbId}', '${c.id}')"
                class="feedback-mini-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-bold transition ${
                  isReplying
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-white hover:bg-blue-50 text-slate-600 hover:text-blue-700 border-slate-200'
                }">
                <i data-lucide="corner-down-right" class="w-2.5 h-2.5"></i>
                <span>Phản hồi${kids.length > 0 ? ` (${kids.length})` : ''}</span>
              </button>
              ${
                isAdmin
                  ? `<button type="button" onclick="deleteFeedbackComment('${fbId}', '${c.id}')" title="Xóa bình luận"
                      class="feedback-mini-btn p-1 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                      <i data-lucide="trash-2" class="w-3 h-3"></i>
                    </button>`
                  : ''
              }
            </div>
            ${replyFormHtml}
            ${childrenHtml}
          </div>
        </div>
      </div>`;
  }

  return `<div class="space-y-2.5">${roots.map((r) => renderNode(r, 0)).join('')}</div>`;
}

function renderFeedbackView() {
  const wrap = document.getElementById('feedbackViewWrap');
  if (!wrap) return;
  const prevListScrollTop = document.getElementById('feedbackReviewsList')?.scrollTop || 0;
  const prevWinScrollY = typeof window !== 'undefined' ? window.scrollY : 0;
  if (!feedbackCloudRef) {
    fetchPublicFeedbackRestFallback();
    initGlobalFeedbackSync();
  }

  const resolvedDefaultAuthor = resolveFeedbackDefaultAuthor();
  if (feedbackDraft.anonymous) {
    if (!feedbackDraft.anonymousName) feedbackDraft.anonymousName = generateRandomAnonymousName();
    feedbackDraft.author = feedbackDraft.anonymousName;
  } else if (!feedbackDraft.author) {
    feedbackDraft.author = resolvedDefaultAuthor;
  }

  const total = feedbackEntries.length;
  const avg = total > 0 ? (feedbackEntries.reduce((s, e) => s + (Number(e.rating) || 0), 0) / total).toFixed(1) : '0.0';
  syncSidebarFeedbackRatingBadge();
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
  const signedInUser = getFeedbackSignedInUser();
  const signedInUid = signedInUser?.uid || '';
  const isSignedIn = Boolean(signedInUid);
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
        class="feedback-mini-btn px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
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
            const myVote = getEffectiveFeedbackVote(item, item.id);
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
              ? `<div class="mt-3 pt-3 border-t border-slate-200/70 space-y-2.5">
                   ${
                     isSignedIn
                       ? `<form onsubmit="submitFeedbackComment(event, '${item.id}')" class="flex items-center gap-2">
                            <input id="feedbackCommentInput_${item.id}" type="text" maxlength="400" autocomplete="off"
                              placeholder="Viết bình luận công khai..."
                              class="theme-field flex-1 min-w-0 min-h-[36px] px-3 py-1.5 rounded-full border text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500" />
                            <button type="submit"
                              class="feedback-mini-btn min-h-[36px] px-3.5 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shrink-0 transition">
                              Gửi
                            </button>
                          </form>`
                       : `<div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600">
                            <span class="min-w-0">Đăng nhập Google để bình luận hoặc phản hồi.</span>
                            <button type="button" onclick="window.openAccountSyncModal && window.openAccountSyncModal()"
                              class="feedback-mini-btn px-2.5 py-1 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shrink-0 transition">
                              Đăng nhập
                            </button>
                          </div>`
                   }
                   ${renderFacebookCommentTree(item.id, comments, isAdmin)}
                 </div>`
              : '';
            const authorName = item.author || 'Sinh viên ẩn danh';
            const avatarLetter = authorName.trim().charAt(0).toUpperCase() || 'K';
            const avatarCls = getFeedbackAvatarColors(authorName);
            const isEntryAdmin =
              Boolean(item.isAdmin) ||
              (isAdmin && Boolean(item.uid && signedInUid && item.uid === signedInUid) && !/#\d{3,4}$/.test(authorName));
            return `
              <article class="feedback-review-card rounded-2xl border p-4 flex flex-col justify-between gap-2.5">
                <div class="space-y-2">
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <div class="w-9 h-9 rounded-full ${avatarCls} flex items-center justify-center text-xs font-extrabold shrink-0 shadow-xs" aria-hidden="true">
                        ${escapeHtml(avatarLetter)}
                      </div>
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <strong class="text-xs sm:text-sm font-bold text-slate-900 truncate">${escapeHtml(authorName)}</strong>
                          ${isEntryAdmin ? renderFeedbackAdminBadge(false, item.adminRole || (item.uid && signedInUid && item.uid === signedInUid && typeof window.isCurrentUserSubAdmin === 'function' && window.isCurrentUserSubAdmin() ? 'sub_admin' : 'admin')) : ''}
                          <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200/70 whitespace-nowrap">${cat.icon} ${escapeHtml(cat.label)}</span>
                        </div>
                        <div class="flex items-center gap-2 mt-0.5 flex-wrap">
                          <div class="inline-flex items-center gap-0.5" aria-label="${item.rating} trên 5 sao">${renderFeedbackStarIcons(item.rating, 'w-3.5 h-3.5')}</div>
                          <span class="text-[11px] text-slate-400 tabular-nums">${formatFeedbackDate(item.createdAt)}</span>
                        </div>
                      </div>
                    </div>
                    ${deleteBtnHtml}
                  </div>
                  ${item.message ? `<p class="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line break-words">${escapeHtml(item.message)}</p>` : ''}
                  ${tagsHtml}
                </div>
                <div>
                  ${likesCount > 0 ? `<div class="text-[11px] text-slate-500 mb-2">${likesCount} người thấy bài đánh giá này hữu ích</div>` : ''}
                  <div class="flex items-center gap-1.5 flex-wrap pt-2.5 border-t border-slate-200/60">
                    <span class="text-[11px] text-slate-400">Hữu ích?</span>
                    <button type="button" onclick="voteFeedbackEntry('${item.id}', 'up')" aria-pressed="${myVote === 'up' ? 'true' : 'false'}"
                      title="Hữu ích" aria-label="Hữu ích"
                      class="feedback-mini-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold transition ${
                        myVote === 'up'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border-slate-200'
                      }">
                      <i data-lucide="thumbs-up" class="w-3.5 h-3.5"></i>
                      ${likesCount > 0 ? `<span class="tabular-nums">${likesCount}</span>` : ''}
                    </button>
                    <button type="button" onclick="voteFeedbackEntry('${item.id}', 'down')" aria-pressed="${myVote === 'down' ? 'true' : 'false'}"
                      title="Không hữu ích" aria-label="Không hữu ích"
                      class="feedback-mini-btn inline-flex items-center justify-center px-2.5 py-1 rounded-full border text-[11px] font-bold transition ${
                        myVote === 'down'
                          ? 'bg-slate-700 text-white border-slate-700'
                          : 'bg-white hover:bg-slate-100 text-slate-500 border-slate-200'
                      }">
                      <i data-lucide="thumbs-down" class="w-3.5 h-3.5"></i>
                    </button>
                    <button type="button" onclick="toggleFeedbackComments('${item.id}')" aria-expanded="${isCommentsOpen ? 'true' : 'false'}"
                      class="feedback-mini-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold transition ${
                        isCommentsOpen
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : 'bg-white hover:bg-blue-50 text-slate-600 hover:text-blue-700 border-slate-200'
                      }">
                      <i data-lucide="message-circle" class="w-3 h-3"></i>
                      <span>Bình luận${comments.length > 0 ? ` (${comments.length})` : ''}</span>
                    </button>
                  </div>
                  ${commentsBlockHtml}
                </div>
              </article>`;
          })
          .join('');

  wrap.innerHTML = `
    <div class="space-y-5">
      <!-- Top Row: Rating Summary (App Store / Google Play Hero) + Submit Form -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <!-- Rating Summary Card -->
        <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex flex-col justify-between gap-5">
          <div class="space-y-4">
            <div class="flex items-start gap-3">
              <div class="w-10 h-10 rounded-xl theme-accent-gradient flex items-center justify-center text-white shadow-xs shrink-0">
                <i data-lucide="star" class="w-5 h-5"></i>
              </div>
              <div class="min-w-0 flex items-center gap-2 flex-wrap">
                <h2 class="text-base sm:text-lg font-extrabold text-slate-900">Xếp hạng &amp; Đánh giá</h2>
                <span class="kano-help-tip">
                  <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả xếp hạng và đánh giá" aria-expanded="false">?</button>
                  <span class="kano-help-tip-popover" role="tooltip">Tổng hợp đánh giá thực tế từ cộng đồng sinh viên Kano.</span>
                </span>
              </div>
            </div>

            <div class="flex items-center gap-5 pt-1">
              <div class="text-center shrink-0 pr-4 border-r border-slate-200/80">
                <div class="text-4xl sm:text-5xl font-extrabold text-slate-900 tabular-nums leading-none">${avg}</div>
                <div class="inline-flex items-center gap-0.5 mt-2">${renderFeedbackStarIcons(Math.round(Number(avg)), 'w-4 h-4')}</div>
                <div class="text-xs font-semibold text-slate-500 mt-1.5 tabular-nums">${total} bài đánh giá</div>
              </div>
              <div class="flex-1 space-y-2 min-w-0">
                ${distBarsHtml}
              </div>
            </div>
          </div>

          <div class="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70 text-xs text-slate-600 leading-relaxed">
            <div class="font-bold text-slate-800 flex items-center gap-1.5 flex-wrap">
              <i data-lucide="shield-check" class="w-4 h-4 text-emerald-600 shrink-0"></i>
              <span>Đánh giá công khai &amp; minh bạch</span>
              <span class="kano-help-tip">
                <button type="button" class="kano-help-tip-btn" aria-label="Xem mô tả đánh giá công khai" aria-expanded="false">?</button>
                <span class="kano-help-tip-popover" role="tooltip">Mọi góp ý giúp hoàn thiện tốc độ, giao diện và tính năng học tập cho sinh viên mỗi tuần.</span>
              </span>
            </div>
          </div>
        </div>

        <!-- Submit Feedback Form -->
        <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-4">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-2.5">
              <i data-lucide="message-square-plus" class="w-5 h-5 text-blue-600 shrink-0"></i>
              <h3 class="text-base font-extrabold text-slate-900">Viết đánh giá của bạn</h3>
            </div>
            ${
              !isSignedIn
                ? `<button type="button" onclick="window.openAccountSyncModal && window.openAccountSyncModal()"
                    class="feedback-mini-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 text-[11px] font-bold transition">
                    <i data-lucide="log-in" class="w-3.5 h-3.5"></i>
                    <span>Đăng nhập Google</span>
                  </button>`
                : ''
            }
          </div>
          ${
            !isSignedIn
              ? `<div class="rounded-xl border border-blue-200/70 bg-blue-50/70 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-slate-700">
                   <div class="flex items-center gap-2 min-w-0">
                     <i data-lucide="shield-check" class="w-4 h-4 text-blue-600 shrink-0"></i>
                     <span>Bạn đang ở chế độ <strong>Dùng ngay</strong> — có thể xem tất cả đánh giá. Đăng nhập Google để gửi đánh giá, thích &amp; bình luận.</span>
                   </div>
                 </div>`
              : ''
          }

          <form onsubmit="submitUserFeedback(event)" class="space-y-4">
            <!-- 5-Star Rating Block -->
            <div class="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-center space-y-2">
              <div class="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Bạn đánh giá Kano Sinh Viên mấy sao?</div>
              <div id="feedbackStarGroup" role="radiogroup" aria-label="Đánh giá từ 1 đến 5 sao" class="inline-flex items-center justify-center gap-1 sm:gap-2">
                ${starButtonsHtml}
              </div>
              <div id="feedbackRatingSentiment" class="text-xs sm:text-sm text-slate-700 min-h-[1.25rem] flex items-center justify-center gap-1.5 flex-wrap"></div>
            </div>

            <!-- Category Selector -->
            <div class="space-y-1.5">
              <label class="block text-xs font-bold text-slate-700">Chủ đề phản hồi</label>
              <div id="feedbackCategoryGroup" class="flex flex-wrap gap-1.5">
                ${categoryButtonsHtml}
              </div>
            </div>

            <!-- Quick Tags -->
            <div class="space-y-1.5">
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
                class="theme-field w-full px-3.5 py-2.5 rounded-xl border text-sm leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition">${escapeHtml(feedbackDraft.message)}</textarea>
            </div>

            <!-- Author Name + Facebook-style Anonymous Toggle + Submit -->
            <div class="flex flex-col sm:flex-row sm:items-end gap-2.5">
              <div class="flex-1 min-w-0">
                <div class="flex items-center justify-between gap-2 mb-1">
                  <label for="feedbackAuthorInput" class="text-xs font-bold text-slate-700">
                    Tên hiển thị ${feedbackDraft.anonymous ? '<span class="text-indigo-600 font-bold">(Đang ẩn danh)</span>' : '<span class="font-normal text-slate-400">(tuỳ chọn)</span>'}
                  </label>
                  ${
                    feedbackDraft.anonymous
                      ? `<button type="button" onclick="shuffleFeedbackAnonymousName()" title="Đổi tên ẩn danh ngẫu nhiên khác"
                          class="feedback-mini-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10.5px] font-bold transition">
                          <i data-lucide="shuffle" class="w-3 h-3"></i>
                          <span>Đổi tên khác</span>
                        </button>`
                      : ''
                  }
                </div>
                <div class="flex items-center gap-2">
                  <input id="feedbackAuthorInput" type="text" maxlength="60" value="${escapeHtml(feedbackDraft.author)}"
                    ${feedbackDraft.anonymous ? 'readonly' : ''}
                    oninput="feedbackDraft.author = this.value"
                    placeholder="VD: Hòa Vương (để trống dùng tên mặc định)"
                    class="theme-field flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition ${feedbackDraft.anonymous ? 'opacity-85 cursor-default font-semibold' : ''}" />
                  <button type="button" onclick="toggleFeedbackAnonymousMode()"
                    aria-pressed="${feedbackDraft.anonymous ? 'true' : 'false'}"
                    title="Bật chế độ ẩn danh kiểu Facebook để gán tên ngẫu nhiên"
                    class="feedback-mini-btn min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition ${
                      feedbackDraft.anonymous
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }">
                    <i data-lucide="venetian-mask" class="w-4 h-4"></i>
                    <span>Ẩn danh</span>
                  </button>
                </div>
              </div>
              <button type="submit" id="feedbackSubmitBtn" ${isSignedIn && feedbackDraft.rating < 1 ? 'disabled' : ''}
                class="theme-accent-gradient min-h-[42px] px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-extrabold shadow-sm hover:brightness-105 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 transition shrink-0">
                <i data-lucide="${isSignedIn ? 'send' : 'log-in'}" class="w-4 h-4"></i>
                <span>${isSignedIn ? 'Gửi phản hồi' : 'Đăng nhập để gửi'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- Bottom Row: Full-width Google Play / App Store Community Reviews Feed -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-center gap-2">
            <i data-lucide="messages-square" class="w-4 h-4 text-blue-600"></i>
            <h3 class="text-sm sm:text-base font-extrabold text-slate-900">Phản hồi từ người dùng</h3>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 tabular-nums">${total}</span>
          </div>
          ${total > 0 ? `<div class="flex flex-wrap gap-1.5">${filterBtnsHtml}</div>` : ''}
        </div>
        ${
          feedbackCloudError === 'PERMISSION_DENIED' && isAdmin
            ? `<div class="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 space-y-2">
                 <p><strong>Firebase chưa cấp quyền đọc/ghi nhánh <code>app_feedback</code></strong> nên phản hồi chưa đồng bộ sang tài khoản khác.</p>
                 <button type="button" onclick="copyFeedbackFirebaseRules(this)" class="feedback-mini-btn px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition">
                   Sao chép Firebase Rules
                 </button>
               </div>`
            : ''
        }
        <div id="feedbackReviewsList" data-smart-scroll class="study-scroll overflow-y-auto pr-1 ${visibleEntries.length > 0 ? 'grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start' : ''}"
          style="max-height: clamp(340px, 46vh, 420px);">
          ${historyHtml}
        </div>
      </div>
    </div>
  `;

  syncFeedbackStarVisuals();
  if (typeof lucide !== 'undefined') lucide.createIcons();
  const nextList = document.getElementById('feedbackReviewsList');
  if (nextList && prevListScrollTop > 0) {
    nextList.scrollTop = prevListScrollTop;
  }
  if (typeof window !== 'undefined' && Math.abs(window.scrollY - prevWinScrollY) > 2) {
    window.scrollTo({ top: prevWinScrollY, behavior: 'instant' });
  }
}

function syncSidebarFeedbackRatingBadge() {
  const badge = document.getElementById('sidebarFeedbackBadge');
  if (!badge) return;
  const list = Array.isArray(feedbackEntries) ? feedbackEntries : [];
  if (list.length > 0) {
    const avg = (list.reduce((s, e) => s + (Number(e.rating) || 0), 0) / list.length).toFixed(1);
    badge.textContent = `★ ${avg}`;
    badge.title = `Đánh giá trung bình ${avg}/5 sao từ ${list.length} phản hồi`;
  } else {
    badge.textContent = '★ 5.0';
    badge.title = 'Gửi đánh giá đầu tiên cho Kano Sinh Viên';
  }
}

if (typeof document !== 'undefined') {
  const bootFeedbackSidebarBadge = () => {
    try {
      if (typeof loadFeedbackEntries === 'function' && (!Array.isArray(feedbackEntries) || feedbackEntries.length === 0)) {
        loadFeedbackEntries();
      }
      syncSidebarFeedbackRatingBadge();
      if (typeof initFeedbackCloudSync === 'function') initFeedbackCloudSync();
    } catch (_) {}
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootFeedbackSidebarBadge);
  } else {
    bootFeedbackSidebarBadge();
  }
}

loadFeedbackEntries();
