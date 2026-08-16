/* ============================================================
   ORI-CHALLENGE — SERVICE WORKER (Feature 6)
   Stratégie cache-first pour TOUT le shell, y compris MediaPipe.
   OFFLINE RÉEL DÈS LE PREMIER LANCEMENT (voir OFFLINE-STATUS.md) :
   - shell + styles + modules JS locaux : précachés (cache-first) ;
   - MediaPipe versionné localement dans vendor/mediapipe/0.10.14/
     (bundle ESM + WASM SIMD/nosimd + modèle pose_landmarker_lite.task,
     provenance + sha256 dans vendor/README.md) → plus AUCUNE dépendance
     runtime au CDN → calibration/run fonctionnent hors-ligne dès la 1re
     installation ;
   - Google Fonts (index.html) reste un embellissement réseau non bloquant :
     fallback système (--font-body: sans-serif / --font-mono: monospace).
   Install tolérante : un asset manquant (quota, 404) ne bloque pas le SW.
   Mise à jour avec force update (PW-07).
   ============================================================ */

const CACHE = 'ori-challenge-v25';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-512-maskable.png',
  './favicon.ico',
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
  './modules/camera-controller.js',
  './modules/confirm.js',
  './modules/modal.js',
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
  './modules/visibility-pause.js',
  './modules/calibration.js',
  './modules/pose-scheduler.js',
  './modules/pose-state.js',
  './modules/pose-worker.js',
  './modules/pose-worker-client.js',
  './modules/transform.js',
  // MediaPipe versionné localement (offline réel au 1er lancement)
  './vendor/mediapipe/0.10.14/vision_bundle.mjs',
  './vendor/mediapipe/0.10.14/wasm/vision_wasm_internal.js',
  './vendor/mediapipe/0.10.14/wasm/vision_wasm_internal.wasm',
  './vendor/mediapipe/0.10.14/wasm/vision_wasm_nosimd_internal.js',
  './vendor/mediapipe/0.10.14/wasm/vision_wasm_nosimd_internal.wasm',
  './vendor/mediapipe/0.10.14/pose_landmarker_lite.task'
];

self.addEventListener('install', (e) => {
  // Précache tolérant : chaque asset est tenté indépendamment — un échec isolé
  // (quota, 404) ne bloque pas l'installation ; le runtime cache (voir fetch)
  // couvre les manques à la 1re navigation en ligne.
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.allSettled(SHELL.map((a) => c.add(a))))
      .then((results) => {
        const failed = results.filter((r) => r.status === 'rejected').length;
        if (failed) console.warn(`[sw] ${failed}/${SHELL.length} assets non précachés`);
      })
      .then(() => self.skipWaiting())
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

  // Emscripten produit parfois un double slash entre le dossier WASM et le
  // binaire. Cache Storage considère ces deux URL comme distinctes : on
  // normalise la clé de lecture pour que MediaPipe reste réellement offline.
  const cacheRequest = e.request.url.includes('/wasm//')
    ? new Request(e.request.url.replace('/wasm//', '/wasm/'), e.request)
    : e.request;

  e.respondWith(
    caches.match(cacheRequest).then((cached) => {
      if (cached) return cached;
      return fetch(e.request)
        .then((res) => {
          // Runtime cache de rattrapage : assets locaux du scope (styles/modules)
          // servis en ligne → offline complet après la 1re navigation.
          const isLocalAsset = url.pathname.includes('/styles/')
            || url.pathname.includes('/modules/')
            || url.pathname.includes('/vendor/');
          if (res && res.ok && isLocalAsset) {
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
