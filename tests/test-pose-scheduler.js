/* ============================================================
   ORI-CHALLENGE — Test du pose-scheduler (§6.1)
   Exécution : node tests/test-pose-scheduler.js
   Vérifie : une seule inférence active, cap 24 Hz, fps réel,
   p50/p95, frames abandonnées, reset.
   ============================================================ */
import { PoseScheduler, DEFAULT_TARGET_HZ } from '../modules/pose-scheduler.js';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

console.log('Test pose-scheduler — cadence d\'inférence, une seule active, métriques');

/* --- 1. Cap par défaut 24 Hz → minInterval ~41.7 ms --- */
{
  const s = new PoseScheduler();
  assert('targetHz défaut = 24', s.targetHz === DEFAULT_TARGET_HZ);
  assert('minInterval ≈ 41.7 ms', Math.abs(s.minIntervalMs - (1000 / 24)) < 0.1, `min=${s.minIntervalMs}`);
}

/* --- 2. Une seule inférence active : canInfer bloque tant qu'on n'a pas endInference --- */
{
  const s = new PoseScheduler({ targetHz: 30 }); // cap max (minInterval 33.3ms)
  assert('canInfer t=0 → true', s.canInfer(0) === true);
  assert('canInfer t=5 (toujours en vol) → false', s.canInfer(5) === false);
  assert('rejectedSamples incrémenté', s.rejectedSamples >= 1, `rej=${s.rejectedSamples}`);
  s.endInference(50, { pose: {} }); // libère + positionne le dernier infer à 0
  assert('canInfer t=50 (≥33.3 après 0) → true', s.canInfer(50) === true);
}

/* --- 3. Cap réel : à ~24 Hz, 2 inférences rapprochées > 40ms ne sont pas lancées --- */
{
  const s = new PoseScheduler({ targetHz: 24 });
  assert('t0 canInfer', s.canInfer(0) === true);
  s.endInference(0);
  assert('t=20ms (<41.7) → false (trop tôt)', s.canInfer(20) === false);
  assert('t=50ms (>41.7) → true', s.canInfer(50) === true);
}

/* --- 4. p50/p95 des durées --- */
{
  const s = new PoseScheduler();
  // durées : 10,20,30,40,50 → p50=30, p95=50 (approx)
  [10, 20, 30, 40, 50].forEach((d, i) => s.recordDuration(i * 100, d));
  const { p50, p95 } = s.durationPercentiles();
  assert('p50 ≈ 30 (médiane)', Math.abs(p50 - 30) < 1, `p50=${p50}`);
  assert('p95 ≈ 50', Math.abs(p95 - 50) < 1, `p95=${p95}`);
}

/* --- 5. FPS inférence réel --- */
{
  const s = new PoseScheduler();
  // 5 échantillons sur 400 ms → ~ (5-1)*1000/400 = 10 fps
  [0, 100, 200, 300, 400].forEach((t, i) => s.recordDuration(t, i * 10 + 5));
  const fps = s.inferFps(400);
  assert('inferFps ≈ 10 fps sur 400ms/4 intervalles', Math.abs(fps - 10) < 0.5, `fps=${fps}`);
}

/* --- 6. reset --- */
{
  const s = new PoseScheduler();
  s.canInfer(0);
  s.endInference(0);
  s.recordDuration(0, 15);
  s.reset();
  assert('reset vidé la fenêtre', s._last.length === 0 && s.inferenceInFlight === false);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);