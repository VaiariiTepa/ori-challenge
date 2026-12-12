/* ORI-CHALLENGE — gabarit du service worker, généré par build.js.
 * Tout le graphe JS et les deux variantes WASM sont obligatoires à l'installation.
 * Le modèle Full est téléchargé à la demande ; son cache est indépendant du
 * shell et lié au runtime + SHA-256 du modèle (vendor/README.md).
 * Une mise à jour attend SKIP_WAITING ; elle ne coupe jamais une session.
 */
const CACHE = 'ori-challenge-v4e56086bf1';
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
  './modules/diagnostic-collect.js',
  './modules/diagnostic.js',
  './modules/fun.js',
  './modules/ghost.js',
  './modules/haptics.js',
  './modules/history.js',
  './modules/magic.js',
  './modules/main.js',
  './modules/measurement-version.js',
  './modules/modal.js',
  './modules/modes.js',
  './modules/motion-sample.js',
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
  './modules/ui-controls.js',
  './modules/video.js',
  './modules/views.js',
  './modules/visibility-pause.js',
  './modules/vs-challenge.js',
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
const CACHE_PREFIX = 'ori-challenge-';
const SCOPE = new URL('./', location.href);
const SCOPE_KEY = encodeURIComponent(SCOPE.pathname);
const SHELL_CACHE = `${CACHE}:${SCOPE_KEY}`;
const FULL_MODEL_SHA256 = '4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad';
const LITE_MODEL = SHELL.find((asset) => /\/pose_landmarker_lite\.task$/.test(asset));
const FULL_MODEL = LITE_MODEL?.replace('pose_landmarker_lite.task', 'pose_landmarker_full.task');
const FULL_URL = FULL_MODEL ? new URL(FULL_MODEL, SCOPE).href : null;
const MODEL_RUNTIME = LITE_MODEL?.match(/mediapipe\/([^/]+)\//)?.[1] || 'none';
const MODEL_CACHE = `${CACHE_PREFIX}models:${SCOPE_KEY}:${MODEL_RUNTIME}:${FULL_MODEL_SHA256}`;

const CRITICAL_ASSETS = [
  /^\.\/$/, /^\.\/index\.html$/, /^\.\/modules\/.+\.js$/,
  /^\.\/styles\/app\.css$/, /^\.\/manifest\.json$/,
  /^\.\/vendor\/mediapipe\/[^/]+\/vision_bundle\.mjs$/,
  /^\.\/vendor\/mediapipe\/[^/]+\/wasm\/vision_wasm_(nosimd_)?internal\.(js|wasm)$/,
  /^\.\/vendor\/mediapipe\/[^/]+\/pose_landmarker_lite\.task$/
];
const isCritical = (asset) => CRITICAL_ASSETS.some((re) => re.test(asset));
const scopedRequest = (asset) => new Request(new URL(asset, SCOPE).href);
const inScope = (input) => {
  const url = new URL(input.url || input, SCOPE);
  return url.origin === SCOPE.origin && url.pathname.startsWith(SCOPE.pathname);
};
const legacyShell = (name) => /^ori-challenge-v[^:]+$/.test(name);
const scopedShell = (name) => name.startsWith(`${CACHE_PREFIX}v`) && name.endsWith(`:${SCOPE_KEY}`);
const scopedModels = (name) => name.startsWith(`${CACHE_PREFIX}models:${SCOPE_KEY}:`);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(SHELL_CACHE);
      const results = await Promise.allSettled(SHELL.map((asset) => cache.add(
        new Request(new URL(asset, SCOPE).href, { cache: 'reload' })
      )));
      const missingCritical = results.findIndex((result, i) => result.status === 'rejected' && isCritical(SHELL[i]));
      if (missingCritical >= 0) throw new Error(`Asset critique indisponible : ${SHELL[missingCritical]}`);
      const optionalFailures = results.filter((result) => result.status === 'rejected').length;
      if (optionalFailures) console.warn(`[sw] ${optionalFailures} assets optionnels non précachés`);
    } catch (error) {
      await caches.delete(SHELL_CACHE);
      throw error;
    }
  })());
});

async function compatibleFull(response) {
  if (!response?.ok || !globalThis.crypto?.subtle) return false;
  const bytes = await response.clone().arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex === FULL_MODEL_SHA256;
}

async function preserveFullModel(keys) {
  if (!FULL_URL) return;
  const target = await caches.open(MODEL_CACHE);
  if (await target.match(FULL_URL)) return;
  // Migration de l'ancien cache shell : seule une copie du modèle ayant
  // exactement le hash attendu est réutilisée, même après changement du runtime.
  for (const name of keys.filter((name) => scopedShell(name) || scopedModels(name) || legacyShell(name))) {
    const previous = await (await caches.open(name)).match(FULL_URL);
    if (previous && await compatibleFull(previous)) {
      await target.put(FULL_URL, previous);
      return;
    }
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // En cas d'échec de copie/quota, conserver les anciens caches. Aucune
    // suppression irréversible ne précède la migration du modèle choisi.
    await preserveFullModel(keys);
    for (const name of keys) {
      if (name === SHELL_CACHE || name === MODEL_CACHE) continue;
      if (scopedShell(name) || scopedModels(name)) await caches.delete(name);
      else if (legacyShell(name)) {
        // Les anciennes versions partageaient le nom entre sous-dossiers.
        // Nettoyer uniquement les entrées de ce scope ; préserver les autres.
        const cache = await caches.open(name);
        for (const request of await cache.keys()) if (inScope(request)) await cache.delete(request);
        if (!(await cache.keys()).length) await caches.delete(name);
      }
    }
    await self.clients.claim();
  })());
});

async function offlineStatus() {
  const shell = await caches.open(SHELL_CACHE);
  const checks = await Promise.all(SHELL.filter(isCritical).map((asset) => shell.match(scopedRequest(asset))));
  const full = FULL_URL && await (await caches.open(MODEL_CACHE)).match(FULL_URL);
  return { type: 'OFFLINE_STATUS', shellReady: checks.every(Boolean), fullReady: Boolean(full),
    missingCount: checks.filter((response) => !response).length, cache: CACHE };
}

async function notifyOfflineChange() {
  const clients = await self.clients.matchAll({ type: 'window' });
  for (const client of clients) client.postMessage({ type: 'OFFLINE_STATUS_CHANGED' });
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !inScope(event.request)) return;
  const url = new URL(event.request.url);
  // Emscripten peut former wasm//fichier : normaliser la clé de cache.
  const cacheRequest = event.request.url.includes('/wasm//')
    ? new Request(event.request.url.replace('/wasm//', '/wasm/'), event.request) : event.request;
  const isFull = cacheRequest.url === FULL_URL;
  const matchOptions = event.request.mode === 'navigate' ? { ignoreSearch: true } : undefined;
  event.respondWith((async () => {
    const cache = await caches.open(isFull ? MODEL_CACHE : SHELL_CACHE);
    const cached = await cache.match(cacheRequest, matchOptions);
    if (cached) return cached;
    try {
      const response = await fetch(event.request);
      const relative = url.pathname.slice(SCOPE.pathname.length);
      const isLocalAsset = /^(styles|modules|vendor|assets)\//.test(relative);
      if (response?.ok && isLocalAsset) {
        const copy = response.clone();
        event.waitUntil((async () => {
          if (isFull && !await compatibleFull(copy)) return;
          await cache.put(cacheRequest, copy);
          if (isFull) await notifyOfflineChange();
        })().catch((error) => console.warn('[sw] cache runtime indisponible', error?.message)));
      }
      return response;
    } catch {
      if (event.request.mode === 'navigate') {
        const fallback = await (await caches.open(SHELL_CACHE)).match(scopedRequest('./index.html'));
        if (fallback) return fallback;
      }
      return new Response('', { status: 404, statusText: 'Offline' });
    }
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'GET_OFFLINE_STATUS' && event.ports?.[0]) {
    event.waitUntil(offlineStatus().then((status) => event.ports[0].postMessage(status))
      .catch(() => event.ports[0].postMessage({ type: 'OFFLINE_STATUS', unavailable: true })));
  }
});
