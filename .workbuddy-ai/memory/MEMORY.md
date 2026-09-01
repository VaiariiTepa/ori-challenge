# MEMORY.md — ORI-CHALLENGE (notes long terme, partagées entre agents)

> Dossier **versionné** : tout agent (WorkBuddy, Hermes, autre) doit pouvoir lire
> et compléter ces traces. Journal du jour : `YYYY-MM-DD.md` dans ce dossier.
> **Ne rien supprimer.**

## Le projet

PWA vanilla JS (ES modules, sans framework) qui compte les mouvements de danse
tahitienne (fa'arapu = rotation des hanches) par vision par ordinateur, 100 %
local. 3 modes : Challenge, Rythmé, Fun. ~11 500 lignes dans `modules/`.

Flux : `index.html` → `main.js` → `router.js` → modes → caméra → MediaPipe →
comptage → résultat + replay vidéo.

## Documents

**Font foi (état courant) :**
- `docs/AUDIT-CAMERA-POSE.md` — audit caméra + MediaPipe. **Lire son §0 (encart
  de statut) avant toute modification de `video.js`, `transform.js`, `modes.js`
  ou des boucles de calibration.** §7 bis et §8 = ce qui reste.
- `docs/OFFLINE-STATUS.md` — statut hors ligne réel.
- `docs/REVUE-LOGIQUE-2026-08-31.md` — revue de logique (analyse statique, sans
  appareil). Complète l'audit : ce qu'une liste d'anomalies fermées ne peut pas
  voir. Contient le trou de couverture du `Counter` et les défauts trouvés à la
  lecture. **Lire avant toute reprise du comptage ou de la calibration.**
- `vendor/README.md` — version MediaPipe, sha256, procédure de mise à jour.

**ARCHIVE (portent un bandeau — ne jamais s'en servir pour décider d'un travail
à faire) :** `docs/AUDIT-CLOSURE.md`, `docs/AUDIT-CODE-REEL.md`,
`docs/CHANGELOG-FIXES.md`, `docs/progress.md`, `docs/CODE-DOCUMENTATION-DELTA.md`.

**Spécification :** `docs/ROADMAP.md`.

## Pièges d'architecture

1. **Trois repères de coordonnées.** source (`0..1` frame brute) = MediaPipe,
   `buildSignal()`, lumière ; boîte écran (9:16) = `drawSkeleton()` ; visible
   (intersection) = `visibleSourceRect()`. Toujours préciser lequel.
2. **Entrées réseau MediaPipe** : détecteur 224×224, landmarker 256×256. Raisonner
   en **pixels**, pas seulement en coordonnées normalisées.
3. **Ne pas réécrire le cœur algorithmique** : OneEuro, détrend passe-bande
   2–12 Hz, hystérésis, médiane/MAD de `summarizeCalibrationCycles()`, scheduler
   24 Hz, worker + ImageBitmap. Il est sain et validé.
4. **Ne pas « corriger »** l'angle face/dos : `atan2(|z23−z24|, |x23−x24|)` sur
   les **worldLandmarks** (mètres) est sémantiquement correct, seuil 35° cohérent.
5. `visibleSourceRect()` **calcule son propre transform** : ne pas lui en passer
   un tout fait.
6. `buildSignal(lm, wlm, view)` — `view` absent = repli historique sur la source
   entière. Ne pas supprimer ce repli (garde-fou de non-régression).

## Outils

- `node tools/camera-geom.js` — rognage réel source × boîte écran. À relancer
  après tout changement de `resolveCameraFit()`, `computeVideoTransform()` ou du
  CSS de la boîte 9:16.
- `node tools/concat-project.js [--out f] [--note "…"]` — vue complète du projet
  en un fichier (`temp/`, gitignoré).
- `node build.js` — génère `index.html`, `sw.js`, `styles/app.css`. **Ne jamais
  éditer les fichiers générés.** À relancer après tout changement dans
  `modules/`, sinon le SW sert l'ancien module hors ligne.
- Style du debug overlay → `styles/feature2.css` (source), pas `styles/app.css`.
- `temp/` (gitignoré) = brouillon.

## Conventions

- **Tout en français** (réponses, docs, commentaires, commits). Code en anglais.
- Commits : `type(scope): description en français`, minuscule, sans point final.
- **LF obligatoires** (`.gitattributes`). Un checkout CRLF casse l'idempotence de
  `build.js`.
- **Aucun remote git** : commits locaux, rien n'est poussé.
- Ignorés : `.hermes/`, `temp/`, `output/`, `*.zip`, `node_modules/`.
  `.workbuddy-ai/` est versionné.

## ⚠️ INTERDIT : `git stash` (et `gc` / `prune` / `reset --hard`)

Vérifié le 2026-08-28 : `git stash` a déclenché un `gc`, et le shim FS a envoyé
packs + objets loose + refs à la corbeille **avant** l'échec → historique
inaccessible. Récupéré depuis la corbeille (`temp/restore-git.py`), mais ne pas
retenter. Pour annuler du travail : `git diff > temp/x.diff` puis
`git checkout -- <fichiers>`, ou committer (aucun remote).

## État

- **MediaPipe 1.0.1** (`vendor/mediapipe/1.0.1/`). API `PoseLandmarker`
  identique à 0.10.14. Inutiles : `wasm/vision_wasm_module_internal.*` (~11,8 Mo)
  — `FilesetResolver` ne les charge qu'avec `forVisionTasks(path, true)`.
- **Modèle `lite` par défaut, `full` optionnel** (`settings.poseModel`, 9,4 Mo,
  exclu du précache par `SHELL_EXCLUDE`). Changement → événement
  `ori-pose-model-changed` écouté par `modes.js`.
- Audit caméra : causes C1–C5 corrigées (2026-08-28/29, commits `488c074`,
  `ae5201b`, `fda8f2a`, `2e21336`, `a38c53b`, `e69b14e`). C6 = dette volontaire.
- `tests/test-stoprec.js` échoue sur une erreur d'infra du shim FS
  (`instanceof is not callable`) au **chargement** du module, avant le code
  applicatif. Préexistant.
- **Revue de logique 2026-08-31 — correctifs appliqués le jour même**
  (commits `4fa838b` code + `3547117` synchro documentaire) :
  P1-1 fermé (`challenge.js` → `isLightOk` + `checks.light = true` si mesure
  indisponible), P1-2 instrumenté (`Counter.rejected` dans `metrics()` et
  `?debug=camera`), trou de couverture comblé (`tests/test-counter-synth.js`,
  18 assertions — P1-3 non confirmé : 0 double comptage sur 12 configurations
  harmoniques ; P2-4 quantifié : 1er comptage ~460 ms à 3 Hz, −3 % sur 12 s).
  Docs actives resynchronisées (AUDIT-CAMERA-POSE, ROADMAP, PLAN-REFONTE,
  SECURITY-STATUS, RESOURCE-LIFECYCLE, OFFLINE-STATUS) + concat régénéré
  (`temp/ORI-CHALLENGE-ALL-FILES.txt`, 3,44 Mo). Cache SW courant :
  `ori-challenge-v5c95bb66ea`.
- **`Counter` est exportée** (`export class Counter` dans `modes.js`) : classe
  pure, utilisée par le banc synthétique. Ne pas la rendre dépendante de l'app.

## Reste à faire

1. Validation sur appareil réel (iOS Safari, Android Chrome) via `?debug=camera`.
2. Supprimer `vendor/mediapipe/0.10.14/` (24,8 Mo) une fois la migration validée.
   Retour arrière = une constante `MP_VERSION` dans `build.js` + deux imports.
3. Fusion des trois boucles de tick (P3-7 de la revue — cause racine de la
   divergence P1-1) + P2-5 (`MIN_BODY_PX`), P3-8 (`prewarmModel`) : ouvert,
   non bloquant. Voir `docs/REVUE-LOGIQUE-2026-08-31.md` §encart « Reste ouvert ».
