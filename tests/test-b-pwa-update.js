/* ============================================================
   ORI-CHALLENGE — Test LOT B : flux de mise à jour PWA (SEC-07 / DAT-01 / I4)
   Exécution : node tests/test-b-pwa-update.js
   Vérifie, avec des stubs navigator.serviceWorker / DOM / location :
   - setPwaSessionActive(false) ne recharge JAMAIS la page de façon synchrone ;
   - une mise à jour demandée pendant la session poste SKIP_WAITING après
     la session (différé), ou recharge si le nouveau SW a déjà pris la main ;
   - la bannière n'empile pas d'écouteurs « click » (un seul SKIP_WAITING) ;
   - le premier contrôle (installation initiale) ne recharge pas la page.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const flush = async () => { await tick(); await tick(); };

/* Cible d'événements minimale, avec la déduplication du DOM réel
   (même type + même fonction = un seul écouteur) et l'option once. */
class FakeTarget {
  constructor() { this.listeners = []; }
  addEventListener(type, fn, opts) {
    if (this.listeners.some((l) => l.type === type && l.fn === fn)) return;
    this.listeners.push({ type, fn, once: Boolean(opts && opts.once) });
  }
  removeEventListener(type, fn) {
    this.listeners = this.listeners.filter((l) => !(l.type === type && l.fn === fn));
  }
  dispatch(type, event = {}) {
    for (const l of [...this.listeners]) {
      if (l.type !== type) continue;
      if (l.once) this.removeEventListener(type, l.fn);
      l.fn(event);
    }
  }
  count(type) { return this.listeners.filter((l) => l.type === type).length; }
}

let importCounter = 0;

/* Construit un environnement neuf et importe une instance neuve de pwa.js
   (paramètre de requête → état de module réinitialisé). */
async function setup({ controller = true, waiting = true } = {}) {
  const env = { reloads: 0, posts: [] };
  const makeWorker = () => ({ postMessage: (msg) => env.posts.push(msg) });

  env.reg = new FakeTarget();
  env.reg.waiting = waiting ? makeWorker() : null;
  env.reg.installing = null;
  env.makeWorker = makeWorker;

  env.sw = new FakeTarget();
  env.sw.controller = controller ? {} : null;
  env.sw.register = () => Promise.resolve(env.reg);

  env.win = new FakeTarget();
  env.span = { textContent: 'Nouvelle version disponible.' };
  env.banner = {
    hidden: true,
    classList: {
      remove: (c) => { if (c === 'hidden') env.banner.hidden = false; },
      add: (c) => { if (c === 'hidden') env.banner.hidden = true; }
    },
    querySelector: (sel) => (sel === 'span' ? env.span : null)
  };
  env.button = new FakeTarget();
  env.button.click = () => env.button.dispatch('click', {});

  globalThis.window = globalThis;
  globalThis.addEventListener = (...a) => env.win.addEventListener(...a);
  globalThis.removeEventListener = (...a) => env.win.removeEventListener(...a);
  globalThis.location = { protocol: 'http:', reload: () => { env.reloads++; } };
  globalThis.document = {
    querySelector: (sel) => {
      if (sel === '#pwa-update') return env.banner;
      if (sel === '#pwa-update-action') return env.button;
      return null;
    }
  };
  Object.defineProperty(globalThis, 'navigator', { value: { serviceWorker: env.sw }, configurable: true });

  importCounter++;
  env.mod = await import(`../modules/pwa.js?case=${importCounter}`);
  env.mod.registerSW();
  env.win.dispatch('load', {});
  await flush(); // register().then(...)
  return env;
}

console.log('Test LOT B — flux de mise à jour PWA');

/* --- 1. Mise à jour en attente hors session : clic → SKIP_WAITING, puis reload sur controllerchange --- */
{
  const env = await setup({ controller: true, waiting: true });
  assert('bannière affichée quand un SW attend', env.banner.hidden === false);
  env.button.click();
  assert('clic hors session → SKIP_WAITING posté', env.posts.length === 1 && env.posts[0] === 'SKIP_WAITING', `posts=${JSON.stringify(env.posts)}`);
  assert('clic hors session → pas de reload immédiat', env.reloads === 0);
  env.sw.dispatch('controllerchange');
  assert('controllerchange hors session → reload', env.reloads === 1, `reloads=${env.reloads}`);
}

/* --- 2. Pas d'empilement d'écouteurs sur la bannière --- */
{
  const env = await setup({ controller: true, waiting: true });
  // Deux nouveaux signaux de mise à jour (updatefound → installed) alors que
  // la bannière est déjà visible : showUpdateAvailable est rappelée.
  for (let i = 0; i < 2; i++) {
    const worker = new FakeTarget();
    worker.state = 'installing';
    env.reg.installing = worker;
    env.reg.dispatch('updatefound');
    worker.state = 'installed';
    worker.dispatch('statechange');
  }
  const listeners = env.button.count('click');
  assert('un seul écouteur click sur le bouton de mise à jour', listeners === 1, `count=${listeners}`);
  env.button.click();
  assert('un clic → un seul SKIP_WAITING', env.posts.length === 1, `posts=${env.posts.length}`);
  env.button.click();
  assert('le bouton reste fonctionnel après un premier clic', env.posts.length === 2, `posts=${env.posts.length}`);
}

/* --- 2b. Première installation ≠ mise à jour : pas de bannière (WebKit) --- */
{
  const env = await setup({ controller: false, waiting: false });
  assert('première installation : pas de bannière au chargement', env.banner.hidden === true);
  const worker = new FakeTarget();
  worker.state = 'installing';
  env.reg.installing = worker;
  env.reg.dispatch('updatefound');
  // WebKit : « installed » peut arriver après la prise de contrôle.
  env.sw.controller = {};
  worker.state = 'installed';
  worker.dispatch('statechange');
  assert('première installation : toujours pas de bannière après installed', env.banner.hidden === true);
}

/* --- 3. Clic pendant la session → mémorisé ; fin de session → SKIP_WAITING différé, jamais de reload synchrone --- */
{
  const env = await setup({ controller: true, waiting: true });
  env.mod.setPwaSessionActive(true);
  env.button.click();
  assert('clic en session → rien posté', env.posts.length === 0);
  assert('clic en session → message « après la session »', /après la session/.test(env.span.textContent), env.span.textContent);
  env.mod.setPwaSessionActive(false);
  assert('setPwaSessionActive(false) → aucun reload synchrone', env.reloads === 0, `reloads=${env.reloads}`);
  assert('setPwaSessionActive(false) → SKIP_WAITING non posté de façon synchrone', env.posts.length === 0);
  await flush();
  assert('après la session (différé) → SKIP_WAITING posté une fois', env.posts.length === 1 && env.posts[0] === 'SKIP_WAITING', `posts=${JSON.stringify(env.posts)}`);
  assert('après la session → pas de reload tant que le SW n’a pas pris la main', env.reloads === 0);
  env.sw.dispatch('controllerchange');
  assert('controllerchange après session → reload', env.reloads === 1, `reloads=${env.reloads}`);
  env.mod.setPwaSessionActive(true);
  env.mod.setPwaSessionActive(false);
  await flush();
  assert('mise à jour appliquée une seule fois (pas de rejeu)', env.posts.length === 1 && env.reloads === 1);
}

/* --- 4. controllerchange pendant la session (autre onglet) → différé ; reload après la session --- */
{
  const env = await setup({ controller: true, waiting: true });
  env.mod.setPwaSessionActive(true);
  env.reg.waiting = null; // le nouveau SW est devenu actif
  env.sw.dispatch('controllerchange');
  assert('controllerchange en session → pas de reload', env.reloads === 0);
  env.mod.setPwaSessionActive(false);
  assert('fin de session → toujours pas de reload synchrone', env.reloads === 0);
  await flush();
  assert('fin de session (différé) → reload une fois (plus de SW en attente)', env.reloads === 1, `reloads=${env.reloads}`);
}

/* --- 5. Nouvelle session démarrée avant l'application différée → reportée à la fin de celle-ci --- */
{
  const env = await setup({ controller: true, waiting: true });
  env.mod.setPwaSessionActive(true);
  env.button.click();
  env.mod.setPwaSessionActive(false);
  env.mod.setPwaSessionActive(true); // enchaînement immédiat d'une nouvelle session
  await flush();
  assert('nouvelle session immédiate → mise à jour non appliquée', env.posts.length === 0 && env.reloads === 0);
  env.mod.setPwaSessionActive(false);
  await flush();
  assert('fin de la nouvelle session → SKIP_WAITING posté', env.posts.length === 1, `posts=${env.posts.length}`);
}

/* --- 6. Fin de session sans mise à jour en attente → rien --- */
{
  const env = await setup({ controller: true, waiting: false });
  env.mod.setPwaSessionActive(true);
  env.mod.setPwaSessionActive(false);
  await flush();
  assert('sans mise à jour en attente → ni reload ni message', env.reloads === 0 && env.posts.length === 0);
  assert('sans SW en attente → bannière masquée', env.banner.hidden === true);
}

/* --- 7. Installation initiale (aucun contrôleur) : le premier controllerchange ne recharge pas --- */
{
  const env = await setup({ controller: false, waiting: false });
  env.sw.dispatch('controllerchange');
  assert('premier contrôle (clients.claim) → pas de reload', env.reloads === 0);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
