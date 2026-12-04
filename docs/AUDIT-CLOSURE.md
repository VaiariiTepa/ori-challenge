# AUDIT-CLOSURE — ORI-CHALLENGE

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


> Matrice Exigence → Code → Test → Statut. Relie chaque anomalie / exigence du
> cahier de finalisation à son commit et à sa preuve. Aucun faux ✓ : une ligne
> n'est « fermée » que si un test exécutable ou une preuve device est documentée.
> Dernière mise à jour : 2026-08-15 (passe 5 : §14 CSP posée et validée E2E,
> axe-core vendored + arbre AX dans audit-a11y 9/9, refonte « grammaire iOS »
> et docs GSAP réécrites sur l'état réel — CSS keyframes + Canvas 2D/RAF,
> aucun GSAP).
>
> Mise à jour d'implémentation : cache Service Worker courant `v25`, overlay
> caméra responsive, pause explicite en arrière-plan, purge des préférences
> caméra, audit A11Y des overlays et tests responsive ajoutés. Les mentions
> les anciennes versions de cache mentionnées dans l'historique sont
> remplacées par la version runtime actuelle `v25`.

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
| `72d9b1d`+`cb07e4f` | PWA offline | MediaPipe tasks-vision 0.10.14 téléchargé et versionné localement (`vendor/mediapipe/0.10.14/` : bundle ESM + WASM SIMD/nosimd + modèle .task, 24,8 Mo, provenance+sha256 dans vendor/README.md), modes.js en imports locaux (import.meta.url), sw.js SHELL vendor + install tolérante (cache v25) — offline réel au 1er lancement |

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
- Records typés composites (metricType, clés composites) : **Fermé** (passe 4) — `metricKeyOf(session)` construit les clés composites (`challenge:tempo:duration:speed:metric`, `fun:duration:points`, `rythme:duration:count` — le track rythmé est documenté comme contexte musical, pas une métrique), `saveSession` les stocke, `getRecord(mode, key)` ne compare QUE dans la clé, `defaultMetricKey` pour l'affichage Home/stats. La comparaison interdite §9.1 « 15 s vs 60 s » est éliminée : un 60 s endurance ne bat plus le 15 s sprint (prouvé par `test-records-metric.js` 29/29 : sprint 40 vs endurance 120 → records séparés, count vs peak séparés, legacy sans tempo → clé `legacy` sans attribution inventée, migration avec métadonnées dérivée dans la bonne clé). UI branchée : carte Home + configs 3 modes + isRecord + explosion finale ∝ score/record de la clé du run.
- Stats timezone Pacific/Tahiti + streak minuit : **Fermé** (passe 3) — `dayKeyTahiti()` + horloge injectable, `test-stats-timezone.js` 11/11 (23:59 vs 00:00 Tahiti, hier inclus, trou, buckets progression).
- PWA offline réel (MediaPipe local, hashes, offline) : **Fermé** (passe offline réel) — MediaPipe tasks-vision 0.10.14 vendored dans `vendor/mediapipe/0.10.14/` (bundle + WASM + modèle, sha256 dans vendor/README.md), `modes.js` sans CDN, `sw.js` SHELL v25 cache-first dès l'install. Reste réseau de contenu : Google Fonts (non-bloquant, fallback système). La documentation MediaPipe signale aussi une télémétrie potentielle d'utilisation/performance, sans envoi des images/vidéos traitées par l'app.
- Refonte UI Liquid Glass : faite (commit `64ce3db`) ; « grammaire iOS » réécrite (SVG icons, tokens rationalisés, morphing clip-path) : **Fermé** (passe 5) — DESIGN-SYSTEM.md + ANIMATIONS-TECHNIQUES.md décrivent l'état réel ; reste zoom natif device (§12.6) ; lecteurs d'écran réels : non prévu (décision produit 2026-08-15).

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
| §11 PWA offline au 1er lancement (MediaPipe local) | **Fermé** (passe offline réel : `vendor/mediapipe/0.10.14/` + `sw.js` SHELL v25, offline dès l'install ; mode avion device à confirmer) |
| §9.1 records typés `metricType`, §16.12 test fuite 10 cycles, §16.15 WCAG automatisé, §16.16 perf rendu instrumentée | **Fermé** (passe 4 — voir matrice §16) |
| §14 CSP | **Fermé** (passe 5) — meta CSP posée dans index.html (recensement exhaustif : ESM 'self', 'wasm-unsafe-eval' MediaPipe local, style-src-attr 'unsafe-inline' limité aux attributs style + Google Fonts, blob: media/img, connect-src 'self', worker/manifest 'self', object-src 'none') ; validée par `test-back-full.py` 26/26 avec 2 runs RÉELS MediaPipe + replays blob: — CONSOLE_ERRORS 0 (voir SECURITY-STATUS.md) |
| §12.4/§12.6 accessibilité avancée | **Partiel** — axe-core v4.10.2 vendored (`tests/vendor/axe-core/`, sha256 b511cd9d…) intégré à `audit-a11y.py` volet C (zéro violation WCAG A/AA sur 6 écrans, a révélé et corrigé user-scalable=no → WCAG 1.4.4 + 5 toggles sans nom) + arbre d'accessibilité CDP (proxy lecteur d'écran, tout interactif a un nom) — audit 9/9 ; lecteurs d'écran réels → **non prévu (décision produit 2026-08-15)** ; zoom natif → device |

Lignes réellement non résolues, sans prétendre qu'elles sont fermées :
- test device réel (alignement <8 px, flip, caméra back/front, audio réellement dans le blob replay) — **indisponible headless** ;
- ~~PWA offline dès le premier lancement (télécharger/versionner WASM + modèle)~~ — **fait** (passe offline réel : `vendor/mediapipe/0.10.14/` + `sw.js` SHELL v25, install tolérante) ;
- ~~E2E parcours Fun et Rythmé~~ — **fait** (passe E2E, 6/6) ; reste : Playwright multi-navigateurs (WebKit/Firefox) ;
- ~~test score Fun identique 15/30/60 fps (tolérance définie)~~ — **fait** (passe FPS : écart 0,00 %) ;
- ~~schéma records typés `metricType` formel + test~~ — **fait** (passe 4 : `metricKeyOf` + `getRecord(mode,key)` + `test-records-metric.js` 29/29, 15 s/60 s et count/peak séparés) ;
- ~~test fuite (10 navigations, zéro piste/RAF/timer/ObjectURL orphelin)~~ — **fait** (passe 4 : `test-leak-cycles.py` 12/12 — a DÉCOUVERT une vraie fuite ObjectURL replay au clic `result-home`/`result-retry` (la révocation n'existait que sur le back matériel), corrigée par `releaseReplay`/`releaseFunReplay`/`releaseRythmeReplay` sur les 3 modes) ;
- ~~audit WCAG automatisé (critère §16.15)~~ — **fait** (passe 4 : `audit-a11y.py` 7/7 — a révélé et corrigé : token `--accent-text` dédié (--primary texte = 4,2:1 < AA), gradient CTA assombri (blanc sur #FB7185 = 2,7:1), hitbox toggle et `.onb-skip` ≥ 44 px) ; passe 5 : **axe-core v4.10.2 vendored** (tests/vendor/axe-core/, sha256 b511cd9d…) intégré au volet C runtime (zéro violation WCAG A/AA sur home/config/fun-config/rythme-config/settings/stats — a révélé et corrigé `user-scalable=no` → WCAG 1.4.4 zoom 200 % et 5 toggles de réglages sans nom accessible) + **arbre d'accessibilité CDP** (proxy lecteur d'écran : tout élément interactif a un nom) — audit 9/9 ; reste lecteurs d'écran réels et zoom natif sur device ;
- ~~refonte « grammaire iOS » + accessibilité avancée~~ — **fait** (passe 5) : docs design/motion alignées sur l'état réel (tokens, morphing clip-path, SVG/OKLCH) ; partie device (zoom natif, lecteurs) → protocole §12.6 ;
- ~~réécriture des docs GSAP (CODE-DOCUMENTATION-DELTA.md)~~ — **fait** (passe 5) : ANIMATIONS-TECHNIQUES / MOTION-DESIGN / TRANSITIONS / EFFETS-VISUELS réécrits sans GSAP (CSS keyframes + Canvas 2D/RAF, 18+ keyframes réels documentés), DESIGN-SYSTEM corrigé (splash ~800 ms, pas de boutons ±, 15 succès +1 spécial) ; CODE-DOCUMENTATION-DELTA.md mis à jour.

## Matrice des critères d'acceptation (§16 — recalculée 2026-08-06)

> Chaque critère mesurable du cahier, avec statut honnête et preuve. Aucun faux ✓ :
> « Fermé » = test exécutable vert ; « Partiel » = code vérifié mais preuve device/tactile
> manquante ; « Ouvert » = pas implémenté ou pas testé.

| # | Critère (§16) | Statut | Preuve / limite |
|---|---|---|---|
| 1 | Zéro run démarré après Back pendant le countdown | **Fermé** | `test-countdown.js` 6/6 (Back à 3/2/1/GO ne lance pas Run, 3 modes) |
| 2 | Zéro track caméra actif hors Calibration/Run | **Fermé (code)** | `closeCamera()` sur tous les chemins de sortie (29 appels : back, finish, résultat, erreur — challenge/fun/rythme) ; E2E 26/26 sans piste résiduelle ; flip rapide ×5 une seule caméra → vérifié avec le critère 6 ([protocole](#protocole-device--les-4-critères-restants-matrice-16--5-6-7-14)) |
| 3 | Zéro promesse stopRec pendante après 2 s | **Fermé** | `test-stoprec.js` 6/6 (double Stop, timer+Stop, Back+Stop, recorder inactif, onerror, timeout 1,5 s) |
| 4 | Une seule session et une seule vidéo par run | **Fermé** | `test-finish-once.js` 8/8 (fin auto unique, Stop double, course timer/Stop → 1 sauvegarde) |
| 5 | Alignement squelette/emojis < 8 px sur mires | **Partiel** | `test-transform.js` 18/18 (contain/cover/offsets/DPR/miroir) ; rendu visuel sur mire → **device requis** ([protocole §16.5](#protocole-device--les-4-critères-restants-matrice-16--5-6-7-14)) |
| 6 | Miroir correct front/back | **Partiel** | transform unifié + `mirrored` documenté (test-transform bilatéral) ; double-miroir réel → **device requis** ([protocole §16.6](#protocole-device--les-4-critères-restants-matrice-16--5-6-7-14)) |
| 7 | Replay Fun contient effets ; replay Rythmé contient musique | **Partiel** | E2E : replay visible + session enregistrée (A-02), particules au spawn en code (A-12 fermé) ; audio **audible** dans le blob → **device requis** ([protocole §16.7](#protocole-device--les-4-critères-restants-matrice-16--5-6-7-14)) |
| 8 | Passage audio boucle exactement dans la plage | **Fermé** | `test-audio-loop.js` 39/39 (loopStart/loopEnd, clamps, repli, validation 0≤start<end≤durée) |
| 9 | Score Fun stable à tolérance définie entre 15/30/60 fps | **Fermé** | `test-fun-fps-e2e.py` 4/4 — écart **0,00 %** ≤ 1 % (6791/6791/6791), trajectoire bande-limitée, preuve A/B |
| 10 | Aucune comparaison de métriques incompatibles | **Fermé** | `metricKeyOf`/`getRecord(mode,key)` : comparaison stricte dans la clé composite (`challenge:tempo:duration:speed:metric`, `fun:duration:points`, `rythme:duration:count`) ; `test-records-metric.js` 29/29 (sprint 40 ≠ endurance 120, count ≠ peak, legacy sans tempo → clé `legacy` non attribuée, isRecord 15 s cohérent) ; UI branchée (Home, configs, résultat, explosion finale) |
| 11 | Tous les toggles modifient réellement le comportement | **Fermé** | P0 5.9 : sound/haptics/loop/reducedMotion/darkMode persistés + vérifiés (E2E 2×2) ; `durationRecord` fantôme retiré |
| 12 | Zéro Object URL / RAF / VFC / timer / source audio / stream orphelin après 10 cycles | **Fermé** | `test-leak-cycles.py` 12/12 — instrumentation des API avant chargement (RAF, rVFC, timers, ObjectURL, tracks caméra, AudioBufferSourceNode) + 10 cycles complets (config → countdown → run → stop → résultat → home, 3 modes) ; chaque cycle retombe à zéro sur les 6 compteurs. Le test a DÉCOUVERT une fuite réelle : l'Object URL du replay n'était révoquée que sur le back matériel (pas au clic `result-home`/`result-retry`) → corrigée (`releaseReplay`/`releaseFunReplay`/`releaseRythmeReplay` sur les 3 modes) |
| 13 | Aucune erreur console dans les parcours E2E | **Fermé** | CONSOLE_ERRORS 0 sur les 3 E2E (back-full 26/26, fun-rythmé 6/6, fun-fps 4/4) + boot/version |
| 14 | Offline complet après première installation | **Fermé (code)** | passe offline réel : MediaPipe vendored + SW SHELL v25 cache-first dès l'install (24,8 Mo), MIME vérifiés, `npm test` vert ; mode avion device → **device requis** ([protocole §16.14](#protocole-device--les-4-critères-restants-matrice-16--5-6-7-14) + OFFLINE-STATUS.md) |
| 15 | WCAG AA, touch targets 44 px, zoom 200 % | **Fermé (automatisé)** | `audit-a11y.py` 7/7 : statique (focus-visible visible, reduced-motion, aria sur icônes, contrastes tokens AA réels — luminance WCAG, 2 thèmes) + runtime (touch targets ≥ 44 px **effectifs** — zone union élément+pseudo — sur home/configs/settings/stats ; zoom 200 % sans débordement). Corrigé : `--accent-text` dédié (--primary texte = 4,2:1), gradient CTA (blanc sur #FB7185 = 2,7:1), hitbox toggle + `.onb-skip` ≥ 44 px. Reste device : axe-core, lecteurs d'écran, zoom natif |
| 16 | UI caméra maintient un FPS de rendu acceptable (blur réduit) | **Fermé (instrumenté headless)** | `test-perf-render.py` PASS : scheduler réel exposé par seam, latence d'inférence simulée réaliste 20-32 ms sur le cycle scheduler complet (canInfer→recordDuration→endInference) ; budget p95 31,8 ms ≤ 42 ms (1/24 s) respecté pendant 6 s de run, inférence active sans course, rendu qui ticke, UI live, 0 erreur console. Découplage rendu↔inférence : `test-pose-scheduler.js` 13/13 (rejets > 0). Perf batterie réelle → protocole device |

## Protocole device — les 4 critères restants (matrice §16 : 5, 6, 7, 14)

> À exécuter par Vaiarii en HTTPS, sur téléphone réel (iOS Safari + Chrome
> Android), en portrait. Chaque critère est **Fermé** seulement si TOUTES les
> cases du protocole sont ✓ et rapportées ci-dessous (tableau de résultat).
> Prérequis commun : URL HTTPS servant le projet (même origine que le
> déploiement), lumière uniforme ≥ 300 lux, corps entier dans le cadre.

### Critère 5 — Alignement squelette/emojis < 8 px sur mires

**But** : prouver que l'overlay (squelette + emojis) coïncide avec le corps réel
vu dans le miroir vidéo, sur le ratio natif de la caméra du device. Les maths
(contain/cover/offsets/DPR/miroir) sont déjà prouvées par `test-transform.js`
18/18 — ici on valide le rendu visuel réel.

1. Caméra **avant** (selfie), calibration Challenge validée.
2. Pose « T » : bras tendus à 90°, paumes vers l'avant, face caméra, à ~1,5-2 m.
3. **Capture de mesure** : screenshot (Chrome Android : `chrome://inspect` →
   Screenshot ; sinon : `adb exec-out screencap -p > shot.png`). Diviser les
   pixels de l'écran par le DPR (`window.devicePixelRatio`) pour obtenir des
   **px logiques** — c'est l'unité du critère.
4. Sur l'image, mesurer la distance euclidienne entre l'articulation RÉELLE et
   le point overlay correspondant : épaule gauche (lm 11), épaule droite (12),
   hanche gauche (23), hanche droite (24), nez (0).
5. **Emojis** : en Fun (magic ON), claquer des mains → l'emoji 👏 doit apparaître
   sur les mains ; cercle de tête → 👑 sur la tête. Mesurer l'écart centre-emoji
   → articulation réelle.
6. Répéter sur 3 poses (T / mains aux hanches / bras croisés) = 18 mesures
   (5 joints × 3 + 3 emojis).

**PASS** : 18/18 mesures ≤ 8 px logiques. Tout écart > 8 px = **échec** (rapporter
l'écart max mesuré + la pose).

### Critère 6 — Miroir correct front/back

**But** : aucune inversion de latéralité, ni en caméra avant (miroir), ni en
caméra arrière (non miroir), sans double-miroir de l'overlay.

1. Caméra **avant** : lever la MAIN DROITE → dans le miroir vidéo le bras droit
   apparaît à gauche de l'écran (inversion normale) ET le squelette overlay doit
   se superposer à cette main droite vue en miroir. Si l'overlay tombe sur la
   main GAUCHE → **double miroir** (échec).
2. Tenir une feuille avec « ORI » écrite → le texte apparaît inversé (miroir
   normal), les emojis/squelette suivent le corps, pas le texte.
3. **Flip** (`🔄` en calibration) → caméra **arrière** : lever la main droite →
   l'overlay suit le côté DROIT de l'image (pas d'inversion : caméra non miroir).
   Re-flip → avant : re-vérifier le point 1.
4. **Flip rapide ×5** en ≤ 3 s : chaque bascule doit (a) stabiliser l'image,
   (b) montrer une seule caméra active (pas d'écran noir ni de gel), (c)
   déclencher la **revalidation** de la calibration (`cameraKey` change →
   demande de re-calibration ou avertissement, jamais de calibration périmée
   silencieusement).

**PASS** : latéralité correcte aux 2 faces (points 1-3) + 5/5 flips rapides sans
crash, sans double image, avec revalidation visible.

### Critère 7 — Replay Fun : effets visibles ; Replay Rythmé : musique audible

**But** : prouver que ce qui est ANNONCÉ dans le replay y est réellement (les
particules/emojis sont composés dans la vidéo Fun ; la musique est dans le blob
Rythmé — A-02/A-04 vérifiés en code et E2E, ici preuve audio réelle).

1. **Fun** : run ~10-15 s en faisant bras + clap (déclenche poussière/emojis),
   Stop → Résultat → Replay. Les effets doivent être **visibles dans la vidéo
   replay** (pas seulement en live).
2. **Rythmé** : run avec la piste Pahu (défaut) en dansant ~10 s, Stop → Replay.
   Le replay doit contenir la musique : vérifier le **son audible** à la lecture
   + l'indicateur de piste audio du lecteur. Puis **télécharger/partager** la
   vidéo (partage → Fichiers, ou fallback download) et l'ouvrir dans un lecteur
   externe : présence d'une piste audio non silencieuse (forme d'onde / niveau
   audible).
3. Si un passage est bouclé en config : vérifier que la boucle (start→end) se
   reproduit dans le replay.

**PASS** : ≥ 1 effet visible dans le replay Fun ; piste audio présente et audible
(RMS non muet) dans le blob Rythmé ouvert en externe.

### Critère 14 — Offline complet après première installation (mode avion)

**But** : prouver le fonctionnement hors-ligne RÉEL sur device (la passe offline
réel a déjà versionné MediaPipe + SHELL v25 — voir OFFLINE-STATUS.md, ici preuve
mode avion).

1. **Scénario A — installé en ligne puis avion** : en ligne, installer la PWA
   (ou 1re visite pour enregistrer le SW) ; attendre la fin du splash
   (préchauffage) ; **mode avion** ; relancer l'app → parcourir Home → Config →
   Calibration (le modèle `.task` 5,8 Mo doit charger depuis le cache) → run
   Challenge → Résultat → Replay. Tout doit fonctionner sans réseau.
2. **Scénario B — jamais vu le réseau** (le vrai 1er lancement hors-ligne) :
   données navigateur effacées, **offline dès le départ** (avion ou devtools
   réseau Offline), charger l'URL → l'app se lance entièrement (shell + modules
   + MediaPipe servis par le SW déjà enregistré). Sur une PWA installée c'est
   le cas — protocole détaillé dans OFFLINE-STATUS.md.
3. Vérifier l'**absence d'erreur réseau** : console devtools (via
   `chrome://inspect`) sans erreur de fetch/XHR hors-ligne ; Google Fonts en
   fallback système accepté (non bloquant).

**PASS** : scénarios A et B fonctionnels (calibration + run + replay), zéro
erreur réseau bloquante.

### Tableau de résultat (à remplir après le passage device)

| Critère | Résultat (✓/✗) | Preuve (écarts mesurés, captures, vidéo externe) | Date |
|---|---|---|---|
| 5 — alignement < 8 px | | | |
| 6 — miroir front/back + flip ×5 | | | |
| 7 — replay Fun effets / Rythmé audio | | | |
| 14 — offline mode avion (A + B) | | | |

## Go/No-Go
**No-Go provisoire resserré** (matrice §16 : **12/16 Fermés**, 4 Partiels device) : les critères automatisables (1-4, 8, 9, 10, 11, 12, 13, 15) et l'offline en code (14) + la perf instrumentée (16) sont fermés et testés (passe 4 : `test-records-metric.js` 29/29, `test-leak-cycles.py` 12/12, `audit-a11y.py` 7/7, `test-perf-render.py` PASS — qui ont révélé et corrigé 3 vrais défauts : fuite ObjectURL replay, contraste AA du texte accent et du gradient CTA, hitboxes < 44 px). Passe 5 (2026-08-07) : **plus aucun « Ouvert » hors matrice** — §14 CSP posée et validée E2E (CONSOLE_ERRORS 0), axe-core + arbre AX intégrés (audit 9/9), refonte « grammaire iOS » et docs GSAP réécrites sur l'état réel (aucun GSAP). Restent à prouver sur device (5, 6, 7, 14) : alignement < 8 px, flip rapide, audio réellement audible dans le blob replay, mode avion. Relance de cette ligne après le passage device (protocole ci-dessus, tableau de résultat à remplir) — le logiciel n'a plus de critère §16 « Ouvert » sans test.

### Audit global (re-pass complet — 2026-08-07, après commit `5215ecb`)

`npm test` intégral re-exécuté, dépôt propre (zéro modification en attente) :

- **13 suites unitaires** : transform 18/18 · finish-once 8/8 · stoprec 6/6 · countdown 6/6 ·
  pose-scheduler 13/13 · calibration 34/34 · audio-loop 39/39 · storage 21/21 ·
  stats-timezone 11/11 · magic 27/27 · magic-triggers 62/62 · fun-move-types 15/15 ·
  records-metric 29/29 — **0 FAIL**
- **Audits** : version SV-05 cohérente ✓ · a11y **7/7** · fuite 10 cycles **12/12** ·
  perf rendu **PASS** (budget p95 31,6 ms ≤ 42 ms, rendu actif, UI live) — 0 erreur console
- **E2E** : back-full **26/26** · fun-rythmé **6/6** · fun-fps **4/4** — CONSOLE_ERRORS 0 partout

→ **Conclusion inchangée** : l'automatisable est 100 % vert et commité ; les 4 seuls critères
non fermés exigent un téléphone réel (protocole §16.5/6/7/14 ci-dessus). Restent aussi ouverts
hors matrice : §14 CSP, accessibilité avancée device (axe, lecteurs d'écran, zoom natif),
refonte « grammaire iOS », réécriture des docs GSAP (CODE-DOCUMENTATION-DELTA.md).
