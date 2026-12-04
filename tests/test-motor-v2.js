/* Régressions POSE-01/02/05/06 : vrais Counter, scheduler et détecteur Fun.
   Signaux de laboratoire uniquement : ceci ne valide pas une danse réelle. */
import assert from 'node:assert/strict';

globalThis.document = { createElement: () => ({}), addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window = { addEventListener() {} };
globalThis.localStorage = { getItem: () => null };
const { Counter } = await import('../modules/modes.js');
const { summarizeCalibrationCycles, normalizeCalibration, needsRecalibration, calibrationFromCounter } = await import('../modules/calibration.js');
const { CALIBRATION_SIGNAL_VERSION, COUNTING_METRIC_VERSION } = await import('../modules/measurement-version.js');
const { PoseScheduler } = await import('../modules/pose-scheduler.js');
const { detectMoveTypes } = await import('../modules/move-types.js');
const { sampleTimestamp } = await import('../modules/motion-sample.js');
const { sessionTiming } = await import('../modules/session-logic.js');
let checks = 0;
function check(label, fn) { fn(); checks++; console.log(`  ✓ ${label}`); }

function times(hz, seconds, { scheduled = false, jitter = false } = {}) {
  const out = [];
  const s = new PoseScheduler();
  const jitterPattern = [0.83, 1.12, 0.97, 1.08, 1.00];
  for (let t = 0, i = 0; t < seconds * 1000 - 1e-6; i++) {
    if (!scheduled || s.canInfer(t)) {
      out.push(t);
      if (scheduled) { s.recordDuration(t, 8); s.endInference(); }
    }
    t += (1000 / hz) * (jitter ? jitterPattern[i % jitterPattern.length] : 1);
  }
  return out;
}
function sample(t, frequency, amplitude = .12) {
  return [amplitude * Math.sin(2 * Math.PI * frequency * t / 1000),
    .8 + amplitude / 3 * Math.sin(4 * Math.PI * frequency * t / 1000)];
}
function calibrated(ts) {
  const c = new Counter();
  // Protocole utilisateur : premiers cinq cycles à 1,5 Hz, amplitude fixe.
  for (const t of ts) {
    c.push(t, ...sample(t, 1.5), .99, true);
    if (c.count >= 5) break;
  }
  assert.equal(c.count, 5, 'cinq cycles de calibration');
  const summary = summarizeCalibrationCycles(c.cycles);
  assert.equal(summary.ok, true);
  c.setCalibration(summary.amplitude);
  return c;
}
const protocols = [
  { label: '15 mesures/s', hz: 15, frequencies: [2, 3, 4] },
  { label: '24 mesures/s', hz: 24, frequencies: [2, 3, 4, 5, 6] },
  { label: 'vidéo 25 fps irrégulière → cible 24', hz: 25, scheduled: true, jitter: true, frequencies: [2, 3, 4] },
  { label: 'vidéo 30 fps irrégulière → cible 24', hz: 30, scheduled: true, jitter: true, frequencies: [2, 3, 4] },
  { label: 'vidéo 60 fps → cible 24', hz: 60, scheduled: true, frequencies: [2, 3, 4, 5, 6] }
];
console.log('Mesures v2 — calibration lente, accélération sans renormalisation');
for (const p of protocols) {
  const ts = times(p.hz, 15, p);
  for (const f of p.frequencies) {
    const c = calibrated(ts);
    c.speed = f <= 3 ? 'standard' : f <= 5 ? 'rapide' : 'turbo';
    c.reset(10000);
    for (const t of ts) c.push(10000 + t, ...sample(t, f), .99);
    const expected = 15 * f;
    check(`${p.label}, ${f} Hz : ${c.count}/${expected} (±1 cycle de bord)`, () => assert.ok(Math.abs(c.count - expected) <= 1));
  }
}

console.log('Mesures v2 — bruit, immobilité, petite amplitude et arrêt');
for (const p of protocols) {
  const ts = times(p.hz, 15, p);
  for (const [speed, frequency] of [['standard', 2], ['rapide', 4], ['turbo', 6]]) {
    const c = calibrated(ts);
    c.speed = speed;
    c.reset(10000);
    let seed = 1441;
    const noise = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 * 2 - 1; };
    for (const t of ts) c.push(10000 + t, .008 * noise() + t * .0000004, .8 + .005 * noise(), .99);
    check(`${p.label} / ${speed} : immobilité avec bruit + dérive → 0`, () => assert.equal(c.count, 0));
    c.reset(10000);
    for (const t of ts) c.push(10000 + t, ...sample(t, frequency, .03), .99);
    check(`${p.label} / ${speed} : amplitude 25 % → 0`, () => assert.equal(c.count, 0));
  }
  const c = calibrated(ts);
  c.reset(10000);
  let stoppedCount = null;
  for (const t of ts) {
    const values = t < 5000 ? sample(t, 3) : [0, .8];
    c.push(10000 + t, ...values, .99);
    if (t >= 6000 && stoppedCount === null) stoppedCount = c.count;
  }
  check(`${p.label} : arrêt stabilisé → aucun tour supplémentaire`, () => assert.equal(c.count, stoppedCount));
}

console.log('Mesures v2 — scheduler, fraîcheur temporelle et métriques');
for (const fps of [24, 25, 30, 60]) {
  const ts = times(fps, 20, { scheduled: true });
  check(`cible 24 sur vidéo ${fps} fps : ${ts.length / 20} analyses/s`, () => assert.ok(Math.abs(ts.length / 20 - 24) <= .05));
}
check('inférence en cours : aucun second travail, aucune rafale de rattrapage', () => {
  const s = new PoseScheduler();
  assert.equal(s.canInfer(0), true);
  assert.equal(s.canInfer(500), false);
  s.endInference();
  assert.equal(s.canInfer(1000), true);
  s.endInference();
  assert.equal(s.canInfer(1001), false);
  s.recordDuration(1000, 8);
  assert.equal(s.inferFps(5000), 0);
});
for (const frequency of [1, 2, 3, 4, 5, 6]) {
  check(`fenêtre de 3 s, cadence constante ${frequency} Hz → peak ${frequency}`, () => {
    const c = new Counter(); c.reset(0);
    c.cycles = Array.from({ length: 15 * frequency }, (_, i) => ({ t: i * 1000 / frequency, iv: i ? 1000 / frequency : null, conf: 1 }));
    assert.equal(c.metrics(15000).peak, frequency);
  });
}
check('première pose après 5 s : cadence moyenne sur les 15 s de session', () => {
  const c = new Counter(); c.reset(10000);
  c.push(15000, 0, .8, .99);
  c.cycles = Array.from({ length: 20 }, (_, i) => ({ t: 15000 + i * 500, iv: i ? 500 : null, conf: 1 }));
  assert.equal(c.metrics(25000).avg, 20 / 15);
  c.shiftClock(6000);
  assert.equal(c.metrics(31000).avg, 20 / 15);
});
check('arrêt manuel : durée active conservée, tentative incomplète', () => {
  assert.deepEqual(sessionTiming(10000, 15000, 14500), { elapsedDuration: 4500, completed: false });
  assert.deepEqual(sessionTiming(15000, 15000, 19500), { elapsedDuration: 4500, completed: false });
  assert.deepEqual(sessionTiming(10000, 15000, 25000), { elapsedDuration: 15000, completed: true });
  assert.deepEqual(sessionTiming(10000, 15000, 25200), { elapsedDuration: 15000, completed: true });
});
check('perte de suivi : aucun cycle inventé à la réacquisition', () => {
  const c = calibrated(times(24, 10)); c.reset(10000);
  for (const t of times(24, 3)) c.push(10000 + t, ...sample(t, 2), .99);
  c.armed = true; const before = c.count;
  assert.equal(c.push(16000, .12, .84, .99).hit, false);
  assert.equal(c.count, before);
  assert.equal(c.push(16000, -.12, .76, .99).hit, false, 'timestamp dupliqué ignoré');
  assert.equal(c.count, before);
});
check('timestamp de frame source conservé, repli explicite des anciens consommateurs', () => {
  assert.equal(sampleTimestamp({ timestamp: 1000 }, 1200), 1000);
  assert.equal(sampleTimestamp({}, 1200), 1200);
});
check('calibration v1 invalide et nouvelles mesures explicitement v2', () => {
  const camera = { facing: 'user', videoWidth: 720, videoHeight: 1280 };
  const legacy = normalizeCalibration({ calAmp: .08 });
  assert.equal(legacy.signalVersion, 1);
  assert.equal(needsRecalibration(legacy, camera), true);
  const current = calibrationFromCounter({ calAmp: .08, cycles: [] }, camera);
  assert.equal(current.signalVersion, CALIBRATION_SIGNAL_VERSION);
  assert.equal(needsRecalibration(current, camera), false);
  assert.equal(COUNTING_METRIC_VERSION, 2);
});

console.log('Fun — perte, horloge irrégulière, reprise neutre');
const pose = (offset = 0) => Array.from({ length: 33 }, () => ({ x: .5 + offset, y: .5, visibility: .99 }));
check('gap de 2 s + déplacement pendant occlusion → aucun type, ni reprise fantôme', () => {
  const s = { prevLm: null, prevT: null };
  detectMoveTypes(pose(), .25, 0, s);
  const returned = detectMoveTypes(pose(.04), .25, 2000, s);
  assert.equal(returned.types.size, 0);
  assert.equal(returned.speeds.size, 0);
  assert.equal(detectMoveTypes(pose(.04), .25, 2040, s).types.size, 0);
  assert.ok(detectMoveTypes(pose(.08), .25, 2080, s).types.size > 0, 'mouvement observé après reprise reconnu');
});
check('intervalle de 200 ms : vitesse réelle sans plafonnement à 125 ms', () => {
  const s = { prevLm: null, prevT: null };
  detectMoveTypes(pose(), .25, 0, s);
  const moved = pose(); moved[0].x += .02;
  const result = detectMoveTypes(moved, .25, 200, s);
  assert.ok(Math.abs(result.speeds.get(0) - .4) < 1e-9);
  assert.equal(result.types.size, 0);
});
console.log(`\nRÉSULTAT : ${checks} OK, 0 FAIL`);
