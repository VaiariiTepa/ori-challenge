#!/usr/bin/env node
/* ============================================================
   ORI-CHALLENGE — Runner des tests unitaires Node (QUA-08)
   ------------------------------------------------------------
   Découvre automatiquement les fichiers de test : plus aucune liste
   codée en dur dans package.json (un test ajouté est exécuté d'office).

   Usage :
     node tests/run-unit.js                  → exécute tests/test-*.js (ordre trié)
     node tests/run-unit.js --bail           → s'arrête au premier échec
     node tests/run-unit.js --dir <dossier>  → autre dossier de tests
     node tests/run-unit.js --lint-modules   → `node --check` de modules/*.js
     node tests/run-unit.js --lint-modules --modules-dir <dossier>

   Un fichier est en échec si son code de sortie est ≠ 0, s'il dépasse le
   délai, OU si sa dernière ligne « RÉSULTAT : N OK, M FAIL » a M > 0.
   Aucun fichier découvert = échec (pas de faux vert).
   Zéro dépendance (Node 20+).
   ============================================================ */

import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_TEST_DIR = HERE;
const DEFAULT_MODULES_DIR = join(HERE, '..', 'modules');
const TEST_FILE_PATTERN = /^test-.+\.js$/;
const MODULE_FILE_PATTERN = /\.js$/;
// Délai maximal par fichier de test (les plus longs prennent quelques secondes).
const TEST_TIMEOUT_MS = 5 * 60 * 1000;
const RESULT_LINE = /R[ÉE]SULTAT\s*:\s*(\d+)\s*OK,\s*(\d+)\s*FAIL/g;

function argValue(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function listFiles(dir, pattern) {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isFile() && pattern.test(d.name))
      .map((d) => d.name)
      .sort();
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

// Dernière ligne « RÉSULTAT : N OK, M FAIL » d'une sortie (null si absente).
function parseResult(output) {
  let last = null;
  for (const m of output.matchAll(RESULT_LINE)) last = { ok: Number(m[1]), fail: Number(m[2]) };
  return last;
}

// Exécute un fichier avec Node : sortie relayée en direct ET capturée.
function runNodeFile(file) {
  return new Promise((resolvePromise) => {
    const child = spawn(process.execPath, [file], { cwd: join(HERE, '..'), stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, TEST_TIMEOUT_MS);
    const relay = (stream, sink) => stream.on('data', (chunk) => {
      output += chunk.toString('utf8');
      sink.write(chunk);
    });
    relay(child.stdout, process.stdout);
    relay(child.stderr, process.stderr);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolvePromise({ code, output, timedOut });
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      resolvePromise({ code: null, output: `${output}\n${error.message}`, timedOut });
    });
  });
}

async function runTests() {
  const dir = resolve(argValue('--dir', DEFAULT_TEST_DIR));
  const bail = process.argv.includes('--bail');
  const files = listFiles(dir, TEST_FILE_PATTERN);
  if (!files.length) {
    console.error(`[run-unit] aucun fichier test-*.js dans ${dir}`);
    return 1;
  }
  console.log(`[run-unit] ${files.length} fichier(s) de test dans ${dir}`);

  const okFiles = [];
  const failFiles = [];
  let assertOk = 0;
  let assertFail = 0;
  for (const name of files) {
    console.log(`\n────── ${name} ──────`);
    const { code, output, timedOut } = await runNodeFile(join(dir, name));
    const result = parseResult(output);
    if (result) { assertOk += result.ok; assertFail += result.fail; }
    const failedFile = timedOut || code !== 0 || (result && result.fail > 0);
    if (failedFile) {
      const why = timedOut ? `délai dépassé (${TEST_TIMEOUT_MS} ms)` : `code ${code}`;
      failFiles.push(`${name} (${why})`);
      console.log(`[run-unit] ✗ ${name} — ${why}`);
      if (bail) break;
    } else {
      okFiles.push(name);
    }
  }

  console.log('\n══════════════════════════════════════');
  if (failFiles.length) console.log(`[run-unit] échecs : ${failFiles.join(', ')}`);
  console.log(`RÉSULTAT : ${okFiles.length} OK, ${failFiles.length} FAIL (fichiers de test) — assertions : ${assertOk} OK, ${assertFail} FAIL`);
  return failFiles.length ? 1 : 0;
}

function lintModules() {
  const dir = resolve(argValue('--modules-dir', DEFAULT_MODULES_DIR));
  const files = listFiles(dir, MODULE_FILE_PATTERN);
  if (!files.length) {
    console.error(`[lint-modules] aucun module *.js dans ${dir}`);
    return 1;
  }
  const bad = [];
  for (const name of files) {
    // Source passée sur stdin avec --input-type=module : vérification ESM
    // explicite. `node --check fichier.js` hors portée "type": "module"
    // laisse passer certaines erreurs de syntaxe (détection CJS/ESM de Node).
    const r = spawnSync(process.execPath, ['--input-type=module', '--check'], {
      input: readFileSync(join(dir, name)), encoding: 'utf8'
    });
    if (r.status !== 0) {
      bad.push(name);
      console.error(`[lint-modules] ✗ ${name}\n${(r.stderr || r.stdout || '').trim()}`);
    }
  }
  console.log(`[lint-modules] ${files.length} module(s) vérifié(s), ${bad.length} en erreur${bad.length ? ` : ${bad.join(', ')}` : ''}`);
  return bad.length ? 1 : 0;
}

// exitCode (et non process.exit) : laisse les sorties en tube se vider.
process.exitCode = process.argv.includes('--lint-modules') ? lintModules() : await runTests();
