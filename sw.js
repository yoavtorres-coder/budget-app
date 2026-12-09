// Service worker: שומר את קבצי האפליקציה כדי שתיפתח מהר ותעבוד גם בלי קליטה.
// אחרי כל שינוי בקבצים – להעלות את מספר הגרסה כדי שהמשתמשים יקבלו את העדכון.
const VERSION = 'v4';
const CACHE = `budget-${VERSION}`;
const LIB_CACHE = 'budget-lib-v1'; // ספריית Supabase מ-esm.sh (לא משתנה בין גרסאות שלנו)
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/app.js', 'js/store.js', 'js/charts.js', 'js/categories.js', 'js/config.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== LIB_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// מחזירים מהמטמון מיד ומעדכנים ברקע
function staleWhileRevalidate(cacheName, request) {
  return caches.open(cacheName).then(async (cache) => {
    const cached = await cache.match(request, { ignoreSearch: cacheName === CACHE });
    const network = fetch(request).then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    }).catch(() => cached);
    return cached || network;
  });
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin) e.respondWith(staleWhileRevalidate(CACHE, e.request));
  else if (url.hostname === 'esm.sh') e.respondWith(staleWhileRevalidate(LIB_CACHE, e.request));
  // בקשות ל-Supabase עצמו לא נוגעים – האפליקציה מטפלת בהן (מטמון נתונים + תור פעולות)
});
