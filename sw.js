// TGL Hub service worker.
// Its jobs: make the Hub installable as an app, show a friendly page when there's no internet,
// and show call reminders (push notifications) sent by the Hub.
// It stores NO lead or customer data on the device: every page and every API call goes to the network.
const CACHE = 'tgl-hub-shell-v3';
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll([OFFLINE_URL])).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Only page loads of the Hub itself are handled; everything else (Supabase, files) goes straight to the network.
  if (req.method !== 'GET' || req.mode !== 'navigate' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
});

// ---- Call reminders ----
// Only links inside the Hub are opened from a notification.
function safeUrl(url) {
  try {
    const u = new URL(url || '/#/leads', self.location.origin);
    return u.origin === self.location.origin ? u.href : new URL('/#/leads', self.location.origin).href;
  } catch (e) {
    return new URL('/#/leads', self.location.origin).href;
  }
}

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { body: event.data ? event.data.text() : '' }; }
  const title = String(d.title || 'TGL Hub').slice(0, 120);
  event.waitUntil(self.registration.showNotification(title, {
    body: String(d.body || '').slice(0, 300),
    icon: '/icon-192.png',
    badge: '/badge-96.png',
    tag: d.tag ? String(d.tag) : undefined,
    renotify: !!d.tag,
    data: { url: safeUrl(d.url) },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = safeUrl(event.notification.data && event.notification.data.url);
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (new URL(w.url).origin === self.location.origin) {
        await w.focus();
        if ('navigate' in w) return w.navigate(url);
        return undefined;
      }
    }
    return self.clients.openWindow(url);
  })());
});
