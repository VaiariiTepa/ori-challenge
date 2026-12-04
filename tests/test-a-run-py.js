/* ============================================================
   ORI-CHALLENGE — Test LOT A (QUA-08) : tests/run_py.py
   Exécution : node tests/test-a-run-py.js
   Lance le runner Python sur un dossier factice (os.tmpdir()) :
     - découverte automatique des *.py (hors _*.py) ;
     - classement statique / E2E (directive « # ori-test: » sinon
       présence de Playwright) ; arguments propres à un mode ;
     - agrégation et code de sortie ; aucun script = échec.
   Python absent → test ignoré avec un message explicite (exit 0).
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

const RUNNER = join(dirname(fileURLToPath(import.meta.url)), 'run_py.py');
const PYTHON = ['python', 'python3'].find((cmd) => spawnSync(cmd, ['--version']).status === 0);
if (!PYTHON) {
  console.log('Python introuvable : test ignoré (runner Python non vérifiable ici).');
  console.log('\nRÉSULTAT : 0 OK, 0 FAIL');
  process.exit(0);
}

const TMP = mkdtempSync(join(tmpdir(), 'ori-lotA-runpy-'));
function testsDir(name, files) {
  const d = join(TMP, name, 'tests');
  mkdirSync(d, { recursive: true });
  for (const [f, src] of Object.entries(files)) writeFileSync(join(d, f), src);
  return d;
}
function run(args) {
  const r = spawnSync(PYTHON, [RUNNER, ...args], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

const BASE_FILES = {
  's_ok.py': "print('S-OK')\n",
  'e_one.py': "# Navigateur requis.\n# from playwright.sync_api import sync_playwright\nprint('E-ONE')\n",
  'dual.py': "# ori-test: static\n# ori-test: e2e args=--browser\nimport sys\nprint('DUAL', 'BROWSER' if '--browser' in sys.argv else 'STATIC')\n",
  '_helper.py': "import sys\nprint('HELPER-RAN')\nsys.exit(1)\n"
};

console.log('\n=== Classement et exécution ===');
const okDir = testsDir('ok', BASE_FILES);
const s = run(['static', '--dir', okDir]);
assert('static vert → exit 0', s.code === 0, `code=${s.code}\n${s.out}`);
assert('static : script sans Playwright exécuté', s.out.includes('S-OK'));
assert('static : directive « static » exécutée sans argument', s.out.includes('DUAL STATIC'));
assert('static : script Playwright NON exécuté', !s.out.includes('E-ONE'));
assert('_helper.py ignoré', !s.out.includes('HELPER-RAN'));
assert('résumé static : 2 OK, 0 FAIL', /RÉSULTAT : 2 OK, 0 FAIL/.test(s.out), s.out.split('\n').slice(-3).join(' | '));

const e = run(['e2e', '--dir', okDir]);
assert('e2e : script Playwright exécuté', e.code === 0 && e.out.includes('E-ONE'), `code=${e.code}`);
assert('e2e : directive « e2e args=--browser » appliquée', e.out.includes('DUAL BROWSER'));
assert('e2e : script statique NON exécuté', !e.out.includes('S-OK'));

const all = run(['all', '--dir', okDir]);
assert('all : statiques puis E2E (4 exécutions)', all.code === 0 && /RÉSULTAT : 4 OK, 0 FAIL/.test(all.out), all.out.split('\n').slice(-3).join(' | '));

const list = run(['all', '--dir', okDir, '--list']);
assert('--list : classement affiché sans exécution', list.code === 0 && /e2e\s+e_one\.py/.test(list.out) && !list.out.includes('S-OK'), list.out);

console.log('\n=== Échecs ===');
const failDir = testsDir('fail', { ...BASE_FILES, 's_fail.py': "import sys\nprint('S-FAIL')\nsys.exit(3)\n" });
const f = run(['static', '--dir', failDir]);
assert('script en échec → exit ≠ 0', f.code !== 0 && f.code !== null, `code=${f.code}`);
assert('script en échec nommé dans le bilan', /échecs : .*s_fail\.py/.test(f.out), f.out.split('\n').slice(-3).join(' | '));

const empty = run(['static', '--dir', testsDir('empty', { '_helper.py': BASE_FILES['_helper.py'] })]);
assert('aucun script découvert → exit ≠ 0', empty.code !== 0);

const bad = run(['inconnu', '--dir', okDir]);
assert('catégorie inconnue → exit ≠ 0', bad.code !== 0);

const skipDir = testsDir('skip', { 'camera.py': "# ori-test: e2e\nimport sys\nprint('caméra indisponible')\nsys.exit(77)\n" });
const skipped = run(['e2e', '--dir', skipDir]);
assert('un parcours requis sauté ne compte pas comme passé', /0 OK, 0 FAIL, 1 SKIP/.test(skipped.out), skipped.out);
assert('un SKIP rend la validation globale incomplète', skipped.code === 1);

rmSync(TMP, { recursive: true, force: true });

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed > 0) process.exit(1);
