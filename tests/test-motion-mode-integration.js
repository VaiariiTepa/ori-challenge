/* Vrais tickRythme/tickFun, Counter, buildSignal et audio ; seuls la caméra,
   le DOM et les effets sont simulés. Les exports de test sont ajoutés par le
   chargeur sans modifier les modules livrés au navigateur. */
import assert from 'node:assert/strict';
import { register } from 'node:module';
let now = 1000;
Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } });
Date.now = () => 1_000_000 + now;
const listeners = {};
globalThis.document = { createElement: () => ({}), querySelector: () => null, querySelectorAll: () => [], addEventListener(type, fn) { (listeners[type] ||= []).push(fn); } };
globalThis.localStorage = { getItem: (key) => key === 'ori-settings' ? '{"sound":false}' : null };
const gains = [];
const audioContext = {
  state: 'running', currentTime: 1, destination: {},
  createGain() {
    const gain = { value: 1, calls: [], cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; },
      linearRampToValueAtTime(v, t) { this.calls.push({ value: v, at: t, observedAt: now }); }, setTargetAtTime() {} };
    gains.push(gain);
    return { gain, connect() {}, disconnect() {} };
  }
};
globalThis.window = { addEventListener() {}, AudioContext: function () { return audioContext; } };
const engine = await import('../modules/modes.js');
const audio = await import('../modules/audio.js');
globalThis.__motionEngine = engine;
globalThis.__detected = null;
globalThis.__sharedLm = null;
globalThis.__selectedMode = 'rythme';
function noops(names) { return names.map((name) => `export function ${name}() {}`).join('\n'); }
const stubs = {
  'router.js': `export const router = { current: 'run', show(name) { this.current = name; }, onBack() {} };`,
  'state.js': `export const state = { get: () => ({ selectedMode: globalThis.__selectedMode }) };`,
  'storage.js': noops(['saveCalibration','saveSession','updateSession','saveVideo','trimVideos']) + `
    export const KEYS = {}; export const getCalibrationForCamera = () => null;
    export const getRecord = () => 0; export const getSettings = () => ({ sound: false });
    export const getHistory = () => []; export const get = () => 0; export const set = () => true;
    export const metricKeyOf = (value) => JSON.stringify(value);`,
  'pose-share.js': `export const setSharedLm = (lm) => globalThis.__sharedLm = lm;
    export const getSharedLm = () => globalThis.__sharedLm; export const clearSharedLm = () => globalThis.__sharedLm = null;`,
  'result-effects.js': noops(['animateScore','renderArcadeRank','renderCoach','resetLiveCombo','updateLiveCombo','triggerHaptic']),
  'video.js': noops(['closeCamera','cameraError','startRec','pauseRec','resumeRec','paintRec','stopRec','releaseRecordingBlob','setLastLandmarks','drawSkeleton','drawGhostSkeleton']) + `
    export const video = { videoWidth: 0, videoHeight: 0 }; export const overlay = null;
    export const currentVisibleView = () => null; export const estimateLightLevel = () => null;
    export const getCameraState = () => ({});`,
  'camera-controller.js': noops(['open','flip','withBusy']),
  'modes.js': `export const { counter, OneEuro, buildSignal, speedProfiles, tempos } = globalThis.__motionEngine;
    export const loadModel = async () => ({}); export const detect = () => globalThis.__detected;`,
  'magic.js': `export const magic = { enabled: false, hasTransform: true, setEnabled(v) { this.enabled=v; }, resetSmooth() {}, setFunBoost() {}, processLandmarks() {}, trigger() {}, smooth: (_key, value) => value, explosionAtNormalized() {} };`,
  'ghost.js': `export const ghost = { init() {}, update() {} };`,
  'share.js': noops(['shareCard','shareVideo','shareVsChallenge']),
  'toast.js': noops(['showToast']),
  'visibility-pause.js': noops(['setVisibilityActive']),
  'modal.js': noops(['openModal','closeModal']),
  'pwa.js': noops(['setPwaSessionActive']),
  'session-core.js': noops(['attachVideo','attachVideoToStage','updateMagicSurface','setupMagicLive','attachMagicCanvas','startCalLoop','stopCalLoop','startCountdown','startRunLoop','stopRunLoop','startWatchdog']) + `export const fpsFrom = () => 24;`
};
const loader = `
 const stubs = ${JSON.stringify(stubs)};
 export async function resolve(specifier, context, next) {
   if (context.parentURL?.endsWith('/fun.js') || context.parentURL?.endsWith('/rythme.js')) {
     const name = specifier.split('/').at(-1);
     if (stubs[name]) return { url: 'data:text/javascript,' + encodeURIComponent(stubs[name]), shortCircuit: true };
   }
   return next(specifier, context);
 }
 export async function load(url, context, next) {
   const result = await next(url, context);
   if (url.endsWith('/rythme.js')) return { ...result, source: String(result.source) + '\\nexport const motionTest = { tickRythme, startRythmeRun, rythme };' };
   if (url.endsWith('/fun.js')) return { ...result, source: String(result.source) + '\\nexport const motionTest = { tickFun, startFunRun, fun };' };
   return result;
 }
`;
register('data:text/javascript,' + encodeURIComponent(loader));
const rythme = (await import('../modules/rythme.js')).motionTest;
const fun = (await import('../modules/fun.js')).motionTest;
let checks = 0;
function check(label, fn) { fn(); checks++; console.log(`  ✓ ${label}`); }
function pose(offset = 0, visible = true) {
  const p = (x,y) => ({ x: x + offset, y, z: 0, visibility: visible ? .99 : .1 });
  const lm = Array.from({ length: 33 }, () => p(.5, .5));
  lm[0]=p(.5,.15); lm[11]=p(.42,.3); lm[12]=p(.58,.3);
  lm[13]=p(.4,.4); lm[14]=p(.6,.4); lm[15]=p(.38,.45); lm[16]=p(.62,.45);
  lm[23]=p(.46,.6); lm[24]=p(.54,.6); lm[25]=p(.47,.72); lm[26]=p(.53,.72);
  lm[27]=p(.47,.9); lm[28]=p(.53,.9);
  return lm;
}
function tick(mode, time, landmarks, timestamp = time, cached = false) {
  now = time; audioContext.currentTime = time / 1000;
  globalThis.__detected = landmarks ? { landmarks, timestamp, cached } : null;
  mode(time);
}

console.log('Rythmé réel — dernier cycle, cache et fondu de silence');
rythme.rythme.duration = 30000;
rythme.startRythmeRun();
engine.counter.setCalibration(.08);
for (let t = 1000; t < 4000; t += 1000 / 24) {
  const lm = pose();
  const shift = .06 * Math.sin(2 * Math.PI * 3 * (t - 1000) / 1000);
  lm[23].x += shift; lm[24].x += shift;
  tick(rythme.tickRythme, t, lm);
}
check('vrai Counter dans le mode : cycles observés pendant le mouvement', () => assert.ok(engine.counter.count >= 7));
const lastCycle = engine.counter.last;
const master = gains[0]; master.calls.length = 0;
// Le rendu continue à recevoir la dernière pose. Aucun nouveau cycle n'est observé.
for (let t = 4000; t < lastCycle + 2100; t += 1000 / 24) tick(rythme.tickRythme, t, pose(), 3958, true);
const fade = master.calls.find((call) => call.value === 0);
check('fondu déclenché 2 s après le dernier cycle réel (pas 4 s)', () => {
  assert.ok(fade, 'le mode doit déclencher le fade');
  assert.ok(fade.observedAt - lastCycle >= 2000 && fade.observedAt - lastCycle < 2050, JSON.stringify({ fade, lastCycle }));
  assert.ok(Math.abs(fade.at - fade.observedAt / 1000 - 1.5) < 1e-9);
});

console.log('Fun réel — disparition, faible visibilité et première pose revenue');
globalThis.__selectedMode = 'fun';
for (const reason of ['missing', 'low-visibility', 'long-gap']) {
  now = 10000; fun.startFunRun();
  tick(fun.tickFun, 10000, pose());
  tick(fun.tickFun, 10100, pose(.04));
  const before = fun.fun.points;
  if (reason === 'missing') tick(fun.tickFun, 10150, null);
  if (reason === 'low-visibility') tick(fun.tickFun, 10150, pose(.08, false));
  const returnedAt = reason === 'long-gap' ? 12200 : 10200;
  tick(fun.tickFun, returnedAt, pose(.15));
  check(`${reason} : première pose revenue → aucun point ajouté`, () => assert.equal(fun.fun.points, before));
  tick(fun.tickFun, returnedAt + 100, pose(.15));
  check(`${reason} : pose revenue immobile → aucun effet différé du lissage`, () => assert.equal(fun.fun.points, before));
  tick(fun.tickFun, returnedAt + 200, pose(.25));
  check(`${reason} : nouveau mouvement observé → scoring repris`, () => assert.ok(fun.fun.points > before));
}
check('timestamp du Worker : détecteur Fun utilise la frame source', () => {
  tick(fun.tickFun, 13000, pose(.25), 12920);
  assert.equal(fun.fun.prevT, 12920);
});
check('types Fun stabilisés : une pose fraîche sans déplacement ne rapporte rien', () => {
  now = 14000; fun.startFunRun();
  tick(fun.tickFun, 14000, pose());
  tick(fun.tickFun, 14100, pose(.12));
  assert.ok(fun.fun.points > 0 && fun.fun.activeTypes.size > 0);
  const before = fun.fun.points;
  // Reprendre les coordonnées filtrées donne exactement la même pose à la
  // prochaine mesure : les types précédents restent actifs, la vitesse est 0.
  const stationary = structuredClone(fun.fun.prevLm);
  tick(fun.tickFun, 14300, stationary);
  assert.ok(fun.fun.activeTypes.size > 0, 'la mémoire des types est encore active');
  assert.equal(fun.fun.points, before);
});
check('types Fun stabilisés : pose en cache et disparition ne prolongent pas les points', () => {
  const before = fun.fun.points;
  tick(fun.tickFun, 14400, pose(.3), 14100, true);
  assert.equal(fun.fun.points, before);
  tick(fun.tickFun, 14450, null);
  assert.equal(fun.fun.activeTypes.size, 0);
  tick(fun.tickFun, 14500, pose(.3));
  assert.equal(fun.fun.points, before);
});
const resumed = (delta) => (listeners['ori-visibility-resumed'] || []).forEach((listener) => listener({ detail: { delta, reason: 'confirmation' } }));
check('reprise commune : horloge du vrai mode Rythmé et du compteur décalées ensemble', () => {
  globalThis.__selectedMode = 'rythme';
  now = 16000; rythme.startRythmeRun();
  engine.counter.armed = true;
  now = 21000; resumed(5000);
  assert.equal(rythme.rythme.startAt, 21000);
  assert.equal(engine.counter.t0, 21000);
  assert.equal(engine.counter.armed, false);
});
check('reprise commune : fenêtres du score Fun préservées, base de mouvement renouvelée', () => {
  globalThis.__selectedMode = 'fun';
  now = 22000; fun.startFunRun();
  fun.fun.typeEvents = [{ t: 7000, type: 'bras' }];
  fun.fun.riffWindow = [{ t: 7000, type: 'bras' }];
  tick(fun.tickFun, 22100, pose());
  now = 27100; resumed(5000);
  assert.equal(fun.fun.startAt, 27000);
  assert.equal(fun.fun.typeEvents[0].t, 12000);
  assert.equal(fun.fun.riffWindow[0].t, 12000);
  assert.equal(fun.fun.prevLm, null);
});
console.log(`\nRÉSULTAT : ${checks} OK, 0 FAIL`);
