/* ORI-CHALLENGE — test de fraîcheur de pose et de rendu découplé. */
import { PoseState } from '../modules/pose-state.js';

let passed = 0, failed = 0;
function assert(name, condition, detail = '') {
  if (condition) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

console.log('Test pose-state — dernière pose fraîche, expiration et reset');

{
  const state = new PoseState({ maxAgeMs: 300 });
  const first = { landmarks: [{ x: 0.2, y: 0.3 }] };
  state.update(first, 100);
  assert('une pose fraîche est rendue', state.get(200) === first);
  assert('l’âge est mesurable', state.age(200) === 100);
  state.update({ landmarks: [{ x: 0.8, y: 0.3 }] }, 240);
  assert('la nouvelle pose remplace immédiatement l’ancienne', state.get(250).landmarks[0].x === 0.8);
}

{
  const state = new PoseState({ maxAgeMs: 300 });
  const first = { landmarks: [{ x: 0.2, y: 0.3 }] };
  state.update(first, 100);
  state.markMiss(180);
  assert('un frame manquant ne fige pas une pose indéfiniment', state.get(399) === first);
  assert('une pose trop ancienne est masquée', state.get(401) === null);
  assert('la pose expirée est retirée', state.last === null);
  state.update(first, 500);
  state.clear();
  assert('clear retire la pose et son timestamp', state.get(500) === null && state.lastTimestamp === -Infinity);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
