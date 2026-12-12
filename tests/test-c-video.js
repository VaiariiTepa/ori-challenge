/* ============================================================
   ORI-CHALLENGE — Lot C : cycle de vie caméra (modules/video.js)
   Exécution : node tests/test-c-video.js
   Couvre : CAM-01 (I2, ouverture périmée), CAM-07 (flip raté →
   restauration / interruption), CAM-08 (mute/unmute), CAM-14
   (boîte hôte mise en cache), CAM-16 (badge fantôme lisible en
   miroir), CAM-17 (miroir du replay, blob périmé, jeton stopRec),
   CAM-19 (pause matérielle après NotReadableError).
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(pred, timeoutMs = 3000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (pred()) return true;
    await sleep(10);
  }
  return pred();
}

/* ---------- Stubs DOM ---------- */
const events = [];
const winListeners = {};
function makeEl() {
  const listeners = {};
  return {
    dataset: {}, style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); },
    _fire(type) { (listeners[type] || []).slice().forEach((fn) => fn({ type })); },
    setAttribute() {}, removeAttribute() {},
    getBoundingClientRect: () => ({ width: 0, height: 0 }),
    appendChild() {}, remove() {}, querySelector: () => null, querySelectorAll: () => []
  };
}
globalThis.document = {
  createElement: makeEl,
  addEventListener() {},
  querySelector: () => null,
  querySelectorAll: () => [],
  dispatchEvent(ev) { events.push({ type: ev.type, detail: ev.detail }); return true; }
};
globalThis.CustomEvent = class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
globalThis.window = {
  addEventListener(type, fn) { (winListeners[type] ||= []).push(fn); },
  isSecureContext: true
};
globalThis.Blob = class { constructor(parts, opts) { this.size = parts.reduce((s, p) => s + (p.size ?? 0), 0); this.type = opts?.type || ''; } };

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k)
};

/* ---------- Fausse caméra pilotable ---------- */
let gumCalls = [];
let gumImpl = null;
let devices = [];
const tracks = [];
function makeTrack(facingMode = 'user', deviceId = 'cam-' + facingMode) {
  const listeners = {};
  const track = {
    kind: 'video', muted: false, readyState: 'live', label: '',
    stopped: 0,
    getSettings: () => ({ width: 720, height: 1280, facingMode, deviceId }),
    getCapabilities: () => ({}),
    applyConstraints: async () => {},
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); },
    _fire(type) { (listeners[type] || []).slice().forEach((fn) => fn({ type })); },
    _count(type) { return (listeners[type] || []).length; },
    stop() { this.stopped++; this.readyState = 'ended'; }
  };
  tracks.push(track);
  return track;
}
function makeStream(facingMode, deviceId) {
  const track = makeTrack(facingMode, deviceId);
  return { getVideoTracks: () => [track], getTracks: () => [track] };
}
function wantedFacing(constraints) {
  const v = constraints?.video;
  return v?.facingMode?.ideal || 'user';
}
// Node 20 peut ne pas fournir navigator ; conserver celui des autres runtimes.
if (!globalThis.navigator) {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
}
Object.defineProperty(globalThis.navigator, 'mediaDevices', {
  configurable: true,
  value: {
    getUserMedia: (constraints) => {
      gumCalls.push({ t: Date.now(), constraints });
      return gumImpl(constraints);
    },
    enumerateDevices: async () => devices
  }
});

const videoModule = await import('../modules/video.js');
const {
  openCamera, closeCamera, nextCamera, video, getCameraState,
  startRec, stopRec, recording, paintRec, drawGhostSkeleton, currentVisibleView
} = videoModule;

const lastEvent = (type) => [...events].reverse().find((e) => e.type === type);

console.log('Lot C — video.js : ouverture, flip, mute, replay, fantôme');

/* --- CAM-01 / I2 : open A en attente, close, open B → B obtient un flux --- */
{
  gumCalls = [];
  gumImpl = (c) => sleep(60).then(() => makeStream(wantedFacing(c)));
  const a = openCamera();
  closeCamera();
  const b = openCamera();
  const [ra, rb] = await Promise.all([a, b]);
  assert('CAM-01 : ouverture A périmée → cancelled', ra?.cancelled === true, JSON.stringify(ra));
  assert('CAM-01 : ouverture B (neuve) → non annulée', rb?.cancelled !== true, JSON.stringify(rb));
  assert('CAM-01 : B obtient un flux attaché', video.srcObject !== null && video.srcObject !== undefined);
  assert('CAM-01 : getUserMedia rappelé pour B', gumCalls.length === 2, `calls=${gumCalls.length}`);
  closeCamera();
}

/* --- CAM-01 : open A, close, open B, close, open C → seul C aboutit --- */
{
  gumCalls = [];
  gumImpl = (c) => sleep(40).then(() => makeStream(wantedFacing(c)));
  const a = openCamera();
  closeCamera();
  const b = openCamera();
  closeCamera();
  const c = openCamera();
  const [ra, rb, rc] = await Promise.all([a, b, c]);
  assert('CAM-01 : A et B annulées', ra?.cancelled === true && rb?.cancelled === true, JSON.stringify([ra, rb]));
  assert('CAM-01 : C aboutit avec un flux', rc?.cancelled !== true && video.srcObject !== null, JSON.stringify(rc));
  closeCamera();
}

/* --- CAM-01 : deux appels de la même génération partagent l'ouverture --- */
{
  gumCalls = [];
  gumImpl = (c) => sleep(20).then(() => makeStream(wantedFacing(c)));
  const [r1, r2] = await Promise.all([openCamera(), openCamera()]);
  assert('même génération → une seule ouverture', gumCalls.length === 1 && !r1.cancelled && !r2.cancelled, `calls=${gumCalls.length}`);
  closeCamera();
}

/* --- CAM-19 : pause de 250 ms après NotReadableError avant le profil suivant --- */
{
  gumCalls = [];
  let n = 0;
  gumImpl = (c) => {
    n++;
    if (n === 1) return Promise.reject(Object.assign(new Error('busy'), { name: 'NotReadableError' }));
    return Promise.resolve(makeStream(wantedFacing(c)));
  };
  const r = await openCamera();
  const gap = gumCalls.length >= 2 ? gumCalls[1].t - gumCalls[0].t : -1;
  assert('CAM-19 : profil suivant tenté après NotReadableError', r?.cancelled !== true && gumCalls.length === 2, `calls=${gumCalls.length}`);
  assert('CAM-19 : délai ≥ 240 ms entre les profils', gap >= 240, `gap=${gap}`);
  closeCamera();
}

/* --- CAM-07 : flip raté → l'ancienne caméra est rouverte --- */
{
  devices = []; // une seule caméra : bascule par facingMode
  gumImpl = (c) => Promise.resolve(makeStream(wantedFacing(c)));
  await openCamera({ facing: 'user' });
  assert('pré-condition : caméra frontale ouverte', getCameraState().facing === 'user' && video.srcObject);
  // Les 4 profils de la caméra cible échouent (le dernier, `video: true`,
  // n'a pas de facingMode) ; la réouverture suivante (restauration) réussit.
  let flipCalls = 0;
  gumImpl = (c) => (++flipCalls <= 4
    ? Promise.reject(Object.assign(new Error('flip failed'), { name: 'NotReadableError' }))
    : Promise.resolve(makeStream(wantedFacing(c))));
  events.length = 0;
  let flipError = null;
  try { await nextCamera(); } catch (e) { flipError = e; }
  assert('CAM-07 : nextCamera rejette l’erreur du flip', flipError?.name === 'NotReadableError', String(flipError));
  const restored = await waitFor(() => video.srcObject && getCameraState().facing === 'user', 3000);
  assert('CAM-07 : ancienne caméra (frontale) rouverte', restored, JSON.stringify(getCameraState()));
  assert('CAM-07 : pas d’interruption émise quand la restauration réussit', !lastEvent('ori-camera-interrupted'));
  closeCamera();
}

/* --- CAM-07 : flip raté ET restauration ratée → ori-camera-interrupted --- */
{
  gumImpl = (c) => Promise.resolve(makeStream(wantedFacing(c)));
  await openCamera({ facing: 'user' });
  gumImpl = () => Promise.reject(Object.assign(new Error('dead'), { name: 'NotReadableError' }));
  events.length = 0;
  let flipError = null;
  try { await nextCamera(); } catch (e) { flipError = e; }
  assert('CAM-07 : flip rejeté', Boolean(flipError));
  const got = await waitFor(() => lastEvent('ori-camera-interrupted'), 4000);
  assert('CAM-07 : ori-camera-interrupted émis si la restauration échoue', got && lastEvent('ori-camera-interrupted').detail?.reason === 'flip-failed', JSON.stringify(lastEvent('ori-camera-interrupted')));
  closeCamera();
}

/* --- CAM-07 : caméra fermée pendant le flip → aucune restauration/interruption --- */
{
  gumImpl = (c) => Promise.resolve(makeStream(wantedFacing(c)));
  await openCamera({ facing: 'user' });
  gumImpl = () => Promise.reject(Object.assign(new Error('dead'), { name: 'NotReadableError' }));
  events.length = 0;
  const p = nextCamera().catch(() => null);
  closeCamera();
  await p;
  await sleep(700);
  assert('CAM-07 : fermeture pendant le flip → pas d’interruption', !lastEvent('ori-camera-interrupted'));
  assert('CAM-07 : fermeture pendant le flip → pas de flux rouvert', !video.srcObject);
}

/* --- CAM-08 : mute prolongé → interruption ; unmute → récupération --- */
{
  gumImpl = (c) => Promise.resolve(makeStream(wantedFacing(c)));
  await openCamera({ facing: 'user' });
  const track = video.srcObject.getVideoTracks()[0];
  assert('CAM-08 : écouteurs mute/unmute posés', track._count('mute') === 1 && track._count('unmute') === 1);
  events.length = 0;
  // Mute bref (< délai de grâce) : aucune alerte.
  track.muted = true; track._fire('mute');
  await sleep(100);
  track.muted = false; track._fire('unmute');
  await sleep(1700);
  assert('CAM-08 : mute bref ignoré', !lastEvent('ori-camera-interrupted') && !lastEvent('ori-camera-recovered'));
  // Mute prolongé : interruption, puis récupération à l'unmute.
  track.muted = true; track._fire('mute');
  await waitFor(() => lastEvent('ori-camera-interrupted'), 3000);
  assert('CAM-08 : mute prolongé → ori-camera-interrupted (muted)', lastEvent('ori-camera-interrupted')?.detail?.reason === 'muted', JSON.stringify(events));
  track.muted = false; track._fire('unmute');
  assert('CAM-08 : unmute → ori-camera-recovered', lastEvent('ori-camera-recovered')?.detail?.reason === 'unmuted', JSON.stringify(events));
  closeCamera();
  assert('CAM-08 : écouteurs retirés à la fermeture', track._count('mute') === 0 && track._count('unmute') === 0);
}

/* --- CAM-17 : startRec efface le blob périmé même sans enregistrement --- */
{
  recording.lastBlob = { size: 42 };
  const saved = globalThis.window.MediaRecorder;
  delete globalThis.window.MediaRecorder;
  const res = startRec(null);
  assert('CAM-17 : startRec sans MediaRecorder → pas démarré', res.started === false);
  assert('CAM-17 : blob de la session précédente effacé', recording.lastBlob === null);
  if (saved) globalThis.window.MediaRecorder = saved;
}

/* --- CAM-17 : done() de stopRec n'agit que sur SON enregistrement --- */
{
  class FakeRecorder {
    constructor() { this.state = 'recording'; this.mimeType = 'video/webm'; this.onstop = null; }
    stop() { this.state = 'inactive'; Promise.resolve().then(() => this.onstop?.()); }
  }
  const oldTrack = { stopped: 0, stop() { this.stopped++; } };
  recording.recorder = new FakeRecorder();
  recording.chunks = [{ size: 10 }];
  recording.captureStream = { getTracks: () => [oldTrack] };
  const p = stopRec();
  // Une nouvelle session démarre avant que l'ancien onstop n'arrive.
  recording.session = (recording.session || 0) + 1;
  const newChunks = [{ size: 99 }];
  const newTrack = { stopped: 0, stop() { this.stopped++; } };
  const newCapture = { getTracks: () => [newTrack] };
  recording.chunks = newChunks;
  recording.captureStream = newCapture;
  recording.lastBlob = null;
  const blob = await p;
  assert('CAM-17 : ancien blob construit avec SES morceaux', blob && blob.size === 10, `size=${blob?.size}`);
  assert('CAM-17 : morceaux de la nouvelle session intacts', recording.chunks === newChunks && newChunks.length === 1);
  assert('CAM-17 : flux de capture de la nouvelle session non arrêté', newTrack.stopped === 0 && recording.captureStream === newCapture);
  assert('CAM-17 : ancien flux de capture arrêté', oldTrack.stopped === 1);
  assert('CAM-17 : lastBlob de la nouvelle session non écrasé', recording.lastBlob === null);
  recording.captureStream = null;
  recording.chunks = [];
}

/* ---------- Faux contexte 2D (journal d'opérations) ---------- */
function makeCtx() {
  const ops = [];
  const ctx = { ops };
  for (const fn of ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'arc', 'fill', 'ellipse',
    'clearRect', 'fillRect', 'drawImage', 'setLineDash', 'setTransform']) {
    ctx[fn] = (...args) => ops.push([fn, ...args]);
  }
  ctx.scale = (x, y) => ops.push(['scale', x, y]);
  ctx.translate = (x, y) => ops.push(['translate', x, y]);
  ctx.fillText = (text, x, y) => ops.push(['fillText', text, x, y]);
  return ctx;
}
const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
lm[0] = { x: 0.5, y: 0.2, visibility: 0.9 };

/* --- CAM-16 : badge du fantôme contre-retourné quand l'affichage est miroité --- */
{
  gumImpl = (c) => Promise.resolve(makeStream(wantedFacing(c)));
  await openCamera({ facing: 'user' }); // frontale → miroir actif
  assert('pré-condition : miroir actif', getCameraState().mirror === true);
  const ctx = makeCtx();
  drawGhostSkeleton(ctx, lm, { sourceWidth: 720, sourceHeight: 1280, width: 360, height: 640, fit: 'contain', mirrored: false }, { delta: 3 });
  const iText = ctx.ops.findIndex((o) => o[0] === 'fillText');
  const flipBefore = ctx.ops.slice(0, iText).some((o) => o[0] === 'scale' && o[1] === -1);
  assert('CAM-16 : texte du badge dessiné', iText >= 0);
  assert('CAM-16 : contexte contre-retourné avant le texte (miroir)', flipBefore, JSON.stringify(ctx.ops.slice(Math.max(0, iText - 4), iText + 1)));
  closeCamera();
  await openCamera({ facing: 'environment' }); // arrière → pas de miroir
  const ctx2 = makeCtx();
  drawGhostSkeleton(ctx2, lm, { sourceWidth: 720, sourceHeight: 1280, width: 360, height: 640, fit: 'contain', mirrored: false }, { delta: 3 });
  assert('CAM-16 : pas de contre-retournement sans miroir', !ctx2.ops.some((o) => o[0] === 'scale' && o[1] === -1));
  closeCamera();
}

/* --- CAM-17 : paintRec suit la variable mirror (et non facing === 'user') --- */
{
  gumImpl = (c) => Promise.resolve(makeStream(wantedFacing(c)));
  await openCamera({ facing: 'user', mirror: false }); // frontale explicitement non miroitée
  const ctx = makeCtx();
  recording.on = true;
  recording.canvas = { width: 540, height: 960 };
  recording.ctx = ctx;
  paintRec({ landmarks: null, count: 0, startAt: Date.now(), duration: 1000 });
  assert('CAM-17 : replay non miroité quand mirror === false', !ctx.ops.some((o) => o[0] === 'scale' && o[1] === -1));
  closeCamera();
  await openCamera({ facing: 'environment', mirror: true });
  const ctx2 = makeCtx();
  recording.ctx = ctx2;
  paintRec({ landmarks: null, count: 0, startAt: Date.now(), duration: 1000 });
  assert('CAM-17 : replay miroité quand mirror === true', ctx2.ops.some((o) => o[0] === 'scale' && o[1] === -1));
  recording.canvas = null;
  recording.ctx = null;
  closeCamera();
}

/* --- CAM-14 : la boîte de l'hôte n'est pas remesurée à chaque frame --- */
{
  let measures = 0;
  const host = makeEl();
  host.getBoundingClientRect = () => { measures++; return { width: 360, height: 640 }; };
  video.parentElement = host;
  video.videoWidth = 720;
  video.videoHeight = 1280;
  const v1 = currentVisibleView();
  currentVisibleView();
  currentVisibleView();
  assert('CAM-14 : zone visible calculée', v1 && v1.boxWidth === 360, JSON.stringify(v1));
  assert('CAM-14 : une seule mesure pour 3 appels', measures === 1, `measures=${measures}`);
  (winListeners.resize || []).forEach((fn) => fn());
  currentVisibleView();
  assert('CAM-14 : resize invalide le cache', measures === 2, `measures=${measures}`);
  const other = makeEl();
  other.getBoundingClientRect = () => { measures++; return { width: 400, height: 700 }; };
  video.parentElement = other;
  const v2 = currentVisibleView();
  assert('CAM-14 : changement d’hôte → nouvelle mesure', measures === 3 && v2.boxWidth === 400, `measures=${measures}`);
  video.parentElement = null;
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
