/* ============================================================
   ORI-CHALLENGE — Test du pattern de finalisation unique (P1.D)
   Exécution : node tests/test-finish-once.js
   QUA-07 : exerce les VRAIS startRunLoop / startWatchdog /
   stopRunLoop de modules/session-core.js (stubs DOM via hooks de
   chargement ESM). Les modes branchent dessus une finalisation
   idempotente (requestFinish) : fin automatique par la boucle,
   expiration du watchdog et bouton Stop doivent converger vers
   UNE seule finalisation, et la boucle doit s'arrêter net.
   ============================================================ */

import { register } from 'node:module';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const STUBS = {
  'video.js': `export const video = globalThis.__sc.video;
    export function getCameraState() { return { fit: 'contain' }; }
    export function applyMirror() {}
    export function applyCameraFit() {}`,
  'magic.js': 'export const magic = { setSurface() {}, attach() {} };',
  'visibility-pause.js': 'export function isVisibilityPaused() { return globalThis.__sc.paused; }',
  'router.js': 'export const router = { current: "run" };',
  'state.js': 'export const state = { get: () => ({}) };',
  'audio.js': 'export function earcon() {}'
};
const loader = `
const stubs = ${JSON.stringify(STUBS)};
export async function resolve(specifier, context, next) {
  if (context.parentURL && context.parentURL.endsWith('/session-core.js')) {
    for (const [name, src] of Object.entries(stubs)) {
      if (specifier === './' + name) return { url: 'data:text/javascript,' + encodeURIComponent(src), shortCircuit: true };
    }
  }
  return next(specifier, context);
}`;
register('data:text/javascript,' + encodeURIComponent(loader));

/* Vidéo factice : requestVideoFrameCallback mis en file, frame() les exécute. */
const video = {
  queue: new Map(), seq: 0,
  requestVideoFrameCallback(cb) { const id = ++this.seq; this.queue.set(id, cb); return id; },
  cancelVideoFrameCallback(id) { this.queue.delete(id); },
  frame(t) { const cbs = [...this.queue.values()]; this.queue.clear(); cbs.forEach((cb) => cb(t)); }
};
globalThis.__sc = { video, paused: false };
globalThis.cancelAnimationFrame = () => {};

const { startRunLoop, stopRunLoop, startWatchdog } = await import('../modules/session-core.js');

/* Session type mode (challenge/fun/rythme) : finalisation idempotente. */
function makeSession({ durationMs = 60000, autoFinishAt = Infinity } = {}) {
  const s = {
    running: false, finishing: false, finishPromise: null,
    ticks: 0, finishCount: 0, saves: 0,
    handles: { vfc: null, raf: null },
    watchdog: { id: null },
    startAt: Date.now()
  };
  s.requestFinish = () => {
    if (s.finishing) return s.finishPromise;
    s.finishing = true;
    s.running = false;
    stopRunLoop(s.handles, s.watchdog);
    s.finishPromise = Promise.resolve().then(() => { s.finishCount++; s.saves++; return s.finishCount; });
    return s.finishPromise;
  };
  s.start = () => {
    s.running = true;
    startRunLoop({
      tick: () => { s.ticks++; if (s.ticks >= autoFinishAt) s.requestFinish(); },
      isRunning: () => s.running,
      handles: s.handles
    });
    startWatchdog({
      startAt: () => s.startAt,
      duration: () => durationMs,
      isRunning: () => s.running,
      onFinish: () => s.requestFinish(),
      ref: s.watchdog
    });
  };
  return s;
}

console.log('Test finalisation unique — boucle, watchdog et Stop réels (session-core)');

/* --- 1. Fin automatique pendant un tick : une finalisation, boucle coupée net --- */
{
  const s = makeSession({ autoFinishAt: 10 });
  s.start();
  for (let i = 0; i < 15; i++) video.frame(i * 33);
  await Promise.resolve();
  assert('fin auto : une seule finalisation', s.finishCount === 1, `finish=${s.finishCount}`);
  assert('fin auto : exactement 10 ticks (stop net)', s.ticks === 10, `ticks=${s.ticks}`);
  assert('fin auto : plus aucune frame programmée', video.queue.size === 0, `queue=${video.queue.size}`);
  assert('fin auto : watchdog arrêté', s.watchdog.id === null);
}

/* --- 2. Stop double → 1 seule finalisation, même promesse --- */
{
  const s = makeSession();
  s.start();
  video.frame(0);
  const p1 = s.requestFinish();
  const p2 = s.requestFinish();
  await Promise.all([p1, p2]);
  assert('Stop double → 1 finalisation', s.finishCount === 1, `finish=${s.finishCount}`);
  assert('stop() retourne la même promesse', p1 === p2);
  const ticks = s.ticks;
  video.frame(33);
  assert('aucun tick après Stop', s.ticks === ticks && video.queue.size === 0);
}

/* --- 3. Expiration du watchdog (flux vidéo figé) → finalisation --- */
{
  const s = makeSession({ durationMs: 100 });
  s.startAt = Date.now() - 1000; // durée déjà écoulée, aucune frame vidéo
  s.start();
  await sleep(400);
  assert('watchdog : fin sans aucune frame vidéo', s.finishCount === 1, `finish=${s.finishCount}`);
  await sleep(400);
  assert('watchdog : pas de 2e finalisation', s.finishCount === 1 && s.saves === 1, `finish=${s.finishCount}`);
  assert('watchdog : intervalle libéré', s.watchdog.id === null);
}

/* --- 4. Course watchdog / Stop → 1 seule finalisation + 1 sauvegarde --- */
{
  const s = makeSession({ durationMs: 100 });
  s.startAt = Date.now() - 1000;
  s.start();
  s.requestFinish(); // Stop dans la même tâche que l'échéance du watchdog
  await sleep(400);
  assert('course watchdog/Stop → 1 finalisation', s.finishCount === 1, `finish=${s.finishCount}`);
  assert('1 seule sauvegarde', s.saves === 1, `saves=${s.saves}`);
}

/* --- 5. Watchdog gelé pendant la pause de visibilité --- */
{
  const s = makeSession({ durationMs: 100 });
  s.startAt = Date.now() - 1000;
  globalThis.__sc.paused = true;
  s.start();
  await sleep(400);
  assert('pause : le watchdog ne termine pas la session', s.finishCount === 0);
  video.frame(0);
  assert('pause : la boucle ne tique pas', s.ticks === 0);
  globalThis.__sc.paused = false;
  await sleep(400);
  assert('reprise : le watchdog termine la session', s.finishCount === 1, `finish=${s.finishCount}`);
}

/* --- 6. Idempotence sur session déjà terminée --- */
{
  const s = makeSession();
  s.requestFinish();
  s.requestFinish();
  await sleep(5);
  assert('finish idempotente', s.saves === 1, `saves=${s.saves}`);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
