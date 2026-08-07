# OFFLINE-STATUS — ORI-CHALLENGE

> Statut honnête de l'offline PWA (2026-08-06, après passe audit P0-10).
> La règle : ne pas prétendre « offline complet » si une dépendance vient
> encore du réseau sans cache.

## Ce qui est précaché (install du Service Worker, cache-first)
- Shell : `/`, `index.html`, `manifest.json`, 4 icônes PNG.
- Styles : les 7 fichiers `styles/*.css`.
- **Tous** les 23 modules JS `modules/*.js` (après la passe audit : les 3
  modules manquants `calibration.js`, `pose-scheduler.js`, `transform.js`
  ont été ajoutés à la liste SHELL).

## Ce qui est mis en cache au premier chargement RÉUSSI (cache-first ensuite)
- MediaPipe : `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14`
  (JS + WASM) et `https://storage.googleapis.com/.../pose_landmarker_lite.task`
  (modèle). URLs versionnées → immuables → cache-first sûr. À partir de la
  2ᵉ session (après une session en ligne), le modèle et le WASM sont servis
  depuis le cache : **calibration et runs fonctionnent hors-ligne**.

## Ce qui n'est PAS garanti sans réseau
1. **Premier lancement hors-ligne** : sans le moindre accès réseau, ni le JS
   MediaPipe ni le modèle `.task` ne sont présents → la calibration/le run ne
   peuvent pas démarrer. Le shell s'affiche, mais pas l'inférence.
2. Le navigateur peut rejeter la mise en cache si le quota est plein (rare).
3. Blobs et réponses privées : jamais cachés (pas de cache de données
   utilisateur) — c'est voulu.

## Pour atteindre l'offline réel complet (manuel, documenté)
1. Télécharger une fois :
   - `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm/*` →
     `vendor/mediapipe/wasm/` ;
   - `pose_landmarker_lite.task` → `vendor/mediapipe/model/`.
2. Modifier `modes.js` : importer `FilesetResolver.forVisionTasks` depuis les
   chemins locaux + `modelAssetPath` local.
3. Ajouter ces assets à `SHELL` (avec hash de version dans le nom).
4. Re-tester sur device : installation → premier online → mode avion → run.

## Synthèse
| Scénario | Résultat |
|---|---|
| 1er lancement en ligne → mode avion ensuite | **Offline complet** (shell + modules + MediaPipe en cache) |
| Lancement direct hors-ligne (jamais vu le réseau) | Shell + UI affichés ; modèle MediaPipe indisponible → calibration/run impossibles |
| Mise à jour (nouvelle version SW) | Activation avec `skipWaiting` + purge des vieux caches ; l'UI ne bloque pas sur un asset manquant (fallback 404 pour les assets, `index.html` pour les navigations) |
