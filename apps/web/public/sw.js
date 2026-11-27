/* Codifykit Sales — service worker for the iPhone web app (/m). Push notifications + offline shell. */
const SHELL = 'ck-shell-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(['/m/']))
      .catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Network first for the app shell; never cache API calls.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/'))
    return;
  if (e.request.mode === 'navigate' && url.pathname.startsWith('/m')) {
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          const copy = r.clone();
          caches
            .open(SHELL)
            .then((c) => c.put('/m/', copy))
            .catch(() => {});
          return r;
        })
        .catch(() => caches.match('/m/')),
    );
  }
});

self.addEventListener('push', (e) => {
  let data;
  try {
    data = e.data ? e.data.json() : {};
  } catch {
    data = { title: 'Codifykit Sales', body: e.data ? e.data.text() : '' };
  }
  const title = data.title || 'Codifykit Sales';
  e.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/m/pwa-192.png',
      badge: '/m/pwa-192.png',
      data: data.data || {},
      tag: data.tag || undefined,
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const d = e.notification.data || {};
  const target = d.leadId ? `/m/lead/${d.leadId}` : d.type === 'new_leads' ? '/m/leads' : '/m/today';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (new URL(w.url).pathname.startsWith('/m')) {
          w.postMessage({ leadId: d.leadId });
          return w.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
