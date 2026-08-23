/* ============================================================
   ORI-CHALLENGE — Test Mode Magique (P0 audit : magic.trigger)
   Exécution : node tests/test-magic.js
   Prouve :
   - aucune boucle RAF au chargement du module (pas de RAF permanent) ;
   - `magic.trigger()` existe (elle était appelée par challenge/fun/rythme
     sans être définie → TypeError au premier déclenchement) ;
   - bornes du nombre d'emojis (1-5, 2-8 Fun boosté) et cap 200 particules ;
   - setEnabled(false) arrête la boucle et vide les particules.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* ---------- Stubs DOM/RAF (video.js crée des éléments au chargement) ---------- */

let rafCounter = 0;
globalThis.requestAnimationFrame = () => ++rafCounter;
globalThis.cancelAnimationFrame = () => {};

const ctxStub = new Proxy({}, {
  get: (t, k) => (k in t ? t[k] : () => {}),
  set: (t, k, v) => { t[k] = v; return true; }
});

globalThis.document = {
  hidden: false,
  createElement: (tag) => {
    if (tag === 'video') {
      return { playsInline: false, muted: false, autoplay: false, style: {}, videoWidth: 0, videoHeight: 0, readyState: 0 };
    }
    if (tag === 'canvas') {
      return { width: 0, height: 0, style: {}, getContext: () => ctxStub };
    }
    return { style: {}, className: '', textContent: '' };
  },
  querySelectorAll: () => [],
  querySelector: () => null
};
globalThis.window = { devicePixelRatio: 1 };

const { magic, PACKS } = await import('../modules/magic.js');

console.log('Test Mode Magique — trigger, boucle contrôlée, limites');

/* --- 1. Pas de RAF permanent au chargement --- */
{
  assert('aucune boucle RAF au chargement', magic.raf === null, `raf=${magic.raf}`);
  assert('magic désactivé au chargement', magic.enabled === false);
  assert('9 packs définis', Object.keys(PACKS).length === 9, `${Object.keys(PACKS).length}`);
}

/* --- 2. P0 : magic.trigger existe et ne throw pas (crash Fun/Rythmé) --- */
{
  assert('magic.trigger est une fonction (P0)', typeof magic.trigger === 'function');
  const canvas = {
    width: 300, height: 500,
    parentElement: { getBoundingClientRect: () => ({ width: 300, height: 500 }) },
    getContext: () => ctxStub,
    // Le nouveau attach() enregistre la perte/restauration de contexte WebGL
    addEventListener: () => {}
  };
  magic.attach(canvas);
  magic.setEnabled(true);
  assert('boucle démarrée par setEnabled(true)', magic.raf !== null, `raf=${magic.raf}`);
  // trigger avec un landmark normalisé → particules créées, sans throw
  magic.trigger({ x: 0.5, y: 0.5 }, 3);
  const n = magic.particles.length;
  assert('trigger(landmark, 3) crée des particules', n >= 1 && n <= 5, `n=${n}`);
  // trigger avec landmark manquant → aucun throw (garde !lmPoint)
  magic.trigger(undefined, 3);
  magic.trigger(null, 3);
  assert('trigger(null/undefined) ne throw pas', true);
}

/* --- 3. Bornes countForIntensity (1-5 ; 2-8 en Fun boosté) --- */
{
  assert('intensité 0 → 1', magic.countForIntensity(0) === 1, `n=${magic.countForIntensity(0)}`);
  assert('intensité 10 → plafonné 5', magic.countForIntensity(10) === 5, `n=${magic.countForIntensity(10)}`);
  magic.setFunBoost(true);
  const boosted = magic.countForIntensity(3);
  assert('Fun boosté plafonné à 8', boosted <= 8, `n=${boosted}`);
  magic.setFunBoost(false);
  assert('countForIntensity(3) sans boost ≤ 5', magic.countForIntensity(3) <= 5);
}

/* --- 4. Cap strict de 200 particules --- */
{
  for (let i = 0; i < 120; i++) magic.trigger({ x: 0.5, y: 0.5 }, 5);
  assert('cap 200 particules respecté', magic.particles.length <= 200, `len=${magic.particles.length}`);
}

/* --- 5. setEnabled(false) : boucle arrêtée + particules vidées --- */
{
  magic.setEnabled(false);
  assert('boucle arrêtée après disable', magic.raf === null, `raf=${magic.raf}`);
  assert('particules vidées après disable', magic.particles.length === 0, `len=${magic.particles.length}`);
  magic.trigger({ x: 0.5, y: 0.5 }, 3);
  assert('aucun spawn quand désactivé', magic.particles.length === 0);
}

/* --- 6. setEnabled(true) relance proprement --- */
{
  magic.setEnabled(true);
  assert('boucle relancée', magic.raf !== null);
  magic.setEnabled(false);
  assert('re-arrêtée proprement', magic.raf === null);
}

/* --- 7. E2E Fun/Rythmé : explosionAtNormalized appelait this.explosion() qui
         n'existait pas → TypeError (crash de finishRythme, résultat jamais
         affiché, dizaine Fun cassée). --- */
{
  assert('explosion est une fonction (TypeError corrigé)', typeof magic.explosion === 'function');
  magic.setEnabled(true);
  const before = magic.particles.length;
  let threw = null;
  try { magic.explosionAtNormalized({ x: 0.5, y: 0.5 }, 10); }
  catch (e) { threw = String(e); }
  assert('explosionAtNormalized ne throw pas', threw === null, threw);
  assert('explosionAtNormalized spawn des particules', magic.particles.length > before,
    `${before}->${magic.particles.length}`);
  assert('explosion garde le cap 200', magic.particles.length <= 200);
  magic.explosion(10, 10, 500); // explosion directe au-delà du cap
  assert('explosion directe plafonnée à 200', magic.particles.length <= 200,
    `len=${magic.particles.length}`);
  magic.setEnabled(false);
  assert('particules vidées après disable', magic.particles.length === 0);
}

/* --- 8. Explosion proportionnelle à l'effort (densité 50..100 % du count) --- */
{
  magic.setEnabled(true);
  magic.explosionAtNormalized({ x: 0.5, y: 0.5 }, 20, 0);   // effort nul → 50 %
  const light = magic.particles.length;
  magic.explosionAtNormalized({ x: 0.5, y: 0.5 }, 20, 1);   // effort max → 100 %
  const strong = magic.particles.length - light;
  assert('explosion effort max > effort nul', strong > light, `${light} vs ${strong}`);
  assert('explosion effort nul = 50 % du count', light === 10, `light=${light}`);
  assert('explosion effort max = 100 % du count', strong === 20, `strong=${strong}`);

  // Fun boosté : intensité 1 → _sigCount(1, count, count*2) = count*2 = 20 exact
  magic.setFunBoost(true);
  magic.explosionAtNormalized({ x: 0.5, y: 0.5 }, 10, 1);
  const boosted = magic.particles.length - light - strong;
  assert('explosion Fun boostée ×2 exact', boosted === 20, `boosted=${boosted}`);
  magic.setFunBoost(false);
  magic.setEnabled(false);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
