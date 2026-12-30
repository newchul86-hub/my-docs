const V = 'mydocs-1', FILES = ['./', 'index.html', 'style.css', 'app.js', 'hwpx.js', 'manifest.json', 'icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const keep = r => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; };
  // 앱 파일은 새 버전 우선, 글꼴은 저장된 것 우선. 인터넷이 없으면 저장된 것을 쓴다.
  if (new URL(e.request.url).origin === location.origin) e.respondWith(fetch(e.request).then(keep).catch(() => caches.match(e.request)));
  else e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(keep)));
});
