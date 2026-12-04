/* ============================================================
   ORI-CHALLENGE — Test stats : niveaux de maîtrise + succès
   Exécution : node tests/test-stats-mastery.js
   P3 « vocabulaire/stats cohérentes » :
   - Expert ne doit PAS être verrouillé pour un joueur Fun pur : Fun stocke
     regularity: 0 (pas de métrique) — la condition ≥ 70 % ne s'applique que
     si des sessions mesurent réellement la régularité (Challenge/Rythmé).
   - « Perfectionniste » redéfini : le champ `corrected` est mort (UI retirée,
     jamais écrit) → succès basé sur une métrique réelle (3 records battus).
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* ---------- Mocks globaux ---------- */

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
  clear: () => { mem.clear(); }
};

import { makeIDB } from './helpers/fake-idb.js';

makeIDB();

const { saveSession, clearHistory } = await import('../modules/storage.js');
const { masteryLevel, achievements } = await import('../modules/stats.js');

const DAY = (i) => new Date(Date.UTC(2026, 7, 1 + i, 12)).toISOString();

console.log('Test stats — maîtrise (Expert accessible Fun) + Perfectionniste');

/* --- 1. Expert accessible pour un joueur Fun pur (regularity: 0 partout) --- */
{
  await clearHistory();
  for (let i = 0; i < 30; i++) {
    await saveSession({ id: `fun${i}`, mode: 'fun', score: 100 + i, regularity: 0, date: DAY(i) });
  }
  const ml = masteryLevel();
  assert('Fun pur 30 sessions → Expert', ml.level.id === 'expert', `level=${ml.level.id}`);
  assert('avgReg honnête : 0 (pas de donnée)', ml.avgReg === 0, `avgReg=${ml.avgReg}`);
}

/* --- 2. Expert toujours bloqué si la régularité mesurée est faible --- */
{
  await clearHistory();
  for (let i = 0; i < 30; i++) {
    await saveSession({ id: `c${i}`, mode: 'challenge', score: 10, regularity: 0.3, date: DAY(i) });
  }
  const ml = masteryLevel();
  assert('Challenge 30 sessions régularité 30% → Confirmé (gate respectée)',
    ml.level.id === 'confirme', `level=${ml.level.id}`);
}

/* --- 3. Expert accordé si la régularité mesurée est bonne --- */
{
  await clearHistory();
  for (let i = 0; i < 30; i++) {
    await saveSession({ id: `x${i}`, mode: 'challenge', score: 20, regularity: 0.85, date: DAY(i) });
  }
  const ml = masteryLevel();
  assert('Challenge 30 sessions régularité 85% → Expert', ml.level.id === 'expert',
    `level=${ml.level.id}`);
}

/* --- 4. Les sessions Fun ne tirent pas la moyenne de régularité vers le bas --- */
{
  await clearHistory();
  for (let i = 0; i < 20; i++) {
    await saveSession({ id: `m${i}`, mode: 'challenge', score: 20, regularity: 0.8, date: DAY(i) });
  }
  for (let i = 0; i < 10; i++) {
    await saveSession({ id: `n${i}`, mode: 'fun', score: 50, regularity: 0, date: DAY(20 + i) });
  }
  const ml = masteryLevel();
  assert('Mix 20 Challenge (80%) + 10 Fun → Expert', ml.level.id === 'expert',
    `level=${ml.level.id}`);
  assert('avgReg = 80% (Fun exclue)', Math.abs(ml.avgReg - 0.8) < 1e-9, `avgReg=${ml.avgReg}`);
}

/* --- 5. Perfectionniste : 3 records battus (métrique réelle) --- */
{
  await clearHistory();
  const acc = achievements();
  assert('aucune session → pas débloqué', !acc.unlocked.some((a) => a.id === 'perfectionniste'));
  await saveSession({ id: 'p1', mode: 'challenge', score: 10, recordBreak: true, date: DAY(0) });
  await saveSession({ id: 'p2', mode: 'fun', score: 10, recordBreak: false, date: DAY(1) });
  let acc2 = achievements();
  assert('1 record battu → pas débloqué', !acc2.unlocked.some((a) => a.id === 'perfectionniste'));
  await saveSession({ id: 'p3', mode: 'challenge', score: 12, recordBreak: true, date: DAY(2) });
  await saveSession({ id: 'p4', mode: 'fun', score: 12, recordBreak: true, date: DAY(3) });
  acc2 = achievements();
  assert('3 records battus → débloqué', acc2.unlocked.some((a) => a.id === 'perfectionniste'));
  assert('le champ corrected mort ne conditionne plus rien (3 sessions suffisent)',
    acc2.unlocked.some((a) => a.id === 'perfectionniste'));
}

/* --- 6. Le total de succès reste 16 (15 déblocables + 1 spécial) --- */
{
  await clearHistory();
  const acc = achievements();
  assert('15 succès déblocables', acc.total === 15, `total=${acc.total}`);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
