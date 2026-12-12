/* ============================================================
   ORI-CHALLENGE — Test du diagnostic technique exportable (L8)
   Exécution : node tests/test-diagnostic.js
   Prouve :
   - la structure de clés est exacte et identique quelle que soit l'entrée
     (absente, null, tableau, types inattendus, NaN/Infinity) ;
   - les valeurs invalides ou hors bornes deviennent null, pas un succès ;
   - aucune donnée privée sentinelle ne traverse la liste blanche
     (nom, deviceId, URL, user agent, landmarks, scores, texte libre) ;
   - nombres arrondis et bornés, énumérations fermées.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

const { buildDiagnostic, DIAGNOSTIC_SCHEMA, DIAGNOSTIC_VERSION } = await import('../modules/diagnostic.js');

function shape(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, shape(value[k])]));
  }
  return '*';
}
function leaves(value, out = []) {
  if (value && typeof value === 'object') for (const v of Object.values(value)) leaves(v, out);
  else out.push(value);
  return out;
}

const EXPECTED = {
  appVersion: '*',
  camera: { active: '*', facing: '*', fit: '*', frameRate: '*', height: '*', lightLow: '*', orientation: '*', resizeMode: '*', visibleHeightPct: '*', width: '*' },
  engine: { backend: '*', counterRejects: { amplitude: '*', interval: '*' }, inferenceHz: '*', inferenceMsP50: '*', inferenceMsP95: '*', poseAgeMs: '*', rejectedFrames: '*', targetHz: '*', throttled: '*' },
  environment: { offlineFullModelReady: '*', offlineShellReady: '*', reducedMotion: '*', secureContext: '*', serviceWorkerControlled: '*', standalone: '*' },
  model: { loaded: '*', requested: '*' },
  schema: '*',
  schemaVersion: '*'
};
const expectedShape = JSON.stringify(shape(EXPECTED));

console.log('Diagnostic L8 — liste blanche, bornes et données privées');

for (const [label, input] of [
  ['entrée absente', undefined], ['null', null], ['tableau', [1, 2]], ['chaîne', 'x'],
  ['sections corrompues', { camera: [], engine: 'x', environment: 42, counterRejects: null }]
]) {
  const out = buildDiagnostic(input);
  assert(`${label} : structure exacte`, JSON.stringify(shape(out)) === expectedShape, JSON.stringify(shape(out)));
  assert(`${label} : toutes les mesures inconnues sont null`,
    leaves(out).filter((v) => v !== DIAGNOSTIC_SCHEMA && v !== DIAGNOSTIC_VERSION).every((v) => v === null));
}

const valid = buildDiagnostic({
  appVersion: '0.4.0',
  camera: { active: true, facing: 'user', fit: 'cover', width: 1280, height: 720, frameRate: 29.97,
    resizeMode: 'crop-and-scale', visibleHeightPct: 87.456, lightLow: false },
  modelRequested: 'full', modelLoaded: 'lite',
  engine: { backend: 'worker', targetHz: 24, inferenceHz: 23.456, inferenceMsP50: 21.6, inferenceMsP95: 38.2,
    throttled: false, poseAgeMs: 41.7, rejectedFrames: 12, counterRejects: { amplitude: 3, interval: 1 } },
  environment: { secureContext: true, serviceWorkerControlled: true, offlineShellReady: true,
    offlineFullModelReady: false, standalone: false, reducedMotion: false }
});
assert('valeurs valides conservées', valid.appVersion === '0.4.0' && valid.camera.width === 1280
  && valid.engine.backend === 'worker' && valid.model.requested === 'full' && valid.model.loaded === 'lite');
assert('orientation déduite (paysage)', valid.camera.orientation === 'landscape');
assert('arrondis : fréquence 1 décimale, durées entières', valid.engine.inferenceHz === 23.5
  && valid.engine.inferenceMsP50 === 22 && valid.camera.frameRate === 30 && valid.camera.visibleHeightPct === 87);
assert('modèle demandé et chargé distincts', valid.model.requested !== valid.model.loaded);

const bad = buildDiagnostic({
  appVersion: '0.4.0; rm -rf', camera: { width: NaN, height: Infinity, frameRate: -5, active: 'oui',
    facing: 'Caméra FaceTime HD (05ac:8514)', fit: 'fill', visibleHeightPct: 140 },
  modelRequested: 'pose_landmarker_full.task', modelLoaded: 3,
  engine: { backend: 'gpu', targetHz: Infinity, inferenceHz: 1e9, poseAgeMs: Infinity, rejectedFrames: -1,
    throttled: 1, counterRejects: { amplitude: '3', interval: 2.6 } },
  environment: { secureContext: 'true', standalone: 0 }
});
assert('valeurs hors bornes ou de mauvais type → null', bad.appVersion === null && bad.camera.width === null
  && bad.camera.height === null && bad.camera.frameRate === null && bad.camera.active === null
  && bad.camera.visibleHeightPct === null && bad.engine.targetHz === null && bad.engine.inferenceHz === null
  && bad.engine.poseAgeMs === null && bad.engine.rejectedFrames === null && bad.engine.throttled === null
  && bad.environment.secureContext === null && bad.environment.standalone === null);
assert('énumérations fermées (pas de libellé de caméra, de chemin ni de backend inconnu)',
  bad.camera.facing === null && bad.camera.fit === null && bad.model.requested === null
  && bad.model.loaded === null && bad.engine.backend === null);
assert('pas de dimension sans orientation fiable', bad.camera.orientation === null);
assert('compteur de rejets : seuls les nombres valides', bad.engine.counterRejects.amplitude === null
  && bad.engine.counterRejects.interval === 3);

const SENTINEL = 'SENTINELLE-PRIVEE-7f3a';
const leaky = buildDiagnostic({
  appVersion: '0.4.0', name: SENTINEL, deviceId: SENTINEL, groupId: SENTINEL, userAgent: SENTINEL,
  url: `https://exemple.test/?token=${SENTINEL}`, history: [{ score: 99, name: SENTINEL }],
  landmarks: [[0.1, 0.2, SENTINEL]], calibration: { owner: SENTINEL },
  camera: { deviceId: SENTINEL, label: SENTINEL, facing: SENTINEL, width: 640, height: 480 },
  engine: { backend: SENTINEL, log: [SENTINEL], counterRejects: { amplitude: 1, note: SENTINEL } },
  environment: { userAgent: SENTINEL, standalone: true }
});
const text = JSON.stringify(leaky);
assert('aucune donnée privée sentinelle dans la sortie', !text.includes(SENTINEL) && !text.includes('exemple.test'), text);
assert('structure inchangée malgré les champs en trop', JSON.stringify(shape(leaky)) === expectedShape);
assert('aucune chaîne libre : seules des valeurs connues ou nombres/booléens',
  leaves(leaky).every((v) => v === null || typeof v === 'number' || typeof v === 'boolean'
    || ['ori-diagnostic', '0.4.0', 'landscape', 'portrait', 'square'].includes(v)), text);

const proto = buildDiagnostic(Object.create({ appVersion: '0.4.0' }));
assert('propriétés héritées ignorées', proto.appVersion === null);

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
process.exit(failed ? 1 : 0);
