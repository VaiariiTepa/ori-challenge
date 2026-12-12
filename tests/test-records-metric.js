/* ============================================================
   ORI-CHALLENGE — Test records typés metricType (§9.1, critère 10)
   Exécution : node tests/test-records-metric.js
   Prouve :
   - les clés composites isolent les configurations incomparables
     (15 s sprint ≠ 60 s endurance ≠ 30 s cadence peak) ;
   - getRecord(mode, key) ne compare QUE dans la clé → le 60 s endurance
     ne bat JAMAIS le 15 s sprint (comparaison interdite éliminée) ;
   - count et peak (métriques différentes) vivent dans des clés distinctes ;
   - fun et rythme isolent par durée ;
   - les sessions legacy (sans metricKey) restent lisibles sans clé.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* ---------- Mock localStorage (comme test-storage.js) ---------- */

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
  clear: () => { mem.clear(); }
};

const { getHistory, saveSession, getRecord, metricKeyOf, defaultMetricKey } =
  await import('../modules/storage.js');

console.log('Test records typés metricType (§9.1 — critère 10)');

/* --- 1. Clé composite : construction --- */
{
  assert('challenge sprint → clé count',
    metricKeyOf({ mode: 'challenge', tempo: 'sprint', duration: 15000, speed: 'standard', metric: 'count' })
      === 'challenge:sprint:15000:standard:count',
    metricKeyOf({ mode: 'challenge', tempo: 'sprint', duration: 15000, speed: 'standard', metric: 'count' }));
  assert('challenge cadence → clé peak',
    metricKeyOf({ mode: 'challenge', tempo: 'cadence', duration: 30000, speed: 'standard', metric: 'peak' })
      === 'challenge:cadence:30000:standard:peak');
  assert('fun → clé durée:points',
    metricKeyOf({ mode: 'fun', duration: 60000 }) === 'fun:60000:points',
    metricKeyOf({ mode: 'fun', duration: 60000 }));
  assert('rythme → clé durée:count',
    metricKeyOf({ mode: 'rythme', duration: 30000 }) === 'rythme:30000:count');
  assert('défauts : sprint 15s standard count',
    defaultMetricKey('challenge') === 'challenge:sprint:15000:standard:count:v2');
  assert('défaut fun 30s v2', defaultMetricKey('fun') === 'fun:30000:points:v2');
  assert('fun v2 isolé du même score historique v1',
    metricKeyOf({ mode: 'fun', duration: 60000, metricVersion: 2 }) === 'fun:60000:points:v2');
  assert('défaut rythme 30s', defaultMetricKey('rythme') === 'rythme:30000:count:v2');
}

/* --- 2. Aucune comparaison 15 s vs 60 s (le cœur du critère) --- */
{
  mem.clear();
  // Le 60 s endurance (120 tours) est PLUS GRAND que le 15 s sprint (40 tours) :
  // avant le fix, il battait le record sprint à tort.
  saveSession({ id: 's1', mode: 'challenge', score: 40, count: 40, duration: 15000, tempo: 'sprint', speed: 'standard', metric: 'count', date: '2026-08-01T10:00:00Z' });
  saveSession({ id: 's2', mode: 'challenge', score: 120, count: 120, duration: 60000, tempo: 'endurance', speed: 'standard', metric: 'count', date: '2026-08-02T10:00:00Z' });
  const sprintKey = 'challenge:sprint:15000:standard:count';
  const enduKey = 'challenge:endurance:60000:standard:count';
  assert('record sprint = 40 (le 60 s ne le bat pas)', getRecord('challenge', sprintKey) === 40,
    `record=${getRecord('challenge', sprintKey)}`);
  assert('record endurance = 120', getRecord('challenge', enduKey) === 120);
  assert('record sprint > 0 reste dans sa clé', getRecord('challenge', sprintKey) === 40);
  // Sans clé : max par mode (compat) — 120 (documenté : ne sert pas à isRecord)
  assert('sans clé : max par mode (compat)', getRecord('challenge') === 120);
}

/* --- 3. count vs peak : métriques séparées --- */
{
  mem.clear();
  saveSession({ id: 'p1', mode: 'challenge', score: 40, count: 40, duration: 15000, tempo: 'sprint', speed: 'standard', metric: 'count', date: '2026-08-01T10:00:00Z' });
  // Cadence peak 3.2 tours/s ne doit pas être comparé à un count
  saveSession({ id: 'p2', mode: 'challenge', score: 3.2, count: 8, peak: 3.2, duration: 30000, tempo: 'cadence', speed: 'standard', metric: 'peak', date: '2026-08-02T10:00:00Z' });
  const peakKey = 'challenge:cadence:30000:standard:peak';
  assert('record peak = 3.2 dans sa clé', getRecord('challenge', peakKey) === 3.2, `${getRecord('challenge', peakKey)}`);
  assert('record count sprint intact', getRecord('challenge', 'challenge:sprint:15000:standard:count') === 40);
  assert('peak ne pollue pas le count du mode (clé sprint)', getRecord('challenge', 'challenge:sprint:15000:standard:count') === 40);
}

/* --- 4. Fun / Rythmé : durée isolée --- */
{
  mem.clear();
  saveSession({ id: 'f1', mode: 'fun', score: 250, pointsFun: 250, duration: 15000, date: '2026-08-01T10:00:00Z' });
  saveSession({ id: 'f2', mode: 'fun', score: 700, pointsFun: 700, duration: 60000, date: '2026-08-02T10:00:00Z' });
  assert('fun 15s = 250', getRecord('fun', 'fun:15000:points') === 250);
  assert('fun 60s = 700', getRecord('fun', 'fun:60000:points') === 700);
  saveSession({ id: 'r1', mode: 'rythme', score: 35, count: 35, duration: 15000, date: '2026-08-01T10:00:00Z' });
  saveSession({ id: 'r2', mode: 'rythme', score: 90, count: 90, duration: 60000, date: '2026-08-02T10:00:00Z' });
  assert('rythme 15s = 35', getRecord('rythme', 'rythme:15000:count') === 35);
  assert('rythme 60s = 90', getRecord('rythme', 'rythme:60000:count') === 90);
}

/* --- 5. saveSession dérive la clé automatiquement (métadonnées fournies) --- */
{
  mem.clear();
  saveSession({ id: 'a1', mode: 'challenge', score: 42, count: 42, duration: 15000, tempo: 'sprint', speed: 'turbo', metric: 'count', date: '2026-08-01T10:00:00Z' });
  const s = getHistory()[0];
  assert('metricKey stockée dans la session', s.metricKey === 'challenge:sprint:15000:turbo:count', s.metricKey);
  assert('champ tempo stocké', s.tempo === 'sprint');
  assert('champ speed stocké', s.speed === 'turbo');
  assert('champ metric stocké', s.metric === 'count');
}

/* --- 6. Sessions legacy (sans metricKey, historique existant) --- */
{
  mem.clear();
  // Session pré-metricType : pas de champ metricKey ni tempo/speed/metric
  mem.set('faarapu-history', JSON.stringify([
    { id: 'old1', mode: 'challenge', score: 55, count: 55, duration: 15000, date: '2026-07-01T10:00:00Z' }
  ]));
  assert('legacy : sans clé → max par mode', getRecord('challenge') === 55);
  // Sans tempo, on ne peut pas savoir si le vieux 55 était un sprint ou un
  // endurance → la clé dérivée est `legacy` (aucune comparaison inventée).
  assert('legacy sans tempo → clé legacy (pas de sprint attribué)',
    getRecord('challenge', 'challenge:legacy:15000:count') === 55,
    `record=${getRecord('challenge', 'challenge:legacy:15000:count')}`);
  assert('legacy sans tempo ne pollue pas la clé sprint',
    getRecord('challenge', 'challenge:sprint:15000:standard:count') === 0);
  // Session avec métadonnées complètes mais sans metricKey stockée (migration)
  // → dérivée à la lecture dans la BONNE clé.
  mem.set('faarapu-history', JSON.stringify([
    { id: 'old2', mode: 'challenge', score: 70, count: 70, duration: 15000, tempo: 'sprint', speed: 'standard', metric: 'count', date: '2026-07-02T10:00:00Z' }
  ]));
  assert('legacy avec métadonnées → dérivée dans la bonne clé (sprint)',
    getRecord('challenge', 'challenge:sprint:15000:standard:count') === 70,
    `record=${getRecord('challenge', 'challenge:sprint:15000:standard:count')}`);
  assert('legacy fun sans métadonnées → dérivée durée:points',
    getRecord('fun', 'fun:30000:points') === 0);
}

/* --- 7. Cohérence isRecord réel : 15 s ne se fait pas voler par 60 s --- */
{
  mem.clear();
  saveSession({ id: 'i1', mode: 'challenge', score: 40, count: 40, duration: 15000, tempo: 'sprint', speed: 'standard', metric: 'count', date: '2026-08-01T10:00:00Z' });
  saveSession({ id: 'i2', mode: 'challenge', score: 120, count: 120, duration: 60000, tempo: 'endurance', speed: 'standard', metric: 'count', date: '2026-08-02T10:00:00Z' });
  // Nouveau run sprint 15 s à 45 tours → RECORD de sa clé (45 > 40)
  const newSprint = { mode: 'challenge', tempo: 'sprint', duration: 15000, speed: 'standard', metric: 'count' };
  const key = metricKeyOf(newSprint);
  const isRecord = 45 > getRecord('challenge', key);
  assert('sprint 45 > 40 → record dans sa clé', isRecord === true);
  // Et un run sprint 15 s à 35 tours ne doit PAS être record (même si 120 existe en endurance)
  const isNotRecord = 35 > getRecord('challenge', key);
  assert('sprint 35 < 40 → pas record (l’endurance 120 est ignorée)', isNotRecord === false);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
