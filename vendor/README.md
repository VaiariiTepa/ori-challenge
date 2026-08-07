# vendor/mediapipe — MediaPipe Tasks Vision 0.10.14 (versionné localement)

## Pourquoi
Offline réel dès le premier lancement : plus aucune dépendance runtime au CDN
(`cdn.jsdelivr.net`, `storage.googleapis.com`). Tous les assets MediaPipe sont
servis depuis le même origine que l'app et précachés par `sw.js` (cache-first).

## Contenu

| Fichier | Taille | Sha256 |
|---|---|---|
| `vision_bundle.mjs` (entrée ESM) | 136 870 o | `e77f281f9619150d937023c355bae170e9120e3b9e43f1e23a2a7bee07197669` |
| `wasm/vision_wasm_internal.js` (glue SIMD) | 209 826 o | `9440cf0cc0cea21800e31581ec32aeedcc5fbf9df4509796bbc7d3f99e52ab9c` |
| `wasm/vision_wasm_internal.wasm` (SIMD) | 9 423 986 o | `f82a8e6c05e08a44cc9f9e7ec5f845935bcbb1b1500ebe8c2f4812fb4e2917dc` |
| `wasm/vision_wasm_nosimd_internal.js` | 209 735 o | `abe9b6fbeaf86fcb53a5edce3926c82ccb0619e18fed4d9d9ce561ee7f55e054` |
| `wasm/vision_wasm_nosimd_internal.wasm` | 9 294 247 o | `38b61feab2fd7934e05cbe9f68baa308978a5e3b7f85c1913bb8ae89b8ef8b97` |
| `pose_landmarker_lite.task` (modèle) | 5 777 746 o | `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` |

Total ≈ 24,8 Mo. Fichiers immuables (URLs versionnées) → cache-first sûr.

## Sources (téléchargés le 2026-08-06)
- `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/` (bundle + wasm)
- `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`

Licence : Apache-2.0 (package `@mediapipe/tasks-vision`).

## Comment le code les consomme (`modules/modes.js`)
- `import { FilesetResolver, PoseLandmarker } from './vendor/mediapipe/0.10.14/vision_bundle.mjs'`
- `FilesetResolver.forVisionTasks('./vendor/mediapipe/0.10.14/wasm')`
  → la glue charge `vision_wasm_internal.js` (+ nosimd selon support SIMD)
  et résout le `.wasm` relatif à ce dossier (`scriptDirectory`/`locateFile`).
- `baseOptions.modelAssetPath = './vendor/mediapipe/0.10.14/pose_landmarker_lite.task'`

## Mise à jour (future version)
1. Télécharger le nouveau package + modèle dans `vendor/mediapipe/<version>/`.
2. Mettre à jour les chemins dans `modules/modes.js` et la liste `SHELL` de `sw.js`.
3. Bumper `const CACHE` dans `sw.js` (nouvelle génération de cache).
4. Re-mesurer les sha256 et mettre à jour ce tableau.
