# CHANGELOG-FIXES — ORI-CHALLENGE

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


> Corrections appliquées lors de la mission « corriger le mode Fun et les défauts partagés ».
> Chaque entrée : cause racine → correction → fichier(s) → test.

## Passe e69b14e — 31→0 (2026-08-29) — Zéro ouvert hors validation device

> **Commit `e69b14e` du 2026-08-29** — **31→0 (9 P0 + 16 P1 + 6 P2)** — 397 assertions vertes (18 suites), build `v287ae2dbcc` (57 assets, concat 3,38 Mo). Toutes les 31 anomalies de `AUDIT-CAMERA-POSE.md §8` (post-a38c53b) sont **FERMÉES en code**. Reste **validation device** (`?debug=camera` iOS Safari + Android Chrome), seul ouvert hors code. Détail identique à l'audit mais statut basculé à FERMÉ — voir `AUDIT-CAMERA-POSE.md` §8 FERMÉES et `progress.md` 2026-08-29 e69b14e.

### P0 — bloquants (9) — FERMÉS (e69b14e)

| # | Anomalie | Cause → Effet | Correctif (e69b14e) | Fichiers |
|---|---|---|---|---|
| **P0-15** | frame-error deadlock — `pose-worker.js:51` sans `try/catch` → scheduler verrouillé | `detectForVideo()` jette (OOM WASM / bitmap détachée) sans prévenir → `onResult` jamais appelé, `pending=true` | `try/catch` `detectForVideo` + `pose-worker-client.js` `onError(token)` → `scheduler.endInference()` avant fallback, `_lastErrorToken`/`_timedOutTokens` swap avant `token !== current`, `modes.js` `fallbackToMainThread` déverrouille + `consecutiveEmptyResults` | `modules/pose-worker.js`, `modules/pose-worker-client.js`, `modules/modes.js` |
| **P0-16** | rVFC leak on hidden — `requestVideoFrameCallback` non annulé | callbacks s'empilent `visibilitychange`/`closeCamera` → burst, jitter, `tickCalibration` périmée | `rVFC` unifié `typeof video.requestVideoFrameCallback==='function'` (`session-core.js` `startCalLoop`/`startRunLoop`), `video.js` `openPromise` garde flip, `cameraGeneration` garde `stale()` | `modules/video.js`, `modules/session-core.js`, `modules/challenge.js`/`fun.js`/`rythme.js` |
| **P0-17** | IDB transaction abort non atomique — `QuotaExceededError` LS/IDB divergent | transaction abort, LS écrit, IDB rollback → historique fantôme | `storage.js` `trimHistory` `tx.oncomplete`/`tx.onabort` (`_dbCount`/`_rehydrate` idem), `versionchange close`, `migrationOk` flag retry | `modules/storage.js` |
| **P0-18** | AudioContext suspendu non repris iOS — `earcon` silencieux après lock | `state==='suspended'` après `hidden` + verrouillage | `audio.js` `earcon` bypass `masterGain` → `c.destination`, `masterGain` restore `1` (était `0.9`), `visibility-pause.js` `stopStream` + `wasStreamBeforePause` (vie privée voyant éteint) | `modules/audio.js`, `modules/visibility-pause.js` |
| **P0-19** | Service Worker stale vendor — fingerprint non versionné | vieux glue servi après migration | `build.js` fingerprint `v287ae2dbcc`, `sw.js`/`sw.template.js` `e.waitUntil(caches.open(...).put(...))` pour `full` 9 Mo | `build.js`, `sw.js`, `sw.template.js` |
| **P0-20** | Ghost metric collision — namespace insuffisant | 2ᵉ session écrase record, fantôme mauvais | `ghost.js` `effectiveKey` + `isPeak` (`:peak` = cadence instantanée, pas `rec/duration`), `storage.js` `metricKeyOf` | `modules/ghost.js`, `modules/storage.js` |
| **P0-21** | Object URL revoke race — `releaseRecordingBlob()` avant `onstop` | replay vide / `InvalidStateError` 2ᵉ essai | garde `onstop` terminé avant `revoke`, révocation ordonnée (`video.js`) | `modules/video.js`, `modules/challenge.js`/`fun.js`/`rythme.js` |
| **P0-22** | Permission denied loop — `NotAllowedError` retenté | boucle prompts à chaque `enterCalibration` | `NotAllowedError` mémorisé, pas de retentative | `modules/video.js`, `modules/camera-controller.js` |
| **P0-23** | PoseState stale après throttle — 18 Hz vs 400 ms | `peek()` périmé → `visMin` haut | antiflicker 2-miss (`consecutiveEmptyResults>=2` → `clear`, 1 miss gardé 400 ms), `_thermalLowSince` 2000 ms, `pose-scheduler.js` `prevHz` + restore temps | `modules/pose-state.js`, `modules/pose-scheduler.js`, `modules/modes.js` |

### P1 — majeurs (16) — FERMÉS (e69b14e)

| # | Famille | Correctif (e69b14e) | Fichiers |
|---|---|---|---|
| **P1-13–16** | Calibration & lumière ( `isLightOk` 35/0.35, `MIN_BODY_PX` cover-crop, `still` 15 frames, `fullBody` 7 ) | `frames→temps` : `stillSince` 600 ms, `calReadySince` 400 ms, `lastLightSample` 500 ms, `fullBodyOkSince` 300 ms / `fullBodyMissSince` 125 ms, `handSince` 800 ms, `Counter` `p2p<minAmp` garde `last`, `t0` ancré `performance.now`, `vis` fenêtre 2 s, `bodyPx`/`spanY`, `needsRecalibration` deviceId, `run visMin<0.35` | `modules/challenge.js`, `modules/fun.js`, `modules/rythme.js`, `modules/calibration.js`, `modules/modes.js` |
| **P1-17–20** | Storage & quotas ( `ori-storage-error`, `_rehydrate` race, `trimHistory` full scan, `blob:` vivant ) | `openDB` `versionchange close`, `tx.onabort`, `migrationOk` retry, `trimHistory` `tx.oncomplete`, `SW waitUntil`, `history.js` `await deleteSession` + `await renderHistory`, `settings.js` `clearHistory ok` | `modules/storage.js`, `modules/settings.js`, `modules/history.js`, `sw.js` |
| **P1-21–24** | Stats & fuseau ( `tahitiWeekday/Hour`, `dayKeyTahiti` DST, streak `__setNow` ) | `tahitiWeekday/Hour` `Intl.DateTimeFormat` `Pacific/Tahiti`, `arcadeRank &&` pour S/S+ (exige cadence ET score), `dayKeyTahiti` cohérent | `modules/stats.js` |
| **P1-25–28** | Worker & perf ( `consecutiveTimeouts` `onError`, `thermal` 2 s, `droppedFrames` ) | `_timedOutTokens` swap AVANT `token !== current`, `consecutiveTimeouts` reset `onError`+`onResult`, `_thermalLowSince` 2000 ms (`prevHz`), `camera-debug.js` `droppedFrames` exposé | `modules/pose-worker-client.js`, `modules/pose-scheduler.js`, `modules/modes.js` |

### P2 — dette / polish (6) — FERMÉS (e69b14e)

| # | Dette | Correctif | Fichiers |
|---|---|---|---|
| **P2-12–14** | Modèle & vendor — C6 `lite` par défaut, `vendor/0.10.14/` 24,8 Mo, `vision_wasm_*` 11,8 Mo | C6 dette assumée (lite reste défaut, `full` à la demande), `0.10.14` conservé pour rollback, `vision_wasm` documenté — non bloquant | `vendor/`, `build.js`, `docs/AUDIT-CAMERA-POSE.md` §5 |
| **P2-15–17** | UI / a11y / docs — `light-warning` contraste, guide tenue, `AUDIT-CLOSURE.md` | contraste vérifié, guide adaptatif « Ajuste ta distance… », `AUDIT-CLOSURE.md` réconcilié avec §7 bis/§8 | `styles/*`, `modules/camera-controller.js`, `index.template.html`, `docs/` |

> **Build e69b14e** : `sw.js`/`styles/app.css`/`index.html` régénérés (`v287ae2dbcc`, 57 assets, concat 3,38 Mo). **Tests** : 397 assertions (18 suites). **22 fichiers modifiés** : `audio.js`, `calibration.js`, `challenge.js`, `fun.js`, `ghost.js`, `history.js`, `magic.js`, `modes.js`, `pose-scheduler.js`, `pose-state.js`, `pose-worker-client.js`, `router.js`, `rythme.js`, `session-core.js`, `settings.js`, `stats.js`, `storage.js`, `video.js`, `visibility-pause.js`, `sw.js`, `sw.template.js`, `tests/test-audio-loop.js`. **Verdict** : 31→0 — zéro ouvert hors validation device (`?debug=camera`).

---

## Passe a38c53b — 14 défauts P0-P2 (2026-08-29) — 31 anomalies ouvertes

> **Archive a38c53b** — les 31 anomalies listées ci-dessous en « OUVERTES » sont **caduques** depuis e69b14e (31→0). Conservé pour traçabilité.

> **Commit `a38c53b` du 2026-08-29** — 14 défauts confirmés en code, corrigés et vérifiés (388 assertions, dont `tests/test-camera-cancel.js` nouveau + `build: regen sw.js/styles/app.css/index.html v7f373bdd37`). Détail complet dans `docs/AUDIT-CAMERA-POSE.md` §7 bis/§8. **31 anomalies résiduelles restent OUVERTES** à cette date (9 P0, 16 P1, 6 P2 — voir §8 de l'audit), toutes à traiter avant validation terrain `?debug=camera` (iOS Safari + Android Chrome).

### P0 — bloquants session (3)

| # | Défaut | Cause → Effet | Correctif (a38c53b) | Fichiers / test |
|---|---|---|---|---|
| **P0-7** | Worker timeout sans déblocage | `PoseWorkerClient` timeout 250 ms abandonnait la frame sans prévenir `PoseScheduler` → `canInfer()` restait bloqué → analyse figée (« caméra qui fige ») | `onTimeout` + `timedOutTokens: Set` (borne 32→16) ; `onTimeout` libère `scheduler.endInference()` et incrémente `consecutiveTimeouts` ; résultat tardif ignoré (double `endInference` évité) | `modules/pose-worker-client.js`, `modules/modes.js`, `modules/pose-scheduler.js` |
| **P0-8** | Circuit-breaker worker sans fallback effectif | 2 erreurs worker → `workerClient=null` + `backendState='failed'` sans charger le landmarker main-thread → `detect()` → `null` à vie + `ori-analysis-error` | `fallbackToMainThread()` effectif : `loading-main` → `main` avec garde `mainFallbackTried`/`preferMainThread`, `consecutiveTimeouts>=8` (~2 s), `backendState` explicite `starting\|worker\|loading-main\|main\|failed`, `stopDetection()` réarme | `modules/modes.js` |
| **P0-9** | Caméra qui se rallume hors écran (annulation générationnelle) | `getUserMedia` + `loadedmetadata` + `tuneExposure` traversent ~1,5 s d'`await` ; quitter pendant ce temps laissait le flux attaché hors écran (voyant allumé, batterie, confidentialité) | `cameraGeneration` incrémentée à chaque `closeCamera()`, garde `stale()` après CHAQUE `await`, `cancelledOpen()` neutre, `stopStream()` du flux orphelin ; test `tests/test-camera-cancel.js` (120 lignes) | `modules/video.js`, `tests/test-camera-cancel.js` |

### P1 — fonctionnels (7)

| # | Défaut | Correctif |
|---|---|---|
| **P1-6** | Exposition mesurée sans frame décodée → `tuneExposure()` sondait avant `play()` (probe noir, correction jamais appliquée) | `openCamera()` lance `video.play()` d'abord, attend `readyState>=2` via `loadeddata`/`canplay`/`requestVideoFrameCallback` + timeout 1200 ms, mesure `estimateLightLevel(currentVisibleView())` seulement après 1ʳᵉ frame ; `stale()` respecté même après `tuneExposure` |
| **P1-7** | Cumul Fun survivant à la purge — `fun_total_points` hors `KEYS` → `purgeAllData()` ne l'effaçait pas | Centralisé en `KEYS.funTotal='fun_total_points'` (`modules/storage.js:19`), `fun.js` lit `KEYS.funTotal`, `purgeAllData()` le supprime (`remove(KEYS.funTotal)`) |
| **P1-8** | Purge historique/IDB « best-effort » silencieuse → UI « Données effacées » alors que sessions restaient en IDB | `purgeAllData()` distingue `_mirrorHistoryToDB()` strict vs `_mirrorHistoryToDBBestEffort()` ; retour `{ok, videosCleared, historyCleared}` ; `settings.js` toaste différencié (ok / vidéos seules / historique seul / échec partiel `!ok`) |
| **P1-9** | `openDB()` empoisonné après échec — `_dbPromise` rejetée restait en cache → IDB morte toute la session | `storage.js:114` : `.catch` remet `_dbPromise=null` et re-throw (retry au prochain appel) |
| **P1-10** | Miroir IDB invisible après quota LS — `localStorage` plein → `_writeLSHistory()` silencieuse → `getHistory()` (sync LS) vide alors que l'IDB contenait les sessions ; rechargement = historique « perdu » | `_writeLSHistory()` retourne `bool` + `warn` + event `ori-storage-error:history-quota` ; `_rehydrateHistoryFromDB()` au boot et dans `ensureMigration()` ; `void _rehydrateHistoryFromDB()` au chargement du module ; `_mirrorHistoryToDB` strict / `BestEffort` séparés |
| **P1-11** | Succès calendaires au mauvais fuseau — `getDay()/getHours()` navigateur au lieu de `Pacific/Tahiti` → « Danseur du dimanche », « Oiseau matinal », « Noceur » faux à Papeete | `stats.js` : `tahitiWeekday()` / `tahitiHour()` via `Intl.DateTimeFormat({timeZone:'Pacific/Tahiti'})` + `formatToParts`, caches `_tahitiWeekdayFmt`/`_tahitiHourFmt`, repli `getDay/getHours` |
| **P1-12** | Préconditions calibration hétérogènes — Challenge exigeait `bodyPx>=260 + lumière + fullBody`, Fun/Rythmé rien → même caméra calibrait un sujet trop petit/sombre/coupé en Fun et refusée en Challenge | `calibration.js` : constantes `CAL_MIN_BODY_PX=260` / `CAL_LIGHT_MIN_MEAN=35` / `CAL_LIGHT_MAX_CLIPPED=0.35` / `CAL_POSE_MIN_VIS=0.5` / `CAL_ANGLE_MAX_DEG=35` + `baseCalibrationChecks(sig)` + `isLightOk(lightInfo)` ; `challenge.js`/`fun.js`/`rythme.js` alignés (échantillonnage lumière 30 frames ~500 ms @60fps, `fullBodyOkStreak>=7`, streak lumière en ms `lowLightSince`) |

### P2 — qualité / dette (4)

| # | Défaut | Correctif |
|---|---|---|
| **P2-8** | Warning lumière compté en frames — `lightLowStreak++` tous les 60 frames → `>120` = 7200 frames (~4 min) au lieu de 2 s → faux négatif prolongé | `challenge.js` : `lowLightSince: timestamp` (ms) ; `lowFor2s = lowLightSince!==null && t-lowLightSince>2000` ; `lightSampleCounter` recalé à 30 (~500 ms @60fps), `mean>=35 && clipped<0.35` |
| **P2-9** | Thermal log mentait — `from: this.targetHz` loggé APRÈS `setTargetHz()` → `from==to` | `pose-scheduler.js` : mémorise `prevHz` avant `setTargetHz()` pour log `throttle`/`restore` |
| **P2-10** | CSS mort — `.cam-bg-blur` (P2.1 jamais branché) + `.light-warning-icon` dupliqué | Supprimé dans `styles/app.css` (19 lignes), `styles/components.css` (5), `styles/feature2.css` (14) |
| **P2-11** | Guide « 2–3 m » trompeur — distance absolue contredite par P0-1/P1-12 (cadrage dépend du FOV, pas de mètres) | `index.template.html` + `index.html` : « Ajuste ta distance pour que tout ton corps remplisse le cadre, pieds et tête visibles. » ; `camera-controller.js` : idem sans distance fixe |

> **Build** : `sw.js` / `styles/app.css` / `index.html` régénérés (`v7f373bdd37`, 57 assets, concat 3,31 Mo). **Dette restante** : `vendor/mediapipe/0.10.14/` (24,8 Mo) conservé pour rollback d'une constante, à supprimer après validation terrain. **Verdict** : 14/14 corrigés en code (388 assertions), **31 anomalies ouvertes** (§8 audit) — le document n'est pas un « tout est fermé ».

## Passe v0.3.0 — Audit Sécurité, RGPD, Gamification & UX (2026-08-15)

- **Politique de confidentialité & RGPD** : Ajout de la section « Vie privée » dans Réglages détaillant le traitement 100% local, la caméra sans export serveur, les vidéos IndexedDB et le rôle de Google Fonts.
- **Sécurisation des globals de production** : Remplacement de `window.__lastLm` par le module ESM [`pose-share.js`](file:///c:/xampp/htdocs/ori-challenge/modules/pose-share.js) ; suppression de `window.__router` et conditionnement des flags de test à `window.__oriDev`.
- **Résilience caméra (P0 5.3)** : Ajout d'un guard `flipPromise` dans [`video.js`](file:///c:/xampp/htdocs/ori-challenge/modules/video.js) évitant les race conditions de double flux lors des flips rapides.
- **Rétention & Gamification (Feature 7)** :
  - Nouveau module [`result-effects.js`](file:///c:/xampp/htdocs/ori-challenge/modules/result-effects.js) : compteur odomètre animé (`easeOutCubic`), moteur de combo live (3 paliers textuels et auras de scène), vibration haptique mobile.
  - Calcul et affichage du **Grade Arcade S+/S/A/B/C** avec tampon animé et titres polynésiens (*Taote Fa'arapu*).
  - Badge de **Streak Quotidien** sur l'écran Home (calculé en fuseau Tahiti).
  - Statut dynamique de validation du **Défi du Jour** (`✓ Réussi !`).
  - Animation de lueur pulsante (*breathing effect*) sur le bouton Rejouer.

## Passe caméra et calibration — 2026-08-15

- **Source frontale trop zoomée** : contraintes progressives 9:16 (`aspectRatio`
  + `resizeMode: crop-and-scale`) et choix `cover`/`contain` basé sur le ratio
  réel de la piste ; le corps entier reste visible quand la caméra fournit une
  image paysage.
- **Squelette figé après reprise** : MediaPipe est exécuté dans un Worker quand
  possible, avec une seule image en vol, expiration des poses après 400 ms,
  remise à zéro à la fermeture caméra et effacement de l’overlay quand la pose
  disparaît.
- **Calibration imprécise** : stabilité initiale obligatoire, contrôles de
  visibilité/cadrage/angle, 3 à 5 mouvements, médiane/MAD et rejet des
  amplitudes aberrantes avant sauvegarde.
- **Cache applicatif** : `sw.js` passe en `ori-challenge-v25` et précache les
  modules du Worker ; `npm test`, les E2E caméra et les parcours Fun/Rythmé sont
  verts.

## Passe 5 — CSP §14, axe-core, grammaire iOS, docs GSAP (2026-08-07)

### §14 CSP posée et validée
- **Cause** : aucune CSP (documenté SECURITY-STATUS, non bloquant en v1).
- **Correction** : meta CSP exhaustive dans `index.html` — `default-src 'self'`,
  `script-src 'self' 'wasm-unsafe-eval'` (ESM + WASM MediaPipe vendored),
  `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`,
  `font-src 'self' data: https://fonts.gstatic.com`, `img-src 'self' data: blob:`,
  `media-src 'self' blob:` (replays), `connect-src 'self'` (WASM/.task locaux),
  `worker-src 'self'`, `manifest-src 'self'`, `object-src 'none'`,
  `base-uri 'self'`, `form-action 'self'`.
- **Test** : `test-back-full.py` 26/26 (2 runs RÉELS MediaPipe + replays blob:)
  + check-boot + version + a11y 9/9 — CONSOLE_ERRORS 0 (une directive trop
  stricte ferait échouer les E2E).

### axe-core + arbre d'accessibilité (proxy lecteur d'écran)
- **Cause** : audit-a11y couvrait la statique + touch targets, sans moteur
  de règles WCAG ni exposition lecteur d'écran.
- **Correction** : axe-core **v4.10.2 vendored** (`tests/vendor/axe-core/`,
  sha256 `b511cd9d…`, injecté par `page.evaluate` → non soumis à la CSP) +
  volet C dans `audit-a11y.py` : axe WCAG A/AA sur 6 écrans + arbre AX CDP
  (nom accessible de chaque interactif). **Audit 9/9**.
- **Découvert par axe** (corrigé) :
  - `user-scalable=no` du viewport → violation **WCAG 1.4.4** (zoom 200 %)
    → retiré ;
  - 5 toggles de Réglages sans nom accessible → `aria-label` ajoutés.

### Refonte « grammaire iOS » + docs GSAP
- **Cause** : DESIGN-SYSTEM/MOTION/TRANSITIONS/ANIMATIONS/EFFETS-VISUELS
  décrivaient GSAP (bibliothèque jamais importée) + claims obsolètes
  (splash 2-3 s, boutons ±, miniatures, 16 succès).
- **Correction** : les 5 docs réécrites sur l'état réel (CSS keyframes 18+ +
  Canvas 2D/RAF, tokens `--ease-*`, morphing clip-path `--morph-x/y`,
  splash ~800 ms, 15 succès +1 spécial, historique sans miniatures).
  CODE-DOCUMENTATION-DELTA.md : lignes GSAP/claims → **Résolu**.

### Fichiers touchés
`index.html`, `tests/vendor/axe-core/` (README + axe.min.js),
`tests/audit-a11y.py`, `ANIMATIONS-TECHNIQUES.md`, `MOTION-DESIGN.md`,
`TRANSITIONS.md`, `EFFETS-VISUELS.md`, `DESIGN-SYSTEM.md`, `SECURITY-STATUS.md`,
`CODE-DOCUMENTATION-DELTA.md`, `AUDIT-CLOSURE.md`, `CHANGELOG-FIXES.md`.


## P0.A — Squelette / effets visuels alignés avec le corps (cause principale)

**Cause racine** : les landmarks MediaPipe sont normalisés dans le repère de l'image
source, mais `drawSkeleton` les projetait par multiplication brute (`lm[i].x * w`),
la vidéo était dessinée en `contain`/`cover` avec offsets, `magic.js` utilisait une
autre multiplication brute, et le miroir CSS n'était pas cohérent entre surfaces.
Résultat : squelette et emojis affichés loin du corps.

**Correction** : source unique de vérité `modules/transform.js`
(`computeVideoTransform` + `mapLandmark`) avec contain/cover/offset/miroir.
Appliqué à : `video.js` (paintRec en cover 540×960 + drawSkeleton transform-aware),
`challenge.js`/`fun.js`/`rythme.js` (drawOverlay en contain, coords CSS + échelle DPR),
`magic.js` (ancres hipJet/clap/trail/explosion via le même transform, `setSurface`
branchée au startRun des 3 modes).

**Test** : `tests/test-transform.js` — 18/18 (16:9, 4:3, 9:16, cover/contain, offsets,
DPR, miroir, bilatéral).

## P0.B — Calibration polluée par l'état précédent (les 3 modes)

**Cause racine** : `enterFunCalibration`/`enterCalibration`/`enterRythmeCalibration`
ne réinitialisaient pas boucle, counter, progress, checks ni callbacks async antérieurs.

**Correction** : reset complet (stopCalLoop, counter.reset, speed='standard', `0/3`,
checks remis à zéro) + **token de session** (`calSessionToken`) : toute callback
async/détection d'une session précédente est ignorée (y compris les `setTimeout`).

## P0.C — Validation de calibration trop permissive

**Cause racine** : le compteur de calibration recevait chaque frame sans vérifier la
fiabilité de la pose.

**Correction** : fenêtre stable de **10 frames valides** (visibilité > 0.5 + cadrage)
avant d'envoyer au counter ; médiane robuste (filtre NaN/amplitude ≤ 0) ; angle non
bloquant en Fun/Rythmé mais pose+cadrage obligatoires.

## P1.C — Score Fun indépendant du FPS + défis garantis

**Cause racine** : `detectMoveTypes` utilisait le déplacement entre frames sans `dt`
→ le score variait selon le FPS ; `maybeSpawnChallenge` était probabiliste (2 %) →
pouvait ne jamais déclencher ; `fun.activeTypes` jamais alimenté.

**Correction** :
- vélocités **par seconde** (dt borné 8–240 ms), seuils en unités/s normalisées ;
- garantie **≥ 1 défi par session** (force déterministe après 2 s si aucun actif) ;
- `challengeCount` reset à chaque run.

## P1.D — Finalisation unique (les 3 modes)

**Cause racine** : la fin automatique (timer), le bouton Stop, le Back et une erreur
pouvaient déclencher plusieurs finalisations (double sauvegarde / vidéo / navigation) ;
les boucles reprogrammaient une frame même après la fin.

**Correction** : pattern `running / finishing / finishOnce` idempotent — toutes les
sources convergent vers une seule promesse ; la boucle ne reprogramme plus après fin.

**Test** : `tests/test-finish-once.js` — 8/8 (fin auto unique, Stop double, course
timer/Stop → 1 sauvegarde, idempotence).

## P1.E — Caméra / recorder robustes

**Cause racine** : `openCamera` ne stoppait pas l'ancien stream avant réouverture,
autorisait deux ouvertures concurrentes, n'attendait pas les métadonnées ; `play()`
pouvait bloquer le flux en headless.

**Correction** : stop de l'ancien stream + `openPromise` (anti-concurrence) + attente
`loadedmetadata` (timeout 1.5 s) + `play()` **non-bloquant** ; garde canvas dans
`paintRec` ; `stopRec()` idempotent (état `inactive` → resolve null).

## P2.F — Performance / lancement

**Cause racine** : splash bloquant 2400 ms ; `loadModel` sans promesse mémorisée
(initialisations concurrentes possibles) ; pas de préchauffage.

**Correction** :
- splash ramené à **800 ms** + préchauffage du modèle en **idle task** après l'affichage
  (jamais avant un geste utilisateur) ;
- `loadModel` mémorise sa promesse (une seule initialisation ; retentative sur échec).

## Non couvert (honnête)

- Hébergement local + versionnage du modèle MediaPipe et ajout au cache PWA (offline
  complet) : **fait depuis la passe offline réel (2026-08-06)** — voir section dédiée ci-dessous.
- Cap d'inférence 20-30 fps avec mesure réelle : **non fait** (requiert instrumentation
  + décision produit sur la fluidité).
- Tests Playwright avec flux vidéo factice (Challenge/Fun/Rythmé) : **non faits** —
  Playwright non installé sur ce poste ; les tests Python + node couvrent l'essentiel.
- Test fuite (10 navigations, zéro piste/RAF/timer orphelin) : **non fait**.
- Validation device réel (alignement < 8 px sur 16:9/4:3/9:16, recalibration Fun à 0/3,
  emojis sur la bonne articulation) : **à faire par Vaiarii en HTTPS** — le headless
  ne peut pas prouver le rendu visuel.

## Passe 2 — finalisation P0 (2026-08-06)

| Cause | Correction | Test |
|---|---|---|
| **P0 5.1** stopRec non idempotent | `video.js` : stopPromise partagée (appels simultanés → même promesse), onerror + timeout de secours 1.5s, onstop jamais écrasé | `test-stoprec.js` 6/6 |
| **P0 5.2** countdown lançait Run après Back | countdowns annulables : token + vérification écran/mode à chaque tick et avant Run (3 modes) | `test-countdown.js` 6/6 |
| **P0 5.4** caméra active derrière Résultat | `closeCamera()` avant `router.show('result')` (3 modes) + révocation Object URL replay au remplacement et au back ; `stopPlayback()` en Rythmé | back-full 24/24 |
| **P0 §7** +50 si défi affiché à la fin | machine d'état défi (pending→active→succeeded/failed/expired), condition MESURABLE par défi, +50 uniquement sur réussite réelle via advanceChallenge | back-full 24/24 |
| **§3** commande unique de validation | `package.json` + `npm test` (unitaires node + audits python + lint ESM + e2e) | `npm test` exécuté |
| **§3** faux positif MediaPipe | `audit-exports.py` : exonère les imports CDN (FilesetResolver, PoseLandmarker) | audit-exports propre |

### Reste ouvert (voir AUDIT-CLOSURE.md pour la matrice complète)
P0 5.3/5.5/5.6/5.7 partiels (device requis), PWA offline réel, refonte
« grammaire iOS » (SVG icons, OKLCH, tokens rationalisés), accessibilité avancée,
fade Rythmé vers zéro sur silence, test Fun multi-FPS, records typés `metricType`.

## Passe 3 — audio, vie privée, timezone, onboarding (2026-08-06)

| Cause | Correction | Test |
|---|---|---|
| **P0 §5.8** le passage sélectionné n'était jamais bouclé : `playTrack` activait `source.loop` sans `loopStart`/`loopEnd` → boucle du buffer entier | `audio.js` : validation `0 ≤ start < end ≤ durée` (repli boucle complète), affectation `source.loopStart`/`source.loopEnd`, clamp start négatif ; track inconnu → `false` propre | `test-audio-loop.js` 22/22 (nouveau) |
| **P0 §5.9** `durationRecord` réglage fantôme (aucune UI) + nom absent de la carte de partage | retiré des défauts + purgé si persisté (`storage.js` getSettings) ; `share.js` : « Bravo {nom} ! » sur la carte (texte canvas tronqué 20 car., zéro injection) | `test-storage.js` 21/21 (nouveau) |
| **P0 §5.10** « Vider l'historique » laissait vidéos IndexedDB + calibration | `clearVideos()` + `purgeAllData()` (historique+vidéos+calibration+préférences+nom+onboarding), échec IDB signalé `ok:false` non bloquant ; bouton « Vider mes données » (Réglages>Données) + toasts succès/échec ; « Vider l'historique » purge aussi les vidéos | `test-storage.js` 21/21 (purge, échec clear, échec open, trim, delete) |
| **§8** BPM utilisateur faux 100 silencieux | étiquette « BPM estimé » + curseur 60-180 ajustable (`rythme.js`), `bpmEstimated` sur l'import ; affichage live « BPM estimé » honnête | `test-audio-loop.js` (rateToBpm/cadenceToRate) |
| **§9.2** streak/courbe découpés en UTC naïf (`date.slice(0,10)`) | `stats.js` : `dayKeyTahiti()` (Intl Pacific/Tahiti, repli documenté) appliqué à streak/streakFrom/progression + horloge injectable `__setNow` | `test-stats-timezone.js` 11/11 (23:59 vs 00:00 Tahiti, hier inclus, trou, buckets) |
| **§13** « Revoir le tutoriel » attendait un rechargement | `onboarding.js` exporte `showOnboarding()` ; `settings.js` l'ouvre immédiatement (fin → retour Home) | E2E section J (overlay ouvert sans reload) |
| **§5.8/§8** `playTrack` échouait sans être vérifié → run silencieux non signalé | `rythme.js` : retour de `playTrack` contrôlé → toast « Audio indisponible — session silencieuse » (acceptation explicite) | lint + E2E |
| **§9.2** pas de jour en ms → risque DST du fuseau local | `stats.js` : `DAY_MS = 86400000` (`d.setTime(d.getTime() - DAY_MS)`) dans streak/streakFrom/progression | `test-stats-timezone.js` 11/11 |
| E2E flaky `#detail-delete` (DOM stale avant re-render async) | `test-back-full.py` : `wait_for_function` sur le re-rendu au lieu d'un sélecteur déjà présent | E2E stable |
| CSS : classes BPM manquantes | `feature2.css` : `.rythme-bpm-row` / `.rythme-bpm-value` définies | audit-css : non définies repassées à 1 (artefact `glow-` connu) |

## Passe audit (2026-08-06) — vérification du code réel, 5 livrables

| Cause | Correction | Test |
|---|---|---|
| **A-01 P0** `magic.trigger` appelée par challenge/fun/rythme mais inexistante → TypeError en plein run (magic ON) | `magic.js` : méthode `trigger(lmPoint, intensity)` ajoutée (spawn ancré, intensité 1-5/2-8, garde `!lmPoint`) + skip dessin si `document.hidden` | `test-magic.js` 17/17 (nouveau) |
| **A-02 P0** Rythmé n'appelait JAMAIS `startRec` → aucun replay/vidéo sauvegardé | `rythme.js` : `startRec(audioOk ? createAudioCapture() : null)` au début du run | lint + E2E 26/26 ; preuve blob audio device |
| **A-03 P0** import audio sans limite (taille/MIME) | `audio.js` : `validateAudioFile` (≤50 Mo, MIME audio, extension, non vide) + message explicite dans le handler | `test-audio-loop.js` 7 assertions |
| **A-04 P0** replay muet (captureStream vidéo seule) | `audio.js` : `createAudioCapture()` (MediaStreamAudioDestinationNode sur masterGain) ; `video.js startRec(audioStream)` ajoute les pistes audio ; fallback propre | `test-audio-loop.js` (capture) ; preuve device |
| **A-05 P0** sw.js « offline complet » trompeur | SHELL complété (calibration/pose-scheduler/transform) + cache runtime `cdn.jsdelivr.net`/`storage.googleapis.com` + commentaire honnête | E2E (install SW) ; limite documentée OFFLINE-STATUS.md |
| **A-06 P1** historique : données stockées via innerHTML | `history.js` : titre/sous-titre via `textContent` | E2E historique |
| **A-07 P2** RAF overlay non suivis (challenge) | `scheduleOverlayDraw()` + cancel dans `stopCalLoop` | lint |
| **A-09 P2** pas de fade de silence en Rythmé | `audio.js` : `markMovement/updateSilenceFade/resumeAudioFromMovement` câblés (2s→0 en 1,5s ; reprise 0,5s) | `test-audio-loop.js` 5 assertions |
| **A-10 P2** Safari <14.1 : `masterGain.disconnect(captureDest)` déconnecte TOUTES les sorties → son muet définitif après un replay | `audio.js stopAudioCapture` : `disconnect()` sans argument puis rebranchement `ctx.destination` (masterGain ne se connecte qu'à destination + captureDest) | lint + `test-audio-loop.js` (stop/recréation capture) |
| **A-11 P2** fin Rythmé : `stopPlayback()` immédiat après `fadeOut(1.5)` coupait la rampe → coupure sèche | `rythme.js finishRythme` : `setTimeout(() => stopPlayback(), 1600)` — arrêt APRÈS le fade (§5.4) ; sûr car un nouveau run ne peut démarrer qu'après un countdown ≥ 2,9 s et stopPlayback est idempotent | lint + E2E |

## Passe FPS — score Fun indépendant du FPS (2026-08-06)

| Cause | Correction | Test |
|---|---|---|
| **Gate d'événements quantifié par la grille de frames** : `t - lastMovementT > 150` déclenchait ~1 événement/200 ms à 15 fps vs ~150 ms à 60 fps (quantification du seuil par le timestamp de frame) | `fun.js` : gate par **créneau de temps de trajectoire** `Math.floor(t/150) > lastMoveSlot` — au plus 1 événement par créneau de 150 ms, quel que soit le FPS | `test-fun-fps-e2e.py` (nouveau) : avant 15,2 % d'écart, après 0,00 % |
| **Fenêtres de score chronométrées sur le timestamp de frame** : dans un même créneau, la frame tombe à 133 ms (15 fps) vs 33 ms (60 fps) → cadMult/riff/défis calculés sur des horloges différentes | `fun.js` : `now` **canonique** = `Date.now() - (t - slotStart)` (début du créneau, même époque) passé à `scoreEvent`/`advanceChallenge`/`maybeSpawnChallenge` | `test-fun-fps-e2e.py` : écart 0,00 % (6791/6791/6791) |
| **A/B nécessaire** (règle 11 : ne pas changer sans preuve) | `git stash` de fun.js → écart 19,14 % (FAIL) ; corrigé → 0,00 % (PASS). Les deux corrections sont requises | A/B exécuté avant validation finale |
| **Trajectoire de test hors bande** : main à 5,1 Hz aliasée à 15/30 fps (corde entre frames < tangente près des pics → `'bras'` détecté par intermittence) | trajectoire synthétique **bande-limitée** : main à 3 Hz (≪ Nyquist 7,5 Hz à 15 fps), hanches 3 Hz — la vélocité frame-à-frame ne s'applique qu'aux signaux dans la bande de détection | `test-fun-fps-e2e.py` 4/4 |
| **État Fun partagé entre runs** : `lastMovementT`/`lastMoveSlot` jamais remis à zéro dans `startFunRun` | reset `fun.lastMovementT = 0` + `fun.lastMoveSlot = -1` au début de chaque run | lint + `test-fun-fps-e2e.py` (contexte neuf par FPS : aucun leak entre runs) |
| Rechargement de page cassait le seam de test (SW/cache servait modes.js non patché → detect null → score 0) | chaque FPS tourne dans un **contexte navigateur neuf** (pas de reload) | `test-fun-fps-e2e.py` 4/4 |

**Preuve** : `python tests/test-fun-fps-e2e.py` — scores 15/30/60 = 6791/6791/6791, écart relatif **0,00 % ≤ tolérance 1 %**, CONSOLE_ERRORS 0.

## Passe offline réel — MediaPipe versionné localement (2026-08-06)

| Cause | Correction | Test |
|---|---|---|
| **CDN runtime** : `modes.js` importait le bundle MediaPipe depuis `cdn.jsdelivr.net`, le WASM depuis `.../wasm` et le modèle depuis `storage.googleapis.com` — le SW ne pouvait les mettre en cache qu'APRÈS un premier chargement en ligne réussi | **Tout MediaPipe est téléchargé et versionné localement** dans `vendor/mediapipe/0.10.14/` (bundle ESM 137 Ko, WASM SIMD + nosimd ~18,7 Mo, modèle `pose_landmarker_lite.task` 5,8 Mo — provenance + sha256 dans `vendor/README.md`, licence Apache-2.0) ; `modes.js` importe `./vendor/mediapipe/0.10.14/vision_bundle.mjs`, charge le WASM depuis `./vendor/mediapipe/0.10.14/wasm` et le modèle depuis `./vendor/mediapipe/0.10.14/pose_landmarker_lite.task` | MIME vérifié sur XAMPP (`.mjs` → text/javascript, `.wasm` → application/wasm) + lint + E2E |
| **sw.js « offline complet » seulement en 2e session** : MediaPipe caché au runtime (cache-first ensuite), jamais disponible au tout premier lancement hors-ligne | `sw.js` : les 6 assets vendor sont ajoutés à `SHELL` (cache-first dès l'installation) ; **install tolérante** (`Promise.allSettled` — un asset manquant ne bloque plus le SW, le runtime cache couvre le manque à la 1re navigation en ligne) ; suppression du cache runtime des hosts CDN (plus aucune requête réseau MediaPipe) ; cache bumpé `ori-challenge-v22` | E2E (install SW) + matrice OFFLINE-STATUS.md |
| Reste : Google Fonts (Archivo/JetBrains Mono) encore réseau | Documenté non-bloquant : fallback système dans le CSS (`--font-body: sans-serif`, `--font-mono: monospace`) ; option P3 = woff2 locaux | OFFLINE-STATUS.md |

**Preuve** : `vendor/` commité (24,8 Mo), `npm test` complet vert (unitaires + audits + E2E 26/26 + 6/6 + 4/4, CONSOLE_ERRORS 0), `OFFLINE-STATUS.md` réécrit — **offline réel dès le premier lancement** : calibration/run/replay fonctionnent hors-ligne sans jamais avoir vu le réseau (mode avion direct inclus).

## Fichiers modifiés (passe audit)

`modules/magic.js` · `modules/audio.js` · `modules/video.js` · `modules/rythme.js` ·
`modules/history.js` · `modules/challenge.js` · `sw.js` · `package.json` ·
`tests/test-magic.js` (nouveau) · `tests/test-audio-loop.js` (étendu) ·
`AUDIT-CODE-REEL.md` (nouveau) · `RESOURCE-LIFECYCLE.md` (nouveau) ·
`OFFLINE-STATUS.md` (nouveau) · `SECURITY-STATUS.md` (nouveau) ·
`CODE-DOCUMENTATION-DELTA.md` (nouveau) · `AUDIT-CLOSURE.md` · `CHANGELOG-FIXES.md` ·
`tests/test-fun-rythme-e2e.py` (nouveau — passe E2E Fun/Rythmé) ·
`modules/fun.js` (passe FPS) · `tests/test-fun-fps-e2e.py` (nouveau — passe FPS)

## Fichiers modifiés (passe offline réel)

`vendor/mediapipe/0.10.14/*` (nouveau : bundle ESM + WASM SIMD/nosimd + modèle .task, 24,8 Mo) ·
`vendor/README.md` (nouveau : provenance + sha256) · `modules/modes.js` (imports locaux) ·
`sw.js` (SHELL vendor + install tolérante + bump cache v22) · `OFFLINE-STATUS.md` (réécrit) ·
`tests/audit-exports.py` (commentaire exonération vendor) ·
`AUDIT-CLOSURE.md` · `CHANGELOG-FIXES.md`

## Passe audit bis — revue code (2026-08-06)

| Cause | Correction | Test |
|---|---|---|
| **Safari <14.1** `masterGain.disconnect(captureDest)` déconnecte toutes les sorties (muet définitif) | `stopAudioCapture` : `disconnect()` global + rebranchement `ctx.destination` (portable partout) | lint + `test-audio-loop.js` 39/39 |
| **fin Rythmé** `stopPlayback()` coupait le fade de 1,5 s dès l'affichage de Résultat | arrêt de la source reporté à +1,6 s (après la rampe, §5.4) — aucun nouveau `playTrack` possible avant un countdown ≥ 2,9 s | lint + E2E 26/26 |

## Passe fusion prototype — signatures d'effets par geste (2026-08-07)

| Cause | Correction | Test |
|---|---|---|
| **Distribution uniforme** : tous les gestes spawnaient des emojis du pack avec des variations de taille — aucun geste n'avait de signature visuelle propre (le prototype AI Studio composait un bundle art-directed par geste : clap doré, ligne néon bras, halo couronne, éclairs genoux) | **Nouvelle particule `FluidDustParticle`** (cercle coloré lumineux, ondulant, léger) + **palettes par zone** (`arm` néon / `leg` cyan / `gold` doré / `implode` violet) ; `dust()`/`trail()` passent des emojis miniatures à la poussière colorée ; **signatures par geste** : `clapExplosion` (burst doré + 👏), `crownHalo` (halo + 👑), `kneeSparks` (⚡/✨ bilatéraux), `armLine` (ligne néon + 👐), `armImplosion` (implosion violette + 🤲) | `tests/test-magic-triggers.js` 34/34 (dust coloré par zone vérifié : radius et non-emoji) |
| **7e geste absent** : tronc/buste (inclinaison épaules) — le prototype avait `torsoGestureHit` (seuil par-frame 0,032 ≈ 0,96 u/s à 30 fps, FPS-dépendant) + aura pulsante `spawnTorsoGesture` | `magic.js` : détection par **vitesse du centre des épaules normalisée par dt > 0,85 u/s** (FPS-indépendant ; seuil 0,5 spammerait car le tronc suit les hanches en continu) + debounce 800 ms + **centre oublié si épaules perdues** (pas de faux geste à la réapparition, même règle que le clap) ; méthode `torsoAura()` (6 cercles palette `torso` vert/rouge/bleu) + callout « TRONC & POSTURE ! 🔥 » | `tests/test-magic-triggers.js` : torsoAura → particules + inclinaison → callout + réapparition décalée → pas de faux TRONC (39/39) |
| **2 gestes absents** : bras écartés et bras resserrés n'existaient pas (le prototype avait `armSpread`/`armContract`) | détection **posture** FPS-indépendante : `distN = distance(mains)/largeur épaules`, hystérésis 1.45/1.5 à l'ouverture (retour < 1.45 requis avant re-déclenchement), zone resserré 0.45–0.85 (hors clap), debounce 750 ms, machine d'état `_wasArmSpread` (écartement → resserré dans l'ordre) | `tests/test-magic-triggers.js` : bras écartés → callout + `_wasArmSpread` posé ; maintenu écarté → pas de re-spread (hystérésis) ; resserrés → callout + état retombé |
| Bug de séquence : `_prevClapDistN` était mis à jour AVANT le test des bras → l'hystérésis comparait à la nouvelle distance (bloquait l'écartement) | capture `prevDistN` (frame précédente) avant mise à jour — partagée avec le clap (traversée de seuil) | test hystérésis vert |
| Direction non imposée (review) : un clap parti depuis l'état « écarté » (2.0 → 0.05 saute la zone resserré) laissait `_wasArmSpread` vrai → l'implosion se déclenchait pendant la RÉOUVERTURE des bras | **direction exigée** : écartement seulement si `distN` CROÎT (`opening`), resserré seulement si `distN` DÉCROÎT (`closing`) — effet visuel toujours cohérent avec le mouvement | `tests/test-magic-triggers.js` : clap depuis écarté (état conservé) + réouverture sans implosion (36/36) |
| Couche DÉTECTION intacte (exigence) | aucun seuil existant modifié : clap, hanches, tête, genoux, chevilles, épaules gardent leurs valeurs ; seules les méthodes d'APPLICATION ont été enrichies | `test-fun-fps-e2e.py` écart 0,00 % |

## Passe densité selon l'intensité (2026-08-07) — gestes proportionnels

| Cause | Correction | Test |
|---|---|---|
| **Densité fixe** : clap fort et clap léger produisaient le même nombre de cercles — l'effort du geste n'était pas lisible visuellement | helpers `_normalizeSpeed` (vitesse u/s → 0..1 linéaire borné, garde `Number.isFinite`) + `_sigCount` (intensité → nombre de cercles dans une fourchette) ; chaque signature paramétrée par l'intensité calculée depuis sa vitesse de détection : clap 0,35→12 u/s → 6-16 cercles (+ 👏), tête 0,55→4 → 4-10 (+ 👑), genoux 1,5→8 → 2-5 par genou, tronc 0,85→4 → 4-10, bras/jambes 0,45→3 → 1-2 cercles par point ; **plages larges** car dt clampé à 1/8 + traversée clap ≥ 0,4 u → la vitesse réelle dépasse presque toujours 3 u/s (un max bas = intensité toujours 1,0 = clap binaire) ; caps partagés préservés (réserves emojis fixes) | `tests/test-magic-triggers.js` 45/45 : clap fort > léger (intensité 0 vs 1), halo/sparks/aura/dust croissants avec l'intensité ; test « clap doux par dt » retiré — dt clampé à 1/8 rend un vrai clap lent insimulable via _procT (couvert par les appels directs) |
| Vitesse recalculée plusieurs fois par frame | `processLandmarks` : chaque vitesse de geste calculée UNE fois puis réutilisée (headSpeed, kneeSpeedSum, legSpeedSum, armMaxSpeed, legMaxSpeed) | lint + 47/47 |

## Passe densité élargie (2026-08-07) — hanches + épaules proportionnelles

| Cause | Correction | Test |
|---|---|---|
| **`hipJet` fixe** : le jet de hanches (fa'arapu + roulis continu) produisait toujours 7 émojis (12 en Fun) — un demi-tour lent et un fa'arapu vif rendaient pareil | `hipJet(lm, intensité)` : 3..7 émojis (6..14 en Fun) selon la vitesse ; branchement des DEUX déclencheurs — demi-tour : `\|vx\|/dt` (0,5→4 u/s), roulis : `hipSpeed` (0,9→4 u/s) | `tests/test-magic-triggers.js` : jet hanches fort > léger, léger ≥ 3, fort ≤ 7 (49/49) |
| **Trail épaules fixe** : 1 seul cercle de poussière quelle que soit la vitesse de l'épaule | trail épaules : `1 + round(intensité × 2)` cercles (0,8→2 u/s → 1..3 par point — hi=2 pour que l'épaississement soit visible dès ~1,1 u/s, pas seulement sur les flicks violents) — le trail s'épaissit quand le bras bouge vite | lint + 53/53 |

## Passe effets de score proportionnels (2026-08-07) — cohérence globale de l'effort

| Cause | Correction | Test |
|---|---|---|
| **Dizaine Fun fixe** : `explosionAtNormalized(anchor, 12)` — 12 particules quel que soit l'effort de l'événement | `magic.explosion(x, y, count, intensity)` + `explosionAtNormalized(lm, count, intensity)` : densité **50..100 %** du count selon l'intensité 0..1 (100..200 % en Fun) ; dizaine → `explosionAtNormalized(anchor, 12, effort)` où effort = vitesse max du joint (0,5→3 u/s) | `test-magic.js` 27/27 : explosion effort max > nul, 50 % = count/2, 100 % = count, Fun ×2 ≤ cap |
| **Spawn de score Fun déconnecté de l'effort** : `magic.trigger(anchor, types.size)` — le NOMBRE de types actifs, pas la violence du geste (un geste seul violent et 3 types légers rendaient pareil) | effort = vitesse max du joint (u/s, 0,5→3 → 0..1) → `magic.trigger(anchor, 1 + round(effort × 4))` (1..5, mêmes bornes countForIntensity) | lint + E2E fun-fps 4/4 (score inchangé) |
| **Explosion finale fixe** : `explosionAtNormalized(…, 20)` quel que soit le score vs record (Challenge + Rythmé) | intensité finale = `min(1, score/record)` — premier run ou record battu → explosion MAX ; score loin du record → célébration plus petite (l'effort vs la barre est lisible) | lint + E2E 26/26 |
| **HipJet hanches (Challenge/Rythmé)** : déjà proportionnel (`p2p/calAmp` 1..5), inchangé — documenté | — | E2E FPS 0,00 % |

## Passe lissage temporel de l'intensité (2026-08-07) — anti-clignotement

| Cause | Correction | Test |
|---|---|---|
| **Densité clignotante sur geste irrégulier** : la vitesse brute oscille d'une frame à l'autre (ex. dust bras 1..2 cercles alternés, épaules 1..3) — la densité des signatures et du spawn de score semblait pulsait au lieu de suivre l'effort | `magic.js` : `smooth(key, raw)` — moyenne glissante exponentielle (EMA) par geste (`_intSmooth`, reset dans `clear()` + `resetSmooth()` public au début de run) ; **seed `?? raw` : le 1er geste d'un run passe à pleine force (pas de ramp-in atténué sur le clap d'ouverture)** ; appliquée à TOUTES les intensités de `processLandmarks` (clap, tête, genoux, bras, jambes, épaules, roulis + demi-tour hanches, tronc) avec décroissance vers 0 quand le geste est inactif (raw=0 — y compris `hipDir` sur frames sans demi-tour et `clap` pendant une perte de mains) ; `fun.js` : effort du spawn de score via `magic.smooth('effort')`, `magic.resetSmooth()` au startRun | `test-magic-triggers.js` 59/59 : seed pleine force, geste constant stable, échantillon faible atténué, décroissance inactif, clés indépendantes, reset clear |
| **Alpha FIXE (0,4)** : un compromis moyen — trop réactif sur un geste hésitant (densité instable), trop lisse sur un geste décisif (l'effort traîne derrière le mouvement) | **alpha ADAPTATIF** : `trend` (EMA du delta, direction persistante) vs `jitter` (EMA de |delta|, activité totale) → `conf = min(1, |trend|/(jitter+1e-6))` (SNR) → `alpha = 0.15 + 0.6*conf` — geste DÉCISIF (accélère dans le même sens) → conf ≈ 1 → alpha haut (0,75, réactivité, lag minimal ~0.03) ; geste HÉSITANT (oscille) → trend ≈ 0 → alpha bas (0,15, lissage fort) ; convergence asymptotique vers le brut constant. **Piège évité (review)** : `|trend|/(|trend|+jitter)` est TOUJOURS ≤ 0,5 par inégalité triangulaire → alpha 0,45 max, l'adaptivité n'aurait quasi rien changé (l'ancien fixe était 0,4) — le SNR est la bonne formule | `test-magic-triggers.js` 62/62 : hésitant → reste ~0,5 (atténuation), décisif → suit le brut (> 0,9), brut constant → convergence 1e-3 |
| Risque de régression score : le lissage pourrait toucher le score si l'intensité y était utilisée | lissage purement VISUEL (les signatures et le spawn prennent l'intensité lissée, le score reste calculé sur les compteurs/multipliers bruts) | `test-fun-fps-e2e.py` écart 0,00 % (8700/8700/8700) |

## Passe callouts de gestes (2026-08-07) — import prototype AI Studio

| Cause | Correction | Test |
|---|---|---|
| **Aucun feedback visuel explicite** des gestes reconnus : seuls les emojis réagissaient (le prototype AI Studio avait des `GestureTextParticle` « CLAQUEMENT ! », « BRAS ÉCARTÉS ! »… que notre version n'avait pas) | `magic.js` : classe `MagicCallout` + méthode `callout(lmPoint, text, color, kind)` — textes animés (pop-in, flottement, fade 1 s) ancrés sur le squelette via le transform de surface, **debounce 1,2 s par geste** (pas de spam), **cap 6** simultanés, tableau séparé des particules (ne consomme pas le cap emoji 200), vidé par `clear()` | `tests/test-magic-triggers.js` 24/24 (callout créé au clap, texte correct, débouncé, borné à 6, vidé au disable) |
| Textes branchés sur les 5 gestes du moteur | `processLandmarks` : `FA'ARAPU !` (hanches), `TÊTE ! 👑` (nez rapide), `GENOUX ! ⚡` (genoux), `JAMBES ! 💫` (chevilles), `CLAQUEMENT ! 👏` (clap robuste) | `test-magic-triggers.js` : clap → callout CLAQUEMENT, tête → TÊTE, genoux → GENOUX |

## Passe §16 — fermeture des 4 critères ouverts de la matrice (2026-08-07)

| Cause | Correction | Test |
|---|---|---|
| **§9.1 / critère 10 — records comparés par mode uniquement** : `getRecord(mode)`/`records()` comparaient le `score` brut toutes durées/tracks/unités confondues (le 60 s endurance battait toujours le 15 s sprint ; count vs peak mélangés) | **records typés `metricType`** : `metricKeyOf(session)` (challenge → `tempo`/`duration` + vitesse dérivée, fun → `points`, rythme → `count`) ; `getRecord(mode, key)` lit la clé courante, `records()` n'expose QUE la clé par défaut de chaque mode (comparaison homogène), `recordByKey(mode, key)` pour les écrans de config ; sessions legacy sans métadonnées → dérivation à la lecture + clé `legacy` honnête (jamais attribuées à tort à un sprint) ; 3 modes branchés (record de la config courante dans `renderConfig`, clé du run dans `finishRun`/`finishFun`/`finishRythme`, carte Home sur clé par défaut) | `tests/test-records-metric.js` (nouveau) 29/29 : 15 s vs 60 s isolés, count vs peak séparés, legacy honnête, idempotence |
| **Critère 12 — pas de test fuite** : les ObjectURL des replays n'étaient révoquées qu'au Back matériel (`router.onBack('result')`) ; le clic `#result-home`/`#result-retry` fait `router.show()` direct → **fuite réelle révélée par le nouveau test** (1→2→3 URLs orphelines selon les modes) | helper `releaseReplay()` (3 modes) révoque l'ObjectURL + vide `src` sur TOUS les chemins de sortie du résultat (home, retry, back) ; `tests/test-leak-cycles.py` (nouveau) : 10 cycles navigation+run headless, inventaire complet RAF/VFC/timers/tracks audio/caméra/ObjectURL | `test-leak-cycles.py` **12/12 — zéro ressource orpheline** |
| **Critère 15 — aucun audit WCAG automatisé** : `--primary` (#E11D48) en TEXTE sur fond sombre = 4,2:1 (< 4,5) et blanc sur `--primary-grad` (#FB7185) = 2,7:1 — échecs AA réels (timer danger, countdown GO, run-label 13 px, action danger) | nouveau token **`--accent-text`** par thème (rose clair ≥ 4,6:1 sur sombre) appliqué aux 4 usages texte ; **CTA gradient assombri** (blanc sur rose vif → blanc sur rose foncé ≥ 4,5:1) ; hitbox `.toggle` étendue à 44 px via pseudo-élément (visuel compact conservé) ; `.onb-skip` 88×30 → 44 px ; `audit-a11y.py` (nouveau) : statique (tokens AA calculés, focus-visible, reduced-motion, aria) + runtime Playwright (touch targets **effectifs** = union élément ∪ pseudo, zoom 200 % sans débordement horizontal) | `audit-a11y.py` **7/7** (statique 5/5 + runtime 2/2) |
| **Critère 16 — perf rendu non instrumentée** : aucun test ne vérifiait le budget d'inférence/rendu annoncé | `tests/test-perf-render.py` (nouveau) : pipeline réel headless (modèle fake, vidéo fake) — reproduit le cycle scheduler (`canInfer`/`endInference`/`recordDuration`), mesure **p95 durée d'inférence ≤ 42 ms** (budget 24 Hz), vérifie rendu qui ticke + UI live + 0 erreur console | `test-perf-render.py` PASS : p95 **31,8 ms** ≤ 42 ms |

**Preuve** : matrice §16 — critères 10, 12, 15, 16 passés de **Ouvert → Fermé** (10/12/15/16), AUDIT-CLOSURE.md synchronisé, Go/No-Go = **8/16 Fermés + 3 Partiels + 5 Ouverts (4 device, 1 zoom lecteur d'écran)**.

## Passe E2E Fun/Rythmé (2026-08-06) — les modes que l'E2E ne couvrait pas

| Cause | Correction | Test |
|---|---|---|
| **A-01/A-02 invisibles** : l'E2E ne couvrait que Challenge — les bugs Fun/Rythmé (magic.trigger, startRec jamais appelé) survivaient | nouveau `tests/test-fun-rythme-e2e.py` : parcours complets Fun ET Rythmé en headless avec **landmarks synthétiques injectés** (route interception de `modes.js` : `__oriFakeDetect`/`__oriFakeModel` → detect/loadModel court-circuités, tout le reste réel : counter, magic, fun, rythme, video, storage) + **assertions console strictes** (0 erreur/pageerror) | E2E Fun/Rythmé **6/6** (nouveau, câblé `npm test`) |
| **A-12 P0** `magic.explosion()` appelée par `explosionAtNormalized()` mais inexistante → TypeError en pleine finalisation Rythmé (le résultat ne s'affichait jamais) et sur la dizaine Fun | `magic.js` : méthode `explosion(x, y, count)` radiale ajoutée (cap 200 respecté) — découverte par le nouvel E2E, invisible en Challenge (magic OFF par défaut) | `test-magic.js` 23/23 (6 assertions explosion) + E2E 6/6 |
| Rythmé : cadence→BPM live vérifié dans le navigateur (pas seulement en unitaire) | assertion E2E `#run-bpm` visible + contient « BPM » pendant le run | E2E 6/6 |
| Rythmé : enregistrement réel vérifié (A-02) | assertion E2E replay visible = blob produit par `startRec` (avant fix : caché) + session historique `count >= 1` | E2E 6/6 |
| Fun : points réellement calculés (combine bassin+bras) + replay + historique | assertions E2E `#run-score > 0`, label « points Fun », replay visible, `pointsFun > 0` persisté | E2E 6/6 |
