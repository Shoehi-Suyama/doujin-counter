// 同じオリジンに他のアプリが同居しても干渉しないよう、キャッシュ名に接頭辞を付ける。
const PREFIX = 'doujin-counter-';
const CACHE = PREFIX + '__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (event) => {
  // skipWaiting はしない。販売中に新旧のファイルが入れ替わるのを避け、次回起動時に更新する。
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (c) => {
      const key = request.mode === 'navigate' ? './index.html' : request;
      const hit = await c.match(key, { ignoreSearch: true, ignoreVary: true });
      return hit || fetch(request);
    }),
  );
});
