/* ============================================================
   ORI-CHALLENGE — SERVICE WORKER (Feature 6) — GÉNÉRÉ par build.js
   ⚠️ NE PAS ÉDITER sw.js DIRECTEMENT : éditer sw.template.js puis
      `npm run build` (le nom de cache et la liste SHELL sont calculés
      automatiquement depuis le contenu des sources — plus de v25 manuel).
   Stratégie cache-first pour TOUT le shell, y compris MediaPipe.
   OFFLINE RÉEL DÈS LE PREMIER LANCEMENT (voir OFFLINE-STATUS.md) :
   - shell + styles + modules JS locaux : précachés (cache-first) ;
   - MediaPipe versionné localement dans vendor/mediapipe/<version>/
     (bundle ESM + WASM SIMD/nosimd + modèle .task, provenance + sha256
     dans vendor/README.md ; la version courante est définie par MP_VERSION
     dans build.js) → plus AUCUNE dépendance runtime au CDN →
     calibration/run fonctionnent hors-ligne dès la 1re installation ;
     Note : le modèle optionnel pose_landmarker_full.task est servi depuis
     la même origine mais volontairement HORS précache (voir build.js,
     SHELL_EXCLUDE) — il est mis en cache à son premier chargement ;
   - Polices vendored dans assets/fonts/ (Archivo + JetBrains Mono,
     2026-08-15) : précachées comme le reste du shell → zéro requête
     réseau pour l'affichage (vie privée + offline strict).
   Install : les assets CRITIQUES (shell, point d'entrée JS, CSS, manifest,
   bundle MediaPipe, WASM SIMD + glue, modèle lite) sont obligatoires — si
   l'un échoue, l'install échoue et l'ancien SW reste en place (SEC-04) ;
   les autres restent tolérants (le runtime cache couvre les manques).
   Précache en `cache: 'reload'` : jamais servi depuis le cache HTTP (SEC-02).
   Mise à jour pilotée par l'utilisateur (SEC-07) : plus de skipWaiting()
   automatique ; le nouveau SW attend le message SKIP_WAITING envoyé par
   modules/pwa.js (bannière « Mettre à jour », différée hors session).
   Première installation : aucun SW actif → activation immédiate naturelle.
   ============================================================ */

// Nom de cache = empreinte du contenu des sources (build.js). Toute
// modification d'un module/CSS/HTML change ce hash → nouveau cache →
// les caches obsolètes sont purgés à l'activation. Plus jamais de
// bump manuel « v25 ».
const CACHE = 'ori-challenge-v20963ff2e3';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './favicon.ico',
  './styles/app.css',
  './modules/audio.js',
  './modules/cal-constants.js',
  './modules/calibration.js',
  './modules/camera-controller.js',
  './modules/camera-debug.js',
  './modules/challenge.js',
  './modules/confirm.js',
  './modules/fun.js',
  './modules/ghost.js',
  './modules/history.js',
  './modules/magic.js',
  './modules/main.js',
  './modules/modal.js',
  './modules/modes.js',
  './modules/move-types.js',
  './modules/onboarding.js',
  './modules/packs.js',
  './modules/pose-scheduler.js',
  './modules/pose-share.js',
  './modules/pose-state.js',
  './modules/pose-worker-client.js',
  './modules/pose-worker.js',
  './modules/pwa.js',
  './modules/result-effects.js',
  './modules/router.js',
  './modules/rythme.js',
  './modules/session-core.js',
  './modules/session-logic.js',
  './modules/settings.js',
  './modules/share.js',
  './modules/state.js',
  './modules/stats.js',
  './modules/storage.js',
  './modules/toast.js',
  './modules/transform.js',
  './modules/video.js',
  './modules/views.js',
  './modules/visibility-pause.js',
  './vendor/mediapipe/1.0.1/pose_landmarker_lite.task',
  './vendor/mediapipe/1.0.1/vision_bundle.mjs',
  './vendor/mediapipe/1.0.1/wasm/vision_wasm_internal.js',
  './vendor/mediapipe/1.0.1/wasm/vision_wasm_internal.wasm',
  './vendor/mediapipe/1.0.1/wasm/vision_wasm_nosimd_internal.js',
  './vendor/mediapipe/1.0.1/wasm/vision_wasm_nosimd_internal.wasm',
  './assets/fonts/archivo-latin-ext.woff2',
  './assets/fonts/archivo-latin.woff2',
  './assets/fonts/fonts.css',
  './assets/fonts/jbmono-latin-ext.woff2',
  './assets/fonts/jbmono-latin.woff2',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512-maskable.png',
  './assets/icons/icon-512.png',
  './assets/icons/og-image.png',
];

// Préfixe commun des caches de l'app : seuls ceux-ci sont purgés à
// l'activation (SEC-03) — jamais les caches d'une autre app de l'origine.
const CACHE_PREFIX = 'ori-challenge-';

// Assets sans lesquels l'app ne démarre pas hors-ligne (SEC-04). Les chemins
// MediaPipe sont reconnus quelle que soit la version (vendor/mediapipe/<v>/).
const CRITICAL_ASSETS = [
  /^\.\/$/,
  /^\.\/index\.html$/,
  /^\.\/modules\/main\.js$/,
  /^\.\/styles\/app\.css$/,
  /^\.\/manifest\.json$/,
  /^\.\/vendor\/mediapipe\/[^/]+\/vision_bundle\.mjs$/,
  /^\.\/vendor\/mediapipe\/[^/]+\/wasm\/vision_wasm_internal\.(js|wasm)$/,
  /^\.\/vendor\/mediapipe\/[^/]+\/pose_landmarker_lite\.task$/
];
const isCritical = (asset) => CRITICAL_ASSETS.some((re) => re.test(asset));

self.addEventListener('install', (e) => {
  // Pas de skipWaiting() ici (SEC-07) : un SW de mise à jour attend que
  // l'utilisateur la demande (message SKIP_WAITING).
  e.waitUntil(
    caches.open(CACHE).then((c) => {
      // cache: 'reload' → contourne le cache HTTP du navigateur (SEC-02).
      const precache = (asset) => c.add(new Request(asset, { cache: 'reload' }));
      const critical = Promise.all(SHELL.filter(isCritical).map(precache));
      // Optionnels : un échec isolé (quota, 404) ne bloque pas l'install ; le
      // runtime cache (voir fetch) couvre les manques à la 1re navigation.
      const optional = Promise.allSettled(SHELL.filter((a) => !isCritical(a)).map(precache))
        .then((results) => {
          const failed = results.filter((r) => r.status === 'rejected').length;
          if (failed) console.warn(`[sw] ${failed}/${SHELL.length} assets optionnels non précachés`);
        });
      return Promise.all([critical, optional]);
    }).catch((err) => {
      // Asset critique manquant : on jette le cache incomplet et on fait
      // échouer l'install → l'ancien SW et son cache restent en service.
      console.warn('[sw] précache critique en échec, installation annulée:', err?.message || err);
      return caches.delete(CACHE).then(() => { throw err; });
    })
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE)
        .map((k) => caches.delete(k))))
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

  // Navigation : les liens partagés portent des paramètres (?vs=…, ?mode=…,
  // ?debug=camera) → on ignore la query pour retrouver le shell précaché (SEC-06).
  const matchOptions = e.request.mode === 'navigate' ? { ignoreSearch: true } : undefined;

  e.respondWith(
    caches.match(cacheRequest, matchOptions).then((cached) => {
      if (cached) return cached;
      return fetch(e.request)
        .then((res) => {
          // Runtime cache de rattrapage : assets locaux du scope (styles,
          // modules, vendor, assets) servis en ligne → offline complet
          // après la 1re navigation.
          const isLocalAsset = url.pathname.includes('/styles/')
            || url.pathname.includes('/modules/')
            || url.pathname.includes('/vendor/')
            || url.pathname.includes('/assets/');
          if (res && res.ok && isLocalAsset) {
            const clone = res.clone();
            // P1-6 : garde le SW vivant jusqu'à la fin du put (modèle full ~9 Mo)
            e.waitUntil(caches.open(CACHE).then((c) => c.put(cacheRequest, clone)));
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

// Mise à jour demandée par l'utilisateur (modules/pwa.js) : le SW en attente
// prend la main ; la page se recharge sur `controllerchange`.
self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});
