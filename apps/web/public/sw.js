const CACHE_NAME = 'smartadvisor-offline-v1';
const OFFLINE_URLS = ['/student/schedule', '/student/dashboard', '/student/cgpa'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(OFFLINE_URLS)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  const isScheduleOrAppRoute =
    url.origin === self.location.origin ||
    url.pathname.includes('/api/auth/me') ||
    url.pathname.includes('/api/student/draft-plan') ||
    url.pathname.includes('/api/student/completed-courses') ||
    url.pathname.includes('/api/sections');

  if (!isScheduleOrAppRoute) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
