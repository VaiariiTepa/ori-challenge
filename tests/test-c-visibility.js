/* ============================================================
   ORI-CHALLENGE — Lot C : pause de visibilité et dialogue caméra
   Exécution : node tests/test-c-visibility.js
   Le VRAI modules/visibility-pause.js tourne avec des stubs de
   video.js / audio.js / camera-controller.js / modal.js (hooks de
   chargement ESM) et un DOM minimal.
   CAM-03 : reprise non ré-entrante, bouton désactivé pendant la
   reprise, abandon pendant la reprise respecté, raison d'abandon
   toujours textuelle.
   CAM-08 : #camera-failure ignoré pour un mute en pause / hors
   session, fermé à la récupération, à la désactivation et au
   passage en arrière-plan ; « Réessayer » rouvre une caméra absente.
   ============================================================ */

import { register } from 'node:module';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const STUBS = {
  'video.js': `const s = globalThis.__vp;
    export const video = s.video;
    export function openCamera(hints) { return s.openCamera(hints); }
    export function pauseRec() { s.recPaused++; }
    export function resumeRec() { s.recResumed++; }`,
  'audio.js': 'export function pauseAudio() { globalThis.__vp.audioPaused++; } export function resumeAudio() { globalThis.__vp.audioResumed++; }',
  'camera-controller.js': 'export function resumeCameraAfterInterruption(opts) { return globalThis.__vp.resumeCamera(opts); }',
  'modal.js': `export function openModal(root) { globalThis.__vp.modal.push(['open', root.id]); }
    export function closeModal(root) { globalThis.__vp.modal.push(['close', root.id]); }`
};
const loader = `
const stubs = ${JSON.stringify(STUBS)};
export async function resolve(specifier, context, next) {
  if (context.parentURL && context.parentURL.endsWith('/visibility-pause.js')) {
    for (const [name, src] of Object.entries(stubs)) {
      if (specifier === './' + name) return { url: 'data:text/javascript,' + encodeURIComponent(src), shortCircuit: true };
    }
  }
  return next(specifier, context);
}`;
register('data:text/javascript,' + encodeURIComponent(loader));

/* ---------- DOM minimal ---------- */
function makeEl(id, hidden = true) {
  const listeners = {};
  const classes = new Set(hidden ? ['hidden'] : []);
  return {
    id, disabled: false, attrs: {},
    classList: {
      toggle: (c, force) => { (force ?? !classes.has(c)) ? classes.add(c) : classes.delete(c); },
      contains: (c) => classes.has(c),
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c)
    },
    setAttribute(k, v) { this.attrs[k] = v; },
    removeAttribute(k) { delete this.attrs[k]; },
    focus() {},
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    click() { return Promise.all((listeners.click || []).map((fn) => fn({ type: 'click', target: this }))); }
  };
}
const els = Object.fromEntries([
  'visibility-pause', 'visibility-resume', 'visibility-abandon',
  'camera-failure', 'camera-retry', 'camera-abandon'
].map((id) => [id, makeEl(id, id === 'visibility-pause' || id === 'camera-failure')]));
const docListeners = {};
const events = [];
globalThis.document = {
  visibilityState: 'visible',
  querySelector: (sel) => els[sel.replace(/^#/, '')] || null,
  addEventListener(type, fn) { (docListeners[type] ||= []).push(fn); },
  dispatchEvent(ev) {
    events.push({ type: ev.type, detail: ev.detail });
    (docListeners[ev.type] || []).forEach((fn) => fn(ev));
    return true;
  }
};
globalThis.CustomEvent = class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false }) };

const track = { enabled: true, stop() {}, getSettings: () => ({ deviceId: 'cam-1', facingMode: 'user' }) };
const liveStream = { getVideoTracks: () => [track], getTracks: () => [track] };
let openDelay = 50;
let openResult = () => ({ mirror: true });
globalThis.__vp = {
  video: { srcObject: liveStream, paused: false, play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; } },
  openCalls: [],
  async openCamera(hints) {
    this.openCalls.push(hints);
    await sleep(openDelay);
    const res = openResult();
    if (!res?.cancelled) this.video.srcObject = liveStream;
    return res;
  },
  resumeCalls: [],
  resumeOk: true,
  recPaused: 0, recResumed: 0, audioPaused: 0, audioResumed: 0,
  async resumeCamera(opts) { this.resumeCalls.push(opts); await sleep(10); return this.resumeOk; },
  modal: []
};
const vp = globalThis.__vp;

const { setVisibilityActive, isVisibilityPaused } = await import('../modules/visibility-pause.js');

const fire = (type, detail) => document.dispatchEvent(new CustomEvent(type, { detail }));
function hide() { document.visibilityState = 'hidden'; (docListeners.visibilitychange || []).forEach((fn) => fn()); }
function show() { document.visibilityState = 'visible'; (docListeners.visibilitychange || []).forEach((fn) => fn()); }
const count = (type) => events.filter((e) => e.type === type).length;
const failureVisible = () => !els['camera-failure'].classList.contains('hidden');

console.log('Lot C — visibility-pause : reprise, abandon, dialogue caméra');

/* --- CAM-03 : double tap sur « Reprendre » → une seule reprise --- */
{
  setVisibilityActive(true);
  hide();
  assert('pause effective', isVisibilityPaused() === true && vp.video.srcObject === null);
  show();
  events.length = 0;
  vp.openCalls.length = 0;
  const first = els['visibility-resume'].click();
  assert('CAM-03 : bouton Reprendre désactivé pendant la reprise', els['visibility-resume'].disabled === true);
  const second = els['visibility-resume'].click();
  await Promise.all([first, second]);
  await sleep(openDelay + 30);
  assert('CAM-03 : une seule ouverture caméra', vp.openCalls.length === 1, `open=${vp.openCalls.length}`);
  assert('CAM-03 : un seul ori-visibility-resumed', count('ori-visibility-resumed') === 1, `resumed=${count('ori-visibility-resumed')}`);
  assert('CAM-03 : bouton réactivé après la reprise', els['visibility-resume'].disabled === false);
  assert('reprise : session active', isVisibilityPaused() === false);
  const delta = events.find((e) => e.type === 'ori-visibility-resumed')?.detail?.delta;
  assert('reprise : delta inclut le temps de réouverture', delta >= openDelay, `delta=${delta}`);
}

/* --- CAM-03 : abandon pendant la reprise → aucune reprise tardive --- */
{
  hide(); show();
  events.length = 0;
  const resume = els['visibility-resume'].click();
  await sleep(5);
  await els['visibility-abandon'].click();
  await resume;
  await sleep(openDelay + 30);
  assert('CAM-03 : abandon pendant la reprise → abort émis', count('ori-visibility-abort') === 1);
  assert('CAM-03 : pas de ori-visibility-resumed après abandon', count('ori-visibility-resumed') === 0);
  assert('CAM-03 : raison d’abandon textuelle « user »', events.find((e) => e.type === 'ori-visibility-abort')?.detail?.reason === 'user',
    JSON.stringify(events.find((e) => e.type === 'ori-visibility-abort')?.detail));
}

/* --- I2 : ouverture annulée (caméra fermée ailleurs) → ni reprise ni abandon --- */
{
  setVisibilityActive(true);
  hide(); show();
  events.length = 0;
  openResult = () => ({ cancelled: true });
  vp.video.srcObject = null;
  await els['visibility-resume'].click();
  await sleep(openDelay + 30);
  assert('I2 : ouverture annulée → pas de resumed', count('ori-visibility-resumed') === 0);
  assert('I2 : ouverture annulée → pas d’abandon « resume-failed »', count('ori-visibility-abort') === 0);
  openResult = () => ({ mirror: true });
  setVisibilityActive(false);
  vp.video.srcObject = liveStream;
}

/* --- CAM-08 : dialogue caméra --- */
{
  setVisibilityActive(true);
  const recBefore = vp.recPaused;
  const audioBefore = vp.audioPaused;
  const cameraPauseStart = performance.now();
  fire('ori-camera-interrupted', { reason: 'muted' });
  assert('CAM-08 : mute en session → dialogue ouvert', failureVisible());
  assert('POSE-04 : mute → pause commune effective', isVisibilityPaused());
  assert('POSE-04 : enregistrement et audio suspendus', vp.recPaused === recBefore + 1 && vp.audioPaused === audioBefore + 1);
  await sleep(20);
  fire('ori-camera-recovered', { reason: 'unmuted' });
  await sleep(0); // la reprise attend la résolution de video.play()
  assert('CAM-08 : récupération → dialogue fermé', !failureVisible());
  assert('POSE-04 : récupération → horloges décalées et reprise unique', !isVisibilityPaused() && events.at(-1)?.type === 'ori-visibility-resumed'
    && events.at(-1).detail.reason === 'camera' && events.at(-1).detail.delta >= 19
    && events.at(-1).detail.delta <= performance.now() - cameraPauseStart + 1);

  hide();
  fire('ori-camera-interrupted', { reason: 'muted' });
  assert('CAM-08 : mute pendant la pause de visibilité → ignoré', !failureVisible());
  show();
  await els['visibility-resume'].click();
  await sleep(openDelay + 30);

  fire('ori-camera-interrupted', { reason: 'ended' });
  assert('CAM-08 : piste terminée → dialogue ouvert', failureVisible());
  const resumesBefore = count('ori-visibility-resumed');
  hide();
  assert('CAM-08 : passage en arrière-plan → dialogue fermé', !failureVisible());
  fire('ori-camera-recovered', { reason: 'unmuted' });
  assert('POSE-04 : unmute en arrière-plan ne reprend pas la session', isVisibilityPaused() && count('ori-visibility-resumed') === resumesBefore);
  show();
  await els['visibility-resume'].click();
  await sleep(openDelay + 30);
  assert('POSE-04 : caméra puis arrière-plan → un seul décalage de pause', count('ori-visibility-resumed') === resumesBefore + 1);

  fire('ori-camera-interrupted', { reason: 'ended' });
  setVisibilityActive(false);
  assert('CAM-08 : session désactivée → dialogue fermé', !failureVisible());
  fire('ori-camera-interrupted', { reason: 'muted' });
  assert('CAM-08 : mute hors session → ignoré', !failureVisible());
}

/* POSE-04 : unmute ne suffit pas si le navigateur refuse réellement play(). */
{
  setVisibilityActive(true);
  vp.video.srcObject = liveStream;
  vp.video.paused = true;
  const originalPlay = vp.video.play;
  vp.video.play = () => Promise.reject(new Error('lecture bloquée'));
  fire('ori-camera-interrupted', { reason: 'muted' });
  const before = count('ori-visibility-resumed');
  fire('ori-camera-recovered', { reason: 'unmuted' });
  await sleep(0);
  assert('POSE-04 : lecture refusée → pause et dialogue conservés', isVisibilityPaused() && failureVisible() && count('ori-visibility-resumed') === before);
  vp.video.play = originalPlay;
  fire('ori-camera-recovered', { reason: 'unmuted' });
  await sleep(0);
  assert('POSE-04 : lecture rétablie → une seule reprise', !isVisibilityPaused() && count('ori-visibility-resumed') === before + 1);
  setVisibilityActive(false);
}

/* --- CAM-07/08 : « Réessayer » rouvre une caméra absente, puis récupère --- */
{
  setVisibilityActive(true);
  fire('ori-camera-interrupted', { reason: 'flip-failed' });
  events.length = 0;
  vp.resumeCalls.length = 0;
  vp.resumeOk = true;
  await els['camera-retry'].click();
  assert('Réessayer : réouverture demandée si flux absent', vp.resumeCalls[0]?.reopenIfMissing === true, JSON.stringify(vp.resumeCalls));
  assert('Réessayer réussi → dialogue fermé + ori-camera-recovered', !failureVisible() && count('ori-camera-recovered') === 1);
  fire('ori-camera-interrupted', { reason: 'ended' });
  events.length = 0;
  vp.resumeOk = false;
  await els['camera-retry'].click();
  assert('Réessayer raté → abandon camera-retry-failed', events.find((e) => e.type === 'ori-visibility-abort')?.detail?.reason === 'camera-retry-failed');
  setVisibilityActive(false);
}

/* QA-05 : union caméra + confirmation, dans les deux ordres d'ouverture et
   de fermeture. Aucun mode ne doit gérer une deuxième horloge de pause. */
for (const first of ['confirmation', 'camera']) {
  for (const releaseFirst of ['confirmation', 'camera']) {
    setVisibilityActive(true);
    vp.video.srcObject = liveStream;
    vp.video.paused = false;
    const recPausedBefore = vp.recPaused;
    const recResumedBefore = vp.recResumed;
    const resumedBefore = count('ori-visibility-resumed');
    const start = performance.now();
    const begin = (reason) => reason === 'confirmation'
      ? fire('ori-session-hold', { held: true })
      : fire('ori-camera-interrupted', { reason: 'muted' });
    const end = (reason) => reason === 'confirmation'
      ? fire('ori-session-hold', { held: false })
      : fire('ori-camera-recovered', { reason: 'unmuted' });
    begin(first);
    await sleep(6);
    begin(first === 'confirmation' ? 'camera' : 'confirmation');
    await sleep(6);
    assert(`QA-05 ${first}/${releaseFirst} : une seule suspension média`, vp.recPaused === recPausedBefore + 1);
    end(releaseFirst);
    await sleep(0);
    assert(`QA-05 ${first}/${releaseFirst} : première levée → session toujours gelée`, isVisibilityPaused()
      && vp.recResumed === recResumedBefore && count('ori-visibility-resumed') === resumedBefore);
    await sleep(6);
    end(releaseFirst === 'confirmation' ? 'camera' : 'confirmation');
    await sleep(0);
    const delta = events.filter((event) => event.type === 'ori-visibility-resumed').at(-1)?.detail?.delta;
    assert(`QA-05 ${first}/${releaseFirst} : dernière levée → une reprise et durée non doublée`, !isVisibilityPaused()
      && vp.recResumed === recResumedBefore + 1 && count('ori-visibility-resumed') === resumedBefore + 1
      && delta >= 15 && delta <= performance.now() - start + 1, `delta=${delta}`);
    setVisibilityActive(false);
  }
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
