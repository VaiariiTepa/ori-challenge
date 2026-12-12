/* ============================================================
   ORI-CHALLENGE — L9 : suppression dans un onglet, modification dans un autre
   Exécution : node tests/test-multitab-delete-update.js

   Défaut reproduit par tests/test-multi-tab-storage.py (3 tours sur 10,
   Chromium, deux onglets) : l'onglet A modifie une session (partage) avec
   une copie qui ne contient pas encore la suppression faite dans l'onglet B.
   La modification reçoit une révision plus récente que la pierre tombale :
   la session supprimée ressuscitait au rechargement.

   Modèle déterministe : deux instances du module (deux onglets) partagent un
   localStorage ; la vue de l'onglet A est figée avant la suppression, comme
   une propagation inter-onglets retardée. Puis la dernière écriture de chaque
   clé l'emporte (sémantique localStorage), et un troisième onglet relit.

   Politique attendue :
   - une modification ne fait pas revivre une session supprimée ou purgée ;
   - une session réimportée ou réenregistrée après suppression reste visible
     (geste explicite postérieur) ;
   - le champ interne de naissance ne sort pas dans l'export.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

function makeStore(entries = []) {
  const mem = new Map(entries);
  const written = new Set();
  return {
    mem, written,
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { written.add(k); mem.set(k, String(v)); },
    removeItem: (k) => { written.add(k); mem.delete(k); },
    clear: () => { mem.clear(); },
    get length() { return mem.size; },
    key: (i) => [...mem.keys()][i] ?? null
  };
}

const shared = makeStore();
globalThis.localStorage = shared;
// Pas d'IndexedDB : seule la copie localStorage est en jeu ici (la copie
// durable suit les mêmes règles de fusion, couvertes par le test navigateur).
delete globalThis.indexedDB;

const tabA = await import('../modules/storage.js?tab=a');
const tabB = await import('../modules/storage.js?tab=b');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const session = (id, i) => ({
  id, mode: 'challenge', score: 10 + i, count: 10 + i, duration: 15000,
  elapsedDuration: 15000, completed: true, date: new Date(Date.UTC(2026, 10, 1, 8, i)).toISOString()
});

console.log('L9 — suppression (onglet B) contre modification (onglet A, vue en retard)');

async function race(destroy) {
  shared.clear();
  globalThis.localStorage = shared;
  await tabA.saveSession(session('x', 1));
  await tabA.saveSession(session('y', 2));
  // Vue de l'onglet A figée avant l'action de B.
  const staleA = makeStore(shared.mem);
  await wait(3);
  await destroy();
  await wait(3);
  globalThis.localStorage = staleA;
  const update = await tabA.updateSession('x', { shared: true });
  // Propagation : chaque clé écrite par A remplace celle de B (dernier écrivain).
  for (const key of staleA.written) {
    const value = staleA.getItem(key);
    if (value === null) shared.removeItem(key); else shared.setItem(key, value);
  }
  globalThis.localStorage = shared;
  const tabC = await import(`../modules/storage.js?tab=c${Math.random()}`);
  return { update, ids: tabC.getHistory().map((s) => String(s.id)).sort() };
}

{
  const { update, ids } = await race(async () => { globalThis.localStorage = shared; await tabB.deleteSession('x'); });
  assert('la modification a bien été écrite par l’onglet en retard', update.ok === true, JSON.stringify(update));
  assert('la session supprimée ne ressuscite pas', !ids.includes('x'), JSON.stringify(ids));
  assert('l’autre session reste', ids.includes('y'), JSON.stringify(ids));
}

{
  const { update, ids } = await race(async () => { globalThis.localStorage = shared; await tabB.clearHistory(); });
  assert('modification après « vider l’historique » écrite par l’onglet en retard', update.ok === true, JSON.stringify(update));
  assert('une modification ne fait pas revivre un historique vidé', !ids.includes('x') && !ids.includes('y'), JSON.stringify(ids));
}

{
  // Geste explicite postérieur : réenregistrer la même session la rend visible.
  shared.clear();
  globalThis.localStorage = shared;
  await tabA.saveSession(session('z', 3));
  await tabB.deleteSession('z');
  await wait(3);
  await tabA.saveSession(session('z', 3));
  const ids = tabA.getHistory().map((s) => String(s.id));
  assert('une session réenregistrée après suppression est visible', ids.includes('z'), JSON.stringify(ids));
  await tabA.updateSession('z', { shared: true });
  const payload = await tabA.exportStatsPayload();
  const keys = Object.keys(payload.history.find((s) => s.id === 'z') || {});
  assert('aucun champ interne de révision dans l’export', !keys.some((k) => k.startsWith('_')), JSON.stringify(keys));
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
process.exit(failed ? 1 : 0);
