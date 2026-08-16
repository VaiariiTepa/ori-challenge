#!/usr/bin/env node
/* ============================================================
   ORI-CHALLENGE — BUILD MINIMAL (P4)
   Génère depuis les sources :
     1. sw.js        — service worker avec CACHE = empreinte sha256 du contenu
                       des sources (fini le bump manuel « v25 ») et une liste
                       SHELL auto-découverte (fini le drift : un module oublié
                       = offline cassé, cf. session-core.js/move-types.js).
     2. styles/app.css — bundle des 7 feuilles de style (7 requêtes → 1).

   ⚠️ Le build ne modifie PAS index.html (idempotence) : la bascule
      « 7 <link> → 1 <link styles/app.css » est faite une seule fois, à la
      main, dans le fichier source. Le hash couvre donc index.html stable.

   Usage :
     node build.js           → régénère sw.js + styles/app.css
     node build.js --check   → exit 1 si les artefacts sont périmés (CI)

   Zéro dépendance (Node 20+, crypto+fs uniquement) — la CI n'installe rien.
   ============================================================ */

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)));
const CHECK = process.argv.includes('--check');

/* ---------- 1. Découverte des sources ---------- */

// Ordre de concaténation des CSS = ordre historique des <link> d'index.html
// (design-system d'abord, features ensuite). Chaque feuille est autonome
// (aucun @import, aucune url() externe — seule url(#liquid-glitch) est un
// fragment SVG inline, donc la concaténation est sûre).
const CSS_ORDER = [
  'design-system.css', 'components.css', 'screens.css', 'animations.css',
  'feature2.css', 'feature5.css', 'feature6.css'
];

// Assets racine précachés (hors CSS/modules/vendor, découverts séparément).
const STATIC_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './favicon.ico'
];

function readdirSafe(p) {
  return readdirSync(p, { withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => d.name);
}

/* ---------- 2. Empreinte du contenu ---------- */

// Hash du contenu (pas des noms) : toute modification d'un fichier source
// change le hash → nouveau cache → purge des anciens à l'activation.
// On hash aussi le template SW : une logique modifiée invalide le cache.
function contentHash() {
  const hash = createHash('sha256');
  const files = [];
  for (const css of CSS_ORDER) files.push(`styles/${css}`);
  files.push('index.html', 'manifest.json', 'sw.template.js');
  for (const f of readdirSafe(join(ROOT, 'modules')).filter((f) => f.endsWith('.js')).sort()) {
    files.push(`modules/${f}`);
  }
  // MediaPipe vendored : le contenu des binaires fait partie de l'empreinte
  // (un bump vendor = nouvelle version de cache automatique).
  const wasmDir = join(ROOT, 'vendor/mediapipe/0.10.14');
  for (const f of readdirSafe(wasmDir).sort()) files.push(`vendor/mediapipe/0.10.14/${f}`);
  const wasmSub = join(wasmDir, 'wasm');
  for (const f of readdirSafe(wasmSub).sort()) files.push(`vendor/mediapipe/0.10.14/wasm/${f}`);

  for (const rel of files) {
    const p = join(ROOT, rel);
    if (!existsSync(p)) {
      console.error(`[build] FICHIER MANQUANT : ${rel}`);
      process.exit(1);
    }
    hash.update(rel);
    hash.update(readFileSync(p));
  }
  return hash.digest('hex').slice(0, 10);
}

/* ---------- 3. SHELL auto-découverte ---------- */

function buildShell() {
  const shell = [...STATIC_SHELL];
  // Les 7 feuilles sources sont bundlées dans app.css : seule la feuille
  // générée est servie et précachée (7 requêtes → 1).
  shell.push('./styles/app.css');
  for (const f of readdirSafe(join(ROOT, 'modules')).filter((f) => f.endsWith('.js')).sort()) {
    shell.push(`./modules/${f}`);
  }
  const wasmDir = join(ROOT, 'vendor/mediapipe/0.10.14');
  for (const f of readdirSafe(wasmDir).sort()) shell.push(`./vendor/mediapipe/0.10.14/${f}`);
  for (const f of readdirSafe(join(wasmDir, 'wasm')).sort()) shell.push(`./vendor/mediapipe/0.10.14/wasm/${f}`);
  return [...new Set(shell)];
}

/* ---------- 4. Bundle CSS ---------- */

function buildCssBundle() {
  const parts = [];
  for (const css of CSS_ORDER) {
    parts.push(`/* ===== ${css} (source) ===== */`);
    parts.push(readFileSync(join(ROOT, 'styles', css), 'utf8').trim());
  }
  return parts.join('\n\n') + '\n';
}

/* ---------- 5. Génération sw.js ---------- */

function buildSw(version, shell) {
  const tmpl = readFileSync(join(ROOT, 'sw.template.js'), 'utf8');
  const entries = shell.map((a) => `  '${a}',`).join('\n');
  return tmpl
    .replace('__CACHE_NAME__', `ori-challenge-v${version}`)
    .replace('__SHELL_ENTRIES__', entries);
}

/* ---------- Exécution ---------- */

const version = contentHash();
const shell = buildShell();
const sw = buildSw(version, shell);
const cssBundle = buildCssBundle();

const artifacts = {
  'sw.js': sw,
  'styles/app.css': cssBundle
};

if (CHECK) {
  let ok = true;
  for (const [rel, expected] of Object.entries(artifacts)) {
    const p = join(ROOT, rel);
    if (!existsSync(p)) {
      console.error(`[build:check] MANQUANT : ${rel} — lance « npm run build »`);
      ok = false;
      continue;
    }
    const current = readFileSync(p, 'utf8');
    if (current !== expected) {
      console.error(`[build:check] PÉRIMÉ : ${rel} — lance « npm run build »`);
      ok = false;
    }
  }
  if (ok) {
    console.log(`[build:check] OK — cache ori-challenge-v${version}, ${shell.length} assets shell, ${CSS_ORDER.length} CSS bundlés.`);
    process.exit(0);
  }
  process.exit(1);
}

for (const [rel, content] of Object.entries(artifacts)) {
  writeFileSync(join(ROOT, rel), content);
  console.log(`[build] écrit ${rel} (${content.length} octets)`);
}
console.log(`[build] CACHE = ori-challenge-v${version} · SHELL = ${shell.length} assets · CSS 7 → 1`);
