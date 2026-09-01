# PLAN DE REFONTE — Ori-Challenge

> **Dernière mise à jour 2026-08-31 — commit `4fa838b` — 31 anomalies fermées (e69b14e) + revue de logique appliquée (P1-1 fermé, P1-2 instrumenté, banc synthétique Counter — P1-3 non confirmé, P2-4 quantifié). Voir AUDIT-CAMERA-POSE.md §8 (FERMÉ), REVUE-LOGIQUE-2026-08-31.md et ROADMAP.md.**
> Document de cadrage créé le 2026-08-05, réécrit le 2026-08-05 avec corrections et précisions intégrées.
> Objectif : lister l'existant, structurer les idées, définir le parcours et les fonctionnalités AVANT tout développement.

**Statut** : Phase de cadrage — en développement (PWA/worker/purge réalisés ; 31 anomalies fermées, revue de logique appliquée — voir AUDIT-CAMERA-POSE.md §8, REVUE-LOGIQUE-2026-08-31.md et ROADMAP)

**Dernière mise à jour** : 2026-08-31 (commit `4fa838b` — 415 assertions, build `v5c95bb66ea`)

---

## 1. AUDIT DE L'EXISTANT

**Fichier unique historique** : `index.html` (46 Ko, 467 lignes — état audit 2026-08-05) — codebase actuelle modularisée `modules/*.js` (~34 modules)  
**Stack (au 2026-08-29, commit a38c53b)** : Vanilla JS (ES modules, zéro framework), MediaPipe PoseLandmarker **vendored 1.0.1** via `import.meta.url` (`vendor/mediapipe/1.0.1/vision_bundle.mjs` + `wasm/` SIMD/nosimd, modèle `pose_landmarker_lite.task` 5,8 Mo précaché, `full` 9,4 Mo à la demande), **Worker** `pose-worker.js` + `PoseWorkerClient` (timeout **250 ms**, `onTimeout`, `timedOutTokens` borné 32→16, circuit breaker `consecutiveTimeouts≥8` ≈2 s → fallback main-thread effectif `loading-main`), **scheduler 24 Hz** (`pose-scheduler.js`, `DEFAULT_TARGET_HZ=24`, throttle thermique 15 Hz / recovery 24 Hz, log `prevHz`), `PoseState` (`maxAgeMs 400 ms`), Canvas 2D (overlay + enregistrement 540×960 30 fps), Web Audio API, IndexedDB + localStorage miroir, PWA offline (precache shell fingerprinté `v7f373bdd37`, ~29,3 Mo)

### 1.1 Fonctionnalités actives

| Fonctionnalité | Détail | Statut |
|---|---|---|
| **Comptage fa'arapu** | MediaPipe PoseLandmarker, squelette 33 points, filtre OneEuro, calibration adaptative (3 mouvements naturels), détection épaules/hanches | ✅ Stable |
| **3 types de tempo de roulement** (Ori Challenge) | Sprint, Endurance, Cadence max — définissent le tempo visé ; le timing reste 15s/30s/60s au choix | ✅ |
| **3 profils de vitesse** | Standard (110ms/.52), Rapide (90ms/.38), Turbo (80ms/.28) | ✅ |
| **Calibration adaptative** | Analyse 3 mouvements → amplitude médiane → seuils personnalisés | ✅ |
| **Détection angle** | worldLandmarks hanches 23/24, atan2(Z,X), accepté si ≤ 35° (face/dos/danse libre) | ✅ |
| **Vues** | Boot → Setup → Learn → Countdown → Run → Result (système `data-when`/`data-pane`/`data-dock`) | ✅ |
| **Replay vidéo** | MediaRecorder canvas 540×960 (9:16), overlay compteur+timer+squelettes | ✅ |
| **Partage** | Web Share API, fichier .webm, fallback download | ✅ |
| **Historique** | localStorage `faarapu-history`, records par mode | ✅ |
| **Guidage sonore** | Synthèse vocale, AudioContext oscillator, retour haptique | ✅ |
| **Détection problèmes** | cameraError() — messages clairs (HTTPS, permissions, etc.) | ✅ |
| **Performance** | FPS réel affiché, seuils qualité (≥60 vert, ≥30 warn, <30 bad) | ✅ |

### 1.2 Points d'amélioration identifiés

| Point | Détail | Priorité |
|---|---|---|
| Pas de page d'accueil | Démarrage direct sur boot, pas de choix de mode visuel | P0 |
| Pas de progression | Records affichés mais pas de courbe/historique visuel | P0 |
| Replay ne s'enregistre pas *(avant refonte — voir section 3.1 pour la solution)* | Partageable mais pas importé en galerie | P0 |
| Pas de social | Pas de partage de score stylisé (carte image) | P0 |
| Pas de gamification | Pas de succès, niveaux, défis | P0 |
| Calibration à chaque session | Re-calibrer pour un utilisateur régulier | P0 |
| Pas de bouton retour | Impossible de revenir en arrière | P0 |
| Pas d'onboarding | L'utilisateur ne sait pas comment ça marche | P0 |
| FPS toujours visible | Indicateur permanent | P0 |
| Deux boutons Stop redondants | Flottant + dock | P0 |
| Replay volatile | Vidéos disparaissent quand on ferme l'app | P0 |
| Pas de mode "libre" | Toujours une durée fixe | P0 |

---

## 2. BRAINSTORM — 3 PISTES CRÉATIVES

### Piste 1 : "Take Two" — Expérience Immersive
- Mode "Défi unique" qui adapte l'effort au profil
- Flux 10s : détection immédiate, pas de calibration visible
- Replay "coach" : superposition silhouette de référence
- Progression visuelle sur 30 jours
- Mode "Maître" avec niveaux débloquables

### Piste 2 : "Subtract" — Pureté
- 2 écrans (accueil → résultat) au lieu de 5
- 1 mode : "Danse aussi vite que tu peux", c'est toi qui arrêtes
- Jauge de rythme verticale
- Cercles de progression style Apple Watch

### Piste 3 : "Start at the Punchline" — Expérience Fun
- Défis surprises ("Double ta cadence !", "Fais-en 5 de plus !")
- Succès originaux ("Le robot" si régularité > 95%, "J'ai dansé sous la pluie" si météo pluvieuse)
- Carte de partage stylisée (PNG)
- Points Fun : chaque mouvement déclenche des effets et des points

---

## 3. AJOUTS UTILISATEUR (révisé)

### 3.1 Résumé vidéo — Import galerie

- Web Share API avec `files:` pour export natif vers la galerie
- iOS : "Enregistrer dans Photos" via share sheet
- Android : "Enregistrer la vidéo" ou téléchargement
- Fallback : bouton "Téléchargement" + nouvel onglet
- **Persistance** : stockage des 5 dernières vidéos en IndexedDB pour replay historique
- **Suppression** : vidéos supprimées automatiquement au-delà des 5 (l'utilisateur exporte s'il veut garder)

### 3.2 Page d'accueil — 3 modes + recommandation

| Mode | Concept | Durée | Particularité |
|---|---|---|---|
| **Ori Challenge** | Défie-toi, bats tes records | 15s/30s/60s | Compte uniquement le nombre de fa'arapu (roulement du bassin), comptage précis, records, progression |
| **Fun** | Mouvement libre, pas de comptage de fa'arapu | 15s/30s/60s | Mode Magique toujours actif, **points Fun** (effets, défis), carte de partage stylisée |
| **Rythmé** | Compte le nombre de fa'arapu | 15s/30s/60s | Musique contrôlée par la cadence |

**Mode "Pour toi"** : recommandation basée sur score le plus bas + mode le plus utilisé.

### 3.3 Mode "Rythmé" — Synchronisation musique ↔ danseur

```
cadence mesurée (cycles/s) → mappée en BPM → ajustement playbackRate
```

**Comportement :**
- **Le timing est fixe** : 15s/30s/60s, comme tous les modes — le "rythme" concerne uniquement la vitesse de lecture du son
- Tu danses vite (3+ tours/s) → musique accélère (jusqu'à 1.5×)
- Tu ralentis → musique ralentit (jusqu'à 0.7×)
- Tu t'arrêtes → musique s'estompe en 2s (fade out)
- À l'écoulement du temps choisi, la session se termine automatiquement (résultat affiché) — le bouton Arrêter permet d'écourter avant la fin

**3 pistes musicales intégrées** (libres de droits) :
- Pahu — tambour traditionnel 'Ori Tahiti (120 BPM)
- Ukulélé — ambiance polynésienne moderne (100 BPM)
- Ambiance — vagues + percussions douces (80 BPM)

**Import musique utilisateur** :
- L'utilisateur peut importer sa propre musique (fichiers locaux) pour n'importe quel mode
- Sélection des passages souhaités (lecture à partir d'un timecode, boucle sur un segment)
- Fonctionnalité full ergonomique et fun

**Killer feature** : le danseur devient DJ de sa propre session.

### 3.4 Personnalisation (ajout)

- Premier lancement : "Comment t'appelles-tu ?" (optionnel, par défaut "Danseur")
- L'utilisateur est appelé par son nom dans les résultats
- "Bravo Vaiarii ! Nouveau record !"

---

## 4. PARCOURS UTILISATEUR COMPLET (révisé)

### 4.1 Page d'accueil

```
┌─────────────────────────────────────┐
│  FA'ARAPU              [Réglages]  │
│  Compte ton fa'arapu.               │
│                                     │
│  ┌─────────────────────────────┐    │
│  │ 🏆  ORI CHALLENGE           │    │
│  │  Défie-toi, bats tes records│    │
│  │  Record : 42                │    │
│  └─────────────────────────────┘    │
│  ┌─────────────────────────────┐    │
│  │ 😂  FUN                     │    │
│  │  Défis, effets, points Fun  │    │
│  └─────────────────────────────┘    │
│  ┌─────────────────────────────┐    │
│  │ 🎵  RYTHMÉ                  │    │
│  │  La musique suit ton rythme │    │
│  └─────────────────────────────┘    │
│                                     │
│  [ Défi du jour : 30 en 15s ]       │
│  [ Historique ]                     │
│  [ Stats ]                          │
└─────────────────────────────────────┘
```

**Navigation :**
- Tap sur une carte → écran de configuration spécifique
- Bouton retour (flèche gauche) dans header pour revenir en arrière
- Mode "Pour toi" recommandé en fonction de l'historique

**Mode "Ori Challenge"** :

```
Accueil → [Défi du jour ?] → Type de tempo (Sprint/Endurance/Cadence) → Durée → Vitesse → [Calibration?] → Caméra → Setup → Countdown → Run → Résultat
```

- **Défi du jour** : proposition d'objectif aléatoire affichée sur l'accueil (ex: "30 en 15s") — **pure suggestion, non contraignante** : le joueur peut l'ignorer librement, elle ne pré-sélectionne ni verrouille aucune session
- **Calibration** : 
  - Premier lancement → calibration obligatoire (3 mouvements naturels, pas de timing prédéfini)
  - Si aucun mouvement détecté → instruction vocale répétée
  - Si échec calibration → retry automatique avec message clair
  - Lancements suivants → calibration stockée, option "Re-calibrer" disponible
  - L'utilisateur peut choisir "Départ direct" (sans recalibrer)

**Mode "Fun"** :

```
Accueil → FUN → Durée → Caméra → Setup → Danse libre → Défis + points Fun → Fin auto (15s/30s/60s) → Résultat
```

**Mode "Rythmé"** :

```
Accueil → RYTHMÉ → [Importer musique ?] → Choisir piste → [Sélectionner passages] → Durée → Caméra → Setup → Danse libre → Musique adaptative → Fin auto (15s/30s/60s) → Résultat
```

**Page "Historique"** :

```
Accueil → [Historique] → Liste sessions (date, mode, score, record, miniature)
→ Tap session → Détail complet (stats + replay vidéo en plein écran)
→ Swipe gauche → Supprimer
→ [Vider l'historique] (dans réglages)
```

**Page "Stats"** :

```
Accueil → [Stats] → Tableau de bord complet
→ Vue d'ensemble (records, streaks, temps total)
→ Courbe de progression (7j / 30j / 90j)
→ Records par mode / par jour / par semaine
→ Succès débloqués (avec %)
→ Export PDF/CSV
```

### 4.2 Flux post-session (tous modes)

```
Résultat
   → [Replay vidéo] → Lecture dans panneau → [Plein écran] → Retour
   → [Partager vidéo] → Web Share API → Réseaux sociaux / Galerie
   → [Partager PNG] → (clic manuel) → Carte stylisée → Partager
   → [Déblocage succès] → Animation + confettis
   → [Enregistrement auto historique] → silencieux
   → [Rejouer] ou [Accueil]
```

### 4.3 Bouton retour universel

- Présent dans tous les écrans de configuration
- Flèche gauche en haut à gauche
- Permet de revenir à l'écran précédent sans perdre la configuration
- Animation : slide left + fade

### 4.4 Onboarding (premier lancement)

```
Écran 1 : "Bienvenue ! Place-toi dans le cadre."
   → Démonstration de la détection
Écran 2 : "Danse naturellement, on s'occupe du reste."
   → Démonstration de la calibration (3 mouvements)
Écran 3 : "Regarde ton résultat et partage-le !"
   → Démonstration du résultat
   → [Passer] à tout moment
```

---

## 5. FONCTIONNALITÉS À METTRE EN PLACE (révisé)

### 5.1 Priorité 1 — Navigation & Accueil

| # | Fonctionnalité | Description |
|---|---|---|
| 1.1 | Page d'accueil redesign | 3 cartes mode + défi du jour + accès historique + accès stats |
| 1.2 | Router par mode | Système de vue simple avec bouton retour universel |
| 1.3 | Historique visuel | Liste sessions, filtres, replay vidéo plein écran |
| 1.4 | Records persistants | Amélioration existant (par mode + par vitesse) |
| 1.5 | Onboarding premier lancement | 3 écrans tutoriel avec possibilité de passer |
| 1.6 | Mode "Pour toi" | Score le plus bas + mode le plus utilisé |
| 1.7 | Tableau de bord stats | Vue d'ensemble, courbe, records, succès, export |

### 5.2 Priorité 2 — Mode "Rythmé"

| # | Fonctionnalité | Description |
|---|---|---|
| 2.1 | Intégration Web Audio API | Lecture de 3 pistes, gestion buffer |
| 2.2 | Mapping cadence → BPM | Formule par paliers — voir section 6.6 (plafonné 0.7× à 1.5×) |
| 2.3 | Ajustement playbackRate | Lissage (pas de changements brusques), plage 0.7× à 1.5× |
| 2.4 | Fade out arrêt | Si aucun mouvement pendant 2s → volume → 0 en 1.5s |
| 2.5 | Sélection piste | Interface avant le départ |
| 2.6 | Import musique | Fichiers locaux, sélection de passages |
| 2.7 | Sync visuel | La jauge de rythme pulse au beat |

### 5.3 Priorité 3 — Mode "Fun"

| # | Fonctionnalité | Description |
|---|---|---|
| 3.1 | **Points Fun** | Système de points récompensant complexité × vitesse × variété (pas de comptage) — voir section 6.10 |
| 3.2 | Défis surprises | Apparition aléatoire : "Fais 5 de plus !", "Double la cadence !" |
| 3.3 | Carte de partage PNG | Générée au clic → Canvas → image stylisée |
| 3.4 | Succès originaux | "Le robot", "J'ai dansé sous la pluie", "Rythme de machine à laver" |
| 3.5 | Animation confettis | Cercles colorés qui tombent lors d'un record |

### 5.4 Priorité 4 — Replay & Galerie

| # | Fonctionnalité | Description |
|---|---|---|
| 4.1 | Enregistrement vidéo continu | Tout le run est enregistré |
| 4.2 | Overlay enrichi | Squelettes + compteur + timer + rythme visuel |
| 4.3 | Partage vidéo | Web Share API avec `files:`, export pour réseaux sociaux |
| 4.4 | Stockage IndexedDB | 5 dernières vidéos (quelque soit le mode), auto-suppression au-delà |
| 4.5 | Page replay dédiée | Accès aux 5 dernières vidéos depuis l'historique |

### 5.5 Priorité 5 — Gamification & Rétention

| # | Fonctionnalité | Description |
|---|---|---|
| 5.1 | Streaks | Série de jours consécutifs |
| 5.2 | Succès débloqués | 16 succès originaux visibles dans historique et résultats |
| 5.3 | Défis du jour | Objectif aléatoire pertinent et fun |
| 5.4 | Niveaux de maîtrise | Débutant → Confirmé → Expert |
| 5.5 | Goals proposés | L'application suggère des objectifs (pas de personnalisation par l'utilisateur) |

### 5.6 Priorité 6 — Ergonomie & Friction

| # | Fonctionnalité | Description |
|---|---|---|
| 6.1 | Calibration persistée | Stockage fixe (pas de temps limite), recalibre possible à tout moment |
| 6.2 | FPS conditionnel | Affiché uniquement si < 60 fps, réapparaît si remonte après être descendu |
| 6.3 | Suppression Stop dock | Garder uniquement le bouton flottant (■) |
| 6.4 | HTTPS guide | Message clair si HTTP/file://, bouton copier lien HTTPS |
| 6.5 | Modèle local | Télécharger le modèle MediaPipe pour usage hors-ligne |
| 6.6 | Sauvegarde session | État sauvegardé toutes les 5s pour reprise |
| 6.7 | Sélection caméra | Choix front/back sur l'accueil ou dans réglages |
| 6.8 | Réglages enrichis | Reset historique, re-calibrer, durée enregistrement |

---

## 6. SPÉCIFICATIONS TECHNIQUES

### 6.1 Architecture (réelle au 2026-08-29 — commit a38c53b)

- **HTML minimal** (`index.html` généré depuis `index.template.html` via `build.js`) — zéro framework, ES modules natifs
- **Modules JS réels** (`modules/`) :
  - `router.js` / `state.js` / `views.js` : Navigation entre écrans (forward/back, `data-when`/`data-pane`/`data-dock`, header/footer fixes)
  - `storage.js` : localStorage (records, calibration, paramètres, `KEYS.funTotal='fun_total_points'`) + IndexedDB (`ori-challenge-db`, stores `history` + `videos`) — purge stricte `purgeAllData() → {ok, videosCleared, historyCleared}`, retry `openDB()` (`_dbPromise=null` sur échec), miroir `_mirrorHistoryToDB` strict vs `BestEffort`, réhydratation `_rehydrateHistoryFromDB()` + signal quota `ori-storage-error:history-quota`
  - `video.js` : Camera (`buildCameraConstraintProfiles` portrait `720×1280` `resizeMode:'none'`, `resolveCameraFit` `CONTAIN` par défaut, `recomputeFit` listeners `loadedmetadata`/`resize`/`orientationchange`, `cameraGeneration` annulable avec `stale()` après chaque `await`, `tuneExposure` **après 1ʳᵉ frame décodée** (`video.play()` → `loadeddata`/`canplay`/`requestVideoFrameCallback` + timeout **1200 ms**, + garde `stale()`) + `currentVisibleView()` / `estimateLightLevel(view)` restreint au rectangle visible, `applyMirror`, `MediaRecorder` 540×960 30 fps 3,5 Mbps + `paintRec`/`drawSkeleton`/`drawGhostSkeleton`)
  - `transform.js` : Source unique de vérité géométrique — `computeVideoTransform({sourceWidth, sourceHeight, boxWidth, boxHeight, fit, mirrored})`, `visibleSourceRect({...}) → {x0,y0,x1,y1,croppedX,croppedY,transform}` (ou `null`), `mapLandmark`, `FIT={CONTAIN,COVER}`
  - `calibration.js` : Calibration versionnée `schemaVersion:2` — `CAL_MIN_BODY_PX=260`, `CAL_LIGHT_MIN_MEAN=35`, `CAL_LIGHT_MAX_CLIPPED=0.35`, `CAL_POSE_MIN_VIS=0.5`, `CAL_ANGLE_MAX_DEG=35`, `baseCalibrationChecks(sig)`, `isLightOk(lightInfo)`, `cameraKey({facingMode,videoWidth,videoHeight,deviceId})` bucketisé, `normalizeCalibration`, `isCalibrationValidForCamera`, `needsRecalibration`, `calibrationFromCounter` (`quality`, `cameraKey`, `facingMode`, `deviceId`, `videoWidth/Height`, `modelVersion`), `summarizeCalibrationCycles` (médian/MAD)
  - `pose-worker.js` / `pose-worker-client.js` : Worker MediaPipe — `new Worker(new URL('./pose-worker.js', import.meta.url), {type:'module'})`, `createImageBitmap(video)` transféré, timeout **250 ms** (`_timeoutId`, `onTimeout`, `_timedOutTokens: Set` borné 32→16, résultat tardif ignoré), `pending` unique, `droppedFrames`, `closed`/`_sessionGen`
  - `pose-scheduler.js` : Cadence d'inférence — `DEFAULT_TARGET_HZ=24` (`MIN_HZ 12`, `MAX_HZ 30`), `inferenceInFlight` + `minIntervalMs`, métriques `rejectedSamples`, `p50`/`p95`, `inferFps`, régulateur thermique (`THROTTLE_THRESHOLD_MS 45` → `THERMAL_LOW_HZ 15`, `RECOVERY_THRESHOLD_MS 30` → `THERMAL_RECOVERY_HZ 24`, log `prevHz` corrigé)
  - `pose-state.js` : Dernière pose fraîche — `maxAgeMs 400 ms`, `version`/`consumedVersion`, `update`/`get(now)`/`peek(now)`/`markMiss`/`clear`
  - `modes.js` : Orchestration MediaPipe — `VENDOR_BASE = new URL('../vendor/mediapipe/1.0.1/', import.meta.url).href`, `MODELS={lite, full}`, `POSE_OPTIONS` (0.55/0.55/0.45), `OneEuro`/`Counter` (hystérésis, détrend 2–12 Hz), `buildSignal(lm,wlm,view)` (repère **visible** `x0..x1`/`y0..y1`, `bodyPx`/`bodyFrac`, `deg=atan2(|Δz|,|Δx|)`), `loadModel()` vendored, `fallbackToMainThread()` effectif (`backendState: starting|worker|loading-main|main|failed`, `preferMainThread`, `mainFallbackTried`, `consecutiveTimeouts≥8`), `detect`/`detectWithWorker` (`scheduler.canInfer`/`endInference`)
  - `challenge.js` / `fun.js` / `rythme.js` : Boucles `tickCalibration`/`run` par mode — préconditions homogènes (`MIN_BODY_PX`, `lightSampleCounter 30` ≈500 ms, `fullBodyOkStreak≥7`, `lowLightSince` ms), `KEYS.funTotal` pour Fun
  - `audio.js` : AudioContext, playback, mixage, BPM mapping (rythmé 0.7×–1.5×)
  - `magic.js` / `packs.js` / `move-types.js` : Particules, packs d'emojis, callouts squelettiques
  - `stats.js` : Records, progression (7j/30j/90j), `streak`/`dayKeyTahiti` + succès calendaires en **fuseau `Pacific/Tahiti`** (`tahitiWeekday`/`tahitiHour` via `Intl.DateTimeFormat` + caches `_tahitiWeekdayFmt`/`_tahitiHourFmt`)
  - `settings.js` / `camera-controller.js` / `camera-debug.js` : Paramètres (purge stricte, toasts différenciés), guide adaptatif (sans distance 2–3 m), overlay `?debug=camera` 2,5 Hz
  - `pwa.js` / `session-core.js` / `ghost.js` / `visibility-pause.js` : PWA, cycle session, ghost, pause visibilité
- **MediaPipe** : `tasks-vision` **1.0.1** vendored (`vendor/mediapipe/1.0.1/vision_bundle.mjs` 155 Ko + `wasm/*` SIMD/nosimd + `pose_landmarker_lite.task` 5,8 Mo, `full` 9,4 Mo), servi même origine, précaché shell `~29,3 Mo` (full exclu `SHELL_EXCLUDE`), migration 0.10.14 vérifiée API identique
- **Web Audio API** : AudioContext + AudioBufferSourceNode + GainNode
- **MediaRecorder** : Enregistrement canvas 540×960 + audio mixé (pistes `audioStream` ajoutées)
- **IndexedDB** : 5 dernières vidéos + historique ≤200 sessions (miroir LS strict + quota signal)
- **PWA** : `manifest.json` (`orientation: portrait`) + `sw.js` fingerprinté `v7f373bdd37` (cache-first), precache calculé par `build.js` (auto-découverte `modules/*.js`, `vendor/`, `assets/`)

### 6.2 Format vidéo

| Paramètre | Valeur |
|---|---|
| **Résolution** | 540×960 (9:16 portrait) |
| **Codec** | VP9 (webm) ou H.264 (mp4 selon support) |
| **Bitrate** | 3.5 Mbps |
| **Frame rate** | 30 fps |
| **Durée max** | 60s (tous modes — 15s/30s/60s) |
| **Persistance** | 5 dernières vidéos en IndexedDB (métadonnées + blob) |
| **Taille estimée** | ~26 MB par vidéo 60s |
| **Total IndexedDB** | ~130 MB (5 vidéos) |

### 6.3 Audio

| Paramètre | Valeur |
|---|---|
| **Format** | MP3/OGG (libres de droits) |
| **Durée pistes** | bouclables (30s minimum) |
| **Base BPM** | Pahu 120, Ukulélé 100, Ambiance 80 |
| **Mapping cadence → BPM** | Voir section 6.6 |
| **Import utilisateur** | Fichiers locaux (MP3, WAV, OGG), sélection de passages |

### 6.4 Calibration (au 2026-08-29 — commit a38c53b)

| Paramètre | Valeur |
|---|---|
| **Méthode** | 3–5 mouvements naturels, résumé **médian/MAD** (`summarizeCalibrationCycles` dans `calibration.js:19`) — `minAmplitude 0.025`, `maxRelativeSpread 0.45`, `tolerance max(median*0.18, mad*3.5)`, rejets `not-enough-samples`/`outliers`/`dispersion` |
| **Timing** | Pas de prédéfini — attendre 3 mouvements validés, timeout `calTimeoutElapsed` **12 s** (`performance.now`) |
| **Préconditions (homogènes 3 modes, P1-12)** | `baseCalibrationChecks(sig)` → `pose: visMin>0.5 (CAL_POSE_MIN_VIS)`, `angle: deg≤35 (CAL_ANGLE_MAX_DEG)`, `frame: inFrame`, `size: bodyPx≥260 (CAL_MIN_BODY_PX)`, `fullBodyFramed` + `isLightOk(lightInfo) → mean≥35 && clipped<0.35 (CAL_LIGHT_*)` ; échantillonnage lumière `lightSampleCounter 30` (≈500 ms @60 fps), `fullBodyOkStreak≥7`, warning lumière `lowLightSince` en **ms** (`>2000 ms`) |
| **Signal** | `buildSignal(lm,wlm,view)` sur **rectangle visible** (`visibleSourceRect`/`currentVisibleView` dans `transform.js`/`video.js:1090`), renvoie `bodyPx`/`bodyFrac` + `fullBodyFramed` proportionnel à la zone vue |
| **Échec (pas de mouvement)** | Répéter instruction vocale |
| **Échec (détection)** | Retry automatique avec message clair (`not-enough-samples` / `outliers` / `dispersion`) |
| **Stockage** | localStorage `faarapu-calibration` = `{ schemaVersion:2, calAmp, quality (0..1), timestamp, cameraKey (device:xxx ou facing:ratioBucket), facingMode, deviceId, videoWidth, videoHeight, modelVersion }` + index par caméra `faarapu-calibrations: { [cameraId]: value }` (`storage.js:10`, `calibration.js:105`) ; migration legacy `faarapu-history` → IDB |
| **Durée de vie** | Fixe (`VALIDITY_MS = null` dans `calibration.js:12`) — pas d'expiration temporelle, invalidation uniquement si caméra change (`needsRecalibration` / `isCalibrationValidForCamera` via `cameraKey`) |
| **Recalibration** | Bouton "Re-calibrer" dans réglages + option "Départ direct" si `!needsRecalibration(cal, getCameraState())` ; `calibrationFromCounter(counter, cam, summary)` construit la v2 avec `quality` |

### 6.5 Détection angle (au 2026-08-29 — commit a38c53b)

| Paramètre | Valeur |
|---|---|
| **Méthode** | `worldLandmarks` hanches 23/24, `deg = atan2(\|Δz\|,\|Δx\|)*180/π` (`modes.js:572` dans `buildSignal`) — sémantique Google : origine milieu hanches, `z` proche = petit |
| **Seuil** | `CAL_ANGLE_MAX_DEG = 35°` (`calibration.js:209`) — `baseCalibrationChecks: angle = deg ≤ 35` |
| **Application (P1-12)** | **Homogène 3 modes** depuis a38c53b — `challenge.js` / `fun.js` / `rythme.js` utilisent `baseCalibrationChecks(sig)` + `isLightOk` ; aucun mode n'ignore l'angle en calibration (ancien écart Challenge vs Fun/Rythmé corrigé) |
| **Mode Challenge** | Angle respecté pour validation du comptage (calibration + run) |
| **Mode Fun/Rythmé** | Angle vérifié en **calibration** (refus si >35°), non bloquant en **run** (danse libre tant que squelette suivi) |
| **Repère** | Calcul sur `worldLandmarks` en mètres, indépendant du rectangle visible — `view` n'affecte que `inFrame`/`fullBodyFramed`/`bodyPx` |
| **Profil de vitesse (Standard/Rapide/Turbo)** | Uniquement en mode Challenge (affine `thresholdFactor`/`ampFactor`/`minInterval` du `Counter`) — Fun et Rythmé utilisent amplitude/cadence brute sans profils. |

### 6.6 Mapping BPM (Mode Rythmé)

| Cadence mesurée | playbackRate | BPM effectif (Pahu 120) |
|---|---|---|
| 1 tour/s | 0.7× | 84 BPM |
| 2 tours/s | 0.85× | 102 BPM |
| 3 tours/s | 1.0× | 120 BPM |
| 4 tours/s | 1.25× | 150 BPM |
| 5 tours/s | 1.5× | 180 BPM |

**Formule :**
```
si cadence ≤ 3 : rate = 0.7 + (cadence - 1) × 0.15
si cadence > 3 : rate = 1.0 + (cadence - 3) × 0.25
(plafonné entre 0.7× et 1.5×)
```

**Adaptation par mode (timing toujours fixe 15s/30s/60s ; seuls le tempo musical et le comptage varient) :**
- **Challenge** : pas de musique par défaut, mais import possible — **l'utilisateur choisit le tempo (tempo de la piste) AVANT le sprint**
- **Fun** : musique possible — **l'utilisateur choisit le tempo AVANT le sprint** (pas de contrôle live)
- **Rythmé** : **le danseur est actif** — la cadence de ses mouvements contrôle le tempo (playbackRate) en live

**Principe mode Rythmé (le danseur devient DJ) :**
- Le danseur importe son propre morceau (ou choisit une piste par défaut)
- **Son corps est le contrôleur** : la cadence de ses mouvements ajuste le tempo (playbackRate) en temps réel
- Le mapping BPM (tableau ci-dessus) s'applique : plus il danse vite, plus la vitesse de lecture accélère
- **Le timing reste fixe** : 15s, 30s, ou 60s (inspiration TikTok/Facebook Reels) — pas de session infinie
- **Découpage du morceau importé** : l'utilisateur sélectionne le passage exact (startTime/endTime) avant le lancement
- **Historique des morceaux** : les derniers morceaux utilisés sont sauvegardés et affichés de manière ergonomique pour réutilisation rapide

**Principe modes Challenge & Fun (choix avant lancement) :**
- **L'utilisateur choisit le tempo AVANT de lancer la session** (pas de contrôle live)
- Timing fixe : 15s, 30s, 60s (même limitation que Rythmé)
- La musique joue au tempo choisi — le danseur doit suivre la cadence
- **Pas d'adaptation live** : si le danseur accélère ou ralentit, la vitesse de lecture ne change pas
- **Challenge** : le comptage est précis, le danseur doit maintenir la cadence choisie
- **Fun** : le danseur fait ce qu'il veut, la musique joue au tempo choisi (pas de comptage de fa'arapu)

### 6.7 Compatibilité (au 2026-08-29 — commit a38c53b)

| Plateforme | Support | Notes |
|---|---|---|
| **iOS Safari** | ✅ iOS 16+ | MediaRecorder supporté ; `AudioContext` suspendu à reprendre sur `visibility` (anomalie P0-18 ouverte, voir AUDIT-CAMERA-POSE.md §8) |
| **Android Chrome** | ✅ | Complet ; `cameraGeneration` annulable évite `NotAllowedError` loop (P0-22 ouvert) |
| **Desktop Chrome/Firefox** | ✅ | Complet |
| **Desktop Safari** | ✅ | Complet |
| **HTTPS requis** | ✅ | Caméra + AudioContext nécessitent contexte sécurisé |
| **Orientation** | Portrait uniquement — jamais en paysage | 3 verrous complémentaires : ① manifest `orientation: portrait` (PWA installée) ; ② écran plein écran « Tourne ton téléphone 🔄 » en paysage sur tout appareil tactile (`@media (orientation: landscape) and (pointer: coarse)` dans design-system.css) ; ③ `screen.orientation.lock('portrait')` à l'ouverture de la caméra et `unlock()` à la fermeture (`openCamera`/`closeCamera`, video.js:208/262) — la fenêtre caméra est donc toujours portrait |
| **Offline** | ✅ **Vendored 1.0.1** | MediaPipe **vendored** via `import.meta.url` (`vendor/mediapipe/1.0.1/vision_bundle.mjs` + `wasm/*`, `pose_landmarker_lite.task` 5,8 Mo précaché, `full` 9,4 Mo à la demande `SHELL_EXCLUDE`), **precache shell ~29,3 Mo** fingerprinté `v7f373bdd37` (`build.js` hash contenu), offline réel **dès 1er lancement** (zéro CDN, `cdn.jsdelivr.net`/`storage.googleapis.com` supprimés), `vendor/README.md` sha256 — dette `vendor/mediapipe/0.10.14/` 24,8 Mo conservé pour rollback, à supprimer après validation terrain |
| **PWA** | ✅ | Installable (`manifest.json` `orientation: portrait` + `sw.js` cache-first, `build.js` auto-découverte `modules/*.js`/`vendor`/`assets`, `node build.js` seul requis, `v7f373bdd37`) |
| **Vendor legacy** | ⚠️ Dette | `vendor/mediapipe/0.10.14/` 24,8 Mo non référencé, à purger après validation device `?debug=camera` (iOS + Android) |

### 6.8 Versionnement

| Élément | Emplacement |
|---|---|
| **Numéro de version** | Splashscreen (discret) + page Réglages |
| **Affichage** | `v${VERSION}` — source unique `VERSION = '0.3.0'` dans `settings.js`, importée par `main.js` (splash) et `settings.js` (réglages). Fallback statique `v0.3.0` dans `index.html` si JS indisponible |
| **Mise à jour** | Reload auto + animation explosion d'étoiles autour du numéro |

### 6.9 Événements saisonniers

| Événement | Contenu | Disponibilité |
|---|---|---|
| **Heiva** | Pack spécial (défis, succès, effets) | Ajouté progressivement par Vaiarii |
| **Noël** | Pack spécial | Ajouté progressivement |
| **Vacances** | Pack spécial | Ajouté progressivement |
| **Halloween** | Pack spécial | Ajouté progressivement |

**Règle :** Les packs ne sont pas tous disponibles de suite — ajoutés au fur et à mesure.

---

### 6.10 Points Fun (Mode Fun)

Le mode Fun ne compte pas les fa'arapu comme un score de performance. Il attribue des **points Fun** qui récompensent **la complexité et la vitesse des mouvements** : plus les mouvements sont multiples, variés et rapides, plus les points augmentent.

#### Principe

```
points Fun = (valeur de base (complexité) + bonus de riff)
           × multiplicateur de cadence (vitesse)
           × multiplicateur de variété (types de mouvements différents)
           × multiplicateur de défi (in-session)
           × boost persistant (progression long-terme)
```

#### Valeur de base par type de mouvement (complexité)

| Type de mouvement | Points de base | Détail |
|---|---|---|
| **Fa'arapu (bassin)** | 10 | Mouvement de base, danse tahitienne |
| **Tête** (hochement, secousse, penchée, en arrière) | 12 | Mouvement expressif |
| **Bras** (clap, levés, écartés, circulaire) | 15 | Mouvement large et visible |
| **Combinaison** (≥ 2 types simultanés) | 25 | Fa'arapu + bras, tête + bras, etc. |

→ **La complexité paie** : un mouvement combiné (fa'arapu + bras) rapporte plus que 2 mouvements simples séparés.

#### Multiplicateur de cadence (vitesse)

| Cadence mesurée | Multiplicateur |
|---|---|
| < 1 tour/s | ×1.0 |
| 1-3 tours/s | ×1.5 |
| > 3 tours/s | ×2.0 |

→ **La vitesse paie** : plus le danseur enchaîne vite, plus chaque mouvement vaut cher.

#### Multiplicateur de variété (combo)

| Types de mouvements différents utilisés dans la session | Multiplicateur |
|---|---|
| 1 type | ×1.0 |
| 2 types | ×1.5 |
| 3 types | ×2.0 |
| 4+ types | ×2.5 |

→ **La variété paie** : alterner fa'arapu, bras, tête et combinaisons débloque le multiplicateur maximal. Le compteur de variété se calcule sur les 30 dernières secondes (retombe si l'utilisateur répète toujours le même mouvement).

#### Bonus de riff (enchaînement rapide de types différents)

> Le **game-feel** : enchaîner très vite des mouvements de **types différents** (ex. fa'arapu → clap → bras levés) déclenche un **bonus de riff** — l'utilisateur se sent comme un DJ qui enchaîne les patterns.

| Enchaînement dans une fenêtre de 3s | Bonus |
|---|---|
| 2 types de mouvements différents | +5 |
| 3 types de mouvements différents | +10 |
| 4 types de mouvements différents (enchaînement parfait) | +20 |

- Le compteur se réinitialise dès qu'on dépasse 3s sans alterner (ou qu'on répète 2× le même type)
- Le bonus de riff s'**additionne** aux points de base et se fait multiplier par cadence × variété × défi × boost

#### Bonus d'événement

| Événement | Bonus |
|---|---|
| **Défi surprise réussi** | +50 |
| **Effet déclenché (dizaine)** | +10 |
| **Séquence soutenue (5s intensité forte)** | +25 |
| **Succès débloqué** | +100 |

#### Multiplicateur de défi (in-session)

| Défi | Multiplicateur |
|---|---|
| Aucun défi actif | ×1 |
| Défi simple ("Danse 30s") | ×1.5 |
| Défi difficile ("Triple ton rythme !") | ×2 |

#### Règle
- Les points Fun sont calculés en temps réel pendant le run
- Affichés via le Mode Magique (effets + compteur de points)
- Enregistrés dans l'historique avec la session
- Déclenchent les succès spéciaux (voir section 10.6)

#### Boosts persistants (multiplicateur long-terme)

> Les **points Fun cumulés** débloquent des **« boosts »** : un multiplicateur qui s'applique à toutes les sessions Fun suivantes. La progression est concrète et permanente (pas de temporel fixe).

| Boost | Points Fun cumulés requis | Effet |
|---|---|---|
| **Boost ×1.25** | 500 | +25% sur les points Fun |
| **Boost ×1.5** | 2 000 | +50% sur les points Fun |
| **Boost ×2** | 6 000 | ×2 sur les points Fun |

**Règles :**
- Un boost une fois débloqué est **permanent** (il ne se reperd pas)
- Les boosts ne s'appliquent **qu'aux points Fun** (mode Fun) — jamais au comptage de fa'arapu du Challenge ni au score Rythmé
- Les multiplicateurs **se multiplient** entre eux :
  `points = valeur_base × cadence × variété × défi × boost`

---

## 7. RÈGLES DE DESIGN (révisé)

- **Palette** : Référence complète dans `DESIGN-SYSTEM.md` — mode sombre par défaut (`#0A0A0A` fond, `#E11D48` primaire, `#FAFAFA` texte), mode clair pour accueil/stats
- **Typo** : Archivo (variable, wdth/wght) + JetBrains Mono (timer, données numériques)
- **Coins** : border-radius 14px (boutons), 99px (pills), 12px (cartes)
- **Spacing** : 16px base, gap 8-12px
- **Top bar** : marque + indicateur qualité conditionnel + réglages
- **Stable skeleton** : header/footer fixes, seul le contenu dynamique bouge
- **Pas de versionning** : V1, V2, etc. → remplacé directement
- **FPS conditionnel** : affiché uniquement si < 60 fps (warning discret), réapparaît si remonte
- **Splashscreen** : animation étoilée au chargement, numéro de version discret

---

## 8. RÉSUMÉ DES TÂCHES (ordre d'exécution révisé)

| Phase | Tâches | Livrable |
|---|---|---|
| **Phase 0** | Ce document ✅ | `PLAN-REFONTE.md` |
| **Phase 1** | Page d'accueil + navigation + onboarding + bouton retour + réglages enrichis | Accueil fonctionnel |
| **Phase 2** | Historique visuel + IndexedDB + détail session + replay plein écran | Historique complet |
| **Phase 3** | Tableau de bord stats + courbe de progression + records | Stats complètes |
| **Phase 4** | Calibration persistée + retry si échec + "Départ direct" | Ergonomie améliorée |
| **Phase 5** | Mode Rythmé (audio + mapping + import musique + sélection passages) | 3 pistes, musique sync |
| **Phase 6** | Mode Fun (points Fun + défis + carte PNG + confettis) | Points, succès, partage |
| **Phase 7** | Mode Magique (effets + combinaisons + packs + personnalisation) | 20 déclencheurs, 9 packs |
| **Phase 8** | Streaks + succès + défis du jour + niveaux | Gamification complète |
| **Phase 9** | PWA (manifest + service worker + offline + splashscreen) | Installation offline |
| **Phase 10** | HTTPS guide + modèle local + sauvegarde session | Robustesse |
| **Phase 11** | Tests + optimisation + 155 critères qualité (TEST-PLAN.md) | 0 erreur, perf ≥60fps |

---

## 9. DESIGN UI/UX — PRINCIPES & SPÉCIFICATIONS

### 9.1 Philosophie design

| Principe | Description | Application Ori-Challenge |
|---|---|---|
| **Fluidité** | Chaque transition est un mouvement continu, jamais une coupure. L'interface "respire". | Passage d'un mode à l'autre = morphing progressif |
| **Organique** | Les formes s'inspirent de la nature : courbes douces, pas d'angles brusques, croissance végétale. | Cards qui "poussent", boutons qui s'étirent |
| **Ergonomie** | L'information essentielle est toujours visible. Le regard ne se perd pas. | Score toujours visible pendant l'effort |
| **Texture** | L'interface a de la profondeur : grain, dégradés subtils, ombres douces. | Fond papier, ombres portées, bruit de fond |
| **Fun** | Chaque interaction est une surprise. L'apprentissage par le jeu. | Défis, points Fun, confettis, succès inattendus |

### 9.2 Source d'inspiration : M3 Expressive (Material Design 3)

| Concept M3 | Description | Utilisation Ori-Challenge |
|---|---|---|
| **Spring physics** | Mouvements naturels avec overshoot et rebond. Plus de courbes CSS rigides. | Toutes les transitions de vue |
| **Spatial springs** | Pour les déplacements (x, y, taille, rotation). Rebond à l'arrivée. | Cartes de mode qui "sautillent" |
| **Effects springs** | Pour les couleurs, opacités. Pas d'overshoot. | Changements de couleur de fond |
| **Expressive scheme** | Mouvements plus amples, rebonds marqués. Pour les moments héro. | Lancement de session, résultat |
| **Standard scheme** | Mouvements fonctionnels, rebonds minimaux. Pour l'utilitaire. | Navigation, paramètres |

### 9.3 Hero Transitions

| Transition | État initial | État final | Technique |
|---|---|---|---|
| **Carte mode → Setup** | Card avec icône et titre | Vue caméra plein écran | FLIP (First-Last-Invert-Play) |
| **Bouton Lancer → Run** | Bouton rectangulaire | HUD plein écran | Scale + fade overlay |
| **Setup → Learn** | Silhouette statique | Compteur qui grandit | Transform scale + opacity |
| **Run → Résultat** | HUD live | Score qui se déplace vers le haut | FLIP + translation |
| **Score → Replay** | Chiffre statique | Vidéo qui s'étire | Aspect ratio morphing |

### 9.4 Shape Morphing

| Élément | Forme A | Forme B | Déclencheur |
|---|---|---|---|
| **Bouton mode** | Ronde (icône) | Rectangle plein | Clic |
| **Indicateur REC** | Point | Rectangle avec texte | Début enregistrement |
| **Jauge de rythme** | Barre verticale | Cercle pulsant | Mode Rythmé activé |
| **Score compteur** | Petit chiffre HUD | Gros chiffre résultat | Fin de session |
| **Vidéo replay** | Plein écran | Wrap 9:16 dans panneau | Retour résultat |

### 9.5 Texture & Profondeur

| Technique | CSS | Effet |
|---|---|---|
| **Grain de papier** | `background-image: url("data:image/svg+xml,...")` (bruit SVG) | Fond légèrement texturé |
| **Ombre portée douce** | `box-shadow: 0 4px 20px rgba(0,0,0,0.08)` | Profondure sans dureté |
| **Dégradé subtil** | `background: linear-gradient(135deg, var(--surface-solid), var(--surface))` | Chaleur visuelle |
| **Backdrop blur** | `backdrop-filter: blur(20px) saturate(180%)` | Effet verre dépoli |
| **Bordure lumineuse** | `border: 1px solid var(--border)` | Halo sur les surfaces |

### 9.6 Tokens d'animation

```css
:root {
  /* Courbes de easing (approximation CSS des springs) */
  --ease-spring-expressive: cubic-bezier(0.34, 1.56, 0.64, 1);
  --ease-spring-standard: cubic-bezier(0.2, 0, 0, 1);
  --ease-spring-fast: cubic-bezier(0.4, 0, 0.2, 1);
  --ease-smooth: cubic-bezier(0.16, 1, 0.3, 1);
  
  /* Durées */
  --dur-fast: 150ms;
  --dur-default: 300ms;
  --dur-slow: 500ms;
  --dur-hero: 700ms;
}
```

### 9.7 Micro-interactions

| Élément | Interaction | Animation |
|---|---|---|
| **Bouton principal** | Clic | Scale(0.97) + ripple |
| **Carte mode** | Hover | TranslateY(-2px) + ombre |
| **Carte mode** | Clic | Scale(0.98) → morphing vers vue |
| **Toggle (son)** | Changement | Slide + couleur |
| **Check (setup)** | Validation | Scale(1.1) + couleur verte |
| **Score (run)** | Nouveau roulement | Scale(1.2) rapide → retour |
| **Bouton arrêt** | Clic | Scale(0.9) + fondu |
| **Replay** | Chargement | Spinner → vidéo |
| **Carte de partage** | Génération | Shrink → expand avec contenu |
| **Succès débloqué** | Apparition | Slide-in + confettis CSS |
| **Bouton retour** | Clic | Slide left + fade |

### 9.8 Animation du score (effet "compteur mécanique")

```css
@keyframes countPop {
  0% { transform: scale(1); }
  40% { transform: scale(1.25); }
  100% { transform: scale(1); }
}
.score-hit {
  animation: countPop 250ms var(--ease-spring-expressive);
}
```

### 9.9 Animation record (confettis CSS)

```css
@keyframes confettiFall {
  0% { transform: translateY(0) rotate(0deg); opacity: 1; }
  100% { transform: translateY(100vh) rotate(720deg); opacity: 0; }
}
.confetti {
  position: absolute;
  width: 8px;
  height: 8px;
  animation: confettiFall 2s ease-out forwards;
}
```

---

## 10. RÉTENTION UTILISATEUR (révisé)

### 10.1 Les 4 piliers de la rétention

| Pilier | Principe psychologique | Application Ori-Challenge |
|---|---|---|
| **Habitude** | Déclencheur externe + routine + récompense | Notification quotidienne "Défi du jour" |
| **Progrès** | Sentir qu'on avance | Jauge de progression vers le prochain niveau |
| **Maîtrise** | Devenir meilleur | Courbe de progression, records personnels |
| **Appartenance** | Faire partie d'une communauté | Partage vidéo sur réseaux sociaux |

### 10.2 Détails qui font revenir

| Détail | Pourquoi ça marche | Implémentation |
|---|---|---|
| **Série de jours (streak)** | Peur de perdre ses acquis | Compteur de jours consécutifs, notification "Ne brise pas ta série !" |
| **Record personnel à battre** | Motivation intrinsèque | "Tu es à 2 ton record" affiché avant le départ |
| **Progression visible** | Satisfaction | Graphique : score moyen sur 7 jours |
| **Surprise quotidienne** | Dopamine de l'inattendu | "Défi du jour" : objectif aléatoire pertinent |
| **Feedback immédiat** | Confirmation | Son + vibration + animation à chaque roulement |
| **Récompense différée** | Anticipation | Déblocage de succès après N sessions |
| **Personnalisation** | Sentiment d'appartenance | Surnom du danseur, avatar |
| **Rituel de fin** | Clôture satisfaisante | Résumé animé + replay + partage |

### 10.3 Courbe d'onboarding (les 3 premières sessions)

| Session | Objectif | Émotion cible |
|---|---|---|
| **1** | Découvrir le comptage, battre 0 | "Wow, ça marche !" |
| **2** | Comprendre la calibration, sentir la progression | "Je m'améliore déjà" |
| **3** | Découvrir un mode fun, partager | "Je veux montrer ça" |

### 10.4 Notifications (avec parcimonie)

| Quand | Message | Ton |
|---|---|---|
| J+1, même heure | "Ton record attend. Tu es prêt ?" | Amical |
| J+3 sans ouverture | "Ta dernière session remonte à 3 jours. Ton record t'attend !" | Amical |
| Après un record | "Nouveau record ! Partage-le" | Festif |
| J+7 | "Voici ta semaine en chiffres" | Informatif |

**Règle :** max 1 notification/jour. Désactivable d'un tap.

### 10.5 Gamification légère

| Élément | Description | Déclencheur |
|---|---|---|
| **Succès** | Badge + animation | Conditions spécifiques |
| **Niveaux** | Débutant → Confirmé → Expert | Basé sur régularité + amplitude |
| **Série** | Compteur de jours | Chaque session terminée |
| **Records** | Par mode, par vitesse | Nouveau max |
| **Goals proposés** | Objectifs pertinents et fun | Suggestion de l'app (pas de personnalisation par l'utilisateur) |

### 10.6 Succès originaux

> Les succès liés au **comptage** (Premier 10, Le pahu s'emballe, Le robot, Rythme de machine à laver, Marathonien) se débloquent en **mode Challenge** (comptage de roulements).
> Les succès liés aux **points Fun** (voir ci-dessous) se débloquent en **mode Fun** (complexité × vitesse × variété, pas de comptage).
> Les succès transversaux (streak, journée, heure, correction, modes, partage) se débloquent dans **tous les modes**.

| Succès | Condition | Icône | Mode |
|---|---|---|---|
| Premier 10 | Atteindre 10 roulements | 🌟 | Challenge |
| Le pahu s'emballe | Cadence > 4 tours/s | 🥁 | Challenge |
| Le robot | Régularité > 95% | 🤖 | Challenge |
| Rythme de machine à laver | Régularité > 90% ET cadence stable | 🌀 | Challenge |
| J'ai dansé sous la pluie | Session un jour de pluie | 🌧️ | Tous |
| Marathonien | > 100 roulements en 60s | 🏃 | Challenge |
| Feu de camp | 5 sessions en 5 jours (streak) | 🔥 | Tous |
| Danseur du dimanche | Session un dimanche | ☀️ | Tous |
| Oiseau matinal | Session avant 8h | 🌙 | Tous |
| Noceur | Session après minuit | 🌃 | Tous |
| Perfectionniste | 3 sessions consécutives sans correction manuelle | ✨ | Tous |
| Exploreur | Essayer les 3 modes | 🗺️ | Tous |
| Partageur | Partager 3 sessions | 📤 | Tous |
| **Roi du Fun** | Atteindre 500 points Fun en une session | 👑 | Fun |
| **Machine à Fun** | Atteindre 1000 points Fun cumulés | 🤩 | Fun |
| **Défi relevé** | Réussir 5 défis surprises | 🎯 | Fun |

---

## 11. DESIGN SONORE — EARCONS (révisé)

### 11.1 Principes earcons

| Principe | Description | Application |
|---|---|---|
| **Brièveté** | 50-150ms pour un feedback, 200-500ms pour une notification | Son de roulement = 80ms |
| **Reconnaissance** | Chaque son est unique et mémorable | Son de record ≠ son de roulement |
| **Non-intrusif** | Le son informe sans déranger | Volume adaptatif, désactivable |
| **Cohérence sémantique** | Le son "dit" ce qui s'est passé | Son montant = progression, descendant = fin |
| **Progressivité** | L'intensité augmente avec l'importance | Plus le score monte, plus le son est "riche" |

### 11.2 Sons d'interaction (earcons)

| Événement | Son | Caractéristique | Fréquence/Volume |
|---|---|---|---|
| **Roulement détecté** | "Tick" doux | Sec, satisfaisant | 760 Hz, -12 dB |
| **Dizaine (10, 20, 30...)** | "Ding" riche | Harmoniques, brillant | 1046 Hz, -8 dB |
| **Record battu** | "Fanfare" courte | Ascendant, triomphal | 880→1320 Hz, -6 dB |
| **Début de session** | "Go" percussif | Net, décisif | 660 Hz, -10 dB |
| **Fin de session** | "Fin" descendant | Fermeture, aboutissement | 660→440 Hz, -8 dB |
| **Calibration réussie** | "OK" doux | Rassurant, confirmant | 880 Hz, -12 dB |
| **Erreur (problème caméra)** | "Non" grave | Sérieux, pas agressif | 220 Hz, -10 dB |
| **Succès débloqué** | "Tada" joyeux | Surprise, récompense | 523→784→1046 Hz, -6 dB |
| **Bouton pressé** | "Click" subtil | Tactile, mécanique | 1800 Hz, -18 dB |
| **Toggle on** | "Switch" montant | Activation | 440→660 Hz, -15 dB |
| **Toggle off** | "Switch" descendant | Désactivation | 660→440 Hz, -15 dB |

### 11.3 Retour haptique (vibration)

| Événement | Pattern | Durée |
|---|---|---|
| Roulement | Vibration courte | 8ms |
| Dizaine | Vibration moyenne | 22ms |
| Record | Double vibration | [30, 40, 30]ms |
| Fin de session | Vibration longue | [30, 60, 30]ms |
| Calibration OK | Vibration douce | 18ms |

---

## 12. STANDARDS UI/UX AAA — CHECKLIST (révisé)

### 12.1 Accessibilité (WCAG 2.1 AA minimum)

| Critère | Niveau | Implémentation |
|---|---|---|
| Contraste texte/fond | ≥ 4.5:1 | `--text` sur `--bg` = 18:1 ✅ |
| Taille tactile minimale | 44×44px | Boutons ≥ 54px ✅ |
| Focus visible | Oui | `outline: 3px solid var(--primary)` ✅ |
| Réduction des animations | Oui | `@media (prefers-reduced-motion)` ✅ |
| Navigation clavier | Oui | `tabindex`, `role="switch"` ✅ |

### 12.2 Performance perçue

| Métrique | Cible | Comment |
|---|---|---|
| **Time to Interactive** | < 2s | Chargement synchrone, pas de bundle |
| **Animation frame rate** | 60 fps | `transform` + `opacity` uniquement |
| **Latence input** | < 100ms | Pas de traitement synchrone long |

### 12.3 Patterns AAA obligatoires

| Pattern | Description | Présent ? |
|---|---|---|
| **Skeleton screens** | Afficher la structure pendant le chargement | ✅ Loader fun animé |
| **Pull-to-refresh** | Pour l'historique | ❌ Ajouter |
| **Swipe gestures** | Navigation entre modes | ❌ Ajouter |
| **Haptic feedback** | Vibration à chaque action | ✅ Existant |
| **Empty states** | Écran vide avec CTA | ❌ Ajouter |
| **Error states** | Message clair + action | ✅ cameraError() |
| **Success states** | Animation de confirmation | ❌ Ajouter |
| **Progressive disclosure** | Montrer l'essentiel | ✅ Flow existant |
| **Onboarding** | Tutoriel premier lancement | ❌ Ajouter |
| **Confirmation destructive** | Dialog avant suppression | ❌ Ajouter |

---

## 13. MODE "MAGIQUE" — EFFETS VISUELS RÉACTIFS

### 13.1 Principe

```
Mouvement détecté → Type de mouvement → Pack d'emojis assigné → Dispersion depuis le squelette → Animation CSS
```

- Les **emojis natifs** sont utilisés comme effets visuels
- Chaque type de mouvement a un pack d'emojis assigné
- Les emojis se dispersent depuis le point du squelette déclencheur
- L'utilisateur peut **personnaliser** les emojis et **activer/désactiver** le mode
- **Nombre dynamique** : plus l'effort est fort, plus il y a d'emojis (1 à 5 selon intensité)

### 13.2 Activation par mode & règles de cohérence

> Le **Mode Magique** est un **add-on** qui s'applique sur les modes existants — ce n'est PAS un mode à part.
> 
> **Règles :**
> - **Fun** : Mode Magique **non désactivable** (toujours actif, pas de bouton)
> - **Challenge / Rythmé** : Mode Magique **activable** — bouton ON/OFF toujours visible pendant le live

| Mode | Mode Magique (add-on) | Avis vitesse ("trop long/rapide") |
|---|---|---|
| **Ori Challenge** | Activable (défaut OFF) — bouton ON/OFF visible pendant le live | Activé par défaut, auto-désactivé si magique ON |
| **Fun** | **Non désactivable** (toujours actif, pas de bouton) | Jamais (casse l'immersion) |
| **Rythmé** | Activable (défaut ON) — bouton ON/OFF visible pendant le live | Jamais (musique gère le rythme) |

### 13.3 Mapping mouvements → effets (par défaut)

#### Mouvements du fa'arapu (roulements de bassin)

| Type de mouvement | Pack d'emojis | Animation | Déclencheur |
|---|---|---|---|
| **Bassin court/sec** (cadence > 3/s) | ⚡ 😤 | Scale rapide + trainée | Chaque roulement |
| **Bassin moyen** (cadence 1-3/s) | ✨ 🌸 | Scale + rotation | Chaque roulement |
| **Bassin long/amplifié** | 💫 🌊 🍃 | Trainée + scale | Chaque roulement |
| **Accélération forte** | 🔥 😤 💨 | Explosion + trainée | Cadence +25% en 2s |
| **Dizaine (10, 20, 30...)** | 🌟 🎉 ✨ 🔥 | Scale 2x + flash | Score % 10 === 0 |
| **Record battu** | 👑 🔥 🏆 🎉 | Descente + confettis | Nouveau record |

#### Mouvements des bras/mains

| Type de mouvement | Pack d'emojis | Animation | Déclencheur |
|---|---|---|---|
| **Clap (mains qui se touchent)** | 👏 ✨ 🎉 | Flash + scale | Centre des mains |
| **Bras levés au ciel** | 🦋 🌈 ✨ | Montée + dispersion | Épaules (11/12) |
| **Bras écartés** | 🌈 💫 🦋 | Dispersion latérale | Épaules (11/12) |
| **Mouvement circulaire** | 🌀 💫 | Rotation + trainée | Mains (15/16) |

#### Mouvements de tête

| Type de mouvement | Pack d'emojis | Animation | Déclencheur |
|---|---|---|---|
| **Hochement de tête** | 💫 🎵 | Rotation + fade | Tête (0) |
| **Secousse de tête** | 😵‍💫 ⭐ | Shake + dispersion | Tête (0) |
| **Tête penchée** | 🤔 💭 | Descente + fade | Tête (0) |
| **Tête en arrière** | 😎 🌟 | Montée + flash | Tête (0) |

#### Événements de session

| Événement | Pack d'emojis | Animation | Déclencheur |
|---|---|---|---|
| **Début de session** | 🚀 | Montée + scale | Lancement |
| **Effort intense** | 😤 💪 🔥 💨 | Pulse + trainée | Cadence > 4/s |
| **Fin de session** | 🥳 🎉 🏆 ✨ 🔥 | Explosion totale | Fin du run |
| **Succès débloqué** | 🏆 🎉 ✨ | Slide-in + confettis | Nouveau succès |
| **Erreur caméra** | ⚠️ | Shake | Problème détecté |
| **Record de série** | 🔥 😎 🌟 | Pulse + glow | Streak battu |

### 13.4 Nombre d'emojis dynamique

| Intensité | Nombre d'emojis simultanés | Conditions |
|---|---|---|
| **Faible** (danse calme) | 1 | Cadence < 1/s |
| **Modéré** (danse normale) | 2-3 | Cadence 1-3/s |
| **Fort** (danse intense) | 4-5 | Cadence > 3/s |

### 13.5 Packs d'effets (personnalisation)

| Pack | Ambiance | Emojis |
|---|---|---|
| **🌟 Étoiles** | Magie classique | ✨ 🌟 ⭐ 💫 |
| **🔥 Feu** | Énergie intense | 🔥 💥 ⚡ ☄️ |
| **🌊 Océan** | Fluidité polynésienne | 🌊 🐚 🐬 💧 |
| **🌸 Fleur** | Douceur florale | 🌸 🌺 🦋 🍃 |
| **🌈 Arc-en-ciel** | Festif coloré | 🌈 💎 🔮 ✨ |
| **🎭 Fun** | Décalé humoristique | 🎉 🥳 🤩 😎 |
| **👻 Halloween** | Sombre et mystérieux | 👻 🎃 🦇 💀 |
| **🎄 Noël** | Festif hivernal | 🎄 ❄️ 🎁 ⭐ |
| **💎 Premium** | Luxe élégant | 💎 👑 🏆 💰 |

### 13.6 Mode Fun — Effets exagérés

En mode Fun, les effets sont **2x plus fréquents** et **plus exagérés** :

| Situation | Mode normal | Mode Fun |
|---|---|---|
| Roulement | 1-2 emojis | 2-3 emojis |
| Dizaine | 3 emojis | 5-6 emojis + smiley |
| Record | 4 emojis + confettis | 8 emojis + confettis + flash |
| Fin session | Explosion | Explosion x2 + 🥳 |

---

## 14. MODE MAGIQUE — COMBINAISONS & DÉCLENCHEURS SQUELETTIQUES

### 14.1 Principe des combinaisons

Un seul mouvement = **pack de 2 à 5 emojis** qui apparaissent ensemble depuis le point du squelette.

**Règles :**
- Chaque pack contient 2 à 5 emojis maximum (selon intensité)
- Les emojis se dispersent depuis le point du squelette déclencheur
- Chaque emoji a sa propre trajectoire
- Les smileys sont intégrés naturellement dans les packs
- Les effets sont **cumulatifs** (plus tu bouges, plus ça explose)

### 14.2 Déclencheurs squelettiques (points MediaPipe)

```
Point 23/24 (hanches)  → Effets de bassin
Point 11/12 (épaules)  → Effets de bras
Point 15/16 (mains)    → Effets de mains/clap
Point 0    (nez)       → Effets de tête
Point 23-27 (bassin)   → Effets de tronc
```

---

## 15. CONTRÔLE QUALITÉ — CRITÈRES & MESURES

> 155 critères mesurables pour juger la qualité de l'application.

### 15.1 Mode Challenge

| # | Critère | Cible | Seuil |
|---|---|---|---|
| OC-01 | Comptage précis (cadence 1-5/s) | Erreur < 5% | < 10% |
| OC-02 | Calibration adaptative | 3 mouvements suffisent | < 5 mouvements |
| OC-03 | Détection angle face/dos | Accepté si ≤ 35° | ≤ 35° |
| OC-04 | Durée session (15s/30s/60s) | ± 0.5s | ± 1s |
| OC-05 | Records persistants | Sauvegardés après fermeture | 100% |
| OC-06 | 3 profils vitesse | Distingables clairement | Pas de confusion |
| OC-07 | FPS pendant le run | ≥ 60 fps | ≥ 30 fps |
| OC-08 | Pas de faux positifs | < 1 roulement fantôme/session | < 3 |
| OC-09 | Pas de faux négatifs | < 1 roulement manqué/10 | < 2 |
| OC-10 | Time to Interactive | < 2s | < 3s |

### 15.2 Mode Fun

| # | Critère | Cible | Seuil |
|---|---|---|---|
| FN-01 | Points Fun calculés | Calcul temps réel selon complexité × vitesse × variété (voir 6.10) | 100% |
| FN-02 | Mode magique non désactivable en Fun | Toujours actif, pas de bouton OFF | 100% |
| FN-03 | Effets plus fréquents en Fun | ≥ 2x vs normal | ≥ 1.5x |
| FN-04 | Défis surprises | ≥ 1 défi par session | ≥ 50% des sessions |

**Note** : Le partage effectué est un KPI produit mesuré dans les paramètres, pas un critère de qualité de code — voir section Rétention (RT-06).

### 15.3 Mode Rythmé

| # | Critère | Cible | Seuil |
|---|---|---|---|
| RY-01 | Sync musique/cadence | Latence < 200ms | < 500ms |
| RY-02 | Mapping BPM cohérent | Cadence 1-5/s → BPM 84-180 | Progressif |
| RY-03 | Import musique | Fonctionne | 100% |
| RY-04 | Sélection passages | Ergonomique | 100% |
| RY-05 | Musique enregistrée | Présente dans le replay (mixage audio nécessaire) | 100% |

### 15.4 Mode Magique

| # | Critère | Cible | Seuil |
|---|---|---|---|
| MG-01 | Emoji apparu au bon moment | Latence < 100ms | < 200ms |
| MG-02 | Bon pack pour le mouvement | Mapping correct | 100% |
| MG-03 | Départ du bon point squelettique | Erreur < 5% | < 10% |
| MG-04 | Nombre dynamique (1-5) | Adapté à l'intensité | 100% |
| MG-05 | Nettoyage automatique | 0 emoji orphelin | ≤ 2 |
| MG-06 | Mode Fun exagéré | ≥ 2x emojis vs normal | ≥ 1.5x |

### 15.5 Performance

| # | Critère | Cible | Seuil |
|---|---|---|---|
| PF-01 | First Contentful Paint | < 0.5s | < 1s |
| PF-02 | Time to Interactive | < 2s | < 3s |
| PF-03 | Animation frame rate | 60 fps | ≥ 30 fps |
| PF-04 | Battery drain | ≤ 5%/15min | ≤ 10%/15min | Test manuel uniquement |
| PF-05 | Offline | Fonctionne | 100% |
| PF-06 | PWA installable | Fonctionne | 100% |

### 15.6 Couverture totale

| Domaine | Critères |
|---|---|
| **Mode Challenge** | 10 |
| **Mode Fun** | 4 |
| **Mode Rythmé** | 5 |
| **Mode Magique** | 6 |
| **Performance** | 6 |
| **Sous-total (principaux)** | 31 |
| **Critères détaillés (15.7-15.21)** | 124 |
| **TOTAL** | **155 critères détaillés** |

---

### 15.7 Critères Earcons (EC)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| EC-01 | Latence sonore | < 50ms | < 100ms | Chronomètre |
| EC-02 | Volume adaptatif | -12 dB à -6 dB | Pas de saturation | Oscilloscope |
| EC-03 | Chaque son unique | Reconnaissable | ≥ 80% | Test A/B |
| EC-04 | Pas de son manquant | 100% des événements sonores | ≥ 95% | Check-list |
| EC-05 | Désactivation fonctionnelle | 0 son si désactivé | 0% | Test |
| EC-06 | Mixage musique + earcons | Les deux audibles | 100% | Écoute |
| EC-07 | Son enregistré dans replay | Présent dans la vidéo | 100% | Vérification |
| EC-08 | Retour haptique (vibration) | Pattern correct | 100% | Test device |
| EC-09 | Vibration désactivée si toggle off | 0 vibration | 0% | Test |
| EC-10 | 3 pistes musicales distinctes | Reconnaissables | 100% | Test A/B |
| EC-11 | Import musique utilisateur | Fonctionne | 100% | Test fichiers |
| EC-12 | Sélection passages musique | Ergonomique | 100% | Test utilisateur |

### 15.8 Critères Accessibilité (AX)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| AX-01 | Contraste texte/fond | ≥ 4.5:1 | ≥ 3:1 | Color Contrast Analyzer |
| AX-02 | Taille tactile | ≥ 44×44px | ≥ 40×40px | Mesure |
| AX-03 | Focus visible | 100% des éléments | ≥ 95% | Navigation clavier |
| AX-04 | Navigation clavier complète | 100% des fonctions | ≥ 90% | Test clavier |
| AX-05 | prefers-reduced-motion | Animations désactivées | 100% | Test paramètre |
| AX-06 | aria-label | 100% des boutons icônes | ≥ 95% | Vérification code |
| AX-07 | Screen reader compatible | Texte alternatif | ≥ 90% | VoiceOver/TalkBack |
| AX-08 | Indicateur FPS non-bloquant | Ne gêne pas la danseur | 100% | Observation |

### 15.9 Critères Historique (HT)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| HT-01 | Sauvegarde session | Après chaque run | 100% | Vérification |
| HT-02 | Chargement historique | < 500ms | < 1s | Chronomètre |
| HT-03 | Suppression session | Fonctionne | 100% | Test |
| HT-04 | Vider historique | Fonctionne | 100% | Test |
| HT-05 | Replay vidéo | Fonctionne | 100% | Test |
| HT-06 | Migration ancien format | Automatique | 100% | Test |
| HT-07 | Filtre par mode | Fonctionne | 100% | Test |
| HT-08 | Courbe progression | Affichée | 100% | Test |
| HT-09 | Miniatures vidéos | Visibles | 100% | Test |
| HT-10 | Détail session complet | Stats + replay | 100% | Test |

### 15.10 Critères Partage (SH)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| SH-01 | Web Share API | Fonctionne | 100% | Test |
| SH-02 | Fichier vidéo joint | Présent | 100% | Test |
| SH-03 | Fallback download | Fonctionne | 100% | Test |
| SH-04 | Carte PNG générée | < 2s | < 3s | Chronomètre |
| SH-05 | Import galerie iOS | Fonctionne | 100% | Test |
| SH-06 | Import galerie Android | Fonctionne | 100% | Test |
| SH-07 | Partage image | Fonctionne | 100% | Test |
| SH-08 | Partage vidéo réseaux sociaux | Fonctionne | 100% | Test |
| SH-09 | PNG stylisée (score + date + mode) | Complet | 100% | Vérification |

### 15.11 Critères Onboarding (OB)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| OB-01 | Affiché au 1er lancement | Oui | 100% | Test |
| OB-02 | Passable | Oui | 100% | Test |
| OB-03 | 3 écrans maximum | Oui | ≤ 3 | Comptage |
| OB-04 | Compris du 1er coup | ≥ 80% | ≥ 60% | Test utilisateur |
| OB-05 | Pas affiché au 2e lancement | Oui | 100% | Test |
| OB-06 | Démonstration détection | Fonctionne | 100% | Test |
| OB-07 | Démonstration calibration | Fonctionne | 100% | Test |
| OB-08 | Démonstration résultat | Fonctionne | 100% | Test |

### 15.12 Critères Compatibilité (CP)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| CP-01 | iOS Safari 16+ | Fonctionne | 100% | Test device |
| CP-02 | Android Chrome 90+ | Fonctionne | 100% | Test device |
| CP-03 | Desktop Chrome | Fonctionne | 100% | Test |
| CP-04 | Desktop Firefox | Fonctionne | 100% | Test |
| CP-05 | Desktop Safari | Fonctionne | 100% | Test |
| CP-06 | Orientation portrait | Fonctionne | 100% | Test |
| CP-07 | HTTPS requis | Message clair si HTTP | 100% | Test HTTP |
| CP-08 | Hors-ligne (modèle local) | Fonctionne | 100% | Test avion |
| CP-09 | PWA installable | Fonctionne | 100% | Test |
| CP-10 | Service worker offline | Fonctionne | 100% | Test |

### 15.13 Critères Rétention (RT)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| RT-01 | Taux de retour J+1 | ≥ 40% | ≥ 25% | Analytics |
| RT-02 | Taux de retour J+7 | ≥ 25% | ≥ 15% | Analytics |
| RT-03 | Taux de retour J+30 | ≥ 15% | ≥ 8% | Analytics |
| RT-04 | Sessions par semaine | ≥ 3 sessions | ≥ 2 sessions | Analytics |
| RT-05 | Durée moyenne session | ≥ 30s | ≥ 20s | Analytics |
| RT-06 | Taux de partage | ≥ 30% des sessions partagées | ≥ 15% | Analytics |
| RT-07 | Taux d'onboarding complété | ≥ 80% | ≥ 60% | Analytics |
| RT-08 | NPS (Net Promoter Score) | ≥ 50 | ≥ 30 | Sondage |
| RT-09 | Notification quotidienne | Reçue | 100% | Test |
| RT-10 | Streak visible | Affiché | 100% | Test |

### 15.14 Critères Gamification (GA)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| GA-01 | Streaks | Compteur de jours | 100% | Test |
| GA-02 | Succès débloqués | Les 16 succès sont implémentés et débloquables | 100% | Check-list |
| GA-03 | Défis du jour | Objectif aléatoire | 100% | Test |
| GA-04 | Niveaux de maîtrise | 3 niveaux | 100% | Test |
| GA-05 | Goals proposés | Suggestion pertinente | 100% | Test |
| GA-06 | Succès visibles historique | Affichés | 100% | Test |
| GA-07 | Animation déblocage succès | Fonctionne | 100% | Test |
| GA-08 | Progression niveaux | Visible | 100% | Test |

### 15.15 Critères Vidéo & Replay (VI)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| VI-01 | Enregistrement continu | Tout le run | 100% | Test |
| VI-02 | Overlay enrichi | Squelettes + compteur + timer | 100% | Test |
| VI-03 | Replay plein écran | Fonctionne | 100% | Test |
| VI-04 | Stockage IndexedDB 5 vidéos | Auto-suppression | 100% | Test |
| VI-05 | Chargement replay | < 1s | < 2s | Chronomètre |
| VI-06 | Export galerie | Fonctionne | 100% | Test |
| VI-07 | Migration vidéos | Ancien → nouveau format | 100% | Test |
| VI-08 | Vidéo + audio synchronisés | Sync correcte | 100% | Test |

### 15.16 Critères Fun Détaillés (FD)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| FD-01 | Points de base par complexité | Fa'arapu 10 / Tête 12 / Bras 15 / Combinaison 25 | Mapping exact | Test unitaire |
| FD-02 | Points Fun enregistrés dans l'historique | Présents dans la session | 100% | Vérification |
| FD-03 | Multiplicateur de cadence appliqué | ×1.0 / ×1.5 / ×2.0 selon vitesse | Mapping exact | Test unitaire |
| FD-04 | Multiplicateur de variété (combo) + bonus de riff | ×1.0 → ×2.5 selon 1-4 types ; riff +5/+10/+20 sur 3s | Mapping exact | Test unitaire |
| FD-05 | Boosts persistants débloqués | ×1.25 (500), ×1.5 (2k), ×2 (6k) cumulés | Déblocage correct | Test cumul |
| FD-06 | Succès débloqués en Fun | Débloquables | 100% | Test usure |

### 15.17 Critères Stats & Tableau de bord (ST)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| ST-01 | Vue d'ensemble | Records + streaks + temps | 100% | Test |
| ST-02 | Courbe progression | 7j / 30j / 90j | 100% | Test |
| ST-03 | Records par mode | Affichés | 100% | Test |
| ST-04 | Records par jour/semaine | Affichés | 100% | Test |
| ST-05 | Succès débloqués (avec %) | Affichés | 100% | Test |
| ST-06 | Export PDF/CSV | Fonctionne | 100% | Test |
| ST-07 | Temps total dansé | Affiché | 100% | Test |
| ST-08 | Moyenne par mode | Affichée | 100% | Test |

### 15.18 Critères Design & Ergonomie (DE)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| DE-01 | Stable skeleton | Header/footer fixes | 100% | Observation |
| DE-02 | Pas de layout shift | 0 px | 0 px | Observation |
| DE-03 | Animations fluides | 60 fps | ≥ 30 fps | DevTools |
| DE-04 | Bouton retour universel | Présent partout | 100% | Test |
| DE-05 | Bouton Stop unique | Flottant uniquement (dock supprimé) | 100% | Vérification |
| DE-06 | Réglages enrichis | Reset + recalibrer | 100% | Test |
| DE-07 | Sélection caméra | Front/back | 100% | Test |
| DE-08 | Mode "Pour toi" | Recommandation | 100% | Test |
| DE-09 | Calibration persistée | localStorage | 100% | Test |
| DE-10 | FPS conditionnel | < 60 uniquement | 100% | Test |

### 15.19 Critères Sauvegarde & Session (SV)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| SV-01 | Sauvegarde session 5s | État sauvegardé | 100% | Test |
| SV-02 | Reprise session | Proposée au retour | 100% | Test |
| SV-03 | Recharge auto mise à jour | Fonctionne | 100% | Test |
| SV-04 | Animation mise à jour | Étoiles + version | 100% | Test |
| SV-05 | Version visible | Splashscreen + réglages | 100% | Test |

### 15.20 Critères Événements saisonniers (EV)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| EV-01 | Packs spéciaux | Défis + succès + effets | 100% | Check-list |
| EV-02 | Disponibilité progressive | Pas tous de suite | 100% | Vérification |
| EV-03 | Heiva pack | Fonctionne | 100% | Test |
| EV-04 | Noël pack | Fonctionne | 100% | Test |
| EV-05 | Halloween pack | Fonctionne | 100% | Test |

### 15.21 Critères PWA & Offline (PW)

| # | Critère | Cible | Seuil | Test |
|---|---|---|---|---|
| PW-01 | manifest.json | Présent | 100% | Vérification |
| PW-02 | Service worker | Fonctionne | 100% | Test |
| PW-03 | Installation écran d'accueil | Fonctionne | 100% | Test |
| PW-04 | Offline complet | Fonctionne | 100% | Test avion |
| PW-05 | Loader splashscreen | Fun et animé | 100% | Test |
| PW-06 | Modèle MediaPipe téléchargé | Chargé au 1er start (cache) | 100% | Test |
| PW-07 | Mise à jour service worker | Force update + reload | 100% | Test |

### 15.22 Niveaux de qualité (grading)

| Grade | Critères PASS | Signification |
|---|---|---|
| **A+** | 155/155 (100%) | Parfait, livrable |
| **A** | 147-154 (95-99%) | Excellent, livrable |
| **B** | 132-146 (85-94%) | Bon, livrable avec réserves |
| **C** | 116-131 (75-85%) | Acceptable, améliorations nécessaires |
| **D** | < 116 (< 75%) | Insuffisant, ne pas livrer |

---


## ANNEXES

### Annexe A : Glossaire

| Terme | Définition |
|---|---|
| **Fa'arapu** | Mouvement de rotation du bassin dans la danse tahitienne |
| **Pa'oti** | Mouvement de ciseaux des jambes (danse masculine) |
| **OneEuro** | Filtre de lissage pour réduire le bruit des détections |
| **Calibration** | Processus d'adaptation des seuils de détection au corps de l'utilisateur |
| **MediaPipe** | Framework Google de détection de pose (squelette 33 points) |
| **Web Audio API** | API JavaScript pour la synthèse et manipulation audio |
| **MediaRecorder** | API JavaScript pour l'enregistrement audio/vidéo |
| **IndexedDB** | Base de données locale du navigateur (pour stockage vidéos) |
| **PWA** | Progressive Web App (installable sur écran d'accueil) |
| **Earcon** | Son bref qui communique une information |

### Annexe B : Limitations connues

| Limitation | Détail |
|---|---|
| Pas de synchronisation entre appareils | Pas de compte |
| Pas de multijoueur | Pas de mode en ligne |
| Pas de galerie communautaire | Sessions privées uniquelles — pas de partage communautaire |
| Pas d'import vidéo | Pas de re-comptage post-session |
| Pas de mode spectateur | Sessions strictement privées |
| Pas de goals personnalisables | Seulement suggestions de l'app |

### Annexe C : Références techniques

| Source | Usage |
|---|---|
| Apple HIG 2025 | Principes de design iOS |
| Material 3 Expressive | Tokens d'animation, spring physics |
| WCAG 2.1 AA | Critères d'accessibilité |
| Web Audio API Spec | Synthèse sonore, earcons |
| MediaPipe Pose Docs | Détection de squelette |
| PWA Best Practices | Installation, offline |


*Mis à jour le 2026-08-29 — commit a38c53b — Ori-Challenge • Paea, Tahiti*
