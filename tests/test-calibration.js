/* ============================================================
   ORI-CHALLENGE — Test calibration versionnée (§6.2)
   Exécution : node tests/test-calibration.js
   Vérifie migration ancien {calAmp,timestamp} → v2, cameraKey,
   revalidation au changement de caméra, rejet des valeurs invalides.
   ============================================================ */

// Stub localStorage (storage.js en dépend)
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); }
};

const { CAL_SCHEMA_VERSION, cameraKey, normalizeCalibration, isCalibrationValidForCamera, needsRecalibration, calibrationFromCounter, calTimeoutElapsed, summarizeCalibrationCycles } = await import('../modules/calibration.js');
const { CALIBRATION_SIGNAL_VERSION } = await import('../modules/measurement-version.js');

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

console.log('Test calibration versionnée — migration, cameraKey, revalidation');

/* --- 1. Migration ancien schéma {calAmp,timestamp} → v2 --- */
{
  const norm = normalizeCalibration({ calAmp: 0.08, timestamp: 1234 });
  assert('migration: schemaVersion = 2', norm.schemaVersion === CAL_SCHEMA_VERSION, `v=${norm.schemaVersion}`);
  assert('migration: calAmp préservé', norm.calAmp === 0.08, `amp=${norm.calAmp}`);
  assert('migration: timestamp préservé', norm.timestamp === 1234);
  assert('migration: cameraKey null (ancien)', norm.cameraKey === null);
}

/* --- 2. Nouveau schéma avec métadonnées --- */
{
  const norm = normalizeCalibration({ schemaVersion: 2, calAmp: 0.1, quality: 0.9, timestamp: 5, cameraKey: 'environment:720x1280', facingMode: 'environment', videoWidth: 720, videoHeight: 1280, modelVersion: 'lite-1' });
  assert('schéma1 : calAmp', norm.calAmp === 0.1);
  assert('schéma1 : quality', norm.quality === 0.9);
  assert('schéma1 : cameraKey', norm.cameraKey === 'environment:portrait-9:16');
  assert('schéma1 : modelVersion', norm.modelVersion === 'lite-1');
}

/* --- 3. cameraKey construction --- */
{
  const k = cameraKey({ facingMode: 'user', videoWidth: 720, videoHeight: 1280 });
  assert('cameraKey facing+dims', k.startsWith('user:portrait'), `k=${k}`);
  assert('cameraKey défauts', cameraKey({}) === 'unknown:unknown');
}

/* --- 4. Rejet valeurs invalides (NaN/<=0/absent) --- */
{
  assert('calAmp NaN → null', normalizeCalibration({ calAmp: NaN }) === null);
  assert('calAmp 0 → null', normalizeCalibration({ calAmp: 0 }) === null);
  assert('calAmp négatif → null', normalizeCalibration({ calAmp: -1 }) === null);
}

/* --- 5. isCalibrationValidForCamera : flip → revalidation --- */
{
  // L'ancien format "facing:WxH" est converti en format bucketisé
  const cal = normalizeCalibration({ schemaVersion: 2, calAmp: 0.08, cameraKey: 'environment:720x1280' });
  assert('normalisé: cameraKey bucketisé', cal.cameraKey.startsWith('environment:portrait'), `cal.cameraKey=${cal.cameraKey}`);
  const sameCam = { facingMode: 'environment', videoWidth: 720, videoHeight: 1280 };
  const otherCam = { facingMode: 'user', videoWidth: 720, videoHeight: 1280 };
  assert('même caméra → valide', isCalibrationValidForCamera(cal, sameCam) === true);
  assert('flip (user) → invalide (revalidation)', isCalibrationValidForCamera(cal, otherCam) === false);
  assert('calib absente → true (on peut calibrer)', isCalibrationValidForCamera(null, otherCam) === true);
  // ancienne calib sans cameraKey : on admet (migration)
  const legacy = normalizeCalibration({ calAmp: 0.08 });
  assert('ancienne sans cam → acceptée', isCalibrationValidForCamera(legacy, otherCam) === true);
}

/* --- 6. P0-1 : calTimeoutElapsed — même horloge (performance) que le tick --- */
{
  assert('timeout : pas écoulé avant 12 s', calTimeoutElapsed(1000, 0) === false);
  assert('timeout : écoulé après 12 s', calTimeoutElapsed(13000, 0) === true);
  assert('timeout : limite personnalisée', calTimeoutElapsed(5000, 0, 4000) === true);
  // Le bug historique (Date.now vs performance.now) donnait un diff négatif :
  // la fonction doit être appelée avec la MÊME horloge — un diff négatif ne
  // doit PAS être considéré comme écoulé (garde anti-régression du mixing).
  assert('timeout : diff négatif jamais écoulé', calTimeoutElapsed(-5000, 0) === false);
}

/* --- 7. P0-3 : needsRecalibration branché sur les points d'entrée --- */
{
  const calEnv = normalizeCalibration({ signalVersion: CALIBRATION_SIGNAL_VERSION, schemaVersion: 2, calAmp: 0.08, cameraKey: 'environment:720x1280', facingMode: 'environment' });
  // getCameraState() expose `facing` (le helper l'adapte en facingMode)
  const camEnv = { facing: 'environment', videoWidth: 720, videoHeight: 1280 };
  const camUser = { facing: 'user', videoWidth: 720, videoHeight: 1280 };
  assert('pas de calib → recalibration requise', needsRecalibration(null, camEnv) === true);
  assert('calib valide → départ direct OK', needsRecalibration(calEnv, camEnv) === false);
  assert('flip (user) → recalibration requise', needsRecalibration(calEnv, camUser) === true);
  // Caméra jamais ouverte (videoWidth 0) : on compare au moins le facing
  assert('facing différent + dims 0 → recalibration', needsRecalibration(calEnv, { facing: 'user', videoWidth: 0 }) === true);
  assert('facing identique + dims 0 → OK', needsRecalibration(calEnv, { facing: 'environment', videoWidth: 0 }) === false);
  // Une amplitude obtenue avec l'ancien filtrage n'est plus interchangeable.
  const legacy = normalizeCalibration({ calAmp: 0.08 });
  assert('calib legacy → signalVersion 1 conservée', legacy.signalVersion === 1);
  assert('calib legacy → recalibration requise', needsRecalibration(legacy, camUser) === true);
  // Caméra inconnue (pas de facing) → on ne bloque pas
  assert('caméra inconnue → admise', needsRecalibration(calEnv, { videoWidth: 720 }) === false);
}

/* --- 8. P2-2 : calibrationFromCounter — schema v2 complet --- */
{
  const counterStub = { calAmp: 0.08, cycles: [{ conf: 0.9 }, { conf: 0.8 }, { conf: 0.7 }] };
  const cam = { facing: 'environment', videoWidth: 720, videoHeight: 1280 };
  const cal = calibrationFromCounter(counterStub, cam);
  assert('schemaVersion = 2', cal.schemaVersion === CAL_SCHEMA_VERSION);
  assert('signalVersion = version courante', cal.signalVersion === CALIBRATION_SIGNAL_VERSION);
  assert('calAmp préservé', cal.calAmp === 0.08);
  assert('quality = moyenne des conf', Math.abs(cal.quality - 0.8) < 1e-9, `q=${cal.quality}`);
  assert('cameraKey construit bucketisé', cal.cameraKey.startsWith('environment:portrait'), `cal.cameraKey=${cal.cameraKey}`);
  assert('facingMode/videoWidth/videoHeight posés', cal.facingMode === 'environment' && cal.videoWidth === 720 && cal.videoHeight === 1280);
  assert('modelVersion posé', cal.modelVersion === 'pose_landmarker_lite');
}

/* --- 9. Calibration robuste : médiane, dispersion et rejet d’outlier --- */
{
  const good = summarizeCalibrationCycles([
    { amp: 0.100, conf: 0.90, valid: true },
    { amp: 0.110, conf: 0.88, valid: true },
    { amp: 0.105, conf: 0.92, valid: true },
    { amp: 0.102, conf: 0.90, valid: true },
    { amp: 0.400, conf: 0.95, valid: true }
  ]);
  assert('calibration robuste accepte 4 cycles cohérents', good.ok === true, JSON.stringify(good));
  assert('calibration robuste rejette l’outlier', good.rejected === 1, JSON.stringify(good));
  assert('calibration robuste utilise une amplitude centrale', Math.abs(good.amplitude - 0.105) < 0.006, JSON.stringify(good));
  const bad = summarizeCalibrationCycles([
    { amp: 0.10, conf: 0.90, valid: true },
    { amp: 0.31, conf: 0.90, valid: true },
    { amp: 0.52, conf: 0.90, valid: true }
  ]);
  assert('calibration très dispersée refusée', bad.ok === false, JSON.stringify(bad));
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
