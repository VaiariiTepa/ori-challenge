/* ============================================================
   ORI-CHALLENGE — Lot C : cycle de vie du moteur de pose (modes.js)
   Exécution : node tests/test-c-modes-lifecycle.js
   Le VRAI modes.js tourne avec le vrai PoseWorkerClient, le vrai
   scheduler et la vraie calibration ; seuls MediaPipe, video.js,
   storage.js et camera-controller.js sont remplacés (hooks de
   chargement ESM — aucune dépendance externe).
   Couvre : CAM-02, CAM-05, CAM-06, CAM-10, CAM-11, CAM-12,
   CAM-19 (écoute ori-camera-recovered), SEC-01 (repli principal).
   ============================================================ */

import { register } from 'node:module';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flush = async (n = 5) => { for (let i = 0; i < n; i++) await Promise.resolve(); await sleep(0); };

/* ---------- Modules remplacés ---------- */
const STUBS = {
  'vision_bundle.mjs': `
    export const FilesetResolver = { forVisionTasks: async (p) => { globalThis.__mp.filesetCalls++; return { p }; } };
    export const PoseLandmarker = { createFromOptions: (fs, opts) => globalThis.__mp.create(opts) };`,
  'video.js': 'export const video = globalThis.__video;',
  'storage.js': `
    export function getSettings() { return { poseModel: 'lite', ...(globalThis.__settings || {}) }; }
    export function getCalibration() { return null; }
    export function saveCalibration() {}`,
  'camera-controller.js': 'export function setEngineStatus(s) { (globalThis.__engine ||= []).push(s); }'
};
const loader = `
const stubs = ${JSON.stringify(STUBS)};
export async function resolve(specifier, context, next) {
  for (const [name, src] of Object.entries(stubs)) {
    if (specifier === './' + name || specifier.endsWith('/' + name)) {
      return { url: 'data:text/javascript,' + encodeURIComponent(src), shortCircuit: true };
    }
  }
  return next(specifier, context);
}`;
register('data:text/javascript,' + encodeURIComponent(loader));

/* ---------- Environnement ---------- */
const docListeners = {};
globalThis.document = {
  addEventListener(type, fn) { (docListeners[type] ||= []).push(fn); },
  dispatchEvent(ev) { (docListeners[ev.type] || []).forEach((fn) => fn(ev)); return true; },
  querySelector: () => null,
  querySelectorAll: () => []
};
globalThis.CustomEvent = class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
globalThis.window = globalThis;
globalThis.location = { origin: 'http://localhost', href: 'http://localhost/ori-challenge/' };
const fetchCalls = [];
globalThis.fetch = (input) => { fetchCalls.push(input); return Promise.resolve({ status: 200 }); };

globalThis.__video = { readyState: 4, videoWidth: 720, videoHeight: 1280 };
const landmarkers = [];
let createGate = null;
globalThis.__mp = {
  filesetCalls: 0,
  createCalls: [],
  async create(opts) {
    this.createCalls.push(opts);
    if (createGate) await createGate;
    const lm = {
      closed: 0,
      close() { this.closed++; },
      detectForVideo: () => ({ landmarks: [[{ x: 0.5, y: 0.5, visibility: 0.9 }]], worldLandmarks: [[]] })
    };
    landmarkers.push(lm);
    return lm;
  }
};

const workers = [];
globalThis.Worker = class {
  constructor() { this.sent = []; this.terminated = false; workers.push(this); }
  postMessage(msg) { this.sent.push(msg); }
  terminate() { this.terminated = true; }
  emit(data) { this.onmessage?.({ data }); }
};
const bitmapCalls = [];
globalThis.createImageBitmap = async (...args) => { bitmapCalls.push(args); return { close() {} }; };

/* ---------- Chargement des vrais modules ---------- */
const { PoseWorkerClient } = await import('../modules/pose-worker-client.js');
const clients = [];
const originalStart = PoseWorkerClient.prototype.start;
PoseWorkerClient.prototype.start = function patchedStart() {
  clients.push(this);
  return originalStart.call(this);
};
const modes = await import('../modules/modes.js');
const { loadModel, detect, stopDetection, currentModelId } = modes;
const { activeModelVersion } = await import('../modules/calibration.js');
const { scheduler } = await import('../modules/pose-scheduler.js');
const backend = () => modes.backendState;
const closeCameraEvent = () => document.dispatchEvent(new CustomEvent('ori-camera-closed'));

async function loadWorker() {
  const p = loadModel();
  await flush();
  workers.at(-1).emit({ type: 'ready' });
  await p;
  return { client: clients.at(-1), worker: workers.at(-1) };
}

console.log('Lot C — modes.js : chargement, repli, arrêt du moteur de pose');

/* --- Chargement Worker nominal + CAM-12 --- */
let A;
{
  A = await loadWorker();
  assert('Worker prêt → backend worker', backend() === 'worker', backend());
  assert('CAM-12 : modèle chargé = lite', currentModelId() === 'lite' && activeModelVersion() === 'pose_landmarker_lite');
}

/* --- CAM-11 : vidéo sans frame → aucune ImageBitmap, aucun repli --- */
{
  globalThis.__video.readyState = 1;
  bitmapCalls.length = 0;
  for (let i = 0; i < 6; i++) {
    detect(1000 + i * 100);
    await flush();
  }
  assert('CAM-11 : aucune ImageBitmap tant que la vidéo n’a pas de frame', bitmapCalls.length === 0, `calls=${bitmapCalls.length}`);
  assert('CAM-11 : rejets locaux ≠ erreurs Worker (pas de repli)', backend() === 'worker' && globalThis.__mp.createCalls.length === 0, backend());
  assert('CAM-11 : verrou du scheduler libéré', scheduler.inferenceInFlight === false);
  globalThis.__video.readyState = 4;
}

/* --- CAM-05 : un résultat de l'ancien client est ignoré par modes.js --- */
let B;
{
  closeCameraEvent();
  assert('stopDetection : ancien client arrêté', A.client.closed === true);
  B = await loadWorker();
  const stale = [{ x: 0.11, y: 0.22, visibility: 0.9 }];
  A.client.onResult({ landmarks: stale, worldLandmarks: null, timestamp: 5000, sentAt: 4990 });
  const res = detect(5001);
  await flush();
  assert('CAM-05 : pose de l’ancien client non injectée', !res || res.landmarks !== stale, JSON.stringify(res));
}

/* --- POSE-03 : contrat de fraîcheur identique Worker / principal --- */
{
  const landmarks = [{ x: 0.5, y: 0.5, visibility: .99 }];
  B.client.onResult({ landmarks, worldLandmarks: null, timestamp: 5100, sentAt: 5090 });
  const first = detect(5101);
  assert('Worker : frame consommée une seule fois, timestamp source conservé', first?.cached === false && first.timestamp === 5100);
  B.client.onResult({ landmarks: null, worldLandmarks: null, timestamp: 5150, sentAt: 5140 });
  const missed = detect(5151);
  assert('Worker : premier résultat vide → affichage seul (cached)', missed?.cached === true && missed.timestamp === 5100);
  B.client.onResult({ landmarks: null, worldLandmarks: null, timestamp: 5200, sentAt: 5190 });
  assert('Worker : deuxième résultat vide → aucune pose', detect(5201) === null);
}

/* --- CAM-06 : crash du Worker après ready → repli principal immédiat --- */
{
  B.worker.onerror?.({ message: 'crash' });
  await flush(10);
  assert('CAM-06 : un seul crash suffit à basculer', globalThis.__mp.createCalls.length === 1, `create=${globalThis.__mp.createCalls.length}`);
  assert('CAM-06 : backend principal actif', backend() === 'main', backend());
  const r = detect(6000);
  assert('CAM-06 : détection servie par le landmarker principal', Array.isArray(r?.landmarks), JSON.stringify(r));
  assert('Principal : nouvelle frame datée et fraîche', r?.cached === false && r.timestamp === 6000);
  const realDetect = landmarkers.at(-1).detectForVideo;
  landmarkers.at(-1).detectForVideo = () => ({ landmarks: [] });
  const missed = detect(6050);
  assert('Principal : résultat vide ne transforme pas le cache en nouveau mouvement', missed?.cached === true && missed.timestamp === 6000);
  assert('Principal : deuxième résultat vide → aucune pose', detect(6100) === null);
  landmarkers.at(-1).detectForVideo = realDetect;
  assert('Principal : retour du suivi → une nouvelle frame', detect(6200)?.cached === false);
  assert('Principal : tick sans inférence → pose cached', detect(6201)?.cached === true);
}

/* --- SEC-01 : garde réseau posée sur le thread principal avant MediaPipe --- */
{
  let err = null;
  try { await fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' }); } catch (e) { err = e; }
  assert('SEC-01 : fetch du journal MediaPipe refusé (thread principal)', err instanceof TypeError && fetchCalls.length === 0, String(err));
  await fetch('/ori-challenge/manifest.json');
  assert('SEC-01 : fetch même origine toujours possible', fetchCalls.length === 1);
}

/* --- CAM-02 : stopDetection ferme le landmarker principal --- */
{
  const lm = landmarkers.at(-1);
  closeCameraEvent();
  assert('CAM-02 : landmarker.close() appelé', lm.closed === 1, `closed=${lm.closed}`);
  assert('CAM-02 : backend réinitialisé', backend() === 'starting');
}

/* --- CAM-10 : arrêt pendant le démarrage du Worker → jamais pendant --- */
{
  const createBefore = globalThis.__mp.createCalls.length;
  const p = loadModel();
  await flush();
  const pendingWorker = workers.at(-1);
  closeCameraEvent();
  const outcome = await Promise.race([p.then((v) => ({ v }), (e) => ({ e })), sleep(500).then(() => 'timeout')]);
  assert('CAM-10 : loadModel se résout (pas d’attente infinie)', outcome !== 'timeout', String(outcome));
  assert('CAM-10 : chargement annulé → null, sans rejet', outcome?.v === null, JSON.stringify(outcome));
  assert('CAM-10 : pas de repli principal lancé', globalThis.__mp.createCalls.length === createBefore);
  assert('CAM-10 : Worker en démarrage arrêté', pendingWorker.sent.some((m) => m.type === 'close'));
  pendingWorker.emit({ type: 'ready' }); // ready tardif : ignoré
  assert('CAM-10 : ready tardif ignoré', backend() === 'starting', backend());
}

/* --- CAM-10 : arrêt pendant la création du landmarker principal --- */
{
  globalThis.__oriDev = true;
  globalThis.__oriDisablePoseWorker = true;
  let release;
  createGate = new Promise((r) => { release = r; });
  const p = loadModel();
  await flush();
  closeCameraEvent();
  release();
  createGate = null;
  const v = await p;
  const lm = landmarkers.at(-1);
  assert('CAM-10 : chargement principal périmé → null', v === null);
  assert('CAM-10 : landmarker créé après l’arrêt immédiatement fermé', lm && lm.closed === 1);
  assert('CAM-10 : aucun backend ressuscité', backend() === 'starting' && detect(9000) === null, backend());
}

/* --- CAM-12 : modèle full réellement chargé --- */
{
  globalThis.__settings = { poseModel: 'full' };
  await loadModel();
  const last = globalThis.__mp.createCalls.at(-1);
  assert('CAM-12 : landmarker créé avec le modèle full', String(last?.baseOptions?.modelAssetPath).endsWith('pose_landmarker_full.task'), last?.baseOptions?.modelAssetPath);
  assert('CAM-12 : currentModelId() = full', currentModelId() === 'full');
  assert('CAM-12 : version publiée à la calibration', activeModelVersion() === 'pose_landmarker_full');
  globalThis.__settings = { poseModel: 'lite' };
  assert('CAM-12 : le modèle CHARGÉ prime sur le réglage modifié', currentModelId() === 'full');
  closeCameraEvent();
  assert('CAM-12 : après déchargement → modèle du réglage', currentModelId() === 'lite' && activeModelVersion() === 'pose_landmarker_lite');
  globalThis.__oriDisablePoseWorker = false;
  globalThis.__oriDev = false;
}

/* --- CAM-08 / CAM-19 : ori-camera-recovered libère l'état de pose --- */
{
  scheduler.inferenceInFlight = true;
  document.dispatchEvent(new CustomEvent('ori-camera-recovered'));
  assert('ori-camera-recovered : verrou d’inférence libéré', scheduler.inferenceInFlight === false);
  assert('ori-pose-reset n’est plus écouté (code mort retiré)', !docListeners['ori-pose-reset']);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
