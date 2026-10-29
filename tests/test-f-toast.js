/* ============================================================
   ORI-CHALLENGE — Test lot F : toast (AUD-21)
   Exécution : node tests/test-f-toast.js
   Prouve : durée proportionnelle à la longueur (min 2,2 s, max 6 s) et
   file d'attente (un message n'en écrase plus un autre).
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* ---------- Minuteurs simulés ---------- */
let timers = [];
let seq = 0;
globalThis.setTimeout = (fn, ms) => { const id = ++seq; timers.push({ id, fn, ms }); return id; };
globalThis.clearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };
/** Exécute le plus ancien minuteur en attente ; renvoie son délai. */
function tick() {
  const t = timers.shift();
  if (!t) return null;
  t.fn();
  return t.ms;
}

/* ---------- Stub DOM ---------- */
const cls = new Set();
const toast = {
  textContent: '',
  classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) }
};
globalThis.document = { getElementById: (id) => (id === 'toast' ? toast : null) };

const { showToast } = await import('../modules/toast.js');

console.log('Test lot F — toast');

/* --- Durée minimale pour un message court --- */
{
  showToast('OK');
  assert('message court affiché', toast.textContent === 'OK' && cls.has('show'));
  const ms = timers[0]?.ms;
  assert('message court → 2,2 s minimum', ms === 2200, `ms=${ms}`);
  tick(); // masquage
  assert('masqué à l’échéance', !cls.has('show'));
  tick(); // fin de transition, file vide
}

/* --- Durée proportionnelle, plafonnée --- */
{
  const medium = 'Stockage plein : la session n’a pas pu être enregistrée. Libère de l’espace.';
  showToast(medium);
  const ms = timers[0]?.ms;
  assert('message moyen → durée > 2,2 s', ms > 2200 && ms <= 6000, `ms=${ms}`);
  tick(); tick();
  showToast('x'.repeat(400));
  const msLong = timers[0]?.ms;
  assert('message très long → plafonné à 6 s', msLong === 6000, `ms=${msLong}`);
  tick(); tick();
}

/* --- File d'attente --- */
{
  showToast('Premier');
  showToast('Second');
  assert('2e message en file : le 1er reste affiché', toast.textContent === 'Premier', toast.textContent);
  showToast('Premier');
  tick(); // masque « Premier »
  tick(); // transition → « Second »
  assert('le 2e message s’affiche ensuite', toast.textContent === 'Second' && cls.has('show'), toast.textContent);
  tick(); tick();
  assert('doublon du message affiché ignoré (pas de répétition)', toast.textContent === 'Second' && timers.length === 0,
    `${toast.textContent} timers=${timers.length}`);
}

/* --- Durée explicite plus longue respectée --- */
{
  showToast('Défi !', 2500);
  assert('durée explicite 2,5 s respectée', timers[0]?.ms === 2500, `ms=${timers[0]?.ms}`);
  tick(); tick();
}

/* --- File bornée --- */
{
  showToast('A');
  for (let i = 0; i < 10; i++) showToast(`M${i}`);
  let shown = 0;
  while (timers.length) {
    tick();
    if (cls.has('show')) shown++;
  }
  assert('file bornée (pas d’accumulation illimitée)', shown <= 4, `shown=${shown}`);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
