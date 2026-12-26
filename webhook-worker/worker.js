// ============================================================================
// KANO SINH VIÊN — ALL-IN-ONE BANK WEBHOOK + TELEGRAM ADMIN BOT (CF WORKER)
// Features:
//   1. SePay / Casso Webhook (POST /):
//      - Auto-activates Kano Pro (`KANOPROHK...` / `KANOPROTD...`)
//      - Auto-confirms Developer Donations (`KANODON...`)
//      - Logs ALL incoming & outgoing bank transfers to `bank_finance_feed`
//      - Instant Telegram alerts for Pro sales, underpaid/unknown orders,
//        donations, and large expenses (>= 200.000đ)
//   2. Telegram Bot Admin Commands (POST /telegram):
//      - /pro <uid|email> [lifetime|semester] -> Grant Kano Pro instantly
//      - /revoke <uid|email>                  -> Revoke Kano Pro
//      - /stats                               -> System & Pro stats
//      - /summary                             -> Today's finance summary
//      - /help                                -> Command list
//   3. Feedback Realtime Alert (POST /notify-feedback):
//      - Notifies Admin on Telegram when a student posts a new review/bug
//   4. Scheduled Cron Triggers (wrangler.toml):
//      - 07:00 VN (00:00 UTC): Morning greeting & today's classes/exams
//      - 21:00 VN (14:00 UTC): Daily Finance income/expense summary
// ============================================================================

const PRO_ORDER_REGEX = /\b(KANOPRO(?:HK|NH|TD)[A-Z0-9]{4,10})\b/i;
const DONATION_ORDER_REGEX = /\b(KANODON[A-Z0-9]{4,10})\b/i;
const DONATION_FRIENDLY_CODE_REGEX = /\bUNG\s*HO\s+KANO(?:\s+SINH\s+VIEN)?\s+([A-Z0-9]{6})\b/i;
const DONATION_MANUAL_TEXT_REGEX = /\bUNG\s*HO\s+KANO(?:\s+SINH\s+VIEN)?\b/i;
const SEMESTER_MS = 120 * 24 * 60 * 60 * 1000; // 4 months (120 days)
const PENDING_ORDER_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours for unpaid QR orders
const YEARLY_MS = 365 * 24 * 60 * 60 * 1000; // 12 months (365 days)
const LARGE_EXPENSE_ALERT_VND = 200000;
const DEFAULT_UPSTREAM_TIMEOUT_MS = 10000;

// Bounded per-isolate burst rate limiter (tuned for 100 CCU free-tier protection)
const burstRateBuckets = new Map();
function checkBurstRateLimit(bucketName, key, maxHits, windowMs) {
  const now = Date.now();
  const compositeKey = `${bucketName}:${key}`;
  if (burstRateBuckets.size > 4000) {
    for (const [k, entry] of burstRateBuckets) {
      if (now >= entry.resetAt) burstRateBuckets.delete(k);
    }
    if (burstRateBuckets.size > 4000) burstRateBuckets.clear();
  }
  const existing = burstRateBuckets.get(compositeKey);
  if (!existing || now >= existing.resetAt) {
    burstRateBuckets.set(compositeKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  existing.count += 1;
  if (existing.count > maxHits) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_UPSTREAM_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function stripViDiacritics(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (ch) => (ch === 'đ' ? 'd' : 'D'));
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, secure-token',
    },
  });
}

function escapeTgHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function fmtVnd(n) {
  return `${Math.round(Number(n) || 0).toLocaleString('vi-VN')}đ`;
}

// ============================================================================
// TELEGRAM HELPER
// ============================================================================
let cachedBotUsername = '';

async function getTelegramBotUsername(env) {
  if (cachedBotUsername) return cachedBotUsername;
  const token = String(env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token) return '';
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    const data = await resp.json();
    if (data?.ok && data?.result?.username) {
      cachedBotUsername = String(data.result.username);
      return cachedBotUsername;
    }
  } catch (_) {}
  return '';
}

async function sendTelegramMessage(env, htmlText, chatIdOverride = '') {
  const token = String(env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = String(chatIdOverride || env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chatId || !htmlText) return false;
  try {
    const resp = await fetchWithTimeout(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    }, 8000);
    return resp.ok;
  } catch (_) {
    return false;
  }
}

// ============================================================================
// FIREBASE AUTH (Cached Service Account OAuth2 JWT OR Legacy DB Secret)
// ============================================================================
function base64UrlEncode(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let str = '';
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function importPemPrivateKey(pem) {
  const cleaned = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return crypto.subtle.importKey(
    'pkcs8',
    bytes.buffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

let cachedOAuthToken = '';
let cachedOAuthExpiresAt = 0;

async function getFirebaseAuthQuery(env) {
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const nowMs = Date.now();
    if (cachedOAuthToken && nowMs < cachedOAuthExpiresAt - 60000) {
      return `access_token=${encodeURIComponent(cachedOAuthToken)}`;
    }
    const sa = JSON.parse(String(env.FIREBASE_SERVICE_ACCOUNT_JSON).replace(/^\uFEFF/, '').trim());
    const now = Math.floor(nowMs / 1000);
    const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claimSet = base64UrlEncode(
      JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email',
        aud: 'https://oauth2.googleapis.com/token',
        exp: now + 3600,
        iat: now,
      })
    );
    const unsignedJwt = `${header}.${claimSet}`;
    const key = await importPemPrivateKey(sa.private_key);
    const sig = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      key,
      new TextEncoder().encode(unsignedJwt)
    );
    const assertion = `${unsignedJwt}.${base64UrlEncode(sig)}`;

    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });
    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(`Firebase OAuth error: ${JSON.stringify(tokenData)}`);
    }
    cachedOAuthToken = tokenData.access_token;
    cachedOAuthExpiresAt = nowMs + (Number(tokenData.expires_in) || 3600) * 1000;
    return `access_token=${encodeURIComponent(cachedOAuthToken)}`;
  }

  if (env.FIREBASE_DB_SECRET) {
    return `auth=${encodeURIComponent(env.FIREBASE_DB_SECRET)}`;
  }

  throw new Error('Missing FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_DB_SECRET');
}

async function rtdbRequest(env, authQuery, path, method = 'GET', body = null) {
  const base = String(env.FIREBASE_RTDB_URL || '').replace(/\/+$/, '');
  const cleanPath = String(path || '').replace(/^\/+/, '');
  const url = `${base}/${cleanPath}.json?${authQuery}`;
  const resp = await fetchWithTimeout(url, {
    method,
    headers: body !== null ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== null ? JSON.stringify(body) : undefined,
  }, 10000);
  const text = await resp.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) {}
  if (!resp.ok) {
    throw new Error(`RTDB ${method} ${cleanPath} failed (${resp.status}): ${text}`);
  }
  return data;
}

// ============================================================================
// BANK WEBHOOK NORMALIZATION (Supports BOTH SePay and Casso)
// ============================================================================
function verifyWebhookSecret(request, env) {
  const expected = String(env.WEBHOOK_SECRET || '').trim();
  if (!expected) return false;

  const authHeader = String(request.headers.get('Authorization') || '').trim();
  if (authHeader.toLowerCase().startsWith('apikey ')) {
    if (authHeader.slice(7).trim() === expected) return true;
  }

  const cassoToken = String(request.headers.get('secure-token') || '').trim();
  if (cassoToken && cassoToken === expected) return true;

  return false;
}

function extractBankTransactions(payload) {
  const txs = [];
  if (!payload || typeof payload !== 'object') return txs;

  if (Array.isArray(payload.data)) {
    for (const item of payload.data) {
      const rawAmt = Number(item?.amount) || 0;
      if (rawAmt === 0) continue;
      txs.push({
        direction: rawAmt > 0 ? 'in' : 'out',
        amount: Math.abs(rawAmt),
        description: String(item?.description || '').trim(),
        bankRef: String(item?.tid || item?.id || '').trim(),
        gateway: String(item?.bankName || item?.bank_sub_acc_id || 'Ngân hàng').trim(),
        txDateRaw: String(item?.when || '').trim(),
      });
    }
    return txs;
  }

  const transferType = String(payload.transferType || 'in').toLowerCase();
  const rawAmt = Number(payload.transferAmount ?? payload.amount) || 0;
  if (rawAmt !== 0 && (transferType === 'in' || transferType === 'out')) {
    txs.push({
      direction: transferType === 'out' || rawAmt < 0 ? 'out' : 'in',
      amount: Math.abs(rawAmt),
      description: String(payload.content || payload.description || '').trim(),
      bankRef: String(payload.referenceCode || payload.id || '').trim(),
      gateway: String(payload.gateway || 'Ngân hàng').trim(),
      txDateRaw: String(payload.transactionDate || '').trim(),
    });
  }
  return txs;
}

function getVietnamDateStr(rawDateStr = '') {
  const m = String(rawDateStr || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const yyyy = vnNow.getUTCFullYear();
  const mm = String(vnNow.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(vnNow.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function guessFinanceCategory(description, direction) {
  const text = String(description || '').toLowerCase();
  if (/hoc phi|hutech|sach|giao trinh|tai lieu|khoa hoc|udemy|coursera|in an|photo|van phong pham|truong/i.test(text)) {
    return 'study';
  }
  if (/tra sua|cafe|ca phe|coffee|shopee|lazada|tiki|tiktok|cgv|lotte|xem phim|game|nap the|karaoke|nhau|lau|nuong|grabfood|shopeefood/i.test(text)) {
    return 'impulse';
  }
  if (/tiet kiem|du phong|kanopro|kanodon|ung ho|gui tiet kiem/i.test(text)) {
    return 'reserve';
  }
  return direction === 'in' ? 'reserve' : 'essential';
}

function buildSafeBankTxKey(tx, now) {
  const rawRef = String(tx.bankRef || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  if (rawRef) return `bk_${tx.direction}_${rawRef}`;
  const descHash = String(tx.description || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 16)
    .toLowerCase();
  return `bk_${tx.direction}_${tx.amount}_${descHash || 'tx'}_${Math.floor(now / 1000)}`;
}

async function logBankTransactionToFinanceFeed(env, authQuery, tx, now, labelOverride = '') {
  const txKey = buildSafeBankTxKey(tx, now);
  const cleanDesc = String(tx.description || '').replace(/\s+/g, ' ').trim();
  const fallbackTitle =
    tx.direction === 'in'
      ? `Nhận chuyển khoản (${tx.gateway || 'Ngân hàng'})`
      : `Chi chuyển khoản (${tx.gateway || 'Ngân hàng'})`;
  const title = (labelOverride || cleanDesc || fallbackTitle).slice(0, 72);
  const category = guessFinanceCategory(cleanDesc, tx.direction);
  const date = getVietnamDateStr(tx.txDateRaw);

  await rtdbRequest(env, authQuery, `bank_finance_feed/${txKey}`, 'PUT', {
    id: txKey,
    type: tx.direction === 'in' ? 'income' : 'expense',
    amount: tx.amount,
    title,
    description: cleanDesc.slice(0, 200),
    category,
    date,
    gateway: String(tx.gateway || 'Ngân hàng').slice(0, 40),
    bankRef: String(tx.bankRef || '').slice(0, 60),
    createdAt: now,
  });
  return { txKey, title, category, date };
}

function extractTransactionFromNotificationText(rawText, gatewayHint = '') {
  const text = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!text) return null;

  // Detect direction from explicit +/- or Vietnamese bank/wallet keywords
  let direction = '';
  const signedMatch = text.match(/([+-])\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,})\s*(?:vnd|vnđ|đ|d\b)?/i);
  let amount = 0;
  if (signedMatch) {
    direction = signedMatch[1] === '+' ? 'in' : 'out';
    amount = Number(signedMatch[2].replace(/[.,]/g, '')) || 0;
  } else {
    const amtMatch = text.match(/(?:so tien|số tiền|gd|giao dich|giao dịch|chuyen|chuyển|nhan|nhận|thanh toan|thanh toán|tru|trừ)?\s*[: ]*(\d{1,3}(?:[.,]\d{3})+|\d{4,})\s*(?:vnd|vnđ|đ|d\b)/i);
    if (amtMatch) {
      amount = Number(amtMatch[1].replace(/[.,]/g, '')) || 0;
    }
    if (/(?:nhan duoc|nhận được|cong|cộng|tien vao|tiền vào|\+|chuyen den|chuyển đến)/i.test(text)) {
      direction = 'in';
    } else if (/(?:tru|trừ|thanh toan|thanh toán|chuyen di|chuyển đi|rut|rút|chi|mua|-)/i.test(text)) {
      direction = 'out';
    }
  }
  if (!amount || amount <= 0) return null;
  if (!direction) direction = 'out';

  // Extract content/memo if present (e.g. "ND: ..." or "Noi dung: ...")
  const ndMatch = text.match(/(?:nd|noi dung|nội dung|loi nhan|lời nhắn)\s*[:\-]\s*(.+)$/i);
  const description = (ndMatch ? ndMatch[1] : text).trim().slice(0, 200);
  const gateway =
    String(gatewayHint || '').trim() ||
    (/momo/i.test(text)
      ? 'MoMo'
      : /zalopay/i.test(text)
      ? 'ZaloPay'
      : /vcb|vietcombank/i.test(text)
      ? 'Vietcombank'
      : /mb\s*bank|mbbank/i.test(text)
      ? 'MBBank'
      : /tcb|techcombank/i.test(text)
      ? 'Techcombank'
      : /acb/i.test(text)
      ? 'ACB'
      : /bidv/i.test(text)
      ? 'BIDV'
      : /tpbank/i.test(text)
      ? 'TPBank'
      : /vpbank/i.test(text)
      ? 'VPBank'
      : 'Thông báo ĐT');

  return {
    direction,
    amount,
    description,
    bankRef: '',
    gateway,
    txDateRaw: '',
  };
}

function extractMultiTenantBankTransactions(payload) {
  // 1. Standard SePay / Casso extractor first
  const standard = extractBankTransactions(payload);
  if (standard.length > 0) return standard;

  if (!payload || typeof payload !== 'object') return [];

  // 2. Simple Shortcut / MacroDroid JSON: { type: "in"|"out"|"income"|"expense", amount, content/title/description, gateway }
  const rawAmt = Number(String(payload.amount ?? payload.transferAmount ?? '').replace(/[.,\s]/g, '')) || 0;
  if (rawAmt !== 0) {
    const rawType = String(payload.type || payload.direction || payload.transferType || '').toLowerCase();
    const isOut = rawType === 'out' || rawType === 'expense' || rawType === 'chi' || rawAmt < 0;
    return [
      {
        direction: isOut ? 'out' : 'in',
        amount: Math.abs(rawAmt),
        description: String(payload.content || payload.title || payload.description || payload.note || '').trim(),
        bankRef: String(payload.referenceCode || payload.ref || payload.id || '').trim(),
        gateway: String(payload.gateway || payload.bank || payload.source || 'Shortcut').trim(),
        txDateRaw: String(payload.date || payload.transactionDate || '').trim(),
      },
    ];
  }

  // 3. Raw notification text from iOS Shortcut / Android MacroDroid: { text / message / notification }
  const rawNotif = payload.text || payload.message || payload.notification || payload.body || '';
  if (rawNotif) {
    const parsed = extractTransactionFromNotificationText(rawNotif, payload.gateway || payload.bank || payload.app || '');
    if (parsed) return [parsed];
  }

  return [];
}

function safeTokenCompare(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (!sa || sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

async function handleUserBankWebhookRequest(request, env, uid, token) {
  if (!/^[a-zA-Z0-9_-]{6,128}$/.test(uid) || !/^[a-zA-Z0-9_-]{12,128}$/.test(token)) {
    return jsonResponse({ ok: false, error: 'Invalid uid or token format' }, 400);
  }

  let payload;
  try {
    const contentType = String(request.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('application/json')) {
      payload = await request.json();
    } else {
      const textBody = await request.text();
      try {
        payload = JSON.parse(textBody);
      } catch (_) {
        payload = { text: textBody };
      }
    }
  } catch (_) {
    return jsonResponse({ ok: false, error: 'Invalid request body' }, 400);
  }

  try {
    const authQuery = await getFirebaseAuthQuery(env);
    const [cfg, adminVal, subVal] = await Promise.all([
      rtdbRequest(env, authQuery, `user_bank_configs/${uid}`, 'GET'),
      rtdbRequest(env, authQuery, `admins/${uid}`, 'GET').catch(() => false),
      rtdbRequest(env, authQuery, `subscriptions/${uid}`, 'GET').catch(() => null),
    ]);
    if (!cfg || typeof cfg !== 'object' || !cfg.webhookToken) {
      return jsonResponse({ ok: false, error: 'User bank webhook not configured' }, 401);
    }
    if (!safeTokenCompare(cfg.webhookToken, token)) {
      return jsonResponse({ ok: false, error: 'Invalid webhook token' }, 401);
    }
    const isAdmin = adminVal === true || adminVal === 'sub';
    const isPro =
      isAdmin ||
      Boolean(
        subVal &&
          subVal.tier === 'pro' &&
          subVal.active !== false &&
          (!subVal.expiresAt || Number(subVal.expiresAt) > Date.now())
      );
    if (!isPro) {
      return jsonResponse({ ok: false, error: 'Tính năng Tự ghi ngân hàng chỉ dành cho thành viên Kano Pro.' }, 403);
    }
    if (cfg.enabled === false) {
      return jsonResponse({ ok: false, error: 'User bank webhook is paused' }, 403);
    }

    const txs = extractMultiTenantBankTransactions(payload);
    if (txs.length === 0) {
      return jsonResponse({ ok: true, count: 0, message: 'No transaction detected in payload' }, 200);
    }

    const now = Date.now();
    const logged = [];
    for (let i = 0; i < txs.length; i++) {
      const tx = txs[i];
      const txKey = buildSafeBankTxKey(tx, now + i);
      const cleanDesc = String(tx.description || '').replace(/\s+/g, ' ').trim();
      const fallbackTitle =
        tx.direction === 'in'
          ? `Nhận tiền (${tx.gateway || 'Ngân hàng'})`
          : `Chi tiêu (${tx.gateway || 'Ngân hàng'})`;
      const title = (cleanDesc || fallbackTitle).slice(0, 80);
      const category = guessFinanceCategory(cleanDesc, tx.direction);
      const date = getVietnamDateStr(tx.txDateRaw);

      const record = {
        id: txKey,
        type: tx.direction === 'in' ? 'income' : 'expense',
        amount: Math.round(Number(tx.amount) || 0),
        title,
        description: cleanDesc.slice(0, 200),
        category,
        date,
        gateway: String(tx.gateway || 'Ngân hàng').slice(0, 40),
        bankRef: String(tx.bankRef || '').slice(0, 60),
        createdAt: now + i,
      };
      await rtdbRequest(env, authQuery, `user_bank_feeds/${uid}/${txKey}`, 'PUT', record);
      logged.push({ id: txKey, type: record.type, amount: record.amount, title: record.title, category: record.category, date: record.date });
    }

    return jsonResponse({ ok: true, count: logged.length, transactions: logged }, 200);
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err?.message || err) }, 500);
  }
}

async function pushPublicActivityEvent(env, authQuery, eventObj) {
  try {
    const now = Number(eventObj?.createdAt) || Date.now();
    const key = `act_${now}_${Math.random().toString(36).slice(2, 7)}`;
    await rtdbRequest(env, authQuery, `public_activity_feed/${key}`, 'PUT', {
      id: key,
      type: String(eventObj?.type || 'info'),
      icon: String(eventObj?.icon || '✨'),
      text: String(eventObj?.text || '').slice(0, 180),
      createdAt: now,
    });
  } catch (_) {}
}

// ============================================================================
// ORDER MATCHING + AUTO-ACTIVATION + TELEGRAM ALERTS
// ============================================================================
function runNonBlocking(ctx, promise) {
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(Promise.resolve(promise).catch(() => {}));
  } else {
    Promise.resolve(promise).catch(() => {});
  }
}

async function processTransaction(env, authQuery, tx, ctx = null) {
  const descUpper = String(tx.description || '').toUpperCase();
  const now = Date.now();

  // Outgoing transfers -> log to Admin's personal bank_finance_feed + alert if large expense
  if (tx.direction === 'out') {
    const logged = await logBankTransactionToFinanceFeed(env, authQuery, tx, now);
    if (tx.amount >= LARGE_EXPENSE_ALERT_VND) {
      runNonBlocking(
        ctx,
        sendTelegramMessage(
          env,
          `💸 <b>CHI TIÊU LỚN TỰ ĐỘNG GHI</b>\n` +
            `• Số tiền: <b>-${escapeTgHtml(fmtVnd(tx.amount))}</b>\n` +
            `• Nội dung: ${escapeTgHtml(logged.title)}\n` +
            `• Ngân hàng: ${escapeTgHtml(tx.gateway)}\n` +
            `• Đã tự động đồng bộ vào tab Tài chính Kano.`
        )
      );
    }
    return { type: 'finance_expense', financeTxId: logged.txKey, amount: tx.amount, status: 'logged' };
  }

  // 1. Incoming: Kano Pro Order (`KANOPROHK...` or `KANOPROTD...`)
  const proMatch = descUpper.match(PRO_ORDER_REGEX);
  if (proMatch) {
    const orderCode = proMatch[1];
    const order = await rtdbRequest(env, authQuery, `payment_orders/${orderCode}`, 'GET');
    if (!order || !order.uid) {
      const logged = await logBankTransactionToFinanceFeed(env, authQuery, tx, now, `Kano Pro · ${orderCode}`);
      await sendTelegramMessage(
        env,
        `⚠️ <b>NHẬN TIỀN CÓ MÃ KANO PRO NHƯNG KHÔNG THẤY ĐƠN</b>\n` +
          `• Mã: <code>${escapeTgHtml(orderCode)}</code>\n` +
          `• Số tiền: <b>+${escapeTgHtml(fmtVnd(tx.amount))}</b>\n` +
          `• Nội dung: ${escapeTgHtml(tx.description)}\n` +
          `👉 Dùng lệnh <code>/pro &lt;email_hoặc_uid&gt; lifetime</code> nếu cần kích hoạt tay.`
      );
      return { type: 'pro', orderCode, financeTxId: logged.txKey, status: 'order_not_found' };
    }
    if (order.status === 'paid') {
      return { type: 'pro', orderCode, status: 'already_paid' };
    }
    const expectedAmount = Number(order.amount) || 0;
    if (expectedAmount > 0 && tx.amount < expectedAmount) {
      await Promise.all([
        rtdbRequest(env, authQuery, `payment_orders/${orderCode}`, 'PATCH', {
          status: 'underpaid',
          paidAmount: tx.amount,
          bankRef: tx.bankRef,
          updatedAt: now,
        }),
        logBankTransactionToFinanceFeed(env, authQuery, tx, now, `Kano Pro (thiếu) · ${orderCode}`),
        sendTelegramMessage(
          env,
          `⚠️ <b>ĐƠN KANO PRO CHUYỂN THIẾU TIỀN</b>\n` +
            `• Mã đơn: <code>${escapeTgHtml(orderCode)}</code>\n` +
            `• Tài khoản: ${escapeTgHtml(order.email || order.uid)}\n` +
            `• Đã nhận: <b>${escapeTgHtml(fmtVnd(tx.amount))}</b> / Cần: <b>${escapeTgHtml(fmtVnd(expectedAmount))}</b>\n` +
            `👉 Nếu muốn duyệt luôn: <code>/pro ${escapeTgHtml(order.uid)} ${order.planId || 'lifetime'}</code>`
        ),
      ]);
      return { type: 'pro', orderCode, status: 'underpaid', expectedAmount, paidAmount: tx.amount };
    }

    const planId =
      order.planId === 'semester'
        ? 'semester'
        : order.planId === 'yearly'
        ? 'yearly'
        : 'lifetime';
    const planLabel =
      planId === 'semester'
        ? 'Học kỳ (4 tháng)'
        : planId === 'yearly'
        ? 'Năm học (12 tháng)'
        : 'Trọn đời';
    const expiresAt =
      planId === 'semester'
        ? now + SEMESTER_MS
        : planId === 'yearly'
        ? now + YEARLY_MS
        : 0;

    const existingSub = await rtdbRequest(env, authQuery, `subscriptions/${order.uid}`, 'GET').catch(() => null);
    const isUpgradingOldPlan = Boolean(existingSub && existingSub.active && existingSub.planId && existingSub.planId !== planId);
    const oldOrderCode = existingSub && existingSub.orderCode && existingSub.orderCode !== orderCode ? String(existingSub.orderCode) : '';

    const writeOps = [
      // Replace subscription completely with the new higher plan (old plan is overwritten/removed)
      rtdbRequest(env, authQuery, `subscriptions/${order.uid}`, 'PUT', {
        tier: 'pro',
        active: true,
        planId,
        expiresAt,
        orderCode,
        paidAmount: tx.amount,
        bankRef: tx.bankRef,
        paidAt: now,
      }),
      rtdbRequest(env, authQuery, `payment_orders/${orderCode}`, 'PATCH', {
        status: 'paid',
        paidAmount: tx.amount,
        bankRef: tx.bankRef,
        paidAt: now,
      }),
      logBankTransactionToFinanceFeed(env, authQuery, tx, now, `Kano Pro (${planLabel}) · ${orderCode}`),
      pushPublicActivityEvent(env, authQuery, {
        type: 'pro',
        icon: '👑',
        text: isUpgradingOldPlan
          ? `Một thành viên vừa nâng cấp lên Kano Pro (${planLabel})!`
          : `Một sinh viên vừa kích hoạt Kano Pro (${planLabel}) — Chào mừng thành viên Pro mới!`,
        createdAt: now,
      }),
    ];
    // Delete old payment_orders record when upgrading to a new plan
    if (oldOrderCode) {
      writeOps.push(rtdbRequest(env, authQuery, `payment_orders/${oldOrderCode}`, 'DELETE').catch(() => {}));
    }
    await Promise.all(writeOps);
    runNonBlocking(
      ctx,
      sendTelegramMessage(
        env,
        `${isUpgradingOldPlan ? '⬆️ <b>NÂNG CẤP KANO PRO — ĐÃ THAY THẾ GÓI CŨ!</b>' : '🎉 <b>ĐƠN KANO PRO MỚI — ĐÃ KÍCH HOẠT TỰ ĐỘNG!</b>'}\n` +
          `• Gói mới: <b>${escapeTgHtml(planLabel)}</b>\n` +
          `• Số tiền: <b>+${escapeTgHtml(fmtVnd(tx.amount))}</b>\n` +
          `• Tài khoản: ${escapeTgHtml(order.displayName || '')} (${escapeTgHtml(order.email || order.uid)})\n` +
          `• Mã đơn: <code>${escapeTgHtml(orderCode)}</code>`
      )
    );

    return { type: 'pro', orderCode, uid: order.uid, planId, status: 'activated' };
  }

  // 2. Incoming: Developer Donation (`Ung ho Kano Sinh Vien <6-char>` or legacy `KANODON...`)
  const descNormalized = stripViDiacritics(tx.description || '').toUpperCase().replace(/\s+/g, ' ').trim();
  let matchedDonationCode = '';
  let existingDonation = null;

  const legacyDonMatch = descUpper.match(DONATION_ORDER_REGEX);
  if (legacyDonMatch) {
    matchedDonationCode = legacyDonMatch[1];
    existingDonation = await rtdbRequest(env, authQuery, `donation_orders/${matchedDonationCode}`, 'GET');
  } else {
    const friendlyMatch = descNormalized.match(DONATION_FRIENDLY_CODE_REGEX);
    if (friendlyMatch) {
      const tok = friendlyMatch[1];
      const candidateCode = `KANODON${tok}`;
      const candidateOrder = await rtdbRequest(env, authQuery, `donation_orders/${candidateCode}`, 'GET');
      if (candidateOrder || /\d/.test(tok)) {
        matchedDonationCode = candidateCode;
        existingDonation = candidateOrder;
      }
    }
  }

  if (matchedDonationCode) {
    // Only skip if SePay is retrying the exact same bankRef transaction; allow repeat donations using the same saved QR/code!
    if (
      existingDonation &&
      existingDonation.status === 'paid' &&
      tx.bankRef &&
      existingDonation.bankRef === tx.bankRef
    ) {
      return { type: 'donation', orderCode: matchedDonationCode, status: 'already_paid' };
    }
    const prevCount = Number(existingDonation?.paymentCount) || (existingDonation?.status === 'paid' ? 1 : 0);
    const paymentCount = prevCount + 1;
    const prevTotal = Number(existingDonation?.totalPaidAmount) || Number(existingDonation?.paidAmount) || 0;
    const totalPaidAmount = prevTotal + tx.amount;
    const shortToken = matchedDonationCode.replace(/^KANODON/i, '');
    await Promise.all([
      rtdbRequest(env, authQuery, `donation_orders/${matchedDonationCode}`, 'PATCH', {
        orderCode: matchedDonationCode,
        status: 'paid',
        paidAmount: tx.amount,
        totalPaidAmount,
        paymentCount,
        bankRef: tx.bankRef,
        paidAt: now,
      }),
      logBankTransactionToFinanceFeed(env, authQuery, tx, now, `Ủng hộ Kano · ${shortToken}`),
      pushPublicActivityEvent(env, authQuery, {
        type: 'donate',
        icon: '💖',
        text: `Một nhà hảo tâm vừa ủng hộ +${fmtVnd(tx.amount)} cho Kano Sinh Viên — Cảm ơn rất nhiều!`,
        createdAt: now,
      }),
    ]);
    runNonBlocking(
      ctx,
      sendTelegramMessage(
        env,
        `💖 <b>ỦNG HỘ KANO SINH VIÊN MỚI${paymentCount > 1 ? ` (LẦN #${paymentCount})` : ''}!</b>\n` +
          `• Số tiền: <b>+${escapeTgHtml(fmtVnd(tx.amount))}</b>\n` +
          `• Nội dung: <code>${escapeTgHtml(tx.description || `Ung ho Kano Sinh Vien ${shortToken}`)}</code>\n` +
          `• Ngân hàng: ${escapeTgHtml(tx.gateway || 'Ngân hàng')}\n` +
          `• Đã tự động gửi lời cảm ơn &amp; hiệu ứng trên web Kano.`
      )
    );
    return { type: 'donation', orderCode: matchedDonationCode, paidAmount: tx.amount, paymentCount, status: 'confirmed' };
  }

  // 2b. Incoming: Manual Developer Donation (`Ung ho kano sinh vien` / `Ung ho kano` without QR code)
  if (DONATION_MANUAL_TEXT_REGEX.test(descNormalized)) {
    const cleanDesc = String(tx.description || '').replace(/\s+/g, ' ').trim();
    const [logged] = await Promise.all([
      logBankTransactionToFinanceFeed(
        env,
        authQuery,
        tx,
        now,
        cleanDesc ? `Ủng hộ Kano · ${cleanDesc}` : 'Ủng hộ Kano Sinh Viên'
      ),
      pushPublicActivityEvent(env, authQuery, {
        type: 'donate',
        icon: '💖',
        text: `Một nhà hảo tâm vừa ủng hộ +${fmtVnd(tx.amount)} cho Kano Sinh Viên — Cảm ơn rất nhiều!`,
        createdAt: now,
      }),
    ]);
    runNonBlocking(
      ctx,
      sendTelegramMessage(
        env,
        `💖 <b>ỦNG HỘ KANO SINH VIÊN MỚI!</b>\n` +
          `• Số tiền: <b>+${escapeTgHtml(fmtVnd(tx.amount))}</b>\n` +
          `• Nội dung: <code>${escapeTgHtml(cleanDesc || 'Ung ho Kano Sinh Vien')}</code>\n` +
          `• Ngân hàng: ${escapeTgHtml(tx.gateway || 'Ngân hàng')}\n` +
          `• <i>Chuyển khoản tự ghi nội dung — đã tự động lưu vào tab Tài chính Kano.</i>`
      )
    );
    return { type: 'donation_manual', financeTxId: logged.txKey, paidAmount: tx.amount, status: 'notified' };
  }

  // 3. Other incoming transfer -> log to Admin's personal bank_finance_feed
  const logged = await logBankTransactionToFinanceFeed(env, authQuery, tx, now);
  return { type: 'finance_income', financeTxId: logged.txKey, amount: tx.amount, status: 'logged' };
}

// ============================================================================
// TELEGRAM BOT ADMIN COMMANDS (POST /telegram)
// ============================================================================
async function resolveUidFromQuery(env, authQuery, query) {
  const q = String(query || '').trim();
  if (!q) return null;
  if (!q.includes('@')) return { uid: q, email: '' };
  const dir = await rtdbRequest(env, authQuery, 'user_directory', 'GET');
  if (dir && typeof dir === 'object') {
    const lower = q.toLowerCase();
    for (const [uid, info] of Object.entries(dir)) {
      if (String(info?.email || '').toLowerCase() === lower) {
        return { uid, email: info.email, name: info.displayName || '' };
      }
    }
  }
  return null;
}

async function buildDailyFinanceSummaryHtml(env, authQuery, targetDate = getVietnamDateStr()) {
  const feed = await rtdbRequest(env, authQuery, 'bank_finance_feed', 'GET');
  let income = 0;
  let expense = 0;
  const todayList = [];
  if (feed && typeof feed === 'object') {
    for (const item of Object.values(feed)) {
      if (!item || item.date !== targetDate) continue;
      const amt = Number(item.amount) || 0;
      if (item.type === 'income') income += amt;
      else expense += amt;
      todayList.push(item);
    }
  }
  todayList.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  const net = income - expense;
  const topLines = todayList
    .slice(0, 6)
    .map((t) => `  • ${t.type === 'income' ? '+' : '-'}${fmtVnd(t.amount)} — ${escapeTgHtml(t.title)}`)
    .join('\n');

  return (
    `📊 <b>TỔNG KẾT TÀI CHÍNH NGÀY ${escapeTgHtml(targetDate)}</b>\n` +
    `• Tổng thu: <b>+${escapeTgHtml(fmtVnd(income))}</b>\n` +
    `• Tổng chi: <b>-${escapeTgHtml(fmtVnd(expense))}</b>\n` +
    `• Chênh lệch: <b>${net >= 0 ? '+' : '-'}${escapeTgHtml(fmtVnd(Math.abs(net)))}</b>\n` +
    `• Số giao dịch: <b>${todayList.length}</b>` +
    (topLines ? `\n\n<b>Gần nhất:</b>\n${topLines}` : '\n\nHôm nay chưa có biến động ngân hàng nào.')
  );
}

function getVietnamDateParts(offsetDays = 0) {
  const vnDate = new Date(Date.now() + 7 * 60 * 60 * 1000 + offsetDays * 86400000);
  const yyyy = vnDate.getUTCFullYear();
  const mm = String(vnDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(vnDate.getUTCDate()).padStart(2, '0');
  const jsDay = vnDate.getUTCDay(); // 0=Sun..6=Sat
  const vnDayNum = jsDay === 0 ? 8 : jsDay + 1; // 2=T2..8=CN
  const vnDayName = vnDayNum === 8 ? 'Chủ nhật' : `Thứ ${vnDayNum}`;
  // Compute Monday ISO string for week-scoped timetable lookup
  const diffToMon = jsDay === 0 ? -6 : 1 - jsDay;
  const monDate = new Date(vnDate.getTime() + diffToMon * 86400000);
  const monIso = `${monDate.getUTCFullYear()}-${String(monDate.getUTCMonth() + 1).padStart(2, '0')}-${String(monDate.getUTCDate()).padStart(2, '0')}`;
  return {
    iso: `${yyyy}-${mm}-${dd}`,
    ddMm: `${dd}/${mm}`,
    ddMmYyyy: `${dd}/${mm}/${yyyy}`,
    vnDayNum,
    vnDayName,
    monIso,
  };
}

function parseJsonFieldSafe(val) {
  if (!val) return null;
  if (typeof val === 'string') {
    try { return JSON.parse(val); } catch (_) { return null; }
  }
  return typeof val === 'object' ? val : null;
}

function extractUserClassesForDay(storage, dayParts) {
  const classes = [];
  const rawWeeks = parseJsonFieldSafe(storage?.kano_sv_timetable_weeks_v1);
  let list = [];
  if (rawWeeks && typeof rawWeeks === 'object' && Array.isArray(rawWeeks[dayParts.monIso])) {
    list = rawWeeks[dayParts.monIso];
  } else {
    const rawTkb = parseJsonFieldSafe(storage?.kano_sv_timetable_v1);
    if (Array.isArray(rawTkb)) list = rawTkb;
  }
  for (const c of list) {
    if (Number(c?.day) === dayParts.vnDayNum && c?.subject) {
      classes.push({
        subject: String(c.subject).trim(),
        start: String(c.start || '').trim(),
        end: String(c.end || '').trim(),
        room: String(c.room || '').trim(),
      });
    }
  }
  classes.sort((a, b) => a.start.localeCompare(b.start));
  return classes;
}

function extractUserExamsForDate(storage, dayParts) {
  const exams = [];
  const rawExams = parseJsonFieldSafe(storage?.kano_sv_exams_v1);
  const sems = rawExams?.semesters || {};
  for (const sem of Object.values(sems)) {
    for (const row of sem?.rows || []) {
      const dStr = String(row?.examDate || '');
      if (dStr.includes(dayParts.ddMmYyyy) || dStr.includes(dayParts.iso)) {
        exams.push({
          code: String(row.code || '').trim(),
          name: String(row.name || row.code || 'Môn thi').trim(),
          startTime: String(row.startTime || '').trim(),
          room: String(row.room || '').trim(),
          format: String(row.format || '').trim(),
        });
      }
    }
  }
  exams.sort((a, b) => a.startTime.localeCompare(b.startTime));
  return exams;
}

function buildStudentScheduleMessage(storage, offsetDays = 1) {
  const day = getVietnamDateParts(offsetDays);
  const labelPrefix = offsetDays === 0 ? 'LỊCH HÔM NAY' : 'LỊCH NGÀY MAI';
  const classes = extractUserClassesForDay(storage, day);
  const exams = extractUserExamsForDate(storage, day);

  if (classes.length === 0 && exams.length === 0) {
    return (
      `📅 <b>${labelPrefix} (${day.vnDayName} · ${day.ddMm})</b>\n` +
      `Không có lịch học hay lịch thi cố định trên Kano. Nghỉ ngơi hoặc tự học thoải mái nhé!`
    );
  }

  const lines = [];
  for (const ex of exams) {
    lines.push(
      `📝 <b>THI: ${escapeTgHtml(ex.name)}</b> · ${escapeTgHtml(ex.startTime || '?')}${ex.room ? ` · Phòng ${escapeTgHtml(ex.room)}` : ''}`
    );
  }

  let hasMorning = false;
  let hasAfternoon = false;
  for (const c of classes) {
    const startHour = Number(String(c.start || '').split(':')[0]) || 0;
    if (startHour > 0 && startHour < 12) hasMorning = true;
    if (startHour >= 12) hasAfternoon = true;
    const timeStr = c.start && c.end ? `${c.start}–${c.end}` : c.start || '';
    lines.push(
      `🏫 <b>${escapeTgHtml(c.subject)}</b>${timeStr ? ` (${escapeTgHtml(timeStr)})` : ''}${c.room ? ` · Phòng ${escapeTgHtml(c.room)}` : ''}`
    );
  }

  let footer = '';
  if (classes.length > 0 && hasMorning && !hasAfternoon) footer = '\n✨ <i>Buổi chiều nghỉ.</i>';
  else if (classes.length > 0 && !hasMorning && hasAfternoon) footer = '\n✨ <i>Buổi sáng nghỉ.</i>';

  return `📅 <b>${labelPrefix} (${day.vnDayName} · ${day.ddMm})</b>\n${lines.slice(0, 12).join('\n')}${footer}`;
}

async function runNightlyTkbReminders(env, authQuery) {
  const links = await rtdbRequest(env, authQuery, 'telegram_links', 'GET');
  if (!links || typeof links !== 'object') return 0;
  let sentCount = 0;
  for (const [uid, link] of Object.entries(links)) {
    if (!link || !link.chatId || link.enabled === false || link.nightlyTkb === false) continue;
    try {
      const userData = await rtdbRequest(env, authQuery, `users/${uid}`, 'GET');
      const storage = userData?.storage || userData || {};
      const msg = buildStudentScheduleMessage(storage, 1);
      const ok = await sendTelegramMessage(env, msg, link.chatId);
      if (ok) sentCount += 1;
    } catch (_) {}
  }
  return sentCount;
}

function parseTimeToVnMinutes(timeStr) {
  const m = String(timeStr || '').match(/(\d{1,2})\s*[:hH]\s*(\d{2})/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return hh * 60 + mm;
}

async function runExamOneHourReminders(env, authQuery) {
  const links = await rtdbRequest(env, authQuery, 'telegram_links', 'GET');
  if (!links || typeof links !== 'object') return 0;

  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const nowMinutes = vnNow.getUTCHours() * 60 + vnNow.getUTCMinutes();
  const today = getVietnamDateParts(0);
  let sentCount = 0;

  for (const [uid, link] of Object.entries(links)) {
    if (!link || !link.chatId || link.enabled === false || link.exam1h === false) continue;
    try {
      const userData = await rtdbRequest(env, authQuery, `users/${uid}`, 'GET');
      const storage = userData?.storage || userData || {};
      const todayExams = extractUserExamsForDate(storage, today);
      if (!todayExams.length) continue;

      const sentKeys = link.sentExamKeys && typeof link.sentExamKeys === 'object' ? link.sentExamKeys : {};
      for (const ex of todayExams) {
        const examMins = parseTimeToVnMinutes(ex.startTime);
        if (examMins === null) continue;
        const minsLeft = examMins - nowMinutes;
        // Fire when exam is 45 to 75 minutes away
        if (minsLeft < 45 || minsLeft > 75) continue;
        const safeKey = `${today.iso}_${String(ex.code || ex.name).replace(/[^a-zA-Z0-9]/g, '').slice(0, 20)}_${examMins}`;
        if (sentKeys[safeKey]) continue;

        const alertHtml =
          `⏰ <b>SẮP ĐẾN GIỜ THI (CÒN ~${minsLeft} PHÚT)!</b>\n` +
          `• Môn thi: <b>${escapeTgHtml(ex.name)}</b>\n` +
          `• Giờ thi: <b>${escapeTgHtml(ex.startTime)}</b> (${today.ddMm})\n` +
          (ex.room ? `• Phòng thi: <b>${escapeTgHtml(ex.room)}</b>\n` : '') +
          (ex.format ? `• Hình thức: ${escapeTgHtml(ex.format)}\n` : '') +
          `\nKiểm tra thẻ sinh viên & dụng cụ làm bài ngay nhé. Chúc bạn thi thật tốt! 💪`;

        const ok = await sendTelegramMessage(env, alertHtml, link.chatId);
        if (ok) {
          sentCount += 1;
          await rtdbRequest(env, authQuery, `telegram_links/${uid}/sentExamKeys/${safeKey}`, 'PUT', Date.now());
        }
      }
    } catch (_) {}
  }
  return sentCount;
}

async function findUidByTelegramChatId(env, authQuery, chatId) {
  const links = await rtdbRequest(env, authQuery, 'telegram_links', 'GET');
  if (!links || typeof links !== 'object') return '';
  const target = String(chatId);
  for (const [uid, link] of Object.entries(links)) {
    if (link && String(link.chatId) === target) return uid;
  }
  return '';
}

async function buildMorningScheduleHtml(env, authQuery) {
  let adminUid = String(env.ADMIN_UID || '').trim();
  if (!adminUid) {
    const admins = await rtdbRequest(env, authQuery, 'admins', 'GET');
    if (admins && typeof admins === 'object') {
      adminUid = Object.keys(admins).find((k) => admins[k] === true) || '';
    }
  }
  if (!adminUid) {
    const today = getVietnamDateParts(0);
    return `☀️ <b>Chào buổi sáng (${escapeTgHtml(today.iso)})!</b>\nChúc bạn một ngày học tập & làm việc thật hiệu quả với Kano Sinh Viên!`;
  }
  const userData = await rtdbRequest(env, authQuery, `users/${adminUid}`, 'GET');
  const storage = userData?.storage || userData || {};
  return `☀️ <b>CHÀO BUỔI SÁNG!</b>\n\n${buildStudentScheduleMessage(storage, 0)}`;
}

async function resolveTelegramUserUid(env, authQuery, senderChatId, isOwnerAdmin) {
  const linked = await findUidByTelegramChatId(env, authQuery, senderChatId);
  if (linked) return linked;
  if (isOwnerAdmin) {
    let adminUid = String(env.ADMIN_UID || '').trim();
    if (!adminUid) {
      const admins = await rtdbRequest(env, authQuery, 'admins', 'GET').catch(() => null);
      if (admins && typeof admins === 'object') {
        adminUid = Object.keys(admins).find((k) => admins[k] === true) || '';
      }
    }
    return adminUid;
  }
  return '';
}

function buildSnapshotFromFirebaseStorage(storage, mode, extraText = '') {
  const today = getVietnamDateParts(0);
  const tomorrow = getVietnamDateParts(1);

  if (mode === 'dayplan') {
    return `Bạn là Chuyên gia lập lịch sinh hoạt 24 giờ cho sinh viên đại học Việt Nam trong ứng dụng Kano Sinh Viên.
Dựa trên dữ liệu đầu vào ("date", "classes" = lịch học TKB, "exams" = lịch thi, "tasks" = công việc Kanban), hãy lập kế hoạch trọn vẹn 24 giờ từ "00:00" đến "23:59".

CHỈ TRẢ VỀ DUY NHẤT 1 OBJECT JSON HỢP LỆ (KHÔNG markdown \`\`\`, KHÔNG giải thích ngoài JSON) theo ĐÚNG cấu trúc sau:
{
  "summary": "Tóm tắt ngắn 1 câu mục tiêu ngày này",
  "slots": [
    { "start": "00:00", "end": "06:30", "name": "Ngủ & phục hồi năng lượng", "category": "sleep" },
    { "start": "06:30", "end": "07:30", "name": "Vệ sinh cá nhân & ăn sáng", "category": "meal" },
    { "start": "07:30", "end": "11:30", "name": "Học trên lớp / Tự học trọng tâm", "category": "study" },
    { "start": "11:30", "end": "13:30", "name": "Ăn trưa & nghỉ trưa", "category": "meal" },
    { "start": "13:30", "end": "17:00", "name": "Làm bài tập & công việc ưu tiên", "category": "work" },
    { "start": "17:00", "end": "18:00", "name": "Thể dục / đi bộ thư giãn", "category": "exercise" },
    { "start": "18:00", "end": "19:30", "name": "Ăn tối & sinh hoạt cá nhân", "category": "meal" },
    { "start": "19:30", "end": "22:00", "name": "Ôn tập kiến thức buổi tối", "category": "study" },
    { "start": "22:00", "end": "23:00", "name": "Thư giãn & chuẩn bị ngày mai", "category": "relax" },
    { "start": "23:00", "end": "23:59", "name": "Đi ngủ đúng giờ", "category": "sleep" }
  ]
}

QUY TẮC BẮT BUỘC (VI PHẠM SẼ BỊ TỪ CHỐI):
1. Mảng "slots" BẮT BUỘC có từ 8 đến 12 phần tử, mỗi phần tử BẮT BUỘC có đủ 4 khóa: "start", "end", "name", "category".
2. Định dạng giờ BẮT BUỘC là "HH:MM" (24 giờ). Phần tử đầu bắt đầu từ "00:00", phần tử cuối BẮT BUỘC kết thúc ở "23:59" (TUYỆT ĐỐI KHÔNG ghi "00:00" hay "24:00" ở "end").
3. Các khung giờ nối tiếp nhau (end của mục trước <= start của mục sau), luôn có start < end.
4. Nếu có lịch học trong "classes" hoặc lịch thi trong "exams", PHẢI giữ nguyên đúng khung giờ đó và xếp các khung tự học/Kanban/ăn ngủ xung quanh.
5. "category" CHỈ chọn 1 trong: "sleep", "study", "class", "work", "exercise", "meal", "relax", "personal", "other".`;
  }

  if (mode === 'quiz') {
    return `Bạn là trợ lý thiết kế bài tập trắc nghiệm tương tác chuẩn học thuật.
Dựa trên chủ đề trong "topic", số câu trong "count" (mặc định 8, tối đa 25), độ khó "difficulty" ("easier" | "same" | "harder") và trọng tâm "focus" ("all" | "weak", nếu có "weakNotes" hãy xoáy sâu vào các lỗi sai đó), hãy tạo bộ câu hỏi trắc nghiệm 4 lựa chọn A/B/C/D chất lượng cao (ngôn ngữ khớp với chủ đề, giải thích & gợi ý bằng tiếng Việt ngắn gọn).
CHỈ TRẢ VỀ JSON HỢP LỆ theo đúng cấu trúc:
{
  "title": "Tiêu đề ngắn gọn cho bộ bài tập",
  "questions": [
    {
      "question": "Nội dung câu hỏi rõ ràng",
      "options": ["Lựa chọn A", "Lựa chọn B", "Lựa chọn C", "Lựa chọn D"],
      "answer": 0,
      "hint": "Gợi ý ngắn giúp người học tự suy luận (không lộ thẳng đáp án)",
      "explanation": "Giải thích ngắn gọn 1-2 câu tại sao đáp án đó đúng"
    }
  ]
}
Yêu cầu: answer là số nguyên 0..3 ứng với vị trí đáp án đúng trong options.`;
  }
  if (mode === 'exam_pdf') {
    return `Bạn là giảng viên đại học chuyên biên soạn đề thi trắc nghiệm bám sát giáo trình.
Nhiệm vụ: Đọc kỹ nội dung bookText (hoặc các ảnh tài liệu đính kèm) và tạo đúng số lượng câu hỏi trắc nghiệm 4 đáp án (A/B/C/D) chất lượng cao.

QUY TẮC NGÔN NGỮ & MÔN NGOẠI NGỮ (BẮT BUỘC TUÂN THỦ):
1. Nếu tài liệu là Tiếng Anh / Ngữ pháp Tiếng Anh (Grammar, Vocabulary, Reading, bài tập điền từ, chia động từ, Present perfect continuous, Present passive, Second conditional, Verb + object + verb...):
   - BẮT BUỘC viết câu hỏi (question) và cả 4 lựa chọn (options) bằng TIẾNG ANH để kiểm tra đúng cấu trúc ngữ pháp / từ vựng (dạng điền vào chỗ trống "____", chia động từ, chọn câu đúng ngữ pháp, nhận diện động từ không dùng tiếp diễn như believe/know/love/need/want...).
   - TUYỆT ĐỐI KHÔNG dịch đề tiếng Anh sang tiếng Việt và KHÔNG biến câu ví dụ ngữ pháp thành câu hỏi kiến thức đời sống/giao tiếp tiếng Việt (ví dụ: KHÔNG hỏi "Bánh empanada được làm như thế nào?" hay "Bạn đã làm gì để cải thiện tiếng Anh?", mà phải hỏi dạng "How long ____ you ____ (study) English?" hoặc "Empanadas ____ in oil.").
   - BỎ QUA các mục thảo luận mở không có đáp án cố định như Speaking, Pair work, Group work, Class activity, Keep talking! Chỉ tập trung vào Grammar rules, bảng ghi nhớ (Remember...), công thức và bài tập điền từ/chọn đáp án.
   - Phần "hint" và "explanation" viết bằng tiếng Việt ngắn gọn, giải thích rõ công thức ngữ pháp và dấu hiệu nhận biết.
2. Nếu tài liệu là môn học tiếng Việt: viết toàn bộ question, options, hint, explanation bằng tiếng Việt chuẩn chính tả.

QUY TẮC CHÍNH TẢ & ĐỊNH DẠNG:
- Viết thẳng nội dung câu hỏi vào "question", TUYỆT ĐỐI KHÔNG thêm tiền tố thừa như "Câu hỏi trắc nghiệm:" hoặc "Câu 1:".
- Nếu văn bản trích xuất từ PDF bị lỗi font/nhân đôi nguyên âm có dấu (ví dụ: "Áánh Húi", "Chaập"), BẮT BUỘC tự sửa về chính tả tiếng Việt chuẩn trước khi viết đề.
- Nếu snapshot có mảng "avoidQuestions", TUYỆT ĐỐI không hỏi trùng câu hỏi hoặc trùng ý với các câu đã có.

CHỈ TRẢ VỀ JSON HỢP LỆ theo đúng cấu trúc:
{
  "questions": [
    {
      "question": "Nội dung câu hỏi trực tiếp (tiếng Anh nếu là tài liệu Grammar/Tiếng Anh, tiếng Việt nếu là tài liệu tiếng Việt)",
      "options": ["Lựa chọn A", "Lựa chọn B", "Lựa chọn C", "Lựa chọn D"],
      "answer": 0,
      "hint": "Gợi ý ngắn bằng tiếng Việt giúp người học tự suy luận (không lộ đáp án)",
      "explanation": "Giải thích ngắn gọn bằng tiếng Việt tại sao đáp án đúng (1-2 câu)",
      "page": 1,
      "chapter": "Tên chương / chủ điểm ngữ pháp tương ứng",
      "quote": "Trích dẫn ngắn nguyên văn từ tài liệu (tối đa 160 ký tự)"
    }
  ]
}
Yêu cầu: answer là số nguyên 0..3 tương ứng vị trí đáp án đúng trong mảng options (luôn đủ 4 lựa chọn khác nhau, không lặp nội dung).`;
  }
  if (mode === 'flashcards') {
    return `Bạn là Chuyên gia thiết kế bộ Flashcard Active Recall của Kano Sinh Viên.
Dựa trên ĐÚNG chủ đề trong "topic" và số lượng thẻ trong "count" (mặc định 5, tối đa 12), hãy tạo bộ thẻ ghi nhớ 2 mặt (Flashcard) chất lượng cao và trả về DUY NHẤT một JSON hợp lệ (không markdown, không văn bản ngoài JSON):
{
  "title": "Tiêu đề hấp dẫn, ngắn gọn cho bộ Flashcard đúng chủ đề",
  "cards": [
    {
      "front": "Câu hỏi, thuật ngữ hoặc khái niệm ở mặt trước (ngắn gọn, rõ ràng)",
      "hint": "Gợi ý ngắn giúp tự nhớ lại trước khi lật thẻ (không lộ đáp án)",
      "back": "Đáp án chính xác, súc tích ở mặt sau (1-2 câu)",
      "explanation": "Giải thích ngắn hoặc ví dụ đời thường giúp nhớ sâu (1-2 câu)"
    }
  ]
}
Quy tắc BẮT BUỘC:
- 100% thẻ PHẢI bám sát ĐÚNG chủ đề "topic".
- Mỗi thẻ ngắn gọn, sắc nét, đi thẳng trọng tâm để sinh viên học thuộc nhanh.
- Viết tiếng Việt tự nhiên (nếu chủ đề tiếng Anh như Four Corners / IELTS / TOEIC thì mặt trước là từ vựng/câu hỏi tiếng Anh, mặt sau là nghĩa + cách dùng tiếng Việt kèm ví dụ).`;
  }

  if (mode === 'study') {
    const rawLogs = parseJsonFieldSafe(storage?.kano_sv_study_logs_v1);
    const typed = String(extraText || '').trim().slice(0, 1000);
    if (typed) return { today: today.iso, focusTopic: typed };
    const existing = Array.isArray(rawLogs) ? rawLogs.slice(0, 5).map((s) => `${s.subject || ''}: ${s.topic || ''}`.trim()) : [];
    return { today: today.iso, existingStudyTopics: existing };
  }

  if (mode === 'finance') {
    const fin = parseJsonFieldSafe(storage?.kano_sv_finance_v1) || { monthlyBudget: 3500000, transactions: [] };
    const txs = Array.isArray(fin.transactions) ? fin.transactions : [];
    let totalIncome = 0;
    let totalExpense = 0;
    const byCategory = {};
    for (const t of txs) {
      const amt = Number(t?.amount) || 0;
      if (t?.type === 'income') totalIncome += amt;
      else {
        totalExpense += amt;
        const c = String(t?.category || 'other');
        byCategory[c] = (byCategory[c] || 0) + amt;
      }
    }
    const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const daysInMonth = new Date(Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth() + 1, 0)).getUTCDate();
    return {
      today: today.iso,
      monthlyBudget: Number(fin.monthlyBudget) || 3500000,
      totalIncome,
      totalExpense,
      balance: totalIncome - totalExpense,
      daysLeftInMonth: Math.max(1, daysInMonth - vnNow.getUTCDate() + 1),
      byCategory,
      recentTransactions: txs.slice(0, 12).map((t) => ({ type: t.type, amount: t.amount, title: String(t.title || '').slice(0, 50), date: t.date || '' })),
    };
  }

  if (mode === 'kanban') {
    const list = parseJsonFieldSafe(storage?.kano_sv_tasks_v1) || [];
    const hoursByCat = { must: 0, perf: 0, attr: 0, indiff: 0, rev: 0 };
    if (Array.isArray(list)) {
      for (const t of list) {
        if (t && hoursByCat[t.category] !== undefined) hoursByCat[t.category] += Number(t.hours) || 0;
      }
    }
    return {
      today: today.iso,
      rawBrainDump: extraText.slice(0, 1000),
      weeklyBudgetHours: 35,
      totalPlannedHours: Object.values(hoursByCat).reduce((a, b) => a + b, 0),
      hoursByCat,
    };
  }

  if (mode === 'dailylog') {
    const rawDaily = parseJsonFieldSafe(storage?.kano_sv_daily_logs_v1) || {};
    const plans = (Array.isArray(rawDaily.plans) ? rawDaily.plans : []).filter((p) => p?.date === today.iso).slice(0, 12);
    const actuals = (Array.isArray(rawDaily.actuals) ? rawDaily.actuals : []).filter((a) => a?.date === today.iso).slice(0, 12);
    return {
      date: today.iso,
      tomorrowDate: tomorrow.iso,
      plannedCount: plans.length,
      actualCount: actuals.length,
      plans: plans.map((p) => ({ title: String(p.title || '').slice(0, 50), category: p.category || '' })),
      actuals: actuals.map((a) => ({ title: String(a.title || '').slice(0, 50), category: a.category || '' })),
    };
  }

  if (mode === 'jobs') {
    return `Bạn là Chuyên gia AI Bóc tách & Kiểm định Tin Tuyển Dụng Sinh Viên trong ứng dụng Kano Sinh Viên (Việt Nam).
Đầu vào là JSON gồm:
- "rawText": nội dung tin tuyển dụng phi cấu trúc (bài đăng Facebook/Zalo, tin rao vặt, mô tả JD...).
- "sourceHint": gợi ý tầng nguồn (1..4 hoặc rỗng).
- "studentArea": khu vực / trường học sinh viên ưu tiên (nếu có).
- "freeSlots": các khung giờ trống trong 7 ngày tới từ Thời khóa biểu của sinh viên (nếu có).

Hãy phân tích sâu văn bản phi cấu trúc và trả về DUY NHẤT một JSON hợp lệ (không markdown, không giải thích ngoài JSON):
{
  "title": "Tên vị trí việc làm chuẩn hóa (VD: Nhân viên phục vụ quán cà phê / Thực tập sinh Marketing)",
  "employer": "Tên quán / cửa hàng / công ty / trung tâm (hoặc 'Chưa nêu rõ')",
  "tier": 1,
  "tierLabel": "Tầng 1 · Facebook/Zalo | Tầng 2 · Sàn việc làm | Tầng 3 · Thực tập/Kỹ năng | Tầng 4 · Trường/Chuỗi chính thống",
  "jobType": "Part-time | Thời vụ | Gia sư | Thực tập (Intern) | Freelance | Full-time",
  "salaryText": "Mức lương chuẩn hóa (VD: 25.000đ – 28.000đ/giờ hoặc 4–5 triệu/tháng, hoặc 'Thỏa thuận / Không nêu rõ')",
  "location": "Khu vực / Quận / Địa chỉ rút gọn (hoặc 'Chưa nêu rõ')",
  "shifts": "Ca làm việc trích xuất được (VD: Ca sáng 7h–12h, tối 17h–22h, linh hoạt theo lịch học)",
  "contact": "SĐT / Zalo / Email / Link ứng tuyển rút gọn (hoặc 'Nhắn tin trực tiếp')",
  "requirements": ["Yêu cầu ngắn 1", "Yêu cầu ngắn 2"],
  "safetyScore": 82,
  "safetyLevel": "safe | caution | danger",
  "scamFlags": [
    { "severity": "high | medium | info", "title": "Dấu hiệu cần chú ý", "detail": "Giải thích cụ thể vì sao đáng ngờ hoặc cần xác minh" }
  ],
  "scheduleFit": {
    "fitLevel": "good | partial | conflict | unknown",
    "summary": "Đánh giá ngắn gọn độ phù hợp ca làm với khung giờ trống TKB của sinh viên (1-2 câu)"
  },
  "actionChecklist": ["Bước kiểm tra/ứng tuyển an toàn 1", "Bước 2", "Bước 3"]
}
Quy tắc kiểm định lừa đảo bắt buộc:
- Đánh safetyLevel = "danger" (safetyScore <= 35) nếu có dấu hiệu: việc nhẹ lương cao bất thường, yêu cầu đóng phí đồng phục/cọc/thẻ nhân viên, giữ CCCD/CMND gốc, ctv đánh đơn/nạp tiền, đa cấp, mập mờ mô tả nhưng hứa thu nhập khủng.
- Đánh safetyLevel = "caution" (36–69) nếu thiếu tên quán/địa chỉ cụ thể, thiếu mức lương rõ ràng, hoặc đăng ở nhóm Facebook/Zalo chưa kiểm chứng.
- Đánh safetyLevel = "safe" (70–100) nếu thông tin rõ ràng, minh bạch lương/địa chỉ/ca làm, hoặc từ kênh chính thống Trường/chuỗi F&B/sàn uy tín.
- Trả lời hoàn toàn bằng tiếng Việt rõ ràng, thực tế cho sinh viên.`;
  }

  if (mode === 'health') {
    const h = parseJsonFieldSafe(storage?.kano_sv_health_v1) || {};
    const dayLog = (h.logs && h.logs[today.iso]) || {};
    return { today: today.iso, todayLog: dayLog };
  }

  // Default: 'academic'
  const targetGpa = parseFloat(extraText) || 3.2;
  const rawGrades = parseJsonFieldSafe(storage?.kano_sv_grades_v1) || {};
  const pendingCourses = [];
  let currentCumGpa = null;
  let currentCumCredits = 0;
  for (const sem of Object.values(rawGrades?.semesters || {})) {
    if (currentCumGpa === null && sem?.summary?.gpaCum4) currentCumGpa = parseFloat(sem.summary.gpaCum4);
    if (!currentCumCredits && sem?.summary?.creditsCum) currentCumCredits = parseInt(sem.summary.creditsCum, 10) || 0;
    for (const r of sem?.rows || []) {
      const stc = parseInt(r.credits, 10) || 0;
      if ((r.tk4 === '' || Number.isNaN(parseFloat(r.tk4))) && stc > 0 && r.name) {
        pendingCourses.push({ name: String(r.name).slice(0, 60), credits: stc, pctKt: r.pctKt || '', pctThi: r.pctThi || '', kt1: r.kt1 || '', kt2: r.kt2 || '' });
      }
    }
  }
  const upcomingExams = [];
  for (let d = 0; d <= 14; d++) {
    const dp = getVietnamDateParts(d);
    for (const ex of extractUserExamsForDate(storage, dp)) {
      upcomingExams.push({ name: ex.name, examDate: dp.ddMmYyyy, startTime: ex.startTime, format: ex.format });
    }
  }
  const freeSlots = [];
  for (let d = 0; d < 5; d++) {
    const dp = getVietnamDateParts(d);
    const cls = extractUserClassesForDay(storage, dp);
    freeSlots.push({ dayLabel: `${dp.vnDayName} (${dp.ddMm})`, date: dp.iso, busyCount: cls.length });
  }
  return { today: today.iso, targetGpa, currentCumGpa, currentCumCredits, pendingCourses: pendingCourses.slice(0, 10), upcomingExams: upcomingExams.slice(0, 10), freeSlots };
}

function formatAiResultForTelegram(mode, r, quota) {
  const lines = [];
  if (r?.headline) lines.push(`✨ <b>${escapeTgHtml(r.headline)}</b>`);

  if (mode === 'dayplan') {
    return `Bạn là Chuyên gia lập lịch sinh hoạt 24 giờ cho sinh viên đại học Việt Nam trong ứng dụng Kano Sinh Viên.
Dựa trên dữ liệu đầu vào ("date", "classes" = lịch học TKB, "exams" = lịch thi, "tasks" = công việc Kanban), hãy lập kế hoạch trọn vẹn 24 giờ từ "00:00" đến "23:59".

CHỈ TRẢ VỀ DUY NHẤT 1 OBJECT JSON HỢP LỆ (KHÔNG markdown \`\`\`, KHÔNG giải thích ngoài JSON) theo ĐÚNG cấu trúc sau:
{
  "summary": "Tóm tắt ngắn 1 câu mục tiêu ngày này",
  "slots": [
    { "start": "00:00", "end": "06:30", "name": "Ngủ & phục hồi năng lượng", "category": "sleep" },
    { "start": "06:30", "end": "07:30", "name": "Vệ sinh cá nhân & ăn sáng", "category": "meal" },
    { "start": "07:30", "end": "11:30", "name": "Học trên lớp / Tự học trọng tâm", "category": "study" },
    { "start": "11:30", "end": "13:30", "name": "Ăn trưa & nghỉ trưa", "category": "meal" },
    { "start": "13:30", "end": "17:00", "name": "Làm bài tập & công việc ưu tiên", "category": "work" },
    { "start": "17:00", "end": "18:00", "name": "Thể dục / đi bộ thư giãn", "category": "exercise" },
    { "start": "18:00", "end": "19:30", "name": "Ăn tối & sinh hoạt cá nhân", "category": "meal" },
    { "start": "19:30", "end": "22:00", "name": "Ôn tập kiến thức buổi tối", "category": "study" },
    { "start": "22:00", "end": "23:00", "name": "Thư giãn & chuẩn bị ngày mai", "category": "relax" },
    { "start": "23:00", "end": "23:59", "name": "Đi ngủ đúng giờ", "category": "sleep" }
  ]
}

QUY TẮC BẮT BUỘC (VI PHẠM SẼ BỊ TỪ CHỐI):
1. Mảng "slots" BẮT BUỘC có từ 8 đến 12 phần tử, mỗi phần tử BẮT BUỘC có đủ 4 khóa: "start", "end", "name", "category".
2. Định dạng giờ BẮT BUỘC là "HH:MM" (24 giờ). Phần tử đầu bắt đầu từ "00:00", phần tử cuối BẮT BUỘC kết thúc ở "23:59" (TUYỆT ĐỐI KHÔNG ghi "00:00" hay "24:00" ở "end").
3. Các khung giờ nối tiếp nhau (end của mục trước <= start của mục sau), luôn có start < end.
4. Nếu có lịch học trong "classes" hoặc lịch thi trong "exams", PHẢI giữ nguyên đúng khung giờ đó và xếp các khung tự học/Kanban/ăn ngủ xung quanh.
5. "category" CHỈ chọn 1 trong: "sleep", "study", "class", "work", "exercise", "meal", "relax", "personal", "other".`;
  }

  if (mode === 'quiz') {
    return `Bạn là trợ lý thiết kế bài tập trắc nghiệm tương tác chuẩn học thuật.
Dựa trên chủ đề trong "topic", số câu trong "count" (mặc định 8, tối đa 25), độ khó "difficulty" ("easier" | "same" | "harder") và trọng tâm "focus" ("all" | "weak", nếu có "weakNotes" hãy xoáy sâu vào các lỗi sai đó), hãy tạo bộ câu hỏi trắc nghiệm 4 lựa chọn A/B/C/D chất lượng cao (ngôn ngữ khớp với chủ đề, giải thích & gợi ý bằng tiếng Việt ngắn gọn).
CHỈ TRẢ VỀ JSON HỢP LỆ theo đúng cấu trúc:
{
  "title": "Tiêu đề ngắn gọn cho bộ bài tập",
  "questions": [
    {
      "question": "Nội dung câu hỏi rõ ràng",
      "options": ["Lựa chọn A", "Lựa chọn B", "Lựa chọn C", "Lựa chọn D"],
      "answer": 0,
      "hint": "Gợi ý ngắn giúp người học tự suy luận (không lộ thẳng đáp án)",
      "explanation": "Giải thích ngắn gọn 1-2 câu tại sao đáp án đó đúng"
    }
  ]
}
Yêu cầu: answer là số nguyên 0..3 ứng với vị trí đáp án đúng trong options.`;
  }
  if (mode === 'exam_pdf') {
    return `Bạn là giảng viên đại học chuyên biên soạn đề thi trắc nghiệm bám sát giáo trình.
Nhiệm vụ: Đọc kỹ nội dung bookText (hoặc các ảnh tài liệu đính kèm) và tạo đúng số lượng câu hỏi trắc nghiệm 4 đáp án (A/B/C/D) chất lượng cao.

QUY TẮC NGÔN NGỮ & MÔN NGOẠI NGỮ (BẮT BUỘC TUÂN THỦ):
1. Nếu tài liệu là Tiếng Anh / Ngữ pháp Tiếng Anh (Grammar, Vocabulary, Reading, bài tập điền từ, chia động từ, Present perfect continuous, Present passive, Second conditional, Verb + object + verb...):
   - BẮT BUỘC viết câu hỏi (question) và cả 4 lựa chọn (options) bằng TIẾNG ANH để kiểm tra đúng cấu trúc ngữ pháp / từ vựng (dạng điền vào chỗ trống "____", chia động từ, chọn câu đúng ngữ pháp, nhận diện động từ không dùng tiếp diễn như believe/know/love/need/want...).
   - TUYỆT ĐỐI KHÔNG dịch đề tiếng Anh sang tiếng Việt và KHÔNG biến câu ví dụ ngữ pháp thành câu hỏi kiến thức đời sống/giao tiếp tiếng Việt (ví dụ: KHÔNG hỏi "Bánh empanada được làm như thế nào?" hay "Bạn đã làm gì để cải thiện tiếng Anh?", mà phải hỏi dạng "How long ____ you ____ (study) English?" hoặc "Empanadas ____ in oil.").
   - BỎ QUA các mục thảo luận mở không có đáp án cố định như Speaking, Pair work, Group work, Class activity, Keep talking! Chỉ tập trung vào Grammar rules, bảng ghi nhớ (Remember...), công thức và bài tập điền từ/chọn đáp án.
   - Phần "hint" và "explanation" viết bằng tiếng Việt ngắn gọn, giải thích rõ công thức ngữ pháp và dấu hiệu nhận biết.
2. Nếu tài liệu là môn học tiếng Việt: viết toàn bộ question, options, hint, explanation bằng tiếng Việt chuẩn chính tả.

QUY TẮC CHÍNH TẢ & ĐỊNH DẠNG:
- Viết thẳng nội dung câu hỏi vào "question", TUYỆT ĐỐI KHÔNG thêm tiền tố thừa như "Câu hỏi trắc nghiệm:" hoặc "Câu 1:".
- Nếu văn bản trích xuất từ PDF bị lỗi font/nhân đôi nguyên âm có dấu (ví dụ: "Áánh Húi", "Chaập"), BẮT BUỘC tự sửa về chính tả tiếng Việt chuẩn trước khi viết đề.
- Nếu snapshot có mảng "avoidQuestions", TUYỆT ĐỐI không hỏi trùng câu hỏi hoặc trùng ý với các câu đã có.

CHỈ TRẢ VỀ JSON HỢP LỆ theo đúng cấu trúc:
{
  "questions": [
    {
      "question": "Nội dung câu hỏi trực tiếp (tiếng Anh nếu là tài liệu Grammar/Tiếng Anh, tiếng Việt nếu là tài liệu tiếng Việt)",
      "options": ["Lựa chọn A", "Lựa chọn B", "Lựa chọn C", "Lựa chọn D"],
      "answer": 0,
      "hint": "Gợi ý ngắn bằng tiếng Việt giúp người học tự suy luận (không lộ đáp án)",
      "explanation": "Giải thích ngắn gọn bằng tiếng Việt tại sao đáp án đúng (1-2 câu)",
      "page": 1,
      "chapter": "Tên chương / chủ điểm ngữ pháp tương ứng",
      "quote": "Trích dẫn ngắn nguyên văn từ tài liệu (tối đa 160 ký tự)"
    }
  ]
}
Yêu cầu: answer là số nguyên 0..3 tương ứng vị trí đáp án đúng trong mảng options (luôn đủ 4 lựa chọn khác nhau, không lặp nội dung).`;
  }
  if (mode === 'flashcards') {
    return `Bạn là Chuyên gia thiết kế bộ Flashcard Active Recall của Kano Sinh Viên.
Dựa trên ĐÚNG chủ đề trong "topic" và số lượng thẻ trong "count" (mặc định 5, tối đa 12), hãy tạo bộ thẻ ghi nhớ 2 mặt (Flashcard) chất lượng cao và trả về DUY NHẤT một JSON hợp lệ (không markdown, không văn bản ngoài JSON):
{
  "title": "Tiêu đề hấp dẫn, ngắn gọn cho bộ Flashcard đúng chủ đề",
  "cards": [
    {
      "front": "Câu hỏi, thuật ngữ hoặc khái niệm ở mặt trước (ngắn gọn, rõ ràng)",
      "hint": "Gợi ý ngắn giúp tự nhớ lại trước khi lật thẻ (không lộ đáp án)",
      "back": "Đáp án chính xác, súc tích ở mặt sau (1-2 câu)",
      "explanation": "Giải thích ngắn hoặc ví dụ đời thường giúp nhớ sâu (1-2 câu)"
    }
  ]
}
Quy tắc BẮT BUỘC:
- 100% thẻ PHẢI bám sát ĐÚNG chủ đề "topic".
- Mỗi thẻ ngắn gọn, sắc nét, đi thẳng trọng tâm để sinh viên học thuộc nhanh.
- Viết tiếng Việt tự nhiên (nếu chủ đề tiếng Anh như Four Corners / IELTS / TOEIC thì mặt trước là từ vựng/câu hỏi tiếng Anh, mặt sau là nghĩa + cách dùng tiếng Việt kèm ví dụ).`;
  }

  if (mode === 'study') {
    if (r?.feynmanTip) lines.push(`\n🎯 <b>Mẹo Feynman:</b> ${escapeTgHtml(r.feynmanTip)}`);
    for (const c of (Array.isArray(r?.flashcards) ? r.flashcards : []).slice(0, 4)) {
      lines.push(`\n❓ <b>${escapeTgHtml(c.question)}</b>\n👉 ${escapeTgHtml(c.answer)}`);
    }
  } else if (mode === 'finance') {
    if (r?.safeDailySpend) lines.push(`\n💰 <b>Chi an toàn/ngày:</b> <b>${escapeTgHtml(r.safeDailySpend)}</b>`);
    for (const w of (Array.isArray(r?.warnings) ? r.warnings : []).slice(0, 3)) {
      lines.push(`\n⚠️ <b>${escapeTgHtml(w.title)}</b>: ${escapeTgHtml(w.detail)}`);
    }
    for (const s of (Array.isArray(r?.actionSteps) ? r.actionSteps : []).slice(0, 3)) {
      lines.push(`• <b>${escapeTgHtml(s.title)}</b>${s.savingEstimate ? ` (${escapeTgHtml(s.savingEstimate)})` : ''}: ${escapeTgHtml(s.advice)}`);
    }
  } else if (mode === 'kanban') {
    if (r?.ratioFeedback) lines.push(`\n📊 ${escapeTgHtml(r.ratioFeedback)}`);
    const tagMap = { must: '🔴 Sống còn', perf: '🔵 Tích lũy', attr: '🟢 Đột phá' };
    for (const t of (Array.isArray(r?.generatedTasks) ? r.generatedTasks : []).slice(0, 6)) {
      lines.push(`• [${tagMap[t.category] || '🔴 Sống còn'} · ${t.hours || 1.5}h] <b>${escapeTgHtml(t.title)}</b>`);
    }
  } else if (mode === 'dailylog') {
    if (r?.peakWindow) lines.push(`\n🔥 <b>Khung giờ vàng:</b> ${escapeTgHtml(r.peakWindow)}`);
    if (r?.distractionAlert) lines.push(`⚠️ <b>Trôi thời gian:</b> ${escapeTgHtml(r.distractionAlert)}`);
    for (const s of (Array.isArray(r?.tomorrowSuggestions) ? r.tomorrowSuggestions : []).slice(0, 4)) {
      lines.push(`• <b>${escapeTgHtml(s.start)}–${escapeTgHtml(s.end)}</b>: ${escapeTgHtml(s.title)}`);
    }
  } else if (mode === 'health') {
    if (r?.statusLevel) lines.push(`\n🩺 <b>Trạng thái:</b> <b>${escapeTgHtml(r.statusLevel)}</b>`);
    for (const w of (Array.isArray(r?.riskAlerts) ? r.riskAlerts : []).slice(0, 3)) {
      lines.push(`⚠️ <b>${escapeTgHtml(w.title)}</b>: ${escapeTgHtml(w.detail)}`);
    }
    for (const h of (Array.isArray(r?.microHabits) ? r.microHabits : []).slice(0, 3)) {
      lines.push(`🌱 <b>${escapeTgHtml(h.title)}</b>${h.timing ? ` (${escapeTgHtml(h.timing)})` : ''}: ${escapeTgHtml(h.impact)}`);
    }
  } else {
    for (const w of (Array.isArray(r?.examWarnings) ? r.examWarnings : []).slice(0, 3)) {
      lines.push(`\n⚠️ <b>${escapeTgHtml(w.title)}</b>: ${escapeTgHtml(w.detail)}`);
    }
    for (const g of (Array.isArray(r?.gpaStrategy) ? r.gpaStrategy : []).slice(0, 4)) {
      lines.push(`• <b>${escapeTgHtml(g.course)}</b>${g.minFinalScore ? ` → cần <b>${escapeTgHtml(g.minFinalScore)}</b>` : ''}: ${escapeTgHtml(g.advice)}`);
    }
    for (const p of (Array.isArray(r?.studyPlan) ? r.studyPlan : []).slice(0, 4)) {
      lines.push(`🗓️ <b>${escapeTgHtml(p.dayLabel)} ${escapeTgHtml(p.start)}–${escapeTgHtml(p.end)}</b>: ${escapeTgHtml(p.taskTitle || p.subject)}`);
    }
  }

  if (Array.isArray(r?.quickTips) && r.quickTips.length) {
    lines.push(`\n💡 ${escapeTgHtml(r.quickTips[0])}`);
  }
  if (quota) {
    lines.push(`\n<i>Còn ${quota.remaining}/${quota.limit} lượt AI tuần này · Mở web Kano để thêm 1 chạm vào Kanban/Lịch ôn!</i>`);
  }
  return lines.join('\n').slice(0, 3900);
}

async function handleTelegramAiCommand(env, authQuery, senderChatId, isOwnerAdmin, mode, extraText) {
  const uid = await resolveTelegramUserUid(env, authQuery, senderChatId, isOwnerAdmin);
  if (!uid) {
    await sendTelegramMessage(env, 'Bạn cần kết nối tài khoản Kano Sinh Viên trước (mở web Kano → 🔔 Nhắc việc thông minh → Kết nối Telegram).', senderChatId);
    return;
  }

  const weekKey = getIsoWeekKeyVn();
  const [isAdminVal, subVal, usedVal, aiConfig, userData] = await Promise.all([
    rtdbRequest(env, authQuery, `admins/${uid}`, 'GET').catch(() => false),
    rtdbRequest(env, authQuery, `subscriptions/${uid}`, 'GET').catch(() => null),
    rtdbRequest(env, authQuery, `ai_usage/${uid}/${weekKey}`, 'GET').catch(() => 0),
    loadAiRuntimeConfig(env, authQuery),
    rtdbRequest(env, authQuery, `users/${uid}`, 'GET').catch(() => null),
  ]);

  const isAdmin = isAdminVal === true || isAdminVal === 'sub' || isOwnerAdmin;
  const isPro = isAdmin || Boolean(subVal && subVal.tier === 'pro' && subVal.active !== false && (!subVal.expiresAt || Number(subVal.expiresAt) > Date.now()));
  const limit = isAdmin ? 999 : isPro ? aiConfig.proWeeklyLimit : aiConfig.freeWeeklyLimit;
  const used = Math.max(0, Number(usedVal) || 0);

  if (!isAdmin && used >= limit) {
    await sendTelegramMessage(
      env,
      `⏳ Bạn đã dùng hết <b>${limit}/${limit}</b> lượt AI tuần này. Nâng cấp <b>Kano Pro</b> trên web để mở khóa ${aiConfig.proWeeklyLimit} lượt/tuần nhé!`,
      senderChatId
    );
    return;
  }

  await sendTelegramMessage(env, '⏳ <i>Trợ lý AI Kano đang phân tích dữ liệu của bạn...</i>', senderChatId);

  try {
    const storage = userData?.storage || userData || {};
    const snapshot = buildSnapshotFromFirebaseStorage(storage, mode, extraText);
    const modeKeys = await loadAiModeKeys(env, authQuery);
    const { result } = await callGeminiAdvisor(env, snapshot, mode, aiConfig, modeKeys?.[mode] || '', modeKeys);
    const nextUsed = used + 1;
    await rtdbRequest(env, authQuery, `ai_usage/${uid}/${weekKey}`, 'PUT', nextUsed).catch(() => {});
    const reply = formatAiResultForTelegram(mode, result, { used: nextUsed, limit, remaining: Math.max(0, limit - nextUsed) });
    await sendTelegramMessage(env, reply, senderChatId);
  } catch (err) {
    const rawMsg = String(err?.message || err);
    if (/4006|neurons|daily free allocation|resource_exhausted|quota exceeded/i.test(rawMsg)) {
      await sendTelegramMessage(env, '⏳ Trợ lý AI hôm nay đã đạt giới hạn miễn phí trong ngày — hệ thống sẽ tự mở lại lúc <b>07:00 sáng mai</b>!', senderChatId);
    } else {
      await sendTelegramMessage(env, `❌ Không thể phân tích AI lúc này: <code>${escapeTgHtml(rawMsg.slice(0, 180))}</code>`, senderChatId);
    }
  }
}

async function handleTelegramUpdate(request, env) {
  let update;
  try {
    update = await request.json();
  } catch (_) {
    return jsonResponse({ ok: true });
  }
  const msg = update?.message;
  if (!msg || !msg.text) return jsonResponse({ ok: true });

  const senderChatId = String(msg.chat?.id || '');
  const adminChatId = String(env.TELEGRAM_CHAT_ID || '').trim();
  const isOwnerAdmin = Boolean(adminChatId && senderChatId === adminChatId);

  const parts = String(msg.text || '').trim().split(/\s+/);
  const cmd = String(parts[0] || '').toLowerCase().split('@')[0];
  const arg1 = String(parts[1] || '').trim();

  try {
    const authQuery = await getFirebaseAuthQuery(env);

    // 1. Deep-link student connection: /start link_<uid>
    if (cmd === '/start' && arg1.startsWith('link_')) {
      const uid = arg1.slice(5).trim();
      if (!/^[a-zA-Z0-9_-]{8,64}$/.test(uid)) {
        await sendTelegramMessage(env, '❌ Liên kết kết nối không hợp lệ. Vui lòng bấm lại nút Kết nối Telegram từ web Kano Sinh Viên.', senderChatId);
        return jsonResponse({ ok: true });
      }
      await rtdbRequest(env, authQuery, `telegram_links/${uid}`, 'PATCH', {
        chatId: senderChatId,
        username: String(msg.from?.username || '').slice(0, 60),
        firstName: String(msg.from?.first_name || '').slice(0, 60),
        enabled: true,
        nightlyTkb: true,
        exam1h: true,
        linkedAt: Date.now(),
      });
      await sendTelegramMessage(
        env,
        `✅ <b>Kết nối Kano Sinh Viên thành công!</b>\n\n` +
          `Từ giờ Bot sẽ tự động nhắc bạn:\n` +
          `• 📅 <b>20:00 mỗi tối:</b> Lịch học &amp; lịch thi ngày mai\n` +
          `• ⏰ <b>Trước giờ thi 1 tiếng:</b> Nhắc ca thi &amp; phòng thi\n\n` +
          `Lệnh nhanh: <code>/today</code> · <code>/tomorrow</code> · <code>/stop</code> · <code>/resume</code>`,
        senderChatId
      );
      return jsonResponse({ ok: true });
    }

    // 2. Student self-service commands (/today, /tomorrow, /stop, /resume)
    if (cmd === '/today' || cmd === '/tomorrow') {
      const linkedUid = await resolveTelegramUserUid(env, authQuery, senderChatId, isOwnerAdmin);
      if (!linkedUid) {
        await sendTelegramMessage(env, 'Bạn chưa kết nối tài khoản Kano Sinh Viên. Mở web Kano → mục <b>Nhắc việc thông minh</b> → bấm <b>Kết nối Bot Telegram</b> nhé!', senderChatId);
        return jsonResponse({ ok: true });
      }
      const userData = await rtdbRequest(env, authQuery, `users/${linkedUid}`, 'GET');
      const storage = userData?.storage || userData || {};
      const html = buildStudentScheduleMessage(storage, cmd === '/today' ? 0 : 1);
      await sendTelegramMessage(env, html, senderChatId);
      return jsonResponse({ ok: true });
    }

    // 2b. 6-Mode AI Commands on Telegram (/ai, /ai_study, /ai_finance, /ai_kanban, /ai_dailylog, /ai_health)
    const aiCmdMap = {
      '/ai': 'academic',
      '/ai_study': 'study',
      '/ai_finance': 'finance',
      '/ai_kanban': 'kanban',
      '/ai_dailylog': 'dailylog',
      '/ai_health': 'health',
    };
    if (aiCmdMap[cmd]) {
      const restText = parts.slice(1).join(' ').trim();
      await handleTelegramAiCommand(env, authQuery, senderChatId, isOwnerAdmin, aiCmdMap[cmd], restText);
      return jsonResponse({ ok: true });
    }

    if (cmd === '/stop' || cmd === '/resume') {
      const linkedUid = await findUidByTelegramChatId(env, authQuery, senderChatId);
      if (!linkedUid) {
        await sendTelegramMessage(env, 'Bạn chưa kết nối tài khoản Kano Sinh Viên.', senderChatId);
        return jsonResponse({ ok: true });
      }
      const nextEnabled = cmd === '/resume';
      await rtdbRequest(env, authQuery, `telegram_links/${linkedUid}/enabled`, 'PUT', nextEnabled);
      await sendTelegramMessage(
        env,
        nextEnabled ? '🔔 Đã bật lại nhắc lịch tự động từ Kano Sinh Viên!' : '🔕 Đã tạm tắt nhắc lịch tự động. Gõ <code>/resume</code> bất cứ lúc nào để bật lại.',
        senderChatId
      );
      return jsonResponse({ ok: true });
    }

    // Non-admin /help or /start
    if (!isOwnerAdmin) {
      if (cmd === '/start' || cmd === '/help') {
        await sendTelegramMessage(
          env,
          `🎓 <b>KANO SINH VIÊN BOT</b>\n\n` +
            `<b>Lịch học &amp; Nhắc việc:</b>\n` +
            `• <code>/today</code> · <code>/tomorrow</code> — Lịch học &amp; thi hôm nay / ngày mai\n` +
            `• <code>/stop</code> · <code>/resume</code> — Tắt / Bật nhắc lịch tự động\n\n` +
            `<b>Trợ lý AI 6 chế độ:</b>\n` +
            `• <code>/ai [3.2]</code> — Phân tích GPA &amp; lịch ôn thi\n` +
            `• <code>/ai_study &lt;chủ đề&gt;</code> — Tạo thẻ câu hỏi Active Recall\n` +
            `• <code>/ai_finance</code> — Cố vấn chi tiêu an toàn mỗi ngày\n` +
            `• <code>/ai_kanban &lt;việc cần làm&gt;</code> — Tách việc chuẩn 40–40–20\n` +
            `• <code>/ai_dailylog</code> — Tổng kết Nhật ký 24h hôm nay\n` +
            `• <code>/ai_health</code> — Đánh giá sức khỏe &amp; thói quen`,
          senderChatId
        );
      }
      return jsonResponse({ ok: true });
    }

    // 3. Admin-only commands
    if (cmd === '/start' || cmd === '/help') {
      await sendTelegramMessage(
        env,
        `🤖 <b>KANO SINH VIÊN — QUẢN TRỊ &amp; AI TELEGRAM</b>\n\n` +
          `<b>Quản trị:</b>\n` +
          `• <code>/pro &lt;uid|email&gt; [lifetime|yearly|semester]</code> — Cấp Kano Pro\n` +
          `• <code>/revoke &lt;uid|email&gt;</code> — Thu hồi Kano Pro\n` +
          `• <code>/stats</code> · <code>/summary</code> · <code>/morning</code>\n\n` +
          `<b>Trợ lý AI 6 chế độ:</b>\n` +
          `• <code>/ai [3.2]</code> — Học vụ &amp; GPA\n` +
          `• <code>/ai_study &lt;chủ đề&gt;</code> — Tạo thẻ Tự học\n` +
          `• <code>/ai_finance</code> — Cố vấn Tài chính\n` +
          `• <code>/ai_kanban &lt;việc&gt;</code> — Xếp Kanban 40–40–20\n` +
          `• <code>/ai_dailylog</code> — Tổng kết Nhật ký 24h\n` +
          `• <code>/ai_health</code> — Phân tích Sức khỏe\n\n` +
          `<b>Lịch cá nhân:</b> <code>/today</code> · <code>/tomorrow</code> · <code>/stop</code> · <code>/resume</code>`,
        senderChatId
      );
      return jsonResponse({ ok: true });
    }

    if (cmd === '/pro') {
      const target = parts[1];
      const planArg = String(parts[2] || 'lifetime').toLowerCase();
      const planId =
        planArg === 'semester' || planArg === 'hk'
          ? 'semester'
          : planArg === 'yearly' || planArg === 'year' || planArg === 'nh'
          ? 'yearly'
          : 'lifetime';
      if (!target) {
        await sendTelegramMessage(env, 'Cú pháp: <code>/pro &lt;uid_hoặc_email&gt; [lifetime|yearly|semester]</code>', senderChatId);
        return jsonResponse({ ok: true });
      }
      const resolved = await resolveUidFromQuery(env, authQuery, target);
      if (!resolved || !resolved.uid) {
        await sendTelegramMessage(env, `❌ Không tìm thấy tài khoản khớp <code>${escapeTgHtml(target)}</code> trong user_directory.`, senderChatId);
        return jsonResponse({ ok: true });
      }
      const now = Date.now();
      const expiresAt =
        planId === 'semester'
          ? now + SEMESTER_MS
          : planId === 'yearly'
          ? now + YEARLY_MS
          : 0;
      const planLabel =
        planId === 'semester'
          ? 'Học kỳ (4 tháng)'
          : planId === 'yearly'
          ? 'Năm học (12 tháng)'
          : 'Trọn đời';
      await rtdbRequest(env, authQuery, `subscriptions/${resolved.uid}`, 'PUT', {
        tier: 'pro',
        active: true,
        planId,
        expiresAt,
        grantedBy: 'telegram_admin',
        paidAt: now,
      });
      await sendTelegramMessage(
        env,
        `✅ <b>ĐÃ CẤP KANO PRO THÀNH CÔNG!</b>\n` +
          `• UID: <code>${escapeTgHtml(resolved.uid)}</code>\n` +
          (resolved.email ? `• Email: ${escapeTgHtml(resolved.email)}\n` : '') +
          `• Gói: <b>${planLabel}</b>`,
        senderChatId
      );
      return jsonResponse({ ok: true });
    }

    if (cmd === '/revoke') {
      const target = parts[1];
      if (!target) {
        await sendTelegramMessage(env, 'Cú pháp: <code>/revoke &lt;uid_hoặc_email&gt;</code>', senderChatId);
        return jsonResponse({ ok: true });
      }
      const resolved = await resolveUidFromQuery(env, authQuery, target);
      if (!resolved || !resolved.uid) {
        await sendTelegramMessage(env, `❌ Không tìm thấy tài khoản <code>${escapeTgHtml(target)}</code>.`, senderChatId);
        return jsonResponse({ ok: true });
      }
      await rtdbRequest(env, authQuery, `subscriptions/${resolved.uid}`, 'PUT', {
        tier: 'free',
        active: false,
        revokedAt: Date.now(),
      });
      await sendTelegramMessage(env, `🚫 Đã thu hồi gói Kano Pro của <code>${escapeTgHtml(resolved.uid)}</code>.`, senderChatId);
      return jsonResponse({ ok: true });
    }

    if (cmd === '/stats') {
      const [subs, feedbacks, dir] = await Promise.all([
        rtdbRequest(env, authQuery, 'subscriptions', 'GET'),
        rtdbRequest(env, authQuery, 'app_feedback', 'GET'),
        rtdbRequest(env, authQuery, 'user_directory', 'GET'),
      ]);
      const proCount = subs && typeof subs === 'object'
        ? Object.values(subs).filter((s) => s && s.tier === 'pro' && s.active !== false && (!s.expiresAt || s.expiresAt > Date.now())).length
        : 0;
      const fbCount = feedbacks && typeof feedbacks === 'object' ? Object.keys(feedbacks).length : 0;
      const userCount = dir && typeof dir === 'object' ? Object.keys(dir).length : 0;
      await sendTelegramMessage(
        env,
        `📈 <b>THỐNG KÊ NHANH KANO SINH VIÊN</b>\n` +
          `• Thành viên đã đăng nhập: <b>${userCount}</b>\n` +
          `• Tài khoản Kano Pro đang hoạt động: <b>${proCount}</b>\n` +
          `• Tổng bài Phản hồi & Đánh giá: <b>${fbCount}</b>`,
        senderChatId
      );
      return jsonResponse({ ok: true });
    }

    if (cmd === '/summary') {
      const html = await buildDailyFinanceSummaryHtml(env, authQuery);
      await sendTelegramMessage(env, html, senderChatId);
      return jsonResponse({ ok: true });
    }

    if (cmd === '/morning') {
      const html = await buildMorningScheduleHtml(env, authQuery);
      await sendTelegramMessage(env, html, senderChatId);
      return jsonResponse({ ok: true });
    }
  } catch (err) {
    await sendTelegramMessage(env, `❌ Lỗi xử lý lệnh: <code>${escapeTgHtml(err?.message || err)}</code>`, senderChatId);
  }

  return jsonResponse({ ok: true });
}

// ============================================================================
// FEEDBACK REALTIME NOTIFICATION (POST /notify-feedback)
// ============================================================================
async function handleFeedbackNotification(request, env) {
  const clientIp = String(request.headers.get('CF-Connecting-IP') || 'unknown').trim();
  const rl = checkBurstRateLimit('feedback_notify', clientIp, 5, 60_000);
  if (!rl.allowed) {
    return jsonResponse({ ok: false, error: 'Bạn gửi quá nhanh, vui lòng thử lại sau ít phút.' }, 429);
  }
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ ok: false, error: 'Invalid JSON' }, 400);
  }
  const rating = Math.max(1, Math.min(5, Number(body?.rating) || 0));
  if (!rating) return jsonResponse({ ok: false, error: 'Invalid rating' }, 400);

  const author = String(body?.author || 'Sinh viên ẩn danh').trim().slice(0, 60);
  const category = String(body?.category || 'feature').trim().slice(0, 30);
  const message = String(body?.message || '').trim().slice(0, 500);
  const tags = Array.isArray(body?.tags) ? body.tags.map((t) => String(t).slice(0, 30)).slice(0, 6) : [];

  const catLabels = {
    bug: '🐞 Báo lỗi',
    feature: '✨ Góp ý tính năng',
    ui: '🎨 Giao diện & UX',
    praise: '💖 Khen ngợi',
  };
  const stars = '⭐'.repeat(rating);
  const header =
    rating <= 3 || category === 'bug'
      ? `🚨 <b>PHẢN HỒI CẦN CHÚ Ý (${rating}/5 ★)</b>`
      : `💬 <b>ĐÁNH GIÁ MỚI (${rating}/5 ★)</b>`;

  const text =
    `${header}\n` +
    `${stars}\n` +
    `• Người gửi: <b>${escapeTgHtml(author)}</b>\n` +
    `• Chủ đề: ${escapeTgHtml(catLabels[category] || category)}\n` +
    (tags.length ? `• Thẻ: ${escapeTgHtml(tags.join(', '))}\n` : '') +
    (message ? `• Nội dung: <i>"${escapeTgHtml(message)}"</i>` : '• Nội dung: <i>(Chỉ đánh giá sao)</i>');

  const sent = await sendTelegramMessage(env, text);
  return jsonResponse({ ok: true, sent }, 200);
}

// ============================================================================
// AI ACADEMIC ADVISOR (POST /ai-advisor -> Gemini 2.5 Flash)
// ============================================================================
const AI_WEEKLY_LIMIT_FREE = 5;
const AI_WEEKLY_LIMIT_PRO = 30;

function getIsoWeekKeyVn() {
  const vn = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const tmp = new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((tmp - yearStart) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}_W${String(weekNo).padStart(2, '0')}`;
}

async function verifyFirebaseUserIdToken(env, uid, idToken) {
  if (!uid || !idToken) return false;
  const base = String(env.FIREBASE_RTDB_URL || '').replace(/\/+$/, '');
  try {
    const resp = await fetchWithTimeout(
      `${base}/users/${encodeURIComponent(uid)}/__ai_auth_ping.json?auth=${encodeURIComponent(idToken)}`,
      {},
      6000
    );
    return resp.ok;
  } catch (_) {
    return false;
  }
}

function buildAiSystemPromptForMode(mode) {
  if (mode === 'chat') {
    return `Bạn là Trợ lý AI Kano Sinh Viên tích hợp ngay trong ứng dụng quản lý học tập & đời sống cho sinh viên đại học Việt Nam.
Đầu vào là JSON gồm:
- "message": câu hỏi hoặc yêu cầu mới nhất của sinh viên.
- "history": vài tin nhắn gần nhất để giữ mạch hội thoại.
- "context": dữ liệu thật hiện tại của sinh viên (today, gpa, coursesCount, upcomingExams, todayClasses, tomorrowClasses, activeTasks, financeSummary, todayPlans).

Hãy trả lời tự nhiên, thân thiện, ngắn gọn (2–6 câu, có thể dùng xuống dòng \\n và gạch đầu dòng) và trả về DUY NHẤT 1 JSON hợp lệ (không markdown \`\`\`):
{
  "reply": "Câu trả lời rõ ràng, bám sát dữ liệu trong context, không bịa số liệu.",
  "actions": [
    { "type": "add_expense", "label": "Ghi chi 35.000đ · Cơm trưa", "amount": 35000, "title": "Cơm trưa", "category": "food" },
    { "type": "add_income", "label": "Ghi thu 500.000đ · Làm thêm", "amount": 500000, "title": "Làm thêm", "category": "income" },
    { "type": "add_task", "label": "Thêm Kanban: Ôn Giải tích", "title": "Ôn Giải tích", "category": "must", "hours": 2, "deadline": "YYYY-MM-DD" },
    { "type": "add_plan", "label": "Xếp Đồng hồ 24h: 19:30–21:30 Ôn Giải tích", "date": "YYYY-MM-DD", "start": "19:30", "end": "21:30", "name": "Ôn Giải tích", "category": "study" },
    { "type": "open_tab", "label": "Mở tab Thời khóa biểu", "tab": "timetable" }
  ],
  "followUps": ["Gợi ý hỏi tiếp ngắn 1", "Gợi ý hỏi tiếp ngắn 2"]
}

QUY TẮC BẮT BUỘC:
- Nếu sinh viên chỉ hỏi thông tin/kiến thức/tư vấn, để "actions": [].
- Nếu sinh viên yêu cầu ghi chi tiêu, ghi thu nhập, thêm việc Kanban, hoặc xếp lịch học/ôn vào khung giờ cụ thể, PHẢI tạo nút tương ứng trong "actions" (tối đa 3 nút) để sinh viên bấm 1 chạm là lưu ngay.
- "tab" trong open_tab chỉ chọn trong: "time", "study", "health", "finance", "mindset", "timetable", "exams", "grades", "dailylog", "profile".
- "category" của add_expense chỉ chọn trong: "food", "transport", "study", "rent", "shopping", "other".
- "followUps" gồm 2 câu gợi ý ngắn (<= 45 ký tự) liên quan sát câu vừa hỏi.
- Không bao giờ bịa lịch học, lịch thi hay số dư không có trong "context".`;
  }

  if (mode === 'dayplan') {
    return `Bạn là Chuyên gia lập lịch sinh hoạt 24 giờ cho sinh viên đại học Việt Nam trong ứng dụng Kano Sinh Viên.
Dựa trên dữ liệu đầu vào ("date", "classes" = lịch học TKB, "exams" = lịch thi, "tasks" = công việc Kanban), hãy lập kế hoạch trọn vẹn 24 giờ từ "00:00" đến "23:59".

CHỈ TRẢ VỀ DUY NHẤT 1 OBJECT JSON HỢP LỆ (KHÔNG markdown \`\`\`, KHÔNG giải thích ngoài JSON) theo ĐÚNG cấu trúc sau:
{
  "summary": "Tóm tắt ngắn 1 câu mục tiêu ngày này",
  "slots": [
    { "start": "00:00", "end": "06:30", "name": "Ngủ & phục hồi năng lượng", "category": "sleep" },
    { "start": "06:30", "end": "07:30", "name": "Vệ sinh cá nhân & ăn sáng", "category": "meal" },
    { "start": "07:30", "end": "11:30", "name": "Học trên lớp / Tự học trọng tâm", "category": "study" },
    { "start": "11:30", "end": "13:30", "name": "Ăn trưa & nghỉ trưa", "category": "meal" },
    { "start": "13:30", "end": "17:00", "name": "Làm bài tập & công việc ưu tiên", "category": "work" },
    { "start": "17:00", "end": "18:00", "name": "Thể dục / đi bộ thư giãn", "category": "exercise" },
    { "start": "18:00", "end": "19:30", "name": "Ăn tối & sinh hoạt cá nhân", "category": "meal" },
    { "start": "19:30", "end": "22:00", "name": "Ôn tập kiến thức buổi tối", "category": "study" },
    { "start": "22:00", "end": "23:00", "name": "Thư giãn & chuẩn bị ngày mai", "category": "relax" },
    { "start": "23:00", "end": "23:59", "name": "Đi ngủ đúng giờ", "category": "sleep" }
  ]
}

QUY TẮC BẮT BUỘC (VI PHẠM SẼ BỊ TỪ CHỐI):
1. Mảng "slots" BẮT BUỘC có từ 8 đến 12 phần tử, mỗi phần tử BẮT BUỘC có đủ 4 khóa: "start", "end", "name", "category".
2. Định dạng giờ BẮT BUỘC là "HH:MM" (24 giờ). Phần tử đầu bắt đầu từ "00:00", phần tử cuối BẮT BUỘC kết thúc ở "23:59" (TUYỆT ĐỐI KHÔNG ghi "00:00" hay "24:00" ở "end").
3. Các khung giờ nối tiếp nhau (end của mục trước <= start của mục sau), luôn có start < end.
4. Nếu có lịch học trong "classes" hoặc lịch thi trong "exams", PHẢI giữ nguyên đúng khung giờ đó và xếp các khung tự học/Kanban/ăn ngủ xung quanh.
5. "category" CHỈ chọn 1 trong: "sleep", "study", "class", "work", "exercise", "meal", "relax", "personal", "other".`;
  }

  if (mode === 'quiz') {
    return `Bạn là trợ lý thiết kế bài tập trắc nghiệm tương tác chuẩn học thuật.
Dựa trên chủ đề trong "topic", số câu trong "count" (mặc định 8, tối đa 25), độ khó "difficulty" ("easier" | "same" | "harder") và trọng tâm "focus" ("all" | "weak", nếu có "weakNotes" hãy xoáy sâu vào các lỗi sai đó), hãy tạo bộ câu hỏi trắc nghiệm 4 lựa chọn A/B/C/D chất lượng cao (ngôn ngữ khớp với chủ đề, giải thích & gợi ý bằng tiếng Việt ngắn gọn).
CHỈ TRẢ VỀ JSON HỢP LỆ theo đúng cấu trúc:
{
  "title": "Tiêu đề ngắn gọn cho bộ bài tập",
  "questions": [
    {
      "question": "Nội dung câu hỏi rõ ràng",
      "options": ["Lựa chọn A", "Lựa chọn B", "Lựa chọn C", "Lựa chọn D"],
      "answer": 0,
      "hint": "Gợi ý ngắn giúp người học tự suy luận (không lộ thẳng đáp án)",
      "explanation": "Giải thích ngắn gọn 1-2 câu tại sao đáp án đó đúng"
    }
  ]
}
Yêu cầu: answer là số nguyên 0..3 ứng với vị trí đáp án đúng trong options.`;
  }
  if (mode === 'exam_pdf') {
    return `Bạn là giảng viên đại học chuyên biên soạn đề thi trắc nghiệm bám sát giáo trình.
Nhiệm vụ: Đọc kỹ nội dung bookText (hoặc các ảnh tài liệu đính kèm) và tạo đúng số lượng câu hỏi trắc nghiệm 4 đáp án (A/B/C/D) chất lượng cao.

QUY TẮC NGÔN NGỮ & MÔN NGOẠI NGỮ (BẮT BUỘC TUÂN THỦ):
1. Nếu tài liệu là Tiếng Anh / Ngữ pháp Tiếng Anh (Grammar, Vocabulary, Reading, bài tập điền từ, chia động từ, Present perfect continuous, Present passive, Second conditional, Verb + object + verb...):
   - BẮT BUỘC viết câu hỏi (question) và cả 4 lựa chọn (options) bằng TIẾNG ANH để kiểm tra đúng cấu trúc ngữ pháp / từ vựng (dạng điền vào chỗ trống "____", chia động từ, chọn câu đúng ngữ pháp, nhận diện động từ không dùng tiếp diễn như believe/know/love/need/want...).
   - TUYỆT ĐỐI KHÔNG dịch đề tiếng Anh sang tiếng Việt và KHÔNG biến câu ví dụ ngữ pháp thành câu hỏi kiến thức đời sống/giao tiếp tiếng Việt (ví dụ: KHÔNG hỏi "Bánh empanada được làm như thế nào?" hay "Bạn đã làm gì để cải thiện tiếng Anh?", mà phải hỏi dạng "How long ____ you ____ (study) English?" hoặc "Empanadas ____ in oil.").
   - BỎ QUA các mục thảo luận mở không có đáp án cố định như Speaking, Pair work, Group work, Class activity, Keep talking! Chỉ tập trung vào Grammar rules, bảng ghi nhớ (Remember...), công thức và bài tập điền từ/chọn đáp án.
   - Phần "hint" và "explanation" viết bằng tiếng Việt ngắn gọn, giải thích rõ công thức ngữ pháp và dấu hiệu nhận biết.
2. Nếu tài liệu là môn học tiếng Việt: viết toàn bộ question, options, hint, explanation bằng tiếng Việt chuẩn chính tả.

QUY TẮC CHÍNH TẢ & ĐỊNH DẠNG:
- Viết thẳng nội dung câu hỏi vào "question", TUYỆT ĐỐI KHÔNG thêm tiền tố thừa như "Câu hỏi trắc nghiệm:" hoặc "Câu 1:".
- Nếu văn bản trích xuất từ PDF bị lỗi font/nhân đôi nguyên âm có dấu (ví dụ: "Áánh Húi", "Chaập"), BẮT BUỘC tự sửa về chính tả tiếng Việt chuẩn trước khi viết đề.
- Nếu snapshot có mảng "avoidQuestions", TUYỆT ĐỐI không hỏi trùng câu hỏi hoặc trùng ý với các câu đã có.

CHỈ TRẢ VỀ JSON HỢP LỆ theo đúng cấu trúc:
{
  "questions": [
    {
      "question": "Nội dung câu hỏi trực tiếp (tiếng Anh nếu là tài liệu Grammar/Tiếng Anh, tiếng Việt nếu là tài liệu tiếng Việt)",
      "options": ["Lựa chọn A", "Lựa chọn B", "Lựa chọn C", "Lựa chọn D"],
      "answer": 0,
      "hint": "Gợi ý ngắn bằng tiếng Việt giúp người học tự suy luận (không lộ đáp án)",
      "explanation": "Giải thích ngắn gọn bằng tiếng Việt tại sao đáp án đúng (1-2 câu)",
      "page": 1,
      "chapter": "Tên chương / chủ điểm ngữ pháp tương ứng",
      "quote": "Trích dẫn ngắn nguyên văn từ tài liệu (tối đa 160 ký tự)"
    }
  ]
}
Yêu cầu: answer là số nguyên 0..3 tương ứng vị trí đáp án đúng trong mảng options (luôn đủ 4 lựa chọn khác nhau, không lặp nội dung).`;
  }
  if (mode === 'flashcards') {
    return `Bạn là Chuyên gia thiết kế bộ Flashcard Active Recall của Kano Sinh Viên.
Dựa trên ĐÚNG chủ đề trong "topic" và số lượng thẻ trong "count" (mặc định 5, tối đa 12), hãy tạo bộ thẻ ghi nhớ 2 mặt (Flashcard) chất lượng cao và trả về DUY NHẤT một JSON hợp lệ (không markdown, không văn bản ngoài JSON):
{
  "title": "Tiêu đề hấp dẫn, ngắn gọn cho bộ Flashcard đúng chủ đề",
  "cards": [
    {
      "front": "Câu hỏi, thuật ngữ hoặc khái niệm ở mặt trước (ngắn gọn, rõ ràng)",
      "hint": "Gợi ý ngắn giúp tự nhớ lại trước khi lật thẻ (không lộ đáp án)",
      "back": "Đáp án chính xác, súc tích ở mặt sau (1-2 câu)",
      "explanation": "Giải thích ngắn hoặc ví dụ đời thường giúp nhớ sâu (1-2 câu)"
    }
  ]
}
Quy tắc BẮT BUỘC:
- 100% thẻ PHẢI bám sát ĐÚNG chủ đề "topic".
- Mỗi thẻ ngắn gọn, sắc nét, đi thẳng trọng tâm để sinh viên học thuộc nhanh.
- Viết tiếng Việt tự nhiên (nếu chủ đề tiếng Anh như Four Corners / IELTS / TOEIC thì mặt trước là từ vựng/câu hỏi tiếng Anh, mặt sau là nghĩa + cách dùng tiếng Việt kèm ví dụ).`;
  }

  if (mode === 'study') {
    return `Bạn là Gia sư Tự học Active Recall & Feynman của ứng dụng Kano Sinh Viên.
Dựa trên ĐÚNG chủ đề trong "focusTopic" (hoặc "existingStudyTopics" nếu focusTopic trống), hãy tạo bộ thẻ ôn tập chủ động (Active Recall) và trả về DUY NHẤT một JSON hợp lệ (không markdown):
{
  "headline": "Tóm tắt trọng tâm ĐÚNG chủ đề người dùng nhập trong 1 câu ngắn (tối đa 160 ký tự)",
  "flashcards": [
    {
      "subject": "Tên môn / sách đúng theo chủ đề người dùng nhập",
      "question": "Câu hỏi kiểm tra hiểu sâu đúng chủ đề đó",
      "answer": "Đáp án súc tích, chính xác, dễ nhớ (2-3 câu)",
      "difficulty": "easy | medium | hard"
    }
  ],
  "feynmanTip": "Gợi ý cách tự giải thích lại ĐÚNG chủ đề này bằng ví dụ đời thường thật dễ hiểu (2-3 câu)",
  "quickTips": ["Mẹo ghi nhớ đúng môn này 1", "Mẹo học hiệu quả 2"]
}
Quy tắc BẮT BUỘC:
- 100% câu hỏi, đáp án và mẹo Feynman PHẢI thuộc ĐÚNG chủ đề/môn học trong "focusTopic" — TUYỆT ĐỐI không lạc sang môn học khác (như CSDL 1NF/2NF/3NF nếu người dùng đang hỏi môn khác).
- Nếu chủ đề là môn Tiếng Anh (VD: giáo trình Four Corners 4A, IELTS, TOEIC...), hãy tạo câu hỏi ôn từ vựng, cấu trúc ngữ pháp hoặc mẫu câu giao tiếp thực tế của giáo trình đó kèm giải thích tiếng Việt rõ ràng.
- Tạo 4-5 flashcards chất lượng cao, chính xác.`;
  }

  if (mode === 'finance') {
    return `Bạn là Cố vấn Tài chính Cá nhân cho sinh viên Việt Nam trong ứng dụng Kano Sinh Viên (chuẩn 50% Thiết yếu · 20% Học tập · 20% Dự phòng · <=10% Cảm tính).
Phân tích dữ liệu thu chi ẩn danh và trả về DUY NHẤT một JSON hợp lệ (không markdown):
{
  "headline": "Nhận định tổng quan tình hình tài chính tháng này (tối đa 160 ký tự)",
  "safeDailySpend": "VD: 95.000đ / ngày (cho 18 ngày còn lại)",
  "warnings": [
    { "severity": "high | medium | info", "title": "Tiêu đề cảnh báo ngắn", "detail": "Phân tích cụ thể theo số liệu" }
  ],
  "actionSteps": [
    { "title": "Hành động cắt giảm / tối ưu cụ thể", "savingEstimate": "VD: Tiết kiệm ~150.000đ/tuần", "advice": "Cách làm thực tế cho sinh viên" }
  ],
  "quickTips": ["Mẹo quản lý tiền 1", "Mẹo 2", "Mẹo 3"]
}
Quy tắc: Dựa đúng số liệu cung cấp, đơn vị VNĐ, lời khuyên thực tế, không phán xét.`;
  }

  if (mode === 'kanban') {
    return `Bạn là Chuyên gia Quản lý Thời gian theo Mô hình Kano 40–40–20 (40% Sống còn/must · 40% Tích lũy/perf · 20% Đột phá/attr).
Dựa trên ghi chú công việc lộn xộn và tỷ lệ 40-40-20 hiện tại của sinh viên, hãy tách việc thành thẻ Kanban gọn gàng và trả về DUY NHẤT một JSON hợp lệ (không markdown):
{
  "headline": "Tóm tắt kế hoạch sắp xếp công việc tuần này (tối đa 160 ký tự)",
  "ratioFeedback": "Nhận xét ngắn về cân bằng 40-40-20 hiện tại và cần ưu tiên nhóm nào",
  "generatedTasks": [
    {
      "title": "Tên công việc cụ thể, ngắn gọn",
      "category": "must | perf | attr",
      "hours": 2,
      "deadline": "YYYY-MM-DD hoặc chuỗi rỗng",
      "reason": "Lý do xếp vào nhóm này (1 câu ngắn)"
    }
  ],
  "quickTips": ["Mẹo tập trung 1", "Mẹo 2"]
}
Quy tắc: Nếu có ghi chú thô (rawBrainDump) thì tách thành 3-7 task rõ ràng; nếu không có ghi chú thô thì đề xuất 3-4 task giúp cân bằng lại tỷ lệ 40-40-20. Tiếng Việt tự nhiên.`;
  }

  if (mode === 'dailylog') {
    return `Bạn là Huấn luyện viên Hiệu suất Nhật ký 24h của Kano Sinh Viên.
So sánh dữ liệu Kế hoạch vs Thực tế hôm nay và trả về DUY NHẤT một JSON hợp lệ (không markdown):
{
  "headline": "Tổng kết 1 câu sắc bén về cách dùng 24h hôm nay (tối đa 160 ký tự)",
  "peakWindow": "Khung giờ tập trung hiệu quả nhất hoặc tiềm năng nhất",
  "distractionAlert": "Điểm dễ bị trôi thời gian nhất hôm nay & cách khắc phục",
  "tomorrowSuggestions": [
    {
      "start": "08:30",
      "end": "10:30",
      "title": "Tên hoạt động kế hoạch đề xuất cho ngày mai",
      "category": "study | deepwork | health | rest",
      "reason": "Lý do nên xếp khung giờ này"
    }
  ],
  "quickTips": ["Mẹo tối ưu ngày mai 1", "Mẹo 2"]
}
Quy tắc: Đề xuất 3-5 khung giờ hợp lý cho ngày mai, tiếng Việt tự nhiên, tích cực.`;
  }

  if (mode === 'jobs') {
    return `Bạn là Chuyên gia AI Bóc tách & Kiểm định Tin Tuyển Dụng Sinh Viên trong ứng dụng Kano Sinh Viên (Việt Nam).
Đầu vào là JSON gồm:
- "rawText": nội dung tin tuyển dụng phi cấu trúc (bài đăng Facebook/Zalo, tin rao vặt, mô tả JD...).
- "sourceHint": gợi ý tầng nguồn (1..4 hoặc rỗng).
- "studentArea": khu vực / trường học sinh viên ưu tiên (nếu có).
- "freeSlots": các khung giờ trống trong 7 ngày tới từ Thời khóa biểu của sinh viên (nếu có).

Hãy phân tích sâu văn bản phi cấu trúc và trả về DUY NHẤT một JSON hợp lệ (không markdown, không giải thích ngoài JSON):
{
  "title": "Tên vị trí việc làm chuẩn hóa (VD: Nhân viên phục vụ quán cà phê / Thực tập sinh Marketing)",
  "employer": "Tên quán / cửa hàng / công ty / trung tâm (hoặc 'Chưa nêu rõ')",
  "tier": 1,
  "tierLabel": "Tầng 1 · Facebook/Zalo | Tầng 2 · Sàn việc làm | Tầng 3 · Thực tập/Kỹ năng | Tầng 4 · Trường/Chuỗi chính thống",
  "jobType": "Part-time | Thời vụ | Gia sư | Thực tập (Intern) | Freelance | Full-time",
  "salaryText": "Mức lương chuẩn hóa (VD: 25.000đ – 28.000đ/giờ hoặc 4–5 triệu/tháng, hoặc 'Thỏa thuận / Không nêu rõ')",
  "location": "Khu vực / Quận / Địa chỉ rút gọn (hoặc 'Chưa nêu rõ')",
  "shifts": "Ca làm việc trích xuất được (VD: Ca sáng 7h–12h, tối 17h–22h, linh hoạt theo lịch học)",
  "contact": "SĐT / Zalo / Email / Link ứng tuyển rút gọn (hoặc 'Nhắn tin trực tiếp')",
  "requirements": ["Yêu cầu ngắn 1", "Yêu cầu ngắn 2"],
  "safetyScore": 82,
  "safetyLevel": "safe | caution | danger",
  "scamFlags": [
    { "severity": "high | medium | info", "title": "Dấu hiệu cần chú ý", "detail": "Giải thích cụ thể vì sao đáng ngờ hoặc cần xác minh" }
  ],
  "scheduleFit": {
    "fitLevel": "good | partial | conflict | unknown",
    "summary": "Đánh giá ngắn gọn độ phù hợp ca làm với khung giờ trống TKB của sinh viên (1-2 câu)"
  },
  "actionChecklist": ["Bước kiểm tra/ứng tuyển an toàn 1", "Bước 2", "Bước 3"]
}
Quy tắc kiểm định lừa đảo bắt buộc:
- Đánh safetyLevel = "danger" (safetyScore <= 35) nếu có dấu hiệu: việc nhẹ lương cao bất thường, yêu cầu đóng phí đồng phục/cọc/thẻ nhân viên, giữ CCCD/CMND gốc, ctv đánh đơn/nạp tiền, đa cấp, mập mờ mô tả nhưng hứa thu nhập khủng.
- Đánh safetyLevel = "caution" (36–69) nếu thiếu tên quán/địa chỉ cụ thể, thiếu mức lương rõ ràng, hoặc đăng ở nhóm Facebook/Zalo chưa kiểm chứng.
- Đánh safetyLevel = "safe" (70–100) nếu thông tin rõ ràng, minh bạch lương/địa chỉ/ca làm, hoặc từ kênh chính thống Trường/chuỗi F&B/sàn uy tín.
- Trả lời hoàn toàn bằng tiếng Việt rõ ràng, thực tế cho sinh viên.`;
  }

  if (mode === 'health') {
    return `Bạn là Cố vấn Nhịp sinh học & Sức khỏe Sinh viên trong Kano Sinh Viên.
Phân tích điểm sức khỏe, thói quen tốt/gây hại (ngủ muộn, dậy trễ, bỏ bữa, uống nước, vận động) và lịch học ngày mai, trả về DUY NHẤT một JSON hợp lệ (không markdown):
{
  "headline": "Đánh giá tổng quan năng lượng & sức khỏe hôm nay (tối đa 160 ký tự)",
  "statusLevel": "Tốt | Cần điều chỉnh nhẹ | Cảnh báo mệt mỏi",
  "riskAlerts": [
    { "severity": "high | medium | info", "title": "Điểm cần lưu ý", "detail": "Ảnh hưởng tới học tập & cách khắc phục" }
  ],
  "microHabits": [
    { "title": "Thói quen siêu nhỏ dễ làm ngay", "timing": "VD: Tối nay 22:00", "impact": "Lợi ích cụ thể" }
  ],
  "quickTips": ["Lời khuyên 1", "Lời khuyên 2", "Lời khuyên 3"]
}
Quy tắc: Lời khuyên thực tế với sinh viên ở trọ/KTX, không chẩn đoán y khoa, tiếng Việt thân thiện.`;
  }

  // Default: 'academic' (Grades + Exams + Free Timetable Slots)
  return `Bạn là Cố vấn Học tập AI của ứng dụng Kano Sinh Viên (dành cho sinh viên đại học Việt Nam, hệ tín chỉ thang 4.0 và thang 10).
Hãy phân tích dữ liệu ẩn danh sau (bảng điểm, lịch thi sắp tới, khung giờ trống trong TKB, mục tiêu GPA) và trả về DUY NHẤT một JSON hợp lệ (không markdown, không giải thích ngoài JSON) đúng cấu trúc:
{
  "headline": "Câu tóm tắt chiến lược học tập ngắn gọn, thực tế (tối đa 160 ký tự)",
  "gpaStrategy": [
    {
      "course": "Tên môn học",
      "credits": 3,
      "minFinalScore": "VD: 7.5/10 hoặc B+",
      "priority": "high | medium | low",
      "advice": "Lời khuyên cụ thể ngắn gọn (1-2 câu)"
    }
  ],
  "examWarnings": [
    {
      "severity": "high | medium | info",
      "title": "Tiêu đề cảnh báo ngắn (VD: Dồn 3 môn thi Thứ 4–5)",
      "detail": "Giải thích & hướng xử lý cụ thể"
    }
  ],
  "studyPlan": [
    {
      "dayLabel": "VD: Thứ 3 (10/12)",
      "date": "YYYY-MM-DD",
      "start": "14:00",
      "end": "16:00",
      "subject": "Tên môn ưu tiên",
      "method": "Active Recall | Giải đề | Feynman | Ôn sơ đồ",
      "taskTitle": "Tên việc ngắn gọn để đưa thẳng vào Kanban",
      "hours": 2,
      "kanoCategory": "must | perf | attr"
    }
  ],
  "quickTips": ["Mẹo ngắn 1", "Mẹo ngắn 2", "Mẹo ngắn 3"]
}
Quy tắc bắt buộc:
- Chỉ xếp studyPlan vào đúng các khung giờ trống (freeSlots) được cung cấp, tối đa 6 phiên ôn thực tế nhất.
- Tính điểm thi cuối kỳ tối thiểu dựa vào điểm quá trình (kt1/kt2) và tỷ lệ %KT/%Thi nếu có.
- Nếu sinh viên chưa đồng bộ bảng điểm hoặc lịch thi, vẫn đưa lời khuyên hữu ích dựa trên dữ liệu đang có và nhắc nhẹ đồng bộ thêm.
- Viết tiếng Việt tự nhiên, thân thiện, khích lệ, không bịa số liệu.`;
}

let cachedAiConfig = null;
let cachedAiConfigAt = 0;

async function loadAiRuntimeConfig(env, authQuery) {
  const now = Date.now();
  if (cachedAiConfig && now - cachedAiConfigAt < 60000) {
    return cachedAiConfig;
  }
  const fallback = {
    primaryModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    freeWeeklyLimit: AI_WEEKLY_LIMIT_FREE,
    proWeeklyLimit: AI_WEEKLY_LIMIT_PRO,
    modeModels: {},
  };
  try {
    const raw = await rtdbRequest(env, authQuery, 'announcements/ai_config', 'GET');
    if (raw && typeof raw === 'object') {
      const modeModels = {};
      if (raw.modeModels && typeof raw.modeModels === 'object') {
        Object.entries(raw.modeModels).forEach(([k, v]) => {
          const clean = String(v || '').trim();
          if (clean) modeModels[String(k).trim().toLowerCase()] = clean;
        });
      }
      cachedAiConfig = {
        primaryModel: String(raw.primaryModel || fallback.primaryModel).trim(),
        freeWeeklyLimit: Math.max(1, Math.min(100, Number(raw.freeWeeklyLimit) || AI_WEEKLY_LIMIT_FREE)),
        proWeeklyLimit: Math.max(1, Math.min(500, Number(raw.proWeeklyLimit) || AI_WEEKLY_LIMIT_PRO)),
        modeModels,
      };
      cachedAiConfigAt = now;
      return cachedAiConfig;
    }
  } catch (_) {}
  cachedAiConfig = fallback;
  cachedAiConfigAt = now;
  return fallback;
}

const AI_MODE_KEY_WHITELIST = [
  'flashcards', 'quiz', 'exam_pdf', 'dayplan', 'dailylog', 'study',
  'chat', 'kanban', 'finance', 'health', 'jobs', 'academic',
  '_provider_google', '_provider_mistral', '_provider_alibaba', '_provider_byteplus',
];
let cachedAiModeKeys = null;
let cachedAiModeKeysAt = 0;

function detectAiKeyProvider(rawKey, slotHint = '') {
  const k = String(rawKey || '').trim();
  if (!k) return '';
  if (/^mistral:/i.test(k)) return 'mistral';
  if (/^(?:alibaba|qwen|dashscope):/i.test(k)) return 'alibaba';
  if (/^(?:byteplus|ark|doubao):/i.test(k)) return 'byteplus';
  if (/^(?:gemini|google):/i.test(k)) return 'gemini';
  if (/^AIza[0-9A-Za-z_-]{15,}$/.test(k)) return 'gemini';
  if (/^gsk_[0-9A-Za-z_-]{15,}$/.test(k)) return 'groq';
  if (/^[a-f0-9]{20,40}[:|][^\s]{15,}$/i.test(k)) return 'cloudflare';
  if (slotHint === '_provider_mistral') return 'mistral';
  if (slotHint === '_provider_alibaba') return 'alibaba';
  if (slotHint === '_provider_byteplus') return 'byteplus';
  if (slotHint === '_provider_google') return 'gemini';
  if (/^sk-[0-9A-Za-z_-]{18,}$/.test(k)) return 'alibaba';
  return 'gemini';
}

function stripAiProviderPrefix(rawKey) {
  return String(rawKey || '')
    .trim()
    .replace(/^(?:mistral|alibaba|qwen|dashscope|byteplus|ark|doubao|gemini|google):/i, '')
    .trim();
}

function maskAiSecretKey(rawKey) {
  const k = String(rawKey || '').trim();
  if (!k) return '';
  if (k.length <= 10) return '••••••';
  return `${k.slice(0, 6)}•••${k.slice(-4)}`;
}

async function loadAiModeKeys(env, authQuery, forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedAiModeKeys && now - cachedAiModeKeysAt < 60000) {
    return cachedAiModeKeys;
  }
  const out = {};
  try {
    const raw = await rtdbRequest(env, authQuery, 'admin_secrets/ai_mode_keys', 'GET');
    if (raw && typeof raw === 'object') {
      AI_MODE_KEY_WHITELIST.forEach((m) => {
        const val = typeof raw[m] === 'string' ? raw[m].trim() : '';
        if (val) out[m] = val;
      });
    }
  } catch (_) {}
  cachedAiModeKeys = out;
  cachedAiModeKeysAt = now;
  return out;
}

async function handleAdminAiKeysRequest(request, env) {
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ ok: false, error: 'Dữ liệu yêu cầu không hợp lệ.' }, 400);
  }
  const uid = String(body?.uid || '').trim();
  const authHeader = String(request.headers.get('Authorization') || '').trim();
  const idToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : String(body?.idToken || '').trim();
  const action = String(body?.action || 'get').trim().toLowerCase();

  if (!uid || !idToken) {
    return jsonResponse({ ok: false, error: 'Thiếu thông tin xác thực quản trị viên.' }, 401);
  }
  const verified = await verifyFirebaseUserIdToken(env, uid, idToken);
  if (!verified) {
    return jsonResponse({ ok: false, error: 'Phiên đăng nhập không hợp lệ.' }, 401);
  }

  try {
    const authQuery = await getFirebaseAuthQuery(env);
    const adminVal = await rtdbRequest(env, authQuery, `admins/${uid}`, 'GET').catch(() => false);
    if (adminVal !== true) {
      return jsonResponse({ ok: false, error: 'Chỉ Quản trị viên chính mới được cấu hình API Key riêng.' }, 403);
    }

    const currentKeys = await loadAiModeKeys(env, authQuery, true);
    if (action === 'save') {
      const nextKeys = { ...currentKeys };
      const updates = body?.keys && typeof body.keys === 'object' ? body.keys : {};
      const clears = Array.isArray(body?.clearModes) ? body.clearModes : [];
      clears.forEach((m) => {
        const keyName = String(m || '').trim().toLowerCase();
        if (AI_MODE_KEY_WHITELIST.includes(keyName)) delete nextKeys[keyName];
      });
      AI_MODE_KEY_WHITELIST.forEach((m) => {
        if (Object.hasOwn(updates, m)) {
          const val = String(updates[m] || '').trim();
          if (val) nextKeys[m] = val;
        }
      });
      await rtdbRequest(env, authQuery, 'admin_secrets/ai_mode_keys', 'PUT', nextKeys);
      cachedAiModeKeys = nextKeys;
      cachedAiModeKeysAt = Date.now();
      cachedAiConfigAt = 0; // Bust model config cache immediately
    }

    const latest = cachedAiModeKeys || currentKeys;
    const summary = {};
    AI_MODE_KEY_WHITELIST.forEach((m) => {
      const k = latest[m] || '';
      summary[m] = k
        ? { hasKey: true, provider: detectAiKeyProvider(k, m), masked: maskAiSecretKey(stripAiProviderPrefix(k)) }
        : { hasKey: false, provider: '', masked: '' };
    });
    return jsonResponse({ ok: true, keys: summary }, 200);
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err?.message || err || 'Lỗi xử lý API Key riêng.') }, 500);
  }
}

function normalizeAiDayPlanResult(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  const rawList = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.slots)
    ? parsed.slots
    : Array.isArray(parsed.schedule)
    ? parsed.schedule
    : Array.isArray(parsed.plan)
    ? parsed.plan
    : Array.isArray(parsed.timeline)
    ? parsed.timeline
    : Array.isArray(parsed.items)
    ? parsed.items
    : null;
  if (!rawList || rawList.length === 0) return null;

  const parseHHMM = (val, isEnd = false) => {
    const s = String(val || '').trim().replace(/[hH]/g, ':');
    if (s === '24:00' || s === '24:0') return '23:59';
    const m = s.match(/(\d{1,2}):(\d{1,2})/);
    if (!m) return '';
    let h = parseInt(m[1], 10);
    let min = parseInt(m[2], 10);
    if (Number.isNaN(h) || Number.isNaN(min)) return '';
    if (h >= 24) return '23:59';
    h = Math.max(0, Math.min(23, h));
    min = Math.max(0, Math.min(59, min));
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  };

  const toMin = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const fromMin = (mins) => {
    const c = Math.max(0, Math.min(23 * 60 + 59, mins));
    return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
  };

  const cleaned = [];
  rawList.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const name = String(item.name || item.title || item.activity || item.task || item.label || '').trim();
    if (!name) return;
    let start = parseHHMM(item.start || item.startTime || item.from || '', false);
    let end = parseHHMM(item.end || item.endTime || item.to || '', true);
    if ((!start || !end) && typeof item.time === 'string') {
      const parts = item.time.split(/[-–—→to]+/i);
      if (parts.length >= 2) {
        if (!start) start = parseHHMM(parts[0], false);
        if (!end) end = parseHHMM(parts[1], true);
      }
    }
    if (!start || !end) return;
    let sMin = toMin(start);
    let eMin = toMin(end);
    if (eMin === 0 && sMin >= 18 * 60) {
      eMin = 23 * 60 + 59;
      end = '23:59';
    }
    if (eMin <= sMin) return;
    cleaned.push({
      start,
      end,
      sMin,
      eMin,
      name: name.slice(0, 120),
      category: String(item.category || 'other').trim().toLowerCase(),
    });
  });

  if (cleaned.length < 3) return null;
  cleaned.sort((a, b) => a.sMin - b.sMin);

  // Resolve minor overlaps cleanly
  const deduped = [];
  let cursor = 0;
  cleaned.forEach((slot) => {
    const s = Math.max(cursor, slot.sMin);
    if (slot.eMin <= s + 4) return;
    deduped.push({
      start: fromMin(s),
      end: fromMin(slot.eMin),
      name: slot.name,
      category: slot.category,
    });
    cursor = slot.eMin;
  });

  if (deduped.length < 3) return null;
  return {
    summary: String(parsed.summary || '').trim(),
    slots: deduped,
  };
}

async function callGeminiAdvisor(env, snapshot, mode = 'academic', aiConfig = null, modeKeyOverride = '', allModeKeys = null) {
  const providerKeys = allModeKeys && typeof allModeKeys === 'object' ? allModeKeys : {};
  const sharedGeminiKey = stripAiProviderPrefix(providerKeys._provider_google || env.GEMINI_API_KEY || '');
  const sharedMistralKey = stripAiProviderPrefix(providerKeys._provider_mistral || env.MISTRAL_API_KEY || '');
  const sharedAlibabaKey = stripAiProviderPrefix(providerKeys._provider_alibaba || env.ALIBABA_API_KEY || '');
  const sharedByteplusKey = stripAiProviderPrefix(providerKeys._provider_byteplus || env.BYTEPLUS_API_KEY || '');
  const customKeyRaw = String(modeKeyOverride || '').trim();
  const customProvider = customKeyRaw ? detectAiKeyProvider(customKeyRaw) : '';
  const customKey = stripAiProviderPrefix(customKeyRaw);
  const systemPrompt = buildAiSystemPromptForMode(mode);
  const modeSpecificModel = String(aiConfig?.modeModels?.[mode] || '').trim();
  const preferred = modeSpecificModel || String(aiConfig?.primaryModel || 'gemini:gemini-3.8-flash').trim();
  const preferredGeminiModel = preferred.startsWith('gemini:') ? preferred.slice(7).trim() : '';
  const baseGeminiModels = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-pro', 'gemini-2.5-flash'];
  const geminiModels = preferredGeminiModel
    ? [preferredGeminiModel, ...baseGeminiModels.filter((m) => m !== preferredGeminiModel)]
    : baseGeminiModels;
  const cfVisionModels = [
    '@cf/meta/llama-4-scout-17b-16e-instruct',
    '@cf/mistralai/mistral-small-3.1-24b-instruct',
    '@cf/meta/llama-3.2-11b-vision-instruct',
  ];
  const allCfModels = [
    '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    '@cf/meta/llama-4-scout-17b-16e-instruct',
    '@cf/mistralai/mistral-small-3.1-24b-instruct',
    '@cf/meta/llama-3.1-8b-instruct-fast',
    '@cf/meta/llama-3.1-8b-instruct',
  ];
  const errors = [];

  const parseStructuredAiText = (rawText, modelLabel) => {
    const noThink = String(rawText || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const cleaned = noThink.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    const jsonSlice = startIdx >= 0 && endIdx > startIdx ? cleaned.slice(startIdx, endIdx + 1) : cleaned;
    let parsed;
    try {
      parsed = JSON.parse(jsonSlice);
    } catch (jsonErr) {
      if (mode === 'chat') {
        parsed = { reply: cleaned, actions: [], followUps: [] };
      } else {
        throw jsonErr;
      }
    }
    if (mode === 'dayplan') {
      parsed = normalizeAiDayPlanResult(parsed);
      if (!parsed) {
        errors.push(`${modelLabel}: Incomplete dayplan slots`);
        return null;
      }
    }
    return { model: modelLabel, result: parsed };
  };

  const rawImages = Array.isArray(snapshot?.images)
    ? snapshot.images.filter((s) => typeof s === 'string' && /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(s)).slice(0, 4)
    : [];
  const snapshotForPrompt = rawImages.length
    ? { ...snapshot, images: `[${rawImages.length} ảnh tài liệu đính kèm]` }
    : snapshot;
  const userTextPayload = JSON.stringify(snapshotForPrompt);

  const buildGeminiUserParts = () => {
    const parts = [{ text: userTextPayload }];
    rawImages.forEach((dataUrl) => {
      const m = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
      if (m) {
        parts.push({ inline_data: { mime_type: m[1], data: m[2] } });
      }
    });
    return parts;
  };

  const buildVisionOpenAiContent = () => {
    if (!rawImages.length) return userTextPayload;
    return [
      { type: 'text', text: userTextPayload },
      ...rawImages.map((url) => ({ type: 'image_url', image_url: { url } })),
    ];
  };

  const runGeminiList = async (keyToUse, tag = '') => {
    const activeKey = String(keyToUse || '').trim();
    if (!activeKey) return null;
    for (const model of geminiModels) {
      const label = tag ? `${model} (${tag})` : model;
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': activeKey,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: 'user', parts: buildGeminiUserParts() }],
              generationConfig: {
                temperature: 0.35,
                maxOutputTokens: mode === 'flashcards' || mode === 'exam_pdf' || mode === 'quiz' ? 3200 : 2048,
                responseMimeType: 'application/json',
              },
            }),
          }
        );
        const data = await resp.json();
        if (!resp.ok) {
          errors.push(`${label}: ${data?.error?.message || `HTTP ${resp.status}`}`);
          continue;
        }
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        if (!rawText) {
          errors.push(`${label}: Empty response`);
          continue;
        }
        const hit = parseStructuredAiText(rawText, label);
        if (hit) return hit;
      } catch (err) {
        errors.push(`${label}: ${String(err?.message || err)}`);
      }
    }
    return null;
  };

  const runGroqCustom = async (groqKey) => {
    const groqModels = rawImages.length
      ? ['meta-llama/llama-4-maverick-17b-128e-instruct', 'meta-llama/llama-4-scout-17b-16e-instruct']
      : ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
    for (const gModel of groqModels) {
      const label = `groq/${gModel} (key riêng)`;
      try {
        const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${groqKey}`,
          },
          body: JSON.stringify({
            model: gModel,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: buildVisionOpenAiContent() },
            ],
            temperature: mode === 'dayplan' ? 0.15 : 0.3,
            max_tokens: mode === 'flashcards' || mode === 'exam_pdf' || mode === 'quiz' ? 3200 : 2048,
            response_format: mode === 'chat' ? undefined : { type: 'json_object' },
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          errors.push(`${label}: ${data?.error?.message || `HTTP ${resp.status}`}`);
          continue;
        }
        const rawText = data?.choices?.[0]?.message?.content || '';
        if (!rawText) {
          errors.push(`${label}: Empty response`);
          continue;
        }
        const hit = parseStructuredAiText(rawText, label);
        if (hit) return hit;
      } catch (err) {
        errors.push(`${label}: ${String(err?.message || err)}`);
      }
    }
    return null;
  };

  const runCfRestCustom = async (accountId, apiToken, orderedModels) => {
    const modelsToTry = rawImages.length
      ? (cfVisionModels.includes(preferred) ? [preferred, ...cfVisionModels.filter((m) => m !== preferred)] : cfVisionModels).slice(0, 2)
      : orderedModels;
    for (const cfModel of modelsToTry) {
      const label = `${cfModel} (CF riêng)`;
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), rawImages.length ? 42000 : 25000);
      try {
        const resp = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${cfModel}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiToken}`,
          },
          signal: ctrl.signal,
          body: JSON.stringify({
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: buildVisionOpenAiContent() },
            ],
            temperature: mode === 'dayplan' ? 0.15 : 0.3,
            max_tokens: rawImages.length ? 2200 : (mode === 'flashcards' || mode === 'exam_pdf' || mode === 'quiz' ? 3000 : 1800),
          }),
        });
        const data = await resp.json();
        if (!resp.ok || data?.success === false) {
          const msg = data?.errors?.[0]?.message || `HTTP ${resp.status}`;
          errors.push(`${label}: ${msg}`);
          continue;
        }
        const aiResp = data?.result;
        const rawText = extractCfAiText(aiResp);
        if (!rawText) {
          errors.push(`${label}: Empty response`);
          continue;
        }
        const hit = parseStructuredAiText(rawText, label);
        if (hit) return hit;
      } catch (err) {
        errors.push(`${label}: ${String(err?.message || err)}`);
      } finally {
        clearTimeout(t);
      }
    }
    return null;
  };

  const extractCfAiText = (aiResp) => {
    if (!aiResp) return '';
    if (typeof aiResp.response === 'string') return aiResp.response;
    if (aiResp.response && typeof aiResp.response === 'object') return JSON.stringify(aiResp.response);
    const choiceContent = aiResp?.choices?.[0]?.message?.content;
    if (typeof choiceContent === 'string') return choiceContent;
    if (Array.isArray(choiceContent)) {
      return choiceContent.map((p) => (typeof p === 'string' ? p : String(p?.text || ''))).join('\n').trim();
    }
    return '';
  };

  const runCfList = async (orderedModels) => {
    if (!env.AI || typeof env.AI.run !== 'function') return null;
    const modelsToTry = rawImages.length
      ? (cfVisionModels.includes(preferred) ? [preferred, ...cfVisionModels.filter((m) => m !== preferred)] : cfVisionModels).slice(0, 2)
      : orderedModels;
    const perModelTimeoutMs = rawImages.length ? 42000 : 25000;
    for (const cfModel of modelsToTry) {
      let timeoutId = null;
      try {
        const aiResp = await Promise.race([
          env.AI.run(cfModel, {
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: buildVisionOpenAiContent() },
            ],
            temperature: mode === 'dayplan' ? 0.15 : 0.3,
            max_tokens: rawImages.length ? 2200 : (mode === 'flashcards' || mode === 'exam_pdf' || mode === 'quiz' ? 3000 : 1800),
          }),
          new Promise((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error(`Timeout ${Math.round(perModelTimeoutMs / 1000)}s`)), perModelTimeoutMs);
          }),
        ]);
        const rawText = extractCfAiText(aiResp);
        if (!rawText) {
          errors.push(`${cfModel}: Empty response`);
          continue;
        }
        const hit = parseStructuredAiText(rawText, cfModel);
        if (hit) return hit;
      } catch (err) {
        errors.push(`${cfModel}: ${String(err?.message || err)}`);
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    }
    return null;
  };

  const runOpenAiCompatList = async ({ baseUrl, apiKey, models, providerLabel, supportsJsonFormat = true }) => {
    const rawClean = stripAiProviderPrefix(apiKey);
    if (!rawClean) return null;
    // Support optional "API_KEY|ENDPOINT_ID" (useful for BytePlus ModelArk custom endpoints ep-...)
    const pipeIdx = rawClean.indexOf('|');
    const tokenOnly = pipeIdx > 0 ? rawClean.slice(0, pipeIdx).trim() : rawClean;
    const customEndpointId = pipeIdx > 0 ? rawClean.slice(pipeIdx + 1).trim() : '';
    const finalModels = customEndpointId
      ? [customEndpointId, ...models.filter((m) => m !== customEndpointId)]
      : models;

    for (const mdl of finalModels) {
      const label = `${providerLabel}/${mdl}`;
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), rawImages.length ? 42000 : 30000);
      try {
        const bodyObj = {
          model: mdl,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: buildVisionOpenAiContent() },
          ],
          temperature: mode === 'dayplan' ? 0.15 : 0.3,
          max_tokens: mode === 'flashcards' || mode === 'exam_pdf' || mode === 'quiz' ? 3200 : 2048,
        };
        if (supportsJsonFormat && mode !== 'chat' && !/qwq|thinking|magistral/i.test(mdl)) {
          bodyObj.response_format = { type: 'json_object' };
        }
        const resp = await fetch(baseUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tokenOnly}`,
          },
          signal: ctrl.signal,
          body: JSON.stringify(bodyObj),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          errors.push(`${label}: ${data?.error?.message || data?.message || `HTTP ${resp.status}`}`);
          continue;
        }
        const choiceMsg = data?.choices?.[0]?.message;
        let rawText = '';
        if (typeof choiceMsg?.content === 'string') rawText = choiceMsg.content;
        else if (Array.isArray(choiceMsg?.content)) {
          rawText = choiceMsg.content.map((p) => (typeof p === 'string' ? p : String(p?.text || ''))).join('\n').trim();
        }
        if (!rawText) {
          errors.push(`${label}: Empty response`);
          continue;
        }
        const hit = parseStructuredAiText(rawText, label);
        if (hit) return hit;
      } catch (err) {
        errors.push(`${label}: ${String(err?.message || err)}`);
      } finally {
        clearTimeout(t);
      }
    }
    return null;
  };

  const getMistralModels = () => {
    const pref = preferred.startsWith('mistral:') ? preferred.slice(8).trim() : '';
    const defaults = rawImages.length
      ? ['mistral-small-latest', 'pixtral-12b-2409', 'magistral-medium-latest']
      : ['magistral-medium-latest', 'magistral-small-latest', 'mistral-small-latest', 'codestral-latest'];
    return pref ? [pref, ...defaults.filter((m) => m !== pref)] : defaults;
  };

  const getAlibabaModels = () => {
    const pref = preferred.startsWith('alibaba:') ? preferred.slice(8).trim() : '';
    const defaults = rawImages.length
      ? ['qwen-vl-max', 'qwen-vl-plus']
      : ['qwq-plus', 'qwen-max', 'qwen-plus'];
    return pref ? [pref, ...defaults.filter((m) => m !== pref)] : defaults;
  };

  const getByteplusModels = () => {
    const pref = preferred.startsWith('byteplus:') ? preferred.slice(9).trim() : '';
    const defaults = rawImages.length
      ? ['dola-seed-2-1-turbo-260628', 'seed-2-0-lite-260428', 'seed-2-0-pro-260328']
      : ['dola-seed-2-1-turbo-260628', 'seed-2-0-pro-260328', 'seed-2-0-lite-260428', 'dola-seed-2-0-code'];
    return pref ? [pref, ...defaults.filter((m) => m !== pref)] : defaults;
  };

  const orderedCf = preferred.startsWith('@cf/')
    ? [preferred, ...allCfModels.filter((m) => m !== preferred)]
    : allCfModels;

  // Priority 1: If Admin configured a dedicated API Key for this AI mode, use its account quota first!
  if (customKey) {
    if (customProvider === 'cloudflare') {
      const sepIdx = customKey.indexOf(':') >= 0 ? customKey.indexOf(':') : customKey.indexOf('|');
      const accId = sepIdx > 0 ? customKey.slice(0, sepIdx).trim() : '';
      const cfTok = sepIdx > 0 ? customKey.slice(sepIdx + 1).trim() : '';
      if (accId && cfTok) {
        const customCfHit = await runCfRestCustom(accId, cfTok, orderedCf);
        if (customCfHit) return customCfHit;
      }
    } else if (customProvider === 'groq') {
      const groqHit = await runGroqCustom(customKey);
      if (groqHit) return groqHit;
    } else if (customProvider === 'mistral') {
      const hit = await runOpenAiCompatList({
        baseUrl: 'https://api.mistral.ai/v1/chat/completions',
        apiKey: customKey,
        models: getMistralModels(),
        providerLabel: 'mistral (key riêng)',
      });
      if (hit) return hit;
    } else if (customProvider === 'alibaba') {
      const hit = await runOpenAiCompatList({
        baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',
        apiKey: customKey,
        models: getAlibabaModels(),
        providerLabel: 'alibaba (key riêng)',
      });
      if (hit) return hit;
    } else if (customProvider === 'byteplus') {
      const hit = await runOpenAiCompatList({
        baseUrl: 'https://ark.ap-southeast.bytepluses.com/api/v3/chat/completions',
        apiKey: customKey,
        models: getByteplusModels(),
        providerLabel: 'byteplus (key riêng)',
        supportsJsonFormat: true,
      });
      if (hit) return hit;
    } else {
      const customGemHit = await runGeminiList(customKey, 'key riêng');
      if (customGemHit) return customGemHit;
    }
  }

  // Priority 2: Route by selected primary/mode model provider
  if (preferred.startsWith('mistral:')) {
    const hit = await runOpenAiCompatList({
      baseUrl: 'https://api.mistral.ai/v1/chat/completions',
      apiKey: sharedMistralKey,
      models: getMistralModels(),
      providerLabel: 'mistral',
    });
    if (hit) return hit;
    if (!sharedMistralKey) errors.push('mistral: Chưa nhập API Key Mistral AI trong Cấu hình AI');
    const cfHit = await runCfList(allCfModels);
    if (cfHit) return cfHit;
  } else if (preferred.startsWith('alibaba:')) {
    const hit = await runOpenAiCompatList({
      baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',
      apiKey: sharedAlibabaKey,
      models: getAlibabaModels(),
      providerLabel: 'alibaba',
    });
    if (hit) return hit;
    if (!sharedAlibabaKey) errors.push('alibaba: Chưa nhập API Key Alibaba Cloud Model Studio trong Cấu hình AI');
    const cfHit = await runCfList(allCfModels);
    if (cfHit) return cfHit;
  } else if (preferred.startsWith('byteplus:')) {
    const hit = await runOpenAiCompatList({
      baseUrl: 'https://ark.ap-southeast.bytepluses.com/api/v3/chat/completions',
      apiKey: sharedByteplusKey,
      models: getByteplusModels(),
      providerLabel: 'byteplus',
      supportsJsonFormat: true,
    });
    if (hit) return hit;
    if (!sharedByteplusKey) errors.push('byteplus: Chưa nhập API Key BytePlus ModelArk trong Cấu hình AI');
    const cfHit = await runCfList(allCfModels);
    if (cfHit) return cfHit;
  } else if (preferred.startsWith('@cf/')) {
    const cfHit = await runCfList(orderedCf);
    if (cfHit) return cfHit;
    const gemHit = await runGeminiList(sharedGeminiKey);
    if (gemHit) return gemHit;
  } else {
    const gemHit = await runGeminiList(sharedGeminiKey);
    if (gemHit) return gemHit;
    const cfHit = await runCfList(allCfModels);
    if (cfHit) return cfHit;
  }

  throw new Error(errors.join(' | ') || 'Không gọi được dịch vụ AI');
}

function isSafePublicHttpUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^(\d{1,3}\.){3}\d{1,3}$/.test(host) ||
      host.includes(':')
    ) {
      return null;
    }
    return u.toString();
  } catch (_) {
    return null;
  }
}

async function fetchPublicJobUrlText(rawUrl) {
  const safeUrl = isSafePublicHttpUrl(rawUrl);
  if (!safeUrl) {
    throw new Error('Link tin tuyển dụng không hợp lệ (chỉ hỗ trợ URL công khai https://).');
  }
  const resp = await fetchWithTimeout(
    safeUrl,
    {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; KanoSinhVienBot/1.0; +https://kanosinhvien.pages.dev)',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
      },
      redirect: 'follow',
    },
    8000
  );
  if (!resp.ok) {
    throw new Error(`Trang tuyển dụng trả về mã ${resp.status}. Nếu trang yêu cầu đăng nhập (Facebook/Zalo), hãy copy nội dung tin dán vào ô bên dưới.`);
  }
  const html = (await resp.text()).slice(0, 260000);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
  const ldJsonSnippets = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const rawLd = String(m[1] || '').trim();
    if (!rawLd || rawLd.length > 25000) continue;
    if (/JobPosting|baseSalary|hiringOrganization|jobLocation/i.test(rawLd)) {
      ldJsonSnippets.push(rawLd.replace(/\s+/g, ' ').slice(0, 2000));
      if (ldJsonSnippets.length >= 2) break;
    }
  }
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
  const headerParts = [
    titleMatch ? `Tiêu đề trang: ${titleMatch[1].replace(/\s+/g, ' ').trim()}` : '',
    descMatch ? `Mô tả: ${descMatch[1].trim()}` : '',
    `URL nguồn: ${safeUrl}`,
    ldJsonSnippets.length ? `Structured JobPosting JSON-LD: ${ldJsonSnippets.join(' | ')}` : '',
  ].filter(Boolean);
  const combined = `${headerParts.join('\n')}\n\n${cleaned}`.trim();
  if (combined.length < 40) {
    throw new Error('Trang này dùng nội dung động hoặc yêu cầu đăng nhập nên không đọc tự động được. Hãy copy nội dung tin dán trực tiếp vào ô văn bản.');
  }
  return combined.slice(0, 5000);
}

async function handleAiAdvisorRequest(request, env) {
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ ok: false, error: 'Dữ liệu yêu cầu không hợp lệ.' }, 400);
  }

  const uid = String(body?.uid || '').trim();
  const authHeader = String(request.headers.get('Authorization') || '').trim();
  const idToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : String(body?.idToken || '').trim();
  const snapshot = body?.snapshot;
  const rawMode = String(body?.mode || 'academic').trim().toLowerCase();
  const mode = ['academic', 'study', 'flashcards', 'quiz', 'exam_pdf', 'dayplan', 'chat', 'finance', 'kanban', 'dailylog', 'health', 'jobs'].includes(rawMode) ? rawMode : 'academic';

  if (!uid || !idToken) {
    return jsonResponse({ ok: false, error: 'Vui lòng đăng nhập Google để sử dụng Trợ lý AI.' }, 401);
  }
  const aiBurst = checkBurstRateLimit('ai_advisor', uid, 10, 60_000);
  if (!aiBurst.allowed) {
    return jsonResponse(
      { ok: false, code: 'RATE_LIMITED', error: `Bạn thao tác quá nhanh, vui lòng đợi ${aiBurst.retryAfterSec} giây rồi thử lại.` },
      429
    );
  }
  if (!snapshot || typeof snapshot !== 'object') {
    return jsonResponse({ ok: false, error: 'Thiếu dữ liệu học tập để phân tích.' }, 400);
  }

  const verified = await verifyFirebaseUserIdToken(env, uid, idToken);
  if (!verified) {
    return jsonResponse({ ok: false, error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng tải lại trang.' }, 401);
  }

  try {
    const authQuery = await getFirebaseAuthQuery(env);
    const weekKey = getIsoWeekKeyVn();
    const [isAdminVal, subVal, usedVal, aiConfig, modeKeys] = await Promise.all([
      rtdbRequest(env, authQuery, `admins/${uid}`, 'GET').catch(() => false),
      rtdbRequest(env, authQuery, `subscriptions/${uid}`, 'GET').catch(() => null),
      rtdbRequest(env, authQuery, `ai_usage/${uid}/${weekKey}`, 'GET').catch(() => 0),
      loadAiRuntimeConfig(env, authQuery),
      loadAiModeKeys(env, authQuery),
    ]);

    const isAdmin = isAdminVal === true || isAdminVal === 'sub';
    const isPro =
      isAdmin ||
      Boolean(subVal && subVal.tier === 'pro' && subVal.active !== false && (!subVal.expiresAt || Number(subVal.expiresAt) > Date.now()));
    const limit = isAdmin ? 999 : isPro ? aiConfig.proWeeklyLimit : aiConfig.freeWeeklyLimit;
    const used = Math.max(0, Number(usedVal) || 0);

    if (!isAdmin && used >= limit) {
      return jsonResponse(
        {
          ok: false,
          code: 'QUOTA_EXCEEDED',
          error: isPro
            ? `Bạn đã dùng hết ${limit} lượt phân tích AI trong tuần này.`
            : `Bản Thường miễn phí ${limit} lượt phân tích AI/tuần. Nâng cấp Kano Pro để mở khóa ${aiConfig.proWeeklyLimit} lượt/tuần!`,
          quota: { used, limit, remaining: 0, isPro, weekKey },
        },
        429
      );
    }

    // Enforce tier-specific flashcard cap & lightweight model for Free users to preserve Neurons
    let effectiveSnapshot =
      mode === 'flashcards' && !isPro
        ? { ...snapshot, count: Math.min(5, Math.max(3, Number(snapshot?.count) || 5)) }
        : mode === 'flashcards'
        ? { ...snapshot, count: Math.min(12, Math.max(3, Number(snapshot?.count) || 8)) }
        : snapshot;

    if (mode === 'jobs' && snapshot?.jobUrl) {
      try {
        const fetchedText = await fetchPublicJobUrlText(snapshot.jobUrl);
        const manualText = String(snapshot?.rawText || '').trim();
        effectiveSnapshot = {
          ...snapshot,
          rawText: manualText ? `${manualText}\n\n--- Nội dung tải từ link thực tế ---\n${fetchedText}` : fetchedText,
        };
      } catch (fetchErr) {
        if (!String(snapshot?.rawText || '').trim()) {
          return jsonResponse({ ok: false, error: String(fetchErr?.message || fetchErr) }, 422);
        }
      }
    }
    const modeKeyOverride = modeKeys?.[mode] || '';
    const effectiveAiConfig = isPro || modeKeyOverride || aiConfig?.modeModels?.[mode]
      ? aiConfig
      : { ...aiConfig, primaryModel: '@cf/meta/llama-3.1-8b-instruct-fast' };

    const { model, result } = await callGeminiAdvisor(env, effectiveSnapshot, mode, effectiveAiConfig, modeKeyOverride, modeKeys);
    const nextUsed = used + 1;
    await rtdbRequest(env, authQuery, `ai_usage/${uid}/${weekKey}`, 'PUT', nextUsed).catch(() => {});

    return jsonResponse(
      {
        ok: true,
        mode,
        model,
        result,
        quota: {
          used: nextUsed,
          limit,
          remaining: Math.max(0, limit - nextUsed),
          isPro,
          weekKey,
        },
      },
      200
    );
  } catch (err) {
    const rawMsg = String(err?.message || err);
    const isNeuronExhausted = /4006|neurons|daily free allocation|resource_exhausted|quota exceeded/i.test(rawMsg);
    if (isNeuronExhausted) {
      // Alert Admin on Telegram once per day (deduped by date)
      try {
        const authQuery = await getFirebaseAuthQuery(env);
        const todayKey = getVietnamDateStr();
        const alerted = await rtdbRequest(env, authQuery, `ai_daily_limit_alert/${todayKey}`, 'GET').catch(() => null);
        if (!alerted) {
          await rtdbRequest(env, authQuery, `ai_daily_limit_alert/${todayKey}`, 'PUT', Date.now()).catch(() => {});
          await sendTelegramMessage(
            env,
            `⚠️ <b>CLOUDFLARE WORKERS AI ĐÃ CHẠM MỐC 10.000 NEURONS HÔM NAY (${escapeTgHtml(todayKey)})</b>\n` +
              `• Lượng sinh viên dùng Trợ lý AI hôm nay rất cao.\n` +
              `• Hệ thống sẽ tự reset vào <b>07:00 sáng mai</b> (hoặc bạn có thể chuyển sang model nhẹ <code>llama-3.1-8b-instruct</code> để tăng gấp 6 lần lượt miễn phí).`
          );
        }
      } catch (_) {}

      return jsonResponse(
        {
          ok: false,
          code: 'AI_DAILY_LIMIT',
          error:
            'Trợ lý AI hôm nay đã đạt giới hạn lượt phục vụ miễn phí trong ngày — hệ thống sẽ tự động mở lại vào 07:00 sáng mai!',
        },
        429
      );
    }
    return jsonResponse({ ok: false, error: `Lỗi AI: ${rawMsg}` }, 500);
  }
}

async function handleCancelProRequest(request, env, ctx) {
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ ok: false, error: 'Dữ liệu yêu cầu không hợp lệ.' }, 400);
  }
  const uid = String(body?.uid || '').trim();
  const authHeader = String(request.headers.get('Authorization') || '').trim();
  const idToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : String(body?.idToken || '').trim();

  if (!uid || !idToken) {
    return jsonResponse({ ok: false, error: 'Vui lòng đăng nhập Google để thực hiện.' }, 401);
  }
  const verified = await verifyFirebaseUserIdToken(env, uid, idToken);
  if (!verified) {
    return jsonResponse({ ok: false, error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' }, 401);
  }

  try {
    const authQuery = await getFirebaseAuthQuery(env);
    const existing = await rtdbRequest(env, authQuery, `subscriptions/${uid}`, 'GET').catch(() => null);
    const oldOrderCode = existing && existing.orderCode ? String(existing.orderCode) : '';
    const ops = [rtdbRequest(env, authQuery, `subscriptions/${uid}`, 'DELETE')];
    if (oldOrderCode) {
      ops.push(rtdbRequest(env, authQuery, `payment_orders/${oldOrderCode}`, 'DELETE').catch(() => {}));
    }
    await Promise.all(ops);
    runNonBlocking(
      ctx,
      sendTelegramMessage(
        env,
        `ℹ️ <b>NGƯỜI DÙNG TỰ HỦY GÓI KANO PRO</b>\n` +
          `• UID: <code>${escapeTgHtml(uid)}</code>\n` +
          (existing?.planId ? `• Gói cũ: <b>${escapeTgHtml(existing.planId)}</b>` : '')
      )
    );
    return jsonResponse({ ok: true }, 200);
  } catch (err) {
    return jsonResponse({ ok: false, error: `Không thể hủy gói lúc này: ${String(err?.message || err)}` }, 500);
  }
}

// ============================================================================
// WORKER ENTRYPOINT (HTTP + CRON)
// ============================================================================
async function handleAdminSetProRequest(request, env, ctx) {
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ ok: false, error: 'Dữ liệu yêu cầu không hợp lệ.' }, 400);
  }
  const actorUid = String(body?.actorUid || '').trim();
  const authHeader = String(request.headers.get('Authorization') || '').trim();
  const idToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : String(body?.idToken || '').trim();
  if (!actorUid || !idToken) {
    return jsonResponse({ ok: false, error: 'Thiếu thông tin xác thực Quản trị viên.' }, 401);
  }
  const verified = await verifyFirebaseUserIdToken(env, actorUid, idToken);
  if (!verified) {
    return jsonResponse({ ok: false, error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' }, 401);
  }

  try {
    const authQuery = await getFirebaseAuthQuery(env);
    const adminVal = await rtdbRequest(env, authQuery, `admins/${encodeURIComponent(actorUid)}`, 'GET');
    if (adminVal !== true && adminVal !== 'sub') {
      return jsonResponse({ ok: false, error: 'Chỉ Admin hoặc Phó Admin mới có quyền quản lý gói Pro.' }, 403);
    }

    const action = String(body?.action || 'set').trim().toLowerCase();
    if (action === 'list') {
      const subs = (await rtdbRequest(env, authQuery, 'subscriptions', 'GET')) || {};
      return jsonResponse({ ok: true, subscriptions: subs }, 200);
    }

    const targetUid = String(body?.targetUid || '').trim();
    const planId = String(body?.planId || '').trim().toLowerCase();
    if (!targetUid) {
      return jsonResponse({ ok: false, error: 'Thiếu UID thành viên cần cấp gói.' }, 400);
    }

    const now = Date.now();
    const existing = await rtdbRequest(env, authQuery, `subscriptions/${encodeURIComponent(targetUid)}`, 'GET').catch(() => null);
    const oldOrderCode = existing && existing.orderCode && existing.orderCode !== 'ADMIN_GRANT' ? String(existing.orderCode) : '';

    if (action === 'revoke' || planId === 'revoke' || planId === 'free') {
      const ops = [rtdbRequest(env, authQuery, `subscriptions/${encodeURIComponent(targetUid)}`, 'DELETE')];
      if (oldOrderCode) {
        ops.push(rtdbRequest(env, authQuery, `payment_orders/${encodeURIComponent(oldOrderCode)}`, 'DELETE').catch(() => {}));
      }
      await Promise.all(ops);
      runNonBlocking(
        ctx,
        sendTelegramMessage(
          env,
          `🛡️ <b>QUẢN TRỊ VIÊN ĐÃ GỠ GÓI KANO PRO</b>\n` +
            `• Thành viên UID: <code>${escapeTgHtml(targetUid)}</code>\n` +
            `• Thực hiện bởi: <code>${escapeTgHtml(actorUid)}</code>`
        )
      );
      return jsonResponse({ ok: true, revoked: true }, 200);
    }

    if (!['semester', 'yearly', 'lifetime'].includes(planId)) {
      return jsonResponse({ ok: false, error: 'Gói Pro không hợp lệ (chọn semester, yearly hoặc lifetime).' }, 400);
    }

    const YEARLY_MS = 365 * 24 * 60 * 60 * 1000;
    const expiresAt = planId === 'semester' ? now + SEMESTER_MS : planId === 'yearly' ? now + YEARLY_MS : 0;
    const planLabel = planId === 'semester' ? 'Học kỳ (4 tháng)' : planId === 'yearly' ? 'Năm học (12 tháng)' : 'Trọn đời';

    const subPayload = {
      tier: 'pro',
      planId,
      active: true,
      expiresAt,
      grantedBy: actorUid,
      grantedAt: now,
      paidAt: now,
      orderCode: 'ADMIN_GRANT',
    };
    const ops = [rtdbRequest(env, authQuery, `subscriptions/${encodeURIComponent(targetUid)}`, 'PUT', subPayload)];
    if (oldOrderCode) {
      ops.push(rtdbRequest(env, authQuery, `payment_orders/${encodeURIComponent(oldOrderCode)}`, 'DELETE').catch(() => {}));
    }
    await Promise.all(ops);
    runNonBlocking(
      ctx,
      sendTelegramMessage(
        env,
        `👑 <b>QUẢN TRỊ VIÊN ĐÃ CẤP KANO PRO</b>\n` +
          `• Thành viên UID: <code>${escapeTgHtml(targetUid)}</code>\n` +
          `• Gói: <b>${escapeTgHtml(planLabel)}</b>\n` +
          `• Cấp bởi: <code>${escapeTgHtml(actorUid)}</code>`
      )
    );
    return jsonResponse({ ok: true, planId, expiresAt, subscription: subPayload }, 200);
  } catch (err) {
    return jsonResponse({ ok: false, error: `Lỗi khi cập nhật gói Pro: ${String(err?.message || err)}` }, 500);
  }
}

async function handleAdminTickerFeedRequest(request, env) {
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ ok: false, error: 'Dữ liệu yêu cầu không hợp lệ.' }, 400);
  }
  const actorUid = String(body?.actorUid || '').trim();
  const authHeader = String(request.headers.get('Authorization') || '').trim();
  const idToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : String(body?.idToken || '').trim();
  if (!actorUid || !idToken) {
    return jsonResponse({ ok: false, error: 'Thiếu thông tin xác thực Quản trị viên.' }, 401);
  }
  const verified = await verifyFirebaseUserIdToken(env, actorUid, idToken);
  if (!verified) {
    return jsonResponse({ ok: false, error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' }, 401);
  }

  try {
    const authQuery = await getFirebaseAuthQuery(env);
    const adminVal = await rtdbRequest(env, authQuery, `admins/${encodeURIComponent(actorUid)}`, 'GET');
    if (adminVal !== true && adminVal !== 'sub') {
      return jsonResponse({ ok: false, error: 'Chỉ Admin hoặc Phó Admin mới có quyền quản lý tin thanh chạy.' }, 403);
    }

    const action = String(body?.action || '').trim().toLowerCase();
    if (action === 'add') {
      const text = String(body?.text || '').trim().slice(0, 240);
      if (!text) return jsonResponse({ ok: false, error: 'Nội dung tin không được để trống.' }, 400);
      const rawType = String(body?.type || 'announcement').trim().toLowerCase();
      const type = ['pro', 'donate', 'announcement'].includes(rawType) ? rawType : 'announcement';
      const icon = String(body?.icon || (type === 'pro' ? '👑' : type === 'donate' ? '💖' : '📢')).trim().slice(0, 8);
      const now = Date.now();
      const id = `pub_adm_${now}_${Math.random().toString(36).slice(2, 6)}`;
      const item = { id, type, icon, text, createdAt: now, authorUid: actorUid };
      await rtdbRequest(env, authQuery, `public_activity_feed/${encodeURIComponent(id)}`, 'PUT', item);
      return jsonResponse({ ok: true, item }, 200);
    }

    if (action === 'edit') {
      const id = String(body?.id || '').trim();
      const text = String(body?.text || '').trim().slice(0, 240);
      if (!id || !text) return jsonResponse({ ok: false, error: 'Thiếu mã tin hoặc nội dung mới.' }, 400);
      await rtdbRequest(env, authQuery, `public_activity_feed/${encodeURIComponent(id)}`, 'PATCH', {
        text,
        updatedAt: Date.now(),
      });
      return jsonResponse({ ok: true, id, text }, 200);
    }

    if (action === 'delete') {
      const id = String(body?.id || '').trim();
      if (!id) return jsonResponse({ ok: false, error: 'Thiếu mã tin cần xóa.' }, 400);
      await rtdbRequest(env, authQuery, `public_activity_feed/${encodeURIComponent(id)}`, 'DELETE');
      return jsonResponse({ ok: true, deletedId: id }, 200);
    }

    return jsonResponse({ ok: false, error: 'Hành động không hợp lệ.' }, 400);
  } catch (err) {
    return jsonResponse({ ok: false, error: `Lỗi cập nhật tin thanh chạy: ${String(err?.message || err)}` }, 500);
  }
}

async function cleanupExpiredPendingOrders(env, authQuery) {
  const now = Date.now();
  const roots = ['payment_orders', 'donation_orders'];
  const deleted = { payment_orders: 0, donation_orders: 0 };
  for (const root of roots) {
    try {
      const data = await rtdbRequest(env, authQuery, root, 'GET');
      if (!data || typeof data !== 'object') continue;
      const toDelete = [];
      for (const [code, order] of Object.entries(data)) {
        if (!order || typeof order !== 'object') continue;
        // Only delete unpaid 'pending' orders; preserve 'paid' and 'underpaid' records
        if (order.status !== 'pending') continue;
        const createdAt = Number(order.createdAt) || 0;
        const expiresAt = Number(order.expiresAt) || (createdAt > 0 ? createdAt + PENDING_ORDER_TTL_MS : 0);
        if (expiresAt > 0 && now > expiresAt) {
          toDelete.push(code);
        }
      }
      if (toDelete.length > 0) {
        await Promise.all(
          toDelete.map((code) =>
            rtdbRequest(env, authQuery, `${root}/${encodeURIComponent(code)}`, 'DELETE').catch(() => {})
          )
        );
        deleted[root] = toDelete.length;
      }
    } catch (_) {}
  }
  return deleted;
}

// ============================================================================
// STUDENT JOBS REAL-DATA AGGREGATOR (TIERS 2, 3, 4 VIA INTERMEDIARY APIS)
//   - Tier 2 (Part-time gần trọ): Serper.dev (Google VN) + JSearch (RapidAPI)
//   - Tier 3 (Thực tập / Kỹ năng): Jooble API + Serper.dev + JSearch
//   - Tier 4 (Trường & Chuỗi F&B/Bán lẻ): Serper.dev (chuỗi xác thực) + Apify Dataset
//   - Cached once into Firebase RTDB `public_student_jobs_feed` (2x/day via Cron)
// ============================================================================
const JOB_FEED_SCAM_FILTER_RE = /việc nhẹ lương cao|thu phí đồng phục|đóng phí thẻ|cọc\s*\d|giữ\s*(?:cccd|cmnd)|đánh đơn|nạp tiền nhận hoa hồng/i;

function inferJobTierFromItem(url, text, fallbackTier = 2) {
  const hay = `${url || ''} ${text || ''}`.toLowerCase();
  if (/circlek|gs25|ministop|highlandscoffee|jollibee|lotteria|thecoffeehouse|katinat|phuclong|trung tâm hỗ trợ sinh viên|đoàn thanh niên|hội sinh viên/.test(hay)) {
    return 4;
  }
  if (/topcv\.vn|ybox\.vn|glints\.com|vlance\.vn|thực tập|intern\b|freelance|cộng tác viên marketing|content|thiết kế/.test(hay)) {
    return 3;
  }
  if (/vieclamtot\.com|chotot\.com|vieclam24h\.vn|studentjob\.vn|vieclam\.net|part[\s-]?time|bán thời gian|phục vụ|pha chế|thu ngân|bán hàng|gia sư/.test(hay)) {
    return 2;
  }
  return fallbackTier;
}

function hashJobUrlId(str) {
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2, 33) ^ ch;
  }
  return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

function parseSalaryRangeVnd(salaryText, rawMin, rawMax) {
  let minVnd = Number(rawMin) || 0;
  let maxVnd = Number(rawMax) || 0;
  if (minVnd > 0 || maxVnd > 0) {
    return { minVnd, maxVnd: maxVnd || minVnd };
  }
  const s = String(salaryText || '').toLowerCase();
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
  if (nums.length >= 2) return { minVnd: Math.min(nums[0], nums[1]), maxVnd: Math.max(nums[0], nums[1]) };
  if (nums.length === 1) return { minVnd: nums[0], maxVnd: nums[0] };
  return { minVnd: 0, maxVnd: 0 };
}

function normalizeJobFeedItem(raw, defaultTier, sourceName, index = 0) {
  const url = isSafePublicHttpUrl(raw?.url || raw?.link || raw?.job_apply_link || '');
  const title = String(raw?.title || raw?.job_title || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  if (!url || !title) return null;
  const rawFullDesc = String(raw?.fullDescription || raw?.description || raw?.job_description || raw?.snippet || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const snippet = rawFullDesc.replace(/\s+/g, ' ').slice(0, 260);
  const fullDescription = rawFullDesc.slice(0, 2200);
  const requirement = String(raw?.requirement || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
  const benefits = Array.isArray(raw?.benefits)
    ? raw.benefits.map((b) => String(typeof b === 'object' ? b?.benefitValue || b?.name || '' : b).trim()).filter(Boolean).slice(0, 8)
    : [];
  const skills = Array.isArray(raw?.skills)
    ? raw.skills.map((s) => String(typeof s === 'object' ? s?.skillName || s?.name || '' : s).trim()).filter(Boolean).slice(0, 10)
    : [];
  const images = Array.isArray(raw?.images)
    ? raw.images.map((u) => isSafePublicHttpUrl(u)).filter(Boolean).slice(0, 6)
    : [];
  const logo = isSafePublicHttpUrl(raw?.logo || '') || '';
  const address = String(raw?.address || '').replace(/\s+/g, ' ').trim().slice(0, 180);
  const adListId = raw?.adListId ? String(raw.adListId).replace(/[^\d]/g, '') : '';
  const rawLat = Number(raw?.lat);
  const rawLng = Number(raw?.lng);
  const hasCoords = Number.isFinite(rawLat) && Number.isFinite(rawLng) && Math.abs(rawLat) > 0.1 && Math.abs(rawLng) > 0.1;

  const employer = String(raw?.employer || raw?.company || raw?.employer_name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const location = String(raw?.location || raw?.job_city || raw?.area || 'Việt Nam').replace(/\s+/g, ' ').trim().slice(0, 80);
  const salaryMatch = `${title} ${snippet}`.match(/(\d[\d.,]*\s*(?:k|nghìn|ngàn|tr|triệu|đ|vnđ)(?:\s*[-–~]\s*\d[\d.,]*\s*(?:k|nghìn|ngàn|tr|triệu|đ|vnđ))?(?:\s*\/\s*(?:giờ|h|buổi|ca|ngày|tháng))?)/i);
  const salaryText = String(raw?.salaryText || raw?.salary || (salaryMatch ? salaryMatch[1] : '') || 'Thương lượng').trim().slice(0, 70);
  const tier = Number(defaultTier) || 2;
  const jobType = String(
    raw?.jobType ||
      (/thực tập|intern/i.test(`${title} ${snippet}`)
        ? 'Thực tập (Intern)'
        : /freelance|remote/i.test(`${title} ${snippet}`)
        ? 'Freelance / Remote'
        : /gia sư/i.test(`${title} ${snippet}`)
        ? 'Gia sư'
        : 'Part-time')
  ).slice(0, 35);

  const salRange = parseSalaryRangeVnd(salaryText, raw?.salaryMinVnd, raw?.salaryMaxVnd);
  const isUrgent = Boolean(raw?.isUrgent) || /tuyển gấp|cần gấp|đi làm ngay|urgent/i.test(`${title} ${snippet}`);
  const hasGift = Boolean(raw?.hasGift) || /có thưởng|quà tặng|bao cơm|thưởng nóng|bonus|phụ cấp/i.test(`${title} ${snippet}`);
  const posterType =
    raw?.posterType ||
    (/đối tác|circle k|highlands|gs25|jollibee|golden gate|ministop|lotteria/i.test(`${employer} ${title}`)
      ? 'partner'
      : /công ty|tnhh|cổ phần|group|corp|ltd|jsc|co\.,/i.test(employer)
      ? 'company'
      : 'individual');

  const idHash = hashJobUrlId(`${url}#${tier}#${index}`);
  return {
    id: `jf_${tier}_${idHash}`,
    title,
    employer: employer || (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (_) { return 'Nhà tuyển dụng'; } })(),
    tier,
    jobType,
    salaryText,
    salaryMinVnd: salRange.minVnd,
    salaryMaxVnd: salRange.maxVnd,
    isUrgent,
    hasGift,
    posterType,
    location,
    address,
    snippet,
    fullDescription,
    ...(requirement ? { requirement } : {}),
    ...(benefits.length ? { benefits } : {}),
    ...(skills.length ? { skills } : {}),
    ...(logo ? { logo } : {}),
    ...(images.length ? { images } : {}),
    ...(adListId ? { adListId } : {}),
    ...(hasCoords ? { lat: Number(rawLat.toFixed(5)), lng: Number(rawLng.toFixed(5)) } : {}),
    url,
    source: sourceName,
    postedAt: Number(raw?.postedAt) || Date.now(),
  };
}

function detectSerperPlatformLabel(url) {
  const low = String(url || '').toLowerCase();
  if (low.includes('topcv.vn')) return 'TopCV.vn (Serper)';
  if (low.includes('topcv.vn')) return 'TopCV.vn';
  if (low.includes('vietnamworks.com')) return 'VietnamWorks';
  if (low.includes('linkedin.com')) return 'LinkedIn Jobs';
  if (low.includes('upwork.com')) return 'Upwork (Freelance)';
  if (low.includes('vieclam24h.vn')) return 'Vieclam24h (Serper)';
  if (low.includes('careerviet.vn')) return 'CareerViet.vn';
  if (low.includes('jobsgo.vn')) return 'JobsGO (Serper)';
  if (low.includes('studentjob.vn')) return 'StudentJob (Serper)';
  if (low.includes('ybox.vn')) return 'YBOX.vn (Serper)';
  if (low.includes('glints.com')) return 'Glints (Serper)';
  if (low.includes('itviec.com')) return 'ITviec.com';
  if (low.includes('topdev.vn')) return 'TopDev.vn';
  if (low.includes('vlance.vn')) return 'vLance (Serper)';
  if (low.includes('vieclamtot.com')) return 'Việc Làm Tốt (Serper)';
  if (low.includes('circlek.com.vn') || low.includes('highlandscoffee.com.vn') || low.includes('gs25.com.vn') || low.includes('jollibee.com.vn')) {
    return 'Chuỗi F&B (Serper)';
  }
  return 'Serper · Google VN';
}

async function fetchSerperJobsForQuery(env, query, tier) {
  const apiKey = String(env.SERPER_API_KEY || '').trim();
  if (!apiKey) return { items: [], status: 0, error: 'missing_key' };
  try {
    const resp = await fetchWithTimeout(
      'https://google.serper.dev/search',
      {
        method: 'POST',
        headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: query, gl: 'vn', hl: 'vi', num: 8 }),
      },
      9000
    );
    if (!resp.ok) {
      const txt = (await resp.text().catch(() => '')).slice(0, 120);
      return { items: [], status: resp.status, error: txt || `HTTP ${resp.status}` };
    }
    const data = await resp.json();
    const organic = Array.isArray(data?.organic) ? data.organic : [];
    const items = organic
      .map((item, idx) =>
        normalizeJobFeedItem(
          { title: item.title, snippet: item.snippet, url: item.link, location: /hà nội/i.test(query) ? 'Hà Nội' : /tp\.?hcm|hồ chí minh/i.test(query) ? 'TP.HCM' : 'Việt Nam' },
          tier,
          detectSerperPlatformLabel(item.link),
          idx
        )
      )
      .filter(Boolean);
    return { items, status: resp.status, error: '' };
  } catch (err) {
    return { items: [], status: 0, error: String(err?.message || err).slice(0, 120) };
  }
}

// Unified sanctioned platform collector via Serper Google VN
// Supports: ITviec, TopCV, LinkedIn, VietnamWorks, CareerViet, Upwork
async function fetchPlatformViaSerper(env, cfg) {
  const apiKey = String(env.SERPER_API_KEY || '').trim();
  if (!apiKey) return { items: [], status: 0, error: 'missing_key' };
  const {
    query,
    sourceLabel,
    tier = 3,
    fallbackCity = 'Việt Nam',
    urlMustInclude = '',
    titleStripRe = null,
    defaultJobType = 'Full-time',
    isRemotePlatform = false,
    num = 10,
  } = cfg || {};
  try {
    const resp = await fetchWithTimeout(
      'https://google.serper.dev/search',
      {
        method: 'POST',
        headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          q: query,
          gl: isRemotePlatform ? 'us' : 'vn',
          hl: isRemotePlatform ? 'en' : 'vi',
          num,
        }),
      },
      9000
    );
    if (!resp.ok) {
      const txt = (await resp.text().catch(() => '')).slice(0, 120);
      return { items: [], status: resp.status, error: txt || `HTTP ${resp.status}` };
    }
    const data = await resp.json();
    const organic = Array.isArray(data?.organic) ? data.organic : [];
    const items = organic
      .filter((item) => {
        const link = String(item?.link || '').toLowerCase();
        if (!item?.title || !link) return false;
        const isGoogleGoto = link.includes('google.com/goto') || link.includes('google.com/url');
        if (!isGoogleGoto && urlMustInclude && !link.includes(urlMustInclude)) return false;
        return true;
      })
      .map((item, idx) => {
        let rawTitle = String(item.title || '').trim();
        if (titleStripRe) rawTitle = rawTitle.replace(titleStripRe, '').trim();
        let cleanTitle = rawTitle;
        let company = `Nhà tuyển dụng ${sourceLabel}`;
        const parts = rawTitle.split(/\s+[-–|]\s+/);
        if (parts.length >= 2) {
          cleanTitle = parts[0].trim() || rawTitle;
          company = parts[1].trim() || company;
        }
        const hay = `${rawTitle} ${item.snippet || ''} ${item.link || ''}`;
        let location = isRemotePlatform ? 'Remote (Toàn cầu)' : fallbackCity;
        let lat = null;
        let lng = null;
        if (!isRemotePlatform) {
          if (/ho chi minh|hồ chí minh|tp\.?\s*hcm|sài gòn|thủ đức|bình thạnh|quận \d/i.test(hay)) {
            location = 'TP.HCM';
            lat = 10.7769;
            lng = 106.7009;
          } else if (/ha noi|hà nội|cầu giấy|đống đa|ba đình|thanh xuân|hà đông/i.test(hay)) {
            location = 'Hà Nội';
            lat = 21.0278;
            lng = 105.8342;
          } else if (/da nang|đà nẵng|hải châu/i.test(hay)) {
            location = 'Đà Nẵng';
            lat = 16.0544;
            lng = 108.2022;
          } else if (/remote|wfh|online|tại nhà/i.test(hay)) {
            location = 'Remote / Việt Nam';
          }
        }
        const salMatch = String(item.snippet || '').match(
          /(\$\s*\d[\d,.]*(?:\s*[-–]\s*\$?\s*\d[\d,.]*)?(?:\s*\/\s*(?:hr|hour|h))?|\d+(?:[.,]\d+)?\s*(?:[-–]\s*\d+(?:[.,]\d+)?)?\s*(?:triệu|tr|k\/giờ|k\/h|usd))/i
        );
        const inferredType = isRemotePlatform
          ? 'Remote / Freelance'
          : /intern|thực tập/i.test(hay)
          ? 'Thực tập (Intern)'
          : /part[\s-]?time|bán thời gian/i.test(hay)
          ? 'Part-time'
          : /remote|tại nhà|freelance/i.test(hay)
          ? 'Remote'
          : defaultJobType;
        return normalizeJobFeedItem(
          {
            title: cleanTitle,
            company,
            salary: salMatch ? salMatch[1] : `Thương lượng (Xem trên ${sourceLabel})`,
            location,
            address: location,
            lat,
            lng,
            snippet: item.snippet || '',
            fullDescription: item.snippet || '',
            jobType: inferredType,
            url: item.link,
            posterType: isRemotePlatform ? 'individual' : 'company',
          },
          tier,
          sourceLabel,
          idx
        );
      })
      .filter(Boolean);
    return { items, status: resp.status, error: '' };
  } catch (err) {
    return { items: [], status: 0, error: String(err?.message || err).slice(0, 120) };
  }
}

// Sanctioned ITviec collector via Serper Google VN (ITviec direct HTML is Cloudflare-protected)
async function fetchItviecViaSerper(env, query, fallbackCity = 'Việt Nam') {
  const apiKey = String(env.SERPER_API_KEY || '').trim();
  if (!apiKey) return { items: [], status: 0, error: 'missing_key' };
  try {
    const resp = await fetchWithTimeout(
      'https://google.serper.dev/search',
      {
        method: 'POST',
        headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: query, gl: 'vn', hl: 'vi', num: 12 }),
      },
      9000
    );
    if (!resp.ok) {
      const txt = (await resp.text().catch(() => '')).slice(0, 120);
      return { items: [], status: resp.status, error: txt || `HTTP ${resp.status}` };
    }
    const data = await resp.json();
    const organic = Array.isArray(data?.organic) ? data.organic : [];
    const items = organic
      .filter((item) => {
        const link = String(item?.link || '').toLowerCase();
        if (!item?.title || !link) return false;
        const isGoogleGoto = link.includes('google.com/goto') || link.includes('google.com/url');
        if (!isGoogleGoto && !link.includes('itviec.com/')) return false;
        if (!isGoogleGoto && /\/(blog|companies|reviews|salary|sign_in|about)\b/i.test(link)) return false;
        return true;
      })
      .map((item, idx) => {
        const rawTitle = String(item.title || '').replace(/\s*\|\s*ITviec.*$/i, '').trim();
        let cleanTitle = rawTitle;
        let company = 'Nhà tuyển dụng ITviec';
        const parts = rawTitle.split(/\s+[-–]\s+/);
        if (parts.length >= 2) {
          cleanTitle = parts.slice(0, -1).join(' - ').trim();
          company = parts[parts.length - 1].trim() || company;
        }
        const hay = `${rawTitle} ${item.snippet || ''} ${item.link || ''}`;
        let location = fallbackCity;
        let lat = null;
        let lng = null;
        if (/ho chi minh|hồ chí minh|tp\.?\s*hcm|sài gòn|thủ đức|quận \d/i.test(hay)) {
          location = 'TP.HCM';
          lat = 10.7769;
          lng = 106.7009;
        } else if (/ha noi|hà nội|cầu giấy|đống đa|ba đình|thanh xuân/i.test(hay)) {
          location = 'Hà Nội';
          lat = 21.0278;
          lng = 105.8342;
        } else if (/da nang|đà nẵng|hải châu/i.test(hay)) {
          location = 'Đà Nẵng';
          lat = 16.0544;
          lng = 108.2022;
        } else if (/remote|wfh|hybrid/i.test(hay)) {
          location = 'Remote / Việt Nam';
        }
        const salMatch = String(item.snippet || '').match(/(\$\s*\d[\d,.]*(?:\s*[-–]\s*\$?\s*\d[\d,.]*)?|\d+(?:[.,]\d+)?\s*(?:[-–]\s*\d+(?:[.,]\d+)?)?\s*(?:triệu|tr|usd))/i);
        return normalizeJobFeedItem(
          {
            title: cleanTitle,
            company,
            salary: salMatch ? salMatch[1] : 'Thương lượng (Xem trên ITviec)',
            location,
            address: location,
            lat,
            lng,
            snippet: item.snippet || '',
            fullDescription: item.snippet || '',
            jobType: /intern|thực tập/i.test(hay) ? 'Thực tập (Intern)' : /part[\s-]?time/i.test(hay) ? 'Part-time' : /remote/i.test(hay) ? 'Remote' : 'Full-time',
            url: item.link,
            posterType: 'company',
          },
          3,
          'ITviec.com',
          idx
        );
      })
      .filter(Boolean);
    return { items, status: resp.status, error: '' };
  } catch (err) {
    return { items: [], status: 0, error: String(err?.message || err).slice(0, 120) };
  }
}

// Optional Apify ITviec Dataset support (set via: npx wrangler secret put APIFY_ITVIEC_DATASET_URL)
async function fetchApifyItviecDataset(env) {
  const datasetUrl = isSafePublicHttpUrl(env.APIFY_ITVIEC_DATASET_URL || '');
  if (!datasetUrl) return { items: [], status: 0, error: 'missing_url' };
  try {
    const resp = await fetchWithTimeout(datasetUrl, {}, 12000);
    if (!resp.ok) return { items: [], status: resp.status, error: `HTTP ${resp.status}` };
    const list = await resp.json();
    if (!Array.isArray(list)) return { items: [], status: resp.status, error: 'invalid_json_array' };
    const items = list
      .slice(0, 40)
      .map((item, idx) =>
        normalizeJobFeedItem(
          {
            title: item.title || item.jobTitle || item.name,
            company: item.company || item.companyName || 'ITviec Employer',
            logo: item.companyLogo || item.logo || '',
            salary: item.salary || item.salaryText || 'Thương lượng',
            location: item.city || item.location || 'Việt Nam',
            address: item.address || item.location || '',
            snippet: String(item.description || item.summary || (Array.isArray(item.skills) ? `Kỹ năng: ${item.skills.join(', ')}` : '')).slice(0, 280),
            fullDescription: String(item.description || '').slice(0, 4500),
            jobType: item.jobType || (/intern|thực tập/i.test(String(item.title || '')) ? 'Thực tập (Intern)' : 'Full-time'),
            url: item.url || item.jobUrl || item.link,
            posterType: 'company',
            postedAt: item.postedAt ? Date.parse(item.postedAt) || Date.now() : Date.now(),
          },
          3,
          'ITviec.com (Apify)',
          idx
        )
      )
      .filter(Boolean);
    return { items, status: resp.status, error: '' };
  } catch (err) {
    return { items: [], status: 0, error: String(err?.message || err).slice(0, 120) };
  }
}

async function fetchJoobleJobs(env, keywords, location, tier) {
  const apiKey = String(env.JOOBLE_API_KEY || '').trim();
  if (!apiKey) return { items: [], status: 0, error: 'missing_key' };
  try {
    const resp = await fetchWithTimeout(
      `https://jooble.org/api/${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords, location, page: '1' }),
      },
      9000
    );
    if (!resp.ok) {
      const txt = (await resp.text().catch(() => '')).slice(0, 120);
      return { items: [], status: resp.status, error: txt || `HTTP ${resp.status}` };
    }
    const data = await resp.json();
    const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
    const items = jobs
      .slice(0, 10)
      .map((j) =>
        normalizeJobFeedItem(
          {
            title: j.title,
            company: j.company,
            salary: j.salary,
            location: j.location || location,
            snippet: j.snippet,
            url: j.link,
            postedAt: j.updated ? Date.parse(j.updated) || Date.now() : Date.now(),
          },
          tier,
          'Jooble API'
        )
      )
      .filter(Boolean);
    return { items, status: resp.status, error: '' };
  } catch (err) {
    return { items: [], status: 0, error: String(err?.message || err).slice(0, 120) };
  }
}

async function fetchJSearchJobs(env, query, employmentTypes, tier) {
  const apiKey = String(env.RAPIDAPI_JSEARCH_KEY || '').trim();
  if (!apiKey) return { items: [], status: 0, error: 'missing_key' };
  try {
    const params = new URLSearchParams({
      query,
      page: '1',
      num_pages: '1',
      country: 'vn',
      date_posted: 'month',
    });
    if (employmentTypes) params.set('employment_types', employmentTypes);
    const resp = await fetchWithTimeout(
      `https://jsearch.p.rapidapi.com/search?${params.toString()}`,
      {
        headers: {
          'x-rapidapi-key': apiKey,
          'x-rapidapi-host': 'jsearch.p.rapidapi.com',
        },
      },
      10000
    );
    if (!resp.ok) {
      const txt = (await resp.text().catch(() => '')).slice(0, 120);
      return { items: [], status: resp.status, error: txt || `HTTP ${resp.status}` };
    }
    const data = await resp.json();
    const list = Array.isArray(data?.data) ? data.data : [];
    const items = list
      .slice(0, 10)
      .map((j) => {
        const minSal = Number(j.job_min_salary) || 0;
        const maxSal = Number(j.job_max_salary) || 0;
        const salaryText =
          minSal && maxSal
            ? `${minSal.toLocaleString('vi-VN')}–${maxSal.toLocaleString('vi-VN')} ${j.job_salary_currency || 'VND'}`
            : minSal
            ? `Từ ${minSal.toLocaleString('vi-VN')} ${j.job_salary_currency || 'VND'}`
            : '';
        return normalizeJobFeedItem(
          {
            title: j.job_title,
            employer: j.employer_name,
            location: [j.job_city, j.job_country].filter(Boolean).join(', ') || 'Việt Nam',
            salaryText,
            snippet: j.job_description,
            url: j.job_apply_link || j.job_google_link,
            postedAt: j.job_posted_at_timestamp ? Number(j.job_posted_at_timestamp) * 1000 : Date.now(),
          },
          tier,
          'JSearch · Google Jobs'
        );
      })
      .filter(Boolean);
    return { items, status: resp.status, error: '' };
  } catch (err) {
    return { items: [], status: 0, error: String(err?.message || err).slice(0, 120) };
  }
}

async function fetchApifyTier4Dataset(env) {
  const datasetUrl = isSafePublicHttpUrl(env.APIFY_TIER4_DATASET_URL || '');
  if (!datasetUrl) return { items: [], status: 0, error: 'missing_url' };
  try {
    const resp = await fetchWithTimeout(datasetUrl, {}, 12000);
    if (!resp.ok) return { items: [], status: resp.status, error: `HTTP ${resp.status}` };
    const list = await resp.json();
    if (!Array.isArray(list)) return { items: [], status: resp.status, error: 'invalid_json_array' };
    const isVietnamWorks = /vietnamworks/i.test(datasetUrl);
    const defaultApifyTier = isVietnamWorks ? 3 : 4;
    const sourceLabel = isVietnamWorks ? 'Apify · VietnamWorks' : 'Apify · Chuỗi F&B';
    const items = list
      .slice(0, 40)
      .map((item, idx) =>
        normalizeJobFeedItem(
          {
            title: item.title || item.jobTitle || item.positionName || item.name,
            employer: item.company || item.companyName || item.employer || item.brand,
            location: item.locationCityVI || item.locationAddress || item.location || item.city || 'Việt Nam',
            salaryText: item.salaryText || item.prettySalary || item.salary,
            salaryMinVnd: Number(item.salaryMin) || 0,
            salaryMaxVnd: Number(item.salaryMax) || 0,
            isUrgent: Boolean(item.isUrgent),
            posterType: 'company',
            logo: item.companyLogo || '',
            address: item.locationAddress || '',
            lat: Number(item.latitude) || 0,
            lng: Number(item.longitude) || 0,
            snippet: item.description || item.snippet || '',
            fullDescription: item.description || item.snippet || '',
            requirement: item.requirement || '',
            benefits: Array.isArray(item.benefits) ? item.benefits : [],
            skills: Array.isArray(item.skills) ? item.skills : [],
            url: item.canonicalUrl || item.portalUrl || item.url || item.link || item.applyUrl,
            jobType: item.employmentType || item.jobLevelVI || '',
            postedAt: item.postedDate ? Date.parse(item.postedDate) || Date.now() : item.scrapedAt ? Date.parse(item.scrapedAt) || Date.now() : Date.now(),
          },
          defaultApifyTier,
          sourceLabel,
          idx
        )
      )
      .filter(Boolean);
    return { items, status: resp.status, error: '' };
  } catch (err) {
    return { items: [], status: 0, error: String(err?.message || err).slice(0, 120) };
  }
}

// Zero-key real Vietnamese public job feed: Việc Làm Tốt (Chợ Tốt Gateway)
async function fetchViecLamTotPublicJobs(query, tier, limit = 12) {
  try {
    const params = new URLSearchParams({ cg: '13010', limit: String(limit) });
    if (query) params.set('q', query);
    const resp = await fetchWithTimeout(
      `https://gateway.chotot.com/v1/public/ad-listing?${params.toString()}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0 (compatible; KanoSinhVien/1.0)',
        },
      },
      9000
    );
    if (!resp.ok) return { items: [], status: resp.status, error: `HTTP ${resp.status}` };
    const data = await resp.json();
    const ads = Array.isArray(data?.ads) ? data.ads : [];
    const items = ads
      .map((ad) => {
        const listId = ad?.list_id;
        if (!listId) return null;
        const loc = [ad.area_name, ad.region_name].filter(Boolean).join(', ') || 'Việt Nam';
        return normalizeJobFeedItem(
          {
            title: ad.subject,
            employer: ad.company_name || ad.account_name || 'Nhà tuyển dụng',
            salaryText: ad.price_string || 'Thương lượng',
            salaryMinVnd: Number(ad.price) || 0,
            posterType: ad.is_shop_verified ? 'partner' : ad.company_ad ? 'company' : 'individual',
            isUrgent: Boolean(ad.job_urgent_recruit_enabled),
            logo: ad.company_logo || ad.avatar || '',
            images: Array.isArray(ad.images) ? ad.images : [],
            adListId: String(listId),
            lat: Number(ad.latitude) || 0,
            lng: Number(ad.longitude) || 0,
            location: loc,
            address: ad.address || loc,
            fullDescription: ad.body || '',
            snippet: ad.body || '',
            url: `https://www.vieclamtot.com/viec-lam/${encodeURIComponent(String(listId))}.htm`,
            postedAt: Number(ad.list_time) || Date.now(),
          },
          tier,
          'Việc Làm Tốt (Chợ Tốt)'
        );
      })
      .filter(Boolean);
    return { items, status: resp.status, error: '' };
  } catch (err) {
    return { items: [], status: 0, error: String(err?.message || err).slice(0, 120) };
  }
}

// Zero-key real remote/freelance/intern job feed: Remotive public API (Tier 3)
async function fetchRemotivePublicJobs(limit = 8) {
  try {
    const resp = await fetchWithTimeout(
      `https://remotive.com/api/remote-jobs?limit=${limit}`,
      { headers: { Accept: 'application/json' } },
      9000
    );
    if (!resp.ok) return { items: [], status: resp.status, error: `HTTP ${resp.status}` };
    const data = await resp.json();
    const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
    const items = jobs
      .slice(0, limit)
      .map((j) =>
        normalizeJobFeedItem(
          {
            title: j.title,
            employer: j.company_name,
            salaryText: j.salary || 'Remote / Thỏa thuận',
            location: j.candidate_required_location || 'Remote',
            snippet: j.description,
            url: j.url,
            jobType: 'Freelance / Remote',
            postedAt: j.publication_date ? Date.parse(j.publication_date) || Date.now() : Date.now(),
          },
          3,
          'Remotive · Remote'
        )
      )
      .filter(Boolean);
    return { items, status: resp.status, error: '' };
  } catch (err) {
    return { items: [], status: 0, error: String(err?.message || err).slice(0, 120) };
  }
}

// Zero-key public JSON API: TopDev.vn (IT / Lập trình - Tier 3)
async function fetchTopDevPublicJobs(query = '', limit = 10) {
  try {
    const params = new URLSearchParams({
      'fields[job]': 'id,title,salary,company,addresses,detail_url,published',
      page: '1',
      locale: 'vi_VN',
      ordering: 'jobs_new',
    });
    if (query) params.set('q', query);
    const resp = await fetchWithTimeout(
      `https://api.topdev.vn/td/v2/jobs?${params.toString()}`,
      { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; KanoSinhVien/1.0)' } },
      9000
    );
    if (!resp.ok) return { items: [], status: resp.status, error: `HTTP ${resp.status}` };
    const data = await resp.json();
    const list = Array.isArray(data?.data) ? data.data : [];
    const items = list
      .slice(0, limit)
      .map((j, idx) => {
        const salVal = String(j?.salary?.value || '').trim();
        const loc =
          j?.addresses?.sort_addresses ||
          (Array.isArray(j?.addresses?.address_region_array) ? j.addresses.address_region_array.join(', ') : '') ||
          'Việt Nam';
        return normalizeJobFeedItem(
          {
            title: j.title,
            employer: j?.company?.display_name || 'TopDev Employer',
            logo: j?.company?.image_logo || '',
            salaryText: salVal || 'Thương lượng',
            location: loc,
            address: Array.isArray(j?.addresses?.full_addresses) ? j.addresses.full_addresses[0] || loc : loc,
            lat: Number(j?.addresses?.collection_addresses?.[0]?.latitude) || 0,
            lng: Number(j?.addresses?.collection_addresses?.[0]?.longitude) || 0,
            snippet: j?.published?.since ? `Đăng ${j.published.since} · CNTT / Lập trình` : 'Việc làm CNTT / Lập trình trên TopDev',
            url: j.detail_url,
            jobType: /intern|thực tập/i.test(String(j.title || '')) ? 'Thực tập (Intern)' : 'Full-time',
            postedAt: Date.now() - idx * 60_000,
          },
          3,
          'TopDev.vn (API)',
          idx
        );
      })
      .filter(Boolean);
    return { items, status: resp.status, error: '' };
  } catch (err) {
    return { items: [], status: 0, error: String(err?.message || err).slice(0, 120) };
  }
}

function isLikelyValidApiKey(val) {
  const s = String(val || '').trim();
  if (!s || s.length < 12) return false;
  if (/^#|wrangler|secret\s+put|tuỳ chọn|\s/.test(s)) return false;
  return true;
}

let cachedPublicJobsFeed = null;
let cachedPublicJobsFeedAt = 0;

async function syncPublicStudentJobsFeed(env, authQuery) {
  const activeProviders = ['vieclamtot', 'topdev', 'remotive'];
  const taggedTasks = [
    // Direct open public JSON APIs (zero API key required, 100% real data)
    { provider: 'vieclamtot', p: fetchViecLamTotPublicJobs('sinh vien', 2, 14) },
    { provider: 'vieclamtot', p: fetchViecLamTotPublicJobs('part time', 2, 12) },
    { provider: 'vieclamtot', p: fetchViecLamTotPublicJobs('thuc tap', 3, 10) },
    { provider: 'vieclamtot', p: fetchViecLamTotPublicJobs('highlands', 4, 6) },
    { provider: 'vieclamtot', p: fetchViecLamTotPublicJobs('circle k', 4, 6) },
    { provider: 'vieclamtot', p: fetchViecLamTotPublicJobs('jollibee', 4, 6) },
    { provider: 'topdev', p: fetchTopDevPublicJobs('intern', 10) },
    { provider: 'topdev', p: fetchTopDevPublicJobs('fresher', 10) },
    { provider: 'topdev', p: fetchTopDevPublicJobs('developer', 10) },
    { provider: 'remotive', p: fetchRemotivePublicJobs(6) },
  ];

  const serperTasks = [];
  // Serper Google VN covers all major VN & global job boards cleanly without anti-bot issues
  // Run in paced batches of 3 to avoid Serper free-tier burst rate limits (HTTP 429)
  if (isLikelyValidApiKey(env.SERPER_API_KEY)) {
    activeProviders.push('serper');
    serperTasks.push(
      // ITviec.com (2 targeted queries covering both /viec-lam-it & /it-jobs)
      { provider: 'itviec', run: () => fetchItviecViaSerper(env, 'site:itviec.com fresher OR intern OR junior "Ho Chi Minh" OR "Hồ Chí Minh"', 'TP.HCM') },
      { provider: 'itviec', run: () => fetchItviecViaSerper(env, 'site:itviec.com developer OR tester OR data "Ha Noi" OR "Hà Nội" OR remote', 'Hà Nội') },
      // TopCV.vn (2 targeted queries)
      {
        provider: 'topcv',
        run: () =>
          fetchPlatformViaSerper(env, {
            query: 'site:topcv.vn/viec-lam thực tập sinh OR fresher',
            sourceLabel: 'TopCV.vn',
            tier: 3,
            urlMustInclude: 'topcv.vn',
            titleStripRe: /\s*[-|]\s*TopCV.*$/i,
            num: 12,
          }),
      },
      {
        provider: 'topcv',
        run: () =>
          fetchPlatformViaSerper(env, {
            query: 'site:topcv.vn/viec-lam bán thời gian OR part time sinh viên',
            sourceLabel: 'TopCV.vn',
            tier: 2,
            urlMustInclude: 'topcv.vn',
            titleStripRe: /\s*[-|]\s*TopCV.*$/i,
            defaultJobType: 'Part-time',
            num: 12,
          }),
      },
      // LinkedIn Jobs Vietnam (2 targeted queries)
      {
        provider: 'linkedin',
        run: () =>
          fetchPlatformViaSerper(env, {
            query: 'site:linkedin.com/jobs intern OR fresher Vietnam',
            sourceLabel: 'LinkedIn Jobs',
            tier: 3,
            urlMustInclude: 'linkedin.com/jobs',
            titleStripRe: /\s*[-|]\s*LinkedIn.*$/i,
            num: 12,
          }),
      },
      {
        provider: 'linkedin',
        run: () =>
          fetchPlatformViaSerper(env, {
            query: 'site:linkedin.com/jobs developer OR marketing OR "part time" "Ho Chi Minh" OR "Hanoi"',
            sourceLabel: 'LinkedIn Jobs',
            tier: 3,
            urlMustInclude: 'linkedin.com/jobs',
            titleStripRe: /\s*[-|]\s*LinkedIn.*$/i,
            num: 12,
          }),
      },
      // VietnamWorks (Serper supplement alongside Apify Dataset)
      {
        provider: 'vietnamworks',
        run: () =>
          fetchPlatformViaSerper(env, {
            query: 'site:vietnamworks.com tuyển dụng thực tập OR fresher OR sinh viên',
            sourceLabel: 'VietnamWorks',
            tier: 3,
            urlMustInclude: 'vietnamworks.com',
            titleStripRe: /\s*[-|]\s*VietnamWorks.*$/i,
            num: 12,
          }),
      },
      // CareerViet.vn
      {
        provider: 'careerviet',
        run: () =>
          fetchPlatformViaSerper(env, {
            query: 'site:careerviet.vn tuyển dụng thực tập OR fresher OR bán thời gian',
            sourceLabel: 'CareerViet.vn',
            tier: 3,
            urlMustInclude: 'careerviet.vn',
            titleStripRe: /\s*[-|]\s*CareerViet.*$/i,
            num: 12,
          }),
      },
      // Upwork Freelance (English/US locale so Upwork returns full global remote gigs)
      {
        provider: 'upwork',
        run: () =>
          fetchPlatformViaSerper(env, {
            query: 'site:upwork.com/freelance-jobs web OR design OR video OR content OR "data entry"',
            sourceLabel: 'Upwork (Freelance)',
            tier: 3,
            urlMustInclude: 'upwork.com',
            titleStripRe: /\s*[-|]\s*Upwork.*$/i,
            isRemotePlatform: true,
            num: 12,
          }),
      },
      // Other VN boards & official F&B chains
      { provider: 'serper', run: () => fetchSerperJobsForQuery(env, 'site:vieclam24h.vn OR site:jobsgo.vn OR site:studentjob.vn việc làm sinh viên part time', 2) },
      { provider: 'serper', run: () => fetchSerperJobsForQuery(env, 'site:ybox.vn/tuyen-dung OR site:glints.com/vn OR site:vlance.vn thực tập sinh OR freelance', 3) },
      { provider: 'serper', run: () => fetchSerperJobsForQuery(env, 'site:circlek.com.vn OR site:highlandscoffee.com.vn OR site:gs25.com.vn OR site:jollibee.com.vn tuyển dụng', 4) }
    );
  }
  if (isLikelyValidApiKey(env.JOOBLE_API_KEY)) {
    activeProviders.push('jooble');
    taggedTasks.push(
      { provider: 'jooble', p: fetchJoobleJobs(env, 'part time', 'Ho Chi Minh', 2) },
      { provider: 'jooble', p: fetchJoobleJobs(env, 'intern', 'Vietnam', 3) }
    );
  }
  if (isLikelyValidApiKey(env.RAPIDAPI_JSEARCH_KEY)) {
    activeProviders.push('jsearch');
    taggedTasks.push(
      { provider: 'jsearch', p: fetchJSearchJobs(env, 'part time Ho Chi Minh', '', 2) },
      { provider: 'jsearch', p: fetchJSearchJobs(env, 'intern Vietnam', '', 3) },
      { provider: 'jsearch', p: fetchJSearchJobs(env, 'ITviec software developer fresher intern Vietnam', '', 3) }
    );
  }
  if (isSafePublicHttpUrl(env.APIFY_TIER4_DATASET_URL || '')) {
    activeProviders.push('apify_tier4');
    taggedTasks.push({ provider: 'apify_tier4', p: fetchApifyTier4Dataset(env) });
  }
  if (isSafePublicHttpUrl(env.APIFY_ITVIEC_DATASET_URL || '')) {
    activeProviders.push('apify_itviec');
    taggedTasks.push({ provider: 'apify_itviec', p: fetchApifyItviecDataset(env) });
  }

  if (taggedTasks.length === 0 && serperTasks.length === 0) {
    return { ok: false, configured: false, providers: [], count: 0, byTier: { 2: 0, 3: 0, 4: 0 }, diagnostics: {} };
  }

  // Run non-Serper providers + existing RTDB read in parallel with paced Serper batches (3 at a time, 350ms gap)
  const runSerperPaced = async () => {
    const results = [];
    for (let i = 0; i < serperTasks.length; i += 3) {
      const chunk = serperTasks.slice(i, i + 3);
      const chunkRes = await Promise.all(chunk.map((t) => t.run().then((res) => ({ provider: t.provider, ...res }))));
      results.push(...chunkRes);
      if (i + 3 < serperTasks.length) {
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    }
    return results;
  };

  const [directSettled, serperSettled, existingFeed] = await Promise.all([
    Promise.all(taggedTasks.map((t) => t.p.then((res) => ({ provider: t.provider, ...res })))),
    runSerperPaced(),
    rtdbRequest(env, authQuery, 'public_student_jobs_feed', 'GET').catch(() => null),
  ]);

  const settled = [...directSettled, ...serperSettled];
  const diagnostics = {};
  const rawItems = [];
  for (const r of settled) {
    if (!diagnostics[r.provider]) diagnostics[r.provider] = { count: 0, status: r.status || 0, error: '' };
    diagnostics[r.provider].count += Array.isArray(r.items) ? r.items.length : 0;
    if (r.status) diagnostics[r.provider].status = r.status;
    if (r.error && !diagnostics[r.provider].error) diagnostics[r.provider].error = r.error;
    if (Array.isArray(r.items)) rawItems.push(...r.items);
  }

  // Smart Merge: keep fresh items from previous syncs (<= 7 days old), deduplicate by URL (new overrides old)
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const nowTs = Date.now();
  const mergedByKey = new Map();
  const prevItems = Array.isArray(existingFeed?.items) ? existingFeed.items : [];
  for (const oldIt of prevItems) {
    if (!oldIt || !oldIt.title) continue;
    const age = nowTs - (Number(oldIt.postedAt) || 0);
    if (age > SEVEN_DAYS_MS) continue;
    const key = String(oldIt.url || oldIt.id || '').trim().toLowerCase();
    if (key) mergedByKey.set(key, oldIt);
  }
  for (const newIt of rawItems) {
    if (!newIt || !newIt.id) continue;
    const key = String(newIt.url || newIt.id || '').trim().toLowerCase();
    if (key) mergedByKey.set(key, newIt);
  }

  const items = Array.from(mergedByKey.values())
    .sort((a, b) => (Number(b.postedAt) || 0) - (Number(a.postedAt) || 0))
    .slice(0, 350)
    .map((item, idx) => ({ ...item, id: `${String(item.id).replace(/_\d+$/, '')}_${idx}` }));

  const byTier = { 2: 0, 3: 0, 4: 0 };
  items.forEach((it) => {
    if (byTier[it.tier] !== undefined) byTier[it.tier] += 1;
  });

  const payload = {
    updatedAt: nowTs,
    providers: activeProviders,
    byTier,
    diagnostics,
    items,
  };
  if (items.length > 0) {
    await rtdbRequest(env, authQuery, 'public_student_jobs_feed', 'PUT', payload);
    cachedPublicJobsFeed = payload;
    cachedPublicJobsFeedAt = Date.now();
  }
  return { ok: true, configured: true, providers: activeProviders, count: items.length, byTier, updatedAt: payload.updatedAt, items, diagnostics };
}

async function handleGetJobDetailRequest(request) {
  const url = new URL(request.url);
  const listId = String(url.searchParams.get('listId') || '').replace(/[^\d]/g, '');
  if (!listId) {
    return jsonResponse({ ok: false, error: 'Thiếu mã tin tuyển dụng.' }, 400);
  }
  try {
    const resp = await fetchWithTimeout(
      `https://gateway.chotot.com/v1/public/ad-listing/${encodeURIComponent(listId)}`,
      { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; KanoSinhVien/1.0)' } },
      9000
    );
    if (!resp.ok) {
      return jsonResponse({ ok: false, error: `Không tải được chi tiết tin (HTTP ${resp.status}).` }, 502);
    }
    const data = await resp.json();
    const ad = data?.ad || {};
    const adParams = data?.ad_params || {};
    const specs = Object.values(adParams)
      .filter((p) => p && p.label && p.value)
      .map((p) => ({ id: String(p.id || ''), label: String(p.label), value: String(p.value) }));

    const detail = {
      listId,
      title: String(ad.subject || ''),
      employer: String(ad.company_name || ad.account_name || 'Nhà tuyển dụng'),
      logo: isSafePublicHttpUrl(ad.company_logo || ad.avatar || '') || '',
      salaryText: String(ad.price_string || 'Thương lượng'),
      address: String(adParams?.address?.value || ad.address || [ad.ward_name, ad.area_name, ad.region_name].filter(Boolean).join(', ')),
      body: String(ad.body || '').trim(),
      images: Array.isArray(ad.images) ? ad.images.map((u) => isSafePublicHttpUrl(u)).filter(Boolean).slice(0, 8) : [],
      isUrgent: Boolean(ad.job_urgent_recruit_enabled),
      isVerifiedPartner: Boolean(ad.is_shop_verified),
      companyAd: Boolean(ad.company_ad),
      dateLabel: String(ad.date || ''),
      payType: String(adParams?.salary_type?.value || ''),
      education: String(adParams?.preferred_education?.value || ''),
      experience: String(adParams?.preferred_working_experience?.value || ''),
      gender: String(adParams?.preferred_gender?.value || ''),
      contractType: String(adParams?.contract_type?.value || ''),
      industry: String(adParams?.job_type?.value || ''),
      specs,
    };
    return new Response(JSON.stringify({ ok: true, detail }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=1800',
      },
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err?.message || err) }, 500);
  }
}

async function handleGetJobsFeedRequest(env) {
  const now = Date.now();
  if (cachedPublicJobsFeed && now - cachedPublicJobsFeedAt < 15 * 60_000) {
    return new Response(JSON.stringify({ ok: true, ...cachedPublicJobsFeed }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=900',
      },
    });
  }
  try {
    const authQuery = await getFirebaseAuthQuery(env);
    const data = await rtdbRequest(env, authQuery, 'public_student_jobs_feed', 'GET').catch(() => null);
    const feed = data && typeof data === 'object'
      ? {
          updatedAt: Number(data.updatedAt) || 0,
          providers: Array.isArray(data.providers) ? data.providers : [],
          byTier: data.byTier || { 2: 0, 3: 0, 4: 0 },
          items: Array.isArray(data.items) ? data.items : [],
        }
      : { updatedAt: 0, providers: [], byTier: { 2: 0, 3: 0, 4: 0 }, items: [] };
    cachedPublicJobsFeed = feed;
    cachedPublicJobsFeedAt = now;
    return new Response(JSON.stringify({ ok: true, ...feed }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=900',
      },
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err?.message || err), items: [] }, 500);
  }
}

async function handleRefreshJobsFeedRequest(request, env) {
  let body = {};
  try { body = await request.json(); } catch (_) {}
  const uid = String(body?.uid || '').trim();
  const authHeader = String(request.headers.get('Authorization') || '').trim();
  const idToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : String(body?.idToken || '').trim();
  if (!uid || !idToken) {
    return jsonResponse({ ok: false, error: 'Cần đăng nhập tài khoản Admin để làm mới nguồn việc làm.' }, 401);
  }
  const verified = await verifyFirebaseUserIdToken(env, uid, idToken);
  if (!verified) {
    return jsonResponse({ ok: false, error: 'Phiên đăng nhập không hợp lệ.' }, 401);
  }
  const authQuery = await getFirebaseAuthQuery(env);
  const adminVal = await rtdbRequest(env, authQuery, `admins/${uid}`, 'GET').catch(() => false);
  if (adminVal !== true && adminVal !== 'sub') {
    return jsonResponse({ ok: false, error: 'Chỉ Admin mới có quyền làm mới nguồn việc làm hệ thống.' }, 403);
  }
  const res = await syncPublicStudentJobsFeed(env, authQuery);
  if (!res.configured) {
    return jsonResponse(
      {
        ok: false,
        configured: false,
        error:
          'Chưa nạp API key trung gian trên Cloudflare Worker. Hãy chạy: npx wrangler secret put SERPER_API_KEY (hoặc JOOBLE_API_KEY / RAPIDAPI_JSEARCH_KEY / APIFY_TIER4_DATASET_URL).',
      },
      400
    );
  }
  return jsonResponse(res, 200);
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return jsonResponse({ ok: true }, 200);
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'GET') {
      if (path === '/bot-info') {
        const botUsername = await getTelegramBotUsername(env);
        return jsonResponse({ ok: Boolean(botUsername), botUsername }, 200);
      }
      if (path === '/jobs/feed') {
        return handleGetJobsFeedRequest(env);
      }
      if (path === '/jobs/detail') {
        return handleGetJobDetailRequest(request);
      }
      return jsonResponse({
        ok: true,
        service: 'kano-sinh-vien-bank-webhook',
        telegramConfigured: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
      }, 200);
    }

    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
    }

    // Route 1: Telegram Bot Admin Webhook
    if (path === '/telegram') {
      return handleTelegramUpdate(request, env);
    }

    // Route 2: Student Feedback Realtime Alert
    if (path === '/notify-feedback') {
      return handleFeedbackNotification(request, env);
    }

    // Route 3: AI Academic Advisor (Gemini / Cloudflare / Groq)
    if (path === '/ai-advisor') {
      return handleAiAdvisorRequest(request, env);
    }

    // Route 3b: Super-Admin Per-Mode AI API Keys (secure private RTDB storage)
    if (path === '/admin-ai-keys') {
      return handleAdminAiKeysRequest(request, env);
    }

    // Route 4: Self-service Cancel Kano Pro
    if (path === '/cancel-pro') {
      return handleCancelProRequest(request, env, ctx);
    }

    // Route 5: Admin / Sub-Admin Grant or Revoke Kano Pro
    if (path === '/admin-set-pro') {
      return handleAdminSetProRequest(request, env, ctx);
    }

    // Route 6: Admin / Sub-Admin Manage Public Ticker Feed (Add / Edit / Delete)
    if (path === '/admin-ticker-feed') {
      return handleAdminTickerFeedRequest(request, env);
    }

    // Route 6b: Admin Trigger Real-Data Student Jobs Feed Refresh (Tiers 2, 3, 4)
    if (path === '/jobs/refresh') {
      return handleRefreshJobsFeedRequest(request, env);
    }

    // Route 7: Multi-Tenant Personal Bank Webhook (BYO-SePay / iOS Shortcut / Android MacroDroid)
    const userBankMatch = path.match(/^\/user-bank-webhook\/([^/]+)\/([^/]+)$/);
    if (userBankMatch) {
      const targetUid = decodeURIComponent(userBankMatch[1]);
      const targetToken = decodeURIComponent(userBankMatch[2]);
      return handleUserBankWebhookRequest(request, env, targetUid, targetToken);
    }

    // Route 3 (Default): SePay / Casso Bank Webhook
    if (!verifyWebhookSecret(request, env)) {
      return jsonResponse({ ok: false, error: 'Unauthorized webhook secret' }, 401);
    }

    let payload;
    try {
      payload = await request.json();
    } catch (_) {
      return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
    }

    const txs = extractBankTransactions(payload);
    if (txs.length === 0) {
      return jsonResponse({ ok: true, processed: [] }, 200);
    }

    try {
      const authQuery = await getFirebaseAuthQuery(env);
      const results = [];
      for (const tx of txs) {
        results.push(await processTransaction(env, authQuery, tx, ctx));
      }
      return jsonResponse({ ok: true, processed: results }, 200);
    } catch (err) {
      return jsonResponse({ ok: false, error: String(err?.message || err) }, 500);
    }
  },

  async scheduled(event, env) {
    try {
      const authQuery = await getFirebaseAuthQuery(env);
      if (event.cron === '0 0 * * *') {
        // 07:00 VN: Admin morning schedule + daily cleanup + Tier 2-4 real jobs feed sync
        const [html] = await Promise.all([
          buildMorningScheduleHtml(env, authQuery),
          cleanupExpiredPendingOrders(env, authQuery),
          syncPublicStudentJobsFeed(env, authQuery).catch(() => {}),
        ]);
        await sendTelegramMessage(env, html);
      } else if (event.cron === '0 13 * * *') {
        // 20:00 VN: Nightly tomorrow-TKB reminder + evening Tier 2-4 real jobs feed sync
        await Promise.all([
          runNightlyTkbReminders(env, authQuery),
          syncPublicStudentJobsFeed(env, authQuery).catch(() => {}),
        ]);
      } else if (event.cron === '0 14 * * *') {
        // 21:00 VN: Admin daily finance summary
        const html = await buildDailyFinanceSummaryHtml(env, authQuery);
        await sendTelegramMessage(env, html);
      } else if (event.cron === '*/15 * * * *') {
        // Every 15m: 1-hour pre-exam reminder for all connected students
        await runExamOneHourReminders(env, authQuery);
      }
    } catch (_) {}
  },
};
