# FEUILLE DE ROUTE — Ori-Challenge

> Plan de développement complet backend + frontend.
> Ordre : features livrables de bout en bout, pas des couches séparées.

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
| 2.1 | `video.js` | Camera Setup | getUserMedia, facingMode, contraintes 720p |
| 2.2 | `video.js` | Overlay Canvas | Dessin squelette + compteur + timer sur canvas |
| 2.3 | `video.js` | MediaRecorder | Enregistrement canvas + audio |
| 2.4 | `video.js` | Error Handling | cameraError() — messages clairs (HTTPS, permissions) |
| 2.5 | `modes.js` | MediaPipe Setup | Chargement PoseLandmarker, détection 33 points |
| 2.6 | `modes.js` | Calibration | 3 mouvements naturels, amplitude médiane, stockage localStorage |
| 2.7 | `modes.js` | Comptage | OneEuro filter, détection cycles, hit validation, angle ≤ 35° |
| 2.8 | `modes.js` | Challenge Mode | 3 types de tempo de roulement (Sprint / Endurance / Cadence max) × timing au choix 15s/30s/60s, 3 profils vitesse |
| 2.9 | `modes.js` | Scoring | Calcul score, régularité, cadence moyenne/max |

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
| 5.1 | `storage.js` | IndexedDB API | Stockage vidéos (5 dernières sessions), auto-suppression |
| 5.2 | `storage.js` | Session CRUD | Créer session (vidéo + stats), lire sessions, supprimer session |
| 5.3 | `storage.js` | Migration | Migration depuis ancien format si nécessaire |
| 5.4 | `stats.js` | Stats Calculator | Records par mode, courbe progression (7j/30j/90j), streak, régularité moyenne |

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
| 6.1 | `settings.js` | Settings Manager | Sauvegarde/chargement paramètres (son, vidéo, accessibilité) |
| 6.2 | `index.html` + `pwa.js` | Manifest | source unique `manifest.json` lié statiquement dans index.html (nom, icônes, theme, orientation portrait) — pwa.js ne fait que l'enregistrement du SW |
| 6.3 | `pwa.js` | Service Worker | Cache offline, stratégie cache-first, mise à jour |
| 6.4 | `pwa.js` | Installation | Prompt installation écran accueil, détection standalone |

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
Semaine 1 : Feature 1 (Splash + Home) + Feature 2 (Challenge partiel)
  → Storage, Router, State, Splash, Home, Camera, MediaPipe, Calibration

Semaine 2 : Feature 2 (Challenge complet)
  → Comptage, Run, Résultat, Vidéo overlay, Export

Semaine 3 : Feature 3 (Audio + Rythmé)
  → AudioContext, pistes, import, BPM mapping, Configuration Rythmé

Semaine 4 : Feature 4 (Fun + Magique)
  → Fun Mode, points Fun, particules, packs, déclencheurs

Semaine 5 : Feature 5 (Historique + Stats)
  → IndexedDB, Session CRUD, Stats, Succès

Semaine 6 : Feature 6 (Paramètres + PWA)
  → Settings, Manifest, Service Worker, Onboarding, HTTPS guide

Semaine 7 : Polish + Tests
  → Animations, transitions, performance, accessibilité, tests device
```

---

## 📁 STRUCTURE FICHIERS FINALE

```
ori-challenge/
├── index.html              # HTML minimal + chargement modules
├── manifest.json           # PWA manifest
├── sw.js                   # Service Worker
├── styles/
│   ├── design-system.css   # Tokens CSS (palette, typo, spacing)
│   ├── components.css      # Composants UI (boutons, cards, toggles)
│   ├── animations.css      # Animations (score, timer, transitions)
│   └── screens.css         # Styles par écran
├── modules/
│   ├── router.js           # Navigation entre écrans
│   ├── state.js            # État global
│   ├── storage.js          # localStorage + IndexedDB
│   ├── video.js            # Camera, MediaRecorder, overlay
│   ├── audio.js            # AudioContext, playback, BPM mapping
│   ├── modes.js            # MediaPipe, calibration, comptage, scoring
│   ├── magic.js            # Particules, packs, déclencheurs
│   ├── stats.js            # Records, progression, streak
│   ├── settings.js         # Paramètres app
│   └── pwa.js              # Service Worker, installation
├── assets/
│   ├── logo.svg            # Logo animé
│   ├── icons/              # Icônes SVG
│   └── audio/              # Pistes par défaut (Pahu, Ukulélé, Ambiance)
└── docs/
    ├── PLAN-REFONTE.md     # CDC global
    ├── DESIGN-SYSTEM.md    # Design system UI/UX
    ├── TRANSITIONS.md      # Transitions & navigation
    ├── MOTION-DESIGN.md    # Micro-interactions
    ├── ANIMATIONS-TECHNIQUES.md  # Animations GSAP
    ├── EFFETS-VISUELS.md   # Particules & effets
    └── ROADMAP.md          # Ce document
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

*Mis à jour le 2026-08-16 — Ori-Challenge • Paea, Tahiti*
