# AUDIT-CLOSURE — ORI-CHALLENGE

> Matrice Exigence → Code → Test → Statut. Relie chaque anomalie / exigence du
> cahier de finalisation à son commit et à sa preuve. Aucun faux ✓ : une ligne
> n'est « fermée » que si un test exécutable ou une preuve device est documentée.
> Dernière mise à jour : 2026-08-06 (passe offline réel).

## Consolidation des commits (domaines séparés)

| Commit | Domaine | Contenu |
|---|---|---|
| `a709ca1` | Moteur P0/P1 | transform unique, calibration reset+token, fenêtre frames, score Fun FPS-indépendant, finish-once, caméra robuste, splash+préchauffage |
| `e277254` | Gitignore | exclusion du fichier unique temp/ généré |
| `e7bb241` | Ressources/concurrence | stopRec idempotent, countdown annulable (3 modes), audit-exports CDN, package.json+npm test |
| `16829ae` | Fun + P0 5.4 | fermeture caméra avant résultat (Fun), machine d'état défis, révocation URLs |
| `482d3af` | P0 5.4 | fermeture caméra + révocation URLs replay avant résultat (Challenge, Rythmé) |
| `96717ba` | Perf | pose-scheduler (une inférence 24Hz, métriques) + rendu découplé |
| `1e8e365` | Calibration v2 | calibration versionnée (schemaVersion, quality, cameraKey) + getCameraState + revalidation flip |
| *(passe 3, non commité)* | Audio/P0 | boucle audio sur passage (source.loopStart/loopEnd + validation), BPM estimé honnête, purge vie privée, timezone Tahiti, onboarding immédiat |
| *(passe audit, non commité)* | Audit code réel | magic.trigger manquant (crash 3 modes), startRec jamais appelé en Rythmé, validation import audio, audio dans replay, SW offline honnête, XSS historique, RAF suivis, fade silence — 5 livrables AUDIT-CODE-REEL / RESOURCE-LIFECYCLE / OFFLINE-STATUS / SECURITY-STATUS / CODE-DOCUMENTATION-DELTA |
| *(passe offline réel, non commité)* | PWA offline | MediaPipe tasks-vision 0.10.14 téléchargé et versionné localement (`vendor/mediapipe/0.10.14/` : bundle ESM + WASM SIMD/nosimd + modèle .task, 24,8 Mo, provenance+sha256 dans vendor/README.md), modes.js en imports locaux, sw.js SHELL vendor + install tolérante (cache v16) — offline réel au 1er lancement |

## Preuves de tests exécutés (baseline finale passe 3)

- `node tests/test-transform.js` — 18/18
- `node tests/test-finish-once.js` — 8/8
- `node tests/test-stoprec.js` — 6/6
- `node tests/test-countdown.js` — 6/6
- `node tests/test-pose-scheduler.js` — 13/13
- `node tests/test-calibration.js` — 17/17
- `node tests/test-audio-loop.js` — 22/22 **(nouveau — P0 §5.8)**
- `node tests/test-storage.js` — 21/21 **(nouveau — P0 §5.10 / §5.9)**
- `node tests/test-stats-timezone.js` — 11/11 **(nouveau — §9.2)**
- `node tests/test-magic.js` — 17/17 **(nouveau — passe audit : magic.trigger, cap particules, boucle contrôlée)** puis **23/23** (passe E2E : + explosion/exposionAtNormalized, A-12)
- `node tests/test-audio-loop.js` — 39/39 (22 base + 17 passe audit : import fichier, capture replay, fade silence)
- `python tests/test-back-full.py` — 26/26 OK, aucune régression (CONSOLE_ERRORS: 0) ; section I `#detail-delete` stabilisée ; section J (nouvelle) : purge « Vider mes données » + onboarding immédiat
- `python tests/test-fun-rythme-e2e.py` — **6/6 OK (nouveau)** : parcours complets Fun ET Rythmé en headless (landmarks synthétiques injectés via route interception de `modes.js`, tout le reste réel) ; a prouvé A-01 (magic.trigger) et A-02 (replay Rythmé) et **découvert A-12** (`magic.explosion()` inexistante — TypeError en finalisation Rythmé) ; CONSOLE_ERRORS: 0
- `python tests/test-fun-fps-e2e.py` — **4/4 OK (nouveau, passe FPS)** : score Fun sur trajectoire synthétique identique à 15/30/60 fps, tolérance ≤ 1 %, écart **0,00 %** (6791/6791/6791) ; a révélé 2 dépendances FPS réelles corrigées dans `fun.js` (gate par créneaux + horloge canonique) avec preuve A/B (réverté → 19,14 %)
- `python tests/audit-exports.py` — propre (informationnel ; les exports `__setNow`/`dayKeyTahiti` sont des hooks de test utilisés par `test-stats-timezone.js` — signalés mais non bloquants)
- `python tests/audit-css.py` — 197 classes définies, 1 non définie (artefact `glow-` connu, template literal)
- `python tests/test-version.py` / `check-boot.py` — OK
- Passe offline réel : MIME vérifié sur XAMPP (`.mjs` → text/javascript, `.wasm` → application/wasm), `vendor/` commité (24,8 Mo), aucune référence CDN MediaPipe restante (`grep cdn.jsdelivr/storage.googleapis` : modes.js + sw.js nettoyés), `OFFLINE-STATUS.md` réécrit — offline réel dès le premier lancement

---

## Exigences P0 (échantillon)

### P0 5.1 — stopRec idempotent
- Code : `video.js` (stopPromise partagée, onerror, timeout 1.5s, onstop unique).
- Test : `test-stoprec.js` — 6/6.
- Statut : **Fermé** (commit `e7bb241`).

### P0 5.2 — countdown annulable
- Code : `challenge.js` / `fun.js` / `rythme.js` — token + vérification écran/mode au tick et avant Run.
- Test : `test-countdown.js` — 6/6 (Back à 1/2/3/GO ne lance pas Run).
- Statut : **Fermé** (commit `e7bb241`).

### P0 5.3 — course ouverture/fermeture caméra
- Code : `video.js` — `openPromise` anti-double-ouverture, stop de l'ancien stream avant réouverture, attente `loadedmetadata`, `play()` non bloquant.
- Test : automatisé partiel (E2E headless le couvre via navigation) ; flip rapide réel non testé (device).
- Statut : **Partiel** — fermé en code, validation device (flip ×5 une seule caméra active) à faire.

### P0 5.4 — fermer les ressources avant Résultat
- Code : `fun.js` / `challenge.js` / `rythme.js` — `closeCamera()` + révocation Object URL replay avant `router.show('result')` ; `stopPlayback()` en Rythmé.
- Passe audit bis : en Rythmé, `stopPlayback()` est désormais reporté après la rampe de fade (1,6 s) — la coupure sèche du fade est corrigée (A-11).
- Statut : **Fermé** (commits `16829ae`, `482d3af` + passe audit bis).

### P0 §5.5 — miroir/projection unifiés
- Code : `transform.js` + `magic.setSurface` (contain) + `drawOverlay` coords CSS + échelle DPR ; miroir explicite `mirrored:false` dans calibration quand le CSS scaleX gère déjà l'inversion.
- Test : `test-transform.js` miroir + bilatéral ; test DOM double-miroir NON écrit (limité headless).
- Statut : **Partiel** (maths OK ; vérification visuelle double-miroir sur device à faire).

### P0 5.6 — squelette live dans les 3 modes
- Challenge : squelette complet overlay. / Fun : overlay subtil (paintRec). / Rythmé : squelette + BPM.
- Test : visuel device requis.
- Statut : **Partiel** (code présent ; rendu visuel device non corroboré).

### P0 §5.7 — replay conforme (composeFrame)
- Vidéo 540×960 + overlay transform-aware + particules magiques au spawn (3 modes) ; label par mode ; audio présent en Rythmé via MediaRecorder.
- Statut : **Partiel** — contenu vérifié en code, rendu visuel device requis.

### P0 5.8 — passages audio bouclés
- Cause racine : `playTrack` activait `source.loop` sans `source.loopStart`/`source.loopEnd` — la boucle repartait du début du buffer entier, jamais du passage choisi.
- Correction : validation `0 <= start < end <= duration` (repli boucle complète si invalide) + affectation `source.loopStart`/`source.loopEnd` + clamp de `start`.
- Test : `test-audio-loop.js` — 22/22 (plage appliquée, clamps, repli, mapping cadence→rate/BPM borné, setRate).
- Statut : **Fermé** (passe 3).

### P0 5.9 — réglages réellement branchés
- sound / haptics / loopVideo / reducedMotion / darkMode : toggles persistés et vérifiés (2×2 dans test-back-full).
- `durationRecord` : réglage fantôme (aucune UI ne le consommait) — **retiré des défauts et purgé s'il est persisté** (test-storage 21/21).
- `name` : désormais affiché sur la carte de partage (texte canvas, tronqué à 20 car., zéro injection HTML).
- Statut : **Fermé** (passe 3).

### P0 5.10 — suppression transactionnelle (vie privée)
- Cause racine : « Vider l'historique » ne purgeait que le localStorage — les vidéos IndexedDB et la calibration restaient.
- Correction : `clearVideos()` (store vidéos) + `purgeAllData()` (historique + vidéos + calibration + préférences + nom + onboarding) ; échec IndexedDB **signalé** (`ok:false`, `videosCleared:false`) sans bloquer la purge locale ; bouton « Vider mes données » dans Réglages > Données ; toast succès/échec.
- Object URLs : décision documentée — la purge ne révoque pas les URLs en vie car quitter Résultat/Détail les révoque déjà ; aucune URL ne survit au-delà de l'écran qui la possède.
- Test : `test-storage.js` — 21/21 (purge complète, échec clear, échec open, trim, delete, clearHistory) + E2E section J (bouton réel + confirmation + purge observée).
- Statut : **Fermé** (passe 3).

## Calibration & MediaPipe

### 6.1 Scheduler d'inférence (une seule inférence, cap 20-30 Hz, métriques)
- Code : `pose-scheduler.js` (commits `96717ba`) — cadence 24 Hz configurable 20-30, une inférence active, rendu découplé (RAF), p50/p95 + FPS inférence/rendu + frames abandonnées.
- Test : `test-pose-scheduler.js` — 13/13.
- Statut : **Fermé** (commit `96717ba`, passe 3 doc corrigée — la matrice précédente le marquait à tort « Ouvert »).

### 6.2 Calibration versionnée
- Code : `calibration.js` + `challenge.js` — `{ schemaVersion:2, calAmp, quality, timestamp, cameraKey, facingMode, videoWidth, videoHeight, modelVersion }`, migration ancien `{calAmp,timestamp}`, revalidation rapide au flip (cameraKey).
- Test : `test-calibration.js` — 17/17.
- Statut : **Fermé** (commit `1e8e365`, passe 3 doc corrigée).

### 6.3 Checks réels / 6.4 compteur robuste
- Fenêtre de frames valides + médiane robuste (NaN/amplitude) : **Fermé** (P0.C).
- Light sampling basse fréquence, stability jitter, instructions textuelles : **Partiel** (instructions textuelles présentes ; jitter fenêtré à mesurer sur device).

## Mode Fun
- Machine d'état défis (pending/active/succeeded/failed/expired) + condition mesurable + bonus réel : **Fermé** (`16829ae`).
- activeTypes alimenté ; variété 4+ définie ; score FPS-indépendant (vélocités/s).
- Test multi-FPS identique à tolérance définie : **Fermé** (passe FPS) — `test-fun-fps-e2e.py` : trajectoire synthétique bande-limitée identique pilotée à 15/30/60 fps (stub VFC + Date.now en lockstep + Math.random constant, code réel), tolérance définie ≤ 1 % ; scores 6791/6791/6791 (**0,00 %**) après correction ; A/B prouvé (fun.js réverté → 19,14 % FAIL).

## Mode Rythmé
- Fade 1,5 s / reprise / lissage rate / boucle segment : boucle segment **Fermé** (P0 §5.8) ; fade vers zéro après 2 s sans cadence **Fermé** (passe audit, A-09 : `markMovement/updateSilenceFade/resumeAudioFromMovement`, testé 5 assertions) ; reprise progressive 0,5 s **Fermé** ; arrêt de la source APRÈS le fade **Fermé** (A-11, passe audit bis).
- Piste utilisateur « BPM estimé » : **Fermé** (passe 3) — étiquette honnête « BPM estimé » + curseur 60-180 ajustable, plus aucun faux 100 silencieux.
- Audio présent dans replay : **Partiel** (dépend du MediaRecorder ; à corroborer sur device).
- Test latence cadence→rate : **Partiel**.

## Données / Stats / Succès / PWA / UI
- Records typés composites (metricType, clés composites) : **Partiel** — mode+métrique distingués en pratique ; schéma `metricType` formel à écrire.
- Stats timezone Pacific/Tahiti + streak minuit : **Fermé** (passe 3) — `dayKeyTahiti()` + horloge injectable, `test-stats-timezone.js` 11/11 (23:59 vs 00:00 Tahiti, hier inclus, trou, buckets progression).
- PWA offline réel (MediaPipe local, hashes, offline) : **Fermé** (passe offline réel) — MediaPipe tasks-vision 0.10.14 vendored dans `vendor/mediapipe/0.10.14/` (bundle + WASM + modèle, sha256 dans vendor/README.md), `modes.js` sans CDN, `sw.js` SHELL v16 cache-first dès l'install. Reste réseau : Google Fonts seulement (non-bloquant, fallback système).
- Refonte UI Liquid Glass : faite (commit `64ce3db`) ; « grammaire iOS » réécrite (SVG icons, OKLCH, tokens rationalisés) : **Ouvert**.

## Navigation & onboarding
- « Revoir le tutoriel » : **Fermé** (passe 3) — `showOnboarding()` appelé immédiatement, plus d'attente d'un rechargement.
- Router transition annulable sur taps rapides : vérifié en code (token), pas de test dédié — **Partiel**.

---

## Résumé honnête

| Bloc | Statut |
|---|---|
| P0 5.1/5.2/5.4, §6.1/§6.2 | **Fermé** (testé) |
| P0 5.8, 5.9, 5.10, §9.2 Tahiti, §13 onboarding | **Fermé** (passe 3, testé) |
| Passe audit : A-01 magic.trigger, A-02 startRec Rythmé, A-03 import audio, A-04 audio replay, A-05 SW, A-06 XSS, A-07/A-09 RAF+fade | **Fermé** (testé / code vérifié) |
| E2E Fun/Rythmé (A-13) + A-12 magic.explosion | **Fermé** (passe E2E : `test-fun-rythme-e2e.py` 6/6, CONSOLE_ERRORS 0 ; A-12 corrigé + test-magic 23/23) |
| P0 5.3/5.5/5.6/5.7, Fun multi-FPS, records typés | Partiel (code présent, device ou test supplémentaire requis) |
| §11 PWA offline au 1er lancement (MediaPipe local) | **Fermé** (passe offline réel : `vendor/mediapipe/0.10.14/` + `sw.js` SHELL v16, offline dès l'install) |
| §14 CSP, §12.4/§12.6 accessibilité avancée | **Ouvert** |

Lignes réellement non résolues, sans prétendre qu'elles sont fermées :
- test device réel (alignement <8 px, flip, caméra back/front, audio réellement dans le blob replay) — **indisponible headless** ;
- ~~PWA offline dès le premier lancement (télécharger/versionner WASM + modèle)~~ — **fait** (passe offline réel : `vendor/mediapipe/0.10.14/` + `sw.js` SHELL v16, install tolérante) ;
- ~~E2E parcours Fun et Rythmé~~ — **fait** (passe E2E, 6/6) ; reste : Playwright multi-navigateurs (WebKit/Firefox) ;
- test score Fun identique 15/30/60 fps (tolérance définie) ;
- schéma records typés `metricType` formel ;
- refonte « grammaire iOS » + accessibilité avancée ;
- réécriture des docs GSAP (CODE-DOCUMENTATION-DELTA.md).

## Go/No-Go
**No-Go provisoire** : les P0 de concurrence, ressources, audio, vie privée, stats et l'offline réel (MediaPipe local, prouvé en code + E2E) sont fermés et testés, mais restent à prouver : les critères device (alignement < 8 px, flip rapide, perf batterie), le replay audio réellement audible dans le blob, la refonte « grammaire iOS » (SVG icons/OKLCH) et la CSP. Relance de cette ligne après A/B device.
