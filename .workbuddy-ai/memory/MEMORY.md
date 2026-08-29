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

- **`docs/AUDIT-CAMERA-POSE.md`** — audit du pipeline caméra + MediaPipe
  (2026-08-28). **À lire avant toute modification de `video.js`,
  `transform.js`, `modes.js` ou des boucles de calibration.** Contient le
  diagnostic chiffré du bug « caméra portrait trop zoomée » et le plan P0/P1.
- `docs/AUDIT-CODE-REEL.md` — cartographie générale et matrice d'anomalies.
- `docs/ROADMAP.md`, `docs/AUDIT-CLOSURE.md` — avancement fonctionnel.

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

## État au 2026-08-28

Audit caméra livré et commité. **Aucun correctif P0/P1 appliqué** — en attente
de validation de Vaiarii. Correctifs prêts, détaillés dans
`docs/AUDIT-CAMERA-POSE.md` §5 : P0-3 recalcul du fit (30 min) → P0-2 contraintes
portrait + `resizeMode: 'none'` (1 h) → P0-1 `visibleSourceRect()` (2-3 h) →
instrumentation (1 h) → P1-4 taille du corps + P1-5 exposition (2 h).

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
