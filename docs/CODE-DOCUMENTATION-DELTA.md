# CODE-DOCUMENTATION-DELTA — ORI-CHALLENGE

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


> Écarts entre la documentation et le code réellement exécuté (2026-08-06).
> Règle : la doc doit décrire l'état réel, pas l'état souhaité.

## Écarts constatés et résolus

| Doc / claim | Code réel | Décision |
|---|---|---|
| ANIMATIONS-TECHNIQUES.md, EFFETS-VISUELS.md, DESIGN-SYSTEM.md : « GSAP est la bibliothèque d'animation unique du projet » | **Aucun import GSAP** — aucune balise GSAP dans index.html ; animations = CSS keyframes + RAF natif | **Résolu (passe 5, 2026-08-07)** : ANIMATIONS-TECHNIQUES.md, MOTION-DESIGN.md, TRANSITIONS.md, EFFETS-VISUELS.md réécrits sur l'état réel (CSS keyframes + Canvas 2D/RAF, tokens `--ease-*`) ; DESIGN-SYSTEM.md corrigé (splash ~800 ms, pas de boutons ±, 15 succès +1 spécial, historique sans miniatures). GSAP n'apparaît plus que comme mention négative « aucun GSAP » |
| sw.js : « Offline complet (PW-04) » | SHELL incomplet (3 modules manquants) + MediaPipe CDN jamais caché | **Corrigé** : SHELL complet (23 modules) ; passe audit = cache runtime CDN, remplacé par la passe offline réel = MediaPipe vendored `vendor/mediapipe/0.10.14/` (bundle+WASM+modèle) dans SHELL cache-first — offline réel au 1er lancement (voir OFFLINE-STATUS.md) |
| AUDIT-CLOSURE §5.7 « replay avec audio présent en Rythmé via MediaRecorder » | Aucune piste audio dans le flux recorder ; de plus **le recorder n'était jamais démarré en Rythmé** | **Corrigé** (A-02 + A-04) : `startRec(createAudioCapture())` en Rythmé |
| PLAN-REFONTE §5.9 / DESIGN-SYSTEM : réglage `durationRecord` | Aucune UI ne le consomme | **Corrigé** (passe 3) : supprimé des défauts + purgé |
| EFFETS-VISUELS.md §1 : « count 50, maxCount 200, spawnRate 5 » | magic.js : `MAX_PARTICLES = 200`, spawn par événement (pas de spawnRate global), boucle pilotée par setEnabled | **Résolu** : EFFETS-VISUELS.md §1.4 décrit l'état réel (déclencheurs squelettiques, signatures par geste, FluidDustParticle, cap 200) |
| ROADMAP Feature 5 : « miniatures vidéo » dans l'historique | Historique : pastille emoji (pas de miniatures) | Claim non tenu → **retiré de DESIGN-SYSTEM.md** (pastille emoji documentée) — implémentation P2 si demandée |
| DESIGN-SYSTEM §3.6 : « Correction ± » sur le résultat | Aucun bouton ± dans index.html / résultat | Claim non tenu → **retiré de DESIGN-SYSTEM.md** (remplacé par partage carte/vidéo ; `corrected` reste dans le schéma sans UI) |
| DESIGN-SYSTEM §3.1 : splash 2-3 s | Splash 800 ms (P2.F, préchauffage idle) | **Résolu** : DESIGN-SYSTEM.md dit ~800 ms |
| AUDIT-CLOSURE §6.1/§6.2 (matrice précédente) : « Ouvert » | Scheduler 24 Hz (pose-scheduler.js) + calibration versionnée (schemaVersion 2) implémentés et testés | **Corrigé en passe 3** (docs alignées) |
| ANIMATIONS-TECHNIQUES : `gsap.globalTimeline.clear()` sur reduced motion | Aucun GSAP ; reduced motion géré par CSS + `prefers-reduced-motion` | **Résolu** : ANIMATIONS-TECHNIQUES.md réécrit (CSS + réglage « Réduire les animations ») |
| PLAN-REFONTE : « 16 succès » (stats.js `ACHIEVEMENTS`) | 15 succès + 1 spécial (météo, `test: () => false`) exclus du total déblocable | **Résolu** : DESIGN-SYSTEM.md dit « 15 déblocables +1 spécial réservé » |
| TEST-PLAN.md : parcours device (iPhone/Android) | Non exécutés headless | Statut manuel requis (voir liste de vérifications) |

## Écarts corrigés par a38c53b (2026-08-29) — 14 défauts

> **Commit `a38c53b` (2026-08-29) — 14 écarts documentation/code fermés en code (388 assertions) + 31 anomalies ouvertes (§8 `AUDIT-CAMERA-POSE.md`).** Les lignes ci-dessous décrivent l'état réel **après** le correctif ; l'ancien claim est rappelé pour traçabilité.

| Doc / claim (avant a38c53b) | Code réel (après a38c53b) | Décision |
|---|---|---|
| `video.js` : « caméra fermée proprement » — mais `openCamera()` pouvait rallumer le flux hors écran après `closeCamera()` (await `getUserMedia`/`loadedmetadata`/`tuneExposure` ~1,5 s) | `video.js` : `cameraGeneration` incrémentée à chaque `closeCamera()`, garde `stale()` après CHAQUE `await`, `cancelledOpen()` neutre, `stopStream()` du flux orphelin ; test `tests/test-camera-cancel.js` | **Corrigé P0-9** — doc alignée sur le cycle de vie réel (`RESOURCE-LIFECYCLE.md`) |
| `pose-worker-client.js` : timeout 250 ms abandonnait la frame mais ne débloquait jamais le scheduler → doc « analyse continue » fausse | `pose-worker-client.js` : `onTimeout` + `timedOutTokens: Set` ; `modes.js` : `onTimeout` libère `scheduler.endInference()`, `consecutiveTimeouts>=8` → fallback | **Corrigé P0-7** |
| `modes.js` : circuit-breaker worker → « repli main-thread » annoncé mais jamais chargé (restait `failed` à vie) | `modes.js` : `fallbackToMainThread()` effectif (`loading-main` → `main`) avec `preferMainThread`/`mainFallbackTried`, `backendState` explicite `starting\|worker\|loading-main\|main\|failed` | **Corrigé P0-8** |
| `video.js` : `tuneExposure()` « corrige la sous-exposition » mais mesurait avant `play()` (probe noir → jamais corrigé) | `video.js` : `play()` d'abord, attente `readyState>=2` (`loadeddata`/`canplay`/`requestVideoFrameCallback` + 1200 ms), mesure `estimateLightLevel(currentVisibleView())` après 1ʳᵉ frame ; `stale()` respecté | **Corrigé P1-6** |
| `storage.js` / `purgeAllData()` : doc « purge complète » mais `fun_total_points` stocké hors `KEYS` survivait | `storage.js` : `KEYS.funTotal='fun_total_points'` centralisé, `fun.js` lit `KEYS.funTotal`, `purgeAllData()` fait `remove(KEYS.funTotal)` | **Corrigé P1-7** |
| `storage.js` : `clearHistory()`/`purgeAllData()` « best-effort » silencieux — UI « Données effacées » même si IDB restait pleine | `storage.js` : `_mirrorHistoryToDB()` strict vs `_mirrorHistoryToDBBestEffort()` ; `purgeAllData()` retourne `{ok, videosCleared, historyCleared}` ; `settings.js` toaste différencié | **Corrigé P1-8** |
| `storage.js` : `openDB()` « IDB disponible » mais `_dbPromise` rejetée restait en cache → IDB morte toute la session | `storage.js:114` : `.catch` remet `_dbPromise=null` et re-throw (retry au prochain appel) | **Corrigé P1-9** |
| `storage.js` : `getHistory()` « synchrone LS » vide après quota LS alors que l'IDB contenait les sessions (perte apparente au rechargement) | `storage.js` : `_writeLSHistory()` retourne `bool` + `warn` + `ori-storage-error:history-quota`, `_rehydrateHistoryFromDB()` au boot + `ensureMigration()`, `void _rehydrateHistoryFromDB()` au chargement | **Corrigé P1-10** |
| `stats.js` : succès « Danseur du dimanche / Oiseau matinal / Noceur » annoncés « fuseau Tahiti » mais calculés via `getDay()/getHours()` navigateur | `stats.js` : `tahitiWeekday()` / `tahitiHour()` via `Intl.DateTimeFormat({timeZone:'Pacific/Tahiti'})` + `formatToParts` | **Corrigé P1-11** |
| `calibration.js` + `challenge/fun/rythme.js` : doc « calibration homogène » mais Challenge exigeait `bodyPx>=260 + lumière + fullBody`, Fun/Rythmé rien | `calibration.js` : constantes `CAL_MIN_BODY_PX=260` / `CAL_LIGHT_*` / `CAL_POSE_MIN_VIS` / `CAL_ANGLE_MAX_DEG` + `baseCalibrationChecks()` + `isLightOk()` ; `challenge.js`/`fun.js`/`rythme.js` échantillonnage 30 frames (~500 ms), `fullBodyOkStreak>=7`, `lowLightSince` en ms | **Corrigé P1-12** |
| `challenge.js` : warning « faible lumière depuis 2 s » compté en frames (`>120` = 7200 frames ~4 min) → doc fausse | `challenge.js` : `lowLightSince` (timestamp ms), `lowFor2s = t-lowLightSince>2000`, `lightSampleCounter=30` | **Corrigé P2-8** |
| `pose-scheduler.js` : thermal log « from→to » mais `from` loggé après `setTargetHz()` → `from==to` | `pose-scheduler.js` : mémorise `prevHz` avant `setTargetHz()` pour `throttle`/`restore` | **Corrigé P2-9** |
| `styles/app.css` / `components.css` / `feature2.css` : CSS décrit `.cam-bg-blur` / `.light-warning-icon` mais jamais branchés (mort) | Supprimés (19 + 5 + 14 lignes) | **Corrigé P2-10** |
| `index.html` / `camera-controller.js` : guide « 2–3 m » vs cadrage adaptatif (contredit P0-1/P1-12) | « Ajuste ta distance pour que tout ton corps remplisse le cadre, pieds et tête visibles. » ; `camera-controller.js` sans distance fixe | **Corrigé P2-11** |
| `OFFLINE-STATUS.md` / `sw.js` : cache décrit comme « v<hash> » sans version figée | `sw.js` → `ori-challenge-v7f373bdd37` (57 assets, 29,3 Mo précachés + `full` 9,4 Mo à la demande) — voir `OFFLINE-STATUS.md` | **À jour a38c53b** |

> **Reste ouvert** : 31 anomalies (§8 `AUDIT-CAMERA-POSE.md` : 9 P0, 16 P1, 6 P2) — non incluses dans a38c53b. Ce registre ne prétend pas « tout est fermé ».

## Cohérences confirmées (pas de delta)
- Callouts de gestes (import prototype AI Studio) : EFFETS-VISUELS.md §1.3 ajouté (5 gestes, debounce 1,2 s, cap 6) — ✓ code (`magic.js MagicCallout`) + test (`test-magic-triggers.js`).
- 3 modes Challenge/Fun/Rythmé, Mode Magique transversal — ✓ code.
- Calibration 3 fa'arapu + persistance contrôlée — ✓.
- Replay 540×960 (canvas cover) — ✓.
- Historique 5 vidéos (trimVideos(5)) — ✓.
- PWA installable (manifest + SW) — ✓.
- Navigation back matériel → accueil + cleanup — ✓.
- Purge « Vider mes données » (passe 3) — ✓ code + E2E.

## Action requise
Réécriture GSAP : **faite (passe 5, 2026-08-07)** — ANIMATIONS-TECHNIQUES.md /
MOTION-DESIGN.md / TRANSITIONS.md / EFFETS-VISUELS.md / DESIGN-SYSTEM.md
alignés sur l'état réel (CSS keyframes + Canvas 2D/RAF, aucun GSAP). Le
présent document reste le registre des écarts historiques résolus.
