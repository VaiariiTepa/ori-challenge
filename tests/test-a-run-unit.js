/* ============================================================
   ORI-CHALLENGE — Test LOT A (QUA-08) : tests/run-unit.js
   Exécution : node tests/test-a-run-unit.js
   Lance le runner sur des dossiers factices (os.tmpdir()) et vérifie :
     - découverte automatique des seuls fichiers test-*.js, ordre trié ;
     - agrégation des fichiers OK/FAIL et des assertions « RÉSULTAT » ;
     - sortie ≠ 0 en cas d'échec (exit code OU « M FAIL » > 0) ;
     - --bail arrête au premier échec ;
     - aucun test découvert = échec (pas de faux vert) ;
     - --lint-modules : `node --check` de tous les *.js d'un dossier.
   ============================================================ */

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

const RUNNER = join(dirname(fileURLToPath(import.meta.url)), 'run-unit.js');
const TMP = mkdtempSync(join(tmpdir(), 'ori-lotA-runner-'));

function dir(name, files) {
  const d = join(TMP, name);
  mkdirSync(d, { recursive: true });
  for (const [f, src] of Object.entries(files)) writeFileSync(join(d, f), src);
  return d;
}
function run(args) {
  const r = spawnSync(process.execPath, [RUNNER, ...args], { encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

const OK2 = "console.log('A-RAN'); console.log('RÉSULTAT : 2 OK, 0 FAIL');\n";
const OK1 = "console.log('B-RAN'); console.log('RÉSULTAT : 1 OK, 0 FAIL');\n";
const FAIL_EXIT = "console.log('C-RAN'); console.log('RÉSULTAT : 0 OK, 1 FAIL'); process.exit(1);\n";
const LATE = "console.log('D-RAN'); console.log('RÉSULTAT : 1 OK, 0 FAIL');\n";
const HELPER = "console.log('HELPER-RAN'); process.exit(1);\n";

console.log('\n=== Découverte et agrégation ===');
const okDir = dir('ok', { 'test-b.js': OK1, 'test-a.js': OK2, 'helper.js': HELPER, 'test-a.txt': HELPER });
const r1 = run(['--dir', okDir]);
assert('tous verts → exit 0', r1.code === 0, `code=${r1.code}\n${r1.out}`);
assert('ordre trié (test-a avant test-b)', r1.out.indexOf('A-RAN') >= 0 && r1.out.indexOf('A-RAN') < r1.out.indexOf('B-RAN'));
assert('fichiers hors motif test-*.js ignorés', !r1.out.includes('HELPER-RAN'));
assert('résumé : 2 fichiers OK, 0 FAIL', /RÉSULTAT : 2 OK, 0 FAIL/.test(r1.out), r1.out.split('\n').slice(-3).join(' | '));
assert('assertions agrégées : 3 OK, 0 FAIL', /assertions : 3 OK, 0 FAIL/.test(r1.out));

console.log('\n=== Échecs ===');
const failDir = dir('fail', { 'test-a.js': OK2, 'test-c.js': FAIL_EXIT, 'test-d.js': LATE });
const r2 = run(['--dir', failDir]);
assert('un échec → exit ≠ 0', r2.code !== 0 && r2.code !== null, `code=${r2.code}`);
assert('sans --bail, les fichiers suivants tournent', r2.out.includes('D-RAN'));
assert('résumé : 2 OK, 1 FAIL', /RÉSULTAT : 2 OK, 1 FAIL/.test(r2.out), r2.out.split('\n').slice(-4).join(' | '));
assert('le fichier en échec est nommé dans le bilan', /échecs : .*test-c\.js/.test(r2.out));

const r3 = run(['--dir', failDir, '--bail']);
assert('--bail → exit ≠ 0', r3.code !== 0);
assert('--bail → arrêt au premier échec', r3.out.includes('C-RAN') && !r3.out.includes('D-RAN'));

const liarDir = dir('liar', { 'test-x.js': "console.log('RÉSULTAT : 3 OK, 1 FAIL');\n" });
const r4 = run(['--dir', liarDir]);
assert('exit 0 mais « 1 FAIL » affiché → compté en échec', r4.code !== 0, `code=${r4.code}`);

const emptyDir = dir('empty', { 'helper.js': HELPER });
const r5 = run(['--dir', emptyDir]);
assert('aucun test découvert → exit ≠ 0', r5.code !== 0, `code=${r5.code}`);

console.log('\n=== --lint-modules ===');
const modsOk = dir('mods-ok', { 'a.js': 'export const a = 1;\n', 'b.js': 'export function b() { return 2; }\n' });
const r6 = run(['--lint-modules', '--modules-dir', modsOk]);
assert('modules valides → exit 0', r6.code === 0, `code=${r6.code}\n${r6.out}`);
assert('nombre de modules vérifiés affiché', /2 module\(s\)/.test(r6.out), r6.out);

const modsBad = dir('mods-bad', { 'a.js': 'export const a = 1;\n', 'bad.js': 'export const = ;\n' });
const r7 = run(['--lint-modules', '--modules-dir', modsBad]);
assert('module invalide → exit ≠ 0', r7.code !== 0, `code=${r7.code}`);
assert('module invalide nommé', r7.out.includes('bad.js'));

const r8 = run(['--lint-modules', '--modules-dir', dir('mods-empty', {})]);
assert('aucun module découvert → exit ≠ 0', r8.code !== 0);

rmSync(TMP, { recursive: true, force: true });

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed > 0) process.exit(1);
