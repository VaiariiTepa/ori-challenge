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

// peek() + cached : protège le fix P0-2. En mode worker, un résultat arrive
// TOUJOURS après le tick qui l'a demandé ; l'ancienne sémantique
// `cached: lastTimestamp < now` était donc structurellement toujours vraie
// et faisait sauter counter.push pendant la calibration. peek() base cached
// sur un compteur de version consommée, pas sur les horodatages.
{
  const state = new PoseState({ maxAgeMs: 300 });
  const a = { landmarks: [{ x: 0.2 }] };
  state.update(a, 100);              // version 1
  const r1 = state.peek(150);
  assert('peek rend une pose fraîche', r1 && r1.result === a);
  assert('premier peek : pas cached (nouvelle version)', r1 && r1.cached === false);
  const r2 = state.peek(180);       // pas de nouvel update entre-temps
  assert('peek sans nouvel update : cached', r2 && r2.cached === true);
  assert('peek cached rend la même pose', r2 && r2.result === a);

  const b = { landmarks: [{ x: 0.9 }] };
  state.update(b, 250);              // version 2
  const r3 = state.peek(260);
  assert('peek après un update : pas cached', r3 && r3.cached === false);
  assert('peek rend la nouvelle pose', r3 && r3.result === b);

  const r4 = state.peek(290);
  assert('peek suivant : cached', r4 && r4.cached === true);
}

// Régression P0-1 / clear : la version et la version consommée doivent se
// réinitialiser au clear, sinon la première pose après clear serait marquée
// cached et ignorée par counter.push.
{
  const state = new PoseState({ maxAgeMs: 300 });
  state.update({ landmarks: [{ x: 0.2 }] }, 100);
  state.peek(150); // consomme version 1
  state.clear();
  const a = { landmarks: [{ x: 0.5 }] };
  state.update(a, 200); // version 1 (repart de zéro après clear)
  const r = state.peek(220);
  assert('après clear, première pose non cached', r && r.cached === false);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
