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

const { CAL_SCHEMA_VERSION, cameraKey, normalizeCalibration, isCalibrationValidForCamera } = await import('../modules/calibration.js');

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
  assert('schéma1 : cameraKey', norm.cameraKey === 'environment:720x1280');
  assert('schéma1 : modelVersion', norm.modelVersion === 'lite-1');
}

/* --- 3. cameraKey construction --- */
{
  assert('cameraKey facing+dims', cameraKey({ facingMode: 'user', videoWidth: 720, videoHeight: 1280 }) === 'user:720x1280');
  assert('cameraKey défauts', cameraKey({}) === 'unknown:0x0');
}

/* --- 4. Rejet valeurs invalides (NaN/<=0/absent) --- */
{
  assert('calAmp NaN → null', normalizeCalibration({ calAmp: NaN }) === null);
  assert('calAmp 0 → null', normalizeCalibration({ calAmp: 0 }) === null);
  assert('calAmp négatif → null', normalizeCalibration({ calAmp: -1 }) === null);
}

/* --- 5. isCalibrationValidForCamera : flip → revalidation --- */
{
  const cal = normalizeCalibration({ schemaVersion: 2, calAmp: 0.08, cameraKey: 'environment:720x1280' });
  const sameCam = { facingMode: 'environment', videoWidth: 720, videoHeight: 1280 };
  const otherCam = { facingMode: 'user', videoWidth: 720, videoHeight: 1280 };
  assert('même caméra → valide', isCalibrationValidForCamera(cal, sameCam) === true);
  assert('flip (user) → invalide (revalidation)', isCalibrationValidForCamera(cal, otherCam) === false);
  assert('calib absente → true (on peut calibrer)', isCalibrationValidForCamera(null, otherCam) === true);
  // ancienne calib sans cameraKey : on admet (migration)
  const legacy = normalizeCalibration({ calAmp: 0.08 });
  assert('ancienne sans cam → acceptée', isCalibrationValidForCamera(legacy, otherCam) === true);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);