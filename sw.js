const CACHE_NAME = 'kano-sv-pwa-v676';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/tailwind.css',
  './css/themes.css?v=669',
  './js/storage-engine.js?v=475',
  './js/themes.js?v=627',
  './js/achievements.js',
  './js/life-modules.js?v=653',
  './js/warmup-games.js',
  './js/profile.js?v=614',
  './js/tasks.js?v=645',
  './js/floating-ui.js?v=553',
  './js/study.js?v=673',
  './js/exam-practice.js?v=676',
  './js/daily-log.js?v=634',
  './js/grades.js?v=470',
  './js/exams.js?v=470',
  './js/smart-reminders.js?v=470',
  './js/command-palette.js?v=470',
  './js/mobile-gestures.js?v=643',
  './js/vietqr-assets.js?v=470',
  './js/cloud-sync.js?v=675',
  './js/pro-plan.js?v=627',
  './js/ai-advisor.js?v=470',
  './js/study-quiz.js?v=672',
  './js/study-flashcards.js?v=663',
  './js/ai-chatbot.js?v=667',
  './js/celestial-sky.js?v=470',
  './js/activity-ticker.js?v=552',
  './js/feedback.js?v=470',
  './js/cv-studio.js?v=562',
  './js/student-jobs.js?v=612',
  './js/student-toolkits.js?v=590',
  './js/playbooks.js?v=614',
  './js/reserves.js?v=600',
  './js/seasonal-fx.js?v=627',
  './js/navigation-actions.js',
  './js/name-marquee.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/seasons/spring-blossom.svg',
  './icons/seasons/spring-sprout.svg',
  './icons/seasons/spring-petals.svg',
  './icons/seasons/summer-surf.svg',
  './icons/seasons/autumn-maple.svg',
  './icons/seasons/winter-frost.svg',
];

const EXTERNAL_SCRIPTS = [
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js',
  'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js',
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js',
  'https://cdn.jsdelivr.net/npm/lucide@0.475.0/dist/umd/lucide.min.js',
  ...['app', 'auth', 'database'].map((name) => `https://www.gstatic.com/firebasejs/10.12.5/firebase-${name}-compat.js`),
];
const appHome = new URL('./', self.registration.scope);
const appIndex = new URL('./index.html', appHome);
const localAssets = new Set(APP_SHELL.map((asset) => new URL(asset, appHome).href));

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    await Promise.allSettled(EXTERNAL_SCRIPTS.map(async (url) => {
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (response.ok) await cache.put(url, response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('kano-sv-pwa-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { targetTab, reminderId } = event.notification.data || {};
  const home = new URL(self.registration.scope);
  const index = new URL('index.html', home);
  if (targetTab) index.hash = targetTab;
  if (reminderId) index.searchParams.set('kanoReminder', reminderId);

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = windows.find((client) => {
      const url = new URL(client.url);
      return url.origin === home.origin && (url.pathname === home.pathname || url.pathname === index.pathname);
    });
    if (!app) {
      await self.clients.openWindow(index.href);
      return;
    }
    await app.focus();
    app.postMessage({ type: 'kano-reminder-open-tab', targetTab, reminderId });
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || event.request.cache === 'no-store') return;

  const url = new URL(event.request.url);
  const isAppNavigation = event.request.mode === 'navigate' && url.origin === appHome.origin &&
    (url.pathname === appHome.pathname || url.pathname === appIndex.pathname);
  if (isAppNavigation) {
    event.respondWith(fetch(event.request).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(appIndex.href)) || Response.error();
    }));
    return;
  }

  if (!localAssets.has(url.href) && !EXTERNAL_SCRIPTS.includes(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(event.request);
    if (cached) return cached;
    const response = await fetch(event.request);
    if (response.ok || response.type === 'opaque') await cache.put(event.request, response.clone());
    return response;
  })());
});
