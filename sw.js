/* ============================================================
   ORI-CHALLENGE — SERVICE WORKER (Feature 6)
   Stratégie cache-first pour l'app shell, réseau pour le reste.
   OFFLINE (statut honnête, voir OFFLINE-STATUS.md) :
   - shell + styles + modules JS locaux : précachés (cache-first) ;
   - MediaPipe (WASM + modèle .task) : mis en cache au 1er chargement
     RÉUSSI (URLs versionnées, immuables) → offline complet ensuite ;
   - le modèle n'est PAS embarqué : impossible d'être offline au tout
     premier lancement sans réseau (limite documentée).
   Mise à jour avec force update (PW-07).
   ============================================================ */

const MEDIAPIPE_HOSTS = new Set(['cdn.jsdelivr.net', 'storage.googleapis.com']);

const CACHE = 'ori-challenge-v15';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-512-maskable.png',
  './styles/design-system.css',
  './styles/components.css',
  './styles/screens.css',
  './styles/animations.css',
  './styles/feature2.css',
  './styles/feature5.css',
  './styles/feature6.css',
  './modules/main.js',
  './modules/router.js',
  './modules/state.js',
  './modules/storage.js',
  './modules/video.js',
  './modules/modes.js',
  './modules/challenge.js',
  './modules/rythme.js',
  './modules/audio.js',
  './modules/magic.js',
  './modules/fun.js',
  './modules/stats.js',
  './modules/history.js',
  './modules/views.js',
  './modules/settings.js',
  './modules/share.js',
  './modules/onboarding.js',
  './modules/packs.js',
  './modules/toast.js',
  './modules/pwa.js',
  './modules/calibration.js',
  './modules/pose-scheduler.js',
  './modules/transform.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // On ne gère que les requêtes GET du même scope
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;

  // Cache-first pour l'app shell, les assets locaux ET MediaPipe (URLs
  // versionnées immuables). Le premier chargement en ligne met le tout en cache
  // → offline complet dès la 2e session.
  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached;
      return fetch(e.request)
        .then((res) => {
          const isLocalAsset = url.pathname.includes('/styles/') || url.pathname.includes('/modules/');
          if (res && res.ok && (isLocalAsset || MEDIAPIPE_HOSTS.has(url.hostname))) {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, clone));
          }
          return res;
        })
        .catch(() => {
          // Ne jamais servir le HTML de l'app shell pour des assets CSS/JS manquants
          if (e.request.mode === 'navigate') return caches.match('./index.html');
          return new Response('', { status: 404, statusText: 'Offline' });
        });
    })
  );
});

// Mise à jour : force le nouveau SW à prendre la main
self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});
