/* ============================================================
   ORI-CHALLENGE — Lot C / SEC-01 : garde réseau MediaPipe
   Exécution : node tests/test-c-network-guard.js
   Vérifie que installNetworkGuard() refuse silencieusement toute
   requête hors origine (fetch, XMLHttpRequest, sendBeacon) et laisse
   passer l'origine de l'application et les schémas locaux ; que le
   transport réel du client de journalisation MediaPipe est bien
   `fetch` ; et que le Worker installe la garde AVANT de charger
   MediaPipe.
   ============================================================ */

import { readFileSync } from 'node:fs';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { installNetworkGuard } = await import('../modules/pose-worker-client.js');

function makeScope() {
  const fetchCalls = [];
  const sendCalls = [];
  const beaconCalls = [];
  class FakeXHR {
    constructor() { this.events = []; }
    open(method, url) { this.url = url; }
    send(body) { sendCalls.push({ url: this.url, body }); }
    dispatchEvent(ev) { this.events.push(ev.type); return true; }
  }
  const scope = {
    location: { origin: 'http://localhost', href: 'http://localhost/ori-challenge/modules/pose-worker.js' },
    fetch: (input, init) => { fetchCalls.push({ input, init }); return Promise.resolve({ status: 200, text: async () => '' }); },
    XMLHttpRequest: FakeXHR,
    navigator: { sendBeacon: (url) => { beaconCalls.push(url); return true; } }
  };
  return { scope, fetchCalls, sendCalls, beaconCalls };
}

console.log('Lot C — SEC-01 : garde réseau (Worker + repli thread principal)');

/* --- fetch --- */
{
  const { scope, fetchCalls } = makeScope();
  assert('garde installée', installNetworkGuard(scope) === true);
  let err = null;
  try {
    await scope.fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST', body: 'x' });
  } catch (e) { err = e; }
  assert('fetch cross-origin (journal MediaPipe) refusé', err instanceof TypeError, String(err));
  assert('fetch cross-origin : aucun appel réseau réel', fetchCalls.length === 0);
  let err2 = null;
  try { await scope.fetch({ url: 'https://evil.example/collect' }); } catch (e) { err2 = e; }
  assert('fetch(Request) cross-origin refusé', err2 instanceof TypeError && fetchCalls.length === 0);
  await scope.fetch('http://localhost/ori-challenge/vendor/mediapipe/1.0.1/pose_landmarker_lite.task');
  await scope.fetch('../vendor/mediapipe/1.0.1/wasm/vision_wasm_internal.wasm');
  await scope.fetch('blob:http://localhost/1234-5678');
  await scope.fetch('data:application/octet-stream;base64,AAAA');
  assert('fetch même origine (absolu + relatif) et blob:/data: autorisés', fetchCalls.length === 4, `calls=${fetchCalls.length}`);
  let err3 = null;
  try { await scope.fetch('http://localhost:8080/autre-port'); } catch (e) { err3 = e; }
  assert('autre port = autre origine → refusé', err3 instanceof TypeError);
  assert('installation idempotente', installNetworkGuard(scope) === true);
  await scope.fetch('./ok.json');
  assert('pas de double enveloppe après réinstallation', fetchCalls.length === 5, `calls=${fetchCalls.length}`);
}

/* --- XMLHttpRequest --- */
{
  const { scope, sendCalls } = makeScope();
  installNetworkGuard(scope);
  const bad = new scope.XMLHttpRequest();
  bad.open('POST', 'https://odml.pa.googleapis.com/v1/log');
  bad.send('payload');
  await sleep(5);
  assert('XHR cross-origin : send() ne part pas', sendCalls.length === 0);
  assert('XHR cross-origin : échec réseau signalé (error + loadend)', bad.events.join(',') === 'error,loadend', bad.events.join(','));
  const good = new scope.XMLHttpRequest();
  good.open('GET', '/ori-challenge/manifest.json');
  good.send();
  assert('XHR même origine : send() transmis', sendCalls.length === 1);
}

/* --- sendBeacon --- */
{
  const { scope, beaconCalls } = makeScope();
  installNetworkGuard(scope);
  assert('sendBeacon cross-origin → false', scope.navigator.sendBeacon('https://odml.pa.googleapis.com/v1/log', 'x') === false);
  assert('sendBeacon même origine transmis', scope.navigator.sendBeacon('/ori-challenge/x', 'y') === true && beaconCalls.length === 1);
}

/* --- origine inconnue : pas de garde (rien à comparer) --- */
{
  const scope = { fetch: () => Promise.resolve() };
  assert('sans location → garde non installée', installNetworkGuard(scope) === false);
}

/* --- Le transport réel du journal MediaPipe 1.0.1 est fetch --- */
{
  const bundle = readFileSync(new URL('../vendor/mediapipe/1.0.1/vision_bundle.mjs', import.meta.url), 'utf8');
  const logAt = bundle.indexOf('https://odml.pa.googleapis.com/v1/log');
  assert('le bundle contient le client de journalisation', logAt > 0);
  // Classe d'envoi : `async send(t,e,r){… await fetch(t.url,{method:t.bb …`
  const sendAt = bundle.indexOf('await fetch(t.url,{method:t.bb');
  assert('transport du journal = fetch global (couvert par la garde)', sendAt > 0 && sendAt < logAt);
  assert('aucun XMLHttpRequest / sendBeacon dans le bundle',
    !bundle.includes('XMLHttpRequest') && !bundle.includes('sendBeacon'));
}

/* --- Le Worker installe la garde AVANT de charger MediaPipe --- */
{
  const src = readFileSync(new URL('../modules/pose-worker.js', import.meta.url), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert('pose-worker.js : pas d’import statique de MediaPipe', !/import\s*\{[^}]*\}\s*from\s*['"][^'"]*vision_bundle/.test(code));
  const guardAt = code.indexOf('installNetworkGuard(self)');
  const importAt = code.indexOf('await import(');
  assert('pose-worker.js : garde installée avant l’import dynamique', guardAt > 0 && importAt > guardAt, `guard=${guardAt} import=${importAt}`);
}

/* --- Le repli thread principal de modes.js installe aussi la garde --- */
{
  const src = readFileSync(new URL('../modules/modes.js', import.meta.url), 'utf8');
  const guardAt = src.indexOf('installNetworkGuard(globalThis)');
  const filesetAt = src.indexOf('FilesetResolver.forVisionTasks');
  assert('modes.js : garde installée avant le landmarker principal', guardAt > 0 && filesetAt > guardAt, `guard=${guardAt} fileset=${filesetAt}`);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
