/* ============================================================
   ORI-CHALLENGE — Test LOT D / MOD-13 : router
   Exécution : node tests/test-d-router-hold.js
   - Back pendant une session : la session est gelée pendant la
     confirmation (ori-session-hold true), reprise si annulé (false),
     « Abandonner » honoré même si l'écran est passé countdown → run.
   - Retour UI vers l'accueil : l'historique navigateur est rembobiné
     (plus d'entrées périmées « consommées » par le back matériel), et
     le back matériel sur l'accueil reste dans l'app.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* ---------- Historique navigateur simulé ---------- */
const popListeners = [];
const fakeHistory = {
  entries: [{ state: null }],
  index: 0,
  get state() { return this.entries[this.index].state; },
  get length() { return this.entries.length; },
  pushState(state) { this.entries.splice(this.index + 1); this.entries.push({ state }); this.index++; },
  replaceState(state) { this.entries[this.index] = { state }; },
  go(n) {
    const target = Math.max(0, Math.min(this.entries.length - 1, this.index + n));
    if (target === this.index) return;
    this.index = target;
    queueMicrotask(() => popListeners.forEach((fn) => fn({ state: this.state })));
  },
  back() { this.go(-1); },
  forward() { this.go(1); }
};
globalThis.history = fakeHistory;

/* ---------- DOM minimal ---------- */
const docListeners = new Map();
const screens = {};
function makeEl(id) {
  return {
    id, style: { setProperty() {}, cssText: '' }, offsetWidth: 0,
    attrs: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute(n, v) { this.attrs[n] = v; }, hasAttribute(n) { return n in this.attrs; },
    focus() {}, appendChild() {}
  };
}
for (const id of ['home', 'config', 'calibration', 'countdown', 'run', 'result', 'settings']) screens[id] = makeEl(`screen-${id}`);
globalThis.document = {
  body: makeEl('body'),
  documentElement: makeEl('html'),
  activeElement: null,
  getElementById: (id) => screens[id.replace('screen-', '')] || null,
  createElement: () => makeEl('div'),
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener(type, fn) { (docListeners.get(type) || docListeners.set(type, []).get(type)).push(fn); },
  dispatchEvent(ev) { (docListeners.get(ev.type) || []).forEach((fn) => fn(ev)); return true; }
};
globalThis.CustomEvent = class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
let confirmAnswer = false;
let confirmHook = null;
globalThis.window = {
  matchMedia: () => ({ matches: true }), // mode installé : garde à la racine
  addEventListener(type, fn) { if (type === 'popstate') popListeners.push(fn); },
  removeEventListener() {},
  confirm: () => { if (confirmHook) confirmHook(); return confirmAnswer; }
};
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);

const { router } = await import('../modules/router.js');
const tick = () => new Promise((r) => setTimeout(r, 5));

const holds = [];
document.addEventListener('ori-session-hold', (e) => holds.push(e.detail.held));

console.log('Test LOT D — MOD-13 router');

/* ---------- Historique : accueil posé au-dessus de l'entrée absorbante ---------- */
router.show('home', { transition: 'forward' });
const absorbIndex = fakeHistory.entries.findIndex((e) => e.state?.absorb);
assert('accueil au démarrage posé au-dessus de l’entrée absorbante', fakeHistory.index === absorbIndex + 1,
  `index=${fakeHistory.index} absorb=${absorbIndex}`);

router.show('config', { transition: 'forward' });
router.show('calibration', { transition: 'forward' });
router.show('countdown', { transition: 'forward', replace: true });
router.show('run', { transition: 'forward', replace: true });
router.show('result', { transition: 'forward', replace: true });
assert('trois écrans au-dessus de l’absorbante après config → calibration → résultat',
  fakeHistory.index === absorbIndex + 3, `index=${fakeHistory.index}`);

// Retour UI direct vers l'accueil (bouton « Accueil » du résultat)
router.show('home', { transition: 'back' });
await tick();
assert('retour UI vers l’accueil : historique rembobiné (plus d’entrées périmées)',
  fakeHistory.index === absorbIndex + 1, `index=${fakeHistory.index}`);
assert('entrée courante = accueil', fakeHistory.state?.screen === 'home', JSON.stringify(fakeHistory.state));
assert('écran courant toujours l’accueil après le rembobinage', router.current === 'home');

// Back matériel sur l'accueil : on reste dans l'app (absorbante re-poussée)
fakeHistory.back();
await tick();
assert('back matériel sur l’accueil → reste sur l’accueil', router.current === 'home');
assert('back matériel sur l’accueil → toujours au-dessus de l’absorbante', fakeHistory.index >= absorbIndex + 1,
  `index=${fakeHistory.index}`);
fakeHistory.back();
await tick();
assert('second back matériel → toujours dans l’app', router.current === 'home' && fakeHistory.index >= absorbIndex + 1);

/* ---------- Gel pendant la confirmation ---------- */
const cleaned = [];
router.onBack('run', () => cleaned.push('run'));
router.onBack('countdown', () => cleaned.push('countdown'));

router.show('config', { transition: 'forward' });
router.show('run', { transition: 'forward', replace: true });
holds.length = 0;
confirmAnswer = false;
router.back();
await tick();
assert('confirmation annulée → gel puis reprise', holds.join(',') === 'true,false', holds.join(','));
assert('annulé → reste sur le run, aucun nettoyage', router.current === 'run' && cleaned.length === 0);

holds.length = 0;
confirmAnswer = true;
router.back();
await tick();
assert('abandon confirmé → gel posé, pas de reprise', holds.join(',') === 'true', holds.join(','));
assert('abandon confirmé → nettoyage du run puis accueil', cleaned.join(',') === 'run' && router.current === 'home',
  `${cleaned.join(',')} / ${router.current}`);

// « Abandonner » tardif : l'écran passe countdown → run pendant la confirmation
cleaned.length = 0;
router.show('config', { transition: 'forward' });
router.show('countdown', { transition: 'forward', replace: true });
confirmAnswer = true;
confirmHook = () => router.show('run', { transition: 'forward', replace: true });
router.back();
await tick();
confirmHook = null;
assert('abandon tardif honoré (countdown → run pendant la confirmation)', cleaned.join(',') === 'run' && router.current === 'home',
  `${cleaned.join(',')} / ${router.current}`);

// Dans un onglet classique, le bouton Retour doit quitter l'application.
router.show('home', { transition: 'back' });
await tick();
fakeHistory.entries.unshift({ state: { external: true } });
fakeHistory.index++;
router._standalone = false;
fakeHistory.back();
await tick();
await tick();
assert('onglet classique : Retour à la racine rejoint la page précédente', fakeHistory.state?.external === true);

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
