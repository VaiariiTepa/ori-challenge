/* ============================================================
   ORI-CHALLENGE — Test LOT A (QUA-01 / QUA-11) : build.js
   Exécution : node tests/test-a-build-hash.js
   Vérifie, sur un mini-projet factice construit dans os.tmpdir()
   (aucune écriture dans le dépôt), que :
     - le hash de contenu (nom du cache SW) est identique que les
       sources texte soient en CRLF ou en LF ;
     - les artefacts générés sont toujours en LF ;
     - les binaires sont hachés bruts (un octet modifié change le hash) ;
     - la configuration du build fait partie de l'empreinte ;
     - readdirSafe ne lève pas sur un dossier absent ;
     - un fichier source manquant lève une Error (pas de process.exit) ;
     - l'écriture atomique remplace le fichier sans laisser de temporaire ;
     - importer build.js ne déclenche PAS de build (aucun effet de bord).
   ============================================================ */

import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const realIndex = join(REPO, 'index.html');
const realSw = join(REPO, 'sw.js');
const mtimeBefore = [statSync(realIndex).mtimeMs, statSync(realSw).mtimeMs];

const build = await import('../build.js');
const {
  normalizeEol, bytesForHash, readdirSafe, computeHash, buildAll,
  writeFileAtomic, BUILD_CONFIG
} = build;

console.log('\n=== Import sans effet de bord ===');
assert('importer build.js ne réécrit ni index.html ni sw.js',
  statSync(realIndex).mtimeMs === mtimeBefore[0] && statSync(realSw).mtimeMs === mtimeBefore[1]);

/* ---------- Mini-projet factice ---------- */

const TMP = mkdtempSync(join(tmpdir(), 'ori-lotA-build-'));
// Octets binaires contenant volontairement une séquence CR LF.
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x0d, 0x0a, 0xff]);

const TEXT_FILES = {
  'package.json': '{\n  "name": "fixture",\n  "version": "9.9.9"\n}\n',
  'manifest.json': '{\n  "name": "Fixture"\n}\n',
  'sw.template.js': "const CACHE = '__CACHE_NAME__';\nconst SHELL = [\n__SHELL_ENTRIES__\n];\n",
  'index.template.html': '<!doctype html>\n<html>\n<head>\n__MODULE_PRELOAD__\n</head>\n<body>\n<p>v__APP_VERSION__</p>\n<script type="module" src="./modules/main.js"></script>\n</body>\n</html>\n',
  'modules/main.js': "import { a } from './a.js';\nconsole.info(a);\n",
  'modules/a.js': "export const a = 1;\n// ligne 2\n",
  'vendor/mediapipe/1.0.1/vision_bundle.mjs': 'export const v = 1;\n',
  'vendor/mediapipe/1.0.1/wasm/loader.js': 'self.x = 1;\n'
};
for (const css of BUILD_CONFIG.cssOrder) {
  TEXT_FILES[`styles/${css}`] = `/* ${css} */\n.a-${css.replace(/\W/g, '')} {\n  color: red;\n}\n`;
}
const BINARY_FILES = {
  'assets/icons/icon-192.png': PNG_BYTES,
  'vendor/mediapipe/1.0.1/wasm/fake.wasm': PNG_BYTES,
  'favicon.ico': PNG_BYTES
};

function makeFixture(name, eol, overrides = {}) {
  const root = join(TMP, name);
  const write = (rel, data) => {
    const p = join(root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, data);
  };
  for (const [rel, txt] of Object.entries(TEXT_FILES)) {
    write(rel, eol === 'crlf' ? txt.replace(/\n/g, '\r\n') : txt);
  }
  for (const [rel, bin] of Object.entries(BINARY_FILES)) write(rel, overrides[rel] ?? bin);
  // Volontairement : PAS de dossier assets/fonts (readdirSafe doit tolérer).
  return root;
}

console.log('\n=== Normalisation des fins de ligne ===');
assert('normalizeEol convertit CRLF en LF', normalizeEol('a\r\nb\r\n') === 'a\nb\n');
for (const ext of ['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.md']) {
  assert(`bytesForHash normalise ${ext}`,
    bytesForHash(`f${ext}`, Buffer.from('x\r\ny\r\n')).equals(Buffer.from('x\ny\n')));
}
for (const ext of ['.png', '.wasm', '.task', '.woff2', '.ico']) {
  assert(`bytesForHash laisse ${ext} brut`, bytesForHash(`f${ext}`, PNG_BYTES).equals(PNG_BYTES));
}

console.log('\n=== Hash indépendant des fins de ligne ===');
const lf = buildAll(makeFixture('lf', 'lf'));
const crlf = buildAll(makeFixture('crlf', 'crlf'));
assert('hash(CRLF) === hash(LF)', lf.version === crlf.version, `${lf.version} vs ${crlf.version}`);
assert('hash = 10 caractères hexadécimaux', /^[0-9a-f]{10}$/.test(lf.version), lf.version);
for (const rel of Object.keys(lf.artifacts)) {
  assert(`${rel} identique (CRLF vs LF)`, lf.artifacts[rel] === crlf.artifacts[rel]);
  assert(`${rel} écrit en LF (aucun \\r)`, !crlf.artifacts[rel].includes('\r'));
}
assert('sw.js porte le nom de cache haché', lf.artifacts['sw.js'].includes(`ori-challenge-v${lf.version}`));
assert('index.html : version applicative injectée', lf.artifacts['index.html'].includes('v9.9.9'));
const versionRoot = makeFixture('app-version', 'lf');
writeFileSync(join(versionRoot, 'package.json'), JSON.stringify({ name: 'fixture', version: '9.9.10' }));
const nextVersion = buildAll(versionRoot);
assert('changer la version du package change la version servie et le cache',
  nextVersion.artifacts['index.html'].includes('v9.9.10') && nextVersion.version !== lf.version);
assert('index.html : modulepreload de a.js injecté', lf.artifacts['index.html'].includes('href="./modules/a.js"'));
assert('dossier assets/fonts absent toléré (shell construit)', lf.shell.includes('./modules/main.js'));

console.log('\n=== Binaires bruts et contenu ===');
const pngAlt = Buffer.from(PNG_BYTES);
pngAlt[pngAlt.length - 1] = 0xfe;
const binChanged = buildAll(makeFixture('bin', 'lf', { 'assets/icons/icon-192.png': pngAlt }));
assert('un octet binaire modifié change le hash', binChanged.version !== lf.version);
const faviconChanged = buildAll(makeFixture('favicon', 'lf', { 'favicon.ico': pngAlt }));
assert('un changement isolé du favicon invalide aussi le cache', faviconChanged.version !== lf.version);
const pngLf = Buffer.from(PNG_BYTES.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
const binEol = buildAll(makeFixture('bin-eol', 'lf', { 'assets/icons/icon-192.png': pngLf }));
assert('binaire : CRLF→LF dans les octets change le hash (pas de normalisation)', binEol.version !== lf.version);

console.log('\n=== Configuration du build dans l\'empreinte (QUA-11) ===');
for (const key of ['cssOrder', 'staticShell', 'shellExclude', 'mpVersion']) {
  assert(`BUILD_CONFIG expose ${key}`, BUILD_CONFIG[key] !== undefined);
}
const root = join(TMP, 'lf');
const files = ['manifest.json', 'modules/a.js'];
const h1 = computeHash({ root, files, indexHtmlFinal: '<html></html>\n', config: { mpVersion: '1.0.1' } });
const h2 = computeHash({ root, files, indexHtmlFinal: '<html></html>\n', config: { mpVersion: '1.0.2' } });
const h3 = computeHash({ root, files, indexHtmlFinal: '<html></html>\r\n', config: { mpVersion: '1.0.1' } });
assert('config différente → hash différent', h1 !== h2);
assert('index.html final CRLF/LF → même hash', h1 === h3);

console.log('\n=== Robustesse (QUA-11) ===');
let threw = false;
let list;
try { list = readdirSafe(join(TMP, 'nexiste-pas')); } catch { threw = true; }
assert('readdirSafe(dossier absent) ne lève pas', !threw);
assert('readdirSafe(dossier absent) → []', Array.isArray(list) && list.length === 0);

let err = null;
try { computeHash({ root, files: ['absent.js'], indexHtmlFinal: '', config: {} }); } catch (e) { err = e; }
assert('fichier manquant → Error levée (pas de process.exit)', err instanceof Error && /MANQUANT/.test(err.message),
  String(err?.message));

const atomicDir = join(TMP, 'atomic');
mkdirSync(atomicDir, { recursive: true });
const target = join(atomicDir, 'out.txt');
writeFileSync(target, 'ancien contenu');
writeFileAtomic(target, 'nouveau\ncontenu\n');
assert('writeFileAtomic remplace le contenu', readFileSync(target, 'utf8') === 'nouveau\ncontenu\n');
assert('writeFileAtomic ne laisse aucun fichier temporaire',
  readdirSync(atomicDir).length === 1, readdirSync(atomicDir).join(', '));

rmSync(TMP, { recursive: true, force: true });

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed > 0) process.exit(1);
