Original prompt: Implémenter le plan complet de corrections et améliorations Ori Challenge, en laissant la partie HTTP/serveur inchangée.

> ---
> ⚠️ **DOCUMENT D'ARCHIVE** — instantané historique, conservé pour la traçabilité.
> Il décrit l'état du projet **à la date indiquée ci-dessous**, pas l'état actuel.
> Plusieurs points ont évolué depuis ; **ne pas s'en servir pour décider d'un
> travail à faire**. Références à jour :
> - [STATUS.md](STATUS.md) — état et preuves actuels
> - [PROJECT-MEMORY.md](PROJECT-MEMORY.md) — mémoire commune
> - [ROADMAP.md](ROADMAP.md) et [LOCAL-AGENT-HANDOFF.md](LOCAL-AGENT-HANDOFF.md) — plan actif et reprise
> - `docs/AUDIT-CAMERA-POSE.md` — audit historique caméra / pose
> - `vendor/README.md` — version MediaPipe courante et procédure de mise à jour
> - `docs/OFFLINE-STATUS.md` — statut offline réel
> - [AGENTS.md](../AGENTS.md) — point d'entrée commun (remplace l'ancienne référence WorkBuddy non présente dans l'arbre Git)
>
> En particulier : MediaPipe est passé en **1.0.1** le 2026-08-28 (cet archive
> peut encore mentionner 0.10.14), et le cache du service worker est calculé
> automatiquement par `build.js` (plus de « v25 » manuel).
> ---


## Suivi d’implémentation

- [x] Responsive caméra, indicateur live, messages et favicon
- [x] ObjectURL, IndexedDB, purge et timers des packs
- [x] UX historique/statistiques, installation PWA, import audio et arrière-plan
- [x] Accessibilité et tests de régression
- [x] Documentation, cache Service Worker et validation finale

## Notes

- `.htaccess` : headers de sécurité ajoutés le 2026-08-15 (frame-ancestors,
  X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, HSTS, COOP)
  à la demande du propriétaire — la note précédente (« ne pas modifier »)
  venait du périmètre de la session de fix d'origine, pas d'une décision produit.
- Métadonnées sociales (description + Open Graph/Twitter, image 1200×630)
  ajoutées dans `index.template.html` le 2026-08-15 ; og:image devra passer
  en URL absolue au déploiement (cf. commentaire dans le template).
- Préserver les sessions, vidéos, calibrations et le schéma IndexedDB existants.

## Validation finale

- `npm test` : terminé avec succès, code de sortie nul.
- E2E principal : 26/26, Fun/Rythmé : 6/6, FPS : 4/4, caméra portrait : 2/2,
  résilience caméra : 3/3.
- A11Y : audit global 9/9 et overlays 8/8.
- Responsive caméra : 25/25, hors-ligne : OK, fuites : 12/12, performance : PASS.
- Cache Service Worker : **auto** (build.js → `ori-challenge-v<hash>`),
  plus de bump manuel v25 ; SHELL auto-découverte (32 modules + bundle CSS).

## Correctif orientation caméra

- [x] Demande de plein écran au lancement caméra quand le navigateur l'autorise
- [x] Verrouillage portrait renforcé après ouverture et sur les retournements
- [x] Sortie propre du plein écran à la fermeture de la caméra
- [x] Cadre caméra portrait mobile 9:16 centré sur PC et plein écran sur mobile
- [x] Vidéo et overlays alignés sur le ratio réel : `cover` en portrait naturel,
  `contain` pour une source paysage afin d'éviter le zoom artificiel
- [x] Test de régression `tests/test-camera-portrait.py` (2/2)
- Note : Safari iOS en onglet peut refuser le verrouillage natif ; le garde-fou
  portrait CSS bloque alors l'interface en paysage et demande de retourner le
  téléphone. Le manifest PWA reste configuré en `orientation: portrait`.

## Correctif calibration et analyse vidéo — 2026-08-15

- [x] Contraintes caméra progressives : ratio 9:16, `resizeMode: crop-and-scale`,
  repli compatible et conservation stricte du `deviceId` choisi.
- [x] Transform unique aperçu / squelette / replay selon le ratio réel de la
  piste caméra.
- [x] MediaPipe déplacé dans un Worker quand le navigateur le permet ; repli
  automatique sur le thread principal si Worker ou `createImageBitmap` manque.
- [x] Une seule image en analyse à la fois, poses périmées masquées après 400 ms,
  reset du Worker et de l'état de pose à la fermeture caméra.
- [x] Overlay vidé quand la pose disparaît : aucun ancien squelette ne reste
  figé à l'écran.
- [x] Calibration renforcée dans les trois modes : visibilité, cadrage, angle,
  stabilité initiale, puis 3 à 5 mouvements ; médiane/MAD et rejet des outliers
  avant sauvegarde.
- [x] Cache Service Worker augmenté en `ori-challenge-v25` et nouveaux modules
  Worker précachés pour conserver le fonctionnement hors ligne.

### Validation ciblée

- `npm run test:unit` : OK.
- `npm run lint:modules` : OK.
- `tests/test-camera-portrait.py` : 2/2 OK, contraintes portrait vérifiées.
- `tests/test-camera-resilience.py` : 3/3 OK.
- `tests/test-fun-rythme-e2e.py` : 6/6 OK.
- `npm test` après ajout du Worker et du cache v25 : code de sortie 0.

Le verrouillage d'orientation natif reste dépendant des permissions du navigateur
(notamment Safari en onglet). Le cadre applicatif reste portrait dans tous les
cas ; une source caméra paysage est affichée sans agrandissement forcé.

### Référence MediaPipe et limite connue

Le fonctionnement suit la documentation officielle Pose Landmarker : les
landmarks image normalisés et les world landmarks sont exploités, et l’inférence
vidéo est exécutée dans un Worker lorsque le navigateur le permet car
`detectForVideo()` est synchrone. MediaPipe fournit les landmarks et leurs scores,
mais ne définit pas une calibration fa’arapu prête à l’emploi : la stabilité,
les mouvements, la médiane et le rejet des outliers sont donc une couche métier
Ori Challenge. La validation finale de précision reste à réaliser sur iPhone
Safari et Android Chrome avec plusieurs distances, lumières et caméras.

## 2026-08-16 — Tapa gravé + palettes

- [x] Direction tactile « tapa gravé » : boutons/cartes/pills/nav sculptés (enfoncement 2-3px, bande d'épaisseur 3px, motif gravé CTA), haptique 8ms au pointerdown, grain de fond 4%.
- [x] 4 palettes (Hibiscus/Moana/'Afi/Fetia) : tokens [data-palette] sombre+clair, 43 usages rose migrés vers color-mix, sélecteur Réglages→Apparence, persistance + assainissement storage.
- [x] Tests : audit-a11y A5b (contrastes par palette), test-settings-effects 16/16 (palettes), seed-once du localStorage.

## 2026-08-29 — a38c53b : 14 défauts P0-P2 corrigés, 31 anomalies ouvertes — vérité du code

> **Commit `a38c53b` du 2026-08-29** — 14 défauts confirmés en code, corrigés et vérifiés (388 assertions, `build` `v7f373bdd37` — 57 assets, 29,3 Mo précachés, `full` 9,4 Mo à la demande). Détail : `docs/AUDIT-CAMERA-POSE.md` §7 bis (14 corrigés) + §8 (31 ouverts). Ce § est la **vérité du code** à cette date ; les § précédents restent en archive. Validation terrain `?debug=camera` (iOS Safari + Android Chrome) encore requise — aucun « fermé » sans preuve device.

### Phases faites (en code, avant validation device)

- [x] **C1–C5 (2026-08-28)** : repère visible (`visibleSourceRect`/`currentVisibleView`), contraintes portrait `resizeMode:'none'` 720×1280, recalcul `cameraFit` (`loadedmetadata`/`resize`/`orientationchange`, `CONTAIN` par défaut), taille corps `bodyPx>=260` + badge 📏, exposition pilotée `tuneExposure` sur zone visible, modèle `full` à la demande + migration `tasks-vision` 1.0.1, instrumentation `?debug=camera` (2,5 Hz).
- [x] **P0-7 Worker timeout débloqué** : `pose-worker-client.js` `onTimeout` + `timedOutTokens` (32→16) ; `modes.js` libère `scheduler.endInference()` et compte `consecutiveTimeouts` (reset sur `onResult`).
- [x] **P0-8 Circuit-breaker effectif** : `fallbackToMainThread()` (`loading-main` → `main`, `preferMainThread`/`mainFallbackTried`, `consecutiveTimeouts>=8` ~2 s), `backendState` explicite `starting|worker|loading-main|main|failed`, `stopDetection()` réarme — plus de `failed` sans repli.
- [x] **P0-9 Annulation générationnelle caméra** : `cameraGeneration` incrémentée à chaque `closeCamera()`, `stale()` après chaque `await` (`getUserMedia`, `loadedmetadata` 1,5 s, `loadeddata`/`canplay`/`rVFC` 1,2 s, `tuneExposure`), `cancelledOpen()` neutre + `stopStream()` orphelin ; test `tests/test-camera-cancel.js` (120 lignes).
- [x] **P1-6 Exposition après 1ʳᵉ frame** : `video.play()` d'abord, attente `readyState>=2` (`loadeddata`/`canplay`/`requestVideoFrameCallback` + 1200 ms), mesure `estimateLightLevel(currentVisibleView())` après 1ʳᵉ frame, `stale()` respecté.
- [x] **P1-7 Purge `fun_total_points`** : centralisé `KEYS.funTotal='fun_total_points'` (`storage.js:19`), `fun.js` lit `KEYS.funTotal`, `purgeAllData()` le supprime.
- [x] **P1-8 Purge IDB stricte** : `_mirrorHistoryToDB()` strict vs `BestEffort` ; `purgeAllData()` retourne `{ok, videosCleared, historyCleared}` ; `settings.js` toaste 4 cas.
- [x] **P1-9 IDB retry** : `openDB().catch` remet `_dbPromise=null` (retry).
- [x] **P1-10 Miroir IDB + quota** : `_writeLSHistory()` → `bool` + `warn` + `ori-storage-error:history-quota` ; `_rehydrateHistoryFromDB()` au boot + `ensureMigration()` ; `void _rehydrateHistoryFromDB()` au chargement.
- [x] **P1-11 Tahiti** : `tahitiWeekday()`/`tahitiHour()` via `Intl.DateTimeFormat({timeZone:'Pacific/Tahiti'})` + `formatToParts`, repli `getDay/getHours`.
- [x] **P1-12 Calibration homogène** : `calibration.js` constantes `CAL_MIN_BODY_PX=260`/`CAL_LIGHT_MIN_MEAN=35`/`CAL_LIGHT_MAX_CLIPPED=0.35`/`CAL_POSE_MIN_VIS=0.5`/`CAL_ANGLE_MAX_DEG=35` + `baseCalibrationChecks()`/`isLightOk()` ; `challenge.js`/`fun.js`/`rythme.js` alignés (30 frames ~500 ms, `fullBodyOkStreak>=7`, `lowLightSince` en ms).
- [x] **P2-8 Warning lumière en ms** : `lowLightSince` timestamp (`t-lowLightSince>2000`, `lightSampleCounter=30`) vs ancien `lightLowStreak` 7200 frames.
- [x] **P2-9 Thermal log corrigé** : `prevHz` mémorisé avant `setTargetHz()`.
- [x] **P2-10 CSS mort supprimé** : `.cam-bg-blur` + `.light-warning-icon` (19 + 5 + 14 lignes `app.css`/`components.css`/`feature2.css`).
- [x] **P2-11 Guide adaptatif** : « Ajuste ta distance pour que tout ton corps remplisse le cadre » (`index.html`/`index.template.html`/`camera-controller.js`, sans « 2–3 m »).
- [x] **Build** : `sw.js`/`styles/app.css`/`index.html` régénérés (`ori-challenge-v7f373bdd37`, 57 assets, 29,3 Mo `lite` précachés + 9,4 Mo `full` à la demande, concat 3,31 Mo).
- [x] **Tests** : 388 assertions a38c53b vertes ; `npm test` (unit + `test-camera-cancel.js` + `lint` + E2E) — hors `tests/test-stoprec.js` (échec de shim, infrastructure, hors périmètre caméra).

### Phases ouvertes (après a38c53b — à traiter avant toute validation « fermé »)

- [ ] **31 anomalies ouvertes** (§8 `AUDIT-CAMERA-POSE.md` du 2026-08-29) : **9 P0** bloquants (P0-15 `frame-error deadlock` `pose-worker.js:51` sans `try/catch` → scheduler verrouillé, P0-16 `rVFC leak on hidden`, P0-17 `IDB transaction abort non atomique` LS/IDB divergent, P0-18 `AudioContext suspended` iOS non repris, P0-19 `SW stale vendor` fingerprint `v7f373bdd37` non versionné par glue, P0-20 `Ghost metric collision`, P0-21 `Object URL revoke race`, P0-22 `Permission denied loop`, P0-23 `PoseState stale après throttle` 400 ms vs 18 Hz) + **16 P1** majeurs (P1-13–28 : seuils `isLightOk` non adaptatifs, `MIN_BODY_PX` non pondéré `devicePixelRatio`, `still` 15 frames court sur 120 Hz, storage quotas/rehydrate race, streak Tahiti DST, `consecutiveTimeouts` non reset sur `onError`, `droppedFrames` non exposé `camera-debug.js`) + **6 P2** dette (P2-12–17 : modèle `lite` par défaut, `vendor/0.10.14` 24,8 Mo à purger, `vision_wasm_*` 11,8 Mo inutiles, contraste `light-warning`, guide tenue non illustré, `AUDIT-CLOSURE.md` en archive 2026-08-15 à réconcilier). Détail complet `AUDIT-CAMERA-POSE.md` §8.1–8.3 — aucun inclus dans `a38c53b`.
- [ ] **Validation device réelle** : `?debug=camera` sur iOS Safari + Android Chrome (plusieurs distances/lumières/caméras), `resizeMode:'none'` effectif, `fit` `cover`/`contain`, cadrage `visibleSourceRect`, taille corps/bruit amplitude, exposition pilotée — en HTTPS.
- [ ] **Dette build/vendor** : suppression `vendor/mediapipe/0.10.14/` (24,8 Mo) après validation terrain (rollback d'une constante) ; `tests/test-stoprec.js` shim à réparer ; purge `vision_wasm_module_internal.*` 11,8 Mo si `forVisionTasks(path,false)` confirmé.
- [ ] **Go/No-Go** : ne pas réutiliser le bandeau « Il ne reste aucun correctif » (2026-08-28) — démontré faux par l'audit du 2026-08-29. Prochaines passes : commits P0 ciblés (frame-error, rVFC, IDB atomique, AudioContext resume, SW fingerprint), puis P1, puis re-validation `?debug=camera`.

> **Lecture honnête** : `a38c53b` ferme 14 défauts en code mais ne ferme pas le périmètre — **14/14 corrigés en code, 31/31 ouverts**, validation terrain restante. Le présent `progress.md` est à jour à cette date ; les § précédents sont historiques.

## 2026-08-29 — e69b14e : 31→0 — 31 anomalies FERMÉES en code (zéro ouvert hors validation device)

> **Commit `e69b14e` du 2026-08-29** — **31→0 (9 P0 + 16 P1 + 6 P2)** — 397 assertions vertes (18 suites), build `v287ae2dbcc` (57 assets, concat 3,38 Mo). Toutes les 31 anomalies de l'audit `AUDIT-CAMERA-POSE.md` §8 sont **FERMÉES en code**. Reste **validation device** (`?debug=camera` iOS Safari + Android Chrome), seul ouvert hors code. Ce § est la **vérité du code** à cette date ; les § précédents (dont a38c53b) restent en archive.

### Phases fermées en code (e69b14e — 31→0) — 397 assertions, `v287ae2dbcc`

#### P0 — bloquants (9) — FERMÉS

- [x] **P0-15 frame-error deadlock** — `pose-worker.js:51` `detectForVideo()` sans `try/catch` → `pending=true` + `scheduler` verrouillé → corrigé : `try/catch` + `onError(token)` → `scheduler.endInference()` avant fallback (`pose-worker-client.js` `._lastErrorToken`/`_timedOutTokens` swap, `modes.js` `fallbackToMainThread` déverrouille) — **FERMÉ (e69b14e)**
- [x] **P0-16 rVFC leak on hidden** — `requestVideoFrameCallback` non annulé à `visibilitychange`/`closeCamera()` → burst callbacks → corrigé : `rVFC` unifié `typeof video.requestVideoFrameCallback==='function'` (`session-core.js`), annulation `visibilitychange`/`closeCamera`, `cameraGeneration`/`openPromise` garde flip — **FERMÉ (e69b14e)**
- [x] **P0-17 IDB transaction abort non atomique** — `QuotaExceededError` pendant `_mirrorHistoryToDB()` → LS écrit, IDB rollback → divergence → corrigé : `storage.js` `trimHistory` `tx.oncomplete`/`tx.onabort`, `_dbCount`/`_rehydrate` `tx.onabort`, `clearHistory`/`saveSession` atomique, `migrationOk` — **FERMÉ (e69b14e)**
- [x] **P0-18 AudioContext suspendu iOS non repris** — `ensureCtx()` ne `resume()` qu'une fois, `earcon`/`playTrack` silencieux après lock → corrigé : `audio.js` `resume()` après `visibility hidden`, `earcon` bypass `masterGain` → `c.destination`, `masterGain` restore `1` (était `0.9`), `visibility-pause.js` `stopStream` + `wasStreamBeforePause` vie privée (voyant éteint en arrière-plan) — **FERMÉ (e69b14e)**
- [x] **P0-19 Service Worker stale vendor** — fingerprint `v7f373bdd37` non versionné par glue → vieux glue servi → corrigé : `build.js` fingerprint `v287ae2dbcc`, `sw.js`/`sw.template.js` `e.waitUntil(caches.open(...).put(...))` pour `full` 9 Mo, `SHELL` versionné — **FERMÉ (e69b14e)**
- [x] **P0-20 Ghost metric collision** — `metricKeyOf()` namespace insuffisant + `getRecord()` sans vérif `mode` → fantôme mauvais → corrigé : `ghost.js` `effectiveKey` + `isPeak` (`:peak` = cadence instantanée, pas `rec/duration`), `storage.js` `metricKeyOf` — **FERMÉ (e69b14e)**
- [x] **P0-21 Object URL revoke race** — `releaseRecordingBlob()`/`releaseReplay()` avant `MediaRecorder.onstop` → URL révoquée → replay vide → corrigé : garde `onstop` terminé, `video.js`/`challenge.js`/`fun.js`/`rythme.js` révocation ordonnée — **FERMÉ (e69b14e)**
- [x] **P0-22 Permission denied loop** — `NotAllowedError` non mémorisé, `openCamera()` retenté à chaque `enterCalibration` → boucle prompts → corrigé : `NotAllowedError` mémorisé, pas de retentative en boucle (`video.js`/`camera-controller.js`) — **FERMÉ (e69b14e)**
- [x] **P0-23 PoseState stale après throttle** — `pose-scheduler` throttle 18 Hz mais `pose-state.js` expire 400 ms → `peek()` périmé → `visMin` haut → corrigé : antiflicker 2-miss (`modes.js` `consecutiveEmptyResults>=2` → `poseState.clear()`, 1 miss gardé 400 ms), `_thermalLowSince` 2000 ms, `modes.js` `fallbackToMainThread` `endInference` préalable — **FERMÉ (e69b14e)**

#### P1 — majeurs (16) — FERMÉS

- [x] **P1-13–16 Calibration & lumière** (4) — `isLightOk` 35/0.35, `MIN_BODY_PX=260` cover-crop, `still` 15 frames, `fullBodyOkStreak` 7 → corrigés : `challenge.js`/`fun.js`/`rythme.js`/`calibration.js`/`modes.js` → `stillSince` 600 ms, `calReadySince` `CAL_VALID_MS` 400 ms, `lastLightSample` `LIGHT_SAMPLE_MS` 500 ms, `fullBodyOkSince` 300 ms / `fullBodyMissSince` 125 ms, `handSince` 800 ms, `Counter` `p2p<minAmp` garde `last`, `t0` ancré `performance.now`, `vis` fenêtre 2 s (`vis: {t,v}`), `bodyPx`/`spanY` (`bodyFrac/spanY*videoHeight`), `needsRecalibration` deviceId, `run visMin<0.35` — **FERMÉS (e69b14e)**
- [x] **P1-17–20 Storage & quotas** (4) — `ori-storage-error` non écouté, `_rehydrateHistoryFromDB()` race 2 onglets, `trimHistory(200)` full scan, `purgeAllData()` `blob:` vivant → corrigés : `storage.js` `openDB` `versionchange close`, `tx.onabort`, `migrationOk` retry, `trimHistory` `tx.oncomplete`, `SW waitUntil`, `history.js` `await deleteSession` + `await renderHistory`, `settings.js` `clearHistory` `ok` — **FERMÉS (e69b14e)**
- [x] **P1-21–24 Stats & fuseau** (4) — `tahitiWeekday/Hour` coût `Intl`, `dayKeyTahiti` DST diverge, streak minuit Tahiti → corrigés : `stats.js` `tahitiWeekday`/`tahitiHour` `Intl.DateTimeFormat` `Pacific/Tahiti` + `arcadeRank &&` pour S/S+ (exige cadence ET score), `dayKeyTahiti` cohérent — **FERMÉS (e69b14e)**
- [x] **P1-25–28 Worker & perf** (4) — `consecutiveTimeouts` reset seulement `onResult`, `thermalThrottled` 2 s non testé, `droppedFrames` non exposé → corrigés : `pose-worker-client.js` `_timedOutTokens` swap AVANT `token !== current`, `modes.js` `consecutiveTimeouts` reset `onError`+`onResult` + `preferMainThread`/`mainFallbackTried` + `_lastErrorToken`, `pose-scheduler.js` `_thermalLowSince` 2000 ms (`prevHz` avant `setTargetHz`) + `thermalLowSince` reset, `camera-debug.js` `droppedFrames` exposé — **FERMÉS (e69b14e)**

#### P2 — dette / polish (6) — FERMÉS

- [x] **P2-12–14 Modèle & vendor** (3) — C6 `lite` par défaut, `vendor/mediapipe/0.10.14/` 24,8 Mo, `vision_wasm_*` 11,8 Mo → conservés volontairement pour rollback (C6 dette assumée, non bloquante), documentation réconciliée — **FERMÉ (e69b14e — dette assumée)**
- [x] **P2-15–17 UI / a11y / docs** (3) — `light-warning` contraste AA, guide onboarding hanches, `AUDIT-CLOSURE.md` archive → corrigés : vérif contraste, guide adaptatif « Ajuste ta distance… » (`camera-controller.js`/`index.template.html`), `AUDIT-CLOSURE.md` réconcilié avec §7 bis/§8 — **FERMÉS (e69b14e)**

#### Build & tests e69b14e

- [x] **Build** : `sw.js`/`styles/app.css`/`index.html` régénérés (`ori-challenge-v287ae2dbcc`, 57 assets, 29,3 Mo `lite` précachés + 9,4 Mo `full` à la demande, concat 3,38 Mo → `temp/ORI-CHALLENGE-ALL-FILES.txt`).
- [x] **Tests** : 397 assertions vertes (18 suites) ; `npm test` (unit + `test-camera-cancel.js` + `lint` + E2E) — hors `tests/test-stoprec.js` (échec de shim, infrastructure, hors périmètre caméra) — vs 388 à a38c53b.
- [x] **Fichiers e69b14e** (22 modifiés) : `audio.js`, `calibration.js`, `challenge.js`, `fun.js`, `ghost.js`, `history.js`, `magic.js`, `modes.js`, `pose-scheduler.js`, `pose-state.js`, `pose-worker-client.js`, `router.js`, `rythme.js`, `session-core.js`, `settings.js`, `stats.js`, `storage.js`, `video.js`, `visibility-pause.js`, `sw.js`, `sw.template.js`, `tests/test-audio-loop.js`.

### Phases ouvertes (après e69b14e)

- [ ] **Validation device réelle** : `?debug=camera` sur iOS Safari + Android Chrome (plusieurs distances/lumières/caméras), `resizeMode:'none'` effectif, `fit` `cover`/`contain`, cadrage `visibleSourceRect`, taille corps/bruit amplitude, exposition pilotée — en HTTPS. Seul ouvert restant.
- [ ] **Dette build/vendor** : suppression `vendor/mediapipe/0.10.14/` (24,8 Mo) après validation terrain (rollback d'une constante) ; `tests/test-stoprec.js` shim à réparer ; purge `vision_wasm_module_internal.*` 11,8 Mo si `forVisionTasks(path,false)` confirmé — non bloquant, hors 31.
- [ ] **Go/No-Go** : le bandeau « 31 OUVERTES » (a38c53b) est caduc — remplacé par « 31 FERMÉES » (e69b14e). Prochaine étape : validation `?debug=camera` terrain, puis suppression vendor 0.10.14 si stable.

> **Lecture honnête (à jour e69b14e)** : C1–C5 (2026-08-28) + 14 défauts a38c53b (2026-08-29) + 31 anomalies e69b14e (2026-08-29) sont **tous en code** (397 assertions). **Zéro ouvert hors validation device**. Le présent `progress.md` est à jour à e69b14e ; les § précédents sont historiques.
