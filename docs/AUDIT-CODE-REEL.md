# AUDIT-CODE-REEL — ORI-CHALLENGE

> **Archive datée.** Ce document décrit une revue antérieure. Pour les défauts ouverts, les correctifs actuels et les tests réellement exécutés, lire [STATUS.md](STATUS.md). Les mentions de clôture ci-dessous restent limitées à leur date et à leur périmètre.

> ---
> ⚠️ **DOCUMENT D'ARCHIVE** — instantané historique, conservé pour la traçabilité.
> Il décrit l'état du projet **à la date indiquée ci-dessous**, pas l'état actuel.
> Plusieurs points ont évolué depuis ; **ne pas s'en servir pour décider d'un
> travail à faire**. Références à jour :
> - `docs/AUDIT-CAMERA-POSE.md` — audit caméra / pose, correctifs appliqués
> - `vendor/README.md` — version MediaPipe courante et procédure de mise à jour
> - `docs/OFFLINE-STATUS.md` — statut offline réel
> - `.workbuddy-ai/memory/MEMORY.md` — point d'entrée pour les agents
>
> En particulier : MediaPipe est passé en **1.0.1** le 2026-08-28 (cet archive
> peut encore mentionner 0.10.14), et le cache du service worker est calculé
> automatiquement par `build.js` (plus de « v25 » manuel).
> ---


> Audit code-level réalisé sur le code réellement exécuté (pas la doc, pas les
> commentaires). Cartographie + matrice d'anomalies. Dernière mise à jour :
> 2026-08-06 (passe audit P0/P1/P2).

---

## 1. CARTOGRAPHIE INTERNE (vérifiée dans le code)

### Point d'entrée
`index.html` charge `modules/main.js` (type=module, fin de body). Aucun
framework, aucune dépendance JS locale : **GSAP n'est pas importé** (la doc
l'annonce — voir CODE-DOCUMENTATION-DELTA.md).

### Ordre de chargement
`main.js` → `state.js` (singleton, aucun effet de bord DOM) →
`router.js` (écoute `popstate` + `history.replaceState` à l'import) →
`storage.js` (aucun effet de bord) → `modes.js` (importe la CDN MediaPipe
`@mediapipe/tasks-vision@0.10.14` — **dépendance réseau obligatoire au 1er
lancement**) → `video.js` (crée `video`/`overlay` à l'import, pas de caméra) →
`magic.js` (aucune boucle au chargement — vérifié, `raf=null`) → 3 flux de mode
(`challenge.js`/`fun.js`/`rythme.js`, listeners attachés, garde de mode) →
`views.js`/`history.js`/`settings.js`/`onboarding.js`/`packs.js`/`pwa.js`
(registerSW au `load`).

### Écrans (router : `#screen-*`, pile + back matériel via popstate)
`splash → home → config | fun-config | rythme-config → calibration → countdown
→ run → result | stats | history → history-detail | settings`. Écrans
transitoires : `countdown`, `run` (jamais de back vers eux). `TERMINAL =
{countdown, run, result}` → back = accueil + cleanup `onBack`.

### État global
`state.data = { currentScreen, selectedMode, calibration, isCalibrated }` +
état de session par module (`session.*`, `fun.*`, `rythme.*`).

### Cycles de vie (propriétaires + cleanup — détails dans RESOURCE-LIFECYCLE.md)
- **Caméra** : `video.js openCamera/closeCamera/nextCamera` — `openPromise`
  anti-concurrence, stop de l'ancien stream, `loadedmetadata` timeout 1,5 s,
  `play()` non bloquant, miroir via CSS `scaleX` (pas de double inversion).
- **MediaPipe** : `modes.js loadModel` (promesse mémorisée, fallback CPU),
  `detect` via `pose-scheduler` (une inférence, cap 24 Hz, rendu découplé).
- **RAF/VFC** : boucles calibration/run possédées (`calVfc/calRaf/session.raf/…`)
  + annulées au back ; `scheduleOverlayDraw()` (challenge) désormais annulable.
- **Audio** : `audio.js playTrack/stopPlayback/setRate/fadeOut/earcon` +
  `createAudioCapture/stopAudioCapture` (replay) + fade silence Rythmé.
- **MediaRecorder** : `video.js startRec/stopRec` — `stopPromise` partagée
  (idempotent), timeout 1,5 s, onerror.
- **ObjectURL** : replay (`lastReplayUrl`) révoquée au remplacement/back ;
  partage fallback révoqué à +1,5 s (anchor retirée après le clic).
- **IndexedDB** : `storage.js openDB` — connexions fermées par
  `clearVideos/purgeAllData` ; `trimVideos(5)`.

### Stockage
localStorage : `faarapu-history`, `faarapu-calibration`, `ori-settings`,
`ori-onboarding`, `ori-name`, `fun_total_points`. IndexedDB
`ori-challenge-db` v1, store `videos` (index `date`).

### CDN
`cdn.jsdelivr.net` (tasks-vision JS + WASM) et `storage.googleapis.com`
(modèle `.task`). Non embarqués → limite offline (voir OFFLINE-STATUS.md).

### innerHTML / eval / Function
Aucun `eval`/`new Function`/`insertAdjacentHTML`/`outerHTML`. `innerHTML`
restants : contenu statique/constantes (MODES, packs, docs HTML statiques) —
**plus aucun rendu de données stockées via innerHTML** (history.js corrigé →
textContent).

---

## 2. MATRICE DES ANOMALIES

| ID | Prio | Fichier / fonction | Comportement observé | Cause probable | Impact | Correction appliquée | Statut |
|---|---|---|---|---|---|---|---|
| A-01 | **P0** | `magic.js` — méthode `trigger()` absente | `challenge.js`, `fun.js`, `rythme.js` appellent `magic.trigger(...)` mais elle n'existait pas | Régression/oubli lors de la refonte magic | **TypeError → crash de la boucle run** dès le 1er déclenchement en Challenge (magic ON), Fun (toujours ON) et Rythmé (ON par défaut) — jamais détecté car le E2E ne couvre que Challenge sans magic | `trigger(lmPoint, intensity)` ajoutée (spawn ancré, intensité 1-5 / 2-8 Fun) + garde `!lmPoint` | **Corrigé** — test-magic.js 17/17 |
| A-02 | **P0** | `rythme.js` — `startRec` jamais appelé | `startRec` importé mais aucune invocation : recorder jamais démarré en Rythmé | Oubli lors de la construction du flux Rythmé | Aucun replay/vidéo sauvegardé en Rythmé (`stopRec` → null) ; partage vidéo impossible | `startRec(audioOk ? createAudioCapture() : null)` inséré au début du run | **Corrigé** — vérifié code + E2E ; preuve device (blob audio) à faire |
| A-03 | **P0** | `audio.js` — import utilisateur sans validation | `importUserTrack(file)` acceptait tout fichier (aucune limite taille/MIME) | Absence de garde | Fichier de plusieurs Go → mémoire/OOM ; format inattendu → decodeAudioData échec silencieux | `validateAudioFile()` (≤50 Mo, MIME audio, extension) + message d'erreur explicite dans le handler | **Corrigé** — test-audio-loop.js (7 assertions) |
| A-04 | **P0** | `video.js startRec` / `audio.js` | Replay = `canvas.captureStream(30)` sans piste audio → vidéo muette même en Rythmé | La musique n'était pas routée vers le flux enregistré | Replay Rythmé « annoncé avec audio » sans son | `createAudioCapture()` (MediaStreamAudioDestinationNode sur masterGain) + pistes audio ajoutées au flux recorder ; fallback propre si non supporté | **Corrigé (code)** — preuve audio-in-blob sur device requise |
| A-05 | **P0** | `sw.js` — offline trompeur | Commentaire « Offline complet » alors que SHELL omettait 3 modules (`calibration.js`, `pose-scheduler.js`, `transform.js`) et que MediaPipe CDN n'était jamais mis en cache | Liste shell manuelle + origine CDN exclue du cache | Offline partiel au 2e lancement (modules manquants réseau) ; modèle jamais hors-ligne | SHELL complété (modules applicatifs + Worker pose) + cache-first runtime pour les ressources locales + commentaire honnête | **Corrigé** (offline réel : MediaPipe vendored `vendor/mediapipe/0.10.14/` + `sw.js` SHELL v25 cache-first dès l'install) — voir OFFLINE-STATUS.md |
| A-06 | **P1** | `history.js renderHistory` — injection | Données stockées (`s.mode`, `s.score`, `s.date`) interpolées dans `item.innerHTML` | Choix initial de concaténation | localStorage altéré → XSS / HTML injecté | Titre/sous-titre rendus via `textContent` | **Corrigé** |
| A-07 | **P2** | `challenge.js tickCalibration` — RAF non suivis | 5× `requestAnimationFrame(drawOverlay)` sans poignée (non annulables) | Refactor partiel | Un dessin orphelin après back (mineur) ; violation règle 14 | `scheduleOverlayDraw()` (1 RAF en attente max) + cancel dans `stopCalLoop` | **Corrigé** |
| A-08 | **P2** | `magic.js loop()` — pas de garde `document.hidden` | La boucle dessine même onglet caché | Absence de garde | Gaspillage GPU/batterie en arrière-plan | Skip du dessin quand `document.hidden` (RAF conservé pour reprise) | **Corrigé** |
| A-09 | **P2** | `rythme.js tickRythme` — pas de fade de silence | Cadence à zéro → la musique restait au même volume | Absence du comportement produit « fade sur silence » | Incohérence produit (§8) | `markMovement/updateSilenceFade/resumeAudioFromMovement` câblés (2 s → 0 en 1,5 s ; reprise 0,5 s) | **Corrigé** — test-audio-loop.js (5 assertions) |
| A-10 | **P1** | `visibility-pause.js` + modes | Passage en arrière-plan pendant un run | Absence | Batterie/temps non maîtrisés pendant un run | Pause du traitement, audio, recorder et piste caméra ; reprise ou abandon explicite | **Corrigé (code)** — device requis |
| A-11 | **P1** | `packs.js playPackChime` | `new AudioContext()` + `ctx.close()` par sélection de pack | Choix d'isolation | Léger coût ; risque de `suspend` iOS si hors geste (rare, bouton = geste) | Aucune (comportement acceptable) | **Documenté** |
| A-12 | **P1** | `fun.js advanceChallenge` | `challengeProgress` `case 'move'` renvoie 1 par événement de mouvement | Définition produit | Progression d'un défi mesurable mais pas strictement « départ » | Gardé (mesurable, FPS-indépendant) | **Documenté** |
| A-13 | **P0 (couverture)** | `tests/test-back-full.py` | Le E2E ne parcourt que Challenge (magic OFF) — Fun/Rythmé jamais exercés | Pas de flux caméra dédié | C'est pourquoi A-01/A-02 ont survécu | E2E étendu ? : pas encore — ajout d'un parcours Fun/Rythmé à prévoir (caméra simulée) | **Ouvert** — P2 |
| A-14 | **P1** | `video.js applyMirror` | Miroir front appliqué par CSS `scaleX` sur vidéo + canvas — cohérent entre surfaces | Choix d'architecture | Double miroir si un canvas oublie le flag | Aucun (vérifié : les canvas sont reflétés ensemble, pas de double) | **Vérifié code** — device requis |

---

## 3. LIMITES REQUÉRANT DU MATÉRIEL / HTTPS / ASSETS

- Preuve audio réellement présent dans le blob replay (Rythmé) : **device/HTTPS**.
- Alignement squelette < 8 px (16:9, 4:3, 9:16), miroir front/back : **device**.
- Flip rapide ×5 avec une seule caméra active : **device**.
- Comportement `visibilitychange` pendant un run (pause ou continuité assumée) :
  **décision produit + device**.
- Offline complet dès le premier lancement : nécessite de **télécharger et
  versionner** WASM MediaPipe + modèle `.task` (voir OFFLINE-STATUS.md).
- Orientation portrait (lock) : PWA installée / navigateurs mobiles uniquement.
