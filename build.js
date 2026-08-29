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

// Version applicative lue depuis package.json (source unique de vérité).
const APP_VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version || '0.0.0';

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

// Version MediaPipe vendorisée (source unique de vérité côté build).
// À garder alignée sur modules/modes.js et modules/pose-worker.js.
const MP_VERSION = '1.0.1';
const MP_DIR = `vendor/mediapipe/${MP_VERSION}`;

// Présents sur le serveur mais VOLONTAIREMENT HORS du précache : ils
// alourdiraient le premier lancement (~9 Mo) pour un usage minoritaire. Ils
// sont servis depuis la même origine (pas de CDN) et mis en cache par le
// service worker lors de leur premier chargement, donc l'offline reste réel
// après activation. Voir docs/AUDIT-CAMERA-POSE.md §P2-6.
const SHELL_EXCLUDE = [`./${MP_DIR}/pose_landmarker_full.task`];

function readdirSafe(p) {
  return readdirSync(p, { withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => d.name);
}

/* ---------- 2. Empreinte du contenu ---------- */

// Hash du contenu (pas des noms) : toute modification d'un fichier source
// change le hash → nouveau cache → purge des anciens à l'activation.
// On hash aussi le template SW : une logique modifiée invalide le cache.
// `indexHtmlFinal` (optionnel) = index.html APRÈS injection modulepreload :
// le hash doit refléter le fichier réellement servi, pas l'état pré-injection.
function contentHash(indexHtmlFinal) {
  const hash = createHash('sha256');
  const files = [];
  for (const css of CSS_ORDER) files.push(`styles/${css}`);
  files.push('manifest.json', 'sw.template.js', 'index.template.html');
  for (const f of readdirSafe(join(ROOT, 'modules')).filter((f) => f.endsWith('.js')).sort()) {
    files.push(`modules/${f}`);
  }
  // MediaPipe vendored : le contenu des binaires fait partie de l'empreinte
  // (un bump vendor = nouvelle version de cache automatique).
  const wasmDir = join(ROOT, MP_DIR);
  for (const f of readdirSafe(wasmDir).sort()) files.push(`${MP_DIR}/${f}`);
  const wasmSub = join(wasmDir, 'wasm');
  for (const f of readdirSafe(wasmSub).sort()) files.push(`${MP_DIR}/wasm/${f}`);
  // Polices vendored + icônes : remplacer un woff2/PNG doit aussi invalider
  // le cache (même règle que vendor/).
  for (const f of readdirSafe(join(ROOT, 'assets/fonts')).sort()) files.push(`assets/fonts/${f}`);
  for (const f of readdirSafe(join(ROOT, 'assets/icons')).filter((f) => f.endsWith('.png')).sort()) {
    files.push(`assets/icons/${f}`);
  }

  for (const rel of files) {
    const p = join(ROOT, rel);
    if (!existsSync(p)) {
      console.error(`[build] FICHIER MANQUANT : ${rel}`);
      process.exit(1);
    }
    hash.update(rel);
    hash.update(readFileSync(p));
  }
  // index.html : on hache le contenu FINAL (avec modulepreload injecté) si
  // fourni, sinon celui sur disque — garantit l'idempotence du --check.
  hash.update('index.html');
  hash.update(indexHtmlFinal ?? readFileSync(join(ROOT, 'index.html')));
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
  const wasmDir = join(ROOT, MP_DIR);
  for (const f of readdirSafe(wasmDir).sort()) shell.push(`./${MP_DIR}/${f}`);
  for (const f of readdirSafe(join(wasmDir, 'wasm')).sort()) shell.push(`./${MP_DIR}/wasm/${f}`);
  // Polices vendored + icônes PWA/OG : précachées pour un offline strict
  // (zéro requête réseau pour l'affichage, icônes dispo en mode avion).
  for (const f of readdirSafe(join(ROOT, 'assets/fonts')).sort()) shell.push(`./assets/fonts/${f}`);
  for (const f of readdirSafe(join(ROOT, 'assets/icons')).filter((f) => f.endsWith('.png')).sort()) {
    shell.push(`./assets/icons/${f}`);
  }
  const excluded = shell.filter((entry) => SHELL_EXCLUDE.includes(entry));
  if (excluded.length) {
    console.log(`[build] hors précache (${excluded.length}) : ${excluded.join(', ')}`);
  }
  return [...new Set(shell)].filter((entry) => !SHELL_EXCLUDE.includes(entry));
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

/* ---------- 5. Fermeture transitive des imports (modulepreload) ---------- */

// Résout la fermeture transitive des imports relatifs depuis main.js : le
// navigateur télécharge les modules ESM en cascade (chaque module découvre
// ses imports APRÈS son propre fetch). <link rel="modulepreload"> au parse
// de l'HTML lance TOUS les fetch en parallèle dès le début → boot plus rapide
// sans bundler (P4 — alternative esbuild). Retourne les chemins './modules/x.js'.
function resolveModuleGraph() {
  const seen = new Set();
  const visit = (modPath) => {
    const src = readFileSync(modPath, 'utf8');
    for (const m of src.matchAll(/from '(\.\/[^']+)'/g)) {
      const imp = m[1].replace(/^\/\//, '/');
      const p = join(dirname(modPath), imp);
      if (p.endsWith('.js') && !seen.has(p)) {
        seen.add(p);
        visit(p);
      }
    }
  };
  visit(join(ROOT, 'modules', 'main.js'));
  // Chemins relatifs pour le <link> (normalisés '/').
  return [...seen]
    .filter((p) => p.startsWith(join(ROOT, 'modules')))
    .map((p) => './' + p.slice(ROOT.length + 1).replace(/\\/g, '/'))
    .sort();
}

// Bloc <link rel="modulepreload"> inséré dans index.html juste avant le
// <script type="module">. Idempotent : dépend uniquement des sources.
function buildModulePreloadBlock() {
  const mods = resolveModuleGraph();
  const links = mods.map((m) => `  <link rel="modulepreload" href="${m}">`).join('\n');
  return `  <!-- Préchargement parallèle des modules ESM (généré par build.js) :\n       sans bundler, le navigateur découvrirait la cascade d'imports en\n       séquence ; modulepreload lance tous les fetch dès le parse de l'HTML. -->\n${links}`;
}

/* ---------- 6. Génération sw.js ---------- */

function buildSw(version, shell) {
  const tmpl = readFileSync(join(ROOT, 'sw.template.js'), 'utf8');
  const entries = shell.map((a) => `  '${a}',`).join('\n');
  return tmpl
    .replace('__CACHE_NAME__', `ori-challenge-v${version}`)
    .replace('__SHELL_ENTRIES__', entries);
}

/* ---------- Exécution ---------- */

// index.html est généré depuis index.template.html (placeholder
// __MODULE_PRELOAD__) : aucune manipulation regex fragile, le résultat ne
// dépend que des sources → strictement idempotent.
const INDEX_PLACEHOLDER = '__MODULE_PRELOAD__';
const VERSION_PLACEHOLDER = '__APP_VERSION__';
function buildIndexHtml() {
  const preloadBlock = buildModulePreloadBlock();
  const tmpl = readFileSync(join(ROOT, 'index.template.html'), 'utf8');
  if (!tmpl.includes(INDEX_PLACEHOLDER)) {
    throw new Error('[build] index.template.html : placeholder __MODULE_PRELOAD__ introuvable');
  }
  return tmpl
    .replace(INDEX_PLACEHOLDER, preloadBlock)
    .replace(new RegExp(VERSION_PLACEHOLDER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), APP_VERSION);
}
const indexHtml = buildIndexHtml();

// Le hash est calculé sur l'index.html FINAL (modulepreload inclus) — sinon
// l'ordre build→hash→écriture rendrait le --check non idempotent.
const version = contentHash(indexHtml);
const shell = buildShell();
const sw = buildSw(version, shell);
const cssBundle = buildCssBundle();

const artifacts = {
  'sw.js': sw,
  'styles/app.css': cssBundle,
  'index.html': indexHtml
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
    // Comparaison insensible aux fins de ligne (CRLF/LF) : un checkout git
    // avec autocrlf=true ne doit pas casser l'idempotence du check. Le build
    // écrit en LF, mais le diff git peut avoir introduit des CRLF.
    const norm = (s) => s.replace(/\r\n/g, '\n');
    if (norm(current) !== norm(expected)) {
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
