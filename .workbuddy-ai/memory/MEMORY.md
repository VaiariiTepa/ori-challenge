# MEMORY.md — ORI-CHALLENGE (notes long terme, partagées entre agents)

> Dossier volontairement **versionné** : Vaiarii souhaite que tout agent
> (WorkBuddy, Hermes, autre) puisse lire et compléter ces traces de travail.
> Journal du jour : `YYYY-MM-DD.md` dans ce même dossier. **Ne rien supprimer.**

## Le projet

PWA vanilla JS (ES modules, aucun framework) de comptage de mouvements de danse
tahitienne (fa'arapu = rotation des hanches) par vision par ordinateur, 100 %
local. 3 modes : Challenge, Rythmé, Fun. ~11 500 lignes dans `modules/`.

Flux : `index.html` → `modules/main.js` → `router.js` → modes → caméra →
MediaPipe → comptage → résultat + replay vidéo.

## Documents de référence

**Documents d'état (font foi) :**
- **`docs/AUDIT-CAMERA-POSE.md`** — audit du pipeline caméra + MediaPipe
  (2026-08-28). **À lire avant toute modification de `video.js`,
  `transform.js`, `modes.js` ou des boucles de calibration.** Son §0 porte
  l'encart de statut qui fait foi ; son §7 bis dit explicitement ce qui reste.
- **`docs/OFFLINE-STATUS.md`** — statut offline réel, à jour de P2-6.
- **`vendor/README.md`** — version MediaPipe courante, sha256, procédure de
  mise à jour.

**Documents d'ARCHIVE (portent un bandeau, ne pas s'en servir pour décider
d'un travail à faire) :** `docs/AUDIT-CLOSURE.md`, `docs/AUDIT-CODE-REEL.md`,
`docs/CHANGELOG-FIXES.md`, `docs/progress.md`,
`docs/CODE-DOCUMENTATION-DELTA.md`. Ils décrivent des états passés (MediaPipe
0.10.14, cache « v25 » manuel) conservés pour la traçabilité.

**Spécification :** `docs/ROADMAP.md` (cahier des charges initial).

> ⚠️ **Toujours vérifier l'encart de statut du §0 de AUDIT-CAMERA-POSE avant
> d'entreprendre quoi que ce soit.** Un plan déjà exécuté y est marqué
> APPLIQUÉ, et les documents d'archive peuvent encore le décrire à faire.

## Pièges d'architecture (appris à la dure)

1. **Trois repères de coordonnées, jamais réconciliés.** C'est le défaut
   structuel principal.
   - repère **source** (`0..1` de la frame caméra) : MediaPipe, `buildSignal()`,
     `estimateLightLevel()` ;
   - repère **boîte écran** (9:16) : `drawSkeleton()`, canvas overlay ;
   - repère **visible** (intersection) : **calculé nulle part**.
   Avec `object-fit: cover`, 18 à 40 % de la largeur sont rognés, alors que
   `inFrame` accepte `x ∈ ]0.03, 0.97[`. Conséquence : le guidage utilisateur
   porte sur une zone invisible.
2. **`cameraFit` = `COVER` par défaut et jamais recalculé.** `applyCameraFit()`
   n'est appelé qu'à 3 endroits ; aucun listener `loadedmetadata` / `resize` /
   `orientationchange`. Un fit erroné reste toute la session.
3. **Entrées réseau MediaPipe (doc officielle) : détecteur 224×224, landmarker
   256×256.** Un sujet à 35 % de la hauteur d'une source 720×1280 ne fait plus
   que ~78 px → `visibility` s'effondre. Toujours raisonner en pixels, pas
   seulement en coordonnées normalisées.
4. **Ne pas réécrire le cœur algorithmique** : OneEuro, détrend passe-bande
   2–12 Hz, hystérésis, médiane/MAD de `summarizeCalibrationCycles()`,
   scheduler 24 Hz, worker + ImageBitmap. Il est sain et validé.
5. **Ne pas « corriger »** l'angle face/dos : `deg = atan2(|z23−z24|, |x23−x24|)`
   sur les **worldLandmarks** (mètres, origine au milieu des hanches) est
   sémantiquement correct, seuil `deg ≤ 35` cohérent.

## Outils

- **`tools/camera-geom.js`** — `node tools/camera-geom.js`. Calcule le rognage
  réel pour chaque combinaison source × boîte écran. À relancer après toute
  modification de `resolveCameraFit()`, `computeVideoTransform()` ou du CSS de
  la boîte 9:16.
- **`tools/concat-project.js`** — `node tools/concat-project.js [--out f]
  [--note "…"]`. Régénère `temp/ORI-CHALLENGE-ALL-FILES.txt`, la vue complète
  du projet en un seul fichier (index + contenu de chaque fichier texte).
  Les binaires sont listés mais jamais concaténés. Le fichier généré reste
  dans `temp/` (gitignoré) ; seul le script est versionné.
- `build.js` — génère `index.html`, `sw.js`, `styles/app.css` depuis les
  templates. **Ne pas éditer les fichiers générés**, ils sont écrasés.
- `temp/` (gitignoré) = brouillon. Rien d'important ne doit y rester.

## Conventions

- **Langue : tout en français** (réponses, docs, commentaires, messages de
  commit, notes). Le code reste en anglais (identifiants, noms de fichiers).
- Messages de commit : `type(scope): description en français`, minuscule, sans
  point final. Types observés : `feat`, `fix`, `docs`, `chore`.
- Fins de ligne **LF obligatoires** (`.gitattributes` : `* text=auto eol=lf`).
  Un checkout en CRLF casse l'idempotence de `build.js` sur `sw.js`/`index.html`.
- **Aucun remote git configuré** sur ce dépôt : les commits sont locaux, rien
  n'est jamais poussé.
- Dossiers ignorés : `.hermes/`, `temp/`, `output/`, `*.zip`, `node_modules/`.
  `.workbuddy-ai/` est **versionné** (voir l'avertissement en tête de fichier).

## ⚠️ INTERDIT : `git stash` sur ce dépôt

**Ne jamais lancer `git stash` ici.** Vérifié le 2026-08-28 à 21:18 : la
commande a déclenché un `gc` interne, et le shim FS de l'environnement a envoyé
à la corbeille les packs, les objets loose et des refs **avant** que
l'opération n'échoue. Résultat : HEAD invalide, plus aucun objet, tout
l'historique inaccessible.

Le dépôt a été récupéré intégralement depuis la corbeille Windows (voir le
journal du 2026-08-28 et `temp/restore-git.py`). Mais ne prends pas ce risque :

- Pour annuler des modifications de travail : `git diff > temp/mon-patch.diff`
  puis `git checkout -- <fichiers>`, ou simplement ne rien faire et committer
  séparément.
- Pour changer de branche avec un arbre sale : committer d'abord (aucun remote,
  rien n'est poussé, un commit de travail est sans conséquence).
- Autres commandes à éviter sans sauvegarde préalable : `git gc`,
  `git prune`, `git reflog expire`, `git reset --hard`.

## État au 2026-08-28 (fin de session)

Audit caméra livré, **causes C1 à C5 toutes corrigées**.

| Correctif | Commit | Contenu |
|---|---|---|
| P0-3 | `488c074` | `resolveCameraFit()` → `CONTAIN` si dimensions inconnues ; `recomputeFit()` + écouteurs `loadedmetadata` / `resize` / `orientationchange` **au niveau du module** |
| P0-2 | `488c074` | `resizeMode: 'none'`, préférence `720×1280`, **aucun `aspectRatio`** |
| P0-1 | `ae5201b` | `visibleSourceRect()` + `currentVisibleView()` ; `buildSignal(lm, wlm, view)` ; lumière sur la zone visible ; propagé dans les 3 modes |
| P1-4 | `ae5201b` | `bodyFrac` / `bodyPx`, seuil `MIN_BODY_PX = 260`, message « Rapproche-toi », badge 📏 |
| P1-5 | `ae5201b` | `tuneExposure()` : exposition continue + compensation, sous `mean < 60` |
| §6 | `fda8f2a` | `modules/camera-debug.js`, actif via `?debug=camera` |
| P2-6 | `2e21336` | `tasks-vision` 0.10.14 → **1.0.1** + modèle `full` à la demande |

**MediaPipe : version courante 1.0.1** (`vendor/mediapipe/1.0.1/`).
L'API `PoseLandmarker` est strictement identique entre 0.10.14 et 1.0.1
(vérifié par comparaison des `vision.d.ts`). Le modèle `lite`, lui, n'a pas
changé : sha256 identique. Procédure de mise à jour complète dans
`vendor/README.md`.

À savoir avant toute re-vendorisation : **les fichiers
`wasm/vision_wasm_module_internal.{js,wasm}` (~11,8 Mo) sont inutiles.**
`FilesetResolver` ne les charge que si l'on appelle `forVisionTasks(path, true)`.
Le projet passe un seul argument → seuls `vision_wasm_internal.*` (SIMD) et
`vision_wasm_nosimd_internal.*` (repli) sont requis.

**Modèle : `lite` par défaut, `full` optionnel** (`settings.poseModel`).
Le `full` (9,4 Mo) est exclu du précache par `SHELL_EXCLUDE` dans `build.js` et
mis en cache à son premier chargement. Changer de modèle émet
`ori-pose-model-changed`, écouté par `modes.js`.

**Points de vigilance pour l'agent suivant :**

- `visibleSourceRect()` **calcule son propre transform** : ne pas lui en passer
  un tout fait, sinon un `fit` divergent de la CSS réintroduit la divergence.
- `buildSignal(lm, wlm, view)` — `view` absent = comportement historique sur la
  source entière. Ne pas supprimer ce repli, il garantit la non-régression.
- Le style du debug overlay va dans `styles/feature2.css` (**source**), jamais
  dans `styles/app.css` qui est généré par `build.js`.
- **Relancer `node build.js`** après tout changement dans `modules/` : le shell
  précaché par `sw.js` est à 57 assets, sinon le mode hors ligne sert l'ancien
  module.

**Reste à faire :**

1. Validation sur appareil réel (iOS Safari, Android Chrome) avec
   `?debug=camera`. Les six causes sont traitées dans le code ; rien n'a été
   vérifié en navigateur.
2. Supprimer `vendor/mediapipe/0.10.14/` (24,8 Mo) une fois la migration
   validée. Conservé pour l'instant : un retour arrière ne coûte qu'un
   changement de constante (`MP_VERSION` dans `build.js` + les deux imports).
3. `tests/test-stoprec.js` échoue sur une erreur d'infrastructure du shim
   (`node-brokered-fs-shim.cjs`, `instanceof is not callable`) au **chargement
   du module**, avant d'atteindre le code de l'application. Préexistant.

Dette technique identifiée : `@mediapipe/tasks-vision` pinné en **0.10.14** alors
que npm publie **1.0.1**. Migration = chantier séparé (re-vendoriser bundle ESM
+ WASM SIMD/nosimd + `.task`, mettre à jour sha256 et empreintes de `sw.js`,
sinon le mode hors ligne casse).

## À l'attention de l'agent suivant

Avant de modifier quoi que ce soit dans `modules/video.js`,
`modules/transform.js` ou `modules/modes.js`, lis
`docs/AUDIT-CAMERA-POSE.md` §3 et §5. Les P0 sont indépendants les uns des
autres et chacun est réversible. Complète ce fichier et le journal du jour à la
fin de ta session.
