#!/usr/bin/env node
/* ============================================================
   ORI-CHALLENGE — BUILD MINIMAL (P4)
   Génère depuis les sources :
     1. sw.js          — service worker avec CACHE = empreinte sha256 du
                         contenu des sources (fini le bump manuel « v25 ») et
                         une liste SHELL auto-découverte (fini le drift : un
                         module oublié = offline cassé).
     2. styles/app.css — bundle des 7 feuilles de style (7 requêtes → 1).
     3. index.html     — depuis index.template.html (modulepreload + version).

   Empreinte (QUA-01 / QUA-11) :
     - les fichiers TEXTE sont hachés après normalisation CRLF → LF : un
       checkout Windows (autocrlf) et un checkout Linux donnent le même nom
       de cache ; les binaires (wasm, task, png, woff2…) sont hachés bruts ;
     - la configuration du build (ordre CSS, shell statique, exclusions,
       version MediaPipe) fait partie de l'empreinte ;
     - toutes les sorties sont écrites en LF, de façon atomique (fichier
       temporaire + rename) : un build interrompu ne laisse jamais un sw.js
       ou un index.html tronqué.

   Usage :
     node build.js           → régénère sw.js + styles/app.css + index.html
     node build.js --check   → exit 1 si les artefacts sont périmés (CI)

   Importer ce module (tests) n'exécute PAS le build : seules les fonctions
   pures sont exportées ; `main()` ne tourne qu'en exécution directe.

   Zéro dépendance (Node 20+, crypto+fs uniquement) — la CI n'installe rien.
   ============================================================ */

import { createHash } from 'node:crypto';
import {
  readFileSync, writeFileSync, existsSync, readdirSync, renameSync, unlinkSync
} from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, extname, basename } from 'node:path';

const ROOT = dirname(fileURLToPath(import.meta.url));

/* ---------- 1. Configuration (fait partie de l'empreinte) ---------- */

// Ordre de concaténation des CSS = ordre historique des <link> d'index.html
// (design-system d'abord, features ensuite). Chaque feuille est autonome
// (aucun @import, aucune url() externe — seule url(#liquid-glitch) est un
// fragment SVG inline, donc la concaténation est sûre).
const CSS_ORDER = [
  'design-system.css', 'components.css', 'screens.css', 'animations.css',
  'feature2.css', 'feature5.css', 'feature6.css', 'ahi-flow.css'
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

// Configuration hachée avec le contenu : modifier une de ces listes change
// le nom du cache même si aucun fichier source n'a bougé.
export const BUILD_CONFIG = Object.freeze({
  cssOrder: CSS_ORDER,
  staticShell: STATIC_SHELL,
  shellExclude: SHELL_EXCLUDE,
  mpVersion: MP_VERSION
});

// Extensions traitées comme texte (fins de ligne normalisées avant hachage).
const TEXT_EXTENSIONS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.md']);

const INDEX_PLACEHOLDER = '__MODULE_PRELOAD__';
const VERSION_PLACEHOLDER = '__APP_VERSION__';

// Écriture atomique : tentatives de rename si le fichier cible est
// momentanément verrouillé (antivirus / Apache sous Windows).
const RENAME_ATTEMPTS = 5;
const RENAME_RETRY_DELAY_MS = 50;
const RENAME_RETRYABLE = new Set(['EPERM', 'EACCES', 'EBUSY']);

/* ---------- 2. Utilitaires purs (exportés pour les tests) ---------- */

export function normalizeEol(text) {
  return text.replace(/\r\n/g, '\n');
}

function isTextFile(rel) {
  return TEXT_EXTENSIONS.has(extname(rel).toLowerCase());
}

// Octets réellement hachés : texte normalisé en LF, binaires bruts.
export function bytesForHash(rel, buf) {
  if (!isTextFile(rel)) return buf;
  return Buffer.from(normalizeEol(buf.toString('utf8')), 'utf8');
}

// Liste les fichiers d'un dossier ; dossier absent → [] (jamais d'exception).
export function readdirSafe(p) {
  try {
    return readdirSync(p, { withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => d.name);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return [];
    throw error;
  }
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Écrit `content` dans un fichier temporaire voisin puis le renomme sur la
// cible (opération atomique sur un même volume).
export function writeFileAtomic(target, content) {
  const tmp = join(dirname(target), `.${basename(target)}.${process.pid}.tmp`);
  writeFileSync(tmp, content);
  for (let attempt = 1; ; attempt++) {
    try {
      renameSync(tmp, target);
      return;
    } catch (error) {
      if (!RENAME_RETRYABLE.has(error.code) || attempt >= RENAME_ATTEMPTS) {
        try { unlinkSync(tmp); } catch { /* temporaire déjà absent */ }
        throw error;
      }
      sleepSync(RENAME_RETRY_DELAY_MS);
    }
  }
}

/* ---------- 3. Empreinte du contenu ---------- */

function moduleFiles(root) {
  return readdirSafe(join(root, 'modules')).filter((f) => f.endsWith('.js')).sort();
}

// Fichiers sources couverts par l'empreinte (chemins relatifs, '/').
function listHashedFiles(root) {
  const files = [];
  for (const css of CSS_ORDER) files.push(`styles/${css}`);
  files.push('manifest.json', 'favicon.ico', 'sw.template.js', 'index.template.html');
  for (const f of moduleFiles(root)) files.push(`modules/${f}`);
  // MediaPipe vendored : le contenu des binaires fait partie de l'empreinte
  // (un bump vendor = nouvelle version de cache automatique).
  for (const f of readdirSafe(join(root, MP_DIR)).sort()) files.push(`${MP_DIR}/${f}`);
  for (const f of readdirSafe(join(root, MP_DIR, 'wasm')).sort()) files.push(`${MP_DIR}/wasm/${f}`);
  // Polices vendored + icônes : remplacer un woff2/PNG doit aussi invalider
  // le cache (même règle que vendor/).
  for (const f of readdirSafe(join(root, 'assets/fonts')).sort()) files.push(`assets/fonts/${f}`);
  for (const f of readdirSafe(join(root, 'assets/icons')).filter((f) => f.endsWith('.png')).sort()) {
    files.push(`assets/icons/${f}`);
  }
  return files;
}

// Hash du contenu (pas seulement des noms) : toute modification d'un fichier
// source change le hash → nouveau cache → purge des anciens à l'activation.
// `indexHtmlFinal` = index.html APRÈS injection (modulepreload, version) : le
// hash reflète le fichier réellement servi.
export function computeHash({ root, files, indexHtmlFinal, config }) {
  const hash = createHash('sha256');
  hash.update('build-config');
  hash.update(JSON.stringify(config));
  for (const rel of files) {
    const p = join(root, rel);
    if (!existsSync(p)) throw new Error(`[build] FICHIER MANQUANT : ${rel}`);
    hash.update(rel);
    hash.update(bytesForHash(rel, readFileSync(p)));
  }
  hash.update('index.html');
  hash.update(normalizeEol(indexHtmlFinal));
  return hash.digest('hex').slice(0, 10);
}

/* ---------- 4. SHELL auto-découverte ---------- */

function buildShell(root) {
  const shell = [...STATIC_SHELL];
  // Les 7 feuilles sources sont bundlées dans app.css : seule la feuille
  // générée est servie et précachée (7 requêtes → 1).
  shell.push('./styles/app.css');
  for (const f of moduleFiles(root)) shell.push(`./modules/${f}`);
  for (const f of readdirSafe(join(root, MP_DIR)).sort()) shell.push(`./${MP_DIR}/${f}`);
  for (const f of readdirSafe(join(root, MP_DIR, 'wasm')).sort()) shell.push(`./${MP_DIR}/wasm/${f}`);
  // Polices vendored + icônes PWA/OG : précachées pour un offline strict
  // (zéro requête réseau pour l'affichage, icônes dispo en mode avion).
  for (const f of readdirSafe(join(root, 'assets/fonts')).sort()) shell.push(`./assets/fonts/${f}`);
  for (const f of readdirSafe(join(root, 'assets/icons')).filter((f) => f.endsWith('.png')).sort()) {
    shell.push(`./assets/icons/${f}`);
  }
  const excluded = shell.filter((entry) => SHELL_EXCLUDE.includes(entry));
  const kept = [...new Set(shell)].filter((entry) => !SHELL_EXCLUDE.includes(entry));
  return { shell: kept, excluded };
}

/* ---------- 5. Bundle CSS ---------- */

function buildCssBundle(root) {
  const parts = [];
  for (const css of CSS_ORDER) {
    parts.push(`/* ===== ${css} (source) ===== */`);
    parts.push(readFileSync(join(root, 'styles', css), 'utf8').trim());
  }
  return parts.join('\n\n') + '\n';
}

/* ---------- 6. Fermeture transitive des imports (modulepreload) ---------- */

// Résout la fermeture transitive des imports relatifs depuis main.js : le
// navigateur télécharge les modules ESM en cascade (chaque module découvre
// ses imports APRÈS son propre fetch). <link rel="modulepreload"> au parse
// de l'HTML lance TOUS les fetch en parallèle dès le début → boot plus rapide
// sans bundler (P4 — alternative esbuild). Retourne les chemins './modules/x.js'.
function resolveModuleGraph(root) {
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
  visit(join(root, 'modules', 'main.js'));
  // Chemins relatifs pour le <link> (normalisés '/').
  return [...seen]
    .filter((p) => p.startsWith(join(root, 'modules')))
    .map((p) => './' + p.slice(root.length + 1).replace(/\\/g, '/'))
    .sort();
}

// Bloc <link rel="modulepreload"> inséré dans index.html juste avant le
// <script type="module">. Idempotent : dépend uniquement des sources.
function buildModulePreloadBlock(root) {
  const mods = resolveModuleGraph(root);
  const links = mods.map((m) => `  <link rel="modulepreload" href="${m}">`).join('\n');
  return `  <!-- Préchargement parallèle des modules ESM (généré par build.js) :\n       sans bundler, le navigateur découvrirait la cascade d'imports en\n       séquence ; modulepreload lance tous les fetch dès le parse de l'HTML. -->\n${links}`;
}

/* ---------- 7. Génération sw.js / index.html ---------- */

function buildSw(root, version, shell) {
  const tmpl = readFileSync(join(root, 'sw.template.js'), 'utf8');
  const entries = shell.map((a) => `  '${a}',`).join('\n');
  return tmpl
    .replace('__CACHE_NAME__', `ori-challenge-v${version}`)
    .replace('__SHELL_ENTRIES__', entries);
}

// index.html est généré depuis index.template.html (placeholders
// __MODULE_PRELOAD__ et __APP_VERSION__) : aucune manipulation regex fragile,
// le résultat ne dépend que des sources → strictement idempotent.
function buildIndexHtml(root, appVersion) {
  const preloadBlock = buildModulePreloadBlock(root);
  const tmpl = readFileSync(join(root, 'index.template.html'), 'utf8');
  if (!tmpl.includes(INDEX_PLACEHOLDER)) {
    throw new Error('[build] index.template.html : placeholder __MODULE_PRELOAD__ introuvable');
  }
  return tmpl
    .replace(INDEX_PLACEHOLDER, preloadBlock)
    .replaceAll(VERSION_PLACEHOLDER, appVersion);
}

// Construit tous les artefacts en mémoire (aucune écriture disque).
// Retourne { version, shell, excluded, artifacts } ; artefacts en LF.
export function buildAll(root) {
  // Version applicative lue depuis package.json (source unique de vérité).
  const appVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version || '0.0.0';
  const indexHtml = normalizeEol(buildIndexHtml(root, appVersion));
  // Le hash est calculé sur l'index.html FINAL (modulepreload inclus) — sinon
  // l'ordre build→hash→écriture rendrait le --check non idempotent.
  const version = computeHash({
    root, files: listHashedFiles(root), indexHtmlFinal: indexHtml, config: BUILD_CONFIG
  });
  const { shell, excluded } = buildShell(root);
  return {
    version,
    shell,
    excluded,
    artifacts: {
      'sw.js': normalizeEol(buildSw(root, version, shell)),
      'styles/app.css': normalizeEol(buildCssBundle(root)),
      'index.html': indexHtml
    }
  };
}

/* ---------- Exécution ---------- */

function main() {
  const check = process.argv.includes('--check');
  let result;
  try {
    result = buildAll(ROOT);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  const { version, shell, excluded, artifacts } = result;
  if (excluded.length) {
    console.log(`[build] hors précache (${excluded.length}) : ${excluded.join(', ')}`);
  }

  if (check) {
    let ok = true;
    for (const [rel, expected] of Object.entries(artifacts)) {
      const p = join(ROOT, rel);
      if (!existsSync(p)) {
        console.error(`[build:check] MANQUANT : ${rel} — lance « npm run build »`);
        ok = false;
        continue;
      }
      // Comparaison insensible aux fins de ligne (CRLF/LF) : un checkout git
      // avec autocrlf=true ne doit pas casser l'idempotence du check.
      if (normalizeEol(readFileSync(p, 'utf8')) !== expected) {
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
    writeFileAtomic(join(ROOT, rel), content);
    console.log(`[build] écrit ${rel} (${content.length} octets)`);
  }
  console.log(`[build] CACHE = ori-challenge-v${version} · SHELL = ${shell.length} assets · CSS ${CSS_ORDER.length} → 1`);
}

// Exécution directe uniquement (`node build.js`) — pas à l'import.
function isDirectRun() {
  if (!process.argv[1]) return false;
  const self = fileURLToPath(import.meta.url);
  const invoked = resolve(process.argv[1]);
  return process.platform === 'win32'
    ? self.toLowerCase() === invoked.toLowerCase()
    : self === invoked;
}

if (isDirectRun()) main();
