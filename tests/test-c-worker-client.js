/* ============================================================
   ORI-CHALLENGE — Lot C : client Worker MediaPipe
   Exécution : node tests/test-c-worker-client.js
   Couvre : CAM-05 (messages ignorés après fermeture), CAM-06
   (crash après ready = erreur fatale), CAM-09 (timeout adaptatif,
   pas de renvoi tant que le Worker n'a pas répondu ou expiré),
   CAM-10 (timeout de ready, stop() rejette ready), CAM-11 (pas
   d'ImageBitmap sur vidéo non prête, rejets locaux ≠ erreurs
   Worker), CAM-14 (ImageBitmap redimensionnée, ratio conservé).
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Faux Worker / createImageBitmap ---------- */
const workers = [];
globalThis.Worker = class {
  constructor(url, opts) {
    this.url = url; this.opts = opts; this.sent = []; this.terminated = false;
    this.onmessage = null; this.onerror = null;
    workers.push(this);
  }
  postMessage(msg) { this.sent.push(msg); }
  terminate() { this.terminated = true; }
  emit(data) { this.onmessage?.({ data }); }
};
const bitmapCalls = [];
let bitmapImpl = async (src, opts) => ({ src, opts, closed: false, close() { this.closed = true; } });
globalThis.createImageBitmap = (...args) => { bitmapCalls.push(args); return bitmapImpl(...args); };

const { PoseWorkerClient } = await import('../modules/pose-worker-client.js');

const readyVideo = (w = 1280, h = 720) => ({ readyState: 4, videoWidth: w, videoHeight: h });

function makeClient(extra = {}) {
  const calls = { result: [], error: [], timeout: [] };
  const client = new PoseWorkerClient({
    wasmUrl: 'w/', modelUrl: 'm.task',
    onResult: (d) => calls.result.push(d),
    onError: (e, token) => calls.error.push({ e, token }),
    onTimeout: (token) => calls.timeout.push(token),
    ...extra
  });
  return { client, calls };
}
async function startReady(extra) {
  const { client, calls } = makeClient(extra);
  const p = client.start();
  const w = workers.at(-1);
  w.emit({ type: 'ready' });
  await p;
  return { client, calls, w };
}

console.log('Lot C — PoseWorkerClient : cycle de vie, timeouts, rejets locaux');

/* --- CAM-10 : ready jamais reçu → rejet après le délai --- */
{
  const { client } = makeClient({ readyTimeoutMs: 40 });
  let err = null;
  const t0 = Date.now();
  try { await client.start(); } catch (e) { err = e; }
  assert('CAM-10 : start() rejette si ready ne vient pas', Boolean(err), String(err));
  assert('CAM-10 : rejet après le délai configuré', Date.now() - t0 >= 35, `${Date.now() - t0} ms`);
  assert('CAM-10 : le worker est arrêté après le timeout', client.closed === true);
}

/* --- CAM-10 : stop() rejette la promesse ready en attente --- */
{
  const { client } = makeClient();
  const p = client.start();
  client.stop();
  let err = null;
  try { await p; } catch (e) { err = e; }
  assert('CAM-10 : stop() pendant le démarrage → start() rejette', Boolean(err), String(err));
}

/* --- CAM-10 : défaut 15 s (pas d'attente infinie) --- */
{
  const { client } = makeClient();
  assert('CAM-10 : délai de ready par défaut = 15 s', client.readyTimeoutMs === 15000, String(client.readyTimeoutMs));
  client.start().catch(() => {});
  client.stop();
}

/* --- CAM-11 : vidéo non prête → pas d'ImageBitmap, pas d'erreur Worker --- */
{
  const { client, calls } = await startReady();
  bitmapCalls.length = 0;
  const s1 = await client.request({ readyState: 1, videoWidth: 1280, videoHeight: 720 }, 10);
  const s2 = await client.request({ readyState: 4, videoWidth: 0, videoHeight: 0 }, 20);
  assert('CAM-11 : readyState < 2 → non envoyé', s1 === false);
  assert('CAM-11 : videoWidth 0 → non envoyé', s2 === false);
  assert('CAM-11 : aucune ImageBitmap créée', bitmapCalls.length === 0, `calls=${bitmapCalls.length}`);
  assert('CAM-11 : aucune erreur Worker signalée', calls.error.length === 0);
  assert('CAM-11 : pas de verrou laissé (pending=false)', client.pending === false);
  // createImageBitmap qui échoue localement : rejet local, pas une erreur Worker.
  bitmapImpl = async () => { throw new Error('InvalidStateError'); };
  const s3 = await client.request(readyVideo(), 30);
  bitmapImpl = async (src, opts) => ({ src, opts, close() {} });
  assert('CAM-11 : échec createImageBitmap → non envoyé', s3 === false);
  assert('CAM-11 : échec createImageBitmap ≠ erreur Worker', calls.error.length === 0, `errors=${calls.error.length}`);
  assert('CAM-11 : rejets locaux comptés', client.stats().localRejects === 3, JSON.stringify(client.stats()));
  client.stop();
}

/* --- CAM-14 : ImageBitmap limitée à 640 px de grand côté, ratio conservé --- */
{
  const { client, w } = await startReady();
  bitmapCalls.length = 0;
  await client.request(readyVideo(1280, 720), 10);
  const opts1 = bitmapCalls[0]?.[1];
  assert('CAM-14 : 1280×720 → 640×360', opts1?.resizeWidth === 640 && opts1?.resizeHeight === 360, JSON.stringify(opts1));
  w.emit({ type: 'result', token: client._currentToken, timestamp: 10, landmarks: [] });
  await client.request(readyVideo(720, 1280), 20);
  const opts2 = bitmapCalls[1]?.[1];
  assert('CAM-14 : 720×1280 → 360×640', opts2?.resizeWidth === 360 && opts2?.resizeHeight === 640, JSON.stringify(opts2));
  w.emit({ type: 'result', token: client._currentToken, timestamp: 20, landmarks: [] });
  await client.request(readyVideo(480, 360), 30);
  const opts3 = bitmapCalls[2]?.[1];
  assert('CAM-14 : petite source → pas d’agrandissement', !opts3 || (opts3.resizeWidth === undefined), JSON.stringify(opts3));
  client.stop();
}

/* --- CAM-14 : navigateur sans options de redimensionnement → repli --- */
{
  const { client } = await startReady();
  bitmapCalls.length = 0;
  bitmapImpl = async (src, opts) => {
    if (opts) throw new TypeError('options non supportées');
    return { src, close() {} };
  };
  const sent = await client.request(readyVideo(1280, 720), 10);
  bitmapImpl = async (src, opts) => ({ src, opts, close() {} });
  assert('CAM-14 : repli sans options → frame envoyée', sent === true && bitmapCalls.length === 2, `calls=${bitmapCalls.length}`);
  client.stop();
}

/* --- CAM-05 : résultat / frame-error ignorés après fermeture --- */
{
  const { client, calls, w } = await startReady();
  await client.request(readyVideo(), 10);
  const token = client._currentToken;
  client.stop();
  w.emit({ type: 'result', token, timestamp: 10, landmarks: [{ x: 0.5 }] });
  w.emit({ type: 'frame-error', token, message: 'oom' });
  assert('CAM-05 : result ignoré après stop()', calls.result.length === 0);
  assert('CAM-05 : frame-error ignoré après stop()', calls.error.length === 0);
  w.emit({ type: 'closed' });
  assert('CAM-05 : ACK closed → worker terminé', w.terminated === true);
}

/* --- CAM-06 : crash du Worker après ready → erreur marquée fatale --- */
{
  const { client, calls, w } = await startReady();
  w.onerror?.({ message: 'boom' });
  assert('CAM-06 : onError appelé au crash', calls.error.length === 1);
  assert('CAM-06 : erreur marquée fatale', calls.error[0]?.e?.fatal === true, JSON.stringify(calls.error[0]?.e));
  assert('CAM-06 : client fermé après crash', client.closed === true);
  // frame-error ordinaire : NON fatale
  const second = await startReady();
  await second.client.request(readyVideo(), 10);
  second.w.emit({ type: 'frame-error', token: second.client._currentToken, message: 'frame' });
  assert('CAM-06 : frame-error non fatale', second.calls.error[0]?.e?.fatal !== true);
  second.client.stop();
}

/* --- CAM-09 : timeout adaptatif max(250, 3 × p95) plafonné à 1000 ms --- */
{
  const { client } = await startReady();
  assert('CAM-09 : timeout initial = 250 ms', client.currentTimeoutMs() === 250, String(client.currentTimeoutMs()));
  for (let i = 0; i < 20; i++) client._recordLatency(200);
  assert('CAM-09 : p95 200 ms → timeout 600 ms', client.currentTimeoutMs() === 600, String(client.currentTimeoutMs()));
  for (let i = 0; i < 40; i++) client._recordLatency(500);
  assert('CAM-09 : p95 500 ms → plafond 1000 ms', client.currentTimeoutMs() === 1000, String(client.currentTimeoutMs()));
  for (let i = 0; i < 40; i++) client._recordLatency(20);
  assert('CAM-09 : p95 20 ms → plancher 250 ms', client.currentTimeoutMs() === 250, String(client.currentTimeoutMs()));
  client.stop();
}

/* --- CAM-09 : pas de nouvel envoi tant que le Worker n'a pas répondu ou expiré --- */
{
  const { client, calls, w } = await startReady({ frameTimeoutMinMs: 30, frameTimeoutMaxMs: 30 });
  const s1 = await client.request(readyVideo(), 10);
  const token1 = client._currentToken;
  assert('envoi 1 accepté', s1 === true);
  await sleep(45);
  assert('CAM-09 : timeout signalé', calls.timeout.length === 1);
  const s2 = await client.request(readyVideo(), 20);
  assert('CAM-09 : Worker encore occupé après timeout → pas de renvoi', s2 === false);
  const framesBefore = w.sent.filter((m) => m.type === 'frame').length;
  w.emit({ type: 'result', token: token1, timestamp: 10, landmarks: [] }); // réponse tardive
  assert('CAM-09 : réponse tardive ignorée (pas de onResult)', calls.result.length === 0);
  const s3 = await client.request(readyVideo(), 30);
  assert('CAM-09 : Worker libre après réponse tardive → envoi accepté', s3 === true);
  assert('CAM-09 : une seule frame envoyée entre-temps', w.sent.filter((m) => m.type === 'frame').length === framesBefore + 1);
  // Worker muet : après timeout + délai d'expiration, l'envoi repart.
  await sleep(45);
  assert('CAM-09 : 2e timeout signalé', calls.timeout.length === 2);
  const s4 = await client.request(readyVideo(), 40);
  assert('CAM-09 : bloqué pendant l’expiration', s4 === false);
  await sleep(45);
  const s5 = await client.request(readyVideo(), 50);
  assert('CAM-09 : expiration passée → envoi accepté', s5 === true);
  client.stop();
}

/* --- CAM-09 : la latence des réponses (y compris tardives) alimente le p95 --- */
{
  const { client, w } = await startReady();
  await client.request(readyVideo(), 10);
  await sleep(30);
  w.emit({ type: 'result', token: client._currentToken, timestamp: 10, landmarks: [] });
  assert('CAM-09 : latence mesurée enregistrée', client._latencies.length === 1 && client._latencies[0] >= 25, JSON.stringify(client._latencies));
  client.stop();
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
