# vendor/mediapipe — MediaPipe Tasks Vision (versionné localement)

## Pourquoi

Offline réel dès le premier lancement : plus aucune dépendance runtime au CDN
(`cdn.jsdelivr.net`, `storage.googleapis.com`). Tous les assets MediaPipe sont
servis depuis la même origine que l'app et précachés par `sw.js` (cache-first).

## Version courante : **1.0.1** (migré le 2026-08-28)

Ancienne version : 0.10.14 (août 2024). La migration a été faite après
vérification que l'API de `PoseLandmarker` est **strictement identique** entre
les deux : mêmes options (`numPoses`, `minPoseDetectionConfidence`,
`minPosePresenceConfidence`, `minTrackingConfidence`, `outputSegmentationMasks`),
mêmes valeurs par défaut, mêmes types de retour (`landmarks`, `worldLandmarks`,
`segmentationMasks`). Voir `docs/AUDIT-CAMERA-POSE.md` §P2-6.

> L'ancien dossier `0.10.14/` (~24,8 Mo) est conservé le temps de la
> validation terrain. Il n'est plus référencé par le code ni par le service
> worker : il peut être supprimé sans risque une fois la migration validée sur
> appareil réel.

## Contenu (`vendor/mediapipe/1.0.1/`)

| Fichier | Taille (o) | Sha256 |
|---|---:|---|
| `vision_bundle.mjs` (entrée ESM) | 155 439 | `d885630c297c0b20b1fe86096cb06291c4c8080876f27852e724f24ac603713f` |
| `wasm/vision_wasm_internal.js` (glue SIMD) | 323 377 | `e170ee67dd4e16c1a6fcd8840a206687e5a59b22c20e4a902bc445b095454d73` |
| `wasm/vision_wasm_internal.wasm` (SIMD) | 11 756 954 | `8da277a733926eacd0474b8704b36742d6ec3231c57a860c5b889dff8f1df886` |
| `wasm/vision_wasm_nosimd_internal.js` | 323 180 | `e81d715a3d42cc3373602eb2f7aff795d164934db680e32496b65dab537f9658` |
| `wasm/vision_wasm_nosimd_internal.wasm` | 10 960 242 | `a28483cd42e74e855bf5ebdb6b40d9b66a5b49e35e95020bc97669e6822a3192` |
| `pose_landmarker_lite.task` (modèle, **précaché**) | 5 777 746 | `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` |
| `pose_landmarker_full.task` (modèle, **à la demande**) | 9 398 198 | `4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad` |

**Précaché** ≈ 29,3 Mo. Le modèle `full` est servi depuis la même origine mais
volontairement exclu du précache (voir `SHELL_EXCLUDE` dans `build.js`) : il
alourdirait le premier lancement de ~9 Mo pour un usage minoritaire. Il est mis
en cache par le service worker à son premier chargement, donc l'offline reste
réel après activation.

### Note sur `vision_wasm_module_internal.*`

Le package 1.0.1 contient aussi `wasm/vision_wasm_module_internal.js/.wasm`
(~11,8 Mo). Ils ne sont **pas** nécessaires : MediaPipe ne les charge que si
l'on appelle `FilesetResolver.forVisionTasks(path, true)`. Le projet passe un
seul argument, donc seuls `vision_wasm_internal.*` (SIMD) et
`vision_wasm_nosimd_internal.*` (repli) sont requis. Économie : ~11,8 Mo.

### Note sur le modèle `lite`

Le fichier `pose_landmarker_lite.task` de 0.10.14 et celui de 1.0.1 ont le
**même sha256** : le modèle n'a pas changé, seul le runtime a évolué.

## Sources (téléchargés le 2026-08-28)

- `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/` (bundle + wasm)
- `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task`
- `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task`

Licence : Apache-2.0 (package `@mediapipe/tasks-vision`).

## Comment le code les consomme

- `modules/modes.js` :
  `import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/1.0.1/vision_bundle.mjs'`
- `modules/pose-worker.js` : même import (l'import statique ne peut pas être
  interpolé, donc le chemin est en dur dans les deux fichiers — **à garder
  alignés**).
- `FilesetResolver.forVisionTasks(VENDOR_BASE + 'wasm/')` → la glue charge
  `vision_wasm_internal.js` (+ nosimd selon le support SIMD) et résout le
  `.wasm` relatif à ce dossier (`scriptDirectory`/`locateFile`).
- `baseOptions.modelAssetPath` = `MODELS.lite` ou `MODELS.full` selon le
  réglage « Qualité d'analyse » (`settings.poseModel`).

## Mise à jour vers une nouvelle version

1. Télécharger le nouveau package + modèles dans `vendor/mediapipe/<version>/`.
   Ne prendre que `vision_bundle.mjs`, `wasm/vision_wasm_internal.{js,wasm}` et
   `wasm/vision_wasm_nosimd_internal.{js,wasm}` — **pas** les `*_module_*`.
2. Mettre à jour `MP_VERSION` dans `build.js` (source unique de vérité pour le
   shell et l'empreinte).
3. Mettre à jour les chemins d'import dans `modules/modes.js` et
   `modules/pose-worker.js`.
4. Vérifier que l'API `PoseLandmarker` n'a pas changé (comparer `vision.d.ts` :
   `PoseLandmarkerOptions` et `PoseLandmarkerResult`).
5. `node build.js` — **rien d'autre** : le nom de cache et la liste SHELL sont
   calculés automatiquement depuis le contenu des sources. Il n'y a plus de
   `const CACHE` ni de liste SHELL à maintenir à la main.
6. Re-mesurer les sha256 et mettre à jour ce tableau.
7. Supprimer l'ancien dossier `vendor/mediapipe/<ancienne>/` une fois validé.
