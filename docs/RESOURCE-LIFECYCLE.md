# RESOURCE-LIFECYCLE — ORI-CHALLENGE

> **Inventaire des ressources, de leur propriétaire et de leur chemin de cleanup,
> vérifié dans le code réel (2026-08-29, `a38c53b` — 14 défauts P0-P2 corrigés ; 31 anomalies §8 fermées par `e69b14e` ; revue de logique appliquée `4fa838b` le 2026-08-31 ; passe précédente 2026-08-15 calibration Worker).**

## Règle appliquée
Toute ressource créée a un propriétaire et un cleanup : stream, track, RAF,
VFC, timeout, interval, AudioNode, MediaRecorder, Object URL, DB, listener.

| Ressource | Créée par | Propriétaire | Cleanup | Vérifié |
|---|---|---|---|---|
| MediaStream caméra | `video.js openCamera` | module `video.js` | `closeCamera()` → `track.stop()` sur toutes les pistes + `srcObject=null` ; appelé au back (calibration/countdown/run), avant résultat (3 modes), au retry/home | ✓ |
| Fin de piste caméra | `video.js attachTrackLifecycle` | module `video.js` | listener `ended` détaché par `closeCamera()` ; événement utilisateur `camera-failure` → Réessayer/Abandonner | ✓ |
| Double ouverture caméra | — | `openPromise` | Une seule ouverture à la fois ; l'ancien stream est stoppé avant la nouvelle | ✓ (test-stoprec/back-full) |
| `loadedmetadata` timeout | `openCamera` | closure locale | `setTimeout(resolve, 1500)` — résout (ne bloque jamais) | ✓ |
| `video.play()` refusé | `openCamera` | — | `p.catch(()=>{})` — jamais bloquant | ✓ |
| Plein écran + rotation portrait | `requestPortraitMode` / `lockPortrait` | — | demande au geste de lancement ; `unlock` + sortie plein écran dans `closeCamera` ; fallback CSS si l'onglet refuse le verrouillage | ✓ |
| Boucle calibration (VFC/RAF) | `challenge/fun/rythme` | `calVfc/calRaf` + token | `stopCalLoop()` : cancel VFC + RAF ; appelé au back, au retry, à la fin | ✓ |
| RAF overlay dessin (challenge) | `scheduleOverlayDraw` | `pendingOverlayRaf` | cancel dans `stopCalLoop` | ✓ (A-07) |
| Boucle run (VFC/RAF) | `challenge/fun/rythme` | `session.raf/vfc`, `fun.raf/vfc`, `rythme.raf/vfc` | `stop*Loop()` : cancel ; `runRunning=false` coupe la reprogrammation ; back run → stop + stopRec | ✓ (P1.D testé) |
| Countdown `setTimeout` | 3 modes | token `*CountdownToken` + `alive()` (écran+mode+token) | Back/retry → callbacks ignorés, Run jamais lancé | ✓ (test-countdown 6/6) |
| Timers calibration (`setTimeout` réussite/échec) | 3 modes | token `calSessionToken` | callbacks périmés ignorés | ✓ (P0.B) |
| Toast timer | `toast.js showToast` | `_timer` | `clearTimeout` avant chaque nouveau toast | ✓ |
| MediaRecorder | `video.js startRec` | `recording.recorder` | `stopRec()` : stopPromise partagée, onstop unique, timeout 1,5 s, onerror, `null` si aucun chunk | ✓ (test-stoprec 6/6) |
| Pistes audio du flux recorder | `startRec(audioStream)` | `recording.recorder` | livrées au blob ; flux détruit avec le recorder | ✓ (A-04) |
| AudioContext / masterGain | `audio.js ensureCtx` | singleton module | persiste (léger) ; `stopPlayback` : source.stop+disconnect, gain disconnect ; `stopAudioCapture` | ✓ |
| AudioBufferSourceNode | `playTrack` | `playback.source` | `stopPlayback` → stop + disconnect + null ; jamais recréé par frame | ✓ (test-audio-loop) |
| GainNode playback | `playTrack` | `playback.gain` | `stopPlayback` → disconnect + null | ✓ |
| Earcon gains | `earcon` | closures | disconnect à +800 ms | ✓ |
| Chime packs | `packs.js playPackChime` | closure | `ctx.close()` à +600 ms | ✓ |
| Object URL replay | 3 modes | `lastReplayUrl` | révoquée au remplacement + au back du résultat + `src=''` | ✓ (P0 5.4) |
| Object URL partage fallback | `share.js shareFiles` | closure | anchor retirée + `URL.revokeObjectURL` à +1,5 s | ✓ |
| Focus des modales | `modal.js openModal` | dialogue actif | focus initial, boucle Tab/Shift+Tab, Escape et restauration du focus précédent | ✓ (test-modal-flows) |
| IndexedDB connexion | `storage.js openDB` | par opération | `db.close()` sur succès, erreur et abort de chaque transaction | ✓ |
| Vidéos IndexedDB | `saveVideo` | `trimVideos(5)` | les plus anciennes supprimées au-delà de 5 | ✓ (test-storage) |
| Event listeners permanents | `init*` | module concerné | listeners sur éléments statiques (jamais retirés — cohérent, l'app vit tant que la page vit) | ✓ |
| Listener temporaire swipe pack | `packs.js enableSwipeDown` | closure | `removeEventListener` à la fin du geste | ✓ |
| Boucle magic | `magic.setEnabled(true)` | `magic.raf` | `setEnabled(false)` → cancel + clear ; skip dessin si `document.hidden` | ✓ (test-magic) |
| Scheduler inférence | `pose-scheduler` | `inferenceInFlight` | `endInference` dans `finally` de `detect` | ✓ (test-pose-scheduler) |
| État de pose fraîche | `pose-state.js` | `PoseState` | expiration automatique à 400 ms + `clear()` à la fermeture caméra | ✓ (test-pose-state) |
| Worker MediaPipe | `pose-worker.js` / `pose-worker-client.js` | client Worker | `stop()` + `terminate()` à la fermeture caméra ; une seule ImageBitmap en vol | ✓ |
| Prompt installation PWA | `pwa.js` | `deferredInstallPrompt` | consommé après clic ; vidé sur `appinstalled` ; jamais automatique | ✓ (test-pwa-install) |
| **Génération annulable caméra** *(a38c53b P0-9)* | `video.js openCamera` — `cameraGeneration` (entier incrémenté à chaque `closeCamera()`) | module `video.js` (`cameraGeneration` + garde `stale()`) | `closeCamera()` → `cameraGeneration++` **avant** `stopStream()` ; `openCamera()` garde `stale() = generation !== cameraGeneration` après CHAQUE `await` (`getUserMedia`, `loadedmetadata` 1,5 s, `requestVideoFrameCallback`/`loadeddata` 1,2 s, `tuneExposure`) → si `stale()` : `stopStream(newStream)` + `detachTrackLifecycle()` + `stream=null` + `video.srcObject=null` + `cancelledOpen()` neutre (aucun état global muté, `flip()` lit `result?.facing` → `undefined` sans effet) ; aucun voyant allumé hors écran | ✓ (`tests/test-camera-cancel.js` 388 assertions a38c53b) |
| **Exposition après 1ʳᵉ frame** *(a38c53b P1-6)* | `video.js openCamera` — `estimateLightLevel` + `tuneExposure` | `video.js` | `video.play()` lancé d'abord (non bloquant), attente `readyState>=2` via `loadeddata`/`canplay`/`requestVideoFrameCallback` + timeout 1200 ms (libère même en headless), mesure sur `currentVisibleView()` (zone visible, pas frame entière), `tuneExposure` seulement si `mean<60` (`.catch` non bloquant), `stale()` re-vérifié après `tuneExposure` | ✓ |
| **Worker timeout débloquant** *(a38c53b P0-7)* | `PoseWorkerClient.request()` — `pending` + `setTimeout 250 ms` | `pose-worker-client.js` + `pose-scheduler.js` | `onTimeout(token)` libère `scheduler.endInference()` ; `timedOutTokens: Set` (borne 32→16) ignore résultat tardif (évite double `endInference` + pose périmée) ; `consecutiveTimeouts` incrémenté sur timeout, remis à 0 sur `onResult` | ✓ |
| **Circuit-breaker worker → main-thread effectif** *(a38c53b P0-8)* | `modes.js loadModel` — `workerClient` + `landmarker` | `modes.js` (`fallbackToMainThread()`) | `workerErrorsInSession>=2` ou `consecutiveTimeouts>=8` (~2 s) → `preferMainThread=true`, `backendState='loading-main'` (transition explicite, garde `mainFallbackTried`), `client.stop()` + `workerClient=null` + `loadPromise=null` → `await loadModel()` main-thread ; si échec → `backendState='failed'` + `ori-analysis-error` ; `stopDetection()` réarme `consecutiveTimeouts`/`preferMainThread`/`mainFallbackTried` | ✓ |
| **Thermal throttling log** *(a38c53b P2-9)* | `PoseScheduler` — `targetHz` | `pose-scheduler.js` | `prevHz` mémorisé **avant** `setTargetHz()` pour log `throttle`/`restore` (sinon `from==to`) | ✓ |
| **Purge stricte** *(a38c53b P1-7/P1-8)* | `storage.js purgeAllData` + `fun_total_points` | `storage.js` + `settings.js` | `KEYS.funTotal='fun_total_points'` centralisé (fun → `KEYS.funTotal`) ; `purgeAllData()` distingue `_mirrorHistoryToDB()` strict vs `BestEffort` ; retour `{ok, videosCleared, historyCleared}` (`ok = videosCleared && historyCleared`) ; `settings.js` toaste 4 cas (`ok` / `!videosCleared` / `!historyCleared` / `!ok`) | ✓ |
| **IDB retry + réhydratation + quota** *(a38c53b P1-9/P1-10)* | `storage.js openDB` / `_writeLSHistory` / `_rehydrateHistoryFromDB` | `storage.js` | `openDB().catch` remet `_dbPromise=null` (retry) ; `_writeLSHistory()` retourne `bool` + `warn` + `ori-storage-error:history-quota` ; `_rehydrateHistoryFromDB()` au boot (`void _rehydrateHistoryFromDB()` au chargement) + `ensureMigration()` si LS vide mais IDB peuplé ; `_mirrorHistoryToDB` strict / `BestEffort` séparés | ✓ |
| **Succès calendaires fuseau Tahiti** *(a38c53b P1-11)* | `stats.js` — `ACHIEVEMENTS` dimanche/matinal/noceur | `stats.js` | `tahitiWeekday()` / `tahitiHour()` via `Intl.DateTimeFormat({timeZone:'Pacific/Tahiti'})` + `formatToParts`, caches `_tahitiWeekdayFmt`/`_tahitiHourFmt`, repli `getDay/getHours` | ✓ |
| **Calibration homogène inter-modes** *(a38c53b P1-12)* | `calibration.js` — `CAL_MIN_BODY_PX` etc. | `calibration.js` + `challenge.js`/`fun.js`/`rythme.js` | Constantes `CAL_MIN_BODY_PX=260` / `CAL_LIGHT_MIN_MEAN=35` / `CAL_LIGHT_MAX_CLIPPED=0.35` / `CAL_POSE_MIN_VIS=0.5` / `CAL_ANGLE_MAX_DEG=35` + `baseCalibrationChecks(sig)` + `isLightOk(lightInfo)` ; 3 modes échantillonnent lumière `30` frames (~500 ms @60fps), `fullBodyOkStreak>=7`, `lowLightSince` en ms | ✓ |
| **Warning lumière en ms** *(a38c53b P2-8)* | `challenge.js` — `lowLightSince` | `challenge.js` | `lowLightSince` timestamp (ms) vs ancien `lightLowStreak` frames ; `lowFor2s = lowLightSince!==null && t-lowLightSince>2000` ; `lightSampleCounter=30` | ✓ |
| **CSS mort supprimé** *(a38c53b P2-10)* | `styles/*` — `.cam-bg-blur` / `.light-warning-icon` | `styles/app.css` (19 l.) + `components.css` (5) + `feature2.css` (14) | Classes supprimées (P2.1 jamais branché + icône dupliquée) | ✓ |
| **Guide caméra adaptatif** *(a38c53b P2-11)* | `index.template.html` / `camera-controller.js` | `index.html` + `camera-controller.js` | « Ajuste ta distance pour que tout ton corps remplisse le cadre, pieds et tête visibles. » (sans « 2–3 m ») | ✓ |

> **a38c53b (2026-08-29)** : toutes les ressources ci-dessus vérifiées en code (388 assertions). **e69b14e (2026-08-29)** : les 31 anomalies §8 sont FERMÉES. **`4fa838b` (2026-08-31)** : revue de logique appliquée (P1-1 fermé, P1-2 instrumenté, banc synthétique Counter, 415 assertions) — **plus aucune anomalie ouverte hors validation device** (`?debug=camera`).

## Fuites restantes (connues, documentées)
1. **masterGain** : créé une fois, jamais fermé (contexte réutilisable — pas
   une fuite : c'est le bus audio de l'app).

## Politique par écran au `visibilitychange`
Le module `visibility-pause.js` suspend le traitement, l'audio, l'enregistrement
et la piste caméra pendant un passage en arrière-plan. Au retour, l'utilisateur
choisit explicitement « Reprendre » ou « Abandonner » ; le temps de pause est
retiré du chronomètre et aucune reprise automatique de caméra n'est imposée.
Si la reprise vidéo échoue, la session est interrompue automatiquement. Dans les
deux cas d'abandon, caméra, audio et enregistreur sont fermés sans créer de
session historique ni de record.

Une piste caméra terminée ou une erreur de détection ouvre aussi un dialogue
explicite. La reprise est déclenchée uniquement par le bouton utilisateur ; une
reprise impossible abandonne proprement la session sans record.
