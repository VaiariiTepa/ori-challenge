/* ============================================================
   ORI-CHALLENGE — Test LOT B : logique du service worker (sw.template.js)
   Exécution : node tests/test-b-sw.js
   Évalue une copie du gabarit (placeholders remplacés) dans un contexte
   vm avec des stubs self / caches / fetch / Request / Response et vérifie :
   - SEC-07 : pas de skipWaiting() automatique à l'install ; SKIP_WAITING l'appelle ;
   - SEC-02 : précache via Request(url, {cache: 'reload'}) ;
   - SEC-04 : un asset critique en échec fait échouer l'install, un asset
     optionnel non ;
   - SEC-03 : activate ne purge que les caches « ori-challenge-* » ≠ CACHE ;
   - SEC-06 : navigation → caches.match(..., {ignoreSearch: true}).
   ============================================================ */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

const SCOPE = 'https://app.test/ori-challenge/';
const CACHE_NAME = 'ori-challenge-vtest';
const SCOPED_CACHE_NAME = `${CACHE_NAME}:${encodeURIComponent(new URL(SCOPE).pathname)}`;
const FULL_PATH = './vendor/mediapipe/1.0.1/pose_landmarker_full.task';
const FULL_URL = new URL(FULL_PATH, SCOPE).href;
const FULL_BYTES = readFileSync(new URL('../vendor/mediapipe/1.0.1/pose_landmarker_full.task', import.meta.url));
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './favicon.ico',
  './styles/app.css',
  './modules/main.js',
  './modules/audio.js',
  './modules/storage.js',
  './modules/pose-worker.js',
  './vendor/mediapipe/1.0.1/pose_landmarker_lite.task',
  './vendor/mediapipe/1.0.1/vision_bundle.mjs',
  './vendor/mediapipe/1.0.1/wasm/vision_wasm_internal.js',
  './vendor/mediapipe/1.0.1/wasm/vision_wasm_internal.wasm',
  './vendor/mediapipe/1.0.1/wasm/vision_wasm_nosimd_internal.js',
  './vendor/mediapipe/1.0.1/wasm/vision_wasm_nosimd_internal.wasm',
  './assets/icons/icon-192.png'
];

const template = readFileSync(new URL('../sw.template.js', import.meta.url), 'utf8');
const sourceFor = (name) => template.replace('__CACHE_NAME__', name)
  .replace('__SHELL_ENTRIES__', SHELL.map((e) => `  '${e}'`).join(',\n'));

class FakeRequest {
  constructor(input, init = {}) {
    const base = input instanceof FakeRequest ? input : null;
    this.url = new URL(base ? base.url : String(input), SCOPE).href;
    this.method = init.method || base?.method || 'GET';
    this.mode = init.mode || base?.mode || 'cors';
    this.cache = init.cache || base?.cache || 'default';
  }
}
class FakeResponse {
  constructor(body = '', init = {}) { this.body = body; this.status = init.status ?? 200; this.ok = this.status >= 200 && this.status < 300; }
  clone() { return new FakeResponse(this.body, { status: this.status }); }
  async arrayBuffer() { const bytes = Buffer.from(this.body); return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength); }
}

/* Construit un SW neuf. failing : chemins relatifs dont le fetch répond 404. */
function makeSW({ failing = [], existingCaches = [], sharedStore = null, cacheName = CACHE_NAME, corruptFull = false } = {}) {
  const env = { listeners: {}, skipWaitingCalls: 0, claimCalls: 0, added: [], deleted: [], matchCalls: [], fetched: [] };
  const store = sharedStore || new Map(existingCaches.map((name) => [name, new Map()]));
  const failingUrls = new Set(failing.map((p) => new URL(p, SCOPE).href));
  const fakeFetch = async (req) => {
    const url = req instanceof FakeRequest ? req.url : new URL(String(req), SCOPE).href;
    env.fetched.push(url);
    if (env.offline) throw new Error('network offline');
    return new FakeResponse(url === FULL_URL && !corruptFull ? FULL_BYTES : url, { status: failingUrls.has(url) ? 404 : 200 });
  };
  const openCache = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    const map = store.get(name);
    return {
      add: async (req) => {
        env.added.push(req);
        const res = await fakeFetch(req);
        if (!res.ok) throw new TypeError(`add failed ${req.url}`);
        map.set(req.url, res);
      },
      put: async (req, res) => { map.set(new URL(req.url || String(req), SCOPE).href, res); },
      match: async (req, opts) => {
        const url = new URL(req.url || String(req), SCOPE).href;
        env.matchCalls.push({ url, opts });
        if (!opts?.ignoreSearch) return map.get(url);
        const withoutQuery = (u) => { const parsed = new URL(u); parsed.search = ''; return parsed.href; };
        return [...map].find(([key]) => withoutQuery(key) === withoutQuery(url))?.[1];
      },
      keys: async () => [...map.keys()].map((url) => new FakeRequest(url)),
      delete: async (req) => map.delete(new URL(req.url || String(req), SCOPE).href)
    };
  };
  env.caches = {
    open: async (name) => openCache(name),
    keys: async () => [...store.keys()],
    delete: async (name) => { env.deleted.push(name); return store.delete(name); },
    match: async (req, opts) => {
      env.matchCalls.push({ url: req instanceof FakeRequest ? req.url : String(req), opts });
      return undefined;
    }
  };
  env.store = store;
  const self = {
    addEventListener: (type, fn) => { env.listeners[type] = fn; },
    skipWaiting: () => { env.skipWaitingCalls++; return Promise.resolve(); },
    clients: { claim: () => { env.claimCalls++; return Promise.resolve(); }, matchAll: async () => [] }
  };
  const context = vm.createContext({
    self, caches: env.caches, fetch: fakeFetch, Request: FakeRequest, Response: FakeResponse,
    URL, crypto: webcrypto, location: new URL(SCOPE + 'sw.js'), console: { warn() {}, log() {}, error() {} }, Promise
  });
  vm.runInContext(sourceFor(cacheName), context, { filename: 'sw.template.js' });
  return env;
}

/* Déclenche un événement ExtendableEvent et renvoie la promesse waitUntil. */
function fire(env, type, extra = {}) {
  const waits = [];
  let responded = null;
  const event = {
    ...extra,
    waitUntil: (p) => { waits.push(Promise.resolve(p)); },
    respondWith: (p) => { responded = Promise.resolve(p); }
  };
  env.listeners[type](event);
  return { get waited() { return Promise.all(waits); }, responded: () => responded };
}

console.log('Test LOT B — service worker (sw.template.js)');

/* --- SEC-07 : pas de skipWaiting automatique --- */
{
  const env = makeSW();
  await fire(env, 'install').waited;
  assert('install sans skipWaiting() automatique', env.skipWaitingCalls === 0, `calls=${env.skipWaitingCalls}`);
  fire(env, 'message', { data: 'SKIP_WAITING' });
  assert('message SKIP_WAITING → skipWaiting()', env.skipWaitingCalls === 1);
  fire(env, 'message', { data: 'autre' });
  assert('autre message → pas de skipWaiting()', env.skipWaitingCalls === 1);
}

/* --- SEC-02 : précache en cache: 'reload' --- */
{
  const env = makeSW();
  await fire(env, 'install').waited;
  const allReload = env.added.length === SHELL.length && env.added.every((r) => r instanceof FakeRequest && r.cache === 'reload');
  assert('chaque asset précaché via Request {cache: "reload"}', allReload, `added=${env.added.length}, caches=${env.added.map((r) => r.cache).join(',')}`);
}

/* --- SEC-04 : assets critiques obligatoires, autres tolérants --- */
{
  const env = makeSW({ failing: ['./assets/icons/icon-192.png'] });
  let ok = true;
  try { await fire(env, 'install').waited; } catch { ok = false; }
  assert('asset optionnel en échec → install réussie', ok);
}
for (const critical of ['./', './index.html', './modules/main.js', './modules/storage.js', './modules/audio.js', './modules/pose-worker.js', './styles/app.css', './manifest.json',
  './vendor/mediapipe/1.0.1/vision_bundle.mjs', './vendor/mediapipe/1.0.1/wasm/vision_wasm_internal.wasm',
  './vendor/mediapipe/1.0.1/wasm/vision_wasm_nosimd_internal.js', './vendor/mediapipe/1.0.1/wasm/vision_wasm_nosimd_internal.wasm',
  './vendor/mediapipe/1.0.1/pose_landmarker_lite.task']) {
  const env = makeSW({ failing: [critical] });
  let rejected = false;
  try { await fire(env, 'install').waited; } catch { rejected = true; }
  assert(`asset critique ${critical} en échec → install échoue`, rejected);
  assert(`asset critique ${critical} en échec → cache incomplet supprimé`, !env.store.has(SCOPED_CACHE_NAME), `caches=${[...env.store.keys()]}`);
}

/* --- SEC-03 : purge limitée aux caches de l'app --- */
{
  const env = makeSW({ existingCaches: [SCOPED_CACHE_NAME, 'ori-challenge-vold', 'autre-app-cache', 'workbox-precache'] });
  await fire(env, 'activate').waited;
  assert('ancien cache ori-challenge-* supprimé', env.deleted.includes('ori-challenge-vold'));
  assert('cache courant conservé', !env.deleted.includes(SCOPED_CACHE_NAME));
  assert('caches étrangers conservés', !env.deleted.includes('autre-app-cache') && !env.deleted.includes('workbox-precache'), `deleted=${env.deleted}`);
  assert('activate → clients.claim()', env.claimCalls === 1);
}

/* --- SEC-06 : navigation tolérante aux paramètres de requête --- */
{
  const env = makeSW();
  const nav = new FakeRequest(SCOPE + '?vs=12&name=Hina', { mode: 'navigate' });
  const r = fire(env, 'fetch', { request: nav });
  await r.responded();
  const navMatch = env.matchCalls[0];
  assert('navigation → caches.match avec ignoreSearch: true', navMatch?.opts?.ignoreSearch === true, JSON.stringify(navMatch));

  const env2 = makeSW();
  const asset = new FakeRequest(SCOPE + 'modules/main.js?x=1', { mode: 'cors' });
  await fire(env2, 'fetch', { request: asset }).responded();
  assert('asset (non navigation) → pas d’ignoreSearch', !env2.matchCalls[0]?.opts?.ignoreSearch, JSON.stringify(env2.matchCalls[0]));
}

/* --- SW-01 : l'ancien cache reste disponible quand un module manque --- */
{
  const oldName = `ori-challenge-vold:${encodeURIComponent(new URL(SCOPE).pathname)}`;
  const env = makeSW({ failing: ['./modules/storage.js'], existingCaches: [oldName] });
  try { await fire(env, 'install').waited; } catch { /* attendu */ }
  assert('échec graphe JS → ancien cache conservé', env.store.has(oldName));
}

async function status(env) {
  let result;
  await fire(env, 'message', { data: { type: 'GET_OFFLINE_STATUS' }, ports: [{ postMessage: (v) => { result = v; } }] }).waited;
  return result;
}

/* --- SW-02 : modèle Full conservé pendant une mise à jour du shell --- */
{
  const first = makeSW();
  await fire(first, 'install').waited;
  await fire(first, 'activate').waited;
  assert('statut réel initial : shell prêt, modèle Full absent', (await status(first)).shellReady && !(await status(first)).fullReady);
  const download = fire(first, 'fetch', { request: new FakeRequest(FULL_URL) });
  assert('Full servi en ligne', (await download.responded()).status === 200);
  await download.waited;
  assert('statut Full prêt après écriture confirmée', (await status(first)).fullReady);
  const modelCache = [...first.store.keys()].find((name) => name.startsWith('ori-challenge-models:'));
  assert('cache modèle indépendant du hash shell, compatible runtime + contenu', modelCache?.includes(':1.0.1:4eaa5e'));
  const second = makeSW({ sharedStore: first.store, cacheName: 'ori-challenge-vnext' });
  await fire(second, 'install').waited;
  await fire(second, 'activate').waited;
  second.offline = true;
  const full = await fire(second, 'fetch', { request: new FakeRequest(FULL_URL) }).responded();
  assert('upgrade shell puis offline : Full conservé et servi', full.status === 200 && second.store.has(modelCache));
  assert('ancien shell supprimé après activation', !second.store.has(SCOPED_CACHE_NAME));
  second.store.get(modelCache).delete(FULL_URL);
  assert('éviction du modèle détectée, aucun faux statut prêt', !(await status(second)).fullReady);
  assert('modèle absent offline → erreur explicite, pas de HTML', (await fire(second, 'fetch', { request: new FakeRequest(FULL_URL) }).responded()).status === 404);
}

/* --- Migration de l'ancien cache + protection des autres sous-dossiers --- */
{
  const store = new Map([['ori-challenge-vlegacy', new Map([
    [FULL_URL, new FakeResponse(FULL_BYTES)],
    ['https://app.test/other/index.html', new FakeResponse('other app')]
  ])]]);
  const env = makeSW({ sharedStore: store });
  await fire(env, 'install').waited;
  await fire(env, 'activate').waited;
  env.offline = true;
  assert('ancien modèle validé par SHA256 puis migré', (await fire(env, 'fetch', { request: new FakeRequest(FULL_URL) }).responded()).status === 200);
  assert('cache legacy : entrées du scope courant retirées', !store.get('ori-challenge-vlegacy').has(FULL_URL));
  assert('autre application du même domaine préservée', store.get('ori-challenge-vlegacy').has('https://app.test/other/index.html'));
  const ignored = fire(env, 'fetch', { request: new FakeRequest('https://app.test/other/index.html') });
  assert('requête hors scope non interceptée', ignored.responded() === null);
}
{
  const env = makeSW({ corruptFull: true });
  await fire(env, 'install').waited;
  const download = fire(env, 'fetch', { request: new FakeRequest(FULL_URL) });
  await download.responded(); await download.waited;
  assert('contenu Full incompatible ne produit pas un cache déclaré prêt', !(await status(env)).fullReady);
  env.store.get(SCOPED_CACHE_NAME).delete(new URL('./modules/storage.js', SCOPE).href);
  const actual = await status(env);
  assert('éviction du graphe JS visible dans statut réel', !actual.shellReady && actual.missingCount === 1);
}
{
  const env = makeSW();
  await fire(env, 'install').waited; env.offline = true;
  assert('WASM // normalisé et disponible offline', (await fire(env, 'fetch', { request: new FakeRequest(SCOPE + 'vendor/mediapipe/1.0.1/wasm//vision_wasm_nosimd_internal.wasm') }).responded()).status === 200);
  assert('navigation avec paramètres disponible offline', (await fire(env, 'fetch', { request: new FakeRequest(SCOPE + '?vs=abc', { mode: 'navigate' }) }).responded()).status === 200);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
