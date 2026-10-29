/* ============================================================
   ORI-CHALLENGE — Test LOT A (QUA-03) : audits Python statiques
   Exécution : node tests/test-a-audits.js
   Lance tests/audit-exports.py et tests/audit-css.py sur des
   mini-projets factices (os.tmpdir()) et vérifie le code de sortie :
     - audit-exports : exit 1 si un import ne correspond à aucun export ;
       exports morts = informatifs (exit 0) ; import namespace toléré ;
     - audit-css : exit 1 si une classe utilisée n'est pas définie ou si
       une animation référence des @keyframes inexistantes ; classes
       mortes = informatives (exit 0).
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

const HERE = dirname(fileURLToPath(import.meta.url));
const PYTHON = ['python', 'python3'].find((cmd) => spawnSync(cmd, ['--version']).status === 0);
if (!PYTHON) {
  console.log('Python introuvable : test ignoré (audits Python non vérifiables ici).');
  console.log('\nRÉSULTAT : 0 OK, 0 FAIL');
  process.exit(0);
}

const TMP = mkdtempSync(join(tmpdir(), 'ori-lotA-audits-'));
function project(name, files) {
  const root = join(TMP, name);
  for (const [rel, src] of Object.entries(files)) {
    const p = join(root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, src);
  }
  return root;
}
function audit(script, cwd) {
  const r = spawnSync(PYTHON, [join(HERE, script)], { cwd, encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

console.log('\n=== audit-exports.py ===');
const A_JS = 'export const used = 1;\nexport const dead = 2;\n';
const e1 = audit('audit-exports.py', project('exp-ok', {
  'modules/a.js': A_JS,
  'modules/b.js': "import { used } from './a.js';\nconsole.info(used);\n",
  'modules/c.js': "import * as A from './a.js';\nconsole.info(A);\n"
}));
assert('propre (export mort informatif, namespace import) → exit 0', e1.code === 0, `code=${e1.code}\n${e1.out}`);
assert('export mort signalé', e1.out.includes('dead'));

const e2 = audit('audit-exports.py', project('exp-ko', {
  'modules/a.js': A_JS,
  'modules/b.js': "import { used, ghost } from './a.js';\nconsole.info(used, ghost);\n"
}));
assert('import sans export → exit 1', e2.code === 1, `code=${e2.code}\n${e2.out}`);
assert('import fantôme nommé', /b\.js: ghost/.test(e2.out));

console.log('\n=== audit-css.py ===');
const CSS_OK = [
  '/* animation : commentaire ignoré */',
  '.used { animation: fadeA 1s var(--ease, ease-in) 40ms both; }',
  '.used2 { animation-name: fadeB; animation: none; }',
  '.dead { color: red; }',
  '@keyframes fadeA { from { opacity: 0; } to { opacity: 1; } }',
  '@keyframes fadeB { from { opacity: 0; } to { opacity: 1; } }'
].join('\n');
const HTML_OK = '<div class="used used2"></div>\n';
const c1 = audit('audit-css.py', project('css-ok', {
  'styles/s.css': CSS_OK, 'index.html': HTML_OK, 'modules/m.js': 'export const m = 1;\n'
}));
assert('classe morte seule → exit 0', c1.code === 0, `code=${c1.code}\n${c1.out}`);
assert('classe morte signalée (informatif)', c1.out.includes('dead'));

const c2 = audit('audit-css.py', project('css-class', {
  'styles/s.css': CSS_OK, 'index.html': '<div class="used used2 ghost-class"></div>\n', 'modules/m.js': ''
}));
assert('classe utilisée non définie → exit 1', c2.code === 1, `code=${c2.code}\n${c2.out}`);
assert('classe non définie nommée', c2.out.includes('ghost-class'));

const c3 = audit('audit-css.py', project('css-kf', {
  'styles/s.css': CSS_OK + '\n.used3 { animation: ghostAnim 1s cubic-bezier(0.1, 0.2, 0.3, 1) infinite; }\n',
  'index.html': '<div class="used used2 used3"></div>\n', 'modules/m.js': ''
}));
assert('animation vers @keyframes absentes → exit 1', c3.code === 1, `code=${c3.code}\n${c3.out}`);
assert('keyframes manquantes nommées', c3.out.includes('ghostAnim'));

const c4 = audit('audit-css.py', project('css-kf-name', {
  'styles/s.css': CSS_OK + '\n.used3 { animation-name: ghost2; }\n',
  'index.html': '<div class="used used2 used3"></div>\n', 'modules/m.js': ''
}));
assert('animation-name vers @keyframes absentes → exit 1', c4.code === 1 && c4.out.includes('ghost2'), `code=${c4.code}`);

rmSync(TMP, { recursive: true, force: true });

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed > 0) process.exit(1);
