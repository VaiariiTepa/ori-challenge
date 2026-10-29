/* ============================================================
   ORI-CHALLENGE — Lot C : modes.js (logique pure)
   Exécution : node tests/test-c-modes-signal.js
   I1 / MOD-09 : Counter.shiftClock(deltaMs) — une pause de
   visibilité décalée est invisible pour le compteur.
   CAM-15 : fullBodyFramed / bodyPx exigent nez et chevilles
   visibles et finis.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

globalThis.document = {
  createElement: () => ({}),
  addEventListener: () => {},
  querySelector: () => null,
  querySelectorAll: () => []
};
globalThis.window = { addEventListener: () => {} };

const { Counter, counter, buildSignal } = await import('../modules/modes.js');

console.log('Lot C — modes.js : shiftClock (I1) et cadrage (CAM-15)');

/* Signal fa'arapu synthétique : oscillation des hanches à `hz` tours/s. */
function feed(c, fromMs, toMs, { hz = 2, amp = 0.12, step = 33, offset = 0 } = {}) {
  // Grille d'échantillonnage commune (multiples de `step`) : les deux moitiés
  // d'une session coupée retombent exactement sur les instants de la référence.
  for (let t = Math.ceil(fromMs / step) * step; t < toMs; t += step) {
    const phase = Math.sin(2 * Math.PI * hz * (t / 1000));
    c.push(t + offset, amp * phase, 1 + 0.2 * phase, 0.9);
  }
}

/* --- I1 : interface présente sur l'instance exportée --- */
assert('I1 : counter.shiftClock est une fonction', typeof counter.shiftClock === 'function');

/* --- I1 : pause décalée ≡ session continue --- */
{
  const PAUSE = 7000;
  const ref = new Counter(); ref.setCalibration(0.12);
  const shifted = new Counter(); shifted.setCalibration(0.12);
  const unshifted = new Counter(); unshifted.setCalibration(0.12);
  feed(ref, 0, 4000);
  feed(shifted, 0, 2000);
  feed(unshifted, 0, 2000);
  // Pause de visibilité : les horodatages reprennent PAUSE ms plus tard.
  shifted.shiftClock(PAUSE);
  feed(shifted, 2000, 4000, { offset: PAUSE });
  feed(unshifted, 2000, 4000, { offset: PAUSE });
  const mRef = ref.metrics(3999);
  const mShift = shifted.metrics(3999 + PAUSE);
  const mNo = unshifted.metrics(3999 + PAUSE);
  assert('I1 : même nombre de tours qu’une session continue', mShift.count === mRef.count, `ref=${mRef.count} shift=${mShift.count}`);
  assert('I1 : cadence moyenne non diluée par la pause', Math.abs(mShift.avg - mRef.avg) < 1e-9, `ref=${mRef.avg} shift=${mShift.avg}`);
  assert('I1 : sans décalage, la pause fausse la cadence (contrôle)', mNo.avg < mRef.avg * 0.7, `no=${mNo.avg} ref=${mRef.avg}`);
  assert('I1 : régularité préservée', Math.abs(mShift.reg - mRef.reg) < 1e-9, `ref=${mRef.reg} shift=${mShift.reg}`);
  const ivs = shifted.cycles.map((c) => c.iv).filter(Boolean);
  assert('I1 : aucun intervalle de cycle ne contient la pause', ivs.every((iv) => iv < 2000), JSON.stringify(ivs));
}

/* --- I1 : toutes les références temporelles décalées --- */
{
  const c = new Counter(); c.setCalibration(0.12);
  feed(c, 0, 1500);
  const before = {
    t0: c.t0, lpT: c.lpT, last: c.last, aT: c.a.t, bT: c.b.t,
    mean0: c.mean[0]?.t, buf0: c.buf[0]?.t, vis0: c.vis[0]?.t,
    cyc0: c.cycles[0]?.t, mark0: c.marks[0]
  };
  c.shiftClock(500);
  assert('I1 : t0 décalé', c.t0 === before.t0 + 500);
  assert('I1 : lpT / filtres OneEuro décalés', c.lpT === before.lpT + 500 && c.a.t === before.aT + 500 && c.b.t === before.bT + 500);
  assert('I1 : dernier passage décalé', c.last === before.last + 500);
  assert('I1 : fenêtres glissantes décalées', c.mean[0].t === before.mean0 + 500 && c.buf[0].t === before.buf0 + 500 && c.vis[0].t === before.vis0 + 500);
  assert('I1 : horodatages de cycles et marques décalés', c.cycles[0].t === before.cyc0 + 500 && c.marks[0] === before.mark0 + 500);
  const fresh = new Counter();
  fresh.shiftClock(1000);
  assert('I1 : compteur vierge inchangé (t0 null, sentinelle last)', fresh.t0 === null && fresh.last === -1e9);
  c.shiftClock(NaN);
  c.shiftClock(undefined);
  assert('I1 : delta non fini ignoré', c.t0 === before.t0 + 500);
}

/* ---------- CAM-15 : cadrage ---------- */
function pose({ noseVis = 0.9, ankleVis = 0.9, noseY = 0.10, ankleY = 0.95 } = {}) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
  p[11] = { x: 0.45, y: 0.30, visibility: 0.9 };
  p[12] = { x: 0.55, y: 0.30, visibility: 0.9 };
  p[23] = { x: 0.47, y: 0.55, visibility: 0.9 };
  p[24] = { x: 0.53, y: 0.55, visibility: 0.9 };
  p[25] = { x: 0.47, y: 0.75, visibility: 0.9 };
  p[26] = { x: 0.53, y: 0.75, visibility: 0.9 };
  p[0] = { x: 0.5, y: noseY, visibility: noseVis };
  p[27] = { x: 0.47, y: ankleY, visibility: ankleVis };
  p[28] = { x: 0.53, y: ankleY, visibility: ankleVis };
  return p;
}
{
  assert('CAM-15 : nez + chevilles visibles → corps entier cadré', buildSignal(pose(), null).fullBodyFramed === true);
  assert('CAM-15 : chevilles extrapolées (visibilité 0.1) → non cadré', buildSignal(pose({ ankleVis: 0.1 }), null).fullBodyFramed === false);
  assert('CAM-15 : nez extrapolé (visibilité 0.2) → non cadré', buildSignal(pose({ noseVis: 0.2 }), null).fullBodyFramed === false);
  const nanAnkle = pose();
  nanAnkle[27] = { x: NaN, y: 0.95, visibility: 0.9 };
  nanAnkle[28] = { x: 0.53, y: Infinity, visibility: 0.9 };
  const sNan = buildSignal(nanAnkle, null);
  assert('CAM-15 : chevilles non finies → non cadré', sNan.fullBodyFramed === false);
  assert('CAM-15 : bodyFrac/bodyPx finis malgré chevilles non finies', Number.isFinite(sNan.bodyFrac) && Number.isFinite(sNan.bodyPx));
  // Taille : des chevilles extrapolées loin sous l'écran ne gonflent plus le corps.
  const inflated = buildSignal(pose({ ankleVis: 0.1, ankleY: 1.4 }), null);
  const honest = buildSignal(pose(), null);
  assert('CAM-15 : chevilles invisibles → taille bornée aux genoux (0.10 → 0.75)', Math.abs(inflated.bodyFrac - 0.65) < 1e-9, String(inflated.bodyFrac));
  assert('CAM-15 : chevilles visibles → taille complète (0.10 → 0.95)', Math.abs(honest.bodyFrac - 0.85) < 1e-9, String(honest.bodyFrac));
  const noNose = buildSignal(pose({ noseVis: 0.1, noseY: -0.3 }), null);
  assert('CAM-15 : nez invisible → haut du corps borné aux épaules (0.30 → 0.95)', Math.abs(noNose.bodyFrac - 0.65) < 1e-9, String(noNose.bodyFrac));
  const missing = pose();
  missing[0] = undefined;
  missing[27] = null;
  assert('CAM-15 : repères absents → pas d’exception, non cadré', buildSignal(missing, null).fullBodyFramed === false);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
