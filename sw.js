// 拾光日記 Service Worker：安裝時快取 App 外殼，之後可離線使用。
// 改動任何 JS／CSS／圖示時，升級 js/version.js 的 APP_VERSION，並同步修改這裡的 VERSION（單元測試會檢查兩者一致、SHELL 完整）。
const VERSION = '0.5.0';
const CACHE = `shiguang-${VERSION}`;
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/mark.svg',
  './images/desk.svg',
  './js/app.js',
  './js/backup.js',
  './js/db.js',
  './js/diary.js',
  './js/export/cover-layout.js',
  './js/export/docx-builder.js',
  './js/export/export-file.js',
  './js/export/layout.js',
  './js/export/naming.js',
  './js/export/photo-fit.js',
  './js/export/preview.js',
  './js/image.js',
  './js/lock-core.js',
  './js/lock-ui.js',
  './js/mood.js',
  './js/selection.js',
  './js/ui.js',
  './js/vendor-loader.js',
  './js/version.js',
  './js/views/editor.js',
  './js/views/export.js',
  './js/views/home.js',
  './js/views/settings.js',
  './vendor/docx.mjs',
  './vendor/jszip.min.js',
];

self.addEventListener('install', (event) => {
  // 不自動 skipWaiting：等使用者在畫面上按「更新」，避免寫到一半被重新整理
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('shiguang-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === 'navigate') {
      // 開啟 App：先用快取的頁面（離線也能開），網路可用時不影響
      return (await cache.match('./index.html')) || fetch(req);
    }
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    return fetch(req);
  })());
});
