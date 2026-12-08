/* Clima para Instaladores · service worker · v3.0.0 (07/12/2026)
   Modo "red primero": si hay conexión siempre llega la versión nueva.
   Solo guarda los archivos propios de la app. NO guarda mapa ni pronóstico
   (el mapa de OpenStreetMap no permite uso sin conexión; el último pronóstico
   lo guarda la app con su hora de descarga). Subir VERSION en cada cambio. */
const VERSION = 'clima-v3.0.0';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png',
  './icons/icon-512.png', './icons/apple-touch-icon.png', './ayuda/index.html'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('clima-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const saved = () => cache.match(req, { ignoreSearch: true })
      .then(r => r || (url.pathname.endsWith('/ayuda/') ? cache.match('./ayuda/index.html') : null))
      .then(r => r || (req.mode === 'navigate' ? cache.match('./index.html') : null));
    const network = fetch(req).then(res => {
      if (res.ok) cache.put(url.pathname, res.clone());
      return res;
    });
    network.catch(() => {}); // si se usó la copia, un fallo tardío no es error
    // Señal muy lenta: a los 4 s se usa la copia guardada (si existe)
    const slow = new Promise(ok => setTimeout(async () => ok(await saved()), 4000));
    try {
      return (await Promise.race([network, slow])) || (await network);
    } catch (err) {
      return (await saved()) || Response.error();
    }
  })());
});

/* ---- Aviso de la noche anterior (notificación push) ----
   El servidor manda un mensaje de datos {title, body, url, tag}. Siempre se muestra una notificación. */
self.addEventListener('push', e => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (_) { try { p = { body: e.data.text() }; } catch (__) { p = {}; } }
  const n = Object.assign({}, p.data || {}, p.notification || {});
  if (!n.title && !n.body && typeof p.title === 'string') Object.assign(n, p);
  e.waitUntil(self.registration.showNotification(String(n.title || 'Clima para Instaladores'), {
    body: String(n.body || 'Mirá el pronóstico de mañana.'),
    icon: './icons/icon-192.png',
    tag: String(n.tag || 'clima-aviso'),
    lang: 'es-AR',
    data: { url: String(n.url || './') }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const destino = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(lista => {
    for (const c of lista) { if (c.url.startsWith(self.registration.scope) && 'focus' in c) return c.focus(); }
    return self.clients.openWindow(destino);
  }));
});
