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
| `6843ea6`+`82ebee6`+`7ca887e` | Audio/P0/P3 | boucle audio sur passage (source.loopStart/loopEnd + validation), BPM estimé honnête, purge vie privée, timezone Tahiti, onboarding immédiat — E2E 26/26 anti-flake |
| `ff44e41`+`57e9434`+`9c709d2` | Audit code réel | magic.trigger manquant (crash 3 modes), startRec jamais appelé en Rythmé, validation import audio, audio dans replay, SW offline honnête, XSS historique, RAF suivis, fade silence — 5 livrables AUDIT-CODE-REEL / RESOURCE-LIFECYCLE / OFFLINE-STATUS / SECURITY-STATUS / CODE-DOCUMENTATION-DELTA |
| `8052827`+`f87a3f8` | E2E Fun/Rythmé | parcours headless des 2 modes (landmarks synthétiques, console stricte) 6/6 — a découvert A-12 (magic.explosion) ; anti-flake partage vidéo x3 |
| `88027aa` | Fun FPS | score Fun indépendant du FPS (gate créneaux + horloge canonique), preuve A/B (réverté 19,14 % → corrigé 0,00 %), `test-fun-fps-e2e.py` 4/4 |
| `72d9b1d`+`cb07e4f` | PWA offline | MediaPipe tasks-vision 0.10.14 téléchargé et versionné localement (`vendor/mediapipe/0.10.14/` : bundle ESM + WASM SIMD/nosimd + modèle .task, 24,8 Mo, provenance+sha256 dans vendor/README.md), modes.js en imports locaux (import.meta.url), sw.js SHELL vendor + install tolérante (cache v16) — offline réel au 1er lancement |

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
- Records typés composites (metricType, clés composites) : **Ouvert** — `getRecord(mode)`/`records()` (storage.js/stats.js) comparent le `score` brut **par mode uniquement** : pas de `metricType` ni de clés composites (`challenge:tempo:duration:speed:metric`, `fun:duration:points`, `rythme:duration:track:count`), et la comparaison interdite par le §9.1 « 15 s vs 60 s sans normalisation » existe toujours (le 60 s endurance bat toujours le 15 s sprint). Schéma formel à écrire + test associé.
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
| P0 5.3/5.5/5.6/5.7, Fun multi-FPS | Partiel (code présent, device requis) — Fun multi-FPS : **Fermé** (passe FPS, 0,00 %) |
| §11 PWA offline au 1er lancement (MediaPipe local) | **Fermé** (passe offline réel : `vendor/mediapipe/0.10.14/` + `sw.js` SHELL v16, offline dès l'install ; mode avion device à confirmer) |
| §9.1 records typés `metricType`, §14 CSP, §12.4/§12.6 accessibilité avancée, test fuite 10 cycles | **Ouvert** |

Lignes réellement non résolues, sans prétendre qu'elles sont fermées :
- test device réel (alignement <8 px, flip, caméra back/front, audio réellement dans le blob replay) — **indisponible headless** ;
- ~~PWA offline dès le premier lancement (télécharger/versionner WASM + modèle)~~ — **fait** (passe offline réel : `vendor/mediapipe/0.10.14/` + `sw.js` SHELL v16, install tolérante) ;
- ~~E2E parcours Fun et Rythmé~~ — **fait** (passe E2E, 6/6) ; reste : Playwright multi-navigateurs (WebKit/Firefox) ;
- ~~test score Fun identique 15/30/60 fps (tolérance définie)~~ — **fait** (passe FPS : écart 0,00 %) ;
- schéma records typés `metricType` formel + test (actuellement `getRecord` mode-only, comparaison 15 s/60 s non normalisée) ;
- test fuite (10 navigations, zéro piste/RAF/timer/ObjectURL orphelin) — à écrire ;
- axe WCAG automatisé (critère §16.15) ;
- refonte « grammaire iOS » + accessibilité avancée ;
- réécriture des docs GSAP (CODE-DOCUMENTATION-DELTA.md).

## Matrice des critères d'acceptation (§16 — recalculée 2026-08-06)

> Chaque critère mesurable du cahier, avec statut honnête et preuve. Aucun faux ✓ :
> « Fermé » = test exécutable vert ; « Partiel » = code vérifié mais preuve device/tactile
> manquante ; « Ouvert » = pas implémenté ou pas testé.

| # | Critère (§16) | Statut | Preuve / limite |
|---|---|---|---|
| 1 | Zéro run démarré après Back pendant le countdown | **Fermé** | `test-countdown.js` 6/6 (Back à 3/2/1/GO ne lance pas Run, 3 modes) |
| 2 | Zéro track caméra actif hors Calibration/Run | **Fermé (code)** | `closeCamera()` sur tous les chemins de sortie (29 appels : back, finish, résultat, erreur — challenge/fun/rythme) ; E2E 26/26 sans piste résiduelle ; flip rapide ×5 une seule caméra → **device** |
| 3 | Zéro promesse stopRec pendante après 2 s | **Fermé** | `test-stoprec.js` 6/6 (double Stop, timer+Stop, Back+Stop, recorder inactif, onerror, timeout 1,5 s) |
| 4 | Une seule session et une seule vidéo par run | **Fermé** | `test-finish-once.js` 8/8 (fin auto unique, Stop double, course timer/Stop → 1 sauvegarde) |
| 5 | Alignement squelette/emojis < 8 px sur mires | **Partiel** | `test-transform.js` 18/18 (contain/cover/offsets/DPR/miroir) ; rendu visuel sur mire → **device requis** |
| 6 | Miroir correct front/back | **Partiel** | transform unifié + `mirrored` documenté (test-transform bilatéral) ; double-miroir réel → **device requis** |
| 7 | Replay Fun contient effets ; replay Rythmé contient musique | **Partiel** | E2E : replay visible + session enregistrée (A-02), particules au spawn en code (A-12 fermé) ; audio **audible** dans le blob → **device requis** |
| 8 | Passage audio boucle exactement dans la plage | **Fermé** | `test-audio-loop.js` 39/39 (loopStart/loopEnd, clamps, repli, validation 0≤start<end≤durée) |
| 9 | Score Fun stable à tolérance définie entre 15/30/60 fps | **Fermé** | `test-fun-fps-e2e.py` 4/4 — écart **0,00 %** ≤ 1 % (6791/6791/6791), trajectoire bande-limitée, preuve A/B |
| 10 | Aucune comparaison de métriques incompatibles | **Ouvert** | `getRecord`/`records` par mode uniquement, sans `metricType` ni normalisation durée (voir §9.1 — schéma à écrire + test) |
| 11 | Tous les toggles modifient réellement le comportement | **Fermé** | P0 5.9 : sound/haptics/loop/reducedMotion/darkMode persistés + vérifiés (E2E 2×2) ; `durationRecord` fantôme retiré |
| 12 | Zéro Object URL / RAF / VFC / timer / source audio / stream orphelin après 10 cycles | **Partiel** | code : `revokeObjectURL` sur tous les chemins (replay 3 modes, share, CSV), RAF suivis (scheduleOverlayDraw, magic loop), stopPlayback après fade, stopRec idempotent ; **pas de test fuite 10 cycles** — à écrire (headless : boucle de navigation + inventaire) |
| 13 | Aucune erreur console dans les parcours E2E | **Fermé** | CONSOLE_ERRORS 0 sur les 3 E2E (back-full 26/26, fun-rythmé 6/6, fun-fps 4/4) + boot/version |
| 14 | Offline complet après première installation | **Fermé (code)** | passe offline réel : MediaPipe vendored + SW SHELL v16 cache-first dès l'install (24,8 Mo), MIME vérifiés, `npm test` vert ; mode avion device → **device requis** (protocole OFFLINE-STATUS.md) |
| 15 | WCAG AA, touch targets 44 px, zoom 200 % | **Ouvert** | axe non intégré ; `audit-css.py` (structure) mais pas d'audit WCAG automatisé ; zoom/lecteurs d'écran → device |
| 16 | UI caméra maintient un FPS de rendu acceptable (blur réduit) | **Ouvert** | non mesuré sur device ; budget verre ≤ 2 surfaces documenté mais non instrumenté |

## Go/No-Go
**No-Go provisoire** (matrice §16 : 8/16 Fermés, 3 Partiels code-ok, 5 Ouverts) : les critères automatisables (1-4, 8, 9, 11, 13) et l'offline en code (14) sont fermés ; restent à prouver sur device (5, 6, 7, 14) et à implémenter (10 records typés, 12 test fuite, 15 accessibilité WCAG, 16 perf rendu). Relance de cette ligne après device + fermeture des 4 Ouverts.
