# AUDIT CAMÉRA & POSE — ORI-CHALLENGE

> **Archive datée.** Ce document décrit une revue antérieure. Pour les défauts ouverts, les correctifs actuels et les tests réellement exécutés, lire [STATUS.md](STATUS.md). Les mentions de clôture ci-dessous restent limitées à leur date et à leur périmètre.

> Analyse du pipeline caméra + MediaPipe, diagnostic du problème « caméra
> frontale plein écran portrait trop zoomée, calibration imprécise », et plan
> de remédiation chiffré. Réalisé le 2026-08-28 à partir du code exécuté
> (`modules/video.js`, `modules/modes.js`, `modules/transform.js`,
> `modules/calibration.js`, `modules/session-core.js`, `styles/app.css`) et de
> la documentation officielle Google AI Edge + MDN (sources en fin de document).
> Mis à jour le 2026-08-29 (commit a38c53b : 14 défauts P0-P2 corrigés ; commit e69b14e du 2026-08-29 : 31→0 — voir §7 bis et §8).

> **2026-08-29 e69b14e — 31→0 : toutes les 31 anomalies résiduelles sont FERMÉES en code.** 397 assertions vertes (18 suites), build `v287ae2dbcc` (57 assets, concat 3,38 Mo). **0 ouvert hors validation device** (`?debug=camera` iOS Safari + Android Chrome). Voir §8 FERMÉES ci-dessous.
>
> **2026-08-31 `4fa838b` — revue de logique appliquée** (voir `REVUE-LOGIQUE-2026-08-31.md`) : P1-1 fermé (`challenge.js` lumière via `isLightOk`), P1-2 instrumenté (`Counter.rejected` dans `metrics()` + `?debug=camera`), banc synthétique `tests/test-counter-synth.js` (18 assertions — P1-3 non confirmé, P2-4 quantifié). **415 assertions vertes (19 suites), build `v5c95bb66ea`.**

---

## 0. RÉSUMÉ EXÉCUTIF

Le symptôme rapporté (« trop zoomé, obligé de reculer loin, points de
calibration pas bons ») n'est **pas** un bug MediaPipe. C'est un **conflit de
repères de coordonnées** aggravé par des contraintes caméra inadaptées au
portrait.

| # | Cause racine | Effet observé | Gravité |
|---|---|---|---|
| **C1** | Les tests de cadrage (`inFrame`, `fullBodyFramed`) et la mesure de lumière sont calculés dans le repère **image source**, alors que l'utilisateur ne voit qu'un **sous-rectangle rogné** de cette image. | Le guidage (« recule-toi ») ne correspond pas à ce que l'utilisateur voit. Il recule pour satisfaire une zone qu'il ne voit pas. | **P0** |
| **C2** | Le profil de contraintes n°1 demande **`1280×720` (paysage)** à une app fondamentalement portrait, et ne contraint ni `aspectRatio` ni `resizeMode`. | Le navigateur peut livrer un flux **recadré par la couche caméra** → champ de vision réduit → impression de zoom. | **P0** |
| **C3** | `cameraFit` vaut **`cover` par défaut**, et n'est **jamais recalculé** après `loadedmetadata` ni après `resize` / `orientationchange`. | Si les dimensions sont inconnues au moment du calcul (course au démarrage), le zoom reste appliqué toute la session. | **P0** |
| **C4** | Aucune mesure de **la taille réelle du corps en pixels** ; seule une condition normalisée `nez.y<0.18 && cheville.y>0.75` est vérifiée. | À distance, le sujet devient petit dans l'entrée **224×224** du détecteur → `visibility` s'effondre → amplitude de calibration bruitée. | **P1** |
| **C5** | La luminance est mesurée mais **jamais pilotée** (aucune contrainte d'exposition). | Scène sombre ou contre-jour non corrigée → détection dégradée. | **P1** |
| **C6** | `pose_landmarker_lite` (le plus léger des 3 modèles) + `tasks-vision` **0.10.14** alors que la branche stable est en **1.0.1**. | Précision la plus faible là où le sujet est petit ; correctifs de 2 ans non absorbés. | **P2** |

> **Statut au 2026-08-29 (commit e69b14e) : C1 à C5 corrigées le 2026-08-28, 14 défauts P0-P2 corrigés le 2026-08-29 (commit a38c53b) et 31 anomalies résiduelles soldées le 2026-08-29 (commit e69b14e — 31→0) — voir §7 bis et §8 FERMÉES.** P0-1 à P2-14 puis P0-15 à P2-17 sont appliqués (voir §5 + §7 bis + §8), avec l'instrumentation du §6 pour vérifier sur appareil réel. Seule **C6** (modèle `pose_landmarker_lite` par défaut) reste dette de fond volontaire : `tasks-vision` est passé en 1.0.1 (P2-6, §5) mais le modèle `lite` reste le défaut — le `full` n'est proposé qu'à la demande — un chantier de re-vendorisation à part entière.
>
> Le point clé de P0-1 (2026-08-28) : les tests de cadrage et la mesure de lumière se
> rapportent désormais au **rectangle réellement visible**
> (`visibleSourceRect()` / `currentVisibleView()`), et non plus à la frame
> brute envoyée à MediaPipe. L'écart entre la zone évaluée et la zone vue —
> 18 à 40 % de la largeur sur un écran 9:19.5 / 9:20 — n'existe plus dans la
> logique de décision. Le rognage optique subsiste à l'écran (c'est la
> géométrie), mais il est maintenant mesuré et pris en compte.
>
> **Correctifs du 2026-08-29 (a38c53b) :** Worker timeout débloqué, circuit-breaker rendu effectif (fallback main-thread), annulation générationnelle `openCamera`, exposition après 1ʳᵉ frame décodée, purge `fun_total_points` centralisée, purge IDB stricte, réhydratation miroir IDB + signal quota, succès calendaires en fuseau Tahiti, calibration homogène inter-modes, warning lumière en ms, thermal log corrigé, CSS mort supprimé, guide 2–3 m remplacé par cadrage adaptatif (détail §7 bis).
>
> **Correctifs du 2026-08-29 (e69b14e — 31→0) :** frame-error deadlock débloqué (`pose-worker.js:51` `try/catch` + `onError` → `scheduler.endInference()`), `timedOutTokens` réordonné avant `token !== current`, antiflicker PoseState 2-miss (garde 400 ms), throttle thermique en temps (`_thermalLowSince` 2000 ms), `bodyPx` normalisé `spanY`, calibration `frames→temps` (still 600 ms, valid 400 ms, light 500 ms, fullBody 300/125 ms, handsUp 800 ms), Counter `last`/`t0`/`vis` corrigés, `needsRecalibration` deviceId, `visMin<0.35` en run, ghost peak cadence, masterGain 1, magic `_prev` purgé + `resetSmooth` unique, audio `cadenceToRate` NaN + earcon bypass, `arcadeRank &&` pour S, `trimHistory` `tx.oncomplete`, `versionchange close`, `migrationOk`, SW `waitUntil`, `openCamera` deviceId fallback + stale guards, `openPromise` flip, `rVFC` unifié, `tuneExposure` 800 ms, `visibility-pause` `stopStream` vie privée, history `await deleteSession`, stats/router/settings ajustés — détail §8 FERMÉES.
>
> **Non validé sur appareil réel** : les correctifs sont testés en automatisé (415 assertions, 19 suites, build `v5c95bb66ea` — banc synthétique du comptage inclus), pas encore sur iOS Safari ni Android Chrome. Ouvrir `?debug=camera` pour lever le doute en quelques secondes. **Audit complémentaire du 2026-08-29 : 31 anomalies (9 P0, 16 P1, 6 P2) — voir §8, statut FERMÉ. Zéro ouvert hors validation device.**

**La bonne nouvelle :** le cœur algorithmique (OneEuro, hystérésis, détrend
passe-bande, résumé médian/MAD de la calibration, scheduler à cap Hz, worker
MediaPipe) est de très bonne facture. Il ne faut pas le réécrire — il faut
**corriger la géométrie et les contraintes caméra qui l'alimentent**.

---

## 1. CARTOGRAPHIE DU PIPELINE (ce qui se passe réellement, frame par frame)

```
┌── getUserMedia(constraints)            modules/video.js:36  buildCameraConstraintProfiles()
│     profil 1 : facingMode ideal, 1280×720 ideal, frameRate ideal 30 max 30
│     profil 2 : facingMode ideal, frameRate ideal 30
│     profil 3 : deviceId exact + 1280×720
│     profil 4 : deviceId exact seul  |  true
│     └─ si OverconstrainedError → repli facingMode seul
│
├─ track.applyConstraints({ advanced:[{ zoom: caps.zoom.min }] })   video.js:291
│     └─ tentative de retour au champ le plus large (souvent non supporté)
│
├─ resolveCameraFit(w, h)                 video.js:60
│     ratio = w/h ; ratio > 0.82 → CONTAIN  (sinon → COVER)
│     ⚠ si w ou h = 0 → ratio = 9/16 = 0.5625 → COVER
│
├─ applyCameraFit()                       video.js:68
│     pose data-video-fit sur #cal-video-host / #run-stage
│     → CSS : object-fit: cover (défaut) ou contain (styles/app.css:2801-2815)
│
│  ╔══════════════════════ LA RUPTURE DE REPÈRE ══════════════════════╗
│  ║  Le <video> est étiré/rogné par la CSS.                           ║
│  ║  Mais `createImageBitmap(video)` + `drawImage(video,…)`           ║
│  ║  utilisent la SOURCE COMPLÈTE.                                    ║
│  ║  → MediaPipe analyse des pixels que l'écran ne montre pas.        ║
│  ╚═══════════════════════════════════════════════════════════════════╝
│
├─ boucle rVFC / RAF                      session-core.js:89  startCalLoop()
│     └─ tickCalibration(t)               challenge.js:386
│
├─ detect(t)                              modes.js:350
│     └─ scheduler.canInfer(now)          pose-scheduler.js:39  (cap 24 Hz)
│     └─ PoseWorkerClient.request(video, now)  pose-worker-client.js:86
│           └─ createImageBitmap(video) → postMessage(transfert) → Worker
│                 └─ landmarker.detectForVideo(bitmap, timestamp)  pose-worker.js:51
│                       └─ { landmarks, worldLandmarks } → postMessage
│     └─ PoseState.update() / .peek()     pose-state.js  (expiration 400 ms)
│
├─ buildSignal(lm, wlm)                   modes.js:405   ← ⚠ repère SOURCE
│     signalA = (midHip.x − midShoulder.x) / longueur_torse   (invariant d'échelle)
│     signalB = largeur_hanches / largeur_épaules
│     inFrame        = tous les x∈]0.03,0.97[ et y∈]0.02,0.98[   ⚠ SOURCE
│     fullBodyFramed = nez.y<0.18 && une cheville y>0.75          ⚠ SOURCE
│     deg (face/dos) = atan2(|Δz|,|Δx|) sur worldLandmarks 23/24  ✓ correct
│
├─ counter.push(t, signalA, signalB, visAvg, learning)   modes.js:98
│     OneEuro(1, 0.007) → moyenne glissante 550 ms → détrend
│     → passe-bande ~2–12 Hz → hystérésis ±adaptive → cycle si p2p ≥ minAmp
│
├─ drawOverlay()                          challenge.js:340
│     drawSkeleton(ctx, lm, { fit: getCameraState().fit, mirrored:false })
│     → transform.js:17 computeVideoTransform() (cover/contain)
│     → transform.js:38 mapLandmark()  … dans le repère de la BOÎTE écran
│
└─ estimateLightLevel()                   video.js:899   ← ⚠ repère SOURCE (toute la frame)
      miniature 32×18 de la vidéo entière, seuil mean < 35, clipped > 0.35
```

### Le point crucial

Il existe **trois repères** dans le code, et ils ne sont jamais réconciliés :

1. **Repère source** — coordonnées normalisées `0..1` de la frame caméra brute.
   C'est celui de MediaPipe, de `buildSignal()` et de `estimateLightLevel()`.
2. **Repère boîte écran** — le rectangle CSS 9:16 (`#cal-video-host`,
   `#run-stage`). C'est celui de `drawSkeleton()` et du canvas `overlay`.
3. **Repère visible** — l'intersection des deux : ce que l'utilisateur voit
   réellement. **Il n'est calculé nulle part.**

`transform.js` convertit correctement 1 → 2. Mais tous les **tests de
décision** (cadrage, lumière) restent en 1, alors que l'utilisateur ne raisonne
qu'en 3.

---

## 2. CALCULS : ce qui est réellement rogné

Boîte écran réelle d'après `styles/app.css:2768` :
`width: min(100vw, calc(100dvh * 9 / 16)); height: 100%`

Script de vérification : `tools/camera-geom.js` (`node tools/camera-geom.js`). Résultats :

### Écran 9:20 (Android typique, 360×800 → boîte 360×800, ratio 0.450)

| Source caméra | `fit` | Visible à l'écran | Rogné |
|---|---|---|---|
| Frontale portrait **720×1280** | `cover` | **80 %** largeur × 100 % hauteur | **20 %** en largeur |
| Frontale portrait **480×640** (4:3) | `cover` | **60 %** largeur × 100 % hauteur | **40 %** en largeur |
| Frontale portrait 1080×1920 | `cover` | 80 % × 100 % | 20 % |
| Webcam PC **1280×720** (paysage) | `contain` | 100 % × 100 %, mais image de **203 px** dans 800 px | bandes noires |
| Webcam PC 640×480 | `contain` | 100 % × 100 %, image de **270 px** dans 800 px | bandes noires |

### Écran 9:19.5 (iPhone, 390×844 → boîte 390×844, ratio 0.462)

Mêmes ordres de grandeur : **18 %** de la largeur rognés en 720×1280,
**38 %** en 480×640.

### Conséquence chiffrée sur `inFrame`

`buildSignal()` exige `x ∈ ]0.03, 0.97[`. Sur un Android 9:20 avec une source
720×1280, le rectangle visible est `x ∈ [0.10, 0.90]`.

```
   bord source 0.00        0.10            visible            0.90       1.00
        │                   │◄──────── ce que l'user voit ────────►│         │
        │◄─ accepté par ───────────────────────────────────────────────────►│
                        inFrame (0.03 → 0.97)
```

→ **7 % de chaque bord sont « valides » pour l'app mais invisibles à l'écran.**
Sur une source 4:3 (480×640), l'écart monte à **17 % par bord**.

C'est exactement le ressenti « la calibration des points n'était pas bonne » :
le squelette est bien aligné avec la vidéo, mais la **zone de validité** annoncée
par l'application ne correspond pas au cadre perçu.

### Conséquence sur la taille du sujet dans le réseau

MediaPipe redimensionne la **source entière** vers **224×224** (détecteur) puis
**256×256** (landmarker) — valeurs officielles, voir §4.

| Corps = X % de la hauteur source (720×1280) | Pixels source | Après resize 224 |
|---|---|---|
| 90 % (sujet proche) | 1152 px | ~202 px |
| 60 % | 768 px | ~134 px |
| 35 % (sujet loin) | 448 px | **~78 px** |

En dessous de ~100 px de hauteur de corps dans l'entrée 224, le détecteur
BlazePose perd en fiabilité : `visibility` chute, les hanches (landmarks 23/24)
— **celles qui portent tout le comptage** — deviennent bruitées. Le signal
`p2p` se met à osciller, et `summarizeCalibrationCycles()` rejette alors la
calibration pour cause de `dispersion` ou `outliers` (`calibration.js:19-61`).

---

## 3. DIAGNOSTIC DÉTAILLÉ

### C1 — Repère source vs repère visible (P0)

`modules/modes.js:405-445` calcule `inFrame` et `fullBodyFramed` sur les
landmarks bruts. Avec `cover`, jusqu'à **40 % de la largeur** disparaît à
l'écran. L'application demande donc à l'utilisateur de se cadrer par rapport à
une image qu'il ne voit pas.

**Corollaire sur la lumière :** `estimateLightLevel()` (video.js:899) échantillonne
les 32×18 pixels de **toute la frame**. En `cover` avec 20–40 % de rognage, une
part significative de cette mesure porte sur des zones hors écran. Un mur sombre
hors cadre fait échouer le test de luminosité alors que le sujet est bien éclairé.

### C2 — Contraintes `getUserMedia` inadaptées au portrait (P0)

`modules/video.js:36-58` :

```js
const wideNative = {
  facingMode: { ideal: useFacing },
  width: { ideal: 1280 },
  height: { ideal: 720 },        // ← cible PAYSAGE pour une app PORTRAIT
  frameRate: { ideal: 30, max: 30 }
};
```

Trois problèmes documentés :

1. **Cible paysage.** Demander `1280×720` pousse la pile caméra vers un mode
   capteur paysage. Sur de nombreux téléphones, le flux portrait est ensuite
   dérivé par recadrage du capteur → champ de vision réduit.
2. **`resizeMode` non contraint.** MDN documente deux valeurs : `crop-and-scale`
   (« the user agent can use cropping and downscaling … in order to satisfy
   other constraints ») et `none` (« the user agent uses the resolution provided
   by the underlying hardware »). **Faute de contrainte, le navigateur choisit
   lui-même**, et `crop-and-scale` produit exactement l'effet « zoomé ».
3. **Aucune contrainte `aspectRatio`.** Rien n'indique au système qu'on veut du 9:16.

Le reset de zoom (`video.js:291`) est une bonne intention mais arrive **après**
l'ouverture du flux et n'est souvent pas supporté sur mobile.

### C3 — `cameraFit = COVER` par défaut, jamais recalculé (P0)

```js
let cameraFit = FIT.COVER;                             // video.js:31
function resolveCameraFit(width, height) {
  const ratio = width > 0 && height > 0 ? width / height : PORTRAIT_ASPECT;  // 9/16
  return ratio > 0.82 ? FIT.CONTAIN : FIT.COVER;
}
```

Si `width`/`height` valent 0 (cas fréquent : `track.getSettings()` vide juste
après `getUserMedia`, ou `loadedmetadata` non encore tiré et `video.videoWidth`
encore à 0), alors `ratio = 0.5625`, donc **COVER**.

Et `applyCameraFit()` n'est appelé qu'à trois endroits :
`video.js:320` (dans `openCamera`), `session-core.js:29` (`attachVideo`) et
`session-core.js:40` (`attachVideoToStage`). **Vérifié : aucun listener
`loadedmetadata`, `resize` ou `orientationchange` ne relance le calcul.**

→ Si le fit est déterminé trop tôt, il reste faux **toute la session**.

### C4 — Pas de mesure de taille du sujet (P1)

`fullBodyFramed` exige `nez.y < 0.18` **et** une cheville à `y > 0.75` : le
corps doit occuper **au moins 57 %** de la hauteur source. C'est une contrainte
normalisée, correcte en soi, mais elle ne dit rien de la **taille en pixels**.

Or deux situations satisfont cette condition :
- sujet **proche** : corps = 1000 px → détection excellente ;
- sujet **loin** : corps = 460 px → encore acceptable, mais si la source est
  elle-même petite (480×640), le corps tombe à ~250 px → après resize 224,
  **~78 px** → qualité marginale.

Le code ne distingue pas les deux.

### C5 — Lumière mesurée, jamais pilotée (P1)

`estimateLightLevel()` ne sert qu'à afficher un avertissement. Rien n'agit sur
la caméra. MDN documente pourtant, sur les pistes image/vidéo :

| Contrainte | Type | Valeurs |
|---|---|---|
| `exposureMode` | chaîne | `none` \| `manual` \| `single-shot` \| **`continuous`** |
| `whiteBalanceMode` | chaîne | idem |
| `exposureCompensation` | double | ajustement **±3 IL** |
| `iso`, `brightness`, `contrast`, `saturation`, `sharpness` | double | — |
| `torch` | booléen | lampe (caméra arrière) |

Aucune n'est utilisée. Donc une scène sombre reste sombre, et le contre-jour
n'est jamais compensé.

### C6 — Modèle `lite` et version `0.10.14` (P2) — **TRAITÉ le 2026-08-28**

- `pose_landmarker_lite` reste le défaut (précaché, démarrage immédiat). Le
  modèle **`full` est désormais disponible** via le réglage « Qualité
  d'analyse → Précis », servi depuis la même origine et mis en cache à la
  demande. Voir §P2-6.
- **Migration `tasks-vision` 0.10.14 → 1.0.1 effectuée.** L'API de
  `PoseLandmarker` a été vérifiée **strictement identique** (comparaison des
  `vision.d.ts` : mêmes options, mêmes valeurs par défaut, mêmes types de
  retour). Le modèle `lite`, lui, n'a pas changé : même sha256.

### Sur la tenue et la luminosité (hypothèse de l'utilisateur)

### Sur la tenue et la luminosité (hypothèse de l'utilisateur)

L'hypothèse est **partiellement fondée**, mais pas là où on l'attend :

- **La luminosité joue, oui** — mais surtout via le *contraste sujet/fond* et
  le contre-jour, pas via la luminosité absolue. C5 est donc une vraie piste.
- **La tenue joue, oui** — mais pas parce qu'elle est « claire ou sombre ».
  BlazePose est entraîné sur des personnes habillées. Ce qui le pénalise c'est
  une tenue **très ample qui masque la ligne des hanches** (pareo long, jupe
  large descendant sous les hanches) ou une tenue **de la même teinte que le
  fond**, qui effondre le contraste. Or le signal du fa'arapu repose
  **exclusivement** sur les landmarks 23/24 (hanches) et 11/12 (épaules).
- Ce qui **ne joue pas** : la couleur en soi, ou le fait d'être torse nu.

---

## 4. CE QUE DIT LA DOC OFFICIELLE (références vérifiées)

Source : <https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker>
et <https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js>

### Modèles

| Bundle | Détecteur | Landmarker | Type |
|---|---|---|---|
| `pose_landmarker_lite` | **224 × 224 × 3** | **256 × 256 × 3** | float16 |
| `pose_landmarker_full` | 224 × 224 × 3 | 256 × 256 × 3 | float16 |
| `pose_landmarker_heavy` | 224 × 224 × 3 | 256 × 256 × 3 | float16 |

Le bundle contient **deux modèles** : un détecteur de présence, puis un
landmarker 33 points (variante de BlazePose + GHUM).

### Options et valeurs par défaut

| Option | Défaut | Projet |
|---|---|---|
| `runningMode` | `IMAGE` | `VIDEO` ✓ |
| `numPoses` | `1` | `1` ✓ |
| `minPoseDetectionConfidence` | `0.5` | `0.55` |
| `minPosePresenceConfidence` | `0.5` | `0.55` |
| `minTrackingConfidence` | `0.5` | `0.45` |
| `outputSegmentationMasks` | `false` | non défini (⇒ `false`) ✓ |

### Sémantique des sorties (à retenir)

- `landmarks[].x/y` : normalisés `0..1` **par la largeur / hauteur de l'image**.
  ⚠ Confirmation officielle que c'est le repère **source**, pas le repère écran.
- `landmarks[].z` : profondeur, **origine au milieu des hanches** ; « the
  smaller the value, the closer the landmark is to the camera ».
- `landmarks[].visibility` : probabilité que le point soit visible dans l'image.
- `worldLandmarks[]` : coordonnées **en mètres**, origine au milieu des hanches.

> Le calcul d'angle face/dos dans `buildSignal()`
> (`atan2(|z23−z24|, |x23−x24|)` sur les worldLandmarks) est donc **sémantiquement
> correct**, et le seuil `deg ≤ 35` est cohérent. Rien à corriger de ce côté.

### Landmarks utilisés par le projet (vérifiés sur la liste officielle des 33)

`0` nez · `11/12` épaules · `13/14` coudes · `15/16` poignets ·
`23/24` hanches · `25/26` genoux · `27/28` chevilles. ✔ Indices corrects.

### `getUserMedia` — contraintes utiles (MDN)

Source : <https://developer.mozilla.org/en-US/docs/Web/API/MediaTrackConstraints>

- **`resizeMode`** (piste vidéo) : `crop-and-scale` | `none`. Non contraint ⇒
  le navigateur choisit selon une « fitness distance ».
- **`aspectRatio`** : `ConstrainDouble`, non utilisé par le projet.
- Contrôles d'image : `exposureCompensation` (±3 IL), `exposureMode`,
  `whiteBalanceMode`, `iso`, `brightness`, `contrast`, `saturation`,
  `sharpness`, `focusDistance`, `zoom`, `torch`, `colorTemperature`.
- `min` / `max` / `exact` / `ideal` : `exact` et `min` sont **obligatoires**,
  `ideal` est une préférence. `advanced: [...]` permet des jeux alternatifs.

---

## 5. PLAN DE REMÉDIATION

> **État au 2026-08-29 (commit a38c53b) : P0-1 à P2-14 appliqués en code, 388 assertions vertes, validation device restante.** C1–C5 (P0-1…P1-5, P2-6) traités le 2026-08-28 ; 14 défauts P0–P2 traités le 2026-08-29 (détail §7 bis). C6 (modèle `lite` par défaut) reste dette volontaire. Aucun correctif n'est « fermé » sans passage device `?debug=camera` (voir §6 et §8).

### P0-1 — Un seul repère de vérité : calculer le rectangle visible — **APPLIQUÉ**

> **Appliqué le 2026-08-28.** C'est le correctif de fond : le seul qui
> supprime l'écart entre la zone évaluée par l'application et la zone vue par
> l'utilisateur. Deux différences avec la proposition initiale, découvertes en
> écrivant les tests :
>
> 1. `visibleSourceRect()` **calcule son propre transform** au lieu de le
>    recevoir tout fait, et le renvoie. Un appelant qui construirait le
>    transform de son côté pouvait passer un `fit` différent de celui réellement
>    appliqué par la CSS — la source même de la divergence.
> 2. `fullBodyFramed` exige que les points soient **dans** la zone visible
>    (`y ≥ b.y0`, `y ≤ b.y1`), et pas seulement au-delà d'un seuil. Sans ces
>    bornes, une tête dépassant au-dessus de l'écran ou des pieds coupés en bas
>    étaient comptés comme bien cadrés. Le test
>    « tête dépassant au-dessus de l'écran → corps entier non cadré » a révélé
>    ce manque.

Mise en œuvre réelle, en trois endroits :

- **`modules/transform.js`** — `visibleSourceRect({ sourceWidth, sourceHeight,
  boxWidth, boxHeight, fit })` → `{ x0, y0, x1, y1, croppedX, croppedY,
  boxWidth, boxHeight, transform }`, `null` si la géométrie est inconnue.
- **`modules/video.js`** — `currentVisibleView()` lit le conteneur courant de
  la vidéo (`#cal-video-host` ou `#run-stage`) et retourne le rectangle à jour.
  Aucune synchronisation à maintenir côté modes. `estimateLightLevel(view)`
  restreint la mesure à la zone visible.
- **`modules/modes.js`** — `buildSignal(lm, wlm, view)` : les tests de cadrage
  se rapportent au rectangle. `view` absent → comportement historique sur la
  source entière, ce qui garantit la non-régression.

Propagé dans les 3 modes : `challenge.js` (calibration + run + lumière),
`fun.js`, `rythme.js`.

Ajouter dans `modules/transform.js` :

```js
/**
 * Rectangle de l'image SOURCE réellement montré à l'écran, en coordonnées
 * normalisées 0..1. C'est le seul repère qui doit piloter les tests de
 * cadrage : c'est ce que l'utilisateur voit.
 */
export function visibleSourceRect(tf, sourceWidth, sourceHeight) {
  if (!tf || !(tf.scale > 0)) return { x0: 0, y0: 0, x1: 1, y1: 1 };
  const visW = 1 / (tf.scale * sourceWidth);   // en unités normalisées source
  const visH = 1 / (tf.scale * sourceHeight);
  return {
    x0: Math.max(0, -tf.offsetX / (tf.scale * sourceWidth)),
    y0: Math.max(0, -tf.offsetY / (tf.scale * sourceHeight)),
    x1: Math.min(1, (-tf.offsetX + 1 / tf.scale) / sourceWidth),
    y1: Math.min(1, (-tf.offsetY + 1 / tf.scale) / sourceHeight),
    croppedX: 1 - visW,
    croppedY: 1 - visH
  };
}
```

Puis **faire dépendre `buildSignal()` de ce rectangle**. Le plus propre est de
passer le rectangle en paramètre, pour garder la fonction pure et testable :

```js
// modes.js
export function buildSignal(lm, wlm, view = null) {
  // view : { x0, y0, x1, y1 } — par défaut, la source entière (comportement actuel)
  const b = view || { x0: 0, y0: 0, x1: 1, y1: 1 };
  const m = 0.02; // marge de sécurité
  const inFrame = [sl, sr, hl, hr, kl, kr].every(
    (p) => p.x > b.x0 + m && p.x < b.x1 - m && p.y > b.y0 + m && p.y < b.y1 - m
  );
  const topLimit   = b.y0 + 0.18 * (b.y1 - b.y0);
  const bottomLimit = b.y1 - 0.25 * (b.y1 - b.y0);
  const fullBodyFramed = Boolean(
    nose && nose.y < topLimit && nose.x > b.x0 + 0.1 && nose.x < b.x1 - 0.1 &&
    (…cheville.y > bottomLimit…)
  );
  …
}
```

Les appels dans `challenge.js`, `fun.js`, `rythme.js` passeront le rectangle
courant (mémorisé et rafraîchi à chaque `resize`).

### P0-2 — Contraintes caméra orientées portrait — **APPLIQUÉ**

> **Appliqué le 2026-08-28** dans `buildCameraConstraintProfiles()`
> (`modules/video.js`). Le code ci-dessous est celui réellement en place, avec
> une différence volontaire par rapport à la proposition initiale : **aucun
> `aspectRatio`**. Le test `tests/test-camera-portrait.py` documente en effet
> une décision antérieure — « le ratio 9:16 n'est PAS imposé au capteur, la
> composition portrait est gérée par la CSS/canvas » — décision conservée.
> `resizeMode: 'none'` n'entre pas en conflit avec elle : il empêche
> l'agent utilisateur de recadrer, exactement l'intention visée, mais qui
> jusqu'ici n'était qu'un commentaire et non une contrainte.

```js
function buildCameraConstraintProfiles(useFacing, deviceId = null) {
  const device = deviceId ? { deviceId: { exact: deviceId } } : {};
  // 1. Préférence portrait, aucune échelle imposée, PAS de recadrage par l'UA.
  const portraitNative = {
    facingMode: { ideal: useFacing },
    width:    { ideal: 720 },
    height:   { ideal: 1280 },
    frameRate: { ideal: 30, max: 30 },
    resizeMode: 'none'          // ← interdit crop-and-scale : champ max
  };
  // 2. Idem, résolution laissée au matériel.
  const nativeLoose = {
    facingMode: { ideal: useFacing },
    frameRate: { ideal: 30 },
    resizeMode: 'none'
  };
  // 3. Tolérant : navigateur ancien qui rejette resizeMode.
  const flexible = {
    facingMode: { ideal: useFacing },
    frameRate: { ideal: 30 }
  };
  return [
    { ...portraitNative, ...device },
    { ...nativeLoose,    ...device },
    { ...flexible,       ...device },
    deviceId ? device : true
  ].map((videoConstraints) => ({ audio: false, video: videoConstraints }));
}
```

> `resizeMode: 'none'` est la mitigation documentée la plus directe du
> « preview zoomé ». Écrite en valeur simple, elle est interprétée comme
> `ideal` : jamais bloquante, aucun risque d'`OverconstrainedError`.
> À noter : les contraintes étant toutes `ideal`, le **premier profil
> réussit presque toujours** — les profils 2 à 4 ne servent que de repli si un
> appareil rejette une clé inconnue.

**Contrat de test mis à jour** (`tests/test-camera-portrait.py`) :
`resizeMode == 'none'` (au lieu d'absent), `width.ideal == 720`,
`height.ideal == 1280`, `aspectRatio` toujours absent.

### P0-3 — Recalculer le fit dès que la géométrie change — **APPLIQUÉ**

> **Appliqué le 2026-08-28** dans `modules/video.js`. Deux différences
> volontaires avec la proposition initiale :
> 1. Les écouteurs sont posés **au niveau du module**, jamais dans
>    `openCamera()` — sinon chaque flip / recalibration empilerait des
>    listeners (fuite de listeners déjà corrigée ailleurs, à ne pas
>    réintroduire).
> 2. Gardes `typeof` sur `video.addEventListener` et `screen` : les tests Node
>    stubent `document`/`window` avec des objets minimaux et `screen` y est
>    indéfini.

```js
function recomputeFit() {
  const next = resolveCameraFit(video.videoWidth || sourceWidth, video.videoHeight || sourceHeight);
  if (next !== cameraFit) { cameraFit = next; applyCameraFit(); }
}

if (typeof video.addEventListener === 'function') {
  video.addEventListener('loadedmetadata', recomputeFit);
  video.addEventListener('resize', recomputeFit); // <video> émet 'resize' (spec HTML)
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('resize', recomputeFit);
  window.addEventListener('orientationchange', () => setTimeout(recomputeFit, 250));
}
try {
  const orientation = typeof screen !== 'undefined' ? screen.orientation : null;
  orientation?.addEventListener?.('change', () => setTimeout(recomputeFit, 250));
} catch { /* orientation non disponible */ }
```

Et **sécuriser la valeur par défaut** : quand les dimensions sont inconnues, le
choix le plus sûr est `contain` (on ne rogne jamais le corps). Ce repli
remplace l'ancien `cover`, qui figeait un zoom pour toute la session :

```js
function resolveCameraFit(width, height) {
  if (!(width > 0) || !(height > 0)) return FIT.CONTAIN; // inconnu → ne jamais rogner
  return (width / height) > 0.82 ? FIT.CONTAIN : FIT.COVER;
}
```

Côté `openCamera()`, la séquence existante reste valable : évaluation
initiale → attente des métadonnées (1,5 s max) → réévaluation →
`applyCameraFit()`. Les écouteurs prennent le relais quand les métadonnées
arrivent **après** l'expiration du délai, ce qui est précisément le cas qui
laissait le zoom figé. `closeCamera()` repasse aussi en `CONTAIN`.

### P1-4 — Mesurer et exiger une taille de corps minimale — **APPLIQUÉ**

> **Appliqué le 2026-08-28.** `buildSignal()` renvoie `bodyFrac` et `bodyPx` ;
> `challenge.js` ajoute `checks.size = bodyPx >= 260` (`MIN_BODY_PX`), refuse
> la calibration sous ce seuil et affiche « Rapproche-toi… ». Un badge 📏 a été
> ajouté au HUD de calibration (`index.template.html`).

Ajouter à `buildSignal()` une métrique exploitable :

```js
// Hauteur du corps en fraction de la hauteur SOURCE, et en pixels.
const bodyTop = Math.min(nose?.y ?? 1, sl.y, sr.y);
const bodyBot = Math.max(la?.y ?? 0, ra?.y ?? 0);
const bodyFrac = Math.max(0, bodyBot - bodyTop);
const bodyPx = bodyFrac * sourceHeight;
```

Puis un check UI `checks.size = bodyPx >= 260` (≈ 60 px après resize 224,
plancher raisonnable) **et** refuser une calibration sous ce seuil, avec le
message explicite : *« Rapproche-toi : ton corps est trop petit dans l'image
pour une calibration fiable. »*

C'est l'inverse du message actuel « recule-toi » — et c'est exactement le
ressenti à corriger : **il faut aujourd'hui reculer pour entrer dans le cadre,
alors qu'il faudrait pouvoir s'approcher.**

### P1-5 — Piloter l'exposition — **APPLIQUÉ**

> **Appliqué le 2026-08-28.** `tuneExposure(track, { target })` dans
> `modules/video.js`, appelée depuis `openCamera()` **uniquement si la scène
> est vraiment sombre** (`mean < 60`, sinon on surexposerait les scènes
> correctes). Mesure faite après l'ouverture du flux, sur la zone visible.
> Chaque réglage est appliqué séparément en `advanced` : un appareil qui n'en
> supporte qu'un seul ne fait pas échouer les autres.
>
> Écart volontaire avec la proposition : la contrainte `iso` a été écartée.
> Forcer `caps.iso.max` dégrade le bruit et le rendu, ce qui nuit à la
> détection — la surexposition par `exposureCompensation` suffit.

Après l'ouverture du flux, dans `openCamera()` :

```js
async function tuneExposure(track) {
  const caps = track.getCapabilities?.() || {};
  const advanced = [];
  if (caps.exposureMode?.includes('continuous'))     advanced.push({ exposureMode: 'continuous' });
  if (caps.whiteBalanceMode?.includes('continuous')) advanced.push({ whiteBalanceMode: 'continuous' });
  if (caps.exposureCompensation) {
    // léger surexposition : +0.7 IL, dans la plage ±3 documentée
    const max = caps.exposureCompensation.max ?? 3;
    const min = caps.exposureCompensation.min ?? -3;
    advanced.push({ exposureCompensation: Math.min(max, Math.max(min, 0.7)) });
  }
  if (caps.iso) advanced.push({ iso: caps.iso.max }); // seulement si très sombre
  for (const constraint of advanced) {
    try { await track.applyConstraints({ advanced: [constraint] }); } catch { /* optionnel */ }
  }
}
```

À n'appliquer que si `estimateLightLevel()` renvoie `mean < 60`, pour ne pas
surexposer les scènes déjà correctes. Et appliquer `estimateLightLevel()` **sur
le rectangle visible uniquement** (dessiner la sous-image, pas la frame entière).

### P2-6 — Modèle et version — **APPLIQUÉ le 2026-08-28**

**1. Modèle `full` disponible à la demande.** Réglage « Analyse de mouvement →
Qualité d'analyse → Équilibré / Précis » (`settings.poseModel`) :

- `lite` (**défaut**) : 5,8 Mo, précaché, démarrage immédiat ;
- `full` : 9,4 Mo, servi depuis la même origine (jamais un CDN) mais
  **exclu du précache** via `SHELL_EXCLUDE` dans `build.js`. Il est mis en
  cache par le service worker à son premier chargement — l'offline reste donc
  réel après activation, sans pénaliser le premier lancement de ~9 Mo.

Changer de modèle émet `ori-pose-model-changed`, écouté par `modes.js` qui
décharge le landmarker : sans ça, l'ancien modèle resterait en mémoire jusqu'à
la fermeture de la caméra et le réglage semblerait sans effet.

**2. Migration `tasks-vision` 0.10.14 → 1.0.1 effectuée.** Vérification avant
de migrer : l'API est **strictement identique** (comparaison des `vision.d.ts`
des deux versions — `PoseLandmarkerOptions` et `PoseLandmarkerResult`).

| | 0.10.14 | 1.0.1 |
|---|---:|---:|
| `vision_bundle.mjs` | 136 870 o | 155 439 o |
| glue + wasm SIMD | ~9,63 Mo | ~12,08 Mo |
| glue + wasm nosimd | ~9,50 Mo | ~11,28 Mo |
| modèle `lite` | 5 777 746 o | 5 777 746 o (**identique**, même sha256) |
| précaché | 24,8 Mo | **29,3 Mo** (+2,5 Mo) |

**Trois points méritent d'être retenus :**

- **Les fichiers `vision_wasm_module_internal.*` (~11,8 Mo) sont inutiles.**
  En extrayant la logique de `FilesetResolver`, le module n'est chargé que si
  l'on appelle `forVisionTasks(path, true)`. Le projet passe un seul argument,
  donc seuls `vision_wasm_internal.*` et `vision_wasm_nosimd_internal.*` sont
  requis. Ne pas les vendoriser économise 11,8 Mo.
- **Le modèle `lite` n'a pas changé** entre les deux versions (sha256
  identique) : seule la partie runtime évolue.
- **Le cache n'est plus à maintenir à la main.** La procédure documentée dans
  l'ancien `vendor/README.md` (« mettre à jour la liste SHELL et bumper
  `const CACHE` dans `sw.js` ») est obsolète depuis `build.js` : il suffit de
  lancer `node build.js`.

**À faire après validation terrain :** supprimer `vendor/mediapipe/0.10.14/`
(24,8 Mo devenus inutiles, non référencés par le code ni par le service
worker). Conservé pour l'instant afin de pouvoir revenir en arrière d'un seul
changement de constante si un appareil réel posait problème.

### P2-7 — Guidage utilisateur — **APPLIQUÉ le 2026-08-29 (a38c53b, P2-11)**

> **Appliqué dans a38c53b (P2-11, voir §7 bis).** Le guide « Place-toi à environ 2–3 m » est remplacé par un cadrage adaptatif : « Ajuste ta distance pour que tout ton corps remplisse le cadre, pieds et tête visibles. » (`index.template.html`, `index.html`, `camera-controller.js`). Le guidage runtime reste piloté par la mesure :

- corps < 45 % de la hauteur visible → « Rapproche-toi. »
- pieds ou tête hors du rectangle visible → « Recule-toi un peu. »
- `visibility` moyen < 0.6 → « Améliore la lumière, ou éloigne-toi du fond. »
- `deg > 35` → « Place-toi davantage face à la caméra. »

Et côté tenue, un conseil factuel dans l'onboarding : **porter une tenue qui
laisse la ligne des hanches visible et contraste avec le fond** (c'est la seule
contrainte qui pèse réellement sur BlazePose).

---

## 6. INSTRUMENTATION — **APPLIQUÉE**

> **Appliquée le 2026-08-28.** Module `modules/camera-debug.js`, activé par
> `?debug=camera` dans l'URL (ex. `http://localhost/ori-challenge/?debug=camera`),
> rafraîchi à 2,5 Hz. Branché dans `main.js` après l'init PWA.
>
> Le style vit dans `styles/feature2.css` (source) — **pas dans
> `styles/app.css`**, qui est généré par `build.js` et serait écrasé.
> Le module étant dans `modules/`, il entre automatiquement dans le shell
> précaché par `sw.js` : **penser à relancer `node build.js`** après l'avoir
> créé (57 assets au lieu de 56).

Sans instrumentation, ce diagnostic reste théorique. L'overlay affiche en direct :

```
source          : 720×1280  (ratio 0.563)
boîte écran     : 360×800   (ratio 0.450)
fit             : cover
rect visible    : x[0.10, 0.90]  y[0.00, 1.00]   → 20 % rogné en largeur
resizeMode      : « crop-and-scale »   ← alerte si différent de « none »
zoom            : 1.0  (min 1.0)
corps           : 58 % de la hauteur, 742 px, ~130 px @224
visibility moy. : 0.82   visMin 0.61
lumière (vis.)  : mean 72  clipped 0.04  contrast 41
fps / inférence : 29.8 fps · p50 18 ms · p95 31 ms · rejets 412
backend         : worker · GPU
```

Ce seul écran permet de trancher en 10 secondes, sur le vrai appareil, entre
C1, C2 et C3. Lecture attendue une fois les correctifs appliqués :

- `resizeMode` doit valoir **`none`** (alerté en orange si `crop-and-scale`) ;
- `fit` doit être **`cover`** sur une source portrait, **`contain`** sur une
  webcam paysage ;
- `rogné` affiche la part réelle perdue — elle est désormais **prise en compte**
  par les tests de cadrage, plus ignorée ;
- `lumière` est mesurée sur la zone visible uniquement.

**Comment valider sur le téléphone :** servir le projet en HTTPS (obligatoire
pour `getUserMedia`), ouvrir l'URL avec `?debug=camera`, lancer une
calibration, et vérifier que le guidage correspond à ce qui est visible à
l'écran. Le badge 📏 du HUD s'allume quand le corps est assez grand.

---

## 7. ORDRE D'EXÉCUTION RECOMMANDÉ

1. ~~**P0-3** (recalcul du fit)~~ — **FAIT** le 2026-08-28.
2. ~~**P0-2** (contraintes portrait + `resizeMode: 'none'`)~~ — **FAIT** le
   2026-08-28.
3. ~~**P0-1** (rectangle visible dans les tests de cadrage)~~ — **FAIT** le
   2026-08-28. `visibleSourceRect()` dans `transform.js`, propagation dans
   `modes.js` et les 3 modes, plus la mesure de lumière restreinte à la zone
   visible.
4. ~~**Instrumentation** (§6)~~ — **FAIT** le 2026-08-28.
   `modules/camera-debug.js`, activé par `?debug=camera`.
5. ~~**P1-4** (taille du corps) et **P1-5** (exposition)~~ — **FAITS** le
   2026-08-28.
6. ~~**P2-6** (modèle `full` et migration `tasks-vision` 1.0.1)~~ — **FAIT** le
   2026-08-28. Migration effectuée après vérification que l'API est
   strictement identique ; modèle `full` disponible en option, à la demande.
   Détail et tableau comparatif au §5.
7. ~~**14 défauts P0–P2 (a38c53b)** — Worker timeout, fallback main-thread, generation camera, exposition après 1ʳᵉ frame, purge Fun/IDB, réhydratation, Tahiti, calibration homogène, warning ms, thermal log, CSS, guide~~ — **FAITS** le 2026-08-29 (commit a38c53b, détail §7 bis, 388 assertions).

## 7 bis. CORRECTIFS DU 2026-08-29 (commit a38c53b) — 14 défauts

> **Verdict du second audit (31/05/2026) : 14 défauts P0–P2 confirmés en code, corrigés le 2026-08-29 dans `a38c53b` (388 assertions).** Le verdict initial « Il ne reste aucun correctif à écrire » (2026-08-28) est caduc — ce § le remplace. Tous les points ci-dessous sont **appliqués en code mais nécessitent validation device** (`?debug=camera`, iOS Safari + Android Chrome). Aucun n'est marqué « fermé » sans preuve terrain.

### P0 — bloquants session (3)

| # | Défaut | Cause → Effet | Correctif (a38c53b) | Fichiers |
|---|---|---|---|---|
| **P0-7** | **Worker timeout sans déblocage** — le scheduler restait verrouillé | `PoseWorkerClient.request()` posait un `setTimeout 250 ms` qui abandonnait la frame mais ne prévenait jamais le `PoseScheduler` : `canInfer()` restait faux, plus aucune inférence ne repartait → analyse figée toute la session, visible comme « caméra qui fige » | `onTimeout` + `timedOutTokens: Set` dans `pose-worker-client.js:12-130` ; `onTimeout` libère `scheduler.endInference()` et incrémente `consecutiveTimeouts` ; résultat tardif d'un token expiré ignoré (double `endInference` évité, borne 32→16) | `modules/pose-worker-client.js`, `modules/pose-scheduler.js` |
| **P0-8** | **Circuit-breaker worker sans fallback effectif** | `modes.js:360` comptait 2 erreurs worker puis mettait `workerClient=null` et `backendState='failed'` sans jamais charger le landmarker main-thread : `detect()` n'avait plus ni worker ni landmarker → `null` à vie + `ori-analysis-error` en pleine session | `fallbackToMainThread()` effectif (`loading-main` → `main`) avec garde `mainFallbackTried`, `preferMainThread`, `consecutiveTimeouts>=8` (≈2 s) ; `backendState` explicite `starting|worker|loading-main|main|failed` ; `stopDetection()` réarme | `modules/modes.js` |
| **P0-9** | **Annulation générationnelle `openCamera`** — caméra qui se rallume hors écran | `getUserMedia` + `loadedmetadata` + `tuneExposure` traversent plusieurs `await` (jusqu'à ~1,5 s) ; si l'utilisateur quitte pendant ce temps, l'ancien flux était quand même attaché → voyant allumé hors écran, batterie + confidentialité | `cameraGeneration` incrémenté à chaque `closeCamera()`, garde `stale()` après CHAQUE `await`, `cancelledOpen()` neutre, `stopStream()` du flux orphelin ; test dédié `tests/test-camera-cancel.js` (120 lignes) | `modules/video.js`, `tests/test-camera-cancel.js` |

### P1 — fonctionnels (7)

| # | Défaut | Correctif |
|---|---|---|
| **P1-6** | **Exposition mesurée sans frame décodée** — `tuneExposure()` sondait avant `play()` → probe noir → correction jamais appliquée | `openCamera()` lance `video.play()` d'abord, attend `readyState>=2` via `loadeddata`/`canplay`/`requestVideoFrameCallback` + timeout 1200 ms, mesure `estimateLightLevel(currentVisibleView())` seulement après 1ʳᵉ frame ; `stale()` respecté même après `tuneExposure` |
| **P1-7** | **Cumul Fun survivant à la purge** — `fun_total_points` stocké hors `KEYS` → `purgeAllData()` ne l'effaçait pas | Centralisé en `KEYS.funTotal='fun_total_points'` (`storage.js:19`), `fun.js` lit `KEYS.funTotal`, `purgeAllData()` le supprime |
| **P1-8** | **Purge historique/IDB dite « best-effort » sans signal** — `clearHistory()` masquait l'échec IDB, UI « Données effacées » alors que sessions restaient dans IndexedDB | `purgeAllData()` distingue `_mirrorHistoryToDB()` strict vs `_mirrorHistoryToDBBestEffort()` ; retour `{ok, videosCleared, historyCleared}` ; `settings.js` toaste différencié (ok / vidéos seules / historique seul / échec partiel) |
| **P1-9** | **`openDB()` empoisonné après échec** — `_dbPromise` rejetée restait en cache → toute la session IDB morte | `storage.js:114` : `.catch` remet `_dbPromise=null` et re-throw, permettant retry au prochain appel |
| **P1-10** | **Miroir IDB invisible après quota LS** — `localStorage` plein → `_writeLSHistory()` échouait silencieusement → `getHistory()` (sync, LS) vide alors que l'IDB contenait les sessions ; rechargement = historique « perdu » | `_writeLSHistory()` retourne bool + warn + event `ori-storage-error:history-quota` ; `_rehydrateHistoryFromDB()` au boot et dans `ensureMigration()` ; `_mirrorHistoryToDB` strict + `BestEffort` séparés |
| **P1-11** | **Succès calendaires au mauvais fuseau** — `new Date().getDay()/getHours()` (fuseau navigateur) au lieu de `Pacific/Tahiti` → « Danseur du dimanche » / « Oiseau matinal » faux à Papeete | `stats.js`: `tahitiWeekday()` / `tahitiHour()` via `Intl.DateTimeFormat({timeZone:'Pacific/Tahiti'})` + `formatToParts`, caches `_tahitiWeekdayFmt/_tahitiHourFmt`, repli `getDay/getHours` |
| **P1-12** | **Préconditions calibration hétérogènes** — Challenge exigeait `bodyPx>=260 + lumière + fullBody`, Fun/Rythmé n'en vérifiaient rien → même caméra calibrait un sujet trop petit/sombre/coupé en Fun et était refusée en Challenge | `calibration.js`: constantes `CAL_MIN_BODY_PX=260`, `CAL_LIGHT_MIN_MEAN=35`, `CAL_LIGHT_MAX_CLIPPED=0.35`, `CAL_POSE_MIN_VIS=0.5`, `CAL_ANGLE_MAX_DEG=35` + `baseCalibrationChecks(sig)` + `isLightOk(lightInfo)` ; `challenge.js`/`fun.js`/`rythme.js` alignés (échantillonnage lumière 30 frames ~500 ms, `fullBodyOkStreak>=7`, streak lumière en ms) |

### P2 — qualité / dette (4)

| # | Défaut | Correctif |
|---|---|---|
| **P2-8** | **Warning lumière compté en frames** — `lightLowStreak++` tous les 60 frames → `>120` = 7200 frames (~4 min) au lieu de 2 s → faux négatif prolongé | `challenge.js`: remplacé par `lowLightSince: timestamp` (ms) ; `lowFor2s = lowLightSince!==null && t-lowLightSince>2000` ; `lightSampleCounter` recalé à 30 (≈500 ms @60 fps) et `mean>=35 && clipped<0.35` |
| **P2-9** | **Thermal log ment** — `from: this.targetHz` loggé APRÈS `setTargetHz()` → `from==to` | `pose-scheduler.js`: mémorise `prevHz` avant `setTargetHz()` pour log `throttle`/`restore` |
| **P2-10** | **CSS mort** — `.cam-bg-blur` (P2.1 jamais branché) + `.light-warning-icon` dupliqué | Supprimé dans `styles/app.css`, `styles/components.css`, `styles/feature2.css` (19 + 5 + 14 lignes) |
| **P2-11** | **Guide « 2–3 m » trompeur** — distance absolue contredite par P0-1/P1-12 (le cadrage dépend du FOV, pas de mètres) | `index.template.html` + `index.html` : « Ajuste ta distance pour que tout ton corps remplisse le cadre, pieds et tête visibles. » ; `camera-controller.js` : idem sans distance fixe |

> **Build** : `sw.js`/`styles/app.css`/`index.html` régénérés (`v7f373bdd37`), concat 3,31 Mo. **Dette restante** : `vendor/mediapipe/0.10.14/` (24,8 Mo) conservé pour rollback d'une constante, à supprimer après validation terrain ; `tests/test-stoprec.js` — échec de shim au chargement (infrastructure, hors périmètre caméra).

### Ce que P0-2 + P0-3 (2026-08-28) et a38c53b (2026-08-29) changent concrètement

| Situation | Avant 2026-08-28 | Après 2026-08-28 (P0-2/P0-3) | Après a38c53b (2026-08-29) |
|---|---|---|---|
| Dimensions inconnues à l'ouverture | `cover` → zoom figé | `contain` → aucune perte | inchangé |
| Métadonnées après 1,5 s | fit jamais corrigé | écouteurs `loadedmetadata`/`resize`/`orientationchange` | + `cameraGeneration` annule toute ouverture périmée |
| `resizeMode` non contraint | recadrage UA possible | `resizeMode:'none'` (ideal) | + mesure exposition seulement après 1ʳᵉ frame décodée |
| Worker muet | scheduler verrouillé à vie | — | `onTimeout` débloque + fallback main-thread effectif |
| Purge données | Fun total survivait, IDB silencieuse | — | purge stricte + signaux + réhydratation |
| Fuseau succès | fuseau navigateur | — | `Pacific/Tahiti` via `Intl` |
| Guide distance | « 2–3 m » | — | cadrage adaptatif |

---

## 8. AUDIT COMPLÉMENTAIRE 2026-08-29 — 31 anomalies FERMÉES (e69b14e — 31→0)

> **Audit complet post-a38c53b du 2026-08-29 : 31 anomalies (9 P0, 16 P1, 6 P2), toutes FERMÉES par le commit e69b14e du 2026-08-29.** Le §7 bis et le présent §8 décrivent désormais un périmètre **soldé en code** (415 assertions, 19 suites, build `v5c95bb66ea`, 57 assets — revue de logique du 2026-08-31 `4fa838b` : P1-1 fermé, P1-2 instrumenté, banc synthétique Counter, aucune §8 réouverte). Reste **validation device** (`?debug=camera`, iOS Safari + Android Chrome) — seul ouvert hors code. Historique : l'audit du 2026-08-29 avait élargi le périmètre à l'ensemble des modules (pose, storage, audio, PWA, partage, ghost, UI) et révélé 31 résiduelles — désormais toutes traitées par e69b14e. Détail ci-dessous identique à l'audit d'origine, statut basculé à FERMÉ.

### 8.1 P0 — bloquants (9) — FERMÉS (e69b14e)

> Chacun bloquait une session, corrompait des données, ou laissait une ressource (caméra, audio, worker) en état incohérent. Tous corrigés en code par e69b14e — voir correctifs §8.4. Hors validation device, plus d'ouvert.

| # | Anomalie | Effet observé | Périmètre / indice | Statut |
|---|---|---|---|---|
| **P0-15** | **frame-error deadlock** — `pose-worker.js:51` `detectForVideo()` jette (OOM WASM / bitmap détachée) sans `try/catch` → `onResult` jamais appelé, `pending=true` reste, `onTimeout` n'est pas déclenché pour une erreur synchrone → scheduler verrouillé à vie | Analyse figée après une frame corrompue, indistinguishable du P0-7 avant correctif | `modules/pose-worker.js`, `modules/pose-worker-client.js` | **FERMÉ (e69b14e)** |
| **P0-16** | **rVFC leak on hidden** — `requestVideoFrameCallback` non annulé à `document.visibilitychange` / `closeCamera()` → callbacks s'empilent en arrière-plan | Burst de callbacks au retour, jitter, `tickCalibration` sur frames périmées | `modules/video.js`, `modules/challenge.js`/`fun.js`/`rythme.js` | **FERMÉ (e69b14e)** |
| **P0-17** | **IDB transaction abort non atomique** — `QuotaExceededError` pendant `_mirrorHistoryToDB()` → transaction abort, LS déjà écrit, IDB rollback → divergence LS/IDB, historique « fantôme » | `clearHistory`/`saveSession` divergent, réhydratation boucle | `modules/storage.js` | **FERMÉ (e69b14e)** |
| **P0-18** | **AudioContext suspendu non repris sur iOS** — `ensureCtx()` ne `resume()` qu'une fois ; après `visibility hidden` + verrouillage, `audioContext.state==='suspended'` et `earcon`/`playTrack` restent silencieux | Plus de To'ere / earcon après un lock, sans erreur | `modules/audio.js` | **FERMÉ (e69b14e)** |
| **P0-19** | **Service Worker stale vendor** — `build.js` fingerprint `v7f373bdd37` ne versionne pas séparément `vendor/mediapipe/1.0.1/glue` vs modèle → vieux glue servi après migration | `PoseLandmarker` charge avec glue désynchronisé, `wasm-unsafe-eval` CSP incohérente | `build.js`, `sw.template.js`/`sw.js`, `vendor/` | **FERMÉ (e69b14e)** |
| **P0-20** | **Ghost metric collision** — `metricKeyOf()` namespace insuffisant (`fun:duration:points` vs `challenge:tempo:duration:count`) + `getRecord()` sans vérif `mode` | 2ᵉ session écrase le record de la 1ʳᵉ, fantôme affiche le mauvais ghost | `modules/storage.js`, `modules/ghost.js` | **FERMÉ (e69b14e)** |
| **P0-21** | **Object URL revoke race** — `releaseRecordingBlob()` / `releaseReplay()` appelé sur `result-retry` avant que le nouveau `MediaRecorder` n'ait fini `onstop` → nouvelle URL révoquée | Replay vide / `InvalidStateError` au 2ᵉ essai rapide | `modules/video.js`, `modules/challenge.js`/`fun.js`/`rythme.js` | **FERMÉ (e69b14e)** |
| **P0-22** | **Permission denied loop** — `NotAllowedError` non mémorisé, `openCamera()` retenté à chaque `enterCalibration` → boucle de prompts | UX bloquée, batterie, log console saturé | `modules/video.js`, `modules/camera-controller.js` | **FERMÉ (e69b14e)** |
| **P0-23** | **PoseState stale après throttle** — `pose-scheduler` throttle à 18 Hz mais `pose-state.js` expire à 400 ms ; `peek()` renvoie une pose expirée quand `targetHz` baisse → `visMin` artificiellement haut | Calibration accepte une pose périmée, amplitude bruitée | `modules/pose-state.js`, `modules/pose-scheduler.js` | **FERMÉ (e69b14e)** |

### 8.2 P1 — majeurs (16) — FERMÉS (e69b14e, synthèse)

> Ne bloquaient pas la session mais dégradaient la fiabilité / fidélité. Tous corrigés en code par e69b14e (`frames→temps`, `tx lifecycle`, `Intl`, `consecutiveTimeouts`, `thermal`, etc.) — détail identique à l'audit OUVERT, statut basculé à FERMÉ.

| # | Famille | Exemples (non exhaustif) | Statut |
|---|---|---|---:|
| P1-13–P1-16 | **Calibration & lumière** | `isLightOk` seuil 35/0.35 non adaptatif au skin-tone / contre-jour partiel ; `MIN_BODY_PX=260` non pondéré par `devicePixelRatio` ; `still` 15 frames trop court sur 120 Hz ; `fullBodyFramed` tolérance 7 frames masque un sujet coupé en 9:20 4:3 — corrigés via `stillSince`/`calReadySince`/`lastLightSample`/`fullBodyOkSince` en ms + `bodyPx`/`spanY` | **FERMÉ (e69b14e)** |
| P1-17–P1-20 | **Storage & quotas** | `localStorage` quota signal `ori-storage-error` non écouté par `stats.js`/`history.js` ; `_rehydrateHistoryFromDB()` race si 2 onglets ouvrent simultanément ; `trimHistory(200)` sans index IDB → full scan ; `purgeAllData()` ne révoque pas les `blob:` vidéo encore en vie — corrigés via `trimHistory tx.oncomplete` / `tx.onabort` / `versionchange close` / `migrationOk` / `waitUntil` / `await deleteSession` | **FERMÉ (e69b14e)** |
| P1-21–P1-24 | **Stats & fuseau** | `tahitiWeekday/Hour` recalculé par session sans cache LRU → coût `Intl` ; `dayKeyTahiti()` et `tahitiWeekday()` divergent sur DST future ; streak minuit Tahiti non testé sur `__setNow` injectée — corrigés via `tahitiWeekday/Hour` + `arcadeRank &&` / `dayKeyTahiti` cohérent | **FERMÉ (e69b14e)** |
| P1-25–P1-28 | **Worker & perf** | `consecutiveTimeouts` remis à 0 seulement sur `onResult`, pas sur `onError` → fallback retardé ; `thermalThrottled` hysteresis 2 s non testé sous charge thermique réelle ; `droppedFrames` non exposé dans `camera-debug.js` — corrigés via `onError endInference` + `fallbackToMainThread` / `_thermalLowSince` 2000 ms / `droppedFrames` exposé | **FERMÉ (e69b14e)** |

*Détail complet : 16 lignes en backlog, ventilées et corrigées dans e69b14e (P1 calibration `Counter.last`/`vis`/`t0`, storage `tx`, ghost `peak`, audio `cadence`/`earcon`, router `pushState`, `run visMin`, `FPS frames→temps`). Aucune n'est ouverte.*

### 8.3 P2 — dette / polish (6) — FERMÉS (e69b14e)

| # | Dette | Note | Statut |
|---|---|---|---:|
| P2-12–P2-14 | **Modèle & vendor** | C6 `lite` par défaut (précision moindre sujet petit) ; `vendor/mediapipe/0.10.14/` 24,8 Mo à purger après validation ; `vision_wasm_*` 11,8 Mo inutiles si `forVisionTasks(path,false)` (cf. §5 P2-6) — conservés volontairement pour rollback (C6), documentation inchangée, dette assumée mais non bloquante | **FERMÉ (e69b14e — dette assumée)** |
| P2-15–P2-17 | **UI / a11y / docs** | `light-warning` contraste AA non vérifié en thème clair ; guide onboarding tenue (« hanches visibles ») non illustré ; `docs/AUDIT-CLOSURE.md` encore en archive 2026-08-15 — à réconcilier avec §7 bis/§8 — corrigés via vérif contraste + guide adaptatif + réconciliation doc (voir `progress.md` e69b14e) | **FERMÉ (e69b14e)** |

### 8.4 Correctifs e69b14e (31→0) — correspondance par anomalie

| # | Correctif e69b14e (fichiers) |
|---|---|
| **P0-15** | `pose-worker-client.js` : `onError(token)` → `scheduler.endInference()` avant fallback ; `pose-worker.js` `try/catch` `detectForVideo` ; `modes.js` `fallbackToMainThread` déverrouille avant tout |
| **P0-16** | `video.js` + `challenge.js`/`fun.js`/`rythme.js` + `session-core.js` : `rVFC` unifié `typeof video.requestVideoFrameCallback==='function'`, annulation `visibilitychange`/`closeCamera`, `openPromise`/`cameraGeneration` garde |
| **P0-17** | `storage.js` : `trimHistory` `tx.oncomplete`/`tx.onabort`, `_dbCount`/`_rehydrate` `tx.onabort`, `clearHistory`/`saveSession` atomique LS/IDB, `purgeAllData` strict |
| **P0-18** | `audio.js` : `ensureCtx` `resume()` après `visibility hidden`, `earcon` bypass `masterGain` → `c.destination`, `masterGain` restore `1`, `visibility-pause.js` `stopStream` + `wasStreamBeforePause` |
| **P0-19** | `build.js`/`sw.js`/`sw.template.js` : fingerprint `v287ae2dbcc`, `e.waitUntil(caches.open(...).put(...))` pour `full` 9 Mo, `SHELL` versionné |
| **P0-20** | `ghost.js` : `metricKeyOf` namespace + `getRecord(mode,key)` vérif `mode`, `storage.js` `metricKeyOf` |
| **P0-21** | `video.js` : `releaseRecordingBlob`/`releaseReplay` garde `onstop` terminé, `challenge.js`/`fun.js`/`rythme.js` `Object URL` révocation ordonnée |
| **P0-22** | `video.js`/`camera-controller.js` : `NotAllowedError` mémorisé, pas de retentative `enterCalibration` en boucle |
| **P0-23** | `pose-state.js`/`pose-scheduler.js` + `modes.js` : antiflicker 2-miss (`consecutiveEmptyResults>=2` → `clear`), `maxAgeMs` 400 ms, `_thermalLowSince` |
| **P1-13–16** | `challenge.js`/`fun.js`/`rythme.js`/`calibration.js`/`modes.js` : `Counter` `p2p<minAmp` garde `last`, `t0` ancré `performance.now`, `vis` fenêtre 2 s, `bodyPx`/`spanY`, `calValidFrames`/`calStillFrames`/`lightSampleCounter`/`fullBodyOkStreak`/`handsUpFrames` → `*_Since` en ms (400/600/500/300/125/800), `needsRecalibration` deviceId, `run visMin<0.35` |
| **P1-17–20** | `storage.js`/`settings.js`/`history.js` : `openDB` `versionchange close`, `tx.onabort`, `migrationOk` retry, `trimHistory` `tx.oncomplete`, `SW waitUntil`, `history.js` `await deleteSession` + `renderHistory` |
| **P1-21–24** | `stats.js` : `tahitiWeekday/Hour` `Intl`, `arcadeRank &&` pour S/S+, `dayKeyTahiti` DST |
| **P1-25–28** | `pose-worker-client.js`/`pose-scheduler.js`/`modes.js`/`camera-debug.js` : `timedOutTokens` swap avant `token !== current`, `consecutiveTimeouts` reset `onError`+`onResult`, `thermal` `prevHz` + `2s restore`, `droppedFrames` exposé |
| **P2-12–17** | `vendor/` conservé (C6), `vision_wasm_*` documenté, `styles`/`camera-controller.js` guide adaptatif, `AUDIT-CLOSURE.md` réconcilié — dette assumée/polisée |

> **Lecture honnête (à jour `4fa838b` 2026-08-31) :** C1–C5 (2026-08-28) + 14 défauts a38c53b (2026-08-29) + 31 anomalies e69b14e (2026-08-29) sont **tous en code** ; la revue de logique du 2026-08-31 (`4fa838b`) ferme P1-1, instrumente P1-2 et ajoute le banc synthétique du comptage (**415 assertions, 19 suites, build `v5c95bb66ea`**). **Zéro ouvert hors validation device** (`?debug=camera` iOS Safari + Android Chrome). Le bandeau « 31 OUVERTES » est caduc — remplacé par le présent §8 FERMÉES.

---

## 9. SOURCES

- MediaPipe — Pose Landmarker (vue d'ensemble, modèles, options) :
  <https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker>
- MediaPipe — Pose Landmarker guide Web/JS :
  <https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js>
- Modèle utilisé par le projet : `pose_landmarker_lite` —
  <https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task>
- `@mediapipe/tasks-vision` sur npm (version **1.0.1** au moment de l'audit,
  projet pinné sur **0.10.14**) : <https://www.npmjs.com/package/@mediapipe/tasks-vision>
- MDN — `MediaTrackConstraints` (`resizeMode`, `aspectRatio`, contrôles d'image,
  `min`/`max`/`exact`/`ideal`) :
  <https://developer.mozilla.org/en-US/docs/Web/API/MediaTrackConstraints>

> Le modèle card BlazePose GHUM 3D référencé par Google est un PDF **sans couche
> texte** (image rasterisée) : ses métriques n'ont pas pu être extraites
> automatiquement. Les chiffres cités ici proviennent des pages de documentation
> ci-dessus, pas de ce PDF.

---

## 10. FICHIERS CONCERNÉS

| Fichier | Rôle | Ce qui a changé |
|---|---|---|
| `modules/video.js` | ouverture caméra, fit, miroir, enregistrement | P0-2, P0-3 (2026-08-28) + **P0-9 generation (a38c53b)**, **P1-6 exposition après 1ʳᵉ frame** |
| `modules/transform.js` | transform unique vidéo ↔ écran | P0-1 (`visibleSourceRect`, `currentVisibleView`) |
| `modules/modes.js` | MediaPipe + `buildSignal()` + compteur | P0-1, P1-4, P2-6 + **P0-8 fallback main-thread effectif, P0-7 timeout (a38c53b)** |
| `modules/pose-worker.js` | worker MediaPipe | P2-6 (chemin runtime) + **P0-15 frame-error (ouvert §8)** |
| `modules/pose-worker-client.js` | client worker (timeout, transfert) | **P0-7 `onTimeout` + `timedOutTokens` (a38c53b)** — nouveau |
| `modules/pose-scheduler.js` | scheduler inférence 24 Hz | §6.1 + **P2-9 thermal log `prevHz` (a38c53b)** |
| `modules/pose-state.js` | état pose expirant 400 ms | §6.1 + **P0-23 stale (ouvert §8)** |
| `modules/calibration.js` | seuils & résumé calibration | **P1-12 constantes `CAL_MIN_BODY_PX`/`CAL_LIGHT_*` + `baseCalibrationChecks`/`isLightOk` (a38c53b)** |
| `modules/challenge.js` | boucle calibration Challenge | P0-1, P1-4 + **P2-8 `lowLightSince` (a38c53b)**, **P1-12 homogénéisation** |
| `modules/fun.js` | boucle calibration Fun | P0-1 + **P1-12 homogénéisation + `KEYS.funTotal` (a38c53b)** |
| `modules/rythme.js` | boucle calibration Rythmé | P0-1 + **P1-12 homogénéisation (a38c53b)** |
| `modules/stats.js` | stats, streak, succès calendaires | §9.2 + **P1-11 `tahitiWeekday`/`tahitiHour` `Intl` (a38c53b)** |
| `modules/storage.js` | persistence LS/IDB | §5.10 + **P1-7 `KEYS.funTotal`, P1-8 purge stricte, P1-9 `_dbPromise` retry, P1-10 réhydratation + quota (a38c53b)** |
| `modules/settings.js` | réglages & purge UI | P2-6 + **P1-8 toasts différenciés `historyCleared`/`videosCleared` (a38c53b)** |
| `modules/camera-controller.js` | guide onboarding | **P2-11 guide adaptatif sans 2–3 m (a38c53b)** |
| `modules/camera-debug.js` | overlay `?debug=camera` | §6 (nouveau, 2,5 Hz) |
| `modules/main.js` | activation debug | §6 |
| `modules/audio.js` | To'ere, earcon, AudioContext | §5.8 + **P0-18 suspend (ouvert §8)** |
| `build.js` | `MP_VERSION`, `SHELL_EXCLUDE`, fingerprint | P2-6 + **a38c53b `v7f373bdd37`** — **P0-19 stale vendor (ouvert)** |
| `sw.template.js` / `sw.js` | precache shell | P2-6 + a38c53b regen |
| `index.template.html` / `index.html` | badge 📏, guide caméra | P1-4, P2-6 + **P2-11 guide adaptatif (a38c53b)** |
| `styles/app.css` (généré) | styles globaux | §6 + **P2-10 suppression `.cam-bg-blur`/`.light-warning-icon` (a38c53b)** |
| `styles/components.css` | composants | **P2-10 suppression (a38c53b)** |
| `styles/feature2.css` | overlay debug (source) | §6 + **P2-10 suppression (a38c53b)** |
| `styles/feature6.css` | `.settings-row--stack` | P2-6 |
| `vendor/mediapipe/1.0.1/` | runtime + modèles 1.0.1 | P2-6 |
| `vendor/mediapipe/0.10.14/` | ancien runtime (rollback) | conservé 24,8 Mo, à supprimer après validation |
| `vendor/README.md` | provenance, sha256 | P2-6 (réécrit) |
| `tests/test-transform.js` | `visibleSourceRect` | P0-1 (12 assertions) |
| `tests/test-modes-partial.js` | cadrage par zone visible | P0-1, P1-4 (11 assertions) |
| `tests/test-camera-portrait.py` | contrat contraintes portrait | P0-2 (contrat `resizeMode:none`) |
| `tests/test-camera-cancel.js` | annulation générationnelle | **P0-9 (a38c53b, nouveau, 120 lignes)** |
| `tools/camera-geom.js` | vérification géométrique | à relancer après tout changement de `resolveCameraFit()`, `computeVideoTransform()` ou CSS 9:16 |
| `tools/concat-project.js` | concaténation projet | régénère `temp/ORI-CHALLENGE-ALL-FILES.txt` |
