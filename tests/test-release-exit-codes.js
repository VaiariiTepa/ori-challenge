/* ============================================================
   ORI-CHALLENGE — Test contrat de sortie des outils de livraison (L7)
   Exécution : node tests/test-release-exit-codes.js
   Les deux suites de fixtures de livraison doivent signaler un cas
   ignoré par le code 77 (validation incomplète pour run_py.py),
   jamais par un 0 qui le ferait passer pour une réussite.
   Python absent → test ignoré avec un message explicite (exit 0).
   ============================================================ */

import { spawnSync } from 'node:child_process';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

const PYTHON = ['python', 'python3'].find((cmd) => spawnSync(cmd, ['--version']).status === 0);

console.log('Test contrat de sortie — suites Python de livraison');

if (!PYTHON) {
  console.log('Python introuvable : test ignoré (contrat de sortie non vérifiable ici).');
} else {
  for (const script of ['test-release-field-tools.py', 'test-release-verification.py']) {
    const r = spawnSync(PYTHON, [`tests/${script}`], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    const out = `${r.stdout || ''}\n${r.stderr || ''}`;
    const skipped = Number(/skipped=(\d+)/.exec(out)?.[1] || 0);
    const ranOk = /\bOK\b/.test(out) && !out.includes('FAILED');
    const expected = !ranOk ? 1 : skipped > 0 ? 77 : 0;
    assert(`${script} : code ${r.status} conforme (attendu ${expected}, skipped=${skipped})`, r.status === expected, out.slice(-300));
  }
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
