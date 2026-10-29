/* ============================================================
   ORI-CHALLENGE — Test P0 5.2 + I3 : countdown de session-core.js
   Exécution : node tests/test-countdown.js
   QUA-07 : exerce le VRAI startCountdown de modules/session-core.js
   (ses dépendances DOM/audio/router sont remplacées par des stubs via
   les hooks de chargement ESM ; horloge factice déterministe).
   Vérifie : annulation à chaque étape 3/2/1/GO (jeton, écran, mode),
   un countdown complet lance onGo exactement une fois, et (I3 /
   AUD-03) le compte à rebours est gelé pendant une pause de
   visibilité — ni chiffre, ni earcon, ni onGo — puis reprend.
   ============================================================ */

import { register } from 'node:module';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* ---------- Dépendances de session-core remplacées ---------- */
const STUBS = {
  'video.js': `export const video = globalThis.__sc.video;
    export function getCameraState() { return { fit: 'contain' }; }
    export function applyMirror() {}
    export function applyCameraFit() {}`,
  'magic.js': 'export const magic = { setSurface() {}, attach() {} };',
  'visibility-pause.js': 'export function isVisibilityPaused() { return globalThis.__sc.paused; }',
  'router.js': 'export const router = globalThis.__sc.router;',
  'state.js': 'export const state = { get: () => globalThis.__sc.appState };',
  'audio.js': 'export function earcon(name) { globalThis.__sc.earcons.push(name); }'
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

const countdownEl = {
  textContent: '', offsetWidth: 0,
  classes: new Set(),
  classList: {
    add: (c) => countdownEl.classes.add(c),
    remove: (c) => countdownEl.classes.delete(c)
  }
};
globalThis.document = { querySelector: (sel) => (sel === '#countdown-num' ? countdownEl : null) };
globalThis.__sc = {
  video: {},
  paused: false,
  router: { current: 'countdown' },
  appState: { selectedMode: 'challenge' },
  earcons: []
};

const { startCountdown } = await import('../modules/session-core.js');

/* ---------- Horloge factice (setTimeout déterministe) ---------- */
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const clock = { now: 0, seq: 0, timers: [] };
globalThis.setTimeout = (fn, ms = 0) => {
  const id = ++clock.seq;
  clock.timers.push({ id, at: clock.now + ms, fn });
  return id;
};
globalThis.clearTimeout = (id) => { clock.timers = clock.timers.filter((t) => t.id !== id); };
function advance(ms) {
  const end = clock.now + ms;
  for (;;) {
    clock.timers.sort((a, b) => a.at - b.at || a.id - b.id);
    const next = clock.timers[0];
    if (!next || next.at > end) break;
    clock.timers.shift();
    clock.now = next.at;
    next.fn();
  }
  clock.now = end;
}
function reset() {
  clock.timers = [];
  __sc.paused = false;
  __sc.router.current = 'countdown';
  __sc.appState.selectedMode = 'challenge';
  __sc.earcons = [];
  countdownEl.textContent = '';
}
function run() {
  const tokenRef = { value: 0 };
  const res = { goCount: 0, tokenRef };
  startCountdown({ mode: 'challenge', tokenRef, onGo: () => { res.goCount++; } });
  return res;
}

console.log('Test P0 5.2 + I3 — countdown réel (session-core)');

/* --- 1. Countdown complet → onGo exactement une fois, séquence d'earcons --- */
{
  reset();
  const r = run();
  assert('affiche 3 immédiatement', countdownEl.textContent === '3');
  advance(2899);
  assert('pas de GO avant 3×800 + 500 ms', r.goCount === 0, `go=${r.goCount}`);
  advance(1);
  assert('countdown complet → onGo exactement 1 fois', r.goCount === 1, `go=${r.goCount}`);
  assert('séquence earcons toere, toere, toere-high, pahu', __sc.earcons.join(',') === 'toere,toere,toere-high,pahu', __sc.earcons.join(','));
  advance(5000);
  assert('aucun 2e onGo après la fin', r.goCount === 1);
  assert('plus aucun timer en attente', clock.timers.length === 0, `timers=${clock.timers.length}`);
}

/* --- 2. Back (jeton invalidé) à chaque étape → jamais onGo --- */
for (const [label, at] of [['3', 100], ['2', 900], ['1', 1700], ['GO', 2500]]) {
  reset();
  const r = run();
  advance(at);
  r.tokenRef.value++;
  advance(5000);
  assert(`Back pendant « ${label} » → pas de run`, r.goCount === 0, `go=${r.goCount}`);
}

/* --- 3. Changement d'écran ou de mode pendant le countdown → pas de run --- */
{
  reset();
  const r = run();
  advance(1000);
  __sc.router.current = 'home';
  advance(5000);
  assert('écran quitté → pas de run', r.goCount === 0);
  reset();
  const r2 = run();
  advance(2500);
  __sc.appState.selectedMode = 'fun';
  advance(5000);
  assert('mode changé pendant GO → pas de run', r2.goCount === 0);
}

/* --- 4. Relance du countdown : l'ancien est invalidé, un seul run --- */
{
  reset();
  const tokenRef = { value: 0 };
  let go = 0;
  startCountdown({ mode: 'challenge', tokenRef, onGo: () => go++ });
  advance(1200);
  startCountdown({ mode: 'challenge', tokenRef, onGo: () => go++ });
  advance(10000);
  assert('countdown relancé → un seul onGo', go === 1, `go=${go}`);
}

/* --- 5. I3 : pause de visibilité pendant les chiffres → gel, puis reprise --- */
{
  reset();
  const r = run();
  advance(900); // « 2 » affiché à 800 ms
  assert('pré-condition : « 2 » affiché', countdownEl.textContent === '2');
  __sc.paused = true;
  const earconsAtPause = __sc.earcons.length;
  advance(10000);
  assert('I3 : aucun chiffre suivant pendant la pause', countdownEl.textContent === '2', countdownEl.textContent);
  assert('I3 : aucun earcon pendant la pause', __sc.earcons.length === earconsAtPause, __sc.earcons.join(','));
  assert('I3 : aucun onGo pendant la pause', r.goCount === 0);
  __sc.paused = false;
  advance(250);
  assert('I3 : reprise → chiffre suivant', countdownEl.textContent === '1', countdownEl.textContent);
  advance(1400);
  assert('I3 : reprise → onGo exactement une fois', r.goCount === 1, `go=${r.goCount}`);
  assert('I3 : 4 earcons au total (aucun doublon)', __sc.earcons.length === 4, __sc.earcons.join(','));
}

/* --- 6. I3 : pause pendant « GO! » → onGo différé jusqu'à la reprise --- */
{
  reset();
  const r = run();
  advance(2500); // GO! affiché à 2400, onGo prévu à 2900
  __sc.paused = true;
  advance(10000);
  assert('I3 : pas de onGo pendant la pause (étape GO)', r.goCount === 0);
  __sc.paused = false;
  advance(250);
  assert('I3 : onGo dès la reprise', r.goCount === 1, `go=${r.goCount}`);
}

/* --- 7. I3 : Back pendant la pause → jamais de run même après reprise --- */
{
  reset();
  const r = run();
  advance(900);
  __sc.paused = true;
  advance(1000);
  r.tokenRef.value++;
  __sc.paused = false;
  advance(10000);
  assert('I3 : abandon pendant la pause → pas de run', r.goCount === 0);
}

globalThis.setTimeout = realSetTimeout;
globalThis.clearTimeout = realClearTimeout;
console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
