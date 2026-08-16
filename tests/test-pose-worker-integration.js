/* ORI-CHALLENGE — INTÉGRATION WORKER (protection du fix P0-2)
 * Simule la boucle réelle detectWithWorker ↔ PoseWorkerClient ↔ PoseState :
 * le client demande un frame au worker, puis le RÉSULTAT arrive de façon
 * asynchrone — structurellement APRÈS le tick qui l'a demandé. C'est
 * exactement ce timing qui cassait `cached` (basé sur lastTimestamp < now,
 * toujours vrai) et faisait sauter counter.push pendant la calibration.
 * Ici on réplique le flux de données complet en JS pur, sans Worker ni
 * MediaPipe, et on vérifie les 3 invariants du fix. */

import { PoseState } from '../modules/pose-state.js';

let passed = 0, failed = 0;
function assert(name, condition, detail = '') {
  if (condition) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* Simule un tick de la boucle : le client poste un frame au worker à `now`,
 * le résultat est livré à `deliverAt` (>= now), puis le consommateur lit la
 * pose. Retourne le payload { result, cached } comme detectWithWorker. */
function workerTick(state, { now, deliverAt, landmarks }) {
  state.update({ landmarks, worldLandmarks: null }, deliverAt);
  return state.peek(now);
}

console.log('Test pose-worker integration — timing worker asynchrone (P0-2)');

/* 1) Trois ticks worker : chaque résultat arrive après le tick qui l'a
 * demandé → chaque premier peek d'un nouveau résultat doit être NON cached. */
{
  const state = new PoseState({ maxAgeMs: 400 });
  const poseA = [{ x: 0.1, y: 0.2 }];
  const poseB = [{ x: 0.3, y: 0.4 }];
  const poseC = [{ x: 0.5, y: 0.6 }];

  // Tick 1 : requête à t=0, résultat livré à t=16 (frame worker suivant).
  const r1 = workerTick(state, { now: 0, deliverAt: 16, landmarks: poseA });
  assert('tick 1 : pose livrée', r1 && r1.result.landmarks === poseA);
  assert('tick 1 : premier peek non cached (fix P0-2)', r1 && r1.cached === false);

  // Tick 2 : requête à t=33, résultat livré à t=50.
  const r2 = workerTick(state, { now: 33, deliverAt: 50, landmarks: poseB });
  assert('tick 2 : nouvelle pose livrée', r2 && r2.result.landmarks === poseB);
  assert('tick 2 : non cached malgré lastTimestamp < now', r2 && r2.cached === false);

  // Tick 3 : requête à t=66, résultat livré à t=83.
  const r3 = workerTick(state, { now: 66, deliverAt: 83, landmarks: poseC });
  assert('tick 3 : nouvelle pose livrée', r3 && r3.result.landmarks === poseC);
  assert('tick 3 : non cached', r3 && r3.cached === false);
}

/* 2) Tick SANS nouveau résultat worker : le worker n'a rien livré depuis le
 * dernier peek → la dernière pose est ré-émise et marquée cached. */
{
  const state = new PoseState({ maxAgeMs: 400 });
  const pose = [{ x: 0.7, y: 0.8 }];
  workerTick(state, { now: 0, deliverAt: 16, landmarks: pose });
  const r2 = state.peek(33); // pas d'update entre-temps
  assert('tick sans update : pose ré-émise', r2 && r2.result.landmarks === pose);
  assert('tick sans update : cached=true', r2 && r2.cached === true);
}

/* 3) clear → ré-init : après stopDetection(), la première pose du nouveau
 * chargement ne doit JAMAIS être cached (sinon counter.push saute à la
 * reprise). */
{
  const state = new PoseState({ maxAgeMs: 400 });
  state.update({ landmarks: [{ x: 0.1 }] }, 0);
  state.peek(10); // consomme la version 1
  state.clear();  // stopDetection
  const a = { landmarks: [{ x: 0.9 }] };
  state.update(a, 100); // nouveau chargement, version repart de zéro
  const r = state.peek(120);
  assert('après clear, première pose non cached', r && r.cached === false);
}

/* 4) Pose expirée pendant l'attente worker : un résultat trop vieux ne doit
 * pas ressortir (maxAgeMs respecté même en mode worker). */
{
  const state = new PoseState({ maxAgeMs: 100 });
  workerTick(state, { now: 0, deliverAt: 16, landmarks: [{ x: 0.2 }] });
  const expired = state.peek(200);
  assert('résultat expiré masqué (maxAgeMs)', expired === null);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
