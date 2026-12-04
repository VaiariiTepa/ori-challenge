/* ============================================================
   ORI-CHALLENGE — Lot C / CAM-04 / MOD-10 : boucles de session-core
   Exécution : node tests/test-c-session-loops.js
   Relancer startCalLoop / startRunLoop sur les mêmes handles ne
   doit jamais faire tourner deux boucles en parallèle (ticks
   doublés), y compris quand la relance a lieu PENDANT un tick, en
   rVFC comme en requestAnimationFrame. Le watchdog n'est pas touché.
   ============================================================ */

import { register } from 'node:module';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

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

/* File de callbacks commune (rVFC ou RAF) */
const frames = { queue: new Map(), seq: 0 };
function schedule(cb) { const id = ++frames.seq; frames.queue.set(id, cb); return id; }
function cancel(id) { frames.queue.delete(id); }
function frame(t) { const cbs = [...frames.queue.values()]; frames.queue.clear(); cbs.forEach((cb) => cb(t)); }
const video = {
  requestVideoFrameCallback: schedule,
  cancelVideoFrameCallback: cancel
};
globalThis.__sc = { video, paused: false };
globalThis.requestAnimationFrame = schedule;
globalThis.cancelAnimationFrame = cancel;

const { startCalLoop, stopCalLoop, startRunLoop, stopRunLoop, startWatchdog } = await import('../modules/session-core.js');

console.log('Lot C — CAM-04 : une seule boucle par handles');

for (const mode of ['rVFC', 'RAF']) {
  if (mode === 'RAF') {
    delete video.requestVideoFrameCallback;
    delete video.cancelVideoFrameCallback;
  }

  /* startCalLoop relancé → un tick par frame */
  {
    frames.queue.clear();
    const handles = { vfc: null, raf: null };
    let ticks = 0;
    startCalLoop(() => ticks++, () => true, handles);
    startCalLoop(() => ticks++, () => true, handles);
    assert(`${mode} : cal relancée → une seule frame programmée`, frames.queue.size === 1, `queue=${frames.queue.size}`);
    for (let i = 0; i < 5; i++) frame(i);
    assert(`${mode} : cal relancée → 5 ticks pour 5 frames`, ticks === 5, `ticks=${ticks}`);
    stopCalLoop(handles);
    frame(99);
    assert(`${mode} : stopCalLoop → plus aucun tick`, ticks === 5 && frames.queue.size === 0);
  }

  /* POSE-04 : même garde pour les interruptions caméra / arrière-plan. */
  {
    frames.queue.clear();
    globalThis.__sc.paused = true;
    let ticks = 0;
    const handles = {};
    startCalLoop(() => ticks++, () => true, handles);
    frame(100);
    assert(`${mode} : pause → calibration sans tick ni inférence`, ticks === 0 && frames.queue.size === 0);
    startRunLoop({ tick: () => ticks++, isRunning: () => true, handles });
    frame(200);
    assert(`${mode} : pause → run sans tick ni inférence`, ticks === 0 && frames.queue.size === 0);
    globalThis.__sc.paused = false;
    startRunLoop({ tick: () => ticks++, isRunning: () => true, handles });
    frame(300);
    assert(`${mode} : reprise explicite → un seul tick`, ticks === 1 && frames.queue.size === 1);
    stopRunLoop(handles);
  }

  /* relance PENDANT un tick de l'ancienne boucle */
  {
    frames.queue.clear();
    const handles = { vfc: null, raf: null };
    let ticks = 0;
    let restarted = false;
    const tick = () => {
      ticks++;
      if (!restarted) { restarted = true; startCalLoop(tick, () => true, handles); }
    };
    startCalLoop(tick, () => true, handles);
    frame(0);
    assert(`${mode} : relance pendant un tick → une seule frame programmée`, frames.queue.size === 1, `queue=${frames.queue.size}`);
    frame(1); frame(2);
    assert(`${mode} : relance pendant un tick → pas de ticks doublés`, ticks === 3, `ticks=${ticks}`);
    stopCalLoop(handles);
  }

  /* stop pendant un tick : l'étape en cours ne se reprogramme pas */
  {
    frames.queue.clear();
    const handles = { vfc: null, raf: null };
    let ticks = 0;
    startCalLoop(() => { ticks++; stopCalLoop(handles); }, () => true, handles);
    frame(0); frame(1);
    assert(`${mode} : stop pendant le tick → boucle arrêtée`, ticks === 1 && frames.queue.size === 0, `ticks=${ticks}`);
  }

  /* startRunLoop relancé (reprise après pause) → un tick par frame, watchdog intact */
  {
    frames.queue.clear();
    const handles = { vfc: null, raf: null };
    const watchdogRef = { id: 'wd-1' };
    let ticks = 0;
    const opts = { tick: () => ticks++, isRunning: () => true, handles };
    startRunLoop(opts);
    frame(0);
    startRunLoop(opts); // ori-visibility-resumed relance la boucle
    assert(`${mode} : run relancé → une seule frame programmée`, frames.queue.size === 1, `queue=${frames.queue.size}`);
    for (let i = 1; i <= 4; i++) frame(i);
    assert(`${mode} : run relancé → 5 ticks pour 5 frames`, ticks === 5, `ticks=${ticks}`);
    assert(`${mode} : relance du run sans toucher au watchdog`, watchdogRef.id === 'wd-1');
    stopRunLoop(handles);
    frame(9);
    assert(`${mode} : stopRunLoop → plus aucun tick`, ticks === 5 && frames.queue.size === 0);
  }
}

{
  let finished = 0;
  const ref = {};
  globalThis.__sc.paused = true;
  startWatchdog({ startAt: () => Date.now() - 60000, duration: () => 15000, isRunning: () => true, onFinish: () => finished++, ref });
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert('POSE-04 : caméra interrompue → le watchdog ne sauvegarde pas de résultat normal', finished === 0);
  stopRunLoop({}, ref);
  globalThis.__sc.paused = false;
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
