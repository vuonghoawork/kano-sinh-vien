const CACHE_NAME = 'kano-sv-pwa-v472';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/tailwind.css',
  './css/themes.css',
  './js/storage-engine.js',
  './js/themes.js',
  './js/achievements.js',
  './js/life-modules.js',
  './js/warmup-games.js',
  './js/profile.js',
  './js/tasks.js',
  './js/floating-ui.js',
  './js/study.js',
  './js/daily-log.js',
  './js/grades.js',
  './js/exams.js',
  './js/smart-reminders.js',
  './js/command-palette.js',
  './js/mobile-gestures.js',
  './js/vietqr-assets.js',
  './js/cloud-sync.js?v=472',
  './js/pro-plan.js',
  './js/ai-advisor.js',
  './js/study-flashcards.js',
  './js/ai-chatbot.js',
  './js/celestial-sky.js',
  './js/activity-ticker.js',
  './js/feedback.js',
  './js/seasonal-fx.js',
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

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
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
  const isSameOrigin = url.origin === self.location.origin;

  if (isSameOrigin) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request).then((res) => res || caches.match('./index.html')))
    );
  } else {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const fetchPromise = fetch(event.request)
          .then((response) => {
            if (response && response.status === 200) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
  }
});
