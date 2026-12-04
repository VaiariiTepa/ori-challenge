/* ============================================================
   ORI-CHALLENGE — Course ouverture / fermeture caméra (P0-3)
   Exécution : node tests/test-camera-cancel.js

   Scénario réel : l'utilisateur recule (« Back ») pendant que
   getUserMedia() attend la permission — ce qui peut durer plusieurs
   secondes. Sans token d'annulation, la promesse tardive réaffecte
   `stream` et `video.srcObject` : la caméra se rallume alors que
   l'écran a changé. Bug de cycle de vie, de batterie et de
   confidentialité (le voyant caméra reste allumé).
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* ---------- Stubs DOM ---------- */

const listeners = [];
function makeEl() {
  return {
    dataset: {},
    style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(type, fn) { listeners.push({ el: this, type, fn }); },
    removeEventListener(type, fn) {
      const i = listeners.findIndex((l) => l.el === this && l.type === type && l.fn === fn);
      if (i >= 0) listeners.splice(i, 1);
    },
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
  dispatchEvent() {}
};
globalThis.window = { addEventListener: () => {} };

// localStorage minimal (storage.js en a besoin au chargement).
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k)
};

/* ---------- Fausse caméra, volontairement lente ---------- */

let trackStopped = 0;
let getUserMediaCalls = 0;

function makeTrack() {
  return {
    kind: 'video',
    getSettings: () => ({ width: 720, height: 1280, facingMode: 'user' }),
    getCapabilities: () => ({}),
    applyConstraints: async () => {},
    addEventListener() {}, removeEventListener() {},
    stop() { trackStopped++; }
  };
}

function makeStream() {
  const track = makeTrack();
  return { getVideoTracks: () => [track], getTracks: () => [track] };
}

// Certaines versions de Node exposent navigator en lecture seule. Le créer
// seulement quand il est absent, puis ajouter la fausse caméra.
if (!globalThis.navigator) {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
}
Object.defineProperty(globalThis.navigator, 'mediaDevices', {
  configurable: true,
  value: {
    // 60 ms : largement de quoi fermer la caméra avant la résolution.
    getUserMedia: () => new Promise((resolve) => {
      getUserMediaCalls++;
      setTimeout(() => resolve(makeStream()), 60);
    })
  }
});

/* ---------- Test ---------- */

const { openCamera, closeCamera, video } = await import('../modules/video.js');

// Ouverture lancée, puis fermeture immédiate AVANT que getUserMedia résolve.
const pending = openCamera();
closeCamera();
const result = await pending;

assert('getUserMedia a bien été appelé', getUserMediaCalls === 1);
assert('l’ouverture annulée est signalée (cancelled)', result?.cancelled === true, JSON.stringify(result));
assert('aucun flux n’est attaché à la vidéo', video.srcObject === null, String(video.srcObject));
assert('la piste du flux annulé est arrêtée', trackStopped >= 1, `stop x${trackStopped}`);
assert('le résultat reste exploitable par les appelants (fit défini)',
  typeof result?.fit === 'string', JSON.stringify(result));

/* ---------- Non-régression : une ouverture normale doit réussir ---------- */

trackStopped = 0;
getUserMediaCalls = 0;
const ok = await openCamera();
assert('ouverture sans fermeture → non annulée', ok?.cancelled !== true, JSON.stringify(ok));
assert('ouverture normale → flux attaché', video.srcObject !== null);
const width = ok?.videoWidth ?? 0;
const height = ok?.videoHeight ?? 0;
assert('dimensions remontées', width === 720 && height === 1280, `${width}x${height}`);

closeCamera();
assert('fermeture normale → plus de flux', video.srcObject === null);

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
