/* ============================================================
   ORI-CHALLENGE — Lot C : calibration (CAM-12, CAM-18)
   Exécution : node tests/test-c-calibration.js
   CAM-12 : modelVersion = modèle réellement chargé ; changer de
   modèle impose une recalibration ; une calibration sans
   modelVersion (ancienne) reste compatible lite.
   CAM-18 : cycles null/non finis ignorés ; MAD nulle → plancher ;
   médiane paire = moyenne des deux valeurs centrales.
   ============================================================ */

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); }
};

const {
  summarizeCalibrationCycles, calibrationFromCounter, needsRecalibration, normalizeCalibration,
  setActiveModelVersion, activeModelVersion, modelVersionForId, DEFAULT_MODEL_VERSION
} = await import('../modules/calibration.js');
const { CALIBRATION_SIGNAL_VERSION } = await import('../modules/measurement-version.js');

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

console.log('Lot C — calibration : version du modèle, résumé robuste');

/* --- CAM-18 : 3 cycles dont 2 égaux → acceptés (MAD nulle) --- */
{
  const r = summarizeCalibrationCycles([
    { amp: 0.10, conf: 0.9 }, { amp: 0.10, conf: 0.9 }, { amp: 0.13, conf: 0.9 }
  ]);
  assert('CAM-18 : MAD nulle → 3e cycle cohérent conservé', r.ok === true && r.rejected === 0, JSON.stringify(r));
}

/* --- CAM-18 : médiane paire = moyenne des deux centrales --- */
{
  const r = summarizeCalibrationCycles([
    { amp: 0.100, conf: 0.9 }, { amp: 0.104, conf: 0.9 }, { amp: 0.108, conf: 0.9 }, { amp: 0.112, conf: 0.9 }
  ]);
  assert('CAM-18 : 4 cycles acceptés', r.ok === true && r.accepted.length === 4, JSON.stringify(r));
  assert('CAM-18 : amplitude = (0.104 + 0.108) / 2', Math.abs(r.amplitude - 0.106) < 1e-9, String(r.amplitude));
}

/* --- CAM-18 : cycles null / non finis ignorés sans exception --- */
{
  let r = null;
  let err = null;
  try {
    r = summarizeCalibrationCycles([
      null, undefined, 'x', { amp: NaN }, { amp: Infinity }, { amp: null },
      { amp: 0.10, conf: 0.9 }, { amp: 0.11, conf: 0.9 }, { amp: 0.105, conf: 0.9 }
    ]);
  } catch (e) { err = e; }
  assert('CAM-18 : pas d’exception sur entrées invalides', err === null, String(err));
  assert('CAM-18 : seuls les 3 cycles valides comptent', r?.ok === true && r.accepted.length === 3, JSON.stringify(r));
  const few = summarizeCalibrationCycles([null, { amp: NaN }, { amp: 0.1 }, { amp: 0.1 }]);
  assert('CAM-18 : moins de 3 cycles valides → not-enough-samples', few.ok === false && few.reason === 'not-enough-samples');
}

/* --- CAM-18 : une vraie valeur aberrante reste rejetée, la dispersion aussi --- */
{
  const outlier = summarizeCalibrationCycles([
    { amp: 0.10, conf: 0.9 }, { amp: 0.10, conf: 0.9 }, { amp: 0.10, conf: 0.9 }, { amp: 0.30, conf: 0.9 }
  ]);
  assert('CAM-18 : aberrant (×3) rejeté malgré le plancher', outlier.ok === true && outlier.rejected === 1, JSON.stringify(outlier));
  const spread = summarizeCalibrationCycles([{ amp: 0.10 }, { amp: 0.31 }, { amp: 0.52 }]);
  assert('CAM-18 : série dispersée toujours refusée', spread.ok === false, JSON.stringify(spread));
}

/* --- CAM-12 : modelVersion suit le modèle chargé --- */
{
  const counterStub = { calAmp: 0.08, cycles: [{ conf: 0.9 }] };
  const cam = { facing: 'user', videoWidth: 720, videoHeight: 1280 };
  setActiveModelVersion(null);
  assert('CAM-12 : défaut (réglage lite) → pose_landmarker_lite', activeModelVersion() === DEFAULT_MODEL_VERSION);
  assert('CAM-12 : modelVersionForId', modelVersionForId('full') === 'pose_landmarker_full' && modelVersionForId('lite') === 'pose_landmarker_lite' && modelVersionForId('??') === 'pose_landmarker_lite');
  setActiveModelVersion('pose_landmarker_full');
  assert('CAM-12 : calibration étiquetée avec le modèle chargé (full)', calibrationFromCounter(counterStub, cam).modelVersion === 'pose_landmarker_full');
  setActiveModelVersion(null);
  store.set('ori-settings', JSON.stringify({ poseModel: 'full' }));
  assert('CAM-12 : aucun modèle chargé → modèle du réglage', activeModelVersion() === 'pose_landmarker_full', activeModelVersion());
  store.delete('ori-settings');
}

/* --- CAM-12 : needsRecalibration compare modelVersion --- */
{
  const cam = { facing: 'environment', videoWidth: 720, videoHeight: 1280 };
  const base = { signalVersion: CALIBRATION_SIGNAL_VERSION, schemaVersion: 2, calAmp: 0.08, cameraKey: 'environment:720x1280', facingMode: 'environment' };
  const legacy = normalizeCalibration(base); // sans modelVersion
  const lite = normalizeCalibration({ ...base, modelVersion: 'pose_landmarker_lite' });
  const full = normalizeCalibration({ ...base, modelVersion: 'pose_landmarker_full' });
  setActiveModelVersion('pose_landmarker_lite');
  assert('CAM-12 : calibration sans modelVersion compatible lite', needsRecalibration(legacy, cam) === false);
  assert('CAM-12 : calibration lite + modèle lite → OK', needsRecalibration(lite, cam) === false);
  assert('CAM-12 : calibration full + modèle lite → recalibration', needsRecalibration(full, cam) === true);
  setActiveModelVersion('pose_landmarker_full');
  assert('CAM-12 : calibration lite + modèle full → recalibration', needsRecalibration(lite, cam) === true);
  assert('CAM-12 : calibration ancienne + modèle full → recalibration', needsRecalibration(legacy, cam) === true);
  assert('CAM-12 : calibration full + modèle full → OK', needsRecalibration(full, cam) === false);
  assert('CAM-12 : version passée explicitement prioritaire', needsRecalibration(full, cam, 'pose_landmarker_lite') === true);
  setActiveModelVersion(null);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
