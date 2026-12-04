/* Contrat réel du fantôme : score cumulé en tours, clé versionnée conservée.
   getRecord reste responsable des versions et des sessions complètes. */
import assert from 'node:assert/strict';
import { register } from 'node:module';
const state = globalThis.__ghostTest = { records: new Map(), calls: [], settings: {} };
const source = `
  export function getRecord(mode, key) { const s=globalThis.__ghostTest; s.calls.push([mode,key]); return s.records.get(key) || 0; }
  export function getSettings() { return globalThis.__ghostTest.settings; }
  export function defaultMetricKey(mode) { return mode === 'rythme' ? 'rythme:30000:count:v2' : 'challenge:sprint:15000:standard:count:v2'; }
`;
const loader = `
  export async function resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/ghost.js') && specifier === './storage.js')
      return { url: ${JSON.stringify('data:text/javascript,' + encodeURIComponent(source))}, shortCircuit: true };
    return next(specifier, context);
  }
`;
register('data:text/javascript,' + encodeURIComponent(loader));
const { ghost } = await import('../modules/ghost.js');
let checks = 0;
function check(label, fn) { fn(); checks++; console.log(`  ✓ ${label}`); }
function run(mode, key, duration, record) {
  state.records.set(key, record);
  ghost.init(mode, key, duration);
}
console.log('Ghost — versions de métriques et unités cumulées');
check('Challenge v1 : 30 tours en 15 s → rythme 2 tours/s et écart en tours', () => {
  run('challenge', 'challenge:sprint:15000:standard:count', 15000, 30);
  const result = ghost.update(5, 9);
  assert.equal(result.targetCadence, 2);
  assert.equal(result.ghostScore, 10);
  assert.equal(result.delta, -1);
});
check('Challenge v2 : clé entière transmise au stockage, sans mélange des records', () => {
  const key = 'challenge:sprint:15000:standard:count:v2';
  run('challenge', key, 15000, 45);
  assert.deepEqual(state.calls.at(-1), ['challenge', key]);
  const result = ghost.update(5, 17);
  assert.equal(result.targetCadence, 3);
  assert.equal(result.ghostScore, 15);
  assert.equal(result.delta, 2);
});
for (const key of ['challenge:cadence:30000:standard:peak', 'challenge:cadence:30000:standard:peak:v2']) {
  check(`${key} : aucune comparaison entre tours/s et counter.count`, () => {
    const callsBefore = state.calls.length;
    run('challenge', key, 30000, 4);
    assert.equal(ghost.update(10, 30), null);
    assert.equal(ghost.hasRecord, false);
    assert.equal(ghost.targetScore, 0);
    assert.equal(ghost.targetCadence, 0);
    assert.equal(state.calls.length, callsBefore);
  });
}
check('Rythmé v2 : 60 tours en 30 s et counter.count partagent la même unité', () => {
  run('rythme', 'rythme:30000:count:v2', 30000, 60);
  const result = ghost.update(10, 25);
  assert.equal(result.ghostScore, 20);
  assert.equal(result.delta, 5);
  assert.equal(result.targetCadence, 2);
});
check('faible record : sa progression couvre toute la durée, sans plancher arbitraire', () => {
  run('challenge', 'challenge:endurance:60000:standard:count:v2', 60000, 12);
  const result = ghost.update(30, 6);
  assert.equal(result.targetCadence, .2);
  assert.equal(result.ghostScore, 6);
  assert.equal(result.delta, 0);
  assert.equal(ghost.update(60, 12).ghostScore, 12);
  assert.equal(ghost.update(80, 12).ghostScore, 12);
});
check('points Fun : aucun fantôme fa’arapu', () => {
  run('fun', 'fun:30000:points', 30000, 2000);
  assert.equal(ghost.update(10, 50), null);
});
check('clé par défaut : version fournie par le stockage respectée', () => {
  ghost.init('rythme', null, 30000);
  assert.deepEqual(state.calls.at(-1), ['rythme', 'rythme:30000:count:v2']);
  assert.equal(ghost.update(10, 20).ghostScore, 20);
});
check('réglage désactivé : aucun fantôme même avec record', () => {
  state.settings.ghostMode = false;
  ghost.init('rythme', 'rythme:30000:count:v2', 30000);
  assert.equal(ghost.update(10, 20), null);
});
check('record absent ou invalide : aucun ancien objectif conservé', () => {
  state.settings.ghostMode = true;
  run('rythme', 'rythme:45000:count:v2', 45000, 0);
  assert.equal(ghost.update(10, 20), null);
  run('rythme', 'rythme:45000:count:v2', 45000, Infinity);
  assert.equal(ghost.update(10, 20), null);
});
console.log(`\nRÉSULTAT : ${checks} OK, 0 FAIL`);
