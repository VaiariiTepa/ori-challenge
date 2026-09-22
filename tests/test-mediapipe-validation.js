#!/usr/bin/env node
/* Validation technique MediaPipe : ne remplace pas le test sur appareil réel. */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = '1.0.1';
const VENDOR = join(ROOT, 'vendor', 'mediapipe', VERSION);

let failures = 0;

function pass(message) {
  console.log(`[OK] ${message}`);
}

function fail(message) {
  failures += 1;
  console.error(`[BLOCKER] ${message}`);
}

function requireCheck(condition, message) {
  if (condition) pass(message);
  else fail(message);
}

function read(relativePath) {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

function sha256(relativePath) {
  return createHash('sha256')
    .update(readFileSync(join(ROOT, relativePath)))
    .digest('hex');
}

const build = read('build.js');
const modes = read('modules/modes.js');
const worker = read('modules/pose-worker.js');
const sw = read('sw.js');
const swTemplate = read('sw.template.js');
const vendorReadme = read('vendor/README.md');

requireCheck(build.includes(`const MP_VERSION = '${VERSION}';`), `build.js utilise MediaPipe ${VERSION}`);
requireCheck(
  modes.includes(`../vendor/mediapipe/${VERSION}/vision_bundle.mjs`) &&
    modes.includes(`../vendor/mediapipe/${VERSION}/`),
  `modules/modes.js utilise MediaPipe ${VERSION}`
);
requireCheck(
  worker.includes(`../vendor/mediapipe/${VERSION}/vision_bundle.mjs`),
  `modules/pose-worker.js utilise MediaPipe ${VERSION}`
);
requireCheck(
  vendorReadme.includes(`## Version courante : **${VERSION}**`),
  `vendor/README.md documente MediaPipe ${VERSION}`
);

const assets = {
  [`vendor/mediapipe/${VERSION}/vision_bundle.mjs`]:
    'd885630c297c0b20b1fe86096cb06291c4c8080876f27852e724f24ac603713f',
  [`vendor/mediapipe/${VERSION}/wasm/vision_wasm_internal.js`]:
    'e170ee67dd4e16c1a6fcd8840a206687e5a59b22c20e4a902bc445b095454d73',
  [`vendor/mediapipe/${VERSION}/wasm/vision_wasm_internal.wasm`]:
    '8da277a733926eacd0474b8704b36742d6ec3231c57a860c5b889dff8f1df886',
  [`vendor/mediapipe/${VERSION}/wasm/vision_wasm_nosimd_internal.js`]:
    'e81d715a3d42cc3373602eb2f7aff795d164934db680e32496b65dab537f9658',
  [`vendor/mediapipe/${VERSION}/wasm/vision_wasm_nosimd_internal.wasm`]:
    'a28483cd42e74e855bf5ebdb6b40d9b66a5b49e35e95020bc97669e6822a3192',
  [`vendor/mediapipe/${VERSION}/pose_landmarker_lite.task`]:
    '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
  [`vendor/mediapipe/${VERSION}/pose_landmarker_full.task`]:
    '4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad'
};

for (const [relativePath, expectedHash] of Object.entries(assets)) {
  const present = existsSync(join(ROOT, relativePath));
  requireCheck(present, `${relativePath} présent`);
  if (present) {
    requireCheck(sha256(relativePath) === expectedHash, `${relativePath} SHA-256 conforme`);
  }
}

requireCheck(!existsSync(join(ROOT, 'vendor', 'mediapipe', '0.10.14')), 'ancien vendor 0.10.14 absent');

const runtimeFiles = [
  'build.js',
  'index.html',
  'index.template.html',
  'sw.js',
  'sw.template.js',
  'modules/modes.js',
  'modules/pose-worker.js',
  'tests/test-offline-first-launch.py'
];
const runtimeText = runtimeFiles.map((file) => read(file)).join('\n');
requireCheck(!/cdn\.jsdelivr\.net|storage\.googleapis\.com/.test(runtimeText), 'aucun CDN MediaPipe dans le runtime');
requireCheck(
  !runtimeText.includes(`vendor/mediapipe/0.10.14`) &&
    !runtimeText.includes(`vendor/mediapipe/0.10.14/`),
  'aucun chemin runtime vers MediaPipe 0.10.14'
);

const requiredShellAssets = [
  `./vendor/mediapipe/${VERSION}/vision_bundle.mjs`,
  `./vendor/mediapipe/${VERSION}/pose_landmarker_lite.task`,
  `./vendor/mediapipe/${VERSION}/wasm/vision_wasm_internal.js`,
  `./vendor/mediapipe/${VERSION}/wasm/vision_wasm_internal.wasm`,
  `./vendor/mediapipe/${VERSION}/wasm/vision_wasm_nosimd_internal.js`,
  `./vendor/mediapipe/${VERSION}/wasm/vision_wasm_nosimd_internal.wasm`
];
for (const asset of requiredShellAssets) {
  requireCheck(sw.includes(`'${asset}'`), `service worker précache ${asset}`);
}
requireCheck(
  !sw.includes(`'./vendor/mediapipe/${VERSION}/pose_landmarker_full.task'`),
  'service worker ne précache pas le modèle full optionnel'
);
requireCheck(
  swTemplate.includes(`'./vendor/mediapipe/${VERSION}/pose_landmarker_full.task'`) === false,
  'template du service worker ne précache pas le modèle full optionnel'
);

const buildCheck = spawnSync(process.execPath, ['build.js', '--check'], {
  cwd: ROOT,
  encoding: 'utf8'
});
if (buildCheck.status === 0) {
  pass('build.js --check réussit');
} else {
  fail(`build.js --check échoue${buildCheck.stderr ? ` : ${buildCheck.stderr.trim()}` : ''}`);
}

console.log('');
if (failures === 0) {
  console.log('Verdict technique MediaPipe : PASS');
  console.log('Validation humaine obligatoire : appareil réel, iOS Safari, Android Chrome et qualité du comptage.');
  process.exit(0);
}

console.error(`Verdict technique MediaPipe : BLOCKER (${failures} contrôle(s) en échec)`);
console.error('La validation humaine ne doit pas être considérée comme acquise.');
process.exit(1);
