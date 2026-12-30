const VERSION = 'c7fdb9d9ba';
const SHELL = 'level-' + VERSION;
// Die Mess-Engine ist groß und ändert sich nicht mit der App, deshalb ein eigener Cache ohne Version.
const ENGINE = 'level-engine-1.5.0';
const FILES = ['./', 'css/app.css', 'js/app.js', 'js/logic.js', 'js/db.js', 'js/figure.js', 'js/body.js', 'js/ai.js', 'js/planner.js', 'js/push.js', 'img/berg.webp', 'fonts/mona-sans-latin-wdth-normal.woff2', 'icons/icon-180.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('level-') && k !== SHELL && k !== ENGINE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Safari zeigt die Mitteilungen selbst an, andere Browser brauchen diese beiden Schritte.
self.addEventListener('push', (e) => {
  const { title, navigate, ...options } = e.data.json().notification;
  e.waitUntil(self.registration.showNotification(title, { ...options, icon: 'icons/icon-180.png', data: navigate }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(([open]) => (open ? open.focus() : self.clients.openWindow(e.notification.data))));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const engine = url.pathname.includes('/vendor/');
  e.respondWith(
    caches.open(engine ? ENGINE : SHELL).then(async (c) => {
      const hit = await c.match(e.request.mode === 'navigate' ? './' : e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (engine && res.ok) await c.put(e.request, res.clone());
      return res;
    }),
  );
});
