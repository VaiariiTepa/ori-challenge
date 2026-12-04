# FEUILLE DE ROUTE — Ori-Challenge

> Plan de développement complet backend + frontend.
> Ordre : features livrables de bout en bout, pas des couches séparées.

> **Dernière mise à jour 2026-08-31 — commit `4fa838b` — 31 anomalies fermées (e69b14e) + revue de logique appliquée (P1-1 fermé, P1-2 instrumenté, banc synthétique Counter — P1-3 non confirmé, P2-4 quantifié) — 415 assertions, build `v5c95bb66ea`. Voir `AUDIT-CAMERA-POSE.md` §8 (FERMÉ) et `REVUE-LOGIQUE-2026-08-31.md`.**
> **Phases réalisées** : PWA offline vendored 1.0.1 (precache ~29,3 Mo, fingerprint `v7f373bdd37`), Worker `PoseWorkerClient` timeout 250 ms + circuit breaker + fallback main-thread effectif, scheduler 24 Hz + throttle thermique, `cameraGeneration` annulable, `tuneExposure` après 1ʳᵉ frame (rVFC/`loadeddata`+1200 ms), purge stricte (`KEYS.funTotal`, `historyCleared`/`videosCleared`, réhydratation + quota signal), fuseau Tahiti (`Intl` `Pacific/Tahiti`), calibration homogène (`MIN_BODY_PX 260`, `baseCalibrationChecks`/`isLightOk`).
> **Phases ouvertes** : correction des **31 anomalies** du 2026-08-29 (9 P0, 16 P1, 6 P2) — voir AUDIT-CAMERA-POSE.md §8 (frame-error deadlock, rVFC leak, IDB atomique, AudioContext suspendu iOS, SW stale vendor, ghost collision, ObjectURL race, permission loop, PoseState stale, etc.).

---

## 🎯 STRATÉGIE

**Principe** : Développer feature par feature (backend + frontend ensemble), pour avoir quelque chose de testable à chaque étape.

**Pourquoi pas "tout le backend d'abord"** :
- Le frontend dépend du backend (API, structures de données)
- Impossible de tester l'un sans l'autre
- Risque de développer des APIs inutiles ou inadaptées
- Livraison tardive de valeur

**Pourquoi cet ordre** :
1. **Splash + Home** → Première impression, navigation de base
2. **Challenge complet** → Coeur du produit (comptage, calibration, run, résultat)
3. **Audio + Rythmé** → Ajoute la musique
4. **Fun + Magique** → Ajoute le fun et les effets
5. **Historique + Stats** → Rétention, progression
6. **Paramètres + PWA** → Finalisation, installation

---

## 📋 FEATURE 1 : SPLASHSCREEN + HOME

### Objectif
Première impression, navigation de base, fondations storage.

### Backend

| # | Module | Tâche | Description |
|---|--------|-------|-------------|
| 1.1 | `index.html` | Structure HTML | Fichier minimal, chargement modules ES, meta viewport |
| 1.2 | `router.js` | Router basique | Navigation entre écrans (forward/back), historique navigation |
| 1.3 | `state.js` | State Manager | État global (écran actuel, mode sélectionné, calibration) |
| 1.4 | `storage.js` | localStorage API | Sauvegarde/chargement records, calibration, paramètres |
| 1.5 | `storage.js` | Records CRUD | Créer, lire, supprimer records par mode |

### Frontend

| # | Écran | Tâches |
|---|-------|--------|
| 1.1 | **Splashscreen** | Logo animé (SVG onde), loader barre, version discrète, auto-transition 2-3s |
| 1.2 | **Home** | Header brand + bouton Réglages, cards 3 modes (swipeables), défi du jour, footer (Stats/Historique/Magique) |
| 1.3 | **Transitions** | Forward (slide left), Back (slide right), Fade (splash→home) |

### Critères de validation
- [ ] Splash s'affiche 2-3s puis transition vers Home
- [ ] Navigation entre écrans fluide
- [ ] Records sauvegardés en localStorage
- [x] Responsive 375px-414px

---

## 📋 FEATURE 2 : CHALLENGE COMPLET (Configuration → Résultat)

### Objectif
Le cœur du produit : comptage fa'arapu, calibration, run, résultat.

### Backend

| # | Module | Tâche | Description |
|---|--------|-------|-------------|
| 2.1 | `video.js` + `transform.js` | Camera Setup (a38c53b) | `buildCameraConstraintProfiles` portrait `720×1280` `resizeMode:'none'` (ideal), `resolveCameraFit` `CONTAIN` par défaut (jamais de rognage à l'aveugle), `recomputeFit` listeners `loadedmetadata`/`resize`/`orientationchange`+`screen.orientation`, `cameraGeneration` annulable (`stale()` après chaque `await`, `cancelledOpen` + `stopStream` orphelin, test `test-camera-cancel.js`), `tuneExposure` **après 1ʳᵉ frame** (`video.play()` → `loadeddata`/`canplay`/`requestVideoFrameCallback` +1200 ms, `estimateLightLevel(currentVisibleView())` si `mean<60`) |
| 2.2 | `video.js` / `transform.js` | Overlay Canvas + Géométrie | `computeVideoTransform`/`visibleSourceRect`/`mapLandmark` (FIT contain/cover), `currentVisibleView()` rectangle visible, `drawSkeleton`/`drawGhostSkeleton` même transform, `applyMirror` par classe |
| 2.3 | `video.js` | MediaRecorder | Enregistrement canvas 540×960 30 fps (VP9/H264, 3,5 Mbps) + audio mixé (`captureStream` + `audioStream` → `audioTrackCount`), `paintRec`/`stopRec` idempotent + `releaseRecordingBlob` |
| 2.4 | `video.js` | Error Handling | `cameraError()` — messages clairs (HTTPS, permissions, `MediaPipeError`), `NotAllowedError`/`OverconstrainedError` gérés |
| 2.5 | `modes.js` + `pose-worker.js`/`pose-worker-client.js`/`pose-scheduler.js`/`pose-state.js` | MediaPipe Setup (vendored 1.0.1) | `VENDOR_BASE=new URL('../vendor/mediapipe/1.0.1/',import.meta.url).href`, `MODELS{lite:5,8Mo précaché, full:9,4Mo à la demande}`, `PoseLandmarker` via `FilesetResolver`, **Worker** `PoseWorkerClient` timeout **250 ms** (`onTimeout`+`timedOutTokens` 32→16, `pending` unique) + **scheduler 24 Hz** (`DEFAULT_TARGET_HZ=24`, `inferenceInFlight`, throttle 15 Hz/recovery 24 Hz, `prevHz` log), **circuit breaker** `consecutiveTimeouts≥8` → `fallbackToMainThread` effectif (`loading-main`) |
| 2.6 | `modes.js` + `calibration.js` | Calibration homogène (P1-12) | 3–5 mouvements, `summarizeCalibrationCycles` médian/MAD, `baseCalibrationChecks` (`visMin>0.5` + `deg≤35` + `inFrame` + `bodyPx≥260 MIN_BODY_PX` + `fullBodyFramed`) + `isLightOk(mean≥35&&clipped<0.35)`, `buildSignal(lm,wlm,view)` sur **rectangle visible**, stockage `faarapu-calibration` `{schemaVersion:2, calAmp, quality, cameraKey, facingMode, deviceId, videoWidth/Height, modelVersion}` + `faarapu-calibrations` index |
| 2.7 | `modes.js` | Comptage | `OneEuro` (1,0.007) + moyenne 550 ms + détrend + passe-bande 2–12 Hz + hystérésis `adaptive = max(0.006, calAmp*thresholdFactor)`, `minAmp = calAmp*ampFactor`, angle `CAL_ANGLE_MAX_DEG 35°` (`atan2(\|Δz\|,\|Δx\|)` worldLandmarks), `PoseState` `maxAgeMs 400 ms` |
| 2.8 | `modes.js` | Challenge Mode | 3 types de tempo de roulement (Sprint / Endurance / Cadence max) × timing 15s/30s/60s, 3 profils vitesse (Standard/Rapide/Turbo) |
| 2.9 | `modes.js` | Scoring | Calcul score, régularité, cadence moyenne/max, `peak`, `conf` (vis+reg+p2p) |

### Frontend

| # | Écran | Tâches |
|---|-------|--------|
| 2.1 | **Configuration Challenge** | Sélection type de tempo (Sprint/Endurance/Cadence max), sélection durée (15s/30s/60s), sélection vitesse (Standard/Rapide/Turbo), toggle Magique (défaut OFF), affichage record, CTA Lancer |
| 2.2 | **Calibration** | Fullscreen caméra, overlay squelette, 6 checks (pose/angle/frame/lumière/taille/immobilité), progression 0/5 après stabilité initiale, filtre médian/MAD, retry auto, Départ direct si déjà calibré |
| 2.3 | **Countdown** | 3-2-1-GO!, animation scale, transition vers Run |
| 2.4 | **Run** | Fullscreen caméra, overlay score géant (glow), timer (JetBrains Mono), contrôles flottants (Stop, Flip, Magique), BPM visuel (Rythmé) |
| 2.5 | **Résultat** | Replay vidéo boucle, score animé (count up), badge record, stats (cadence, régularité), carte partage PNG, correction ± |

### Critères de validation
- [ ] Calibration fonctionne (3 mouvements détectés)
- [ ] Comptage précis (erreur < 5%)
- [ ] Timer précis (± 0.5s)
- [ ] Vidéo enregistrée et replay fonctionnel
- [ ] Score sauvegardé en localStorage

---

## 📋 FEATURE 3 : AUDIO + MODE RYTHMÉ

### Objectif
Ajouter la musique contrôlée par la cadence (le danseur devient DJ).

### Backend

| # | Module | Tâche | Description |
|---|--------|-------|-------------|
| 3.1 | `audio.js` | AudioContext Setup | Initialisation contexte audio, gestion suspend/resume |
| 3.2 | `audio.js` | Piste Manager | Chargement 3 pistes par défaut (Pahu 120 BPM, Ukulélé 100 BPM, Ambiance 80 BPM) |
| 3.3 | `audio.js` | Import Utilisateur | Chargement fichiers locaux (MP3, WAV, OGG), sélection passages (startTime/endTime) |
| 3.4 | `audio.js` | Playback Control | Play, pause, playbackRate (0.7×-1.5×), volume, fade out |
| 3.5 | `audio.js` | BPM Mapping | Mapping cadence → BPM (formule section 6.6 CDC), lissage |
| 3.6 | `audio.js` | Mixage | Mixage musique + earcons (sans conflit) |
| 3.7 | `modes.js` | Rythmé Mode | Comptage + mapping BPM live, musique contrôlée par cadence |

### Frontend

| # | Écran | Tâches |
|---|-------|--------|
| 3.1 | **Configuration Rythmé** | Sélection durée, sélection piste (3 défauts + import), sélection passages (timecode), toggle Magique (défaut ON) |
| 3.2 | **Run (Rythmé)** | Visualisation BPM en temps réel, waveform animée, indicateur playbackRate |

### Critères de validation
- [ ] Musique joue correctement
- [ ] BPM suit la cadence (latence < 200ms)
- [ ] Import utilisateur fonctionne
- [ ] Sélection passages précise
- [ ] Fade out à l'arrêt

---

## 📋 FEATURE 4 : MODE FUN + MODE MAGIQUE

### Objectif
Ajouter le fun (défis, points Fun) et les effets visuels (particules, emojis).

### Backend

| # | Module | Tâche | Description |
|---|--------|-------|-------------|
| 4.1 | `modes.js` | Fun Mode | Pas de comptage de fa'arapu, points Fun (complexité × vitesse × variété + bonus riff, voir CDC §6.10), défis surprises |
| 4.2 | `magic.js` | Particle System | Spawn, update, draw particules (max 200) |
| 4.3 | `magic.js` | Packs | 9 packs d'effets (Étoiles, Feu, Océan, Fleur, Arc-en-ciel, Fun, Halloween, Noël, Premium) |
| 4.4 | `magic.js` | Déclencheurs | Roulement (spawn), dizaine (explosion), record (explosion massive), accélération (trainée) |
| 4.5 | `magic.js` | Personnalisation | Sélection pack, activation/désactivation (selon mode) |
| 4.6 | `magic.js` | Callouts de gestes | Textes animés ancrés sur le squelette (« CLAQUEMENT ! », « TÊTE ! », « FA'ARAPU ! », « GENOUX ! », « JAMBES ! ») — import prototype AI Studio, debounce 1,2 s par geste, cap 6, voir EFFETS-VISUELS.md §1.3 |

### Frontend

| # | Écran | Tâches |
|---|-------|--------|
| 4.1 | **Configuration Fun** | Sélection durée, pas de toggle Magique (toujours actif), CTA Lancer |
| 4.2 | **Run (Fun)** | Compteur de points Fun overlay, défis surprises toast, effets exagérés (2x plus fréquents) |
| 4.3 | **Run (Magique)** | Bouton ON/OFF visible (Challenge/Rythmé), emojis flottants depuis points squelettiques, packs sélectionnables |
| 4.4 | **Sélection Pack** | Bottom Sheet avec 9 packs, preview, sélection |

### Critères de validation
- [ ] Fun : pas de comptage, effets visuels actifs
- [ ] Magique : emojis spawn depuis hanches/mains/tête
- [ ] Packs fonctionnels (9 packs)
- [ ] Performance : 60fps avec 200 particules max
- [ ] Non désactivable en Fun, activable en Challenge/Rythmé

---

## 📋 FEATURE 5 : HISTORIQUE + STATS

### Objectif
Rétention, progression, gamification.

### Backend

| # | Module | Tâche | Description |
|---|--------|-------|-------------|
| 5.1 | `storage.js` | IndexedDB API (a38c53b) | Stockage vidéos (5 dernières, `trimVideos`) + `history` ≤200 sessions, `openDB()` retry (`_dbPromise=null` sur échec), miroir strict `_mirrorHistoryToDB` vs `BestEffort`, réhydratation `_rehydrateHistoryFromDB()` + signal quota `ori-storage-error:history-quota` |
| 5.2 | `storage.js` | Session CRUD + Purge stricte | Créer/lire/supprimer session (vidéo+blob), `clearHistory()` best-effort vs `purgeAllData()` strict (`historyCleared`/`videosCleared`), `KEYS.funTotal` centralisé, `_writeLSHistory` bool + warn |
| 5.3 | `storage.js` | Migration | Migration `faarapu-history` LS → IDB (une fois), `faarapu-calibration` v1→v2 (`cameraKey` bucketisé), `ensureMigration()` |
| 5.4 | `stats.js` | Stats Calculator (Tahiti, a38c53b) | Records par `metricKey`, courbe 7j/30j/90j, streak `dayKeyTahiti` + succès calendaires `tahitiWeekday`/`tahitiHour` via `Intl.DateTimeFormat('Pacific/Tahiti')` (caches `_tahitiWeekdayFmt`/`_tahitiHourFmt`), régularité moyenne |

### Frontend

| # | Écran | Tâches |
|---|-------|--------|
| 5.1 | **Stats** | Records par mode, courbe progression (7j/30j/90j), streak jours, succès débloqués (16 = 15 déblocables + 1 spécial « pluie », réservé météo), export PDF/CSV |
| 5.2 | **Historique** | Liste chronologique, thumbnail vidéo, filtres par mode, swipe gauche supprimer, tap → détail + replay plein écran |
| 5.3 | **Succès** | 16 succès originaux (15 déblocables + 1 spécial « pluie »), animation déblocage, % progression |

### Critères de validation
- [ ] Historique affiche toutes les sessions
- [ ] Vidéos stockées en IndexedDB (5 max)
- [ ] Stats correctes (records, streak, progression)
- [ ] Succès se débloquent correctement
- [ ] Export PDF/CSV fonctionnel

---

## 📋 FEATURE 6 : PARAMÈTRES + PWA

### Objectif
Finalisation, installation, robustesse.

### Backend

| # | Module | Tâche | Description |
|---|--------|-------|-------------|
| 6.1 | `settings.js` + `storage.js` | Settings Manager + Purge stricte (a38c53b) | Sauvegarde/chargement paramètres (son/vidéo/accessibilité/`poseModel` lite/full) + `purgeAllData() → {ok,videosCleared,historyCleared}` (supprime `faarapu-history`/`videos` IDB + `KEYS.funTotal` + `faarapu-calibrations`), toasts différenciés `settings.js` |
| 6.2 | `index.html` + `pwa.js` + `build.js` | Manifest + Build | source unique `manifest.json` (`orientation: portrait`) lié statiquement, `build.js` auto-découvre shell (`modules/*.js`, `vendor/mediapipe/1.0.1/`, `assets/`) + fingerprint `v7f373bdd37` (hash contenu), `SHELL_EXCLUDE` full 9,4 Mo |
| 6.3 | `pwa.js` + `sw.template.js`/`sw.js` | Service Worker vendored (a38c53b) | Cache offline **vendored 1.0.1** (`vision_bundle.mjs` + `wasm/*` + `lite.task` précaché ~29,3 Mo, full à la demande, zéro CDN), stratégie cache-first, mise à jour + `CACHE` auto via `build.js` (plus de bump manuel) |
| 6.4 | `pwa.js` | Installation | Prompt installation écran accueil, détection standalone, `requestPersistentStorage` |

### Frontend

| # | Écran | Tâches |
|---|-------|--------|
| 6.1 | **Paramètres** | Sections (Calibration, Audio, Vidéo, Accessibilité, Données), toggles, sliders, actions destructives avec confirm |
| 6.2 | **Onboarding** | 3 écrans tutoriel (détection, calibration, résultat), skip, affiché uniquement premier lancement |
| 6.3 | **HTTPS Guide** | Message clair si HTTP/file://, bouton copier lien localhost |

### Critères de validation
- [ ] Paramètres sauvegardés et persistants
- [x] PWA installable sur mobile
- [x] Offline mode fonctionnel (cache)
- [x] Onboarding affiché premier lancement uniquement — preuve : `test-back-full.py` §J + progress.md
- [x] Orientation portrait uniquement — jamais en paysage : manifest `orientation: portrait` + écran « Tourne ton téléphone » en paysage sur appareils tactiles (`pointer: coarse`) + `screen.orientation.lock('portrait')` pendant la fenêtre caméra

---

## 🎮 FEATURE 7 : GAMIFICATION, RÉTENTION, STORY CARD & GHOST MODE (v0.3.0)

| # | Module | Fonctionnalité | Description |
|---|--------|----------------|-------------|
| 7.1 | `result-effects.js` | Compteur Odomètre | Défilement `easeOutCubic` en 800ms sur l'écran Résultat |
| 7.2 | `stats.js` + `result-effects.js` | Grades Arcade | Tampon visuel `S+`, `S`, `A`, `B`, `C` avec titres honorifiques |
| 7.3 | `result-effects.js` | Combo Live & Auras | Bannières in-run `✨ BON TEMPO`, `🔥 EN FEU`, `⚡ TAMURE LEGEND` et auras |
| 7.4 | `stats.js` + `main.js` | Streak & Défi Quotidien | Calcul timezone `Pacific/Tahiti` + validation en direct |
| 7.5 | `router.js` + `animations.css` | Shape Morphing Plein Écran | Expansion/rétraction fluide depuis les boutons Réglages, Stats et Historique |
| 7.6 | `share.js` | Story Card 9:16 (Instant Flex) | Carte verticale 1080×1920 HD avec Grade Arcade, motifs néon et partage 1-clic |
| 7.7 | `ghost.js` + `video.js` | Mode Ghost (Fantôme de Record) | Double néon holographique en direct calé sur la cadence du record personnel |

---

## 📅 PLANNING RÉVISÉ

```
Semaine 1 : Feature 1 (Splash + Home) + Feature 2 (Challenge partiel) — RÉALISÉ
  → Storage (KEYS, LS+IDB miroir), Router, State, Splash, Home, Camera (portrait 720×1280 resizeMode:none, cameraGeneration), MediaPipe vendored 1.0.1 via import.meta.url, Calibration (MIN_BODY_PX 260)

Semaine 2 : Feature 2 (Challenge complet) — RÉALISÉ (a38c53b : 14 défauts corrigés, 388 assertions)
  → Comptage (OneEuro, scheduler 24Hz, PoseState 400ms, worker timeout 250ms + circuit breaker), Run, Résultat, Vidéo overlay (transform visibleSourceRect), Export

Semaine 3 : Feature 3 (Audio + Rythmé) — RÉALISÉ
  → AudioContext, pistes, import, BPM mapping (0.7×–1.5×), Configuration Rythmé + préconditions homogènes

Semaine 4 : Feature 4 (Fun + Magique) — RÉALISÉ
  → Fun Mode (points Fun + KEYS.funTotal, bonus riff), particules, packs, déclencheurs, callouts

Semaine 5 : Feature 5 (Historique + Stats) — RÉALISÉ
  → IndexedDB (videos 5 + history 200, auto-suppression), Session CRUD + purge stricte (historyCleared/videosCleared) + réhydratation + quota signal, Stats (streak Tahiti, dayKeyTahiti, succès calendaires Intl)

Semaine 6 : Feature 6 (Paramètres + PWA) — RÉALISÉ (a38c53b)
  → Settings (purge stricte, toasts différenciés), Manifest portrait, Service Worker vendored offline ~29,3 Mo fingerprint v7f373bdd37, Onboarding, HTTPS guide + guide adaptatif sans 2–3 m

Semaine 7 : Polish + Tests — PARTIEL (14 défauts P0–P2 corrigés, 388 assertions vertes, validation device restante ?debug=camera)
  → Animations, transitions, performance, accessibilité, tests device (iOS Safari + Android Chrome à valider)

À FAIRE (ouvert au 2026-08-29) : 31 anomalies résiduelles (9 P0, 16 P1, 6 P2) — voir AUDIT-CAMERA-POSE.md §8
  → P0 : frame-error deadlock (pose-worker.js:51), rVFC leak on hidden, IDB transaction abort non atomique, AudioContext suspendu non repris iOS, SW stale vendor (fingerprint), ghost metric collision, ObjectURL revoke race, permission denied loop, PoseState stale après throttle
  → P1 : calibration & lumière (seuils non adaptatifs, MIN_BODY_PX non pondéré DPR, still 15 frames, fullBody tolérance), storage & quotas (quota signal non écouté, race 2 onglets, trimHistory sans index, purge ne révoque pas blob), stats & fuseau (coût Intl, DST, streak minuit), worker & perf (consecutiveTimeouts, thermal hysteresis, droppedFrames non exposé)
  → P2 : modèle lite par défaut, vendor 0.10.14 24,8 Mo à purger, vision_wasm_module 11,8 Mo inutiles, light-warning contraste, onboarding hanches non illustré, AUDIT-CLOSURE.md à réconcilier
```

---

## 📁 STRUCTURE FICHIERS FINALE

```
ori-challenge/
├── index.html              # HTML généré depuis index.template.html (build.js)
├── index.template.html     # Source HTML (badge 📏, guide adaptatif)
├── manifest.json           # PWA manifest (orientation: portrait)
├── sw.js                   # Service Worker généré (fingerprint v7f373bdd37, cache-first, ~29,3 Mo)
├── sw.template.js          # Template SW
├── build.js                # Build minimal (MP_VERSION 1.0.1, SHELL auto-découverte, hash contenu)
├── vendor/mediapipe/1.0.1/ # MediaPipe vendored (vision_bundle.mjs + wasm SIMD/nosimd + lite 5,8Mo précaché + full 9,4Mo à la demande, zéro CDN)
├── vendor/mediapipe/0.10.14/ # Legacy 24,8 Mo conservé pour rollback (à purger après validation)
├── styles/
│   ├── design-system.css   # Tokens CSS
│   ├── components.css      # Composants UI
│   ├── animations.css      # Animations
│   ├── screens.css         # Styles par écran
│   ├── feature2.css        # Overlay caméra/debug (source, non généré)
│   ├── feature5.css / feature6.css
│   └── app.css             # Bundle généré (1 requête)
├── modules/
│   ├── router.js / state.js / views.js / main.js
│   ├── storage.js          # LS (KEYS.funTotal) + IDB (history/videos) + purge stricte + réhydratation + quota
│   ├── video.js            # Camera (portrait 720×1280 resizeMode:none, cameraGeneration, tuneExposure après 1ʳᵉ frame) + MediaRecorder 540×960
│   ├── transform.js        # computeVideoTransform / visibleSourceRect / mapLandmark (source vérité)
│   ├── calibration.js      # CAL_MIN_BODY_PX 260 + baseCalibrationChecks / isLightOk / cameraKey / schemaVersion 2 + quality
│   ├── pose-worker.js / pose-worker-client.js # Worker MediaPipe (timeout 250ms, timedOutTokens, circuit breaker)
│   ├── pose-scheduler.js   # Scheduler 24Hz + throttle thermique (prevHz)
│   ├── pose-state.js       # PoseState 400ms + versionning
│   ├── modes.js            # MediaPipe orchestration (VENDOR_BASE import.meta.url, fallback main-thread loading-main)
│   ├── challenge.js / fun.js / rythme.js / session-core.js
│   ├── audio.js            # AudioContext + BPM 0.7×–1.5×
│   ├── magic.js / packs.js / move-types.js # Effets
│   ├── stats.js            # Records + streak Tahiti (Intl Pacific/Tahiti)
│   ├── settings.js / camera-controller.js / camera-debug.js
│   ├── ghost.js / share.js / result-effects.js
│   └── pwa.js / visibility-pause.js
├── assets/
│   ├── logo.svg / icons/ / audio/ / fonts/
└── docs/
    ├── PLAN-REFONTE.md     # CDC global (MAJ 2026-08-29 a38c53b)
    ├── AUDIT-CAMERA-POSE.md # Audit pipeline + 31 anomalies §8
    ├── DESIGN-SYSTEM.md / TRANSITIONS.md / MOTION-DESIGN.md / EFFETS-VISUELS.md
    └── ROADMAP.md          # Ce document (MAJ 2026-08-29 a38c53b)
```

---

## 📋 FEATURE 7 : GAMIFICATION & RÉTENTION ARCADE (v0.3.0)

### Objectif
Maximiser l'engagement, la sensation de jeu (*game-feel*) et la rétention quotidienne 100% on-device.

### Modules & Implémentation
- [x] **`result-effects.js`** : Moteur centralisé de game-feel (odomètre, grades, combo live, haptique).
- [x] **Streak Quotidien** : Calculé en fuseau Tahiti (`Pacific/Tahiti`) avec badge dynamique dans le header Home.
- [x] **Validation Défi du Jour** : Détection automatique des objectifs atteints avec badge `✓ Réussi !`.
- [x] **Combo Live In-Run** : Paliers `✨ Bon tempo !`, `🔥 En feu !`, `⚡ TAMURE LEGEND !` avec auras de scène.
- [x] **Compteur Odomètre Animé** : Roll-up de score en 800ms (`easeOutCubic`) sur l'écran Résultat.
- [x] **Grades Arcade** : Tampon animé S+ (*Taote Fa'arapu*), S, A, B, C avec titres et styles thématiques.
- [x] **Bouton Rejouer Héroïque** : Effet de pulsation lumineuse (*breathing effect*).

---

## ✅ CHECKLIST GLOBALE


### Backend
- [x] Router fonctionnel (forward/back)
- [x] State Manager opérationnel
- [x] localStorage (records, calibration, paramètres)
- [x] IndexedDB (vidéos, sessions)
- [x] Camera + MediaRecorder
- [x] MediaPipe (détection, calibration, comptage)
- [x] Audio (pistes, import, BPM mapping)
- [x] Mode Magique (particules, packs)
- [x] Stats (records, progression, streak)
- [x] PWA (manifest, service worker)

### Frontend
- [x] Splashscreen animé
- [x] Home (cards modes, défi du jour)
- [x] Configuration (Challenge, Fun, Rythmé)
- [x] Calibration (6 checks, progression)
- [x] Countdown (3-2-1-GO!)
- [x] Run (score, timer, contrôles, Magique)
- [x] Résultat (replay, stats, partage)
- [x] Stats (records, courbe, succès)
- [x] Historique (liste, filtres, swipe)
- [x] Paramètres (audio, vidéo, accessibilité)
- [x] Onboarding (3 écrans, skip)

### Qualité
- [x] 60fps sur animations — preuve : `test-perf-render.py` + `test-fun-fps-e2e.py` 4/4 (écart 0,00 %)
- [x] Contraste ≥ 4.5:1 (texte), ≥ 3:1 (large)
- [x] Touch targets ≥ 44×44px
- [x] prefers-reduced-motion respecté
- [x] PWA installable — preuve : `test-pwa-install.py` + `manifest.json` lié statiquement
- [x] Offline mode fonctionnel — preuve : `test-offline-first-launch.py` + OFFLINE-STATUS.md
- [x] Responsive 375px-414px

---

*Mis à jour le 2026-08-31 — commit `4fa838b` — 31 anomalies fermées (e69b14e), revue de logique appliquée (`REVUE-LOGIQUE-2026-08-31.md`) — Ori-Challenge • Paea, Tahiti*
