#!/usr/bin/env node
/* ============================================================
   ORI-CHALLENGE — CONCATÉNATION DU PROJET EN UN SEUL FICHIER
   ------------------------------------------------------------
   Produit un fichier texte unique contenant l'index et le
   contenu de tous les fichiers texte du projet. Sert à donner
   une vue d'ensemble complète à un lecteur (humain ou IA) sans
   avoir à ouvrir chaque fichier.

   Exécution :
     node tools/concat-project.js
     node tools/concat-project.js --out chemin/vers/fichier.txt
     node tools/concat-project.js --note "texte libre"

   Exclusions (volontaires) :
   - les binaires (.wasm, .task, .png, .woff2, .ico, .zip…), qui
     n'ont aucun sens en texte et pèsent des dizaines de Mo ;
     ils sont listés dans l'index avec la mention [binaire] ;
   - .git, node_modules, temp, output (brouillons et artefacts) ;
   - les dossiers non versionnés (.gitignore) : promo-video, .kilo,
     .superpowers, .hermes ;
   - tests/vendor (axe-core minifié, ~600 Ko sans intérêt) et les
     caches Python ;
   - les fichiers sensibles ou de sauvegarde (.env*, *.pem, *.key, *.bak).

   Le fichier généré n'est PAS versionné : temp/ est dans
   .gitignore. Seul ce script l'est, pour que la régénération
   soit reproductible.
   ============================================================ */

import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/* ---------- Configuration ---------- */

const DEFAULT_OUT = 'temp/ORI-CHALLENGE-ALL-FILES.txt';

// Dossiers jamais parcourus : nom simple (n'importe où) ou chemin relatif
// depuis la racine en '/' (ex. 'tests/vendor').
const SKIP_DIRS = new Set([
  '.git', 'node_modules', 'temp', 'output', '__pycache__',
  'tests/vendor', '.github', 'promo-video', '.kilo', '.superpowers', '.hermes'
]);

// Fichiers jamais lus (secrets potentiels, sauvegardes).
const SKIP_FILE = /^\.env|\.(pem|key|bak)$/i;

// Extensions binaires : listées dans l'index, jamais concaténées.
const BINARY_EXT = new Set([
  '.wasm', '.task', '.tflite', '.png', '.jpg', '.jpeg', '.gif',
  '.ico', '.woff', '.woff2', '.ttf', '.otf', '.zip', '.pdf',
  '.mp4', '.webm', '.mp3', '.ogg'
]);

// Extensions texte retenues. Tout autre type est ignoré.
const TEXT_EXT = new Set([
  '.js', '.mjs', '.cjs', '.json', '.html', '.css', '.md',
  '.py', '.txt', '.yml', '.yaml', '.htaccess', '.gitattributes',
  '.gitignore', '.cfg', '.ini', '.toml', '.sh'
]);

const SEP = '='.repeat(80);

/* ---------- Parcours ---------- */

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const relDir = join(dir, entry.name).slice(ROOT.length + 1).replace(/\\/g, '/');
      if (SKIP_DIRS.has(entry.name) || SKIP_DIRS.has(relDir)) continue;
      walk(join(dir, entry.name), acc);
      continue;
    }
    if (!entry.isFile() || SKIP_FILE.test(entry.name)) continue;
    const full = join(dir, entry.name);
    const rel = full.slice(ROOT.length + 1);
    const ext = rel.slice(rel.lastIndexOf('.')).toLowerCase();

    if (BINARY_EXT.has(ext)) { acc.push({ rel, binary: true }); continue; }
    if (!TEXT_EXT.has(ext) && !['.htaccess', '.gitattributes', '.gitignore', '.cfg', '.ini', '.toml'].includes(entry.name)) continue;

    // Garde-fou : un fichier texte de plus de 2 Mo est suspect (minifié).
    const size = statSync(full).size;
    if (size > 2 * 1024 * 1024) { acc.push({ rel, binary: true, note: `>${(size / 1024 / 1024).toFixed(1)} Mo` }); continue; }
    acc.push({ rel, binary: false });
  }
  return acc;
}

/* ---------- Argument ---------- */

function argValue(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

/* ---------- Génération ---------- */

const files = walk(ROOT).sort((a, b) => a.rel.localeCompare(b.rel, 'fr'));
const outPath = join(ROOT, argValue('--out', DEFAULT_OUT));
const note = argValue('--note', 'régénéré par tools/concat-project.js');

const parts = [];
parts.push(SEP);
parts.push('ORI-CHALLENGE — PROJET COMPLET CONCATÉNÉ');
parts.push(`Dernière régénération : ${note}`);
parts.push(SEP);
parts.push(`Total fichiers: ${files.length}`);
parts.push('');
parts.push('INDEX :');
parts.push('');

files.forEach((f, i) => {
  const num = String(i + 1).padStart(3, ' ');
  const suffix = f.binary ? (f.note ? `  [binaire — ${f.note}]` : '  [binaire]') : '';
  parts.push(`${num}. ${f.rel.replace(/\//g, sep)}${suffix}`);
});

parts.push('');
parts.push(SEP);
parts.push('');

const total = files.length;
files.forEach((f, i) => {
  const num = String(i + 1).padStart(3, ' ');
  const label = String(i + 1).padStart(String(total).length, ' ');
  parts.push('');
  parts.push(SEP);
  parts.push(`### FICHIER ${label}/${total} : ${f.rel.replace(/\//g, sep)}`);
  parts.push(SEP);
  parts.push('');
  if (f.binary) {
    parts.push(`[binaire exclu de la concaténation${f.note ? ` — ${f.note}` : ''}]`);
  } else {
    try {
      parts.push(readFileSync(join(ROOT, f.rel), 'utf8'));
    } catch (error) {
      parts.push(`[ERREUR LECTURE: ${error.message}]`);
    }
  }
  parts.push('');
  void num;
});

parts.push(SEP);
parts.push(`FIN — ${total} fichiers`);
parts.push(SEP);

const content = parts.join('\n') + '\n';
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, content, 'utf8');

const concat = files.filter((f) => !f.binary).length;
console.log(`[concat] ${outPath}`);
console.log(`[concat] ${total} fichiers indexés · ${concat} concaténés · ${total - concat} binaires exclus`);
console.log(`[concat] ${(Buffer.byteLength(content) / 1024 / 1024).toFixed(2)} Mo`);
